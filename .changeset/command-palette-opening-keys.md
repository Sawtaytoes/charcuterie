---
"@charcuterie/ui": patch
---

`CommandPalette` keeps printable keys typed while it is opening, before the search field is focused. A quick `bed` opens with `bed`. Keys with Ctrl, Alt, or Meta, keys that are composing, and keys another handler already claimed are unchanged, and typing after the field is focused is unchanged.
