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
 *
 * A name is resolved through the checker's aliases: imports,
 * re-exports, default exports, `export * as`, and namespace imports,
 * of `ui` modules and of packages. A package member is followed
 * through a namespace (`logic.useVisibility`), a key (`L["useStatus"]`),
 * a destructuring (`const { useVisibility } = L`), and a `const` that
 * holds it (`const h = React.createElement`).
 *
 * Where the reader cannot tell, it counts what the code could be:
 *
 * - a tag or a role whose type is not a known string, and a component
 *   from another package that is not listed as safe, count as
 *   controls;
 * - a `logic` member read with a computed key, or a `logic` namespace
 *   passed on whole, counts as a state-kind hook;
 * - React's element calls used as a value and not called, a React
 *   member read with a computed key, and a React namespace passed on
 *   whole, count as controls.
 *
 * Its known limits, each a way a control can pass unseen or a module
 * can pass as registering when it does not:
 *
 * - It does not follow a dynamic `import()`. A `lazy` component whose
 *   loader names its module's export, as in
 *   `.then((module) => ({ default: module.Panel }))`, is composed. One
 *   whose loader returns the module's default export is not, so the
 *   module that renders it loses only the "composes" link. The
 *   imported module still has its own row.
 * - It reads no branch and no argument. A seam hook read as a value
 *   counts as registering even if nothing calls it, as in
 *   `const register = useAgentControl`, and so does a helper that
 *   reaches the seam only on a branch that never runs. So does
 *   `useAgentControl(ref, "X", null)`, though a `null` kind is the
 *   documented way to register nothing. The test pins the list of
 *   registering modules, so a new one is seen.
 * - It works per module: a module that registers one entry and renders
 *   a second, unregistered control passes.
 * - A role in a spread counts only when its type is a set of string
 *   literals. A component that passes on an open `string` role from its
 *   caller is not a control for that, since the caller's literal role
 *   is read where the caller writes it. A `tabIndex` in a spread is not
 *   read, so a spread focusable element with a press handler is missed.
 * - It reads only what the source writes as a tag, an attribute, or a
 *   props object. A role set with `setAttribute`, and markup set with
 *   `dangerouslySetInnerHTML`, are not read.
 * - `<video controls>`, `<audio controls>`, `<iframe>`, and a
 *   `<details>` with no `<summary>` are not counted as controls. Each
 *   holds controls that the browser draws, and the kinds table has no
 *   kind for any of them.
 * - "Contributes" means the module hands an element or a part to an
 *   entry. The reader does not check that what it hands is the control
 *   it renders.
 */

import { existsSync } from "node:fs"
import {
  basename,
  dirname,
  join,
  relative,
  resolve,
} from "node:path"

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
 * another component registers: each keeps an element, or a part of a
 * control, under that entry. Not here:
 *
 * - `requireAgentElement`, `findAgentElement`, and the readers: they
 *   look up what another call kept, and hand nothing to an entry.
 * - `AgentCompositeScope`: it merges the entries registered inside it
 *   into one. Rendering it registers none of the module's own
 *   controls, so a module that renders it still registers each through
 *   a hook, or hands it to an entry. It is a scope here.
 */
export const contributingExports: ReadonlySet<string> =
  new Set([
    "attachAgentElement",
    "trackAgentControlPart",
    "trackAgentElement",
  ])

