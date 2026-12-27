// The partner sites' test in a site's build, for a unit test of each site: which branches turn it on. A live site or a
// dev preview that has it on would take a page of the player's own computer as a partner. So the test loads the site's
// own vite.config.ts, which decides it (buildSite.ts, setPartnerTest), and builds nothing.
import { env } from "node:process";

/** The builds to check: the deploy's of main (the live site), of dev and of other branches, one whose name only starts
 *  with partner_test, a local build, which names no branch, and the deploy's of partner_test. That one is last: if Node
 *  ran the file for the first branch alone, partner_test would be off, and the test would fail. */
const BRANCHES = ["main", "dev", "abscls-1", "partner_test2", undefined, "partner_test"];

/** The branches whose build of the site turns the partners' test on. `load` imports the site's vite.config.ts with the
 *  query that it gets, so that Node runs the file again for each branch. */
export async function partnerTestBranches(load: (query: string) => Promise<unknown>): Promise<(string | undefined)[]> {
  const on: (string | undefined)[] = [];
  for (const branch of BRANCHES) {
    delete env.VITE_PARTNER_TEST;
    delete env.CF_PAGES_BRANCH;
    if (branch !== undefined) env.CF_PAGES_BRANCH = branch;
    await load(`branch=${branch}`);
    if (env.VITE_PARTNER_TEST === "1") on.push(branch);
  }
  return on;
}
