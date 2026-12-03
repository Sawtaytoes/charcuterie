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

import { createRandomString } from "../core/createRandomString.ts"
import type {
  AgentEntryDescriptor,
  AgentEntryRegistration,
  AgentMarks,
  AgentNode,
  AgentPlaceDescriptor,
  AgentRegisterOptions,
  AgentRegistration,
  AgentRegistry,
  AgentRowDescriptor,
} from "./types.ts"

export type AgentNodeRecord =
  | (AgentNodeBase & {
      descriptor: AgentEntryDescriptor
      ref: string
      type: "entry"
    })
  | (AgentNodeBase & {
      descriptor: AgentPlaceDescriptor
      type: "place"
    })
  | (AgentNodeBase & {
      descriptor: AgentRowDescriptor
      type: "row"
    })

type AgentNodeBase = {
  marks: AgentMarks
  node: AgentNode
  parent: AgentNodeRecord | null
}

export type AgentRegistryReader = {
  generation: string
  /** How many refs this registry has ever issued. */
  issuedCount: number
  nodes: readonly AgentNodeRecord[]
}

const readers = new WeakMap<
  AgentRegistry,
  () => AgentRegistryReader
>()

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
  /** Only for tests that need a known generation. */
  generation?: string
}

/** Letters and digits only, so a ref stays one word to an agent. */
const createGeneration = () =>
  createRandomString()
    .replace(/[^a-z0-9]/g, "")
    .slice(-4) || "g000"

export const createAgentRegistry = ({
  generation = createGeneration(),
}: AgentRegistryOptions = {}): AgentRegistry => {
  // Insertion order is registration order, which is mount order in
  // practice — the same order `registrations.ts` relies on.
  const records = new Map<number, AgentNodeRecord>()

  const listeners = new Set<() => void>()

  let nextNodeId = 1

  let issuedCount = 0

  const notify = () => {
    for (const listener of listeners) {
      listener()
    }
  }

  const findParent = (
    options: AgentRegisterOptions,
  ): AgentNodeRecord | null =>
    options.parent
      ? (records.get(options.parent.nodeId) ?? null)
      : null

  const add = (record: AgentNodeRecord) => {
    records.set(record.node.nodeId, record)

    notify()

    let isReleased = false

    return () => {
      if (isReleased) {
        return
      }

      isReleased = true

      records.delete(record.node.nodeId)

      notify()
    }
  }

  const createBase = (
    options: AgentRegisterOptions,
  ): AgentNodeBase => {
    const node = Object.freeze({ nodeId: nextNodeId })

    nextNodeId += 1

    return {
      marks: { ...options.marks },
      node,
      parent: findParent(options),
    }
  }

  const registry: AgentRegistry = {
    generation,

    register: (
      descriptor,
      options = {},
    ): AgentEntryRegistration => {
      issuedCount += 1

      const record: AgentNodeRecord = {
        ...createBase(options),
        descriptor,
        ref: `${generation}c${issuedCount}`,
        type: "entry",
      }

      return {
        node: record.node,
        ref: record.ref,
        release: add(record),
        update: (nextDescriptor) => {
          record.descriptor = nextDescriptor
        },
      }
    },

    registerPlace: (
      descriptor,
      options = {},
    ): AgentRegistration => {
      const record: AgentNodeRecord = {
        ...createBase(options),
        descriptor,
        type: "place",
      }

      return { node: record.node, release: add(record) }
    },

    registerRow: (
      descriptor,
      options = {},
    ): AgentRegistration => {
      const record: AgentNodeRecord = {
        ...createBase(options),
        descriptor,
        type: "row",
      }

      return { node: record.node, release: add(record) }
    },

    subscribe: (listener) => {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
  }

  readers.set(registry, () => ({
    generation,
    issuedCount,
    nodes: [...records.values()],
  }))

  return registry
}