/** The seam's scopes: structure around entries, reported but never enough alone. */
export const scopeExports: ReadonlySet<string> = new Set([
  "AgentCompositeScope",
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

/** The modules React's automatic JSX runtime is imported from. */
const JSX_RUNTIMES: ReadonlySet<string> = new Set([
  "react/jsx-dev-runtime",
  "react/jsx-runtime",
])

const JSX_FACTORIES: ReadonlySet<string> = new Set([
  "jsx",
  "jsxDEV",
  "jsxs",
])

/**
 * The name of a package member read with a key the check cannot read,
 * as in `logic[name]`. It counts as whatever that package could give:
 * a state-kind hook from `logic`, and an element call from React.
 */
const UNKNOWN_MEMBER = "<a computed member>"

/**
 * Handlers that make a focusable element a control with no role, as
 * in `<div tabIndex={0} onClick>`.
 */
const PRESS_HANDLERS: ReadonlySet<string> = new Set([
  "onClick",
  "onKeyDown",
  "onKeyUp",
  "onPointerDown",
  "onPointerUp",
])

/**
 * Native elements that are controls. `<a>` counts only with an `href`
 * or a spread. `<dialog>` is a window, as the `dialog` role is.
 */
export const controlTags: ReadonlySet<string> = new Set([
  "a",
  "button",
  "dialog",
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
 * why: they place, portal, or trap focus around the caller's children.
 * Any other component from another package counts as a control,
 * because the check cannot read inside it, even a chart: TanStack's
 * plots take focus for their keyboard tooltips.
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
])

export type ModuleFacts = {
  /**
   * Other modules it renders, by path from `src`. A component named
   * as a value, such as `const Tag = Button`, counts too, so the rule
   * covers what that value might render.
   */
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
  /**
   * The modules of `composes` that it renders as a tag: a JSX tag or
   * `createElement`'s first argument. A component only named as a
   * value is not here, so the checks that an owner renders a part, or
   * that a `noEntry` module renders its entry, need a real render.
   */
  tags: Set<string>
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
  /** Rendered as a tag, not only named as a value. */
  isTag?: boolean
  target: string
}

type DirectFacts = Omit<
  ModuleFacts,
  "composes" | "tags"
> & {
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
          } else {
            // A destructuring: its names resolve through the value.
            add(
              `<top ${declaration.pos}>`,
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

  type Resolved =
    | { declaration: string; type: "ui" }
    | { from: string; name: string; type: "external" }
    | { type: "local" }

  /** What a module specifier and an imported name resolve to, from `fileName`. */
  const resolveImported = (
    fileName: string,
    specifier: string,
    imported: string,
    seen: Set<string>,
  ): Resolved | undefined => {
    if (!specifier.startsWith(".")) {
      return {
        from: specifier,
        name: imported,
        type: "external",
      }
    }

    const target = resolveRelative(fileName, specifier)

    return target
      ? resolveExport(target, imported, seen)
      : undefined
  }

  /**
   * What an export of a `ui` module names: its own declaration, or,
   * through `export { … } from`, `export *`, and an `export { … }` of
   * something it imported, another module's declaration or a
   * package's export, such as a `logic` hook a module passes on.
   */
  const resolveExport = (
    fileName: string,
    name: string,
    seen = new Set<string>(),
  ): Resolved | undefined => {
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
      return { declaration: own, type: "ui" }
    }

    if (name === "default") {
      const exported = file.statements.find(
        (statement) =>
          (ts.isFunctionDeclaration(statement) ||
            ts.isClassDeclaration(statement)) &&
          ts.getCombinedModifierFlags(statement).valueOf() &
            ts.ModifierFlags.Default,
      )

      const key = exported && declarationKeys.get(exported)

      if (key) {
        return { declaration: key, type: "ui" }
      }
    }

    /** What a local name that the module imported resolves to. */
    const resolveLocalImport = (local: string) => {
      for (const statement of file.statements) {
        if (
          !ts.isImportDeclaration(statement) ||
          !ts.isStringLiteral(statement.moduleSpecifier) ||
          statement.importClause?.isTypeOnly
        ) {
          continue
        }

        const clause = statement.importClause

        const specifier = statement.moduleSpecifier.text

        if (clause?.name?.text === local) {
          return resolveImported(
            fileName,
            specifier,
            "default",
            seen,
          )
        }

        const bindings = clause?.namedBindings

        if (bindings && ts.isNamedImports(bindings)) {
          for (const element of bindings.elements) {
            if (element.name.text === local) {
              return resolveImported(
                fileName,
                specifier,
                element.propertyName?.getText(file) ??
                  local,
                seen,
              )
            }
          }
        }
      }

      return undefined
    }

    let fromStar: Resolved | undefined

    for (const statement of file.statements) {
      if (
        !ts.isExportDeclaration(statement) ||
        statement.isTypeOnly
      ) {
        continue
      }

      const from =
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier)
          ? statement.moduleSpecifier.text
          : undefined

      if (
        statement.exportClause &&
        ts.isNamespaceExport(statement.exportClause)
      ) {
        if (
          statement.exportClause.name.text === name &&
          from
        ) {
          return resolveImported(fileName, from, "*", seen)
        }
      } else if (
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
            return declarations.has(
              `${toModule(fileName)}#${original}`,
            )
              ? {
                  declaration: `${toModule(fileName)}#${original}`,
                  type: "ui",
                }
              : resolveLocalImport(original)
          }

          return resolveImported(
            fileName,
            from,
            original,
            seen,
          )
        }
      } else if (!statement.exportClause && from) {
        const found = resolveImported(
          fileName,
          from,
          name,
          seen,
        )

        if (found?.type === "ui") {
          return found
        }

        // A package's `export *` may hold the name; keep looking for
        // a module that surely does.
        fromStar ??= found
      }
    }

    return fromStar
  }

  type External = Extract<Resolved, { type: "external" }>

  /** Whether a package value is the package itself, as a namespace or default import is. */
  const getIsNamespace = (resolved: External) =>
    resolved.name === "*" || resolved.name === "default"

  /**
   * The exports the rule looks for, by the symbol the checker resolves
   * each to, so a name reached through any chain of re-exports, a
   * package's `export *` among them, is found where it is declared.
   * A package the program does not resolve is read by name below.
   */
  const targets = new Map<
    ts.Symbol,
    { from: string; name: string }
  >()

  const anyFile =
    sourceFiles[0]?.fileName ??
    join(sourceDirectory, "index.ts")

  for (const from of [
    SEAM,
    ...LOGIC_ENTRIES,
    "react",
    ...JSX_RUNTIMES,
  ]) {
    const resolvedModule = ts.resolveModuleName(
      from,
      anyFile,
      program.getCompilerOptions(),
      ts.sys,
    ).resolvedModule

    const moduleFile =
      resolvedModule &&
      program.getSourceFile(resolvedModule.resolvedFileName)

    const moduleSymbol =
      moduleFile && checker.getSymbolAtLocation(moduleFile)

    if (!moduleSymbol) {
      continue
    }

    for (const exported of checker.getExportsOfModule(
      moduleSymbol,
    )) {
      const final =
        exported.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(exported)
          : exported

      if (!targets.has(final)) {
        targets.set(final, { from, name: exported.name })
      }
    }
  }

  /** The module and name an import or export step names, when a node is one. */
  const readImportStep = (
    node: ts.Node,
  ):
    | { imported: string; specifier: string | undefined }
    | undefined => {
    const specifierOf = (statement: {
      moduleSpecifier?: ts.Expression
    }) =>
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
        ? statement.moduleSpecifier.text
        : undefined

    if (ts.isImportSpecifier(node)) {
      return {
        imported: (node.propertyName ?? node.name).text,
        specifier: specifierOf(node.parent.parent.parent),
      }
    }

    if (ts.isImportClause(node)) {
      return {
        imported: "default",
        specifier: specifierOf(node.parent),
      }
    }

    if (ts.isNamespaceImport(node)) {
      return {
        imported: "*",
        specifier: specifierOf(node.parent.parent),
      }
    }

    if (ts.isExportSpecifier(node)) {
      return {
        imported: (node.propertyName ?? node.name).text,
        specifier: specifierOf(node.parent.parent),
      }
    }

    if (ts.isNamespaceExport(node)) {
      return {
        imported: "*",
        specifier: specifierOf(node.parent),
      }
    }

    return undefined
  }

  /**
   * What a symbol names: a `ui` declaration, a package's export, or a
   * local value. It follows the checker's aliases one step at a time,
   * through imports, re-exports, default exports, and namespace
   * re-exports, and keeps the first package step it passes. Where the
   * checker cannot follow, as into a package the program does not
   * resolve, it reads the exports by name.
   */
  const resolveSymbol = (
    symbol: ts.Symbol | undefined,
  ): Resolved | undefined => {
    let candidate: External | undefined

    let current = symbol

    const seen = new Set<ts.Symbol>()

    while (current && !seen.has(current)) {
      seen.add(current)

      const target = targets.get(current)

      if (target) {
        return { ...target, type: "external" }
      }

      const node = current.declarations?.[0]

      if (!node) {
        break
      }

      const key = declarationKeys.get(node)

      if (key) {
        return { declaration: key, type: "ui" }
      }

      const step = readImportStep(node)

      if (!step) {
        if (candidate) {
          return candidate
        }

        return byFileName.has(node.getSourceFile().fileName)
          ? (resolveBinding(node) ?? { type: "local" })
          : undefined
      }

      if (
        step.specifier !== undefined &&
        !step.specifier.startsWith(".")
      ) {
        candidate ??= {
          from: step.specifier,
          name: step.imported,
          type: "external",
        }
      }

      const next =
        checker.getImmediateAliasedSymbol(current)

      if (!next?.declarations?.length) {
        if (candidate) {
          return candidate
        }

        return step.specifier === undefined
          ? undefined
          : resolveImported(
              node.getSourceFile().fileName,
              step.specifier,
              step.imported,
              new Set(),
            )
      }

      current = next
    }

    return candidate
  }

  /** The symbol an identifier in code refers to. */
  const getSymbol = (identifier: ts.Identifier) =>
    ts.isShorthandPropertyAssignment(identifier.parent)
      ? checker.getShorthandAssignmentValueSymbol(
          identifier.parent,
        )
      : checker.getSymbolAtLocation(identifier)

  /** What an identifier in code refers to. */
  const resolveIdentifier = (
    identifier: ts.Identifier,
  ): Resolved | undefined =>
    resolveSymbol(getSymbol(identifier))

  /** An expression without the parentheses and type assertions around it. */
  const skipOuter = (expression: ts.Expression) => {
    let inner = expression

    while (
      ts.isParenthesizedExpression(inner) ||
      ts.isAsExpression(inner) ||
      ts.isSatisfiesExpression(inner) ||
      ts.isNonNullExpression(inner) ||
      ts.isTypeAssertionExpression(inner)
    ) {
      inner = inner.expression
    }

    return inner
  }

  /**
   * What a value is, following a `const` to its value and a member to
   * the package it is read from: `React.createElement`, a `const h`
   * that holds it, `L["useVisibility"]`, and a name destructured from
   * a namespace.
   */
  const resolveValue = (
    expression: ts.Expression,
    depth = 0,
  ): Resolved | undefined => {
    if (depth > 8) {
      return undefined
    }

    const inner = skipOuter(expression)

    if (ts.isIdentifier(inner)) {
      const symbol = getSymbol(inner)

      const node = symbol?.declarations?.[0]

      if (
        node &&
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        ts.getCombinedNodeFlags(node) & ts.NodeFlags.Const
      ) {
        const followed = resolveValue(
          node.initializer,
          depth + 1,
        )

        if (followed?.type === "external") {
          return followed
        }
      }

      return resolveSymbol(symbol)
    }

    if (
      ts.isPropertyAccessExpression(inner) ||
      ts.isElementAccessExpression(inner)
    ) {
      const base = resolveValue(inner.expression, depth + 1)

      if (
        base?.type === "external" &&
        getIsNamespace(base)
      ) {
        return {
          from: base.from,
          name: ts.isPropertyAccessExpression(inner)
            ? inner.name.text
            : ts.isStringLiteralLike(
                  inner.argumentExpression,
                )
              ? inner.argumentExpression.text
              : UNKNOWN_MEMBER,
          type: "external",
        }
      }

      // A member of a `ui` module's namespace, or of an object.
      return ts.isPropertyAccessExpression(inner)
        ? resolveSymbol(
            checker.getSymbolAtLocation(inner.name),
          )
        : undefined
    }

    return undefined
  }

  /** A name destructured from a package's namespace, as in `const { useVisibility } = L`. */
  const resolveBinding = (
    node: ts.Node,
  ): Resolved | undefined => {
    if (
      !ts.isBindingElement(node) ||
      !ts.isObjectBindingPattern(node.parent) ||
      !ts.isVariableDeclaration(node.parent.parent) ||
      !node.parent.parent.initializer
    ) {
      return undefined
    }

    const base = resolveValue(
      node.parent.parent.initializer,
    )

    if (
      base?.type !== "external" ||
      !getIsNamespace(base)
    ) {
      return undefined
    }

    if (node.dotDotDotToken) {
      return base
    }

    const key = node.propertyName ?? node.name

    return {
      from: base.from,
      name:
        ts.isIdentifier(key) || ts.isStringLiteralLike(key)
          ? key.text
          : UNKNOWN_MEMBER,
      type: "external",
    }
  }

  /** Which of React's element calls a package value is, if any. */
  const readFactory = ({
    from,
    name,
  }: External): "clone" | "create" | undefined => {
    if (from === "react") {
      return name === "createElement" ||
        name === UNKNOWN_MEMBER
        ? "create"
        : name === "cloneElement"
          ? "clone"
          : undefined
    }

    return JSX_RUNTIMES.has(from) &&
      (JSX_FACTORIES.has(name) || name === UNKNOWN_MEMBER)
      ? "create"
      : undefined
  }

  /** Whether an identifier is the name a declaration gives, not a use. */
  const getIsDeclarationName = (node: ts.Node) =>
    ((ts.isBindingElement(node.parent) ||
      ts.isVariableDeclaration(node.parent) ||
      ts.isParameter(node.parent) ||
      ts.isFunctionDeclaration(node.parent)) &&
      node.parent.name === node) ||
    (ts.isBindingElement(node.parent) &&
      node.parent.propertyName === node)

  const getIsTagName = (node: ts.Node) =>
    (ts.isJsxOpeningElement(node.parent) ||
      ts.isJsxSelfClosingElement(node.parent) ||
      ts.isJsxClosingElement(node.parent)) &&
    node.parent.tagName === node

  const direct = new Map<string, DirectFacts>()

  /** Whether every member of a node's type can be called or built, as a component can. */
  const getIsCallable = (node: ts.Node) => {
    const type = checker.getTypeAtLocation(node)

    const members = (
      type.isUnion() ? type.types : [type]
    ).filter(
      (member) =>
        !(
          member.flags &
          (ts.TypeFlags.Undefined | ts.TypeFlags.Null)
        ),
    )

    return (
      members.length > 0 &&
      members.every(
        (member) =>
          member.getCallSignatures().length > 0 ||
          member.getConstructSignatures().length > 0,
      )
    )
  }

  /**
   * Which of React's element calls a call is: `createElement`,
   * `cloneElement`, or the JSX runtime's `jsx`, `jsxs`, and `jsxDEV`,
   * by any local name, through a namespace, a `const`, or a
   * destructuring.
   */
  const readReactCall = (
    call: ts.CallExpression,
  ): "clone" | "create" | undefined => {
    const resolved = resolveValue(call.expression)

    return resolved?.type === "external"
      ? readFactory(resolved)
      : undefined
  }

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
          ? `${at.expression.getText(file)}(${at.arguments[0]?.getText(file) ?? ""})`
          : at.getText(file)

    /** A tag, or the first argument of an element call: a tag name, or a component. */
    const readTag = (tag: ts.Node, at: ts.Node) => {
      if (
        ts.isStringLiteral(tag) ||
        ts.isNoSubstitutionTemplateLiteral(tag)
      ) {
        readIntrinsic(tag.text, at)

        return
      }

      // In JSX, a lowercase name is a tag name, never a variable.
      if (
        ts.isIdentifier(tag) &&
        getIsTagName(tag) &&
        /^[a-z]/.test(tag.text)
      ) {
        readIntrinsic(tag.text, at)

        return
      }

      const base = ts.isPropertyAccessExpression(tag)
        ? tag.expression
        : tag

      if (ts.isIdentifier(base)) {
        const resolved = resolveIdentifier(base)

        if (resolved?.type === "external") {
          if (ts.isPropertyAccessExpression(tag)) {
            readExternal(
              {
                ...resolved,
                name:
                  resolved.name === "*" ||
                  resolved.name === "default"
                    ? tag.name.text
                    : `${resolved.name}.${tag.name.text}`,
              },
              base,
              true,
            )
          } else {
            readExternal(resolved, base, true)
          }

          return
        }

        // A `ui` component. A `ui` constant, such as a top-level
        // `const Tag = "button"`, is read from its type below.
        if (
          resolved?.type === "ui" &&
          ts.isIdentifier(tag) &&
          getIsCallable(tag)
        ) {
          facts.edges.push({
            isRender: true,
            isTag: true,
            target: resolved.declaration,
          })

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
     * A tag from a value: read its type. Each member is a tag name, a
     * `ui` component, a context's provider, or unknown, and an unknown
     * member counts as a control.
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
          facts.edges.push({
            isRender: true,
            isTag: true,
            target: key,
          })
        } else if (
          // `<SomeContext.Provider>` renders its children.
          ts.isPropertyAccessExpression(tag) &&
          tag.name.text === "Provider" &&
          /^(Exotic|Provider)/.test(
            checker.typeToString(member),
          )
        ) {
        } else {
          facts.controls.add(
            `an unknown tag ${describeTag(at)} ${describe(at)}, typed ${checker.typeToString(member)}`,
          )
        }
      }
    }

    const readExternal = (
      resolved: Extract<Resolved, { type: "external" }>,
      identifier: ts.Node,
      isRender: boolean,
    ) => {
      const { from, name } = resolved

      if (from === SEAM) {
        if (registeringHooks.has(name)) {
          facts.registers.add(name)
        } else if (contributingExports.has(name)) {
          facts.contributes.add(name)
        } else if (scopeExports.has(name)) {
          facts.scopes.add(name)
        }

        return
      }

      if (LOGIC_ENTRIES.has(from)) {
        if (stateHookNames.has(name)) {
          facts.stateHooks.add(name)
        } else if (name === UNKNOWN_MEMBER) {
          facts.stateHooks.add(
            `${name} of ${from} ${describe(identifier)}`,
          )
        }

        return
      }

      if (
        isRender &&
        !externalNonControls.has(`${from}#${name}`)
      ) {
        facts.controls.add(
          `<${name}> from ${from}, which the check cannot read ${describe(identifier)}`,
        )
      }
    }

    /** Reads a role's value: each widget or window role it can be is a control. */
    const readRoleValue = (
      expression: ts.Expression,
      at: ts.Node,
      isOpenAControl: boolean,
    ) => {
      const values = ts.isStringLiteral(expression)
        ? [expression.text]
        : readStringLiterals(
            checker.getTypeAtLocation(expression),
          )

      if (!values) {
        if (isOpenAControl) {
          facts.controls.add(
            `a role that is not a known string ${describe(at)}`,
          )
        }

        return
      }

      for (const value of values) {
        for (const role of value.split(/\s+/)) {
          if (controlRoles.has(role)) {
            facts.controls.add(
              `role="${role}" ${describe(at)}`,
            )
          }
        }
      }
    }

    /**
     * The role in a props object: a spread, or the props of an element
     * call. A literal object's `role` is read as an attribute is. A
     * typed value's `role` counts when its type is a set of known
     * strings; an open `string` is a role the component passes on from
     * its caller, and the caller's own `role` is read where it writes
     * it.
     */
    const readPropsRole = (
      expression: ts.Expression | undefined,
      at: ts.Node,
    ) => {
      if (!expression) {
        return
      }

      if (ts.isObjectLiteralExpression(expression)) {
        for (const property of expression.properties) {
          if (
            ts.isPropertyAssignment(property) &&
            property.name
              .getText(file)
              .replace(/["']/g, "") === "role"
          ) {
            readRoleValue(
              property.initializer,
              property,
              true,
            )
          } else if (ts.isSpreadAssignment(property)) {
            readPropsRole(property.expression, at)
          }
        }

        return
      }

      const type = checker.getTypeAtLocation(expression)

      const role = type.getProperty("role")

      if (!role) {
        return
      }

      const values = readStringLiterals(
        checker.getNonNullableType(
          checker.getTypeOfSymbolAtLocation(
            role,
            expression,
          ),
        ),
      )

      for (const value of values ?? []) {
        for (const one of value.split(/\s+/)) {
          if (controlRoles.has(one)) {
            facts.controls.add(
              `role="${one}" in a spread ${describe(at)}`,
            )
          }
        }
      }
    }

    const readAttributes = (
      element:
        | ts.JsxOpeningElement
        | ts.JsxSelfClosingElement,
    ) => {
      const isIntrinsic =
        ts.isIdentifier(element.tagName) &&
        /^[a-z]/.test(element.tagName.text)

      const names = new Set<string>()

      for (const attribute of element.attributes
        .properties) {
        if (ts.isJsxSpreadAttribute(attribute)) {
          readPropsRole(attribute.expression, attribute)

          continue
        }

        const name = attribute.name.getText(file)

        names.add(name)

        if (name === "role") {
          // A role on a `ui` component is passed on to its element.
          const initializer = attribute.initializer

          if (
            initializer &&
            ts.isStringLiteral(initializer)
          ) {
            readRoleValue(initializer, attribute, true)
          } else if (
            initializer &&
            ts.isJsxExpression(initializer) &&
            initializer.expression
          ) {
            readRoleValue(
              initializer.expression,
              attribute,
              true,
            )
          }
        } else if (
          isIntrinsic &&
          name === "contentEditable"
        ) {
          facts.controls.add(
            `contentEditable ${describe(attribute)}`,
          )
        }
      }

      // A focusable element that answers a press is a control with no
      // role: a `<div tabIndex={0} onClick>`.
      if (
        isIntrinsic &&
        !controlTags.has(element.tagName.getText(file)) &&
        names.has("tabIndex") &&
        [...names].some((name) => PRESS_HANDLERS.has(name))
      ) {
        facts.controls.add(
          `a focusable <${element.tagName.getText(file)}> with a press handler ${describe(element)}`,
        )
      }
    }

    /**
     * A package value used in code. A member is read as `readExternal`
     * reads it. Where the check cannot follow a value, it counts what
     * the value could be: a React or `logic` namespace passed on whole,
     * and React's element calls used as a value, not called.
     */
    const readValue = (
      resolved: External,
      node: ts.Node,
    ) => {
      const isFollowed =
        (ts.isVariableDeclaration(node.parent) &&
          node.parent.initializer === node) ||
        ((ts.isPropertyAccessExpression(node.parent) ||
          ts.isElementAccessExpression(node.parent)) &&
          node.parent.expression === node)

      const isCalled =
        ts.isCallExpression(node.parent) &&
        node.parent.expression === node

      const isReact =
        resolved.from === "react" ||
        JSX_RUNTIMES.has(resolved.from)

      if (getIsNamespace(resolved)) {
        if (isFollowed || getIsDeclarationName(node)) {
          return
        }

        if (LOGIC_ENTRIES.has(resolved.from)) {
          facts.stateHooks.add(
            `${resolved.from} passed on whole ${describe(node)}`,
          )
        } else if (isReact) {
          facts.renders.add(declaration.key)
          facts.controls.add(
            `${resolved.from} passed on whole ${describe(node)}`,
          )
        }

        return
      }

      if (
        readFactory(resolved) &&
        !isCalled &&
        !isFollowed &&
        !getIsDeclarationName(node)
      ) {
        facts.renders.add(declaration.key)
        facts.controls.add(
          `${resolved.name} from ${resolved.from} used as a value ${describe(node)}`,
        )

        return
      }

      readExternal(resolved, node, false)
    }

    const visit = (node: ts.Node): void => {
      if (ts.isTypeNode(node)) {
        return
      }

      if (
        ts.isJsxOpeningElement(node) ||
        ts.isJsxSelfClosingElement(node)
      ) {
        facts.renders.add(declaration.key)

        readTag(node.tagName, node)
        readAttributes(node)
      }

      if (ts.isCallExpression(node)) {
        const reactCall = readReactCall(node)

        if (reactCall) {
          facts.renders.add(declaration.key)

          const [first, props] = node.arguments

          if (reactCall === "create" && first) {
            readTag(first, node)
          }

          readPropsRole(props, node)
        } else if (
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === "createElement" &&
          node.arguments[0]
        ) {
          // The DOM's `document.createElement`.
          readTag(node.arguments[0], node)
        }
      }

      // A member of a package's namespace, such as
      // `logic.useVisibility` or `L["useVisibility"]`, or of a `ui`
      // module's namespace.
      if (
        (ts.isPropertyAccessExpression(node) ||
          ts.isElementAccessExpression(node)) &&
        !getIsInTypePosition(node)
      ) {
        const resolved = resolveValue(node)

        if (resolved?.type === "external") {
          readValue(resolved, node)
        } else if (
          resolved?.type === "ui" &&
          resolved.declaration !== declaration.key &&
          ts.isPropertyAccessExpression(node) &&
          !getIsTagName(node)
        ) {
          facts.edges.push({
            isRender: getIsComponentName(node.name.text),
            target: resolved.declaration,
          })
        }
      }

      if (
        ts.isIdentifier(node) &&
        !getIsInTypePosition(node) &&
        !getIsTagName(node) &&
        !getIsDeclarationName(node) &&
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
        } else {
          const value = resolveValue(node)

          if (value?.type === "external") {
            readValue(value, node)
          }
        }
      } else if (
        ts.isIdentifier(node) &&
        getIsDeclarationName(node) &&
        ts.isBindingElement(node.parent)
      ) {
        // A name destructured from a package: `const { useVisibility } = L`.
        const value = resolveBinding(node.parent)

        if (value?.type === "external") {
          readValue(value, node)
        }
      }

      ts.forEachChild(node, visit)
    }

    visit(declaration.node)
  }

  // Closure over calls, to a fixed point so a cycle is safe: a
  // declaration's facts include every declaration it calls, and what
  // those compose. A helper contributes only when it reaches one of
  // `contributingExports` itself.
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
      tags: new Set(),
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
    "tags",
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

          if (edge.isTag) {
            add("tags", targetModule)
          }

          continue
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
      tags: new Set<string>(),
    }

    for (const field of fields) {
      for (const value of closed.get(declaration.key)?.[
        field
      ] ?? []) {
        kept[field].add(value)
      }
    }

    kept.composes.delete(declaration.module)
    kept.tags.delete(declaration.module)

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

