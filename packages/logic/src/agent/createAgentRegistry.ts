/**
 * The registry the components feed.
 *
 * Deliberately tiny and engine-free: the framework seams (React first,
 * Preact later) import this module by path, so a page that renders the
 * provider pays for a `Map` and a counter, not for `snapshot` and
 * `query`. The engine reads it through `readAgentNodes`, which is not
 * exported from any entry point.
 *
 * Refs are `<generation>c<counter>`. The generation is random for each
 * registry and the counter only grows, so a ref is never reused — not
 * by a remount, and not by the registry a reload builds.
 */

import type {
  AgentEntryDescriptor,
  AgentEntryRegistration,
  AgentMarks,
  AgentNode,
  AgentPlaceDescriptor,
  AgentRegionDescriptor,
  AgentRegisterOptions,
  AgentRegistry,
  AgentRowDescriptor,
} from "./types.ts"

type AgentNodeKind =
  | {
      descriptor: AgentEntryDescriptor
      ref: string
      type: "entry"
    }
  | { descriptor: AgentPlaceDescriptor; type: "place" }
  | { descriptor: AgentRegionDescriptor; type: "region" }
  | { descriptor: AgentRowDescriptor; type: "row" }

export type AgentNodeRecord = AgentNodeKind & {
  marks: AgentMarks
  node: AgentNode
  /** Resolved when the engine reads, never when the node registers. */
  parent: AgentNodeRecord | null
}

/** A node as the registry stores it: its parent named by handle, not resolved. */
type StoredRecord = AgentNodeKind & {
  marks: AgentMarks
  node: AgentNode
  parentNode: AgentNode | null
}

export type AgentRegistryReader = {
  generation: string
  nodes: readonly AgentNodeRecord[]
}

const readers = new WeakMap<
  AgentRegistry,
  () => AgentRegistryReader
>()

const versionReaders = new WeakMap<
  AgentRegistry,
  () => number
>()

/**
 * A counter that grows on every change a read could see: a node that
 * registers or releases, an entry's `update`, and `markChanged`. A
 * read that spans a change is thrown away. Not part of any public
 * entry point.
 */
export const readAgentVersion = (
  registry: AgentRegistry,
): number => {
  const read = versionReaders.get(registry)

  if (!read) {
    throw new Error(
      "readAgentVersion: this registry was not made by createAgentRegistry.",
    )
  }

  return read()
}

/** The engine's way in. Not part of any public entry point. */
export const readAgentNodes = (
  registry: AgentRegistry,
): AgentRegistryReader => {
  const read = readers.get(registry)

  if (!read) {
    throw new Error(
      "readAgentNodes: this registry was not made by createAgentRegistry.",
    )
  }

  return read()
}

export type AgentRegistryOptions = {
  /** Only for tests that need a known generation. Letters and digits. */
  generation?: string
}

const GENERATION_ALPHABET =
  "abcdefghijklmnopqrstuvwxyz0123456789"

/** Twelve characters, about 62 bits: two page loads never share one. */
export const GENERATION_LENGTH = 12

/**
 * Letters and digits only, so a ref stays one word to an agent.
 * `crypto` where it exists, which is every browser and every Node
 * this package supports.
 */
const createGeneration = () => {
  const bytes = new Uint8Array(GENERATION_LENGTH)

  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    bytes.forEach((_, index) => {
      bytes[index] = Math.floor(Math.random() * 256)
    })
  }

  return Array.from(
    bytes,
    (byte) =>
      GENERATION_ALPHABET[
        byte % GENERATION_ALPHABET.length
      ],
  ).join("")
}

