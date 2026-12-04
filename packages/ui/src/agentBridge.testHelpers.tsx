import type {
  AgentBridge,
  AgentBridgeOptions,
  AgentOutputEntry,
  AgentRegistry,
  AgentSnapshotEntry,
} from "@charcuterie/logic/agent"
import { createAgentBridge } from "@charcuterie/logic/agent"
import {
  AgentRegion,
  AgentRegistryProvider,
  createAgentRegistry,
} from "@charcuterie/logic/agent/react"
import type { ReactNode } from "react"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { within } from "storybook/test"

;(
  globalThis as unknown as Record<string, boolean>
).IS_REACT_ACT_ENVIRONMENT = true

/** How a test page marks the component it holds. */
export type AgentPrivacy = "hidden" | "plain" | "secret"

export type AgentPage = {
  bridge: (options?: AgentBridgeOptions) => AgentBridge
  canvas: ReturnType<typeof within>
  container: HTMLElement
  registry: AgentRegistry
  unmount: () => Promise<void>
}

/**
 * Renders `element` under an agent registry, in an `AgentRegion` that
 * marks it hidden or secret when asked. The DOM tests mount stories;
 * these render the component directly, because a story carries no
 * registry and stories carry no test wiring.
 */
export const renderForAgent = async (
  element: ReactNode,
  privacy: AgentPrivacy = "plain",
): Promise<AgentPage> => {
  const registry = createAgentRegistry({
    generation: "test",
  })

  const container = document.createElement("div")

  document.body.append(container)

  const root = createRoot(container)

  await act(async () => {
    root.render(
      <AgentRegistryProvider registry={registry}>
        {privacy === "plain" ? (
          element
        ) : (
          <AgentRegion
            isHidden={privacy === "hidden"}
            isSecret={privacy === "secret"}
          >
            {element}
          </AgentRegion>
        )}
      </AgentRegistryProvider>,
    )
  })

  return {
    bridge: (options) =>
      createAgentBridge(registry, options),
    canvas: within(container),
    container,
    registry,
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })

      container.remove()
    },
  }
}

/** The snapshot's entries, without the "more" marker. */
export const readEntries = (bridge: AgentBridge) =>
  bridge
    .snapshot()
    .filter(
      (
        entry: AgentOutputEntry,
      ): entry is AgentSnapshotEntry =>
        entry.ref !== "more",
    )

/** One entry, by its exact label. */
export const findEntry = (
  bridge: AgentBridge,
  label: string,
) => {
  const entry = readEntries(bridge).find(
    (one) => one.label === label,
  )

  if (!entry) {
    throw new Error(`No agent entry is named "${label}"`)
  }

  return entry
}

/**
 * Every output an agent could get for these names: the snapshot, and
 * a `query` for each name, by `within` and by `text`.
 */
export const readEveryOutput = async (
  bridge: AgentBridge,
  names: readonly string[],
) =>
  JSON.stringify([
    bridge.snapshot(),
    ...(await Promise.all(
      names.flatMap((name) => [
        bridge.query({ within: name }),
        bridge.query({ text: name }),
      ]),
    )),
  ])
