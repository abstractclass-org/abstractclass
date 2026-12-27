// PostHog's part of the browser tests, for both sites' builds of check:all, which have a made-up PostHog key
// (scripts/check-all.mjs). The pages send PostHog's requests to the site's own path (POSTHOG_PATH), whose Function the
// previews do not run. No request reaches PostHog: the browser resolves none of its addresses (playwright.config.ts),
// and here Playwright's route answers the site's path and PostHog's addresses in PostHog's place, and keeps what the
// pages sent, with the address that each request went to.
// The route is the context's, so it keeps the events of every page of the context and across the pages' loads.
// As a page goes, PostHog's client sends the events that it still holds by `navigator.sendBeacon`, which neither
// Playwright's route nor its events see (Chromium's CDP does not report it either). keepBeacons keeps those in the
// page, and withBeacons adds them.
import { gunzipSync } from "node:zlib";
import type { Response } from "@playwright/test";
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { POSTHOG_PATH } from "../../../packages/site/src/posthogProxy.ts";

/** PostHog's hosts, which a page must not send to: the route answers them too, so that a test sees such a request
 *  (its `origin`), and does not wait for a request that the browser stopped. */
const POSTHOG = /(^|\.)posthog\.com$/;

/** Whether a request goes to PostHog: to the site's path for it, or to PostHog's hosts. It picks the requests that the
 *  route answers, the beacons that keepBeacons keeps, and the requests that some specs block (`route.abort`). */
export const toPostHog = (url: URL) => url.pathname.startsWith(`${POSTHOG_PATH}/`) || POSTHOG.test(url.hostname);

/** An event that a page sent to PostHog, with its request's origin and path. */
export interface Sent { origin: string; path: string; uuid: string; event: string; properties: Record<string, unknown> }

/** A desktop Chrome's name, as a visitor's browser gives it. */
const VISITOR = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

/** posthog-js sends nothing from a browser that looks like a bot (its isLikelyBot): a name or a brand that says
 *  "HeadlessChrome", or `navigator.webdriver`, which Playwright sets. A test file that reads the events calls this at
 *  its top: its pages take a desktop Chrome's name, no brands and no webdriver flag, as a visitor's browser has. The
 *  page's script reads the name from the page too: as a page goes (`pagehide`), Playwright's name for the browser no
 *  longer holds, and PostHog dropped the page leave and every event that it still held. */
export function lookLikeAVisitor() {
  test.use({ userAgent: VISITOR });
  test.beforeEach(({ context }) => context.addInitScript(name => {
    Object.defineProperty(Navigator.prototype, "userAgent", { get: () => name });
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => undefined });
  }, VISITOR));
}

/** A body that posthog-js sent: gzip, or a form's `data=` with base64 or plain JSON, or plain JSON. */
function decode(body: Buffer): unknown[] {
  let text = body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body).toString("utf8") : body.toString("utf8");
  if (text.startsWith("data=")) {
    text = decodeURIComponent(text.slice(5));
    if (!text.trimStart().startsWith("{") && !text.trimStart().startsWith("[")) text = Buffer.from(text, "base64").toString("utf8");
  }
  const json = JSON.parse(text);
  return Array.isArray(json) ? json : json.batch ?? [json];
}

/** The events of a body that posthog-js sent to `url`. Each has its id, which withBeacons merges by: one without it
 *  is refused, so that no two events merge for lack of one. */
function events(url: string, body: Buffer): Sent[] {
  const { origin, pathname: path } = new URL(url);
  return decode(body).map(e => {
    const { uuid, event, properties } = e as { uuid: string; event: string; properties: Record<string, unknown> };
    if (typeof uuid !== "string" || !uuid) throw new Error(`an event to PostHog without its uuid: ${event}`);
    return { origin, path, uuid, event, properties };
  });
}

/** Whether the server at each origin has a PostHog key, as far as the worker's pages have shown. */
const withKey = new Map<string, boolean>();

/** Whether the server that gave `response` has a PostHog key, or undefined while no page has loaded the code that tells
 *  it. That code is the module that starts PostHog (packages/site/src/analytics.svelte.ts), known by the attribute of
 *  Cloudflare's script, which stands in no other module of the sites. A build has the key in the same file, and the
 *  development server puts its variables at the module's top. So the module with no key in it is a certain sign,
 *  however slow the page is. */
