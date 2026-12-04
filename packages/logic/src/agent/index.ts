/**
 * `@charcuterie/logic/agent` — the agent bridge's engine.
 *
 * Phase 2 of the [agent bridge
 * design](../../../../docs/2026-12-03-agent-bridge-design.md): the
 * registry, `snapshot`, `query`, and the output projection. **Read
 * only** — nothing exported here can change a page.
 *
 * Reaches nothing: no React, no Preact, and no DOM import. Marks are
 * read through `AgentElement`, a structural two-member slice of
 * `Element`, so the engine runs in Node with fake entries.
 *
 * No other entry point of this package imports this one, so an app
 * that never opts in bundles none of it. `isolation.test.ts` proves it.
 */

export { createAgentBridge } from "./createAgentBridge.ts"
export type { AgentRegistryOptions } from "./createAgentRegistry.ts"
export { createAgentRegistry } from "./createAgentRegistry.ts"
export { REDACTED } from "./projection.ts"
export type {
  AgentBridge,
  AgentBridgeOptions,
  AgentChoice,
  AgentElement,
  AgentEntryDescriptor,
  AgentEntryRegistration,
  AgentKind,
  AgentMarks,
  AgentMoreEntry,
  AgentNode,
  AgentOutputChoice,
  AgentOutputEntry,
  AgentOwnership,
  AgentPlaceDescriptor,
  AgentQuery,
  AgentQueryResult,
  AgentRange,
  AgentReadContext,
  AgentRegionDescriptor,
  AgentRegisterOptions,
  AgentRegistration,
  AgentRegistry,
  AgentRowDescriptor,
  AgentSnapshotEntry,
} from "./types.ts"
export { toPlainText as toAgentPlainText } from "./words.ts"
