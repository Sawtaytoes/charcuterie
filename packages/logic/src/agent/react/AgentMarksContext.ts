import { createContext } from "react"

/** The logical marks every `AgentRegion` above a component adds up to. */
export type AgentScopeMarks = {
  isHidden: boolean
  isSecret: boolean
}

export const NO_MARKS: AgentScopeMarks = {
  isHidden: false,
  isSecret: false,
}

/**
 * The marks of every `AgentRegion` above, apart from the scope so that
 * lifting a mark does not change the scope and re-register the entries
 * below. Only a nested `AgentRegistryProvider` with a new registry
 * reads it, to carry the marks into that registry.
 *
 * Its own module, apart from `AgentScopeContext`: only a region and a
 * provider read it, so a page with neither, such as one whose
 * components register through the seam and that renders no provider,
 * never loads it.
 */
export const AgentMarksContext =
  createContext<AgentScopeMarks>(NO_MARKS)
