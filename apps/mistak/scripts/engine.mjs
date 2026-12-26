// Mistak's engine step (`npm run engine [-- --deploy]`): the engine package's step, with the practice bot's komi cap and
// the words of Tak's bot and rules, which the checks of the practice modules read (the package's practice-check.ts).
import { fetchEngine } from "@abstractclass/engine/fetch-engine.mjs";
import { needInstall } from "../../../scripts/installed.mjs";
import { ENGINE_KOMI_CAP } from "../src/lib/game/komi.ts";

needInstall("engine");
await fetchEngine({
  maxKomi: ENGINE_KOMI_CAP,
  words: { komiRefusal: /^the komi is a multiple of half a flat/, first: "white" },
});
