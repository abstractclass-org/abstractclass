<script lang="ts">
  // The card at the window's lower left, with the site's mark at 48 pixels (Hedge School's collie): the consent banner
  // (Hedge School's design 25). A region, named by its title. It stops nothing on the page: the page under it still
  // scrolls and takes clicks.
  import type { Snippet } from "svelte";
  import { publishHeight } from "./publishHeight.ts";

  let { title, mark, children, actions }: { title: string; mark: Snippet; children: Snippet; actions: Snippet } = $props();
  const id = $props.id();

  /** The card's gap to the window's bottom edge. With the card's height, it is the part of the window that the card
   *  covers, which the page gets as --corner-card. */
  const gap = (card: HTMLElement) => parseFloat(getComputedStyle(card).bottom);
</script>

<div class="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-50 p-4 grid gap-3 bg-panel border border-line rounded-lg shadow-lg text-sm"
     role="region" aria-labelledby={id}
     {@attach publishHeight("--corner-card", gap)}>
  <div class="flex gap-3 items-start">
    {@render mark()}
    <div class="grid gap-2 min-w-0">
      <p {id} class="font-semibold text-base">{title}</p>
      {@render children()}
    </div>
  </div>
  <div class="flex flex-wrap items-center gap-2">{@render actions()}</div>
</div>
