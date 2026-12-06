// A candidate's name in the analysis table, as large as its cell allows (the view's `fitName`, ReviewView.svelte's
// fitNames): the page measures the name's width at full size and its cell's, draws the name at this size, and measures
// it again (fitSizes).

/** A name's size, as a share of its full size: 1 when its full width `full` fits its cell's width `room`, else just as
 *  small as it must be (in thousandths, down), and `least` at the least, where the name is cut. A cell with no width
 *  (a hidden tab's) keeps the full size. */
export function nameSize(room: number, full: number, least: number): number {
  return room > 0 && full > room ? Math.max(least, Math.floor((room / full) * 1000) / 1000) : 1;
}

/** The most times that fitSizes draws the names. On a renderer whose widths are proportional to the size, the first
 *  draw fits. At whole-pixel advances, each pass takes the width down by at least one step. */
const DRAWS = 5;

/** Each name's size: nameSize's, then smaller again while the name, drawn at its size, is still wider than its cell
 *  (more than the half pixel that the table's check of a cut name allows). A renderer can draw a font at whole-pixel
 *  advances, so that a name's width is not proportional to its size: Linux's Chromium draws Fira Code so (8 px a
 *  character at 14 px, and still 8 at 0.9 of it, where Windows draws 8.4 and 7.56). `draw` draws the names at the
 *  sizes, all of them before it reads any, and gives each name's width and its cell's. The names stay drawn at the
 *  sizes that come back. */
export function fitSizes(rooms: number[], fulls: number[], least: number,
                         draw: (sizes: number[]) => [width: number, room: number][]): number[] {
  let sizes = fulls.map((full, i) => nameSize(rooms[i], full, least));
  for (let k = 1; ; k++) {
    const drawn = draw(sizes);
    if (k === DRAWS) return sizes;
    const next = sizes.map((size, i) => {
      const [width, room] = drawn[i];
      return room > 0 && width > room + 0.5 && size > least
        ? Math.max(least, Math.floor((size * room / width) * 1000) / 1000) : size;
    });
    if (next.every((size, i) => size === sizes[i])) return sizes;
    sizes = next;
  }
}
