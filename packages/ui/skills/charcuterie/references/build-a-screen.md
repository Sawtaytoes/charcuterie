# Build a screen

1. Read the [app setup and component-choice table](../../../docs/building-an-app.md). Match the screen to the existing app's stylesheet, adapter, and lint setup. For a new app, follow the Tailwind source and stylesheet instructions in the guide.
2. Choose the screen structure with `Shell`, `Header`, `Rail`, and `Main`. Pick links for destinations and buttons for actions. For each form control, decide whether it needs `Field` for a label and error. Use `Picker` for a short options list, `Listbox` for a custom trigger, and `Combobox` for type-to-search. Native `Select` is deprecated.
3. Read the matching pages in the [UI index](../../../docs/README.md). Apply their naming, focus, keyboard, and dismissal contracts. Keep data and routing decisions in the app. The app supplies icons.
4. Test the primary task using accessible role and name queries. Test keyboard operation, dismissal and focus return where relevant, and the layout at a narrow container width.
