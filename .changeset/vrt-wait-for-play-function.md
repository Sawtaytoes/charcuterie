---
"@charcuterie/ci": patch
---

The shared Storybook capture now waits for a story's play function to end before it takes the shot. It reads Storybook's own record of the story's render and shoots once the phase is `finished` and no play is still running, so a re-render during the play (an args update) cannot end the wait early. Before, a play that waited for data a mock answers inside the page could be shot partway through, because the network wait cannot see an in-page mock and a busy runner outlasts the 400 ms settle; mux-magic's PathValueInput autocomplete story was shot with its list still reading "Loading..." that way. A story with no play function waits no longer than before. A play still running after 30 s is shot as it is, with a warning that names the story and the phase it was in, and a story that shows Storybook's error display is named as well; in CI both are `::warning::` annotations. Charcuterie's own docs capture waits the same way.
