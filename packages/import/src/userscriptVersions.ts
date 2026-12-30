// The userscript's two versions, for a site's vite.config.ts.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** For Tampermonkey: the build's time (UTC), which grows with each build, so that Tampermonkey takes each new build as
 *  an update. */
export function userscriptVersion(): string {
  const now = new Date(), pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getUTCFullYear()}.${now.getUTCMonth() + 1}.${now.getUTCDate()}.${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
}

/** The files of this folder that write the text of each userscript: its frame. */
export const FRAME = ["userscript.ts", "pageCode.ts"].map(f => fileURLToPath(new URL(f, import.meta.url)));

/** The files that make the code of a site's userscript: its frame, the files of this folder that its page code
 *  takes (`shared`), and the site's own (`own`, beside the module whose address is `beside`). Each site's
 *  userscriptFiles.ts gives them. The site's test compares them with what the script carries (carriedFiles.ts). */
export const scriptFiles = (beside: string, own: string[], shared: string[] = []): string[] =>
  [...FRAME, ...shared.map(f => fileURLToPath(new URL(f, import.meta.url))), ...own.map(f => fileURLToPath(new URL(f, beside)))];

/** For the import page: a hash of the files that make the userscript's code (scriptFiles), so that it tells a player of
 *  an out-of-date userscript only when that code changed. */
export const userscriptCode = (files: string[], read = (file: string) => readFileSync(file, "utf8")): string =>
  createHash("sha256").update(files.map(file => read(file)).join("\0")).digest("hex").slice(0, 12);
