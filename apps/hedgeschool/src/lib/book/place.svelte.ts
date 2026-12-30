// The opening book where the review and the Analysis board show it (design 32, items 3 and 8): the book's table in the
// candidates' place in the analysis column, off until the player turns it on. Each page keeps its own choice of
// "Book" or "Candidates" in the browser. Outside the book the column shows the candidates as it does with no book, and
// the player's choice of "Book" comes back at the next book position. The page draws the table (BookTable.svelte) and
// the board from a BookPlace, and handles the key o (`toggle`). The rows follow the page's "Review by": by turn, at a
// turn's start, each row is a whole turn (rows.ts, `tableRows`), from the book's positions after each book move there.
//
// The site serves the test book until the engine repository's book comes (beads abscls-tpaj.13). The dev and preview
// servers serve it, and no build holds it (vite.config.ts, `testBook`). A build for the deploy has no book (edition.ts,
// HAS_BOOK) and asks for none. Where the book's index does not load, the analysis column stays as it was, with no
// switch (`ready`).
//
// Openings (design 32, item 5) has a place of its own (openings.svelte.ts): the book is always on there, so its switch
// starts on "Book" at each visit, and the browser keeps no choice for it. The review and the Analysis board give "Study
// in Openings" in the table (`study`), where the site has Openings (edition.ts, OPENINGS, which the page gives:
// PlaceOptions `openings`).
import type { Unit } from "@abstractclass/analysis/model.ts";
import { readLocalJson, writeLocal } from "@abstractclass/storage/local.ts";
import { HAS_BOOK } from "#lib/edition.ts";
import { parseEdge } from "#lib/engine/notation.ts";
import { startTags, withTags } from "#lib/game/record.ts";
import { OpeningBook, OUT, type BookAt } from "./lookup.svelte.ts";
import { rowAt, rowCandidates, rowLine, shownRows, tableRows, turnStart, type BookRow } from "./rows.ts";

/** The book's index: the test book's, until the engine's book comes. */
const BOOK_URL = "/test-book/prototype/index.json";
let shared: OpeningBook | null = null;
/** The site's book, one for every page of a visit, so that a part loads once. The first call starts to load its index.
 *  None, and no request, in a build with no book (edition.ts, HAS_BOOK) and in the build's prerender. */
export function siteBook(): OpeningBook | null {
  if (!HAS_BOOK || typeof window === "undefined") return null;
  return (shared ??= new OpeningBook(BOOK_URL));
}

/** The pages that show the book in their analysis column, each with its own choice. */
export type BookPage = "review" | "board" | "openings";
/** What a page gives its place besides the positions: the path's edges from the start, for "Study in Openings", the
 *  page's count of a feature's first use (design 17), and the game's komi (design 24). */
export interface PlaceOptions {
  path?: () => string[]; used?: (name: string) => void; openings?: boolean; komi?: () => number;
}
export interface BookChoice { show: "book" | "candidates" }
const keyOf = (page: BookPage) => `hedge-school:book-table:${page}:1`;

/** The page's kept choice: "Candidates" by default (design 32, item 3). Openings: "Book", never kept. */
export function keptChoice(page: BookPage): BookChoice {
  if (page === "openings") return { show: "book" };
  const kept = readLocalJson<Partial<BookChoice>>(keyOf(page));
  return { show: kept?.show === "book" ? "book" : "candidates" };
}
export const keepChoice = (page: BookPage, choice: BookChoice) => {
  if (page !== "openings") writeLocal(keyOf(page), JSON.stringify(choice));
};

export class BookPlace {
  readonly book: OpeningBook;
  readonly #page: BookPage;
  // The page's sources, set by the constructor: the $derived values below read them when they first run. The values
  // here only let TypeScript see the fields set before those values' initializers.
  #notations: () => (string | undefined)[] = () => [];
  #unit: () => Unit = () => "edge";
  #edges: () => string[] = () => [];
  #used: (name: string) => void = () => {};
  #openings = false; // the site has Openings: the table gives "Study in Openings"
  #komi: () => number = () => 0;
  #show = $state<BookChoice["show"]>("candidates");
  #pointed = $state<string | null>(null);
  #onTwin = $state(false); // the number pointed at is on the row's twin (rows.ts, BookRow `twin`)
  #more = $state<string | undefined>(undefined); // the position where the player opened "Show more"

  /** `notations`: the notation of each position from the start to the position on screen (undefined where a position
   *  has none). `unit`: the page's "Review by", which the rows follow. */
  constructor(book: OpeningBook, page: BookPage, notations: () => (string | undefined)[], unit: () => Unit,
              options: PlaceOptions = {}) {
    this.book = book;
    this.#page = page;
    this.#notations = notations;
    this.#unit = unit;
    this.#edges = options.path ?? this.#edges;
    this.#used = options.used ?? this.#used;
    this.#openings = !!options.openings;
    this.#komi = options.komi ?? this.#komi;
    this.#show = keptChoice(page).show;
  }

