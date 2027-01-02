// Draws a context's pages in CI's Linux font, DejaVu Sans, on another system: for the specs with HS_TEST_FONTS
// (page-log.ts), and for scripts/compare-boxes.mjs.
import { readFileSync } from "node:fs";
import type { BrowserContext } from "@playwright/test";

/** The name that the pages know the font by. */
export const TEST_FONT = "HS test font";

/** The regular and the bold font of `folder`, which holds DejaVuSans.ttf and DejaVuSans-Bold.ttf, in base64. */
export const readTestFonts = (folder: string) => ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf"]
  .map(file => readFileSync(`${folder}/${file}`).toString("base64"));

/** Each page of `context` from now on loads `fonts` (readTestFonts) as web fonts in place of the body's font, with the
 *  weights as Linux's fontconfig maps them: the regular up to 549, the bold from 550. A font that an element sets for
 *  itself (Fira Code) stays. */
export const drawInTestFonts = (context: BrowserContext, fonts: string[]) =>
  context.addInitScript(([name, regular, bold]) => {
    const add = () => {
      const style = document.createElement("style");
      style.textContent = `@font-face{font-family:"${name}";src:url(data:font/ttf;base64,${regular});font-weight:100 549}
@font-face{font-family:"${name}";src:url(data:font/ttf;base64,${bold});font-weight:550 900}
body{font-family:"${name}" !important}`;
      document.head.append(style);
    };
    if (document.head) add(); else document.addEventListener("DOMContentLoaded", add);
  }, [TEST_FONT, ...fonts]);
