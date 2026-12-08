/**
 * The reader behind `agentSourceRule.test.ts`, on a small package
 * written for each run. Each case is a way a control or a state-kind
 * hook can reach a module, and each must be seen, so the rule cannot
 * pass because its reader went blind. The cases that must stay unseen
 * show it does not cover a module for nothing.
 */

import {
  mkdir,
  mkdtemp,
  rm,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"

import ts from "typescript"
import { afterAll, expect, test } from "vitest"

import { readSourceRule } from "../scripts/agentSourceRule.ts"

const files: Record<string, string> = {
  "Plain/Plain.tsx": `
    export const Plain = () => <div role="status">Saved</div>
  `,
  "Native/Native.tsx": `
    export const Native = () => <button type="button">Go</button>
  `,
  "Native/Native.stories.tsx": `
    export const Story = () => <button type="button">Go</button>
  `,
  "AnchorNoHref/AnchorNoHref.tsx": `
    export const AnchorNoHref = () => <a id="top">Top</a>
  `,
  "AnchorHref/AnchorHref.tsx": `
    export const AnchorHref = () => <a href="/">Home</a>
  `,
  "AnchorSpread/AnchorSpread.tsx": `
    export const AnchorSpread = (props: { href: string }) => <a {...props}>Home</a>
  `,
  "RoleLiteral/RoleLiteral.tsx": `
    export const RoleLiteral = () => <div role="tab">One</div>
  `,
  "RoleUnion/RoleUnion.tsx": `
    export const RoleUnion = ({ isOn }: { isOn: boolean }) => {
      const role: "status" | "switch" = isOn ? "switch" : "status"
      return <div role={role}>One</div>
    }
  `,
  "RoleString/RoleString.tsx": `
    export const RoleString = ({ role }: { role: string }) => <div role={role}>One</div>
  `,
  "DynamicTag/DynamicTag.tsx": `
    export const DynamicTag = ({ isLink }: { isLink: boolean }) => {
      const Tag = isLink ? "a" : "span"
      return <Tag href="/">Home</Tag>
    }
  `,
  "Heading/Heading.tsx": `
    export const Heading = ({ level }: { level: 2 | 3 }) => {
      const Tag = \`h\${level}\` as const
      return <Tag>Title</Tag>
    }
  `,
  "Hook/Hook.tsx": `
    import { useVisibility } from "@charcuterie/logic/react"
    export const Hook = () => {
      const { isVisible } = useVisibility()
      return <div>{String(isVisible)}</div>
    }
  `,
  "Core/Core.tsx": `
    import { createStatus } from "@charcuterie/logic/core"
    const status = createStatus
    export const Core = () => <div>{String(status)}</div>
  `,
  "useOpen.ts": `
    import { useVisibility } from "@charcuterie/logic"
    export const useOpen = () => useVisibility()
  `,
  "Wrapped/Wrapped.tsx": `
    import { useOpen } from "../useOpen.ts"
    export const Wrapped = () => {
      useOpen()
      return <div />
    }
  `,
  "copyField.ts": `
    export const copyField = () => document.createElement("textarea")
  `,
  "UsesDom/UsesDom.tsx": `
    import { copyField } from "../copyField.ts"
    export const UsesDom = () => <div onClick={() => copyField()} />
  `,
  "ReactCreate/ReactCreate.tsx": `
    import { createElement } from "react"
    export const ReactCreate = () => createElement("input", { type: "text" })
  `,
  "Registered/Registered.tsx": `
    import { useAgentControl } from "@charcuterie/logic/agent/react"
    export const Registered = () => (
      <button ref={useAgentControl(undefined, "Registered", "button")} type="button">Go</button>
    )
  `,
  "Base/Base.tsx": `
    import { useAgentControl } from "@charcuterie/logic/agent/react"
    export const useBaseElement = (component: string) => (
      <button ref={useAgentControl(undefined, component, "button")} type="button">Go</button>
    )
    export const Base = () => useBaseElement("Base")
  `,
  "Derived/Derived.tsx": `
    import { useBaseElement } from "../Base/Base.tsx"
    export const Derived = () => useBaseElement("Derived")
  `,
  "ReExport/index.ts": `
    export { useBaseElement as useReExported } from "../Base/Base.tsx"
  `,
  "ThroughReExport/ThroughReExport.tsx": `
    import { useReExported } from "../ReExport/index.ts"
    export const ThroughReExport = () => useReExported("ThroughReExport")
  `,
  "Composer/Composer.tsx": `
    import { Native } from "../Native/Native.tsx"
    export const Composer = () => <section><Native /></section>
  `,
  "ValueRender/ValueRender.tsx": `
    import { Native } from "../Native/Native.tsx"
    const List = ({ renderItem }: { renderItem: () => unknown }) => <ul>{String(renderItem)}</ul>
    export const ValueRender = () => <List renderItem={Native} />
  `,
  "Shorthand/Shorthand.tsx": `
    import { Native } from "../Native/Native.tsx"
    const parts = { Native }
    export const Shorthand = () => <div>{String(parts)}</div>
  `,
  "TypeOnly/TypeOnly.tsx": `
    import type { Native } from "../Native/Native.tsx"
    type Props = { as?: typeof Native }
    export const TypeOnly = (_props: Props) => <div />
  `,
  "External/External.tsx": `
    import { EditorContent } from "@tiptap/react"
    export const External = () => <EditorContent />
  `,
  "Wrapper/Wrapper.tsx": `
    import { FloatingPortal } from "@floating-ui/react"
    export const Wrapper = () => <FloatingPortal><div /></FloatingPortal>
  `,
  "Contributes/Contributes.tsx": `
    import { trackAgentControlPart } from "@charcuterie/logic/agent/react"
    export const Contributes = () => <input ref={trackAgentControlPart} />
  `,
  "linkPart.ts": `
    import { readAgentName } from "@charcuterie/logic/agent/react"
    export const linkPart = () => readAgentName
  `,
  "Linked/Linked.tsx": `
    import { linkPart } from "../linkPart.ts"
    export const Linked = () => <button ref={linkPart() as never} type="button">Go</button>
  `,
  "Scoped/Scoped.tsx": `
    import { AgentRowScope } from "@charcuterie/logic/agent/react"
    export const Scoped = () => <AgentRowScope><button type="button">Go</button></AgentRowScope>
  `,
  "readPart.ts": `
    import { readAgentName } from "@charcuterie/logic/agent/react"
    export const readPart = (element: Element | null) => element === null ? null : readAgentName
  `,
  "ReadsOnly/ReadsOnly.tsx": `
    import { readPart } from "../readPart.ts"
    export const ReadsOnly = () => <button type="button">{String(readPart(null))}</button>
  `,
  "trackPart.ts": `
    import { trackAgentControlPart } from "@charcuterie/logic/agent/react"
    export const trackPart = () => trackAgentControlPart
  `,
  "Tracked/Tracked.tsx": `
    import { trackPart } from "../trackPart.ts"
    export const Tracked = () => <input ref={trackPart() as never} />
  `,
  "TopTag/TopTag.tsx": `
    const Tag = "button"
    export const TopTag = () => <Tag type="button">Go</Tag>
  `,
  "TopMap/TopMap.tsx": `
    const tags = { go: "button" }
    export const TopMap = () => <tags.go>Go</tags.go>
  `,
  "TopHeading/TopHeading.tsx": `
    const Title = "h2"
    export const TopHeading = () => <Title>Hello</Title>
  `,
  "ReactNamespace/ReactNamespace.tsx": `
    import * as React from "react"
    export const ReactNamespace = () => React.createElement("button", null, "Go")
  `,
  "ReactRenamed/ReactRenamed.tsx": `
    import { createElement as h } from "react"
    export const ReactRenamed = () => h("input")
  `,
  "JsxRuntime/JsxRuntime.tsx": `
    import { jsx } from "react/jsx-runtime"
    export const JsxRuntime = () => jsx("textarea", {})
  `,
  "Cloned/Cloned.tsx": `
    import { cloneElement, type ReactElement } from "react"
    export const Cloned = ({ child }: { child: ReactElement }) => cloneElement(child, { role: "switch" })
  `,
  "SpreadRole/SpreadRole.tsx": `
    export const SpreadRole = () => <div {...{ role: "switch" }}>On</div>
  `,
  "TypedSpread/TypedSpread.tsx": `
    const props: { role: "tab" | "presentation" } = { role: "tab" }
    export const TypedSpread = () => <div {...props}>One</div>
  `,
  "OpenSpread/OpenSpread.tsx": `
    export const OpenSpread = (props: { role?: string; id?: string }) => <div {...props} />
  `,
  "Panel/Panel.tsx": `
    export const Panel = (props: { role?: string; children?: unknown }) => <section {...(props as object)} />
  `,
  "RoleOnComponent/RoleOnComponent.tsx": `
    import { Panel } from "../Panel/Panel.tsx"
    export const RoleOnComponent = () => <Panel role="switch">On</Panel>
  `,
  "LogicNamespace/LogicNamespace.tsx": `
    import * as logic from "@charcuterie/logic/react"
    export const LogicNamespace = () => <div>{String(logic.useVisibility())}</div>
  `,
  "hooks.ts": `
    export { useStatus } from "@charcuterie/logic/react"
    import { useVisibility } from "@charcuterie/logic"
    export { useVisibility as useShown }
  `,
  "ReExportedHook/ReExportedHook.tsx": `
    import { useShown, useStatus } from "../hooks.ts"
    export const ReExportedHook = () => <div>{String([useShown(), useStatus])}</div>
  `,
  "NativeDialog/NativeDialog.tsx": `
    export const NativeDialog = () => <dialog open>Hi</dialog>
  `,
  "ClickableDiv/ClickableDiv.tsx": `
    export const ClickableDiv = () => <div onClick={() => undefined} tabIndex={0}>Go</div>
  `,
  "ScrollRegion/ScrollRegion.tsx": `
    export const ScrollRegion = () => <div tabIndex={0}>Long text</div>
  `,
  "LazyPanel/LazyPanel.tsx": `
    import { lazy } from "react"
    // Typed as \`lazy\` would type it with React's types installed.
    const Inner: (props: object) => null = lazy(() => import("../SwitchLike/SwitchLike.tsx").then((module) => ({ default: module.SwitchLike })))
    export const LazyPanel = () => <Inner />
  `,
  "SwitchLike/SwitchLike.tsx": `
    export const SwitchLike = () => <button role="switch" type="button">On</button>
  `,
  "UncalledHook/UncalledHook.tsx": `
    import { useAgentControl } from "@charcuterie/logic/agent/react"
    const register = useAgentControl
    export const UncalledHook = () => <button type="button">{String(Boolean(register))}</button>
  `,
  "cycleA.ts": `
    import { second } from "./cycleB.ts"
    export const first = (): unknown => second()
  `,
  "cycleB.ts": `
    import { useVisibility } from "@charcuterie/logic/react"
    import { first } from "./cycleA.ts"
    export const second = (): unknown => [first, useVisibility()]
  `,
  "Cycle/Cycle.tsx": `
    import { first } from "../cycleA.ts"
    export const Cycle = () => <div>{String(first())}</div>
  `,
}

const root = await mkdtemp(
  join(tmpdir(), "agent-source-rule-"),
)

afterAll(async () => {
  await rm(root, { recursive: true })
})

const sourceDirectory = join(root, "src")

for (const [path, contents] of Object.entries(files)) {
  const file = join(sourceDirectory, path)

  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, contents)
}

