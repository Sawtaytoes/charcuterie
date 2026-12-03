# npm packages ship version-matched agent docs

- **Status:** Accepted
- **Date:** 2026-12-03
- **Type:** Packaging convention
- **Supersedes:** —
- **Superseded by:** —

## Decision

Build Markdown under `docs/` in the UI, logic, and tokens packages. Include
the folder in each tarball. The UI package also ships
`skills/charcuterie/SKILL.md` and its references. Keep the skill linked to the
docs in the installed package.

The generator reads the package export map and the emitted TypeScript
declarations. It takes the component-choice table and setup from the app
guide, component explanations from MDX, and short examples from MDX or
stories. Keep recipes for APIs without a suitable example in the owning
package. Every public component and hook requires a page. Other value
exports need an explicit index-only entry. The README provides
package-level background.

Before writing the docs, the build checks every generated page and shipped
skill file for private hostnames, private mount paths, and RFC1918 addresses.
It extracts hostname-like tokens and compares SHA-256 hashes of their final
one and two lowercase labels against a list of private suffix digests. The
pack test checks the published files with the default digests and tests
hostname matching with an injected example suffix.

## Context

An agent using Charcuterie in an app can have an older version installed
than the documentation site describes. It needs the correct import paths,
component choices, types, and accessibility behavior from the files
already on disk.

## Why

- The package manifest supplies the version and public entry points.
- MDX and stories remain the source of component guidance and demos.
- The API snippets come from the declarations consumers actually receive.
- Plain Markdown opens without Storybook, network access, or an extra dependency.

## Evidence

The package docs test regenerates the expected pages from the current
declarations, checks their contents, and uses the pnpm pack file list to
verify the published docs, skill, and relative links. The build fails
when an exported component or hook has no documentation or example.
