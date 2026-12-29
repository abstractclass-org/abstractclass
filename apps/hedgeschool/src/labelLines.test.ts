// Checks the short lines of the quality labels on Cyanotype's board (design 33, "The board's numbers"): in each theme, the
// line and its dot (stack.ts, labelLine) are at least 3:1 against their halo, which has the board's colour (WCAG 1.4.11,
// a graphic that the player must see). The contrast is WCAG's, from the relative luminance (colour.ts).
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { siteThemes } from "@abstractclass/site/themeTokens.ts";
import { labelLine } from "../../cyanotype/src/lib/board/stack.ts";
import { contrast, hexToLinear } from "./lib/colour.ts";

const LABELS = ["great", "best", "excellent", "good", "inaccuracy", "mistake", "blunder"];

for (const [name, theme] of Object.entries(siteThemes(new URL("../../cyanotype/src/app.css", import.meta.url)))) {
  /** A token's colour: a token can name another one. */
  const colour = (token: string): string => {
    const value = theme[token], other = /^var\((--[\w-]+)\)$/.exec(value ?? "")?.[1];
    return other ? colour(other) : value;
  };
  for (const label of LABELS)
    test(`cyanotype, ${name}: the short line of the label ${label} is 3:1 or more against its halo`, () => {
      const line = colour(labelLine(label)), ratio = contrast(hexToLinear(line), hexToLinear(colour("--board-bg")));
      assert.ok(ratio >= 3, `${labelLine(label)} ${line}: ${ratio.toFixed(3)}:1`);
    });
}
