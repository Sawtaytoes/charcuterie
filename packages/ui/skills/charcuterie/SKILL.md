---
name: charcuterie
description: Choose and compose Charcuterie React components for app screens, use the installed library APIs, or add a shared component in the Charcuterie repository. Use when an app depends on @charcuterie/ui or the task names Charcuterie.
---

# Build with Charcuterie

Start with the [installed UI docs](../../docs/README.md). Their API and examples match this package's version. If this skill was copied into an agent's skill directory, open `node_modules/@charcuterie/ui/docs/README.md` from the app instead and follow its links.

- For a new screen or an app setup, use the [screen workflow](references/build-a-screen.md).
- To choose a component, use the [component-choice table](../../docs/building-an-app.md#the-component-choice-table), then read the selected component's page for props and accessible behavior.
- To add a shared component in the library repository, use the [component authoring workflow](references/create-a-component.md).
- To work directly with state, read `node_modules/@charcuterie/logic/docs/README.md` if the app installs logic directly. For tokens, start at `node_modules/@charcuterie/tokens/docs/README.md`.

Use the package entry named on each component page. Check the installed declaration linked there when you need a type the example does not cover.

The app ESLint preset enables the picker rules. Opt into the rest of the component-choice rules with `componentChoice: "all"` and the flex-overflow rules with `flexOverflow: "warn"`. See [app setup](../../docs/building-an-app.md#3-adopt-the-house-lint-config).
