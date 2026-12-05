// For the tests that run the bookmarklet's code outside a browser (tools.test.ts here and in each site): the parts of
// a page's `document` with which the bookmarklet shows its messages (bookmarklet.ts, `say`). Each frame that the code
// makes has a window of its own, whose `alert` keeps the text that it shows.

/** A frame as the stub makes it. */
interface Frame { style: Record<string, string>; contentWindow: { alert(text: string): void }; remove(): void }

/** `document.createElement` and `document.documentElement` of a page on which the bookmarklet's messages go to `said`.
 *  A frame's `alert` works only while the frame is in the page, as a frame's window has no box before the frame is in
 *  the page. `other` makes the page's other elements. `frames` holds the frames that are in the page. */
export function messageFrames(said: string[], other?: (tag: string) => object) {
  const frames = new Set<Frame>();
  return {
    frames,
    createElement(tag: string): object {
      if (tag !== "iframe") {
        if (!other) throw new Error(`the stub makes no <${tag}>`);
        return other(tag);
      }
      const frame: Frame = {
        style: {},
        contentWindow: {
          alert(text: string) {
            if (!frames.has(frame)) throw new Error("the frame is not in the page");
            said.push(text);
          },
        },
        remove: () => void frames.delete(frame),
      };
      return frame;
    },
    documentElement: { append: (node: Frame) => void frames.add(node) },
  };
}
