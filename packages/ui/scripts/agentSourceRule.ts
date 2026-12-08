/**
 * The agent bridge's source rule, read from the TypeScript source with
 * the compiler: which `ui` modules call a state-kind hook or render a
 * control, and which of them register an entry or contribute to one.
 * `src/agentSourceRule.test.ts` holds the rule and its exemption list;
 * this file only reads the source. It sits outside `src`, so the
 * package does not ship it.
 *
 * The unit is a module that renders: a file with JSX or a React
 * `createElement` call, or one that calls a function that renders, as
 * `IconButton` calls `useButtonElement`. A module that only holds
 * hooks or helpers is not a unit; its facts reach the modules that
 * call it. Facts move between modules along references:
 *
 * - A **call**, or a value reference to a lowercase name, such as a
 *   hook, a render helper, or an editor extension, brings the target's
 *   facts into the caller: `IconButton` calls `useButtonElement`, so
 *   it registers, and `Picker` calls `renderButtonElement`, so it
 *   renders a native `<button>`.
 * - A **render**, a JSX tag or a value reference to a capitalized
 *   name, only records that the module composes the target. The target
 *   answers for its own controls in its own row.
 *
 * A reference inside one module is always a call: the module is the
 * unit, so its helpers' facts are its own.
 */

import { existsSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"

import ts from "typescript"

/** The seam's hooks that register an entry, or contribute it to an enclosing composite. */
export const registeringHooks: ReadonlySet<string> =
  new Set([
    "useAgentControl",
    "useAgentEntry",
    "useAgentEntryNode",
    "useBuiltAgentControl",
    "useBuiltAgentEntry",
    "useBuiltAgentEntryInComposite",
    "useBuiltAgentEntryNode",
    "useBuiltAgentEntryNodeInComposite",
    "useNativeAgentControl",
  ])

/**
 * The seam's exports that hand an element or a part to an entry
 * another component registers. A scope (a row, a place, a region)
 * adds structure, not an entry, so it is not here.
 */
export const contributingExports: ReadonlySet<string> =
  new Set([
    "AgentCompositeScope",
    "attachAgentElement",
    "requireAgentElement",
    "trackAgentControlPart",
    "trackAgentElement",
  ])

/** The seam's scopes: structure around entries, reported but never enough alone. */
export const scopeExports: ReadonlySet<string> = new Set([
  "AgentOwnedPlaceScope",
  "AgentPlaceScope",
  "AgentRegion",
  "AgentRowScope",
])

const SEAM = "@charcuterie/logic/agent/react"

/** The entries `@charcuterie/logic` serves its React hooks and cores from. */
const LOGIC_ENTRIES: ReadonlySet<string> = new Set([
  "@charcuterie/logic",
  "@charcuterie/logic/core",
  "@charcuterie/logic/react",
])

/** Native elements that are controls. `<a>` counts only with an `href` or a spread. */
export const controlTags: ReadonlySet<string> = new Set([
  "a",
  "button",
  "input",
  "select",
  "summary",
  "textarea",
])

/**
 * ARIA's widget roles, composite widget roles, and the two window
 * roles an overlay entry is for. A structure role, such as `status`,
 * `group`, `img`, `row`, or `tabpanel`, is not a control.
 */
export const controlRoles: ReadonlySet<string> = new Set([
  "alertdialog",
  "button",
  "checkbox",
  "combobox",
  "dialog",
  "grid",
  "gridcell",
  "link",
  "listbox",
  "menu",
  "menubar",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "radiogroup",
  "scrollbar",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "tablist",
  "textbox",
  "tree",
  "treegrid",
  "treeitem",
])

/**
 * Components from other packages that render no control, each with
 * why: they place, portal, or trap focus around the caller's children,
 * or draw a chart. Any other component from another package counts as
 * a control, because the check cannot read inside it.
 */
export const externalNonControls: ReadonlyMap<
  string,
  string
> = new Map([
  ["react#Fragment", "groups its children"],
  ["react#Profiler", "measures its children"],
  ["react#StrictMode", "checks its children"],
  ["react#Suspense", "waits for its children"],
  [
    "@floating-ui/react#FloatingFocusManager",
    "keeps focus inside the caller's panel",
  ],
  [
    "@floating-ui/react#FloatingOverlay",
    "draws the backdrop behind the caller's panel",
  ],
  [
    "@floating-ui/react#FloatingPortal",
    "moves the caller's panel to the end of the body",
  ],
  [
    "@charcuterie/logic/charts/react#ChartPlot",
    "draws an SVG chart with no control",
  ],
  [
    "@charcuterie/logic/charts/react#ComparisonPlot",
    "draws an SVG chart with no control",
  ],
])

export type ModuleFacts = {
  /** Other modules it renders, by path from `src`. */
  composes: Set<string>
  /** Seam parts it hands to another component's entry. */
  contributes: Set<string>
  /** Native controls, control roles, and other packages' components. */
  controls: Set<string>
  /** The registering hooks it reaches. */
  registers: Set<string>
  /**
   * The declarations that render JSX or call React's `createElement`,
   * its own or through a function it calls, such as `IconButton`'s
   * call to `useButtonElement`.
   */
  renders: Set<string>
  /** The seam scopes it renders. */
  scopes: Set<string>
  /** The state-kind hooks and cores it reaches. */
  stateHooks: Set<string>
}

export type SourceRuleReport = {
  /**
   * The modules the rule covers: each calls a state-kind hook, renders
   * a control, or renders a module that does.
   */
  flagged: ReadonlySet<string>
  /** Every module that renders, by path from `src`, with its facts. */
  modules: Map<string, ModuleFacts>
  /** The state-kind hook and core names the check looked for. */
  stateHookNames: ReadonlySet<string>
}

type Declaration = {
  key: string
  module: string
  node: ts.Node
}

type Edge = {
  isRender: boolean
  target: string
}

type DirectFacts = Omit<ModuleFacts, "composes"> & {
  edges: Edge[]
}

const emptyFacts = (): DirectFacts => ({
  contributes: new Set(),
  controls: new Set(),
  edges: [],
  registers: new Set(),
  renders: new Set(),
  scopes: new Set(),
  stateHooks: new Set(),
})

const toCapitalized = (word: string) =>
  `${word.charAt(0).toUpperCase()}${word.slice(1)}`

/**
 * The state-kind hooks and cores, from the engine's own `AgentKind`:
 * `use<Kind>` from `logic`'s React entry and `create<Kind>` from its
 * core, for each kind that has one. Read from `logic`'s source, so a
 * new kind with a hook joins the rule without an edit here.
 */
export const readStateHookNames = (
  logicSourceDirectory: string,
): Set<string> => {
  const typesFile = ts.createSourceFile(
    "types.ts",
    ts.sys.readFile(
      join(logicSourceDirectory, "agent", "types.ts"),
    ) ?? "",
    ts.ScriptTarget.Latest,
    true,
  )

  const kindAlias = typesFile.statements.find(
    (statement): statement is ts.TypeAliasDeclaration =>
      ts.isTypeAliasDeclaration(statement) &&
      statement.name.text === "AgentKind",
  )

  if (!kindAlias || !ts.isUnionTypeNode(kindAlias.type)) {
    throw new Error(
      "logic's agent/types.ts no longer declares AgentKind as a union of strings.",
    )
  }

  const kinds = kindAlias.type.types.flatMap((member) =>
    ts.isLiteralTypeNode(member) &&
    ts.isStringLiteral(member.literal)
      ? [member.literal.text]
      : [],
  )

  const readExports = (file: string) => {
    const source = ts.createSourceFile(
      file,
      ts.sys.readFile(file) ?? "",
      ts.ScriptTarget.Latest,
      true,
    )

    return new Set(
      source.statements.flatMap((statement) =>
        ts.isExportDeclaration(statement) &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause)
          ? statement.exportClause.elements.map(
              (element) => element.name.text,
            )
          : [],
      ),
    )
  }

  const reactExports = readExports(
    join(logicSourceDirectory, "react", "index.ts"),
  )

  const coreExports = readExports(
    join(logicSourceDirectory, "core", "index.ts"),
  )

  return new Set(
    kinds.flatMap((kind) =>
      [
        `use${toCapitalized(kind)}`,
        `create${toCapitalized(kind)}`,
      ].filter(
        (name) =>
          reactExports.has(name) || coreExports.has(name),
      ),
    ),
  )
}

