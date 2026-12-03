import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import {
  basename,
  dirname,
  join,
  posix,
  relative,
  resolve,
} from "node:path"
import { fileURLToPath } from "node:url"

import ts from "typescript"

import indexOnlyExports from "./packageDocsIndexOnly.json" with {
  type: "json",
}
import {
  assertPublicPackageDocs,
  checkPackageDocsDirectory,
} from "./packageDocsPrivacy.mjs"

const root = resolve(import.meta.dirname, "..")
const read = (file) => readFileSync(file, "utf8")
const filesUnder = (directory) =>
  readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
const fence = (code, language = "tsx") =>
  `\`\`\`${language}\n${code.trim()}\n\`\`\``
const markdownLink = (text, path) => `[${text}](${path})`

// Keep Storybook's prose and fenced snippets. Its interactive blocks are replaced
// by a story excerpt and the published TypeScript API below.
const fromMdx = (text) =>
  text
    .split(/(^```[^\n]*\n[\s\S]*?^```[^\n]*$)/gm)
    .map((part, index) =>
      index % 2
        ? part
        : part
            .replace(
              /^import [\s\S]*? from ["'][^"'\n]+["'];?$/gm,
              "",
            )
            .replace(
              /^## Props\n+<Controls\s*\/>[ \t]*$/gm,
              "",
            )
            .replace(
              /^<(?:Meta|Canvas|Controls)\b[^>]*\/\s*>[ \t]*$/gm,
              "",
            )
            .replace(/\n{3,}/g, "\n\n"),
    )
    .join("")
    .trim()

export const markdownLinks =
  /(^```[^\n]*\n[\s\S]*?^```[^\n]*$)|(`+)(.*?)\2|\[([^\]\n]+)\]\(([^\s)]+)\)/gm

// Convert Storybook component links to local pages. Other repository links
// keep their readable text when their targets do not ship with the package.
const offline = (text, page, componentPaths) =>
  text.replace(
    markdownLinks,
    (original, _fence, _ticks, _code, label, target) => {
      if (!target) return original
      const story = target.match(
        /^(?:\?path=)?\/docs\/([\w-]+)--docs(?:#.*)?$/,
      )?.[1]
      if (story) {
        const name = story.split("-").at(-1)
        const component = [...componentPaths].find(
          ([key]) => key.toLowerCase() === name,
        )?.[1]
        const guide = posix.relative(
          posix.dirname(page),
          "building-an-app.md",
        )
        if (story === "guides-building-an-app")
          return markdownLink(label, guide)
        if (story === "guides-routing")
          return markdownLink(
            label,
            `${guide}#2-wire-the-router`,
          )
        return component && story.startsWith("components-")
          ? markdownLink(
              label,
              posix.relative(
                posix.dirname(page),
                component,
              ),
            )
          : label
      }
      const decision = target.match(
        /(?:^|\/)docs\/decisions\/([\w-]+\.md)$/,
      )?.[1]
      if (decision)
        return markdownLink(
          label,
          `https://github.com/Sawtaytoes/charcuterie/blob/master/docs/decisions/${decision}`,
        )
      if (/^(?:\.\.?\/|\/)/.test(target)) return label
      return original
    },
  )

const exampleFences =
  /^```(?:tsx?|jsx?)\n([\s\S]*?)^```[^\n]*$/gm
const usesExport = (code, name) =>
  new RegExp(`<${name}(?:\\s|/?>)|\\b${name}[<(]`).test(
    code,
  )

const hasEdgeProps = (code) =>
  /\b(?:isDisabled|isInvalid)\b(?:\s*=\s*\{\s*true\s*\}|(?!\s*=)(?=\s|\/?>))|\b(?:error|anchor)=/.test(
    code,
  )

