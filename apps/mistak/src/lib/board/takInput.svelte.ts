// The player's own moves on Tak's board: the board's part of the view's game interface (MoveInput,
// @abstractclass/review/game.ts), as Cyanotype's BlueprintInput is Blueprints'. What a click does is in input.ts. The
// board calls `clickSquare` (no right click: the right button draws the notes), and draws the board as the move begun
// shows it (`shown`: the pieces dropped so far, and the carried pieces lifted) and the marked squares (`targets`). The
// page shows the pieces to choose (`choosePiece`), and its keys go to `key`. The page sets `rules` for each position,
// and calls `forget` when it shows a position that the input's last move did not make.
import { untrack } from "svelte";
import type { MoveInput } from "@abstractclass/review/game.ts";
import type { StoneKind } from "../game/tps.ts";
import { choosePiece, clickReserve, clickSquare, countKey, IDLE, legalOf, reserveChosen, shownOf, targetsOf, type Begun,
         type Click, type InputRules, type InputState, type InputView, type Placed, type Refusal } from "./input.ts";
import type { BoardPosition } from "./position.ts";

/** Whether the device's primary pointer is a finger: the media feature `pointer: coarse` (Media Queries Level 4). False
 *  where there is no window, as when the page is prerendered. */
const coarsePointer = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** The keys of the pieces: PTN's letters, and W for a wall. */
const PIECE_KEYS: Record<string, StoneKind> = { f: "flat", s: "wall", w: "wall", c: "capstone" };

export class TakInput implements MoveInput<InputRules>, InputView {
  /** The position's rules, or null when they are not known: the board then takes no move. */
  rules = $state.raw<InputRules | null>(null);
  #state = $state.raw<InputState>(IDLE);
  /** The stack move begun: Escape cancels it. */
  pending = $derived<Begun | null>(this.#state.begun);
  refused = $derived<Refusal | null>(this.#state.refused);
  /** The piece chosen for the next placement. */
  chosen = $derived<StoneKind | null>(this.#state.chosen);
  /** The placement made last, whose piece a click on its square changes. */
  placed = $derived<Placed | null>(this.#state.placed);
  /** Whether the player uses touch, so that the texts say "tap": the last click's pointer, and before the first click
   *  the device's primary pointer. */
  touch = $state(coarsePointer());

  legal = $derived(this.rules ? legalOf(this.rules) : null);
  /** The piece that the reserve under Practice's board shows as chosen: the piece chosen, else the flat that a click
   *  places (input.ts, defaultPiece). */
  reserveChosen = $derived<StoneKind | null>(reserveChosen(this.#state, this.legal));
  /** The squares that the next click can go to. */
  targets = $derived<number[]>(this.rules && this.legal ? targetsOf(this.pending, this.rules, this.legal) : []);

  /** `play`: a move made. `replace`: a move that takes the place of the last one, the placement just made. It is not
   *  called where the rules say that a move is final (InputRules, `final`). */
  constructor(private play: (move: string) => void, private replace: (move: string) => void = () => {}) {}

  #take(click: Click | null) {
    if (!click) return;
    this.#state = click.state;
    if (click.move) (click.replaces ? this.replace : this.play)(click.move);
  }
  clickSquare = (square: number, touch: boolean) => {
    this.touch = touch;
    if (this.rules && this.legal) this.#take(clickSquare(this.#state, this.rules, this.legal, square));
  };
  choosePiece = (piece: StoneKind) => { if (this.legal) this.#take(choosePiece(this.#state, this.legal, piece)); };
  /** A click on a piece of the reserve under Practice's board (input.ts, clickReserve). */
  clickReserve = (piece: StoneKind, touch: boolean) => {
    this.touch = touch;
    if (this.legal) this.#take(clickReserve(this.#state, this.legal, piece));
  };
  /** The board as the move begun shows it. */
  shown = (position: BoardPosition) => shownOf(this.pending, position);
  /** A key of the page, with the square pointed at: F, S (or W) and C choose the piece, 1 to 8 pick up or drop that
   *  many pieces on the square, and Escape stops the move. True when the input took the key. */
  key = (ev: KeyboardEvent, pointed: number | null): boolean => {
    if (ev.ctrlKey || ev.altKey || ev.metaKey || !this.rules || !this.legal) return false;
    if (ev.key === "Escape") {
      if (!this.pending && !this.chosen && !this.refused) return false;
      this.reset();
      return true;
    }
    const piece = PIECE_KEYS[ev.key.toLowerCase()];
    if (piece) { this.choosePiece(piece); return true; }
    if (/^[1-8]$/.test(ev.key) && pointed !== null) {
      const click = countKey(this.#state, this.rules, this.legal, pointed, Number(ev.key));
      this.#take(click);
      return click !== null;
    }
    return false;
  };
  /** Stop the move begun, and unchoose the piece. The placement made last stays changeable. The page calls it in an
   *  effect: the read is untracked, else the write would run the effect again. */
  reset = () => { this.#state = { ...IDLE, placed: untrack(() => this.#state.placed) }; };
  /** Forget everything: the page shows a position that the input's last move did not make. */
  forget = () => { this.#state = IDLE; };
}
