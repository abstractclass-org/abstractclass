// Blueprints's facts for the page "How a review works" against the review's view. Run: npm test.
import { testGameFacts } from "@abstractclass/review/testing/gameFacts.ts";
import { GAME_FACTS } from "./gameFacts.ts";

testGameFacts(GAME_FACTS, async () => (await import("./blueprintsView.ts")).blueprintsView);
