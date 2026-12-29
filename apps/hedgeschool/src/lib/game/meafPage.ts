// What the bookmarklet and the userscript (tools.ts) run in the player's own meaf.us page, and their messages, which
// serve on strategyjam.org too (strategyjamPage.ts). Each function is self-contained (no imports, nothing from outside
// its own body): the two carry their source as text.
import type { HistoryRow } from "@abstractclass/import/pageCode.ts";
import type { MeafGame } from "./meaf.ts";

/** The meaf.us game that the page's board holds, or null: React keeps it as the board component's `game` prop, the way
 *  the engine repository's tools/sitebot_driver.js reads it. No request to meaf.us, and nothing from the player's login. */
export function findGame(): MeafGame | null {
  const svg = document.querySelector("svg.board") as (Element & Record<string, unknown>) | null;
  const key = svg && Object.keys(svg).find(k => k.startsWith("__reactFiber"));
  type Fiber = { return: Fiber | null; alternate: Fiber | null; memoizedProps?: { game?: MeafGame } };
  for (let f = (key ? svg![key] : null) as Fiber | null; f; f = f.return)
    for (const x of [f, f.alternate]) {
      const g = x && x.memoizedProps && x.memoizedProps.game;
      if (g && Array.isArray(g.moveHistory)) return g;
    }
  return null;
}

/** The position that the page shows, as the game's moves before it (0 at the start, a pass one move, as in
 *  `moveHistory`), or "" when the page does not say. The review's page checks it (importHash.ts). A watcher's view,
 *  and a finished game's view from the History page, have a replay slider under the board ("Replay position":
 *  "Position 12 of 40", "Live position", "Final position"), whose value is that count. The engine repository's copy of
 *  meaf.us's code (games/enclosure/tools/.site_cache) shows it. A player's own game has no slider: the page then shows
 *  its last position, but the page does not say so, and the board then opens at the game's end anyway. */
export function shownMove(): string {
  const slider = document.querySelector('input[aria-label="Replay position"]') as HTMLInputElement | null;
  return slider ? slider.value : "";
}

/** Why the page's game lacks moves, or null when it has them all. meaf.us gives a player's own game without its moves:
 *  the page asks for them only for a viewer who watches the game (`spectate=1`) or opens it from the History page
 *  (design 11). "playing": the game goes on. "loading": a watcher's view that has not received them yet. "reload": a
 *  finished game, whose watcher's view loads them (watcherUrl). */
export function missingMoves(g: MeafGame): "playing" | "loading" | "reload" | null {
  if (g.moveHistory.length >= (g.historyLength ?? 0)) return null;
  if (g.phase !== "done") return "playing";
  return new URLSearchParams(location.search).get("spectate") === "1" ? "loading" : "reload";
}

/** This page's address as a watcher's view of its game. */
export function watcherUrl(): string {
  const url = new URL(location.href);
  url.searchParams.set("spectate", "1");
  return url.href;
}

/** The games of meaf.us's history list ("Game history"), a view of its one page: each is a button of `.history-list`,
 *  with the two players, then the number of moves and the date. The row does not say the game's id: a press opens the
 *  game in the same document, as a watcher's view, and the address then names it (`?game=ID&spectate=1`). A row whose
 *  parts are others, or whose game has no move, is left out. The site wraps the names, so our button stands at the
 *  row's right end in each window (no `under`). */
export function meafRows(): HistoryRow[] {
  const rows: HistoryRow[] = [];
  for (const row of document.querySelectorAll<HTMLElement>(".history-list > button")) {
    // A name is the text of its element, beside the winner's mark, an element of its own.
    const players = [...row.querySelectorAll(".history-matchup > .history-player")]
      .map(p => [...p.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join("").trim());
    const moves = /^(\d+) moves? /.exec(row.querySelector(".history-meta small")?.textContent ?? "");
    if (players.length !== 2 || !players.every(Boolean) || !moves || !Number(moves[1])) continue;
    rows.push({ row, players, press: () => {
      row.click();
      return new URLSearchParams(location.search).get("game") ?? "";
    } });
  }
  return rows;
}

/** What to tell the player when the page gives no game to review. `click` names what they click again: "the Review in
 *  Hedge School bookmark", or "the Hedge School button". `origin` is this site's address: with no game on a page that
 *  shows one, the game's site (`host`: meaf.us, or strategyjam.org, strategyjamPage.ts) may have changed its page,
 *  and this site's tools page has the tools as they are now. */
export function explain(why: "none" | "playing" | "loading" | "login", click: string, origin: string, host: string): string {
  return "Hedge School: " + (why === "none"
    ? `this page shows no game that Hedge School can read. Open a game on ${host}: a game that you play or watch, or a finished game. Then click ${click} again. If a game shows and you see this message again, ${host} may have changed its page. The newest bookmarklet and userscript are on ${origin}/tools.`
    : why === "playing" ? `meaf.us gives your own game without its moves while you play. When the game is over, click ${click} again.`
    : why === "login" ? `${host} shows a finished game only to a player who is logged in. Log in. Then click ${click} again.`
    : `this page does not have the game's moves yet. Wait a moment. Then click ${click} again.`);
}
