// The two looks of the reserve under Practice's board, for a choice of one (abscls-shfz.18.22): "a" shows the flat, the
// wall and the capstone, and "b" shows the flat and the capstone, as on playtak, where the wall is the second click on
// the flat. In both, a second click on the chosen flat stands it up. The look is "a" unless the browser keeps "b" under
// RESERVE_LOOK_KEY. The build that keeps one look drops this switch.

/** The browser's key of the look: "a" or "b". */
export const RESERVE_LOOK_KEY = "mistak-reserve-look";

/** The look that the browser keeps: "b", else "a". */
export function reserveLook(): "a" | "b" {
  try {
    return globalThis.localStorage?.getItem(RESERVE_LOOK_KEY) === "b" ? "b" : "a";
  } catch { // a browser that blocks the storage
    return "a";
  }
}
