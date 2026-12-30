// The layout test (tests/layout.spec.ts) with Playwright Test, in Chromium, against a running site: the local preview
// by default (`npm run build`, then the preview on port 4173, which is the owner's), or the address in BASE_URL. A
// worker sets BASE_URL to its own preview. The browsers show their scroll bars: headless Chromium hides them by default
// (--hide-scrollbars), and a sweep without them misses the room that they take (decisions/product.md, "The review's
// move list under its scroll bar"). The project edge (Edge) comes only when the environment has HS_EDGE=1
// (scripts/edge.mjs, the gate of every script that can start Edge, says why). On Windows, Chromium runs off the GPU
// (docs/working-notes.md, "The GPU in Playwright's Chromium"): with the switches of @abstractclass/site/chromium.ts, no
// process of the browser opens a GPU adapter, and the engines' training keeps the GPU. No test needs WebGPU. The Linux
// runs of the Tests workflow keep Chromium's defaults.
import { defineConfig } from "@playwright/test";
import { OFF_THE_GPU } from "@abstractclass/site/chromium.ts";
import { withEdge } from "./scripts/edge.mjs";
import { wholeSuiteFault } from "./scripts/whole-suite.mjs";

// Outside CI, a call that names no test stops here, before Playwright reads a spec file. A thrown text, not an Error:
// Playwright prints it as it is, in one line with no stack.
const fault = wholeSuiteFault();
if (fault) throw fault;

// Each Cyanotype test skips on its own when CYANOTYPE_BASE_URL is empty, and each Mistak test when MISTAK_BASE_URL is.
// In CI, this file stops every run without either address, whichever tests it selects. So one check covers every spec
// file, and a new spec file needs no check of its own. Outside CI, those tests still skip: docs/working-notes.md, "The
// tests on Cyanotype", says how to run Cyanotype's. Mistak's run in the same way, with MISTAK_BASE_URL.
for (const [variable, site] of [["CYANOTYPE_BASE_URL", "Cyanotype"], ["MISTAK_BASE_URL", "Mistak"]]) {
  if (process.env.CI && !process.env[variable]) {
    throw new Error(`${variable} is empty. In CI, set it to the address of ${site}'s preview ` +
      `(.github/workflows/tests.yml sets it). Without it, every ${site} test skips, and the run passes but tests no ` +
      `${site} page.`);
  }
}

const showScrollBars = { ignoreDefaultArgs: ["--hide-scrollbars"] };
// No test reaches PostHog: the browser resolves none of its addresses, so a build with a PostHog key (check:all gives
// Hedge School's a made-up one) sends nothing out. Playwright's routes still answer them, before the browser resolves
// the address (tests/analytics.spec.ts). No test reaches a game site either: each site's tools run on pages that the
// routes serve at the game site's address (tests/mistak-tools.spec.ts, tests/userscripts.spec.ts), and no test sends a
// request to playtak.com, PTN Ninja, strategyjam.org or meaf.us.
const NOT_OUT = ["posthog.com", "playtak.com", "ptn.ninja", "ustak.org", "strategyjam.org", "meaf.us"];
const NO_OUTSIDE = [`--host-resolver-rules=${NOT_OUT.flatMap(host => [`MAP ${host} ~NOTFOUND`, `MAP *.${host} ~NOTFOUND`]).join(", ")}`];

export default defineConfig({
  testDir: "tests",
  timeout: 10 * 60_000,
  fullyParallel: false,
  workers: 1,
  // In CI, a test.only fails the run: it leaves every other case out, and no reporter sees those. Outside CI it works.
  forbidOnly: Boolean(process.env.CI),
  // Two checks, each a reporter. tests/page-log-reporter.ts fails the run when a case ran without the page log
  // (tests/page-log.ts). tests/skip-reporter.ts fails a run with CI set when a case skipped itself. With
  // PLAYWRIGHT_JSON_OUTPUT_FILE set, Playwright's JSON reporter writes the run's report there too. A command line's
  // --reporter replaces this list: it must name both checks too, or they do not run.
  reporter: [["list"], ["./tests/page-log-reporter.ts"], ["./tests/skip-reporter.ts"],
    ...(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE ? [["json"] as const] : [])],
  use: { baseURL: process.env.BASE_URL ?? "http://127.0.0.1:4173", screenshot: "only-on-failure" },
  projects: [
    { name: "chromium", use: { browserName: "chromium", launchOptions: { ...showScrollBars, args: [...OFF_THE_GPU, ...NO_OUTSIDE] } } },
    ...(withEdge()
      ? [{ name: "edge", use: { browserName: "chromium" as const, channel: "msedge", launchOptions: { ...showScrollBars, args: NO_OUTSIDE } } }]
      : []),
    // WebKit, Safari's engine, for the load notice's cases: Safari's message for a module that did not load names no
    // module (@abstractclass/site/loadNotice.ts). And for the cases of a page left while its engine downloads
    // (engine-leave.spec.ts) or while something else of the site's loads (site-leave.spec.ts): WebKit stops a request
    // at another event than Chromium (@abstractclass/site/leaving.ts). It needs `npx playwright install webkit` once. On
    // Windows it takes no switch off the GPU, and needs none: it has no navigator.gpu, and it opens a device on the GPU
    // only for WebGL, which no page of the sites uses (decisions/product.md, "Safari's notice when the page's code does
    // not load").
    { name: "webkit", testMatch: /(load-notice|engine-leave|site-leave)\.spec\.ts$/, use: { browserName: "webkit" } },
  ],
});
