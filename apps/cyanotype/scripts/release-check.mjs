// The checks of a deployed site (docs/hosting.md, "Deploy, check and roll back", and section 9), against one address:
// the live site, cyanotype-ztp.pages.dev, or a preview. Run it in apps/cyanotype after the workflow Deploy has
// finished:
//   node scripts/release-check.mjs <base URL> [<commit>]
// The checks, and the commit that each address takes without <commit>, are those that every site shares
// (@abstractclass/site/release-check.mjs, design 29). Cyanotype takes the shared check of the practice games'
// Function (`practiceGames`). Its early access hides one page, the board's lab (/lab/board), which leads home there
// (design 33, "Decision", item 11).
import { releaseCheck } from "@abstractclass/site/release-check.mjs";

await releaseCheck({
  lock: new URL("../engine.lock.json", import.meta.url),
  branchOf: { "cyanotype-ztp.pages.dev": "origin/main", "dev.cyanotype-ztp.pages.dev": "origin/dev" },
  // "Early Access" goes from this list when the site leaves the early access (VITE_EDITION).
  menu: ["Early Access", "Practice", "Review", "Analysis", "Tools", "Notation", "About"],
  // The page that is not in the early access (design 33).
  leadHome: ["/lab/board"],
  // The practice games' Function (docs/hosting.md, "Cyanotype's practice games").
  practiceGames: true,
});
