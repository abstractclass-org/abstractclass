<script lang="ts">
  // The row above the board while the bot starts (Hedge School's design 24): the review's skeleton of each player's
  // card (PlayerCardSkeleton), with the players' names when the page knows the game, so that the row's height is the
  // cards'. The score's bar is a bone too (`bar`), or no bar.
  import PlayerCardSkeleton, { BONE } from "@abstractclass/review/PlayerCardSkeleton.svelte";
  import PlayerRow from "@abstractclass/review/PlayerRow.svelte";
  import type { CardText } from "@abstractclass/review/game.ts";

  interface Props {
    gauge: boolean; // the score's gauge beside the board: no bar in the row
    names?: readonly [string, string]; // Blue's and Red's names
    word?: string; // the score's word, where it is not "points" (Tak's flats)
    second: string | readonly [CardText, CardText]; // the word of each card's second count, or each card's own text (Tak's)
    bar?: boolean; // the score's bar between the cards
  }
  let { gauge, names, word, second, bar = true }: Props = $props();
  const text = (p: 0 | 1) => (typeof second === "string" ? second : second[p]);
</script>

<PlayerRow {gauge} label="Players and scores" bar={bar ? bone : undefined}>
  {#snippet blue()}<PlayerCardSkeleton player={0} name={names?.[0]} {word} second={text(0)} />{/snippet}
  {#snippet red()}<PlayerCardSkeleton player={1} name={names?.[1]} {word} second={text(1)} />{/snippet}
</PlayerRow>

{#snippet bone()}<div class="h-[1.15rem] {BONE}"></div>{/snippet}
