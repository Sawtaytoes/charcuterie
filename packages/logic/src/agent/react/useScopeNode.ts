import { useMemo, useState } from "react"

import type { AgentNode } from "../types.ts"
import type { AgentScope } from "./AgentScopeContext.ts"

/**
 * A scope's node identity, made in render so that its children —
 * whose effects run **before** its own — can name it as their parent.
 * Making one registers nothing; the scope registers it in an effect,
 * and the registry leaves a child out until its parent is registered.
 *
 * A new identity when the registry or `identityKey` changes: a row
 * whose key changes is a different row.
 */
export const useScopeNode = (
  scope: AgentScope | null,
  identityKey: string = "",
): AgentNode | null => {
  const registry = scope?.registry ?? null

  const [identity, setIdentity] = useState(() => ({
    identityKey,
    node: registry?.createNode() ?? null,
    registry,
  }))

  if (
    identity.registry !== registry ||
    identity.identityKey !== identityKey
  ) {
    const next = {
      identityKey,
      node: registry?.createNode() ?? null,
      registry,
    }

    setIdentity(next)

    return next.node
  }

  return identity.node
}

/**
 * The scope a node's children see: the same registry, under it, and
 * **outside any composite**. A composite merges contributions into one
 * entry under its own parent, so an entry under another node must not
 * contribute: its place, row, and region marks would be lost.
 */
export const useChildScope = (
  scope: AgentScope | null,
  node: AgentNode | null,
): AgentScope | null =>
  useMemo(
    () =>
      scope && node
        ? { ...scope, composite: null, parent: node }
        : scope,
    [scope, node],
  )
