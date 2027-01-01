// The room of the lines over the review's view (ReviewView.svelte, `linesOver`).

/** Gives the lines over the view (`lines`, a box in the first row of the view's grid) their room: the view's height
 *  leaves out theirs, and the row's gap (`--lines` on the `main`), so that the board gets smaller and the step buttons
 *  stay in the window. With no line, the box leaves the grid, which then has no row and no gap for it. A smaller board
 *  can make the view narrower, and a line can then break once more: the room grows until the lines fit. As fitStrip
 *  does, it starts from no room each time, so that a window's size has one layout. `placed` runs after each change of
 *  the room: the view has moved, and may have kept its size, which the page's own observers would not see. */
export function linesRoom(lines: HTMLElement, placed: () => void) {
  const { style } = lines.closest("main")!;
  let room = 0;
  const fit = () => {
    const last = room;
    room = 0;
    style.removeProperty("--lines");
    lines.style.position = "";
    while (lines.offsetHeight > room) {
      room = lines.offsetHeight;
      style.setProperty("--lines", `calc(${room}px + var(--row-gap))`);
    }
    // Not by a style for a box with no element: a review's box always holds its note over the page's foot, which is fixed
    // to the window and has no height here (NotKeptNote.svelte)
    if (!room) lines.style.position = "absolute";
    if (room !== last) placed();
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