const resolveRelative = (
  fromFile: string,
  specifier: string,
): string | undefined => {
  const base = resolve(dirname(fromFile), specifier)

  return [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ].find((candidate) => existsSync(candidate))
}

/**
 * A value reference to a component, such as `renderItem={Row}` or
 * `memo(Row)`, renders it; a reference to anything else, such as a
 * hook passed along or a constant, is read as a call. A component's
 * name is PascalCase, so `CATEGORICAL_SEQUENCE` is not one.
 */
const getIsComponentName = (name: string) =>
  /^[A-Z]/.test(name) && /[a-z]/.test(name)

const getIsInTypePosition = (node: ts.Node) => {
  let current: ts.Node | undefined = node.parent

  while (current) {
    if (
      ts.isTypeNode(current) ||
      ts.isTypeAliasDeclaration(current) ||
      ts.isInterfaceDeclaration(current) ||
      ts.isHeritageClause(current)
    ) {
      return true
    }

    current = current.parent
  }

  return false
}

/** Every string a type can be, or `undefined` when one of its members is not a string literal. */
const readStringLiterals = (
  type: ts.Type,
): string[] | undefined => {
  const members = type.isUnion() ? type.types : [type]

  const values: string[] = []

  for (const member of members) {
    if (member.isStringLiteral()) {
      values.push(member.value)
    } else if (
      !(
        member.flags &
        (ts.TypeFlags.Undefined |
          ts.TypeFlags.Null |
          ts.TypeFlags.BooleanLiteral)
      )
    ) {
      return undefined
    }
  }

  return values
}

