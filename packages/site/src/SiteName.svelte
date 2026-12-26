<script lang="ts">
  // The site's name in the header (Hedge School's design 11, "The header"): the logo and the name (`children`), which
  // lead home, and in the early access "Early Access" beside them, in the accent colour, which leads to the About
  // page's section on the early access. Each site's About page has that section (`#early-access`). Neither goes onto
  // a second line, which would make the header taller than --site-header: the header's row makes the room for them.
  //
  // When the header's row does not fit with "Early Access" (as in DejaVu Sans at 320 pixels), the label shows "EA":
  // the same link, whose accessible name stays "Early Access". "EA" is hidden from assistive technology, and its title
  // gives the full words. CSS alone chooses, from the first paint and again at each change of the row's width:
  //   - The header shrinks the link, from the width of "Early Access" down to almost nothing (that text can wrap
  //     anywhere, so it asks for no width of its own). The name and the header's buttons do not shrink.
  //   - The link is a flex box that wraps and shows one line. "EA" has no width of its own and fills the line's free
  //     room. "Early Access" stays on that line only while it fits whole, and then leaves "EA" no room.
  //   - The zero-width space (&#8203;) holds the first line of the "EA" item. Where "EA" does not fit whole, it wraps
  //     after that space, out of view. So in a row too narrow for "EA" too, the label shows nothing, never a cut "EA".
  //   - With the keyboard's focus the link is never narrower than "EA", so the focus ring is never empty. The last span
  //     gives that width. It is laid out only then, out of view below the link's one line. The items after the link
  //     move by what "EA" lacked, until the focus leaves. Where a form shows without the focus, nothing changes.
  import type { Snippet } from "svelte";
  import { EARLY_ACCESS } from "./edition.ts";

  let { children, class: extra }: { children: Snippet; class?: string } = $props();
</script>

<span class={["flex items-center gap-2 whitespace-nowrap", extra]}>
  <a class="flex items-center gap-2 text-xl font-bold text-ink no-underline" href="/">{@render children()}</a>
  {#if EARLY_ACCESS}
    <a class="group flex flex-wrap h-lh overflow-clip whitespace-normal text-xs font-semibold text-accent no-underline hover:underline"
       href="/about#early-access">
      <span class="w-0 grow" title="Early Access" aria-hidden="true">&#8203;EA</span>
      <span class="wrap-anywhere">Early Access<span class="hidden group-focus-visible:block h-0 whitespace-nowrap" aria-hidden="true">EA</span></span>
    </a>
  {/if}
</span>
