// Checks that the board's and the review's own drawings take only colours that the site's style sheets give: an
// unknown token makes a fill invalid, and SVG then draws it black in both themes. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { siteThemes } from "@abstractclass/site/themeTokens.ts";

const FILES = ["src/lib/board/Board.svelte", "src/lib/review/ReviewBoard.svelte", "src/lib/review/MoveShape.svelte"];

test("each token that the board's drawings take is in both themes, or set by the drawing itself", () => {
  const { light, dark } = siteThemes(new URL("../../app.css", import.meta.url));
  for (const file of FILES) {
    const text = readFileSync(file, "utf8");
    const own = new Set([...text.matchAll(/style:(--[\w-]+)=/g)].map(m => m[1]));
    // A name with a part from the markup (var(--{b.label}-fill)) is not read here.
    for (const [, name] of text.matchAll(/var\((--[\w-]+)[),]/g)) {
      assert.ok(own.has(name) || (name in light && name in dark), `${file}: ${name}`);
    }
  }
});
