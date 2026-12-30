// The partners' test builds of Cyanotype and Mistak, for the cases that open a partner's page there
// (partner-exchange.spec.ts, partner-keep-failure.spec.ts and load-failure.spec.ts). The two sites have no partner
// site: only a build with VITE_PARTNER_TEST=1 takes a partner's pages, those of the local test site on localhost. The
// suite's builds are as a release's, so they take none. Each of these cases has the tag PARTNER_TAG and runs on a
// second build of its site, at an address of its own. With no address, the case skips with the reason and the commands
// that make it run. In CI it fails: there the job "test (long)" of the Tests workflow makes the two builds. The jobs on
// Windows leave the tag out by their pattern.

/** A partners' test build: the site's name (in lower case, its folder in apps/), and the variable that gives the
 *  address. */
export interface PartnerBuild { site: string; variable: string; base?: string }

export const CYANOTYPE_BUILD: PartnerBuild = {
  site: "Cyanotype", variable: "CYANOTYPE_PARTNER_BASE_URL", base: process.env.CYANOTYPE_PARTNER_BASE_URL,
};
export const MISTAK_BUILD: PartnerBuild = {
  site: "Mistak", variable: "MISTAK_PARTNER_BASE_URL", base: process.env.MISTAK_PARTNER_BASE_URL,
};

/** The origin of the partners' test site: Playwright's routes answer it. */
export const LOCAL_PARTNER = "http://localhost";

const PARTNER_TAG = "@partner-build";
/** The tag of a case that needs `build`: none for Hedge School's, whose every build has a partner. */
export const partnerTag = (build?: PartnerBuild) => (build ? PARTNER_TAG : []);

/** Why a case that needs `build` cannot run here, or "". In CI a missing address is an error, not a reason to skip. */
export function noPartnerBuild(build?: PartnerBuild): string {
  if (!build || build.base) return "";
  const { site, variable } = build, folder = site.toLowerCase();
  const why = `${variable} gives no partners' test build of ${site}. At the root, run VITE_PARTNER_TEST=1 npm run `
    + `check:all -- --only ${folder}-engine,${folder}-build (it replaces the site's own build: make that again for the `
    + `other tests), then npm run preview --workspace=${folder} -- --host 127.0.0.1 --port <port>, and set `
    + `${variable}=http://127.0.0.1:<port>`;
  if (process.env.CI) throw new Error(why);
  return why;
}
