// The three sites for a spec whose cases are the same on each: a site's name, the address of its page at a path, and
// why its cases skip ("" where they run). Hedge School is the project's own base (BASE_URL). Cyanotype's cases skip
// when CYANOTYPE_BASE_URL gives no preview, and Mistak's when MISTAK_BASE_URL gives none.
import { CYANOTYPE } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK } from "./mistak-review.ts";

const pageAt = (origin: string | undefined) => (path: string) => (origin ? new URL(path, origin).href : path);

export const SITES = [
  { name: "Hedge School", at: pageAt(undefined), skip: "" },
  { name: "Cyanotype", at: pageAt(CYANOTYPE), skip: CYANOTYPE ? "" : "CYANOTYPE_BASE_URL gives no Cyanotype preview" },
  { name: "Mistak", at: pageAt(MISTAK), skip: MISTAK ? "" : NO_MISTAK },
];
