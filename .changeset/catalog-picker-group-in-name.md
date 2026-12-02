---
"@charcuterie/ui": minor
---

`CatalogPicker`: a row and the trigger now say their group in their accessible names. The group badge is decorative, so two groups' rows with the same label, such as two accounts that both star "Opus" in Favorites, used to read identically, and so did the trigger.

- A row is named `"<label>"`, then `" <description>"`, then `", <group label>"` when it has a group: `"Opus, Team Two"`.
- The trigger is named `"<label>: <chosen label>, <group label>"` when the chosen item has a group: `"Agent: Opus, Team Two"`. The dialog it opens is named by the trigger, so it changes too.
- An item with `groupId: null`, or whose group is missing, is named as before.

**This changes accessible names that consumers' tests may query.** A test that finds the trigger, the dialog, or a grouped option by its exact old name must add the group; an ungrouped option's name is unchanged. A regular expression anchored at the start, such as `/^Agent: /`, still matches. The visible text is unchanged.
