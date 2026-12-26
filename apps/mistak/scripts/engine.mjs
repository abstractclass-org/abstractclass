// Mistak's engine step (`npm run engine [-- --deploy]`): the engine package's step, with the practice bot's komi cap and
// the words of Tak's bot and rules, which the checks of the practice modules read (the package's practice-check.ts).
import { needInstall } from "../../../scripts/installed.mjs";

needInstall("engine");
const { fetchEngine } = await import("@abstractclass/engine/fetch-engine.mjs");
const { ENGINE_KOMI_CAP } = await import("../src/lib/game/komi.ts");
await fetchEngine({
  maxKomi: ENGINE_KOMI_CAP,
  words: { komiRefusal: /^the komi is a multiple of half a flat/, first: "white" },
});