async function hasKey(response: Response): Promise<boolean | undefined> {
  const { origin } = new URL(response.url());
  if (!withKey.has(origin) && /javascript/.test(response.headers()["content-type"] ?? "")) {
    const code = await response.text();
    if (code.includes("data-cf-beacon")) withKey.set(origin, /\bphc_[A-Za-z0-9]/.test(code));
  }
  return withKey.get(origin);
}

const NO_KEY = "this server has no VITE_POSTHOG_KEY, so its pages send no event: start it with the made-up key of " +
  "scripts/check-all.mjs (TEST_POSTHOG_KEY), as docs/working-notes.md says";

/** Answers every request to PostHog in PostHog's place, and returns the events that the pages sent, with each
 *  request's origin and path. On a server with no PostHog key, each read of the events throws, so that a case fails at
 *  its first look at them and says why: a wait for an event would end at its time limit, and a check that a page sent
 *  none would pass and show nothing. */
export async function answerPostHog(context: BrowserContext): Promise<Sent[]> {
  const sent: Sent[] = [];
  let keyless = false;
  // A body that the browser no longer has (the page went on) tells nothing: the next page's does.
  context.on("response", response => {
    hasKey(response).then(has => { if (has === false) keyless = true; }, () => undefined);
  });
  await context.route(toPostHog, async (route, request) => {
    const body = request.postDataBuffer();
    if (body) sent.push(...events(request.url(), body));
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ status: 1 }) });
  });
  return new Proxy(sent, {
    get(events, key) {
      if (keyless) throw new Error(NO_KEY);
      return Reflect.get(events, key);
    },
  });
}

/** Whether the server of the page at `url` has a PostHog key, as the pages have shown it so far (hasKey). */
export const showsKey = (url: string) => withKey.get(new URL(url).origin);

/** The properties that PostHog's client adds to every event: its own (`$…`), the project's key and the visitor's id,
 *  and the site's properties of the page (the visitor's `games_stored`, and `internal`). */
const ADDED = new Set(["token", "distinct_id", "games_stored", "internal"]);

/** The site's own parameters of each event named `name` that the pages sent so far, in their order. */
export const named = (sent: Sent[], name: string) => sent.filter(e => e.event === name).map(e =>
  Object.fromEntries(Object.entries(e.properties).filter(([k]) => !k.startsWith("$") && !ADDED.has(k))));

/** The key in the tab's session storage where keepBeacons keeps the beacons' bodies. */
const BEACONS = "test:posthog-beacons";

/** Keeps each body that a page gives PostHog by `navigator.sendBeacon`, as it goes, in the tab's session storage, which
 *  the site's next page in the tab reads (withBeacons). posthog-js gives the beacon a Blob, which a page cannot read at
 *  once: the pages' Blob keeps the parts that each Blob was made of. */
export async function keepBeacons(context: BrowserContext) {
  await context.addInitScript(([key, host, path]) => {
    const posthog = new RegExp(host);
    const parts = new WeakMap<Blob, BlobPart[]>();
    const NativeBlob = window.Blob;
    window.Blob = class extends NativeBlob {
      constructor(blobParts?: BlobPart[], options?: BlobPropertyBag) {
        super(blobParts, options);
        if (blobParts) parts.set(this, blobParts);
      }
    };
    const bytes = (part: unknown): number[] =>
      typeof part === "string" ? [...new TextEncoder().encode(part)]
      : part instanceof ArrayBuffer ? [...new Uint8Array(part)]
      : ArrayBuffer.isView(part) ? [...new Uint8Array(part.buffer, part.byteOffset, part.byteLength)]
      : part instanceof NativeBlob ? (parts.get(part) ?? []).flatMap(bytes)
      : [];
    const send = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url, data) => {
      const to = new URL(url, location.href);
      if (to.pathname.startsWith(`${path}/`) || posthog.test(to.hostname)) {
        const kept = JSON.parse(sessionStorage.getItem(key) ?? "[]") as { url: string; body: string }[];
        // One character at a time: a spread of a large body would pass more arguments than a call takes.
        let binary = "";
        for (const b of bytes(data)) binary += String.fromCharCode(b);
        kept.push({ url: to.href, body: btoa(binary) });
        sessionStorage.setItem(key, JSON.stringify(kept));
      }
      return send(url, data);
    };
  }, [BEACONS, POSTHOG.source, POSTHOG_PATH] as const);
}

