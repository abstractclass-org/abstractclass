import type { Attachment } from "svelte/attachments";

/** An attachment that gives an element's height to the page, as `property` on the document, and again whenever the
 *  height changes. `added` gives the pixels that count too, read at each change. The property goes when the element
 *  goes. The observer's first call comes after the first frame's layout: a read as the element mounts would force a
 *  second layout of the whole page in that frame. The height is the entry's, not a read of the element: another
 *  observer, called earlier in the frame, may have changed the page (StepBar's `watch`), and a read would then force a
 *  layout. A style that `added` reads can still force one. */
export const publishHeight = (property: `--${string}`, added: (element: HTMLElement) => number = () => 0): Attachment<HTMLElement> =>
  element => {
    const root = document.documentElement.style;
    const observer = new ResizeObserver(([entry]) =>
      root.setProperty(property, `${entry.borderBoxSize[0].blockSize + added(element)}px`));
    observer.observe(element);
    return () => { observer.disconnect(); root.removeProperty(property); };
  };
