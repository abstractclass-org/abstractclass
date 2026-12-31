// The room of the lines over the review's view (ReviewView.svelte, `linesOver`).

/** Gives the lines over the view (`lines`, a box in the first row of the view's grid) their room: the view's height
 *  leaves out theirs, and the row's gap (`--lines` on the `main`), so that the board gets smaller and the step buttons
 *  stay in the window. With no line, the box leaves the grid, which then has no row and no gap for it. A smaller board
 *  can make the view narrower, and a line can then break once more: the room grows until the lines fit. As fitStrip
 *  does, it starts from no room each time, so that a window's size has one layout. `placed` runs after each fit: the
 *  view may have moved with no change of its size. */
export function linesRoom(lines: HTMLElement, placed: () => void) {
  const { style } = lines.closest("main")!;
  const fit = () => {
    let room = 0;
    style.removeProperty("--lines");
    lines.style.position = "";
    while (lines.offsetHeight > room) {
      room = lines.offsetHeight;
      style.setProperty("--lines", `calc(${room}px + var(--row-gap))`);
    }
    if (!room) lines.style.position = "absolute";
    placed();
  };
  fit();
  // A line that comes or goes gets its room before the next frame, so the board changes its size once
  const told = new MutationObserver(fit);
  told.observe(lines, { subtree: true, childList: true, characterData: true });
  // Another width can break a line at another place. The fit waits for the next frame: a change of the board's size in
  // the observer's own call is an error on the page (fitStrip.ts)
  let frame = 0;
  const sized = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  });
  sized.observe(lines);
  return () => { told.disconnect(); sized.disconnect(); cancelAnimationFrame(frame); };
}
