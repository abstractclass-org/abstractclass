<script lang="ts" module>
  /** A part of a skeleton (Nielsen Norman Group's skeleton screen): a grey bar where text or a picture will be. */
  export const BONE = "rounded bg-panel-2 motion-safe:animate-pulse";
</script>

<script lang="ts">
  // A player in a skeleton's row above the board (the review's, the Analysis board's, Practice's): the card's own layout
  // (PlayerCard), with bars as high as its text where the text is not known yet, so that the row has the card's height.
  // `second`: the word of the game's second number ("stars"), when the card shows one, or its widest text
  // where the card shows a text (Tak's reserve, CardText). The bar of a text has the card's data-card-text: a site's
  // rule for the card's text (Mistak's app.css) then holds for the bar too. `word`: the score's word ("points"), and
  // `komi`: the game's komi after it, where the card shows one. `cardNames`: the two numbers' names before them, in
  // place of both words (Enclosure's "Score 0 · Area 0").
  import Swatch from "@abstractclass/site/Swatch.svelte";
  import { NUMBER_DOT, playerBox, playerName, playerNumbers, TEXT_BREAKS } from "./PlayerCard.svelte";
  import type { Player } from "@abstractclass/analysis/game.ts";
  import type { CardKomi, CardNames, CardText } from "./game.ts";

  interface Props {
    player: Player; name?: string; tag?: string | null; word?: string; second?: string | CardText; komi?: CardKomi | null;
    cardNames?: CardNames;
  }
  let { player: p, name, tag = null, word = "points", second, komi = null, cardNames }: Props = $props();
</script>

<div class={playerBox(p)}>
  <span class={playerName(p)}>
    <Swatch player={p} />
    {#if name}<span class="font-semibold truncate">{name}</span>
    {:else}<span class="font-semibold truncate {BONE}"><span class="invisible">A player</span></span>{/if}
    {#if tag}<span class="text-xs text-muted">{tag}</span>{/if}
  </span>
  <span class={playerNumbers(p)}>
    <span class={BONE}><span class="invisible">{cardNames ? `${cardNames.score} ` : ""}<strong class="text-[1.1em]">0</strong>{cardNames ? "" : ` ${word}`}{#if komi}{" "}{komi.text}{/if}</span></span>
    {#if second || cardNames}
      <span class={[NUMBER_DOT, "invisible"]} aria-hidden="true">·</span>
      {#if cardNames}
        <span class={BONE}><span class="invisible">{cardNames.second} <strong class="text-[1.1em]">0</strong></span></span>
      {:else if typeof second === "string"}
        <span class={BONE}><span class="invisible"><strong class="text-[1.1em]">0</strong> {second}</span></span>
      {:else if second}
        <span class={[BONE, TEXT_BREAKS]} data-card-text><span class="invisible">{#each second as part, i (i)}{#if typeof part === "number"}<strong
          class="text-[1.1em]">{part}</strong>{:else}{part}{/if}{/each}</span></span>
      {/if}
    {/if}
  </span>
</div>