  /** The row pointed at, by its name (rows.ts, BookRow `move`), in the table or by its number on the board: its row is
   *  lit, and the board draws its line. The table points at a row's own edge, and the board (`point`) at its twin
   *  too. */
  get pointed() { return this.#pointed; }
  set pointed(v: string | null) { this.#point(v, false); }
  #point(row: string | null, onTwin: boolean) { this.#pointed = row; this.#onTwin = onTwin; }

  /** The book's index has loaded: the table and its switch show. */
  get ready(): boolean { return !!this.book.book; }
  /** The game's komi, Red's starting score (design 24). The book's values are the engine's at komi 0: at another komi
   *  the table says so, and the review takes nothing else from the book. */
  get komi(): number { return this.#komi(); }

  /** The player's choice, which the browser keeps. Outside the book, the table shows the candidates whatever it is. */
  get show() { return this.#show; }
  set show(v: BookChoice["show"]) {
    // The book turned on by the switch or the key o: where the book opens (design 17, the feature "book shown"). Openings
    // gives no count: its book is always on.
    if (v === "book" && this.#show !== "book") this.#used("book shown");
    this.#show = v;
    keepChoice(this.#page, { show: v });
  }
  /** "Book" for this page only: the review's Report rows and its mark turn the book on for the review on screen (design
   *  32, item 4). Only the switch and the key o change the choice that the browser keeps. */
  showForNow() { this.#show = "book"; }

  #atOf = (notation: string | undefined): BookAt => (notation === undefined ? OUT : this.book.at(notation));
  readonly #here = $derived(this.#atOf(this.#notations().at(-1)));
  #seen: BookAt[] | null = null;
  /** By turn at a turn's start: the book at the position after each book move there, which the whole turns need. A
   *  lookup reads the book's loads, so each load of any part runs this again: the last list stays while its entries
   *  stay the same (`#seen`), and the rows are not built again. */
  readonly #seconds = $derived.by((): BookAt[] | null => {
    const here = this.#here;
    if (here.state !== "in" || this.#unit() !== "turn" || !turnStart(here.position)) return null;
    const next = here.position.moves.map(m => this.book.at(m.to)), seen = this.#seen;
    return (this.#seen = seen?.length === next.length && next.every((a, k) => a === seen[k]) ? seen : next);
  });
  /** The book at the position on screen. By turn at a turn's start, it loads or fails while a position after a book
   *  move there does. */
  readonly at = $derived(this.#seconds?.find(a => a.state === "loading" || a.state === "failed") ?? this.#here);
  readonly #table = $derived.by(() => this.at.state !== "in" ? { rows: [] as BookRow[], byTurn: false }
    : tableRows(this.at.position, this.#seconds?.map(a => (a.state === "in" ? a.position : null)) ?? null));
  /** The table's rows at a book position (rows.ts, `tableRows`), for the table and the board's numbers. */
  readonly rows = $derived(this.#table.rows);
  /** The rows are whole turns. */
  readonly byTurn = $derived(this.#table.byTurn);
  /** By turn, the player opened "Show more" at this position: the table and the board show every book turn. The next
   *  position shows the best turns only again. */
  get more(): boolean { return this.#more !== undefined && this.#more === this.#notations().at(-1); }
  set more(v: boolean) { this.#more = v ? this.#notations().at(-1) : undefined; }
  /** The rows that the table and the board show: the rows after "Show more" only once the player opens it. */
  readonly shown = $derived(shownRows(this.rows, this.more));
  /** The table shows the book: its index has loaded, the player chose "Book", and the position is not outside the
   *  book. Its part can still load, or have failed: then it has no rows, and the board no numbers. */
  readonly showsBook = $derived(this.ready && this.at.state !== "out" && this.#show === "book");
  /** The board's numbers for the rows (rows.ts, rowCandidates), shown while the table shows the book, as the review's
   *  view gives them to its board (@abstractclass/review/game.ts, ViewBook). */
  readonly numbers = $derived(rowCandidates(this.shown).map(c => ({ move: c.edge, rank: c.rank, note: c.note })));
  /** The edge whose number the board lights: the first edge of the row pointed at, or its twin when the pointer is on
   *  the twin's number. */
  readonly numbered = $derived.by(() => {
    const row = this.shown.find(r => r.move === this.pointed);
    return (this.#onTwin && row?.twin) || (row?.edges[0] ?? null);
  });
  /** The board's number on an edge pointed at: its row (rows.ts, rowAt). */
  point(edge: string | null) {
    const row = edge === null ? undefined : rowAt(this.shown, edge);
    this.#point(row?.move ?? null, !!row && row.twin === edge);
  }
  /** The edges that a click on the board's number on an edge plays: its row's, or the twin alone. */
  movesAt(edge: string): string[] {
    const row = rowAt(this.shown, edge);
    return row && row.twin !== edge ? row.edges : [edge];
  }
  /** The line of the row pointed at while the table shows the book, as the board draws it: its edges, then the book's
   *  main line or a trap's refutation (rows.ts, rowLine). The twin's number draws the twin's own line. */
  readonly line = $derived.by(() => {
    const row = this.showsBook ? this.rows.find(r => r.move === this.pointed) : undefined, book = this.book.book;
    return row && book ? rowLine(book, row, this.#onTwin).map(parseEdge) : null;
  });

  /** "Study in Openings" (design 32, items 2 and 8): the address of Openings at the position on screen, from the review
   *  or the Analysis board, while the table shows the book. Its record is the path's edges from the book's start, and
   *  `via` names the page, for the analytics (design 17, `openings_open`). A game at a komi gives its `Komi` tag before
   *  the edges (startTags), so that Openings says that its book is at komi 0 (design 24). At the start there is no
   *  record, and no komi: a record needs a move. Null where the site has no Openings (and on Openings, whose place gives
   *  no `openings`), and where the path starts elsewhere than the book's start (a set-up start). */
  get study(): string | null {
    const book = this.book.book, notations = this.#notations();
    if (!this.#openings || !book || notations[0] !== book.start || !this.showsBook) return null;
    const edges = this.#edges();
    const record: Record<string, string> =
      edges.length ? { record: withTags(edges.join(" "), startTags(null, this.komi), " ") } : {};
    return `/openings#${new URLSearchParams({ ...record, via: this.#page === "board" ? "analysis" : "review" })}`;
  }

  /** The key o: "Book" or "Candidates". Outside the book "Book" is unavailable, so the key does nothing there. */
  toggle() {
    if (this.at.state !== "out") this.show = this.#show === "book" ? "candidates" : "book";
  }
}
