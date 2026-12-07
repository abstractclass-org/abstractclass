<script lang="ts">
  // The card at the window's lower left, with the site's mark at 48 pixels (Hedge School's collie): the consent banner
  // (Hedge School's design 25). A region, named by its title. It stops nothing on the page: the page under it still
  // scrolls and takes clicks.
  import type { Snippet } from "svelte";

  let { title, mark, children, actions }: { title: string; mark: Snippet; children: Snippet; actions: Snippet } = $props();
  const id = $props.id();

  /** Gives the page the height of the window's part that the card covers, from the window's bottom edge to the card's
   *  top (--corner-card on the document), and again whenever the card's height changes. The room is the card's height
   *  and its gap to the window's edge (its `bottom`). The property goes when the card goes. */
  function cover(card: HTMLElement) {
    const root = document.documentElement.style;
    const observer = new ResizeObserver(([entry]) => root.setProperty("--corner-card",
      `${entry.borderBoxSize[0].blockSize + parseFloat(getComputedStyle(card).bottom)}px`));
    observer.observe(card);
    return () => { observer.disconnect(); root.removeProperty("--corner-card"); };
  }
</script>

<div class="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-50 p-4 grid gap-3 bg-panel border border-line rounded-lg shadow-lg text-sm"
     role="region" aria-labelledby={id}
     {@attach cover}>
  <div class="flex gap-3 items-start">
    {@render mark()}
    <div class="grid gap-2 min-w-0">
      <p {id} class="font-semibold text-base">{title}</p>
      {@render children()}
    </div>
  </div>
  <div class="flex flex-wrap items-center gap-2">{@render actions()}</div>
</div>
