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

test("a seam part or a seam helper contributes, and a scope alone does not", () => {
  expect([
    ...readFacts("Contributes/Contributes.tsx").contributes,
  ]).toEqual(["trackAgentControlPart"])
  expect([
    ...readFacts("Linked/Linked.tsx").contributes,
  ]).toEqual(["linkPart.ts#linkPart"])

  const scoped = readFacts("Scoped/Scoped.tsx")

  expect([...scoped.contributes]).toEqual([])
  expect([...scoped.registers]).toEqual([])
  expect([...scoped.scopes]).toEqual(["AgentRowScope"])
})
