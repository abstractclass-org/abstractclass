// Mistak's engine step (`npm run engine [-- --deploy]`): the engine package's step, with the site's komi limit.
import { fetchEngine } from "@abstractclass/engine/fetch-engine.mjs";
import { MAX_KOMI } from "../src/lib/game/komi.ts";

await fetchEngine({ maxKomi: MAX_KOMI });