/** Why a module that the rule covers neither registers nor contributes. */
export type Exemption =
  | {
      note: string
      /** The module that renders this one and registers or contributes for it. */
      of: string
      reason: "part"
    }
  | {
      /** The kind, from the design's kinds table, that the entry will be. */
      kind: string
      note: string
      /** The later phase that the kinds table's Phase column lists for its kind. */
      phase: number
      reason: "phase"
    }
  | {
      note: string
      /** It has no entry in the design. */
      reason: "noEntry"
    }
  | {
      /** The kind, from the design's kinds table, that the entry is. */
      kind: string
      note: string
      /**
       * A built phase that the kinds table's Phase column lists for the
       * kind, and which did not build this module's entry: work that is
       * due, with what blocks it in the note.
       */
      phase: number
      reason: "overdue"
    }
  | {
      note: string
      /** The design names no phase for it yet. */
      reason: "unscheduled"
    }

/** A module that contributes to another component's entry, and that component. */
export type Contributor = {
  note: string
  /** The module that renders this one and registers the entry it contributes to. */
  of: string
}

export type ModuleStatus =
  | "contributes"
  | "missing"
  | "neither"
  | "registers"

/** Whether a module registers, contributes, or neither. */
export const readStatus = (
  report: SourceRuleReport,
  module: string,
): ModuleStatus => {
  const facts = report.modules.get(module)

  if (!facts) {
    return "missing"
  }

  if (facts.registers.size > 0) {
    return "registers"
  }

  if (
    facts.contributes.size > 0 &&
    facts.stateHooks.size === 0
  ) {
    return "contributes"
  }

  return "neither"
}