const report = readSourceRule({
  logicSourceDirectory: resolve(
    import.meta.dirname,
    "../../logic/src",
  ),
  program: ts.createProgram({
    options: {
      allowImportingTsExtensions: true,
      jsx: ts.JsxEmit.Preserve,
      lib: ["lib.esnext.d.ts", "lib.dom.d.ts"],
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      noEmit: true,
      strict: true,
      target: ts.ScriptTarget.ESNext,
      types: [],
    },
    rootNames: Object.keys(files).map((path) =>
      join(sourceDirectory, path),
    ),
  }),
  sourceDirectory,
})

const readFacts = (module: string) => {
  const facts = report.modules.get(module)

  if (!facts) {
    throw new Error(
      `${module} is not a module that renders`,
    )
  }

  return facts
}

test("a story and a module that renders nothing are not units", () => {
  expect(
    report.modules.has("Native/Native.stories.tsx"),
  ).toBe(false)
  expect(report.modules.has("useOpen.ts")).toBe(false)
  expect(report.modules.has("copyField.ts")).toBe(false)
})

test("native controls, control roles, and tags typed as either are controls", () => {
  for (const module of [
    "Native/Native.tsx",
    "AnchorHref/AnchorHref.tsx",
    "AnchorSpread/AnchorSpread.tsx",
    "RoleLiteral/RoleLiteral.tsx",
    "RoleUnion/RoleUnion.tsx",
    "RoleString/RoleString.tsx",
    "DynamicTag/DynamicTag.tsx",
    "ReactCreate/ReactCreate.tsx",
    "External/External.tsx",
  ]) {
    expect(
      [...readFacts(module).controls],
      module,
    ).not.toEqual([])
    expect(report.flagged.has(module), module).toBe(true)
  }
})

