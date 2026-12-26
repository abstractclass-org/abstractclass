// The checks of a deployed site (docs/hosting.md, "Deploy, check and roll back", and section 10), against one address:
// the project's pages.dev address or a preview, and the live site after its launch. Run it in apps/mistak after the
// workflow Deploy has finished:
//   node scripts/release-check.mjs <base URL> [<commit>]
// The checks, and the commit that each address takes without <commit>, are those that every site shares
// (@abstractclass/site/release-check.mjs, design 29), with the engine's files of Mistak's engine.lock.json. Its
// pages.dev address is the project's, which Cloudflare gives when the project is made (docs/hosting.md, section 10,
// step 1): mistak.pages.dev if that address is free.
// Mistak adds the two other sites' check of the practice games' Function: one POST that is not JSON, which it answers
// with 400 and stores nothing. A deployment with no database answers 503. Until the owner binds the databases and
// sets MISTAK_STORE_PRACTICE_GAMES to `on` (docs/hosting.md, "Mistak's practice games"), that 503 is a WAIT line
// that the run does not count. The deployed build tells which: a build with the variable on has the section of the
// practice games on its Privacy page (StoredGamesNotice), and then a 503 is a FAIL.
import { releaseCheck } from "@abstractclass/site/release-check.mjs";

await releaseCheck({
  lock: new URL("../engine.lock.json", import.meta.url),
  branchOf: { "mistak.pages.dev": "origin/main", "dev.mistak.pages.dev": "origin/dev" },
  // "Early Access" goes from this list when the site leaves the early access (VITE_EDITION).
  menu: ["Early Access", "Practice", "Review", "Analysis", "Tools", "Notation", "About"],
  // The practice games' Function (docs/hosting.md, "Mistak's practice games").
  ownChecks: async (base, check) => {
    const name = "the Function on /api/practice-games answers 400 to a request that is not JSON";
    const post = () => fetch(`${base}/api/practice-games`, {
      method: "POST", body: "not json", headers: { "content-type": "text/plain" },
    });
    // Unknown when the page cannot be read: a 503 is then a FAIL.
    const stores = await fetch(`${base}/privacy`)
      .then(r => r.ok ? r.text().then(html => /id="practice-games"/.test(html)) : undefined, () => undefined);
    const first = await post().catch(() => undefined);
    if (first?.status === 503 && stores === false) {
      console.log(`WAIT  ${name}: 503, no database bound, and this build stores no practice games `
        + "(MISTAK_STORE_PRACTICE_GAMES is off)");
      return;
    }
    await check(name, async () => {
      const practiceGames = first ?? await post();
      const why = practiceGames.status !== 503 ? ""
        : stores ? ", no database bound, and this build stores practice games"
        : ", no database bound, and the Privacy page does not say whether this build stores practice games";
      return [practiceGames.status === 400, `${practiceGames.status}${why}`];
    });
  },
});
