// The practice bot of a site's preview, for the browser tests that play a practice game against it on Hedge School or
// Cyanotype (practice-not-kept.spec.ts, practice-games.spec.ts). A spec file cannot import from another spec file, so
// the helper is here.
import { test, type Page } from "./page-log.ts";

/** The first network in the manifest of the site at `base`. The case skips when the site has no practice bot, and
 *  fails in CI. */
export async function practiceNetwork(page: Page, base: string): Promise<string> {
  const manifest = await page.request.get(new URL("/engine/manifest.json", base).href).then(r => r.json()).catch(() => null);
  const artifacts = (manifest?.artifacts ?? []) as { kind: string; id: string }[];
  const bot = artifacts.some(a => a.kind === "practice-library"), model = artifacts.find(a => a.kind === "model");
  const why = "the preview has no practice bot: run `npm run engine` in the site's folder before its build";
  if ((!bot || !model) && process.env.CI) throw new Error(why);
  test.skip(!bot || !model, why);
  return model!.id;
}