test("an anchor with no href, a structure role, a heading tag, and a known wrapper are not controls", () => {
  for (const module of [
    "AnchorNoHref/AnchorNoHref.tsx",
    "Plain/Plain.tsx",
    "Heading/Heading.tsx",
    "Wrapper/Wrapper.tsx",
    "TypeOnly/TypeOnly.tsx",
  ]) {
    expect(report.flagged.has(module), module).toBe(false)
  }
})

test("a state-kind hook or core counts directly, through a helper, and through a cycle", () => {
  expect([
    ...readFacts("Hook/Hook.tsx").stateHooks,
  ]).toEqual(["useVisibility"])
  expect([
    ...readFacts("Core/Core.tsx").stateHooks,
  ]).toEqual(["createStatus"])
  expect([
    ...readFacts("Wrapped/Wrapped.tsx").stateHooks,
  ]).toEqual(["useVisibility"])
  expect([
    ...readFacts("Cycle/Cycle.tsx").stateHooks,
  ]).toEqual(["useVisibility"])
})

test("a DOM control a called helper makes is the caller's", () => {
  expect([
    ...readFacts("UsesDom/UsesDom.tsx").controls,
  ]).toEqual([expect.stringContaining("<textarea>")])
})

test("registering counts directly, through a called function, and through a re-export", () => {
  for (const module of [
    "Registered/Registered.tsx",
    "Base/Base.tsx",
    "Derived/Derived.tsx",
    "ThroughReExport/ThroughReExport.tsx",
  ]) {
    expect(
      [...readFacts(module).registers],
      module,
    ).toEqual(["useAgentControl"])
  }

  expect([
    ...readFacts("Derived/Derived.tsx").controls,
  ]).toEqual([expect.stringContaining("<button>")])
})

