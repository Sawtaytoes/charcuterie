---
"@charcuterie/ci": patch
---

The shared Storybook capture now waits for a story's play function to end before it takes the shot. It reads Storybook's own record of the story's lifecycle and shoots once the render is `finished`, `errored`, or `aborted`. Before, a play that waited for data a mock answers inside the page could be shot partway through, because the network wait cannot see an in-page mock and a busy runner outlasts the 400 ms settle; mux-magic's PathValueInput autocomplete story was shot with its list still reading "Loading..." that way. A story with no play function waits no longer than before. A play still running after 30 s is shot as it is, with a warning that names the story and the phase it was in. Charcuterie's own docs capture waits the same way.