/** A module's component: its file name without the extension. */
const toComponentName = (module: string) =>
  basename(module).replace(/\.tsx?$/, "")

/** The parts of the design the checks read: the delivery list and the kinds table. */
const readDesign = (design: string) => {
  const delivery =
    design
      .split("\n## ")
      .find((section) =>
        section.startsWith("Delivery: "),
      ) ?? ""

  const deliveryItems = delivery.split(/\n(?=\d+\. \*\*)/)

  const kindRows = (
    design
      .split("\n### ")
      .find((section) =>
        section.startsWith(
          "The kinds and their value types",
        ),
      ) ?? ""
  )
    .split("\n")
    .filter((line) => line.startsWith("| `"))

  const kindCells = kindRows.map((row) => {
    const [, kind = "", components = "", , , phases = ""] =
      row.split("|")

    return {
      components: [
        ...components.matchAll(/`([^`]+)`/g),
      ].map(([, one]) => one ?? ""),
      kind: kind.trim().replace(/`/g, ""),
      phases: [...phases.matchAll(/\d+/g)].map(([one]) =>
        Number(one),
      ),
    }
  })

  /** Each kind and the components its row lists. */
  const kinds = new Map(
    kindCells.map(({ components, kind }) => [
      kind,
      components,
    ]),
  )

  /** Each kind and the phases its row's Phase column lists. */
  const kindPhases = new Map(
    kindCells.map(({ kind, phases }) => [kind, phases]),
  )

  /** The kinds whose rows list a component. */
  const readKinds = (name: string) =>
    new Set(
      [...kinds]
        .filter(([, components]) =>
          components.includes(name),
        )
        .map(([kind]) => kind),
    )

  const readDeliveryItem = (phase: number) =>
    deliveryItems.find((item) =>
      item.startsWith(`${phase}. **`),
    )

  /**
   * Whether the kinds table's Phase column lists the phase for the
   * kind: the phases whose delivery items build that kind's entries.
   * The column is exact, so a word that a delivery item mentions in
   * passing, such as "the Remove button's declared edge" in phase 8,
   * does not count.
   */
  const getIsKindPhase = (phase: number, kind: string) =>
    (kindPhases.get(kind) ?? []).includes(phase)

  /** What is wrong with a phase and a kind that a row names. */
  const readPhaseKindProblems = (
    phase: number,
    kind: string,
  ) => {
    const problems: string[] = []

    const item = readDeliveryItem(phase)

    if (!item) {
      problems.push(
        `the design's delivery list has no phase ${phase}`,
      )
    } else if (
      kinds.has(kind) &&
      !getIsKindPhase(phase, kind)
    ) {
      problems.push(
        `the kinds table's Phase column for ${kind} does not list phase ${phase}`,
      )
    }

    if (!kinds.has(kind)) {
      problems.push(`the kinds table has no kind ${kind}`)
    }

    return problems
  }

  return {
    delivery,
    readKinds,
    readPhaseKindProblems,
  }
}