const isCompleteExample = (code, name) => {
  if (
    code.includes("…") ||
    code.split("\n").length > 22 ||
    !usesExport(code, name)
  )
    return false

  // The page provides the documented import. Other imports and bindings
  // must be present in the snippet. Consumers supply their installed types.
  const file = "example.tsx"
  const source = ts.createSourceFile(
    file,
    `declare const ${name}: any\ntype File = unknown; type HTMLButtonElement = unknown; type HTMLDivElement = unknown; type HTMLUListElement = unknown; type Pick<T, K> = T;\n${code}`,
    ts.ScriptTarget.Latest,
    true,
  )
  const options = {
    jsx: ts.JsxEmit.Preserve,
    noLib: true,
    noResolve: true,
    types: [],
  }
  const host = ts.createCompilerHost(options)
  host.getSourceFile = (path) =>
    path === file ? source : undefined
  const program = ts.createProgram([file], options, host)
  return (
    program.getSyntacticDiagnostics(source).length === 0 &&
    !program
      .getSemanticDiagnostics(source)
      .some(({ code }) =>
        [
          2304, 2552, 2580, 2584, 2591, 2593, 2874, 18004,
        ].includes(code),
      )
  )
}

const exampleIn = (text, name) =>
  [...text.matchAll(exampleFences)]
    .map(([, code]) => code.trim())
    .find(
      (code) =>
        !hasEdgeProps(code) &&
        isCompleteExample(code, name),
    )