/**
 * Reads every module under `sourceDirectory` that the program holds,
 * except tests, stories, and story and test helpers.
 */
export const readSourceRule = ({
  logicSourceDirectory,
  program,
  sourceDirectory,
}: {
  logicSourceDirectory: string
  program: ts.Program
  sourceDirectory: string
}): SourceRuleReport => {
  const checker = program.getTypeChecker()

  const stateHookNames = readStateHookNames(
    logicSourceDirectory,
  )

  const sourceFiles = program
    .getSourceFiles()
    .filter(
      (file) =>
        file.fileName.startsWith(`${sourceDirectory}/`) &&
        !file.isDeclarationFile &&
        !/\.(test|stories|storyHelpers|testHelpers)\.tsx?$/.test(
          file.fileName,
        ),
    )

  const toModule = (fileName: string) =>
    relative(sourceDirectory, fileName)

  const byFileName = new Map(
    sourceFiles.map((file) => [file.fileName, file]),
  )

  /** `module#name` for each top-level declaration. */
  const declarations = new Map<string, Declaration>()

  /** The declaration node each top-level name's symbol points at. */
  const declarationKeys = new Map<ts.Node, string>()

  for (const file of sourceFiles) {
    const module = toModule(file.fileName)

    const add = (
      name: string,
      node: ts.Node,
      at: ts.Node,
    ) => {
      const key = `${module}#${name}`

      declarations.set(key, { key, module, node })
      declarationKeys.set(at, key)
    }

    for (const statement of file.statements) {
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList
          .declarations) {
          if (ts.isIdentifier(declaration.name)) {
            add(
              declaration.name.text,
              declaration,
              declaration,
            )
          }
        }
      } else if (
        (ts.isFunctionDeclaration(statement) ||
          ts.isClassDeclaration(statement)) &&
        statement.name
      ) {
        add(statement.name.text, statement, statement)
      } else if (ts.isExportAssignment(statement)) {
        add("default", statement, statement)
      } else if (
        !ts.isImportDeclaration(statement) &&
        !ts.isExportDeclaration(statement) &&
        !ts.isTypeAliasDeclaration(statement) &&
        !ts.isInterfaceDeclaration(statement)
      ) {
        // Code at the top of a module belongs to the module.
        add(`<top ${statement.pos}>`, statement, statement)
      }
    }
  }

  /**
   * The declaration an export of a `ui` module names, through
   * `export { … } from` and `export *`.
   */
  const resolveExport = (
    fileName: string,
    name: string,
    seen = new Set<string>(),
  ): string | undefined => {
    const seenKey = `${fileName}#${name}`

    if (seen.has(seenKey)) {
      return undefined
    }

    seen.add(seenKey)

    const file = byFileName.get(fileName)

    if (!file) {
      return undefined
    }

    const own = `${toModule(fileName)}#${name}`

    if (declarations.has(own)) {
      return own
    }

    for (const statement of file.statements) {
      if (!ts.isExportDeclaration(statement)) {
        continue
      }

      const from =
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier)
          ? statement.moduleSpecifier.text
          : undefined

      if (
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause)
      ) {
        for (const element of statement.exportClause
          .elements) {
          if (element.name.text !== name) {
            continue
          }

          const original =
            element.propertyName?.getText(file) ?? name

          if (!from) {
            return resolveExport(fileName, original, seen)
          }

          const target = from.startsWith(".")
            ? resolveRelative(fileName, from)
            : undefined

          return target
            ? resolveExport(target, original, seen)
            : undefined
        }
      } else if (!statement.exportClause && from) {
        const target = from.startsWith(".")
          ? resolveRelative(fileName, from)
          : undefined

        const found = target
          ? resolveExport(target, name, seen)
          : undefined

        if (found) {
          return found
        }
      }
    }

    return undefined
  }

  type Resolved =
    | { declaration: string; type: "ui" }
    | { from: string; name: string; type: "external" }
    | { type: "local" }

  /** What an identifier in code refers to. */
  const resolveIdentifier = (
    identifier: ts.Identifier,
  ): Resolved | undefined => {
    const symbol = ts.isShorthandPropertyAssignment(
      identifier.parent,
    )
      ? checker.getShorthandAssignmentValueSymbol(
          identifier.parent,
        )
      : checker.getSymbolAtLocation(identifier)

    const node = symbol?.declarations?.[0]

    if (!node) {
      return undefined
    }

    const topLevel = declarationKeys.get(node)

    if (topLevel) {
      return { declaration: topLevel, type: "ui" }
    }

    const importDeclaration =
      ts.isImportSpecifier(node) ||
      ts.isImportClause(node) ||
      ts.isNamespaceImport(node)
        ? (() => {
            let current: ts.Node = node

            while (!ts.isImportDeclaration(current)) {
              current = current.parent
            }

            return current
          })()
        : undefined

    if (importDeclaration) {
      const specifier = (
        importDeclaration.moduleSpecifier as ts.StringLiteral
      ).text

      const imported = ts.isImportSpecifier(node)
        ? (node.propertyName?.getText() ?? node.name.text)
        : ts.isImportClause(node)
          ? "default"
          : "*"

      if (specifier.startsWith(".")) {
        const target = resolveRelative(
          importDeclaration.getSourceFile().fileName,
          specifier,
        )

        const declaration = target
          ? resolveExport(target, imported)
          : undefined

        return declaration
          ? { declaration, type: "ui" }
          : { type: "local" }
      }

      return {
        from: specifier,
        name: imported,
        type: "external",
      }
    }

    return { type: "local" }
  }

  const getIsTagName = (node: ts.Node) =>
    (ts.isJsxOpeningElement(node.parent) ||
      ts.isJsxSelfClosingElement(node.parent) ||
      ts.isJsxClosingElement(node.parent)) &&
    node.parent.tagName === node

  const direct = new Map<string, DirectFacts>()

  /** Modules that import a value from the seam. */
  const seamModules = new Set<string>()

  /** Modules with JSX, or a call to React's `createElement`, of their own. */
  const renderingModules = new Set<string>()

  for (const declaration of declarations.values()) {
    const facts = emptyFacts()

    direct.set(declaration.key, facts)

    const file = declaration.node.getSourceFile()

    /** Where a node starts, for a message. */
    const describe = (node: ts.Node) =>
      `(${declaration.module}:${
        file.getLineAndCharacterOfPosition(node.getStart())
          .line + 1
      })`

    /** A tag's own text, such as `LinkElement`, for a message. */
    const describeTag = (at: ts.Node) =>
      ts.isJsxOpeningElement(at) ||
      ts.isJsxSelfClosingElement(at)
        ? `<${at.tagName.getText(file)}>`
        : ts.isCallExpression(at)
          ? `createElement(${at.arguments[0]?.getText(file) ?? ""})`
          : at.getText(file)

    /** A tag or `createElement` argument whose value is a tag name, or a component. */
    const readTag = (tag: ts.Node, at: ts.Node) => {
      if (ts.isStringLiteral(tag)) {
        return readIntrinsic(tag.text, at)
      }

      if (ts.isIdentifier(tag) && /^[a-z]/.test(tag.text)) {
        if (getIsTagName(tag)) {
          return readIntrinsic(tag.text, at)
        }
      }

      const base = ts.isPropertyAccessExpression(tag)
        ? tag.expression
        : tag

      if (ts.isIdentifier(base)) {
        const resolved = resolveIdentifier(base)

        if (resolved?.type === "ui") {
          facts.edges.push({
            isRender: true,
            target: resolved.declaration,
          })

          return
        }

        if (resolved?.type === "external") {
          readExternal(resolved, base, true)

          return
        }

        // `<Foo.Provider>` on a local context renders no control.
        if (
          ts.isPropertyAccessExpression(tag) &&
          tag.name.text === "Provider"
        ) {
          return
        }
      }

      readDynamicTag(tag, at)
    }

    const readIntrinsic = (name: string, at: ts.Node) => {
      if (!controlTags.has(name)) {
        return
      }

      if (name === "a") {
        const attributes =
          ts.isJsxOpeningElement(at) ||
          ts.isJsxSelfClosingElement(at)
            ? at.attributes.properties
            : undefined

        // Outside JSX, the props are not read: count it.
        if (
          attributes &&
          !attributes.some(
            (attribute) =>
              ts.isJsxSpreadAttribute(attribute) ||
              attribute.name.getText(file) === "href",
          )
        ) {
          return
        }
      }

      facts.controls.add(`<${name}> ${describe(at)}`)
    }

    /**
     * A local variable as a tag: read its type. Each member is a tag
     * name, a `ui` component, or unknown, and an unknown member counts
     * as a control.
     */
    const readDynamicTag = (tag: ts.Node, at: ts.Node) => {
      const type = checker.getTypeAtLocation(tag)

      const members = type.isUnion() ? type.types : [type]

      for (const member of members) {
        if (member.isStringLiteral()) {
          readIntrinsic(member.value, at)

          continue
        }

        if (
          member.flags &
          (ts.TypeFlags.Undefined | ts.TypeFlags.Null)
        ) {
          continue
        }

        const symbol = member.getSymbol()

        const node =
          symbol?.valueDeclaration ??
          symbol?.declarations?.[0]

        // A function component's type points at its arrow or
        // function; its top-level declaration is that node's
        // variable, when it has one.
        const owner =
          node && ts.isVariableDeclaration(node.parent)
            ? node.parent
            : node

        const key = owner
          ? declarationKeys.get(owner)
          : undefined

        if (key) {
          facts.edges.push({ isRender: true, target: key })
        } else {
          facts.controls.add(
            `an unknown tag ${describeTag(at)} ${describe(at)}, typed ${checker.typeToString(member)}`,
          )
        }
      }
    }

    const readExternal = (
      resolved: Extract<Resolved, { type: "external" }>,
      identifier: ts.Identifier,
      isRender: boolean,
    ) => {
      const { from, name } = resolved

      if (from === SEAM) {
        seamModules.add(declaration.module)

        if (registeringHooks.has(name)) {
          facts.registers.add(name)
        } else if (contributingExports.has(name)) {
          facts.contributes.add(name)
        } else if (scopeExports.has(name)) {
          facts.scopes.add(name)
        }

        return
      }

      if (
        LOGIC_ENTRIES.has(from) &&
        stateHookNames.has(name)
      ) {
        facts.stateHooks.add(name)

        return
      }

      if (
        isRender &&
        /^[A-Z]/.test(name) &&
        !externalNonControls.has(`${from}#${name}`)
      ) {
        facts.controls.add(
          `<${name}> from ${from}, which the check cannot read ${describe(identifier)}`,
        )
      }
    }

    const readRole = (attribute: ts.JsxAttribute) => {
      const initializer = attribute.initializer

      if (!initializer) {
        return
      }

      const values = ts.isStringLiteral(initializer)
        ? [initializer.text]
        : ts.isJsxExpression(initializer) &&
            initializer.expression
          ? readStringLiterals(
              checker.getTypeAtLocation(
                initializer.expression,
              ),
            )
          : undefined

      if (!values) {
        facts.controls.add(
          `a role that is not a known string ${describe(attribute)}`,
        )

        return
      }

      for (const value of values) {
        for (const role of value.split(/\s+/)) {
          if (controlRoles.has(role)) {
            facts.controls.add(
              `role="${role}" ${describe(attribute)}`,
            )
          }
        }
      }
    }

    const visit = (node: ts.Node): void => {
      if (ts.isTypeNode(node)) {
        return
      }

      if (
        ts.isJsxOpeningElement(node) ||
        ts.isJsxSelfClosingElement(node)
      ) {
        renderingModules.add(declaration.module)
        facts.renders.add(declaration.key)

        readTag(node.tagName, node)

        if (
          ts.isIdentifier(node.tagName) &&
          /^[a-z]/.test(node.tagName.text)
        ) {
          for (const attribute of node.attributes
            .properties) {
            if (!ts.isJsxAttribute(attribute)) {
              continue
            }

            const name = attribute.name.getText(file)

            if (name === "role") {
              readRole(attribute)
            } else if (name === "contentEditable") {
              facts.controls.add(
                `contentEditable ${describe(attribute)}`,
              )
            }
          }
        }
      }

      if (ts.isCallExpression(node)) {
        const callee = node.expression

        const calleeName = ts.isIdentifier(callee)
          ? callee
          : ts.isPropertyAccessExpression(callee)
            ? callee.name
            : undefined

        if (calleeName?.text === "createElement") {
          const resolved = ts.isIdentifier(callee)
            ? resolveIdentifier(callee)
            : undefined

          const isReact =
            resolved?.type === "external" &&
            resolved.from === "react"

          if (isReact) {
            renderingModules.add(declaration.module)
            facts.renders.add(declaration.key)
          }

          const [first] = node.arguments

          if (first) {
            readTag(first, node)
          }
        }
      }

      if (
        ts.isIdentifier(node) &&
        !getIsInTypePosition(node) &&
        !getIsTagName(node) &&
        !(
          ts.isPropertyAccessExpression(node.parent) &&
          node.parent.name === node
        ) &&
        !(
          ts.isPropertyAssignment(node.parent) &&
          node.parent.name === node
        ) &&
        !(
          ts.isJsxAttribute(node.parent) &&
          node.parent.name === node
        )
      ) {
        const resolved = resolveIdentifier(node)

        if (resolved?.type === "ui") {
          if (resolved.declaration !== declaration.key) {
            facts.edges.push({
              isRender: getIsComponentName(node.text),
              target: resolved.declaration,
            })
          }
        } else if (resolved?.type === "external") {
          // A value reference, not a render: a tag and a
          // `createElement` argument are read above.
          readExternal(resolved, node, false)
        }
      }

      ts.forEachChild(node, visit)
    }

    visit(declaration.node)
  }

  // Closure over calls, to a fixed point so a cycle is safe: a
  // declaration's facts include every declaration it calls, and what
  // those compose. A call into a seam helper, a module that imports
  // the seam and renders nothing, such as `pickerAgent.ts`,
  // contributes to the entry the helper links to.
  const closed = new Map<string, ModuleFacts>()

  for (const [key, own] of direct) {
    closed.set(key, {
      composes: new Set(),
      contributes: new Set(own.contributes),
      controls: new Set(own.controls),
      registers: new Set(own.registers),
      renders: new Set(own.renders),
      scopes: new Set(own.scopes),
      stateHooks: new Set(own.stateHooks),
    })
  }

  const fields = [
    "composes",
    "contributes",
    "controls",
    "registers",
    "renders",
    "scopes",
    "stateHooks",
  ] as const

  let isChanged = true

  while (isChanged) {
    isChanged = false

    for (const [key, own] of direct) {
      const result = closed.get(key)

      const module = declarations.get(key)?.module

      if (!result) {
        continue
      }

      const add = (
        field: (typeof fields)[number],
        value: string,
      ) => {
        if (!result[field].has(value)) {
          result[field].add(value)
          isChanged = true
        }
      }

      for (const edge of own.edges) {
        const targetModule = declarations.get(
          edge.target,
        )?.module

        if (!targetModule) {
          continue
        }

        if (edge.isRender && targetModule !== module) {
          add("composes", targetModule)

          continue
        }

        if (
          targetModule !== module &&
          seamModules.has(targetModule) &&
          !renderingModules.has(targetModule)
        ) {
          add("contributes", edge.target)
        }

        const target = closed.get(edge.target)

        for (const field of fields) {
          for (const value of target?.[field] ?? []) {
            add(field, value)
          }
        }
      }
    }
  }

  const modules = new Map<string, ModuleFacts>()

  // A module is a unit when it renders, itself or through a call.
  const units = new Set(
    [...declarations.values()]
      .filter(
        (declaration) =>
          (closed.get(declaration.key)?.renders.size ?? 0) >
          0,
      )
      .map((declaration) => declaration.module),
  )

  for (const declaration of declarations.values()) {
    if (!units.has(declaration.module)) {
      continue
    }

    const kept = modules.get(declaration.module) ?? {
      composes: new Set<string>(),
      contributes: new Set<string>(),
      controls: new Set<string>(),
      registers: new Set<string>(),
      renders: new Set<string>(),
      scopes: new Set<string>(),
      stateHooks: new Set<string>(),
    }

    for (const field of fields) {
      for (const value of closed.get(declaration.key)?.[
        field
      ] ?? []) {
        kept[field].add(value)
      }
    }

    kept.composes.delete(declaration.module)

    modules.set(declaration.module, kept)
  }

  // A module renders a control when it has one of its own, or
  // renders a module that does.
  const flagged = new Set(
    [...modules]
      .filter(
        ([, facts]) =>
          facts.controls.size > 0 ||
          facts.stateHooks.size > 0,
      )
      .map(([module]) => module),
  )

  let isGrowing = true

  while (isGrowing) {
    isGrowing = false

    for (const [module, facts] of modules) {
      if (
        !flagged.has(module) &&
        [...facts.composes].some((one) => flagged.has(one))
      ) {
        flagged.add(module)
        isGrowing = true
      }
    }
  }

  return { flagged, modules, stateHookNames }
}
