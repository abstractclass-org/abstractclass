// The practice bot of a site's preview, for the browser tests that play a practice game against it on any of the sites
// (practice-not-kept.spec.ts, practice-games.spec.ts, practice-stop.spec.ts). A spec file cannot import from another
// spec file, so the helper is here.
import { test, type Page } from "./page-log.ts";

/** The practice library's address and the first network in the manifest of the site at `base`. The case skips when
 *  the site has no practice bot, and fails in CI. */
export async function practiceBot(page: Page, base: string): Promise<{ library: string; network: string }> {
  const manifest = await page.request.get(new URL("/engine/manifest.json", base).href).then(r => r.json()).catch(() => null);
  const artifacts = (manifest?.artifacts ?? []) as { kind: string; url: string; id: string }[];
  const library = artifacts.find(a => a.kind === "practice-library"), model = artifacts.find(a => a.kind === "model");
  const why = "the preview has no practice bot: run `npm run engine` in the site's folder before its build";
  if ((!library || !model) && process.env.CI) throw new Error(why);
  test.skip(!library || !model, why);
  return { library: new URL(library!.url, base).href, network: model!.id };
}
