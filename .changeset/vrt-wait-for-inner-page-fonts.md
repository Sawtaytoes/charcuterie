---
"@charcuterie/ci": patch
---

The shared Storybook capture now also waits for the pages inside an `<iframe>`. CastKit draws each view in one, at the real size of its panel. The capture looked only at the outer page, whose render was finished and whose `document.fonts` knows nothing about another document, so a busy runner could take the shot while the inner page still showed its fallback font; two calendar shots became a wrong baseline that way. Each inner page now has to finish its own story and then load its own fonts. An inner page that has not done so after 30 s is shot as it is, with a warning that names it. A lazy `<iframe>` that has not begun to load is not waited for.
