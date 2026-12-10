<script lang="ts">
  // The site's name in the header (Hedge School's design 11, "The header"): the logo and the name (`children`), which
  // lead home, and in the early access "Early Access" beside them, in the accent colour, which leads to the About
  // page's section on the early access. Each site's About page has that section (`#early-access`). Neither goes onto
  // a second line, which would make the header taller than --site-header: the header's row makes the room for them.
  //
  // When the header's row does not fit with "Early Access" (as in DejaVu Sans at 320 pixels), the
  // label shows "EA": the same link, whose accessible name stays "Early Access" and whose title says it. CSS alone
  // chooses, from the first paint and again at each change of the row's width, with no script and no measure in code:
  //   - The header shrinks the link, from the width of "Early Access" down to almost nothing (the full label's text
  //     can wrap anywhere, so it asks for no width of its own). The name and the header's buttons do not shrink.
  //   - The link is a flex box that wraps and shows one line: its first item, "EA", has no width of its own and fills
  //     the line's free room; the second, "Early Access", stays on the first line only while it fits whole.
  //   - "EA" shows when its item has the room for it: then the full label has gone onto the second line, out of view.
  //     Beside the full label the item has no room, and "EA" wraps out of view in its turn. In a link narrower than
  //     "EA" (a row that does not fit with it either, below 300 pixels), the label shows nothing, which keeps the
  //     theme button in the window down to 271 pixels (Hedge School in DejaVu Sans, the widest row).
  // The tests read the form that shows from data-full and data-short (hedgeschool/tests/narrow.spec.ts).
  import type { Snippet } from "svelte";
  import { EARLY_ACCESS } from "./edition.ts";

  let { children, class: extra }: { children: Snippet; class?: string } = $props();
</script>

<span class={["flex items-center gap-2 whitespace-nowrap", extra]}>
  <a class="flex items-center gap-2 text-xl font-bold text-ink no-underline" href="/">{@render children()}</a>
  {#if EARLY_ACCESS}
    <a class="flex flex-wrap h-lh overflow-clip text-xs font-semibold text-accent no-underline hover:underline"
       href="/about#early-access" title="Early Access"><span
         class="flex flex-wrap w-0 grow h-lh overflow-clip before:content-['']" aria-hidden="true"><span
         data-short>EA</span></span><span class="whitespace-normal wrap-anywhere" data-full>Early Access</span></a>
  {/if}
</span>
