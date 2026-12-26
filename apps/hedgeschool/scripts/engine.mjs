// Hedge School's engine step (`npm run engine [-- --deploy]`): the engine package's step, with the site's komi limit.
import { needInstall } from "../../../scripts/installed.mjs";

needInstall("engine");
const { fetchEngine } = await import("@abstractclass/engine/fetch-engine.mjs");
const { MAX_RECORD_KOMI } = await import("../src/lib/game/record.ts");
await fetchEngine({ maxKomi: MAX_RECORD_KOMI });
