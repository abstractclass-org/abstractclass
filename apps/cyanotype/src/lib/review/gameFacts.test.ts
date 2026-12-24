// Blueprints' facts for the page "How a review works" against the review's view. Run: npm test.
import { testGameFacts } from "@abstractclass/review/testing/gameFacts.ts";

testGameFacts(async () => (await import("./gameFacts.ts")).GAME_FACTS,
              async () => (await import("./blueprintsView.ts")).blueprintsView);
