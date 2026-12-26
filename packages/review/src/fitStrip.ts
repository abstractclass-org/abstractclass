// The room of the row above the board, in the review (ReviewView.svelte) and in Practice (PracticeFrame.svelte in
// packages/practice).
import { ONE_COLUMN } from "./oneColumn.ts";

/** Gives the row above the board (`strip`) more room where its text needs more than the styles give it (--strip): a
 *  text that breaks (Tak's reserve), or a font with higher lines. The board then gets smaller and its row narrower,
 *  so a text can break once more: the room grows until the row fits. It starts from the styles' room each time, not
 *  from the room at hand, so a window's size has one layout, after a load and after any resize or move. The first
 *  call comes as the row mounts, before its first frame. The script limits the strip to its room, not the styles:
 *  before the script runs, a prerendered row of any height keeps the board under it. The strip's first element is the
 *  row, and it must be the same element for as long as the strip stands. */
export function fitStrip(strip: HTMLElement, { column = true } = {}) {
  const { style } = strip.closest("main")!, row = strip.firstElementChild as HTMLElement, one = matchMedia(ONE_COLUMN);
  strip.style.maxHeight = "calc(var(--strip) - 0.5rem)";
  /** The row's text with each digit as 0. The digits are as wide as each other (tabular-nums), so a text of the same
   *  shape breaks at the same places. */
  const shape = () => row.textContent!.replace(/\d/g, "0");
  let fitted = "", room = 0; // the text's shape at the last fit, and the room that the fit gave, 0 for the styles' room
  const fit = () => {
    fitted = shape();
    // In one column the row is as wide with any room, so a row as high as its room keeps it. A measure from the styles'
    // room makes the page shorter for a moment, and WebKit then scrolls a page that stands at its end.
    if (room && one.matches && row.offsetHeight === room) return;
    room = 0;
    style.removeProperty("--strip");
    // Each turn needs a higher row than the last: at a browser's zoom the two heights can round apart for good
    while (row.offsetHeight > Math.max(room, strip.offsetHeight)) {
      room = row.offsetHeight;
      style.setProperty("--strip", `calc(${room}px + 0.5rem)`);
    }
  };
  fit();
  // The row changes size with the board's width. The board's column changes size with the window's height too where the
  // review's board keeps its least width (--board-w). A page whose board fills the window's height leaves the column out
  // (`column`: Practice's "fill" form). Tak's reserve needs a new room at many widths there, and each new room would
  // change the column in the observer's own call, which is the error on the page that is named below. Any other page
  // keeps it: the browser takes the observers' calls in rounds, each deeper in the page than the last. With the row as
  // the first round's highest box, the step bar's own change (StepBar.svelte, watch) comes too late, with that error.
  const sized = new ResizeObserver(fit);
  sized.observe(row);
  if (column) sized.observe(strip.parentElement!);
  // A text that gets shorter can keep the row's size, in the room that a longer one took. One that gets longer is
  // fitted here before the observer's call: a change of the board's size in that call is an error on the page
  // ("ResizeObserver loop completed with undelivered notifications"). A search's results change the digits many times
  // a second, and each fit computes the styles of the whole page again: a text of the same shape needs none.
  const told = new MutationObserver(() => { if (shape() !== fitted) fit(); });
  told.observe(row, { subtree: true, childList: true, characterData: true });
  return () => { sized.disconnect(); told.disconnect(); };
}