test("rendering a module composes it, by tag, by value, and in an object, and a type does not", () => {
  for (const module of [
    "Composer/Composer.tsx",
    "ValueRender/ValueRender.tsx",
    "Shorthand/Shorthand.tsx",
  ]) {
    const facts = readFacts(module)

    expect([...facts.composes], module).toEqual([
      "Native/Native.tsx",
    ])
    expect([...facts.controls], module).toEqual([])
    expect(report.flagged.has(module), module).toBe(true)
  }

  expect([
    ...readFacts("TypeOnly/TypeOnly.tsx").composes,
  ]).toEqual([])
})

test("a seam part contributes, directly or through a helper that reaches it, and a helper that only reads the seam does not", () => {
  expect([
    ...readFacts("Contributes/Contributes.tsx").contributes,
  ]).toEqual(["trackAgentControlPart"])
  expect([
    ...readFacts("Tracked/Tracked.tsx").contributes,
  ]).toEqual(["trackAgentControlPart"])

  for (const module of [
    "Linked/Linked.tsx",
    "ReadsOnly/ReadsOnly.tsx",
  ]) {
    expect(
      [...readFacts(module).contributes],
      module,
    ).toEqual([])
  }
})

test("a scope alone does not contribute", () => {
  const scoped = readFacts("Scoped/Scoped.tsx")

  expect([...scoped.contributes]).toEqual([])
  expect([...scoped.registers]).toEqual([])
  expect([...scoped.scopes]).toEqual(["AgentRowScope"])
})

