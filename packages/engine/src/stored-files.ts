// The files that a site serves for one engine file: the file as it is, or, when it is too large for Cloudflare Pages or
// when the caller asks, its gzip compression in one file or in parts. fetch-engine.mjs writes them.
//
// A browser keeps each path under /engine/ for a year and never asks again (each site's static/_headers). The engine's
// file under a path keeps its bytes (scripts/engine-paths.mjs), but gzip's bytes also depend on Node's zlib, so a new
// Node can compress the same file to other bytes. One compressed file is safe: the old bytes and the new decompress to
// the same file. Parts are not: a part that a browser kept does not join with the next deploy's other parts. So a
// part's name holds a hash of the whole compression.
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

/** The most bytes of one file: under Cloudflare Pages' 25 MiB. */
export const LIMIT = 24 * 1024 * 1024;

export interface StoredFile { name: string; bytes: Uint8Array }

/** The files to serve for `file` with the content `bytes`. `encoding` is there when they are compressed. */
export function storedFiles(file: string, bytes: Uint8Array, compress = false,
                            limit = LIMIT): { encoding?: "gzip"; files: StoredFile[] } {
  if (bytes.length <= limit && !compress) return { files: [{ name: file, bytes }] };
  const gz = gzipSync(bytes, { level: 9 });
  if (gz.length <= limit) return { encoding: "gzip", files: [{ name: `${file}.gz`, bytes: gz }] };
  const hash = createHash("sha256").update(gz).digest("hex").slice(0, 16);
  const files: StoredFile[] = [];
  for (let k = 0; k * limit < gz.length; k++) {
    files.push({ name: `${file}.gz.${hash}.${k}`, bytes: gz.subarray(k * limit, (k + 1) * limit) });
  }
  return { encoding: "gzip", files };
}