/** An event's id as posthog-js makes it, a UUIDv7: the time of the capture in milliseconds, then a count that rises
 *  within the millisecond. One generator makes all the ids of a page (@posthog/browser-common's uuidv7), so their
 *  order is the order in which the page captured its events, and between pages the order of their milliseconds. */
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** `sent` and the events of the kept beacon bodies, in the order in which the pages captured them: the order of their
 *  ids (UUID_V7). The transport does not keep that order. A page's last events leave in its page-leave beacon, which
 *  the route does not see, and a slow machine puts more events there. Each event comes once, by its id, as PostHog
 *  keeps it: a beacon that the browser refuses goes again by fetch, which the route sees. An event whose id is not a
 *  UUIDv7 is refused, so that none takes its place by chance. */
export function inCaptureOrder(sent: Sent[], beacons: { url: string; body: Buffer }[]): Sent[] {
  const all = [...sent, ...beacons.flatMap(b => events(b.url, b.body))];
  const notV7 = all.find(e => !UUID_V7.test(e.uuid));
  if (notV7) throw new Error(`an event to PostHog whose id is not a UUIDv7: ${notV7.event}, ${notV7.uuid}`);
  const seen = new Set<string>();
  return all.filter(e => !seen.has(e.uuid) && !!seen.add(e.uuid))
    .sort((a, b) => a.uuid < b.uuid ? -1 : a.uuid > b.uuid ? 1 : 0);
}

/** The events that the pages sent: `sent`, which the route kept, with the beacons that keepBeacons kept in the tab of
 *  `page`, which must show a page of the site. Each event once, in the order of its capture (inCaptureOrder). */
export async function withBeacons(page: Page, sent: Sent[]): Promise<Sent[]> {
  const kept = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key) ?? "[]"), BEACONS) as
    { url: string; body: string }[];
  return inCaptureOrder(sent, kept.map(b => ({ url: b.url, body: Buffer.from(b.body, "base64") })));
}

/** The names of the events `name` and of the page leaves that the pages in the tab of `page` sent, from the first
 *  `name` on. A page leave at the end shows that every event of the page has come, a second `name` too. */
export async function untilLeave(page: Page, sent: Sent[], name: string) {
  const all = (await withBeacons(page, sent)).map(e => e.event);
  return all.slice(all.indexOf(name)).filter(e => e === name || e === "$pageleave");
}

/** The messages of one error report. */
const messagesOf = (e: Sent) => (e.properties.$exception_list as { value: string }[]).map(x => x.value);

/** The `load` error reports that the pages sent so far, each as its errors' words. */
export const loadReports = async (page: Page, sent: Sent[]) => (await withBeacons(page, sent))
  .filter(e => e.event === "$exception" && e.properties.error_kind === "load").map(messagesOf);

/** The engine's own words of a trap (engine-fault.ts, keep-board.ts), which no page shows, went in a `load` report. */
export const expectLoadReport = (page: Page, sent: Sent[]) =>
  expect.poll(async () => (await loadReports(page, sent)).flat(), { timeout: 30_000 })
    .toContain("RuntimeError: unreachable");

/** The board on screen, the Analysis board's or Openings', opened after a trap of its engine (keep-board.ts,
 *  failFirstDescribe), and sent one `load` error report, with the engine's own words. The page counts its open (the
 *  event `opened`) after every report of the start, so a second report has gone too once that event has. */
export async function expectOneBoardReport(page: Page, sent: Sent[],
                                           opened: "analysis_open" | "openings_open" = "analysis_open") {
  await expectLoadReport(page, sent);
  await expect.poll(async () => named(await withBeacons(page, sent), opened).length, { timeout: 60_000 }).toBe(1);
  expect(await loadReports(page, sent)).toEqual([expect.arrayContaining(["RuntimeError: unreachable"])]);
}

/** The reports of the engine's errors, of every kind: the event engine_error, and PostHog's exception. */
export const engineReports = (sent: Sent[]) => sent.filter(e => e.event === "engine_error" || e.event === "$exception");
/** The messages of the error reports of one kind, or of every kind: the code's, which the page does not show. */
export const reportMessages = (sent: Sent[], kind?: string) =>
  sent.filter(e => e.event === "$exception" && (kind === undefined || e.properties.error_kind === kind))
    .flatMap(messagesOf);
