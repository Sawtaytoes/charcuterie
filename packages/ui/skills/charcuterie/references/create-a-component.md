# Add a shared component

1. Compare the needed behavior with the [component-choice table](../../../docs/building-an-app.md#the-component-choice-table) and the [UI index](../../../docs/README.md). Check sibling components before adding a new public shape.
2. In a Charcuterie checkout, read the repository's `AGENTS.md`, decision index, and the [UI component checklist](../../../README.md#adding-a-component). Put rendering and ARIA in UI. Use the state kinds in logic where they fit. State-hook options initialize once. Keep tokens independent of UI and logic.
3. Put the component, Storybook MDX, stories, and tests in the same component directory. Export the component and its public types from the intended entry. Include a short example and explain what the caller must supply for names, focus, keyboard interaction, or announcements. The package build uses that MDX, the story, and the emitted declarations to generate its page.
4. Exercise the named role and keyboard path with the library test harness. Run the package build, check the generated page, and verify the tarball through the package documentation test.
