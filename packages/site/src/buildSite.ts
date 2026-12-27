// What a site's vite.config.ts takes of its build: the commit, the site's address and the partner sites' test.
import { execSync } from "node:child_process";

/** The site's version, for the footer: the commit it is built from. Cloudflare's build names it, else Git. */
export function buildCommit(): string {
  const named = process.env.CF_PAGES_COMMIT_SHA ?? process.env.WORKERS_CI_COMMIT_SHA;
  try { return named ?? execSync("git rev-parse HEAD").toString().trim(); } catch { return "unknown"; }
}

/** The site's address, for what leaves the site and comes back to it: its tools, which update from it and open their
 *  games there. The deploy's build of main (.github/workflows/deploy.yml, which sets Cloudflare's build variables) is
 *  the live site, at `live`, a build of another branch its preview, and a local build the local preview server.
 *  SITE_ORIGIN sets another. */
export const buildOrigin = (live: string): string => process.env.SITE_ORIGIN
  ?? (process.env.CF_PAGES_BRANCH === "main" ? live : process.env.CF_PAGES_URL ?? "http://127.0.0.1:4173");

/** Turns on the partner sites' test (@abstractclass/import/partners.ts, PartnerSite's `test`; Hedge School's design 18)
 *  in the deploy's build of the branch partner_test: it also takes a partner's pages on the developer's own computer
 *  (localhost), so that a partner can test before its own site is live. The live site (main) and the dev preview never
 *  do. For a local build, VITE_PARTNER_TEST=1 sets it. A vite.config.ts calls this at its top level: Vite reads the
 *  VITE_ variables after it loads that file. */
export function setPartnerTest(): void {
  if (process.env.CF_PAGES_BRANCH === "partner_test") process.env.VITE_PARTNER_TEST ??= "1";
}
