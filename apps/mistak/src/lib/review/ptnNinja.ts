// "Open in PTN Ninja" on the review (docs/design/34-tak-site.md, "The annotated record"): a long link, which holds the
// annotated record (ptn.ts) and opens it at the position on screen. The site sends no game to PTN Ninja's shortener:
// the game leaves the browser only when the player opens the link.
import { mainIndex } from "@abstractclass/analysis/tree.ts";
import { ptnNinjaLink } from "../import/ways.ts";
import { branchAt, writePtn, type PtnGame, type PtnInput } from "./ptn.ts";

/** The most characters of a link. ptn.ninja's server took an address of 8,100 characters and refused one of 12,000
 *  ("414 URI Too Long"). A made-up game of 120 plies, with a line of 12 moves in each engine note, needs about 4,500. */
export const MAX_LINK = 8000;

/** A link to PTN Ninja, and whether it leaves out the engine's notes, which the page then says. */
export interface NinjaLink { href: string; notesLeftOut: boolean }

/** The link that opens the game in PTN Ninja at the position after `path`. A link over MAX_LINK leaves out the engine's
 *  notes, the longest part of the record: the review's words, the marks and the branches stay. */
export function openInPtnNinja(game: PtnGame, input: Omit<PtnInput, "through">, path: string[]): NinjaLink {
  // Only the main line reaches a position after the game's last move there (ptn.ts)
  const n = game.main.length, end = game.main[n - 1]?.path ?? [];
  const through = path.length > n && mainIndex(end, path) !== null ? path : undefined;
  const at = { ply: path.length, branch: branchAt(game, input.tags, path, through) };
  const link = (engineNotes: boolean) => ptnNinjaLink(writePtn(game, { ...input, engineNotes, through }), at);
  const whole = link(input.engineNotes ?? true);
  return whole.length > MAX_LINK ? { href: link(false), notesLeftOut: true } : { href: whole, notesLeftOut: false };
}
