// The userscript's two versions, for a site's vite.config.ts.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/** For Tampermonkey: the build's time (UTC), which grows with each build, so that Tampermonkey takes each new build as
 *  an update. */
export function userscriptVersion(): string {
  const now = new Date(), pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getUTCFullYear()}.${now.getUTCMonth() + 1}.${now.getUTCDate()}.${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
}

/** For the import page: a hash of the files that make the userscript's code (its frame here, and the site's page code,
 *  the `files` in `folder`), so that it tells a player of an out-of-date userscript only when that code changed. */
export const userscriptCode = (folder: string, files: string[]): string => createHash("sha256")
  .update([...["userscript.ts", "pageCode.ts", "historyButtons.ts", "jamRows.ts"].map(f => new URL(f, import.meta.url)), ...files.map(f => `${folder}/${f}`)]
    .map(f => readFileSync(f, "utf8")).join("\0"))
  .digest("hex").slice(0, 12);
