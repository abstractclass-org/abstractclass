// Checks the colour of an error's text (--error, @abstractclass/site's site.css) on the three sites: in each theme, its
// contrast is at least 4.5:1 on each background that an error line stands on (WCAG 1.4.3, text of a normal size): the
// page, a panel, and panel-2 (a toast, a dialog). The contrast is WCAG's, from the relative luminance (colour.ts).
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { siteThemes } from "@abstractclass/site/themeTokens.ts";
import { contrast, hexToLinear } from "./lib/colour.ts";

for (const site of ["hedgeschool", "cyanotype", "mistak"]) {
  test(`${site}: an error's text is 4.5:1 or more on the page, a panel and panel-2, in both themes`, () => {
    for (const [name, theme] of Object.entries(siteThemes(new URL(`../../${site}/src/app.css`, import.meta.url)))) {
      for (const back of ["--bg", "--panel", "--panel-2"]) {
        const error = theme["--error"], ratio = contrast(hexToLinear(error), hexToLinear(theme[back]));
        assert.ok(ratio >= 4.5, `${name}, --error ${error} on ${back} ${theme[back]}: ${ratio.toFixed(2)}:1`);
      }
    }
  });
}
