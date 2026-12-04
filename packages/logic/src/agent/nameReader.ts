/**
 * `readAgentName`, as the seam exports it: a delegate to the name
 * computation in `names.ts`, which the **engine** installs when an app
 * creates a bridge.
 *
 * A name is needed only inside an agent read, and only the engine runs
 * one. So the computation ships with the engine, which an app can load
 * late, and a component that registers through the seam pays for this
 * delegate alone. Framework-free.
 */

export type AgentNameContext = {
  /**
   * The **closed** shadow roots a component made. Code outside a
   * closed root cannot learn which slot a node is assigned to, or walk
   * the tree inside it, so the component says where its text sits. An
   * open root needs no entry.
   */
  roots?: readonly ShadowRoot[]
}

type NameReader = (
  element: Element,
  context?: AgentNameContext,
) => string

let installed: NameReader | null = null

/** Called by `createAgentBridge`, so every read can name what it reads. */
export const installNameReader = (reader: NameReader) => {
  installed = reader
}

/**
 * The element's name, as an agent may see it: its accessible name,
 * built from shown text only, with whitespace collapsed. `""` when
 * nothing shown names it. See `names.ts` for the rules.
 *
 * **Call it from a descriptor callback**, such as `getChoices` or a
 * place's `getLabel`. There it runs inside a read, and the read logs
 * every source of the name and checks each one again at its end. The
 * computation ships with the engine, `@charcuterie/logic/agent`, so
 * until an app creates a bridge, which every read needs, this returns
 * `""`.
 */
export const readAgentName = (
  element: Element,
  context?: AgentNameContext,
): string => installed?.(element, context) ?? ""
