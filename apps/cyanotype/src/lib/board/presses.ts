// The presses under which the board's view and the hands' panel stay as they are (Board.svelte, `held`; design 33, "How
// the board takes a move", item 1): on the field until its release, and on a hand in the panel until the click after it.

/** How long the hold waits for the click after a hand's release, in milliseconds. A mouse's click comes in the release's
 *  own task, and a touch's in a later one: 350 ms later on an iPhone whose page is zoomed in, where a second tap can
 *  follow (webkit.org/blog/5610/more-responsive-tapping-on-ios). Often none comes, as after two fingers. */
export const CLICK_WAIT = 400;

export class Presses {
  readonly #down = new Set<number>(); // the pointers down, by their ids
  #wait: ReturnType<typeof setTimeout> | undefined; // the wait for a click after a release
  readonly #hold: () => void;
  readonly #free: () => void;
  /** `hold` runs at each press, and `free` when no pointer is down and no click is waited for. */
  constructor(hold: () => void, free: () => void) { this.#hold = hold; this.#free = free; }

  start(id: number, primary: boolean) {
    if (primary) this.#down.clear(); // a new press: no other pointer is down, whatever a lost release left
    this.#down.add(id);
    this.#hold();
  }
  /** A press's release or its cancel. With `clickFollows`, a click can come, and the hold goes on until `clicked`. The end of
   *  a press that is not held, or that has ended, does nothing. */
  end(id: number, clickFollows: boolean) {
    if (!this.#down.delete(id)) return;
    if (clickFollows) {
      clearTimeout(this.#wait);
      this.#wait = setTimeout(() => this.clicked(), CLICK_WAIT);
    }
    this.#settle();
  }
  /** A click's handlers have run, or none came in time. */
  clicked() {
    clearTimeout(this.#wait);
    this.#wait = undefined;
    this.#settle();
  }
  #settle() { if (!this.#down.size && this.#wait === undefined) this.#free(); }
}
