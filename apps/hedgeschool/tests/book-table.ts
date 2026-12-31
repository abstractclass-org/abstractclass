// The opening book's table (src/lib/book/BookTable.svelte) at the page's size, for the browser tests of the pages that
// show it: Openings (openings.spec.ts), the review (book-review.spec.ts) and the layout test's sweep (layout.spec.ts).
import type { Locator } from "@playwright/test";

/** The faults of the book's table `table` (its `table` element): it is wider than its box, its box ends past the page,
 *  or a head takes more than one line. With `badges`, also: the rows' badges do not start at one place, to a tenth of a
 *  pixel, though their edges differ in length. It does not wait for the table: a table that is not there is a fault. */
export const bookTableProblems = (table: Locator, { badges = false } = {}) => table.evaluateAll((tables, badges) => {
  const heads = [...tables[0]?.querySelectorAll("thead th") ?? []];
  if (tables.length !== 1 || !heads.length) return [`${tables.length} tables of the book, with ${heads.length} heads`];
  const [t] = tables, box = t.parentElement!, out: string[] = [], range = document.createRange();
  const over = Math.max(t.scrollWidth, box.scrollWidth) - box.clientWidth, past = box.getBoundingClientRect().right - innerWidth;
  if (over > 0) out.push(`the table is ${over} pixels wider than its box`);
  if (past > 0) out.push(`the table's box ends ${past} pixels past the page`);
  for (const head of heads) {
    range.selectNodeContents(head);
    const lines = new Set([...range.getClientRects()].map(r => Math.round(r.top))).size;
    if (lines !== 1) out.push(`the head "${head.textContent?.trim()}" takes ${lines} lines`);
  }
  if (!badges) return out;
  // A row's badge is its second cell's image, whose name is its word
  const starts = new Set([...t.querySelectorAll('tbody td:nth-child(2) [role="img"]')]
    .map(b => Math.round(b.getBoundingClientRect().left * 10) / 10));
  if (starts.size !== 1) out.push(`the rows' badges start at ${starts.size} places: ${[...starts].join(", ")}`);
  return out;
}, badges);
