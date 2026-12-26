// The check of a sideways scroll, for narrow.spec.ts and layout.spec.ts: whether the page or the page area (#page, which
// scrolls with a mouse) scrolls sideways, and what makes it as wide.

/** A rule broken, as text, and for a page or a page area that scrolls sideways, what passes its right edge (`detail`). */
export interface Problem { problem: string; detail?: string }

/** The page's and the page area's sideways scroll at the page's current size: empty when neither scrolls sideways. It
 *  runs in the page (`page.evaluate(sidewaysScroll)`), so it can use nothing from outside itself. The detail names, from
 *  the same moment, what passes the right edge furthest, outside any box that clips it: the elements (their name, left
 *  and right edges, text, and the font list of their style, which does not say which font draws them), then the text
 *  runs of the elements that end inside the edge, as a long word in a paragraph. It ends with the font faces not loaded
 *  yet. A failure that comes now and then (a race) then names its element by itself. */
export function sidewaysScroll(): Problem[] {
  const root = document.documentElement, area = document.getElementById("page");
  const name = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}.${[...e.classList].slice(0, 4).join(".")}`;
  const words = (n: Node, length: number) => (n.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, length);
  const pastTheEdge = (scroller: HTMLElement, edge: number) => {
    /** Whether a box from `from` up to the scroller clips what is in it sideways. The walk ends at the page area too: an
     *  absolutely placed element in it can pass it and make the page itself wider, as the area is not positioned. */
    const clipped = (from: Element | null) => {
      for (let a = from; a && a !== scroller && a !== area; a = a.parentElement)
        if (getComputedStyle(a).overflowX !== "visible") return true;
      return false;
    };
    const elements = [...scroller.querySelectorAll("*")].map(e => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ e, r }) => r.width > 0 && r.right > edge + 0.5 && !clipped(e.parentElement))
      .sort((a, b) => b.r.right - a.r.right).slice(0, 5)
      .map(({ e, r }) => `    ${name(e)}: left ${r.left.toFixed(1)}, right ${r.right.toFixed(1)}, ` +
        `font "${getComputedStyle(e).fontFamily.replace(/"/g, "").slice(0, 40)}", text "${words(e, 40)}"`);
    const texts: string[] = [], walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n && texts.length < 3; n = walker.nextNode()) {
      const range = document.createRange(), parent = n.parentElement!;
      range.selectNodeContents(n);
      const right = Math.max(...[...range.getClientRects()].map(r => r.right));
      if (right > edge + 0.5 && parent.getBoundingClientRect().right <= edge + 0.5 && !clipped(parent))
        texts.push(`    text in ${name(parent)}: right ${right.toFixed(1)}, "${words(n, 60)}"`);
    }
    const past = [...elements, ...texts], faces = new Map<string, number>();
    for (const f of document.fonts) if (f.status !== "loaded") {
      const face = `${f.family} ${f.weight} ${f.style}: ${f.status}`;
      faces.set(face, (faces.get(face) ?? 0) + 1);
    }
    const fonts = [...faces].map(([f, n]) => (n > 1 ? `${f} (${n} faces)` : f)).join("; ") || "none";
    return [`  at ${innerWidth} x ${innerHeight}, past its right edge (${edge.toFixed(1)}), furthest first:`,
            ...(past.length ? past : ["    nothing"]),
            `  font faces not loaded: ${fonts}`].join("\n");
  };
  const out: Problem[] = [];
  if (root.scrollWidth > root.clientWidth + 1)
    out.push({ problem: `the page scrolls sideways: ${root.scrollWidth} in ${root.clientWidth}`, detail: pastTheEdge(root, root.clientWidth) });
  if (area && area.scrollWidth > area.clientWidth + 1)
    out.push({ problem: `the page area scrolls sideways: ${area.scrollWidth} in ${area.clientWidth}`,
               detail: pastTheEdge(area, area.getBoundingClientRect().left + area.clientLeft + area.clientWidth) });
  return out;
}
