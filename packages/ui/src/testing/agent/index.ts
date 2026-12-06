/**
 * `@charcuterie/ui/testing/agent` — the agent bridge's story gates,
 * shipped so consumers can hold their own components to them.
 *
 * Apart from `@charcuterie/ui/testing`, which reaches nothing: these
 * gates name the bridge's kinds, so this entry reaches
 * `@charcuterie/logic/agent`, which `ui` already depends on, and
 * nothing else. They take the bridge structurally and run no engine
 * code: every name is compared by asking the bridge.
 */

export type {
  AgentReadableBridge,
  AgentReadableEntry,
  AgentReadableTarget,
} from "./expectAgentReadable.ts"
export {
  expectAgentNamesUnique,
  expectAgentReadable,
} from "./expectAgentReadable.ts"
