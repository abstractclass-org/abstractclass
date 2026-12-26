import type { Attachment } from "svelte/attachments";

/** An attachment that gives an element's height to the page, as `property` on the document, and again whenever the
 *  height changes. `added` gives the pixels that count too, read at each change. The property goes when the element
 *  goes. The height comes with the observer's entry, after the frame's layout, so nothing here forces a layout. */
export const publishHeight = (property: `--${string}`, added: (element: HTMLElement) => number = () => 0): Attachment<HTMLElement> =>
  element => {
    const root = document.documentElement.style;
    const observer = new ResizeObserver(([entry]) =>
      root.setProperty(property, `${entry.borderBoxSize[0].blockSize + added(element)}px`));
    observer.observe(element);
    return () => { observer.disconnect(); root.removeProperty(property); };
  };
