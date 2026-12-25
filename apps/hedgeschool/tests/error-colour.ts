// The colour of an error's text (`text-error`, --error in packages/site/src/site.css), in each theme, for the specs
// that check an error line. src/errorShade.test.ts checks the token's contrast.
import { expect, type Locator } from "@playwright/test";
import { inEachTheme } from "./each-theme.ts";

/** The error's colour (--error, site.css) in each theme. */
const ERROR = { light: "rgb(198, 43, 47)", dark: "rgb(244, 113, 105)" } as const;

/** Waits until a text (or, with `property`, another of its colours) has the error's colour, in the light theme and then
 *  the dark. */
export const expectErrorColour = (text: Locator, property = "color") =>
  inEachTheme(text.page(), theme => expect(text, theme).toHaveCSS(property, ERROR[theme]));

/** Checks that a text beside an error's does not have the error's colour, in either theme. */
export const expectNoErrorColour = (text: Locator) =>
  inEachTheme(text.page(), theme => expect(text, theme).not.toHaveCSS("color", ERROR[theme]));
