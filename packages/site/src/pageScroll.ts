// The page's scroll (SiteFrame.svelte): on a screen with a mouse, the page scrolls in its own area under the site's
// header (#page), which stays in view and reaches the window's edges, while the scroll bar's room stays on every page.
// On a touch screen, the document scrolls, as it does by default. Code that needs the page's scroll reads it here.

/** The element that scrolls the page on a screen with a mouse. */
export const pageArea = () => document.getElementById("page");

/** How far the page is scrolled down, in either form: the area's offset and the window's, one of them 0. */
export const pageScrollTop = () => (pageArea()?.scrollTop ?? 0) + window.scrollY;

/** An attachment for what a button in the step bar opens in the page (the display settings, Practice's question): it
 *  brings the element into view as it shows. On a phone the bar is fixed to the bottom of the window (StepBar), so
 *  what it opens can be out of view, under the board. At the nearest edge, clear of the bar (its scroll padding,
 *  review.css in packages/review): an element already in view does not move. */
export const intoView = (element: HTMLElement) => element.scrollIntoView({ block: "nearest" });

/** An attachment for the lines that tell why an action failed and what to do (the Review tab's paste and review file):
 *  while the corner card shows (CornerCard, the consent banner), as they show, the page scrolls them into view, clear
 *  of the part of the window that the card covers (--corner-card), with 0.5rem between. Lines already in that clear
 *  part do not move. Below 640 pixels the page keeps room at its end for the card (site.css), so a last line can scroll
 *  clear. The scroll is smooth, and instant for a player who asks for reduced motion. Without the card the page does
 *  not scroll. */
export const intoViewClearOfCard = (element: HTMLElement) => {
  if (!document.documentElement.style.getPropertyValue("--corner-card")) return;
  element.style.scrollMarginBottom = "calc(var(--corner-card) + 0.5rem)";
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ block: "nearest", behavior: still ? "instant" : "smooth" });
};
