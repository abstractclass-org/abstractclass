// The error reports to PostHog (design 17, "Error reports"; Cyanotype's design 33, "Analytics"), on the sites' builds
// of check:all, each with a made-up PostHog key. No request reaches PostHog: the context's route (tests/posthog.ts)
// answers in its place and keeps what the pages sent. Each case gives a page a game: a record with a typed name in its
// tags, in the page's address or in an error's message. Each report reaches the route, and no event holds the game.
// Mistak's Import page takes a link with a record, as its own page reads it.
import { readFileSync } from "node:fs";
import { test, expect, type Page } from "./page-log.ts";
import { answerPostHog, inCaptureOrder, lookLikeAVisitor, type Sent } from "./posthog.ts";
import { firstTurns } from "./records.ts";
import { toolLink } from "./cyanotype-review.ts";

const CYANOTYPE = process.env.CYANOTYPE_BASE_URL;
const MISTAK = process.env.MISTAK_BASE_URL;

/** A name that a player typed, in the record's tag of Blue. */
const TYPED = "Wren Typedname";
/** An event's name that a player typed, in the record's tag of Event. */
const EVENT = "Wren's club night";

/** A test game's record, its first turns, with the typed names for Blue and the event. */
const record = (fixture: string) => {
  const { record } = JSON.parse(readFileSync(new URL(`fixtures/${fixture}`, import.meta.url), "utf8")) as { record: string };
  return `[Event "${EVENT}"]\n` +
    firstTurns(record, 4).replace(/^\[Event "[^"]*"\]\r?\n/m, "").replace(/^\[Blue "[^"]*"\]$/m, `[Blue "${TYPED}"]`);
};

/** Mistak's record, our own moves by hand. */
const MISTAK_RECORD = `[Event "${EVENT}"]\n[Player1 "${TYPED}"]\n[Player2 "Bob Example"]\n[Size "6"]\n[Komi "2"]\n\n` +
  "1. a1 f6\n2. Cc3 Sd4\n3. Sc4 Cd3\n";

// `missing`: the site has no preview. `game` and `read` differ on Mistak, whose Import page opens a link's game in
// the review at once.
const SITES = [
  { site: "Hedge School", base: () => test.info().project.use.baseURL!, record: record("hedgefund-review.json"),
    // The bookmarklet's link on meaf.us (tests/tool-choice.spec.ts)
    importLink: (base: string, game: string) =>
      new URL("/import#" + new URLSearchParams({ tool: "bookmarklet", v: "1", site: "meaf.us", record: game }), base).href },
  { site: "Cyanotype", missing: !CYANOTYPE, base: () => CYANOTYPE!, record: record("cyanotype-review.json"),
    importLink: (_base: string, game: string) => toolLink({ record: game }) },
  { site: "Mistak", missing: !MISTAK, base: () => MISTAK!, record: MISTAK_RECORD,
    game: "a link's game", read: (page: Page) => page.getByText(/^Review done/),
    importLink: (base: string, game: string) =>
      new URL(`/import#${new URLSearchParams({ record: game })}`, base).href },
];

/** The words that no event may hold: the typed names, and each move of the record, as text and as an address holds
 *  it. */
function secrets(text: string) {
  const moves = text.split(/\r?\n\r?\n/)[1].trim().split(/\s+/).filter(w => !/^\d+\.$/.test(w));
  return [TYPED, "Typedname", EVENT, "club night", ...moves.flatMap(m => [m, encodeURIComponent(m)])];
}

