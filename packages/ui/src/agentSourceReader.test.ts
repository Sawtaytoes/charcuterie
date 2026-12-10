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

import {
  readContributorProblems,
  readExemptionProblems,
  readSourceRule,
} from "../scripts/agentSourceRule.ts"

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
  "Requires/Requires.tsx": `
    import { requireAgentElement } from "@charcuterie/logic/agent/react"
    const read = () => { try { return requireAgentElement(null, "x", "y") } catch { return null } }
    export const Requires = () => <button type="button">{String(read())}</button>
  `,
  "Composite/Composite.tsx": `
    import { AgentCompositeScope } from "@charcuterie/logic/agent/react"
    export const Composite = () => <AgentCompositeScope descriptor={{ getElement: () => null }}><button type="button">Go</button></AgentCompositeScope>
  `,
  "Attaches/Attaches.tsx": `
    import { attachAgentElement } from "@charcuterie/logic/agent/react"
    export const Attaches = () => <button ref={attachAgentElement as never} type="button">Go</button>
  `,
  "namedDefault.ts": `
    import { useVisibility } from "@charcuterie/logic/react"
    export default function useHelper() { return useVisibility() }
  `,
  "unnamedDefault.ts": `
    import { useStatus } from "@charcuterie/logic/react"
    export default function () { return useStatus() }
  `,
  "DefaultHooks/DefaultHooks.tsx": `
    import useHelper from "../namedDefault.ts"
    import useOther from "../unnamedDefault.ts"
    export const DefaultHooks = () => <div>{String([useHelper(), useOther()])}</div>
  `,
  "logicAll.ts": `
    export * as logic from "@charcuterie/logic/react"
  `,
  "NamespaceReExport/NamespaceReExport.tsx": `
    import { logic } from "../logicAll.ts"
    export const NamespaceReExport = () => <div>{String(logic.useVisibility())}</div>
  `,
  "Destructured/Destructured.tsx": `
    import * as L from "@charcuterie/logic/react"
    const { useVisibility } = L
    export const Destructured = () => <div>{String(useVisibility())}</div>
  `,
  "LocalDestructured/LocalDestructured.tsx": `
    import * as L from "@charcuterie/logic/react"
    export const LocalDestructured = () => { const { useStatus: read } = L; return <div>{String(read())}</div> }
  `,
  "KeyedHook/KeyedHook.tsx": `
    import * as L from "@charcuterie/logic/react"
    export const KeyedHook = () => <div>{String(L["useVisibility"]())}</div>
  `,
  "ComputedHook/ComputedHook.tsx": `
    import * as L from "@charcuterie/logic/react"
    export const ComputedHook = ({ name }: { name: string }) => <div>{String(L[name as "useVisibility"]())}</div>
  `,
  "PassedLogic/PassedLogic.tsx": `
    import * as L from "@charcuterie/logic/react"
    const run = (hooks: unknown) => hooks
    export const PassedLogic = () => <div>{String(run(L))}</div>
  `,
  "UiNamespace/UiNamespace.tsx": `
    import * as cycle from "../cycleA.ts"
    export const UiNamespace = () => <div>{String(cycle.first())}</div>
  `,
  "AliasedFactory/AliasedFactory.tsx": `
    import * as React from "react"
    const h = React.createElement
    export const AliasedFactory = () => h("button", null, "Go")
  `,
  "LocalFactory/LocalFactory.tsx": `
    import React from "react"
    export const LocalFactory = () => { const make = React.createElement; return make("select") }
  `,
  "DestructuredFactory/DestructuredFactory.tsx": `
    import * as React from "react"
    const { createElement } = React
    export const DestructuredFactory = () => createElement("input")
  `,
  "FactoryValue/FactoryValue.tsx": `
    import { createElement } from "react"
    export const FactoryValue = ({ tags }: { tags: string[] }) => tags.map(createElement as never)
  `,
  "SwitchDefault/SwitchDefault.tsx": `
    export default function SwitchDefault() { return <button role="switch" type="button">On</button> }
  `,
  "LazyDefault/LazyDefault.tsx": `
    import { lazy } from "react"
    // Typed as \`lazy\` would type it with React's types installed.
    const Inner: (props: object) => null = lazy(() => import("../SwitchDefault/SwitchDefault.tsx"))
    export const LazyDefault = () => <Inner />
  `,
  "Owner/Owner.tsx": `
    import { useAgentControl } from "@charcuterie/logic/agent/react"
    import { Member } from "../Member/Member.tsx"
    import { Stateful } from "../Stateful/Stateful.tsx"
    export const Owner = () => <div ref={useAgentControl(undefined, "Owner", "button")}><Member /><Stateful /></div>
  `,
  "Member/Member.tsx": `
    export const Member = () => <button type="button">One</button>
  `,
  "Stateful/Stateful.tsx": `
    import { useSinglePicker } from "@charcuterie/logic/react"
    export const Stateful = () => <button type="button">{String(useSinglePicker())}</button>
  `,
  "Listed/Listed.tsx": `
    export const Listed = () => <button type="button">Go</button>
  `,
  "ListedWrapper/ListedWrapper.tsx": `
    import { Registered } from "../Registered/Registered.tsx"
    export const ListedWrapper = () => <div><Registered /><input /></div>
  `,
  "TextLike/TextLike.tsx": `
    import { Registered } from "../Registered/Registered.tsx"
    export const TextLike = () => <div><input /><Registered /></div>
  `,
  "TrackedOwner/TrackedOwner.tsx": `
    import { useAgentControl } from "@charcuterie/logic/agent/react"
    import { Tracked } from "../Tracked/Tracked.tsx"
    export const TrackedOwner = () => <div ref={useAgentControl(undefined, "TrackedOwner", "text")}><Tracked /></div>
  `,
  "Bystander/Bystander.tsx": `
    import { Attaches } from "../Attaches/Attaches.tsx"
    export const Bystander = () => <section><Attaches /></section>
  `,
  "Scheduled/Scheduled.tsx": `
    export const Scheduled = () => <button type="button">Go</button>
  `,
  "NamedOnly/NamedOnly.tsx": `
    import { Registered } from "../Registered/Registered.tsx"
    const named = Registered
    export const NamedOnly = () => <button type="button">{String(Boolean(named))}</button>
  `,
  "QuietPart/QuietPart.tsx": `
    import { trackAgentElement } from "@charcuterie/logic/agent/react"
    export const QuietPart = () => <span ref={trackAgentElement as never}>Part</span>
  `,
  "QuietOwner/QuietOwner.tsx": `
    import { useAgentControl } from "@charcuterie/logic/agent/react"
    import { QuietPart } from "../QuietPart/QuietPart.tsx"
    export const QuietOwner = () => <button ref={useAgentControl(undefined, "QuietOwner", "button")} type="button">{String(Boolean(QuietPart))}</button>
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

test("a lazy component's module is composed when the loader names its export, and not when `import()` returns its default", () => {
  expect([
    ...readFacts("LazyPanel/LazyPanel.tsx").composes,
  ]).toEqual(["SwitchLike/SwitchLike.tsx"])

  const lazyDefault = readFacts(
    "LazyDefault/LazyDefault.tsx",
  )

  expect([...lazyDefault.composes]).toEqual([])
  expect([...lazyDefault.controls]).toEqual([])
  expect(
    report.flagged.has("SwitchDefault/SwitchDefault.tsx"),
  ).toBe(true)
})

test("a seam hook read as a value, and never called, still counts as registering", () => {
  expect([
    ...readFacts("UncalledHook/UncalledHook.tsx").registers,
  ]).toEqual(["useAgentControl"])
})

test("only a seam export that keeps an element or a part for an entry contributes: a lookup and a composite scope do not", () => {
  expect([
    ...readFacts("Attaches/Attaches.tsx").contributes,
  ]).toEqual(["attachAgentElement"])

  expect([
    ...readFacts("Requires/Requires.tsx").contributes,
  ]).toEqual([])

  const composite = readFacts("Composite/Composite.tsx")

  expect([...composite.contributes]).toEqual([])
  expect([...composite.registers]).toEqual([])
  expect([...composite.scopes]).toEqual([
    "AgentCompositeScope",
  ])
})

test("a state-kind hook counts through a default export, named or not", () => {
  expect(
    [
      ...readFacts("DefaultHooks/DefaultHooks.tsx")
        .stateHooks,
    ].sort(),
  ).toEqual(["useStatus", "useVisibility"])
})

test("a state-kind hook counts through a namespace re-export, a destructured namespace, and a keyed member", () => {
  for (const [module, hook] of [
    [
      "NamespaceReExport/NamespaceReExport.tsx",
      "useVisibility",
    ],
    ["Destructured/Destructured.tsx", "useVisibility"],
    [
      "LocalDestructured/LocalDestructured.tsx",
      "useStatus",
    ],
    ["KeyedHook/KeyedHook.tsx", "useVisibility"],
  ] as const) {
    expect(
      [...readFacts(module).stateHooks],
      module,
    ).toEqual([hook])
  }
})

test("a logic namespace read with a computed key, or passed on whole, counts as a state-kind hook", () => {
  expect([
    ...readFacts("ComputedHook/ComputedHook.tsx")
      .stateHooks,
  ]).toEqual([expect.stringContaining("a computed member")])

  expect([
    ...readFacts("PassedLogic/PassedLogic.tsx").stateHooks,
  ]).toEqual([expect.stringContaining("passed on whole")])
})

test("a helper called through a ui module's namespace brings its facts", () => {
  expect([
    ...readFacts("UiNamespace/UiNamespace.tsx").stateHooks,
  ]).toEqual(["useVisibility"])
})

test("React's createElement counts through a const, a destructuring, and a default import, and counts as a control when used as a value", () => {
  for (const [module, tag] of [
    ["AliasedFactory/AliasedFactory.tsx", "<button>"],
    ["LocalFactory/LocalFactory.tsx", "<select>"],
    [
      "DestructuredFactory/DestructuredFactory.tsx",
      "<input>",
    ],
  ] as const) {
    expect([...readFacts(module).controls], module).toEqual(
      [expect.stringContaining(tag)],
    )
  }

  expect([
    ...readFacts("FactoryValue/FactoryValue.tsx").controls,
  ]).toEqual([expect.stringContaining("used as a value")])
})

/** A design with a kinds table and a delivery list, as the real one has. */
const design = [
  "# A design",
  "",
  "### The kinds and their value types",
  "",
  "| Kind | Components | `value` | Verbs | Phase |",
  "| --- | --- | --- | --- | --- |",
  "| `button` | `Registered`, `Listed`, `ListedWrapper`, `NamedOnly` | none | `press` | 4 |",
  "| `link` | `TextLink` | `href` | `press` | 5 |",
  "| `text` | `TextLike` | `string` | `setValue` | 5 |",
  "| `visibility` | `Popup` | `isOpen` | `close` | 8 |",
  "",
  "## Delivery: small pull requests",
  "",
  "4. **Buttons register**: the plain buttons.",
  "5. **Controls register**: links, and the text fields.",
  "8. **Overlays**: `Popup` and `Scheduled` entries, and the Remove button's declared edge.",
  "9. **Transports**: the in-page object.",
  "",
  "## Sources",
].join("\n")

const readProblems = (
  exemptions: Parameters<
    typeof readExemptionProblems
  >[0]["exemptions"],
) =>
  readExemptionProblems({
    builtPhase: 5,
    design,
    exemptions,
    report,
  })

const NOTE = "A note long enough to be a reason."

test("a part's owner must render it and register, and a part holds no state of its own", () => {
  expect(
    readProblems({
      "Member/Member.tsx": {
        note: NOTE,
        of: "Owner/Owner.tsx",
        reason: "part",
      },
    }),
  ).toEqual([])

  expect(
    readProblems({
      "Native/Native.tsx": {
        note: NOTE,
        of: "Owner/Owner.tsx",
        reason: "part",
      },
      "Stateful/Stateful.tsx": {
        note: NOTE,
        of: "Owner/Owner.tsx",
        reason: "part",
      },
    }),
  ).toEqual([
    "Native/Native.tsx: Owner/Owner.tsx does not render it",
    expect.stringMatching(
      /^Stateful\/Stateful\.tsx: it calls useSinglePicker itself/,
    ),
  ])
})

test("an overdue row names a built phase whose delivery item names a kind the kinds table lists", () => {
  expect(
    readProblems({
      "Native/Native.tsx": {
        kind: "link",
        note: NOTE,
        phase: 5,
        reason: "overdue",
      },
      "TextLike/TextLike.tsx": {
        kind: "text",
        note: NOTE,
        phase: 5,
        reason: "overdue",
      },
    }),
  ).toEqual([])

  expect(
    readProblems({
      "AnchorHref/AnchorHref.tsx": {
        kind: "link",
        note: NOTE,
        phase: 8,
        reason: "overdue",
      },
      "Listed/Listed.tsx": {
        kind: "checkbox",
        note: NOTE,
        phase: 5,
        reason: "overdue",
      },
      "Native/Native.tsx": {
        kind: "button",
        note: NOTE,
        phase: 5,
        reason: "overdue",
      },
    }),
  ).toEqual([
    'AnchorHref/AnchorHref.tsx: phase 8 is not built yet, so give it reason "phase"',
    "AnchorHref/AnchorHref.tsx: the kinds table's Phase column for link does not list phase 8",
    "Listed/Listed.tsx: the kinds table has no kind checkbox",
    "Native/Native.tsx: the kinds table's Phase column for button does not list phase 5",
  ])
})

test("a phase row names a later phase that the kinds table's Phase column lists for its kind", () => {
  expect(
    readProblems({
      "Scheduled/Scheduled.tsx": {
        kind: "visibility",
        note: NOTE,
        phase: 8,
        reason: "phase",
      },
    }),
  ).toEqual([])

  expect(
    readProblems({
      "Listed/Listed.tsx": {
        kind: "button",
        note: NOTE,
        phase: 9,
        reason: "phase",
      },
      "Native/Native.tsx": {
        kind: "visibility",
        note: NOTE,
        phase: 10,
        reason: "phase",
      },
      "Registered/Registered.tsx": {
        kind: "button",
        note: NOTE,
        phase: 5,
        reason: "phase",
      },
    }),
  ).toEqual([
    "Listed/Listed.tsx: the kinds table's Phase column for button does not list phase 9",
    "Native/Native.tsx: the design's delivery list has no phase 10",
    "Registered/Registered.tsx: phase 5 is built, so the entry is due now",
    "Registered/Registered.tsx: the kinds table's Phase column for button does not list phase 5",
  ])

  // Phase 8's item mentions "the Remove button's declared edge", but
  // the Phase column does not list phase 8 for `button`, so a button
  // cannot wait for the overlays phase.
  expect(
    readProblems({
      "Listed/Listed.tsx": {
        kind: "button",
        note: NOTE,
        phase: 8,
        reason: "phase",
      },
    }),
  ).toEqual([
    "Listed/Listed.tsx: the kinds table's Phase column for button does not list phase 8",
  ])
})

test("a noEntry component the kinds table lists must render a registering module the table lists under the same kind", () => {
  expect(
    readProblems({
      "ListedWrapper/ListedWrapper.tsx": {
        note: NOTE,
        reason: "noEntry",
      },
      "Native/Native.tsx": {
        note: NOTE,
        reason: "noEntry",
      },
    }),
  ).toEqual([])

  expect(
    readProblems({
      "Listed/Listed.tsx": {
        note: NOTE,
        reason: "noEntry",
      },
      "TextLike/TextLike.tsx": {
        note: NOTE,
        reason: "noEntry",
      },
    }),
  ).toEqual([
    expect.stringMatching(
      /^Listed\/Listed\.tsx: the kinds table lists `Listed` under button/,
    ),
    expect.stringMatching(
      /^TextLike\/TextLike\.tsx: the kinds table lists `TextLike` under text/,
    ),
  ])

  // Naming the registering component as a value is not rendering it.
  expect(
    readProblems({
      "NamedOnly/NamedOnly.tsx": {
        note: NOTE,
        reason: "noEntry",
      },
    }),
  ).toEqual([
    expect.stringMatching(
      /^NamedOnly\/NamedOnly\.tsx: the kinds table lists `NamedOnly` under button/,
    ),
  ])
})

test("an unscheduled row is not a component the delivery list names, and every note says something", () => {
  expect(
    readProblems({
      "Native/Native.tsx": {
        note: NOTE,
        reason: "unscheduled",
      },
    }),
  ).toEqual([])

  expect(
    readProblems({
      "Native/Native.tsx": {
        note: "Soon.",
        reason: "noEntry",
      },
      "Scheduled/Scheduled.tsx": {
        note: NOTE,
        reason: "unscheduled",
      },
    }),
  ).toEqual([
    "Native/Native.tsx: its note is too short to be a reason",
    "Scheduled/Scheduled.tsx: the design's delivery list names `Scheduled`, so give it that phase",
  ])
})

test("every contributing module must be listed, still contribute, and have an owner that renders it and registers", () => {
  expect(
    readContributorProblems({ contributors: {}, report }),
  ).toEqual(
    expect.arrayContaining([
      "Attaches/Attaches.tsx: it contributes to an entry, so list it in `contributors` with the module whose entry it is",
      "Tracked/Tracked.tsx: it contributes to an entry, so list it in `contributors` with the module whose entry it is",
      // It renders no control, so the rule does not cover it, and it
      // must still be listed.
      "QuietPart/QuietPart.tsx: it contributes to an entry, so list it in `contributors` with the module whose entry it is",
    ]),
  )

  expect(
    report.flagged.has("QuietPart/QuietPart.tsx"),
  ).toBe(false)

  // Its owner names it only as a value, which is not rendering it.
  expect(
    readContributorProblems({
      contributors: {
        "QuietPart/QuietPart.tsx": {
          note: NOTE,
          of: "QuietOwner/QuietOwner.tsx",
        },
      },
      report,
    }).filter((problem) =>
      problem.startsWith("QuietPart/"),
    ),
  ).toEqual([
    "QuietPart/QuietPart.tsx: QuietOwner/QuietOwner.tsx does not render it",
  ])

  const problems = readContributorProblems({
    contributors: {
      "Attaches/Attaches.tsx": {
        note: NOTE,
        of: "Bystander/Bystander.tsx",
      },
      "Native/Native.tsx": {
        note: NOTE,
        of: "TrackedOwner/TrackedOwner.tsx",
      },
      "Tracked/Tracked.tsx": {
        note: NOTE,
        of: "TrackedOwner/TrackedOwner.tsx",
      },
    },
    report,
  }).filter((problem) =>
    /^(Attaches|Native|Tracked)\//.test(problem),
  )

  expect(problems).toEqual([
    "Attaches/Attaches.tsx: Bystander/Bystander.tsx does not register, and is not listed with an owner that does, so nothing holds what it contributes",
    "Native/Native.tsx: it does not contribute now, so remove its row",
    "Native/Native.tsx: TrackedOwner/TrackedOwner.tsx does not render it",
  ])
})