const readRecipes = (directory) => {
  const file = join(directory, "scripts", "docRecipes.md")
  if (!existsSync(file)) return new Map()
  return new Map(
    read(file)
      .split(/^## /m)
      .slice(1)
      .map((section) => {
        const end = section.indexOf("\n")
        return [
          section.slice(0, end).trim(),
          section.slice(end).trim(),
        ]
      }),
  )
}

const componentSources = (directory) =>
  new Map(
    filesUnder(join(directory, "src"))
      .filter((file) => file.endsWith(".mdx"))
      .map((file) => [basename(file, ".mdx"), file]),
  )

const storyExample = (file, name) => {
  if (!existsSync(file)) return undefined
  const source = ts.createSourceFile(
    file,
    read(file),
    ts.ScriptTarget.Latest,
    true,
  )
  const stories = source.statements
    .filter(ts.isVariableStatement)
    .filter((statement) =>
      statement.modifiers?.some(
        (modifier) =>
          modifier.kind === ts.SyntaxKind.ExportKeyword,
      ),
    )
    .flatMap((statement) => [
      ...statement.declarationList.declarations,
    ])
    .filter(
      (story) =>
        !/disable|error|invalid|context|anchor/i.test(
          story.name.getText(source),
        ),
    )
  const priority = (story) =>
    /^(Default|Basic)$/.test(story.name.getText(source))
      ? 0
      : 1
  stories.sort(
    (left, right) => priority(left) - priority(right),
  )

  for (const story of stories) {
    const candidates = []
    const visit = (node) => {
      if (
        ts.isJsxElement(node) ||
        ts.isJsxSelfClosingElement(node)
      ) {
        const opening = ts.isJsxElement(node)
          ? node.openingElement
          : node
        if (
          opening.tagName.getText(source) === name &&
          !opening.attributes.properties.some(
            ts.isJsxSpreadAttribute,
          )
        ) {
          const lines = node.getText(source).split("\n")
          const indent = lines.at(-1).match(/^\s*/)[0]
          const code = [
            lines[0],
            ...lines
              .slice(1)
              .map((line) =>
                line.replace(new RegExp(`^${indent}`), ""),
              ),
          ].join("\n")
          candidates.push(code)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(story)
    const example = candidates
      .sort((left, right) => left.length - right.length)
      .find(
        (code) =>
          !hasEdgeProps(code) &&
          isCompleteExample(code, name),
      )
    if (example) return example
  }
}

const readPublicEntries = (directory, manifest) => {
  // A `null` target is a path the package refuses, such as an internal
  // directory carved out of a `./src/*` pattern. It has no API to document.
  const publicExports = Object.fromEntries(
    Object.entries(manifest.exports).filter(
      ([, conditions]) => conditions !== null,
    ),
  )
  const declarations = Object.values(publicExports)
    .filter((conditions) => typeof conditions !== "string")
    .map(({ types }) => resolve(directory, types))
  if (declarations.some((file) => !existsSync(file))) {
    throw new Error(
      `Missing declarations for ${manifest.name}. Run pnpm build first.`,
    )
  }
  const program = ts.createProgram(declarations, {
    noLib: true,
    types: [],
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
  })
  const checker = program.getTypeChecker()

  const declarationFor = (symbol) => {
    const target =
      symbol.flags & ts.SymbolFlags.Alias
        ? checker.getAliasedSymbol(symbol)
        : symbol
    return (
      target.valueDeclaration ?? target.declarations?.[0]
    )
  }

  const entries = Object.entries(publicExports).map(
    ([key, conditions]) => {
      const specifier = manifest.name + key.slice(1)
      if (typeof conditions === "string")
        return {
          specifier,
          target: conditions,
          exports: [],
        }

      const source = program.getSourceFile(
        resolve(directory, conditions.types),
      )
      const module =
        source && checker.getSymbolAtLocation(source)
      if (!module)
        throw new Error(
          `Missing declarations for ${specifier}. Run pnpm build.`,
        )
      const exports = checker
        .getExportsOfModule(module)
        .map((symbol) => {
          const name = symbol.getName()
          const declaration = declarationFor(symbol)
          if (!declaration)
            throw new Error(
              `Cannot resolve ${name} from ${specifier}`,
            )
          const target =
            symbol.flags & ts.SymbolFlags.Alias
              ? checker.getAliasedSymbol(symbol)
              : symbol
          const isType =
            !(target.flags & ts.SymbolFlags.Value) ||
            Boolean(
              checker.getTypeOnlyAliasDeclaration(symbol),
            )
          const isHook = !isType && /^use[A-Z]/.test(name)
          const isComponent =
            !isType &&
            /^[A-Z]/.test(name) &&
            !/^[A-Z0-9_]+$/.test(name)
          const references = new Set()
          const collectTypes = (node) => {
            if (ts.isTypeReferenceNode(node)) {
              const symbol = checker.getSymbolAtLocation(
                node.typeName,
              )
              const target =
                symbol && declarationFor(symbol)
              if (
                target &&
                target !== declaration &&
                target
                  .getSourceFile()
                  .fileName.startsWith(directory)
              ) {
                references.add(target)
              }
            }
            ts.forEachChild(node, collectTypes)
          }
          if (isHook || isComponent)
            collectTypes(declaration)
          return {
            name,
            declaration,
            references,
            isType,
            isHook,
            isComponent,
          }
        })
        .sort((left, right) =>
          left.name.localeCompare(right.name, "en"),
        )
      return {
        specifier,
        target: conditions.types,
        exports,
      }
    },
  )
  return entries
}

const formatDeclaration = (declaration) => {
  const text = declaration
    .getText()
    .replace(
      /import\(["']\.[^"']+["']\)\.Unsubscribe\b/g,
      "Unsubscribe",
    )
    .replace(/\[([^\]\n]+)\]\((?:\.\.?\/)[^\s)]+\)/g, "$1")
  return ts.isVariableDeclaration(declaration)
    ? `const ${text}`
    : text.replace(/^export (?:declare )?/, "")
}

const typeDetails = (item) =>
  [item.declaration, ...item.references]
    .map(formatDeclaration)
    .join("\n\n")

const packageRules = `## Library conventions

- Choose \`Picker\` for a short option list with a built-in trigger, \`Listbox\` for a custom trigger, and \`Combobox\` for a searchable list. Native \`Select\` is deprecated.
- The logic state hooks are uncontrolled. Options such as \`isVisible\`, \`selectedValue\`, and \`activeValue\` initialize state once. Call the returned commands to change state and pass \`onChange\` to observe intent changes.
- Use \`colour\` in TypeScript names and \`--color-*\` in CSS token names. Keep existing public spellings, such as \`ColorSchemeSwitcher\`.
- Keep dependencies going from UI to logic and tokens. Logic cannot import UI. Tokens stay dependency-free and React-free.
- The app ESLint preset includes picker rules. Set \`componentChoice: "all"\` to opt into the other component-choice rules and \`flexOverflow: "warn"\` to opt into flex-overflow rules. Apply both to app source.`

const buildGuide = (componentPaths) => {
  const guide = fromMdx(
    read(join(root, "packages/docs/src/BuildingAnApp.mdx")),
  )
  const table = guide.match(
    /^## The component-choice table\n[\s\S]+?(?=^### )/m,
  )?.[0]
  const wiring = guide.match(
    /^## Wiring a new app\n[\s\S]+?(?=^## Paste this into)/m,
  )?.[0]
  if (!table || !wiring)
    throw new Error(
      "The app guide is missing its component-choice or setup section.",
    )
  const linkedTable = table.replace(
    /`([A-Za-z]\w+)`/g,
    (original, name) => {
      const path = componentPaths.get(name)
      return path ? markdownLink(original, path) : original
    },
  )
  return `# Build a screen with Charcuterie\n\n${linkedTable.trim()}\n\n${packageRules}\n\n${offline(wiring.trim(), "building-an-app.md", componentPaths)}`
}

const componentIntros = {
  Field:
    "Use Field to give one input a label, description, and validation error. Use FieldGroup for controls that share a legend.",
  Picker:
    "Use Picker for a short option list with a built-in trigger. Use Listbox for a custom trigger or Combobox when users need to search.",
  Select:
    "Select renders the legacy native picker. Use Picker for new short lists, Listbox for a custom trigger, or Combobox for searchable choices.",
}

const pageFor = ({
  item,
  entry,
  directory,
  mdx,
  recipes,
  path,
  componentPaths,
}) => {
  const { name, declaration } = item
  const authoredRecipe =
    recipes.get(`${entry.specifier} ${name}`) ??
    recipes.get(name)
  const recipe =
    entry.specifier === "@charcuterie/logic/preact"
      ? authoredRecipe
          ?.replace(
            'import type { ReactElement } from "react"',
            'import type { VNode } from "preact"',
          )
          .replace(/\bReactElement\b/g, "VNode")
          .replaceAll('from "react"', 'from "preact/hooks"')
      : authoredRecipe
  const mdxFile = mdx.get(name)
  const mdxProse = mdxFile
    ? offline(
        fromMdx(read(mdxFile)),
        path,
        componentPaths,
      ).replace(/^# .+\n+/, "")
    : ""
  const details =
    name === "Select"
      ? mdxProse.replace(/^(?:>[^\n]*\n)+\n*/, "")
      : mdxProse
  const prose = [componentIntros[name], details, recipe]
    .filter(Boolean)
    .join("\n\n")
  if (!prose)
    throw new Error(
      `Add documentation for ${name} from ${entry.specifier}.`,
    )

  const story = mdxFile?.replace(/\.mdx$/, ".stories.tsx")
  const documentedExample =
    exampleIn(recipe ?? "", name) ??
    exampleIn(mdxProse, name)
  const example =
    documentedExample ??
    (story && storyExample(story, name))
  if (!example)
    throw new Error(
      `Add an example for ${name} from ${entry.specifier}.`,
    )
  const explanation = prose
    .replace(exampleFences, (original, code) =>
      usesExport(code, name) &&
      code.trim() !== documentedExample &&
      !isCompleteExample(code.trim(), name)
        ? ""
        : original,
    )
    .trim()

  const source = relative(
    directory,
    declaration.getSourceFile().fileName,
  )
  const comment =
    ts.getJSDocDeprecatedTag(declaration)?.comment
  const deprecation =
    typeof comment === "string"
      ? comment
          .trim()
          .split(/\n\s*\n/, 1)[0]
          .replace(/\s+/g, " ")
      : ""
  const exampleBlock = documentedExample
    ? ""
    : `\n\n## Example from the stories\n\nSee the full [story example](../../${relative(directory, story)}).\n\n${fence(example)}`
  return [
    `# ${name}`,
    deprecation ? `> **Deprecated.** ${deprecation}` : "",
    fence(
      `import { ${name} } from "${entry.specifier}"`,
      "ts",
    ),
    explanation + exampleBlock,
    `## Published TypeScript API\n\n${fence(typeDetails(item), "ts")}\n\n[Full declarations](../../${source})`,
  ]
    .filter(Boolean)
    .join("\n\n")
}

export const createPackageDocs = (directory) => {
  const manifest = JSON.parse(
    read(join(directory, "package.json")),
  )
  const entries = readPublicEntries(directory, manifest)
  const pages = new Map()
  const mdx = componentSources(directory)
  const recipes = readRecipes(directory)
  const componentPaths = new Map()
  const pagePath = (entry, item) => {
    const folder = item.isHook ? "hooks" : "components"
    const suffix = entry.specifier
      .slice(manifest.name.length)
      .replaceAll("/", "-")
    return `${folder}/${item.name}${suffix}.md`
  }
  for (const entry of entries) {
    for (const item of entry.exports) {
      if (
        item.isComponent &&
        !componentPaths.has(item.name)
      ) {
        componentPaths.set(item.name, pagePath(entry, item))
      }
    }
  }
  const index = [
    `# ${manifest.name} ${manifest.version}`,
    "These docs describe the API shipped with this package version.",
    "[Package README](../README.md)",
  ]
  if (manifest.name === "@charcuterie/ui") {
    index.push(
      "[Build a screen and choose components](building-an-app.md)",
      "[Agent skill](../skills/charcuterie/SKILL.md)",
    )
  }
  if (manifest.name === "@charcuterie/logic") {
    index.push(packageRules)
  }

  for (const entry of entries) {
    const lines = [
      `## \`${entry.specifier}\`\n`,
      `[Package file](../${entry.target.replace(/^\.\//, "")})\n`,
    ]
    if (entry.target.includes("*")) {
      index.push(
        `## \`${entry.specifier}\`\n\nThis pattern exposes packaged files. Prefer the named entry points above for library APIs.`,
      )
      continue
    }
    const errors = []
    for (const item of entry.exports) {
      const name = `\`${item.name}\``
      if (item.isHook || item.isComponent) {
        const path = pagePath(entry, item)
        try {
          pages.set(
            path,
            pageFor({
              item,
              entry,
              directory,
              mdx,
              recipes,
              path,
              componentPaths,
            }),
          )
        } catch (error) {
          errors.push(error.message)
        }
        lines.push(`- ${markdownLink(name, path)}`)
      } else {
        const owner =
          entry.specifier === "@charcuterie/ui/tokens"
            ? "@charcuterie/tokens"
            : manifest.name
        if (
          !item.isType &&
          !indexOnlyExports[owner]?.includes(item.name)
        ) {
          errors.push(
            `Add a documentation page or an index-only entry for ${item.name} from ${entry.specifier}.`,
          )
          continue
        }
        const declarationFile = relative(
          directory,
          item.declaration.getSourceFile().fileName,
        )
        const file =
          declarationFile.startsWith("../") ||
          declarationFile.startsWith("node_modules/")
            ? entry.target.replace(/^\.\//, "")
            : declarationFile
        lines.push(`- ${markdownLink(name, `../${file}`)}`)
      }
    }
    if (errors.length) throw new Error(errors.join("\n"))
    index.push(lines.join("\n"))
  }
  if (manifest.name === "@charcuterie/ui")
    pages.set(
      "building-an-app.md",
      buildGuide(componentPaths),
    )
  pages.set("README.md", index.join("\n\n"))
  for (const [file, contents] of pages)
    assertPublicPackageDocs(contents, file)
  return pages
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const directory = process.cwd()
  const supported = ["ui", "logic", "tokens"].map((name) =>
    join(root, "packages", name),
  )
  if (!supported.includes(directory)) {
    throw new Error(
      "Run the docs generator from the UI, logic, or tokens package.",
    )
  }
  const pages = createPackageDocs(directory)
  const skills = join(directory, "skills")
  if (existsSync(skills)) checkPackageDocsDirectory(skills)
  const destination = join(directory, "docs")
  if (existsSync(destination))
    rmSync(destination, { recursive: true })
  mkdirSync(destination, { recursive: true })
  for (const [file, contents] of pages) {
    const target = join(destination, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, `${contents}\n`)
  }
}
