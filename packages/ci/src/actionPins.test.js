import { readdirSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import {
  findUnpinnedUses,
  isTagName,
} from "./actionPins.js"

const workflowsDirectory = new URL(
  "../../../.github/workflows/",
  import.meta.url,
)

const sharedWorkflows = readdirSync(workflowsDirectory)
  .filter((name) => /^shared-.+\.ya?ml$/.test(name))
  .sort()

const PIN =
  "actions/checkout@11d5960a326750d5838078e36cf38b85af677262"

describe("the shared workflows", () => {
  it("are all found, so a rename cannot empty the check", () => {
    expect(sharedWorkflows).toEqual([
      "shared-docs-lint.yml",
      "shared-docs-only-changes.yml",
      "shared-native-lint.yml",
      "shared-vrt.yml",
    ])
  })

  it.each(sharedWorkflows)(
    "%s pins every remote action to a commit SHA with its tag in a comment",
    (name) => {
      const text = readFileSync(
        new URL(name, workflowsDirectory),
        "utf8",
      )

      expect(findUnpinnedUses(name, text)).toEqual([])
    },
  )
})

describe(isTagName, () => {
  it.each([
    "v4",
    "v4.1.2",
    "workflows-v1",
    "release/stable-4",
  ])("accepts %s", (name) => {
    expect(isTagName(name)).toBe(true)
  })

  it.each([
    "?",
    "v4..v5",
    "v4^",
    "a:b",
    "a*",
    "a[1]",
    "a\\b",
    "a@{1}",
    "a/",
    "/a",
    "a//b",
    ".a",
    "a/.b",
    "a.",
    "a.lock",
    "a/b.lock/c",
  ])("refuses %j", (name) => {
    expect(isTagName(name)).toBe(false)
  })
})

describe(findUnpinnedUses, () => {
  it.each([
    `jobs:\n  a:\n    steps:\n      - uses: ${PIN} # v4\n`,
    `jobs:\n  a:\n    steps:\n      - uses: "${PIN}" # v4\n`,
    `jobs:\n  a:\n    steps:\n      - uses: '${PIN}'  #v4\r\n`,
    `jobs:\n  a:\n    steps:\n      - {uses: ${PIN}} # v4\n`,
    "jobs:\n  a:\n    steps:\n      - uses: ./.github/actions/local\n",
    `jobs:\n  a:\n    steps:\n      - uses: docker://alpine@sha256:${"0".repeat(64)}\n`,
    `jobs:\n  v:\n    uses: o/r/.github/workflows/x.yml@${"a".repeat(40)} # workflows-v1\n`,
    `runs:\n  using: composite\n  steps:\n    - uses: ${PIN} # v4\n`,
    // Text in a run block or a comment is not an action.
    "jobs:\n  a:\n    steps:\n      - run: |\n          cat <<EOF\n          uses: actions/checkout@v4\n          EOF\n",
    'jobs:\n  a:\n    steps:\n      # uses: actions/checkout@v4\n      - run: "echo uses: x"\n',
    // A non-breaking space is part of a tag name, as Git reads it.
    `jobs:\n  a:\n    steps:\n      - uses: ${PIN} # \u00a0.v4\n`,
    `jobs:\n  a:\n    steps:\n      - uses: ${PIN} # v\u00a04\n`,
    // A tag name need not be SemVer.
    `jobs:\n  a:\n    steps:\n      - uses: ${PIN} # release/stable-4\n`,
    // A comment inside a flow mapping, still on the value's line.
    `jobs:\n  a:\n    steps:\n      - {uses: ${PIN}, # v4\n         name: x}\n`,
    // A quoted "<<" is an ordinary key, not a merge.
    'jobs:\n  a:\n    steps:\n      - "<<": x\n        run: echo\n',
  ])("accepts %j", (text) => {
    expect(findUnpinnedUses("case", text)).toEqual([])
  })

  it.each([
    [
      "a tag",
      "jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v4\n",
      "names an action by a tag or branch",
    ],
    [
      "a tag with a comment",
      "jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v4 # v4\n",
      "names an action by a tag or branch",
    ],
    [
      "a tag in a flow mapping",
      "jobs:\n  a:\n    steps:\n      - {uses: actions/checkout@v4}\n",
      "names an action by a tag or branch",
    ],
    [
      "a tag under a quoted key",
      'jobs:\n  a:\n    steps:\n      - "uses": actions/checkout@v4\n',
      "names an action by a tag or branch",
    ],
    [
      "a tag in a folded scalar",
      "jobs:\n  a:\n    steps:\n      - uses: >-\n          actions/checkout@v4\n",
      "names an action by a tag or branch",
    ],
    [
      "a branch",
      "jobs:\n  a:\n    steps:\n      - uses: actions/checkout@main\n",
      "names an action by a tag or branch",
    ],
    [
      "no ref",
      "jobs:\n  a:\n    steps:\n      - uses: actions/checkout\n",
      "names an action by a tag or branch",
    ],
    [
      "a SHA with no tag comment",
      `jobs:\n  a:\n    steps:\n      - uses: ${PIN}\n`,
      "has no trailing '# <tag>' comment",
    ],
    [
      "a SHA with the comment glued on",
      `jobs:\n  a:\n    steps:\n      - uses: ${PIN}#v4\n`,
      "names an action by a tag or branch",
    ],
    [
      "a short SHA",
      "jobs:\n  a:\n    steps:\n      - uses: actions/checkout@11d5960 # v4\n",
      "names an action by a tag or branch",
    ],
    [
      "an upper-case SHA",
      `jobs:\n  a:\n    steps:\n      - uses: ${PIN.toUpperCase()} # v4\n`,
      "names an action by a tag or branch",
    ],
    [
      "a Docker tag",
      "jobs:\n  a:\n    steps:\n      - uses: docker://alpine:3.20\n",
      "without a sha256 digest",
    ],
    [
      "an empty value",
      "jobs:\n  a:\n    steps:\n      - uses: ''\n",
      "names no action",
    ],
    [
      "an alias",
      `x: &pin ${PIN}\njobs:\n  a:\n    steps:\n      - uses: *pin # v4\n`,
      "uses a YAML alias (*pin)",
    ],
    [
      "a step that is an alias",
      "x:\n  - &checkout {uses: actions/checkout@v6}\njobs:\n  a:\n    steps:\n      - *checkout\n",
      "uses a YAML alias (*checkout)",
    ],
    [
      "a SHA whose only # is inside a quoted value",
      `jobs:\n  a:\n    steps:\n      - {uses: ${PIN}, name: "hello # world"}\n`,
      "has no trailing '# <tag>' comment",
    ],
    [
      "a SHA whose comment is prose, not a tag",
      `jobs:\n  a:\n    steps:\n      - uses: ${PIN} # fetch the entire history\n`,
      "has no trailing '# <tag>' comment",
    ],
    [
      "a SHA whose comment follows another key",
      `jobs:\n  a:\n    steps:\n      - {uses: ${PIN}, name: x} # v4\n`,
      "has no trailing '# <tag>' comment",
    ],
    [
      "a SHA whose comment is not a tag name",
      `jobs:\n  a:\n    steps:\n      - uses: ${PIN} # ?\n`,
      "has no trailing '# <tag>' comment",
    ],
    [
      "a SHA whose comment is a range, not a tag name",
      `jobs:\n  a:\n    steps:\n      - uses: ${PIN} # v4..v5\n`,
      "has no trailing '# <tag>' comment",
    ],
    [
      "a SHA whose comment holds a DEL character",
      `jobs:\n  a:\n    steps:\n      - uses: ${PIN} # v\u007f4\n`,
      "has no trailing '# <tag>' comment",
    ],
    [
      "a SHA with an empty comment",
      `jobs:\n  a:\n    steps:\n      - uses: ${PIN} #\n`,
      "has no trailing '# <tag>' comment",
    ],
    [
      "a SHA whose comment is on the next line",
      `jobs:\n  a:\n    steps:\n      - uses: ${PIN}\n        # v4\n`,
      "has no trailing '# <tag>' comment",
    ],
    [
      "a reusable workflow by tag",
      "jobs:\n  v:\n    uses: o/r/.github/workflows/x.yml@workflows-v1\n",
      "names an action by a tag or branch",
    ],
    [
      "a composite action step by tag",
      "runs:\n  using: composite\n  steps:\n    - uses: actions/checkout@v4\n",
      "names an action by a tag or branch",
    ],
    ["invalid YAML", "jobs: [\n", "is not valid YAML"],
    [
      "a merge key",
      "jobs:\n  a:\n    steps:\n      - <<: {uses: actions/checkout@v4}\n",
      "uses a YAML merge key",
    ],
    [
      "a merge key around a pinned action",
      `jobs:\n  a:\n    steps:\n      - <<: {uses: ${PIN}} # v4\n`,
      "uses a YAML merge key",
    ],
    [
      "a merge key tagged !!merge",
      'jobs:\n  a:\n    steps:\n      - !!merge "<<": {uses: actions/checkout@v6}\n',
      "uses a YAML merge key",
    ],
  ])("refuses %s", (_, text, reason) => {
    const problems = findUnpinnedUses("case", text)

    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain(reason)
  })

  it("refuses a merged alias for both the merge key and the alias", () => {
    expect(
      findUnpinnedUses(
        "case",
        "x: &v {uses: o/r/.github/workflows/x.yml@v1}\njobs:\n  v:\n    <<: *v\n",
      ),
    ).toEqual([
      "case:4: uses a YAML merge key (<<), which can hide a `uses`; write the keys out",
      "case:4: uses a YAML alias (*v), which can hide a `uses`; write the value out",
    ])
  })

  it("does not let one comment serve two pins on one line", () => {
    expect(
      findUnpinnedUses(
        "case",
        `jobs:\n  a:\n    steps: [{uses: ${PIN}}, {uses: ${PIN}}] # v4\n`,
      ),
    ).toEqual([
      `case:3: is pinned but has no trailing '# <tag>' comment: ${PIN}`,
    ])
  })

  it.each([
    ["LF", "\n"],
    ["CRLF", "\r\n"],
    ["CR", "\r"],
  ])(
    "reads a pin on the last line the same with %s line breaks",
    (_, lineBreak) => {
      const lines = [
        "jobs:",
        "  a:",
        "    steps:",
        `      - uses: ${PIN} # v7`,
        "      - uses: actions/cache@v5",
      ]

      expect(
        findUnpinnedUses("case", lines.join(lineBreak)),
      ).toEqual([
        "case:5: names an action by a tag or branch, not a full commit SHA: actions/cache@v5",
      ])
      expect(
        findUnpinnedUses(
          "case",
          `${lines.slice(0, 4).join(lineBreak)}${lineBreak}`,
        ),
      ).toEqual([])
      expect(
        findUnpinnedUses(
          "case",
          lines.slice(0, 4).join(lineBreak),
        ),
      ).toEqual([])
    },
  )

  it("names the file and line of each problem", () => {
    expect(
      findUnpinnedUses(
        "shared-x.yml",
        "jobs:\n  a:\n    steps:\n      - uses: actions/cache@v5\n  b:\n    steps:\n      - uses: actions/checkout@v7\n",
      ),
    ).toEqual([
      "shared-x.yml:4: names an action by a tag or branch, not a full commit SHA: actions/cache@v5",
      "shared-x.yml:7: names an action by a tag or branch, not a full commit SHA: actions/checkout@v7",
    ])
  })
})