/**
 * What is wrong with each exemption's reason, read against the report
 * and the design's text. Each reason has a check:
 *
 * - `part`: the owner renders it, the owner registers or contributes
 *   or is itself a part of a module that does, and the part calls no
 *   state-kind hook of its own, since state is an entry's.
 * - `phase`: a later phase in the delivery list that the kinds table's
 *   Phase column lists for the row's kind.
 * - `overdue`: a built phase, checked the same way. It does not check
 *   that the kind fits the module.
 * - `noEntry`: when the kinds table lists the component, it renders,
 *   as a tag, a module that registers and that the kinds table lists
 *   under the same kind, which is its entry.
 * - `unscheduled`: the delivery list does not name the component.
 *
 * And every note says something.
 */
export const readExemptionProblems = ({
  builtPhase,
  design,
  exemptions,
  report,
}: {
  /** The last phase the code has built. */
  builtPhase: number
  design: string
  exemptions: Readonly<Record<string, Exemption>>
  report: SourceRuleReport
}): string[] => {
  const { delivery, readKinds, readPhaseKindProblems } =
    readDesign(design)

  return Object.entries(exemptions).flatMap(
    ([module, exemption]) => {
      const problems: string[] = []

      const name = toComponentName(module)

      if (exemption.note.trim().length < 20) {
        problems.push(
          "its note is too short to be a reason",
        )
      }

      if (exemption.reason === "part") {
        const owner = report.modules.get(exemption.of)

        if (!owner?.tags.has(module)) {
          problems.push(
            `${exemption.of} does not render it`,
          )
        }

        const hooks = [
          ...(report.modules.get(module)?.stateHooks ?? []),
        ]

        if (hooks.length > 0) {
          problems.push(
            `it calls ${hooks.join(", ")} itself, and a part holds no state of its own, so it needs its own entry or another reason`,
          )
        }

        // The owner registers or contributes, or is itself a part of
        // one that does.
        const seen = new Set<string>()

        let current = exemption.of

        while (
          readStatus(report, current) === "neither" &&
          !seen.has(current)
        ) {
          seen.add(current)

          const next = exemptions[current]

          if (next?.reason !== "part") {
            break
          }

          current = next.of
        }

        if (readStatus(report, current) === "neither") {
          problems.push(
            `${exemption.of} neither registers nor contributes, and is not a part of a module that does, so give this module the owner's reason`,
          )
        }
      }

      if (exemption.reason === "phase") {
        if (exemption.phase <= builtPhase) {
          problems.push(
            `phase ${exemption.phase} is built, so the entry is due now`,
          )
        }

        problems.push(
          ...readPhaseKindProblems(
            exemption.phase,
            exemption.kind,
          ),
        )
      }

      if (exemption.reason === "overdue") {
        if (exemption.phase > builtPhase) {
          problems.push(
            `phase ${exemption.phase} is not built yet, so give it reason "phase"`,
          )
        }

        problems.push(
          ...readPhaseKindProblems(
            exemption.phase,
            exemption.kind,
          ),
        )
      }

      if (exemption.reason === "noEntry") {
        const kinds = readKinds(name)

        const isEntryRendered = [
          ...(report.modules.get(module)?.tags ?? []),
        ].some(
          (one) =>
            readStatus(report, one) === "registers" &&
            [...readKinds(toComponentName(one))].some(
              (kind) => kinds.has(kind),
            ),
        )

        if (kinds.size > 0 && !isEntryRendered) {
          problems.push(
            `the kinds table lists \`${name}\` under ${[...kinds].join(", ")}, and it renders no registering module of that kind, so it has an entry to build`,
          )
        }
      }

      if (
        exemption.reason === "unscheduled" &&
        delivery.includes(`\`${name}\``)
      ) {
        problems.push(
          `the design's delivery list names \`${name}\`, so give it that phase`,
        )
      }

      return problems.map(
        (problem) => `${module}: ${problem}`,
      )
    },
  )
}

