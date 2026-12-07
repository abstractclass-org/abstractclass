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

/** An attachment for a line that tells why an action failed (the Review tab's paste and review file): as it shows, the
 *  page scrolls it into view, clear of the corner card (CornerCard, the consent banner), which covers the part of the
 *  window that --corner-card gives. A line already in that clear part does not move. The page cannot scroll a line
 *  past its own end: a last line stays under the card. */
export const intoViewClearOfCard = (element: HTMLElement) => {
  element.style.scrollMarginBottom = "calc(var(--corner-card, 0px) + 0.5rem)";
  element.scrollIntoView({ block: "nearest" });
};