export const createAgentRegistry = ({
  generation = createGeneration(),
}: AgentRegistryOptions = {}): AgentRegistry => {
  if (!/^[a-z0-9]+$/.test(generation)) {
    throw new Error(
      `createAgentRegistry: a generation is letters and digits only; got "${generation}".`,
    )
  }

  // Keyed by the handle itself, so a handle from another registry —
  // or a copy with the same number — never finds a node here.
  // Insertion order is registration order, which is mount order in
  // practice — the same order `registrations.ts` relies on.
  const records = new Map<AgentNode, StoredRecord>()

  const listeners = new Set<() => void>()

  const createdNodes = new WeakSet<AgentNode>()

  let nextNodeId = 1

  let issuedCount = 0

  let version = 0

  const notify = () => {
    for (const listener of listeners) {
      listener()
    }
  }

  const createNode = (): AgentNode => {
    const node: AgentNode = Object.freeze({
      nodeId: nextNodeId,
    })

    nextNodeId += 1

    createdNodes.add(node)

    return node
  }

  const add = (
    kind: AgentNodeKind,
    {
      marks,
      node = createNode(),
      parent,
    }: AgentRegisterOptions,
  ) => {
    if (!createdNodes.has(node)) {
      throw new Error(
        "AgentRegistry: this node was not made by this registry's createNode.",
      )
    }

    if (records.has(node)) {
      throw new Error(
        `AgentRegistry: node ${node.nodeId} is already registered. Release it first.`,
      )
    }

    // A spread of a union loses its tag in the type system, though
    // not at run time: `kind` is one member, whole.
    const stored = {
      ...kind,
      marks: { ...marks },
      node,
      parentNode: parent ?? null,
    } as StoredRecord

    records.set(node, stored)

    version += 1

    notify()

    let isReleased = false

    return {
      node,
      release: () => {
        if (isReleased) {
          return
        }

        isReleased = true

        // Only this registration's record: the node may have
        // registered again since.
        if (records.get(node) === stored) {
          records.delete(node)
        }

        version += 1

        notify()
      },
    }
  }

  /**
   * Parents resolve by handle when the engine reads. **A node whose
   * parent is not registered here is left out**, with everything
   * under it: a released or foreign parent might be the hidden region
   * that should cover it, so the registry fails closed rather than
   * attaching the child at the root.
   */
  const resolveRecords = () => {
    const resolved = new Map<
      AgentNode,
      AgentNodeRecord | null
    >()

    const resolve = (
      node: AgentNode,
      visiting: Set<AgentNode>,
    ): AgentNodeRecord | null => {
      if (resolved.has(node)) {
        return resolved.get(node) ?? null
      }

      const stored = records.get(node)

      if (!stored || visiting.has(node)) {
        return null
      }

      visiting.add(node)

      const { parentNode, ...rest } = stored

      const parent =
        parentNode === null
          ? null
          : resolve(parentNode, visiting)

      const record =
        parentNode !== null && parent === null
          ? null
          : ({ ...rest, parent } as AgentNodeRecord)

      resolved.set(node, record)

      return record
    }

    return [...records.keys()].flatMap((node) => {
      const record = resolve(node, new Set())

      return record ? [record] : []
    })
  }

  const registry: AgentRegistry = {
    createNode,

    generation,

    markChanged: () => {
      version += 1
    },

    register: (
      descriptor,
      options = {},
    ): AgentEntryRegistration => {
      issuedCount += 1

      const ref = `${generation}c${issuedCount}`

      const registration = add(
        { descriptor, ref, type: "entry" },
        options,
      )

      // This registration's record, held directly, so an update after
      // the node registers again never reaches the newer record.
      const stored = records.get(registration.node)

      return {
        ...registration,
        ref,
        update: (nextDescriptor) => {
          if (stored?.type === "entry") {
            stored.descriptor = nextDescriptor

            version += 1
          }
        },
      }
    },

    registerPlace: (descriptor, options = {}) =>
      add({ descriptor, type: "place" }, options),

    registerRegion: (descriptor, options = {}) =>
      add({ descriptor, type: "region" }, options),

    registerRow: (descriptor, options = {}) =>
      add({ descriptor, type: "row" }, options),

    subscribe: (listener) => {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
  }

  versionReaders.set(registry, () => version)

  readers.set(registry, () => ({
    generation,
    nodes: resolveRecords(),
  }))

  return registry
}
