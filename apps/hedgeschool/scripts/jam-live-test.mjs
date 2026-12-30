// The live test of a site's bookmarklet on the real strategyjam.org: prints the code that runs in the page, ready to
// paste into one call of the browser's JavaScript tool. The steps, and what each answer must be, are in
// docs/working-notes.md, "A tool on the real site". Only a coordinator runs it there, signed in as the test account.
//
//   node scripts/jam-live-test.mjs --preview https://BRANCH.hedgeschool.pages.dev --site hedge-school --account NAME
//
// `--preview` gives the build whose bookmarklet the page loads, `--site` is hedge-school (Enclosure's list) or
// cyanotype (Blueprints' list), and `--clicks` is how many clicks on our buttons open a game (1, or 2). The variable
// JAM_TEST_ACCOUNT can give the test account's name in place of `--account`.
//
// The code writes nothing on the site. It makes two requests: GET /api/me, for the account, and GET /bookmarklet.js of
// the preview. It presses the site's own "Show more", and the page then asks for more rows.
// history-jam.spec.ts runs it on the stand-ins.
import { parseArgs } from "node:util";
import { BOOKMARK_VERSION } from "@abstractclass/import/bookmarklet.ts";

/** Each site's game, as its part of strategyjam.org's addresses, and what its import page counts. */
const SITES = { "hedge-school": { game: "enclosure", unit: "edge" }, cyanotype: { game: "blueprints", unit: "move" } };

/** The test, in the page. Self-contained: it is printed as text, without the lines that are comments. On the list, it
 *  gives one JSON line, and leaves `toolTest()`, which counts again and gives the clicks. On a game's page, it gives
 *  what the page shows, and then runs the bookmarklet, as a click of the bookmark does. */
