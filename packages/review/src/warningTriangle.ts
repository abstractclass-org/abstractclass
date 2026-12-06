// The threat's warning triangle (Hedge School's design 31): each number of the threat's line stands in one, so that the
// line reads as a threat, in each site's board measures. Hedge School's board puts it on an edge's midpoint, Mistak's at
// a square's corner.

/** The corners of the warning triangle around the centre (x, y), pointing up: an equilateral triangle whose inscribed
 *  circle has the radius `r`, as an SVG polygon's points. Its centre is the centre of that circle, where the number
 *  stands. A stroke of the triangle's own colour, with round joins, rounds its corners and adds half its width all
 *  round. */
export function warningTriangle(x: number, y: number, r: number): string {
  return [[x, y - 2 * r], [x + Math.sqrt(3) * r, y + r], [x - Math.sqrt(3) * r, y + r]]
    .map(([a, b]) => `${a},${b}`).join(" ");
}
