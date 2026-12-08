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
 * `readAgentName` reads a control's name from the DOM, with hidden
 * text removed, for the choices and places a component builds from
 * what it renders. `@charcuterie/ui`'s `Tabs`, `SegmentedControl`,
 * `RadioGroup`, and `Accordion` register through this seam (phase 4).
 * Its DOM-owned controls, `Button`, `IconButton`, `Checkbox`,
 * `Switch`, `Slider`, `Field`'s native controls, and the links,
 * register through `useAgentControl` (phase 5b).
 *
 * `readAgentMark` says whether an element renders under a selector in
 * the composed tree, as the engine's own mark checks read, for a
 * composite whose part sits outside its anchor: `Picker`'s and
 * `CatalogPicker`'s portaled panels (phase 5c).
 */

export { getIsAgentChange } from "../agentChange.ts"
export type { AgentRegistryOptions } from "../createAgentRegistry.ts"
export { createAgentRegistry } from "../createAgentRegistry.ts"
export type { AgentName } from "../nameReader.ts"
export {
  readAgentMark,
  readAgentName,
  readAgentNameExcluding,
} from "../nameReader.ts"
export type {
  AgentChoice,
  AgentElement,
  AgentEntryDescriptor,
  AgentKind,
  AgentMarks,
  AgentNode,
  AgentOwnership,
  AgentRange,
  AgentRegistry,
} from "../types.ts"
export type { AgentCompositeScopeProps } from "./AgentCompositeScope.ts"
export { AgentCompositeScope } from "./AgentCompositeScope.ts"
export type { AgentOwnedPlaceScopeProps } from "./AgentOwnedPlaceScope.ts"
export { AgentOwnedPlaceScope } from "./AgentOwnedPlaceScope.ts"
export type { AgentPlaceScopeProps } from "./AgentPlaceScope.ts"
export { AgentPlaceScope } from "./AgentPlaceScope.ts"
export type { AgentRegionProps } from "./AgentRegion.ts"
export { AgentRegion } from "./AgentRegion.ts"
export type { AgentRegistryProviderProps } from "./AgentRegistryProvider.ts"
export { AgentRegistryProvider } from "./AgentRegistryProvider.ts"
export type { AgentRowScopeProps } from "./AgentRowScope.ts"
export { AgentRowScope } from "./AgentRowScope.ts"
export type { AgentComposite } from "./AgentScopeContext.ts"
export {
  attachAgentElement,
  findAgentElement,
} from "./agentElementStore.ts"
export {
  requireAgentElement,
  trackAgentElement,
} from "./agentElements.ts"
export type {
  AgentControl,
  AgentControlKind,
  AgentControlPart,
  AgentControlParts,
  AgentNativeControlKind,
} from "./useAgentControl.ts"
export {
  readAgentControlParts,
  trackAgentControlPart,
  useAgentControl,
  useBuiltAgentControl,
  useNativeAgentControl,
} from "./useAgentControl.ts"
export type { AgentEntryBuilder } from "./useAgentEntry.ts"
export {
  useAgentEntry,
  useAgentEntryNode,
  useBuiltAgentEntry,
  useBuiltAgentEntryInComposite,
  useBuiltAgentEntryNode,
  useBuiltAgentEntryNodeInComposite,
} from "./useAgentEntry.ts"
export { useAgentRegistry } from "./useAgentRegistry.ts"
