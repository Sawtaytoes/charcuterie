/**
 * `@charcuterie/logic/agent/react` — the agent bridge's React seam.
 *
 * Phase 3 of the [agent bridge
 * design](../../../../../docs/2026-12-03-agent-bridge-design.md):
 * the provider, `useAgentEntry`, the place, row, and composite scopes,
 * `AgentRegion`, and `getIsAgentChange`. It reaches `react` and
 * nothing else, and **not the engine**: a page that renders the
 * provider pays for the registry, not for `snapshot` and `query`,
 * which an app can load later with `import("@charcuterie/logic/agent")`.
 * `isolation.test.ts` proves both.
 *
 * No `@charcuterie/ui` component registers yet; that is phases 4 and 5.
 */

export { getIsAgentChange } from "../agentChange.ts"
export type { AgentRegistryOptions } from "../createAgentRegistry.ts"
export { createAgentRegistry } from "../createAgentRegistry.ts"
export { readAgentText } from "../marks.ts"
export type {
  AgentChoice,
  AgentElement,
  AgentEntryDescriptor,
  AgentKind,
  AgentMarks,
  AgentOwnership,
  AgentRange,
  AgentRegistry,
} from "../types.ts"
export type { AgentCompositeScopeProps } from "./AgentCompositeScope.ts"
export { AgentCompositeScope } from "./AgentCompositeScope.ts"
export type { AgentPlaceScopeProps } from "./AgentPlaceScope.ts"
export { AgentPlaceScope } from "./AgentPlaceScope.ts"
export type { AgentRegionProps } from "./AgentRegion.ts"
export { AgentRegion } from "./AgentRegion.ts"
export type { AgentRegistryProviderProps } from "./AgentRegistryProvider.ts"
export {
  AgentRegistryProvider,
  useAgentRegistry,
} from "./AgentRegistryProvider.ts"
export type { AgentRowScopeProps } from "./AgentRowScope.ts"
export { AgentRowScope } from "./AgentRowScope.ts"
export { useAgentEntry } from "./useAgentEntry.ts"
