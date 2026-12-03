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

/** The scope a node's children see: the same registry, under it. */
export const useChildScope = (
  scope: AgentScope | null,
  node: AgentNode | null,
): AgentScope | null =>
  useMemo(
    () =>
      scope && node ? { ...scope, parent: node } : scope,
    [scope, node],
  )
