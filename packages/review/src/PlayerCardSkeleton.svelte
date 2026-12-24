<script lang="ts" module>
  /** A part of a skeleton (Nielsen Norman Group's skeleton screen): a grey bar where text or a picture will be. */
  export const BONE = "rounded bg-panel-2 motion-safe:animate-pulse";
</script>

<script lang="ts">
  // A player in a skeleton's row above the board (the review's, the Analysis board's, Practice's): the card's own layout
  // (PlayerCard), with bars as high as its text where the text is not known yet, so that the row has the card's height.
  // `second`: the word of the game's second number (Enclosure's "area"), when the card shows one, or its widest text
  // where the card shows a text (Tak's reserve, CardText). The bar of a text has the card's data-card-text: a site's
  // rule for the card's text (Mistak's app.css) then holds for the bar too. `word`: the score's word ("points"), and
  // `komi`: the game's komi after it, where the card shows one.
  import Swatch from "@abstractclass/site/Swatch.svelte";
  import { NUMBER_DOT, playerBox, playerName, playerNumbers, TEXT_BREAKS } from "./PlayerCard.svelte";
  import type { Player } from "@abstractclass/analysis/game.ts";
  import type { CardKomi, CardText } from "./game.ts";

  let { player: p, name, tag = null, word = "points", second, komi = null }:
    { player: Player; name?: string; tag?: string | null; word?: string; second?: string | CardText; komi?: CardKomi | null } =
    $props();
</script>

<div class={playerBox(p)}>
  <span class={playerName(p)}>
    <Swatch player={p} />
    {#if name}<span class="font-semibold truncate">{name}</span>
    {:else}<span class="font-semibold truncate {BONE}"><span class="invisible">A player</span></span>{/if}
    {#if tag}<span class="text-xs text-muted">{tag}</span>{/if}
  </span>
  <span class={playerNumbers(p)}>
    <span class={BONE}><span class="invisible"><strong class="text-[1.1em]">0</strong> {word}{#if komi}{" "}{komi.text}{/if}</span></span>
    {#if second}
      <span class={[NUMBER_DOT, "invisible"]} aria-hidden="true">·</span>
      {#if typeof second === "string"}
        <span class={BONE}><span class="invisible"><strong class="text-[1.1em]">0</strong> {second}</span></span>
      {:else}
        <span class={[BONE, TEXT_BREAKS]} data-card-text><span class="invisible">{#each second as part, i (i)}{#if typeof part === "number"}<strong
          class="text-[1.1em]">{part}</strong>{:else}{part}{/if}{/each}</span></span>
      {/if}
    {/if}
  </span>
</div>
