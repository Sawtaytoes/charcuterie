---
"@charcuterie/ui": patch
---

`Combobox` in attached-input mode (`inputRef`) moves its highlight back to the top match when the query changes. It kept the row the arrow keys had reached, so typing more and pressing Enter could pick a different option than the best match.
