// What a site's vite.config.ts takes of its build: the commit and the site's address.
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
