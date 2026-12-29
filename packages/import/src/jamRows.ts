// The games of a strategyjam.org history list, for the buttons beside them (historyButtons.ts). Each game of the site has
// a page with its list (`/enclosure/#history`, `/blueprints/#history`), and the lists have the same elements, so the sites
// whose tools read strategyjam.org share this function. It is self-contained: the tools carry it as text (pageCode.ts).
import type { HistoryRow } from "./pageCode.ts";

/** The rows of the list that the page shows, for the game with this part in its addresses ("enclosure"). The part of the
 *  address after the `#` starts with "history", and the list's filters can follow it. A row is an `<li>`, a flex box that
 *  holds one link to the game's page: the two players, whose names the site cuts, the time, and a second line with the
 *  number of moves ("1 move", "120 moves"). A row with no move, with a link to another game's page or with other parts
 *  is left out. The game's id is its page's address, as the page codes' `read` gives it. */
export function jamRows(game: string): HistoryRow[] {
  const rows: HistoryRow[] = [];
  if (location.pathname.replace(/\/$/, "") !== `/${game}` || !location.hash.startsWith("#history")) return rows;
  const page = new RegExp(`^/${game}/game/[^/]+$`);
  for (const row of document.querySelectorAll<HTMLAnchorElement>("li.game-row > a.game-pick")) {
    const players = [...row.querySelectorAll(".game-player .name")].map(name => (name.textContent ?? "").trim());
    const under = row.querySelector<HTMLElement>(".game-how"), moves = /(\d+) move/.exec(under?.textContent ?? "");
    if (row.origin !== location.origin || !page.test(row.pathname)) continue;
    if (players.length !== 2 || !players.every(Boolean) || !under || !moves || !Number(moves[1])) continue;
    rows.push({ row, players, under, flow: true, url: row.href, id: row.origin + row.pathname });
  }
  return rows;
}