test("a tag from a top-level constant or map is read from its type", () => {
  expect([
    ...readFacts("TopTag/TopTag.tsx").controls,
  ]).toEqual([expect.stringContaining("<button>")])
  expect([
    ...readFacts("TopMap/TopMap.tsx").controls,
  ]).toEqual([
    expect.stringContaining("an unknown tag <tags.go>"),
  ])
  expect(
    report.flagged.has("TopHeading/TopHeading.tsx"),
  ).toBe(false)
})

test("React's element calls count by any name: a namespace, a renamed import, and the JSX runtime", () => {
  for (const [module, tag] of [
    ["ReactNamespace/ReactNamespace.tsx", "<button>"],
    ["ReactRenamed/ReactRenamed.tsx", "<input>"],
    ["JsxRuntime/JsxRuntime.tsx", "<textarea>"],
  ] as const) {
    expect([...readFacts(module).controls], module).toEqual(
      [expect.stringContaining(tag)],
    )
  }
})

test("a role counts in a cloned element's props, a spread, and on a ui component, and an open role passed on does not", () => {
  expect([
    ...readFacts("Cloned/Cloned.tsx").controls,
  ]).toEqual([expect.stringContaining('role="switch"')])
  expect([
    ...readFacts("SpreadRole/SpreadRole.tsx").controls,
  ]).toEqual([expect.stringContaining('role="switch"')])
  expect([
    ...readFacts("TypedSpread/TypedSpread.tsx").controls,
  ]).toEqual([expect.stringContaining('role="tab"')])
  expect([
    ...readFacts("RoleOnComponent/RoleOnComponent.tsx")
      .controls,
  ]).toEqual([expect.stringContaining('role="switch"')])
  expect(
    report.flagged.has("OpenSpread/OpenSpread.tsx"),
  ).toBe(false)
  expect(report.flagged.has("Panel/Panel.tsx")).toBe(false)
})

test("a state-kind hook counts through a namespace import and through a ui module that passes it on", () => {
  expect([
    ...readFacts("LogicNamespace/LogicNamespace.tsx")
      .stateHooks,
  ]).toEqual(["useVisibility"])
  expect(
    [
      ...readFacts("ReExportedHook/ReExportedHook.tsx")
        .stateHooks,
    ].sort(),
  ).toEqual(["useStatus", "useVisibility"])
})

test("a native dialog and a focusable element with a press handler are controls, and a focusable scroll region is not", () => {
  expect([
    ...readFacts("NativeDialog/NativeDialog.tsx").controls,
  ]).toEqual([expect.stringContaining("<dialog>")])
  expect([
    ...readFacts("ClickableDiv/ClickableDiv.tsx").controls,
  ]).toEqual([
    expect.stringContaining(
      "a focusable <div> with a press handler",
    ),
  ])
  expect(
    report.flagged.has("ScrollRegion/ScrollRegion.tsx"),
  ).toBe(false)
})

test("the reader does not follow a dynamic import, so a lazy component's module answers in its own row", () => {
  const lazyPanel = readFacts("LazyPanel/LazyPanel.tsx")

  expect([...lazyPanel.composes]).not.toContain(
    "SwitchLike/SwitchLike.tsx",
  )
  expect([...lazyPanel.controls]).toEqual([])
  expect(
    report.flagged.has("SwitchLike/SwitchLike.tsx"),
  ).toBe(true)
})

test("a seam hook read as a value, and never called, still counts as registering", () => {
  expect([
    ...readFacts("UncalledHook/UncalledHook.tsx").registers,
  ]).toEqual(["useAgentControl"])
})