/**
 * What is wrong with the list of modules that contribute. Every module
 * that contributes is listed, so a new one is a choice someone made,
 * and each listed module still contributes. Its owner renders it, and
 * registers, or is itself listed with an owner that does. The check
 * cannot tell that what a module hands on reaches the owner's entry;
 * the owner's `*.agent.test.tsx` covers that.
 */
export const readContributorProblems = ({
  contributors,
  report,
}: {
  contributors: Readonly<Record<string, Contributor>>
  report: SourceRuleReport
}): string[] => [
  ...[...report.modules.keys()]
    .filter(
      (module) =>
        readStatus(report, module) === "contributes" &&
        !(module in contributors),
    )
    .map(
      (module) =>
        `${module}: it contributes to an entry, so list it in \`contributors\` with the module whose entry it is`,
    ),
  ...Object.entries(contributors).flatMap(
    ([module, { note, of }]) => {
      const problems: string[] = []

      const status = readStatus(report, module)

      if (status !== "contributes") {
        problems.push(
          `it ${status === "neither" ? "does not contribute" : status} now, so remove its row`,
        )
      }

      if (note.trim().length < 20) {
        problems.push(
          "its note is too short to be a reason",
        )
      }

      if (!report.modules.get(of)?.tags.has(module)) {
        problems.push(`${of} does not render it`)
      }

      const seen = new Set<string>()

      let current = of

      while (
        readStatus(report, current) !== "registers" &&
        !seen.has(current) &&
        contributors[current]
      ) {
        seen.add(current)

        current = contributors[current]?.of ?? current
      }

      if (readStatus(report, current) !== "registers") {
        problems.push(
          `${of} does not register, and is not listed with an owner that does, so nothing holds what it contributes`,
        )
      }

      return problems.map(
        (problem) => `${module}: ${problem}`,
      )
    },
  ),
]