/** A word as a whole: no letter or digit beside it. */
const wholeWord = (word: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/\W/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u");

/** The secrets that the events hold, which must be none. A move of two characters, such as Tak's a1, also stands in an
 *  id by chance: it counts as a whole word, with an address's escape (%20) and JSON's (\n) as spaces. */
const leaked = (sent: Sent[], text: string) => {
  const all = JSON.stringify(sent), spaced = all.replace(/%[\dA-F]{2}|\\[nrt]/g, " ");
  return secrets(text).filter(s => (s.length > 2 ? all.includes(s) : wholeWord(s).test(spaced)));
};

const reports = (sent: Sent[]) => sent.filter(e => e.event === "$exception");

/** An exception's message and type, as PostHog's client sent them. */
const exceptions = (sent: Sent[]) => reports(sent).flatMap(e =>
  (e.properties.$exception_list as { type: string; value: string }[]).map(x => ({ type: x.type, value: x.value })));

/** Runs `code` in the page as a script of its own, whose error no one catches. */
const uncaught = (page: Page, code: string) => page.addScriptTag({ content: code }).catch(() => {});

lookLikeAVisitor();

for (const { site, missing = false, base, record: text, game = "a tool's game",
             read = (page: Page) => page.getByRole("heading", { name: /^A game from / }), importLink } of SITES) {
  test.describe(site, () => {
    test.skip(missing, `${site.toUpperCase()}_BASE_URL gives no ${site} preview`);
    const at = (path: string) => new URL(path, base()).href;

    /** Opens the site's About page, and waits for its page view: PostHog's client has started. */
    async function open(page: Page, sent: Sent[]) {
      await page.goto(at("/about"));
      await expect.poll(() => sent.some(e => e.event === "$pageview"), { timeout: 15_000 }).toBe(true);
    }

    test("an uncaught error and a rejection, with a record in the page's address, reach PostHog without it", async ({ context }) => {
      const sent = await answerPostHog(context);
      const page = await context.newPage();
      await open(page, sent);
      await page.evaluate(r => history.replaceState(null, "", `#record=${encodeURIComponent(r)}`), text);
      await uncaught(page, "throw new Error('the page failed at ' + location.href)");
      await uncaught(page, "Promise.reject(new TypeError('the promise failed at ' + location.href))");
      // One report of each error, and no other: a second report of the two is captured before the last error's.
      await uncaught(page, "throw new Error('the last error')");
      await expect.poll(() => exceptions(sent).map(x => x.value), { timeout: 15_000 }).toContain("the last error");
      expect(exceptions(inCaptureOrder(sent, []))).toEqual([
        { type: "Error", value: `the page failed at ${at("/about")}#…` },
        { type: "TypeError", value: `the promise failed at ${at("/about")}#…` },
        { type: "Error", value: "the last error" },
      ]);
      for (const e of reports(sent)) expect(e.properties.$current_url).toBe(at("/about"));
      expect(leaked(sent, text)).toEqual([]);
      expect(JSON.stringify(sent)).not.toContain("record=");
    });

    test("a link to a page whose code does not load is reported, with its kind, and the page shows no message of the code", async ({ context }) => {
      const sent = await answerPostHog(context);
      const page = await context.newPage();
      await open(page, sent);
      // Each route's node but the root layout's and the error page's (tests/error-page.spec.ts).
      await page.route(/\/_app\/immutable\/nodes\/(?![01]\.)[^/]+\.js$/, route => route.abort());
      await page.getByRole("banner").getByRole("link", { name: "Notation", exact: true }).click();
      await expect(page.locator("[data-error-page]")).toBeVisible();
      // A hover's preload that failed and the link's own load each make one report.
      await expect.poll(() => reports(sent).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
      for (const report of reports(sent)) {
        expect(report.properties).toMatchObject({ error_kind: "page" });
        expect(exceptions([report])[0].value).toMatch(/dynamically imported module/);
      }
      await expect(page.locator("[data-error-page]")).not.toContainText(/module|Internal Error|500/);
    });

    test("an engine that fails to load, on the Analysis board opened with a record, and an error with a player's name are reported without them", async ({ context }) => {
      const sent = await answerPostHog(context);
      const page = await context.newPage();
      // The engine's network cannot load (packages/engine/src/artifacts.ts: its HTTP status)
      await page.route(/\/engine\/[^/]+\/model[^/]*$/, route => route.fulfill({ status: 404, body: "" }));
      await page.goto(at(`/analysis#record=${encodeURIComponent(text)}`));
      await expect.poll(() => reports(sent).map(e => e.properties.error_kind), { timeout: 60_000 }).toContain("load");
      await expect.poll(() => sent.filter(e => e.event === "engine_error").map(e => e.properties.error_kind)).toContain("load");
      const report = reports(sent).find(e => e.properties.error_kind === "load")!;
      expect(exceptions([report])[0].value).toMatch(/HTTP 404/);
      // A library's message can hold a player's name with no quotes: the page read the record, so its names go too.
      await uncaught(page, `throw new Error(${JSON.stringify(`no rating for ${TYPED} here`)})`);
      await expect.poll(() => exceptions(sent).map(x => x.value)).toContain("no rating for … here");
      expect(leaked(sent, text)).toEqual([]);
    });

    test("a search worker that fails after it loaded, on the Analysis board opened with a record, is reported once, with its task's rerun", async ({ context }) => {
      const sent = await answerPostHog(context);
      const page = await context.newPage();
      // The first worker that loads a network fails for good at its first search, as one out of memory does: its error
      // event comes, and it answers nothing more (packages/engine/src/channel.ts). The pool starts another in its place,
      // and the search runs again there (packages/engine/src/pool.ts, replace).
      // No class fields: Playwright compiles them to helpers that the page lacks.
      await page.addInitScript(() => {
        const loaded = new WeakSet<Worker>(), dead = new WeakSet<Worker>();
        let failed = false;
        globalThis.Worker = class extends Worker {
          override postMessage(m: unknown, options?: Transferable[] | StructuredSerializeOptions) {
            const type = (m as { type?: string } | null)?.type;
            if (dead.has(this)) return;
            if (type === "model") loaded.add(this);
            else if (loaded.has(this) && !failed && (type === "call" || type === "search")) {
              failed = true;
              dead.add(this);
              setTimeout(() => this.onerror?.(new ErrorEvent("error", { message: "Out of memory" })));
              return;
            }
            super.postMessage(m, options as StructuredSerializeOptions);
          }
        };
      });
      await page.goto(at(`/analysis#record=${encodeURIComponent(text)}`));
      const lost = () => sent.filter(e => e.event === "engine_error" && e.properties.error_kind === "worker");
      await expect.poll(() => lost().map(e => e.properties.rerun), { timeout: 60_000 }).toEqual(["succeeded"]);
      await expect.poll(() => reports(sent).filter(e => e.properties.error_kind === "worker").length).toBe(1);
      const report = reports(sent).find(e => e.properties.error_kind === "worker")!;
      expect(report.properties.rerun).toBe("succeeded");
      expect(exceptions([report])[0].value).toBe("the engine worker failed: Out of memory");
      expect(leaked(sent, text)).toEqual([]);
    });

    test(`${game} on the Import page, and an error with its event's and its player's names, reach PostHog without them`, async ({ context }) => {
      const sent = await answerPostHog(context);
      const page = await context.newPage();
      await page.goto(importLink(base(), text));
      // The page has read the record: it asks where the game goes, or on Mistak reviews it.
      await expect(read(page)).toBeVisible({ timeout: 60_000 });
      await expect.poll(() => sent.some(e => e.event === "$pageview"), { timeout: 15_000 }).toBe(true);
      await uncaught(page, `throw new Error(${JSON.stringify(`no rating for ${TYPED} at ${EVENT}`)})`);
      await expect.poll(() => exceptions(sent).map(x => x.value), { timeout: 15_000 }).toContain("no rating for … at …");
      expect(leaked(sent, text)).toEqual([]);
    });

    test("an error whose message holds a record, with a typed name, and a file's name reaches PostHog without them", async ({ context }) => {
      const sent = await answerPostHog(context);
      const page = await context.newPage();
      await open(page, sent);
      await uncaught(page, `throw new Error(${JSON.stringify(`the site cannot read "${TYPED}'s game.txt": ${text}`)})`);
      await expect.poll(() => reports(sent).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
      const [error] = exceptions(sent);
      expect(error.type).toBe("Error");
      // The message's own words stay, and each tag keeps its name: the report still says what failed.
      expect(error.value).toMatch(/^the site cannot read "…": \[Event "…"\]/);
      expect(leaked(sent, text)).toEqual([]);
    });
  });
}