async function inPage({ tag, game, unit, script, account, clicks }) {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  if (location.origin !== "https://strategyjam.org") throw new Error("this is not strategyjam.org");
  const me = await fetch("/api/me").then(answer => answer.json()).catch(() => null);
  if (me?.name !== account) throw new Error("this is not the test account: the test did nothing");
  const rows = () => [...document.querySelectorAll("li.game-row")];
  const onGame = location.pathname.startsWith(`/${game}/game/`);
  if (!onGame && !(location.pathname === `/${game}/` && location.hash.startsWith("#history")))
    throw new Error(`this page is no list and no game: open /${game}/#history`);
  if (window.toolTest) throw new Error("the test ran on this page: load the page again");
  // The page draws its rows, or a game's slider, some time after its load.
  const slider = () => document.querySelector("input.replay-slider");
  for (let look = 0; look < 40 && !(onGame ? slider() : rows().length); look++) await wait(250);
  if (!onGame && !rows().length) throw new Error("the list has no rows after 10 seconds");

  const errors = [], said = [], log = [];
  addEventListener("error", e => errors.push(String(e.message).slice(0, 120)));
  addEventListener("unhandledrejection", e => errors.push(String(e.reason).slice(0, 120)));
  // The bookmarklet's messages show in a box of the browser, which would stop the page and the browser tool. They come
  // from a new frame's window: note them there.
  const frame = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
  Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", { ...frame, get() {
    const own = frame.get.call(this);
    if (own && !this.src) own.alert = text => { said.push(text); };
    return own;
  } });
  const load = () => new Promise((done, fail) => {
    const s = document.createElement("script");
    s.src = script;
    s.onload = done;
    s.onerror = () => fail(new Error("the preview did not give its bookmarklet"));
    document.head.append(s);
  });

  if (onGame) {
    const shown = slider();
    window.toolTest = () => JSON.stringify({ said, errors });
    // After the answer: the import page can open in this tab, and would take the answer with it.
    setTimeout(() => load().catch(e => errors.push(e.message)), 500);
    return JSON.stringify({ page: "game", slider: shown && [+shown.value, +shown.max] });
  }

  const box = el => el.getBoundingClientRect(), round = x => Math.round(x * 10) / 10;
  const names = li => [...li.querySelectorAll(".name")].map(name => name.textContent.trim());
  const moves = li => +(/(\d+) move/.exec(li.querySelector(".game-how")?.textContent)?.[1] ?? -1);
  const buttons = li => [...li.querySelectorAll(tag)].map(host => host.shadowRoot.querySelector("button"));
  const heights = new Map(rows().map(li => [li, box(li).height]));
  // Rows count from 1. A button in no row is outside row 0.
  const count = () => {
    const seen = { rows: rows().length, buttons: document.querySelectorAll(tag).length, twice: [], outside: [], off: 0, grown: 0,
                   wrongNames: [], without: [] };
    rows().forEach((li, i) => {
      const own = buttons(li), r = box(li);
      if (heights.has(li)) seen.grown = Math.max(seen.grown, round(Math.abs(r.height - heights.get(li))));
      if (!own.length) seen.without.push({ row: i + 1, moves: moves(li) });
      if (own.length > 1) seen.twice.push(i + 1);
      for (const button of own) {
        const b = box(button), label = button.getAttribute("aria-label");
        seen.off = Math.max(seen.off, round(Math.abs((b.top + b.bottom - r.top - r.bottom) / 2)));
        if (b.top < r.top - 1 || b.bottom > r.bottom + 2 || b.left < r.left - 1 || b.right > r.right + 1) seen.outside.push(i + 1);
        if (!label.endsWith(`: ${names(li).join(" vs ")}`)) seen.wrongNames.push({ row: i + 1, label, names: names(li) });
      }
    });
    if ([...document.querySelectorAll(tag)].some(host => !host.closest("li.game-row"))) seen.outside.push(0);
    return seen;
  };

  // A real click goes on only on our button, and only as often as the call says. Each other one is noted and stopped.
  let left = clicks;
  for (const kind of ["click", "auxclick"]) addEventListener(kind, e => {
    if (!e.isTrusted) return;
    const path = e.composedPath(), ours = path.some(el => el.localName === tag), opens = kind === "click" && ours && left > 0;
    if (opens) left--;
    else { e.preventDefault(); e.stopImmediatePropagation(); }
    log.push({ row: rows().indexOf(path.find(el => el.localName === "li")) + 1, on: ours ? "our button" : path[0].localName, opens });
  }, true);

  await load();
  await wait(1200); // a look of the bookmarklet's timer, which a hidden tab runs once a second
  const list = document.querySelector(".lobby"), first = count();
  list.scrollTo(0, 1500);
  await wait(1200);
  const scrolled = count(), before = rows().length;
  const button = [...document.querySelectorAll(".lobby-column button")].find(b => b.textContent.trim() === "Show more");
  let more = "the page has no button Show more";
  if (button) {
    button.click();
    for (let look = 0; look < 40 && rows().length === before; look++) await wait(250);
    await wait(1200);
    more = count();
  }
  list.scrollTo(0, 0);
  const press = rows().map((li, i) => ({ li, row: i + 1 })).filter(({ li }) => buttons(li).length).slice(0, clicks).map(({ li, row }) => {
    const b = box(buttons(li)[0]), n = moves(li);
    return { row, at: [round(b.left + b.width / 2), round(b.top + b.height / 2)],
             says: `${names(li).join(" against ")}, ${n} ${n === 1 ? unit : `${unit}s`}.` };
  });
  window.toolTest = () => JSON.stringify({ clicks: log, now: count(), said, errors });
  return JSON.stringify({ first, scrolled, more, press, window: [innerWidth, innerHeight], said, errors });
}

/** The text to paste, for this preview's bookmarklet, this site and this test account. The browser's JavaScript tool
 *  does not wait for a promise, and it takes an `await` at the top. */
function jamLiveTest({ preview, site, account, clicks = 1 }) {
  if (!Object.hasOwn(SITES, site)) throw new Error(`--site is one of these: ${Object.keys(SITES).join(", ")}`);
  if (!account) throw new Error("give the test account's name in --account or JAM_TEST_ACCOUNT");
  if (!URL.canParse(preview)) throw new Error("--preview is the address of a build, such as https://BRANCH.hedgeschool.pages.dev");
  if (clicks !== 1 && clicks !== 2) throw new Error("--clicks is 1 or 2");
  const data = { tag: `${site}-history`, ...SITES[site], script: new URL(`/bookmarklet.js?bookmark=${BOOKMARK_VERSION}`, preview).href,
                 account, clicks };
  const code = String(inPage).split("\n").map(line => line.trim()).filter(line => line && !line.startsWith("//")).join("\n");
  return `await (${code})(${JSON.stringify(data)})`;
}

if (import.meta.main) {
  try {
    const text = { type: "string" };
    const { values } = parseArgs({ options: { preview: text, site: text, account: text, clicks: text } });
    console.log(jamLiveTest({ account: process.env.JAM_TEST_ACCOUNT, ...values, clicks: Number(values.clicks ?? 1) }));
  } catch (e) {
    console.error(`jam-live-test: ${e.message}`);
    process.exitCode = 2;
  }
}
