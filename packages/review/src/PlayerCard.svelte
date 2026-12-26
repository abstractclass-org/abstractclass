<script lang="ts" module>
  import type { Player } from "@abstractclass/analysis/game.ts";
  import { cardWord, fmtScore, type CardKomi, type CardText } from "./game.ts";

  /** A number of the player's beside the points (the game's second number: Enclosure's area), with its word after
   *  it (`one`: the word where the card writes 1, "star") and its title. `accent`: it is not the position's, but a
   *  line's (the engine's line), in the accent colour. `text`: the card's text in place of the number and its word,
   *  where they do not say it (Tak's reserve). */
  export interface CardNumber { value: number; word: string; one?: string; title: string; accent?: boolean; text?: CardText }

  // The row above the board (design 06), in the review, in its skeleton and in Practice: the classes that set its
  // height, the same in each, so that a skeleton's board has the page's size. Each card has two lines, its name over its
  // numbers, so that the cards are narrow and the bar between them long. The narrowest row takes three (the points, then
  // the second number). The row's container is `bar` with the win bar or the points' bar between the players, `gauge`
  // without. The review's layout gives the row its room from these widths and lines (ReviewView.svelte, --wrap-at and
  // --strip), and Practice's frame does too (PracticeFrame.svelte in packages/practice), and not from the row's measured
  // height: change them together.
  //
  // The narrow form's widths hold two cards with a game's widest numbers on one line: Enclosure's "6,026 points ·
  // 157 area", 18.5ch, where 1ch is a digit's width in the row's font (149.8 pixels in Segoe UI, 176.45 in DejaVu
  // Sans, abscls-hy5yu). Each card takes 18.8ch and its padding (0.75rem). The row adds its two gaps (0.5rem each)
  // and, with the bar, the bar's 6rem: 8.5rem + 37.6ch with the bar (27.5rem in Segoe UI), 2.5rem + 37.6ch with the
  // gauge (21.5rem in Segoe UI). In ch, the widths grow with the font's digits, as the numbers do. In rem, they held
  // Segoe UI's numbers, and DejaVu Sans's ran past their cards.
  export const stripBox = (gauge: boolean) => (gauge ? "@container/gauge" : "@container/bar");
  // Mistak's app.css ([data-card-text]) takes the numbers of stripRow and playerBox: change them together.
  export const stripRow = (gauge: boolean) => ["grid items-center gap-2",
    gauge ? "grid-cols-[auto_1fr_auto]" : "grid-cols-[auto_minmax(6rem,1fr)_auto]"];
  export const playerBox = (p: Player) => ["flex flex-col leading-tight px-1.5 py-0.5 rounded min-w-0 max-w-64",
    p === 0 ? "items-start" : "items-end"];
  export const playerName = (p: Player) => ["flex items-baseline gap-1.5 min-w-0 max-w-full", p === 1 && "flex-row-reverse"];
  export const playerNumbers = (p: Player) => ["flex items-baseline gap-x-1 text-sm text-muted tabular-nums whitespace-nowrap",
    "@max-[calc(8.5rem+37.6ch)]/bar:flex-col @max-[calc(2.5rem+37.6ch)]/gauge:flex-col",
    p === 1 && "text-right @max-[calc(8.5rem+37.6ch)]/bar:items-end @max-[calc(2.5rem+37.6ch)]/gauge:items-end"];
  /** The dot between the points and the second number, which the narrowest row leaves out. */
  export const NUMBER_DOT = "@max-[calc(8.5rem+37.6ch)]/bar:hidden @max-[calc(2.5rem+37.6ch)]/gauge:hidden";
  /** A card's text in place of the second number (Tak's reserve, "30 stones, 1 capstone"): it breaks where its text
   *  lets it, in each form of the row, when the card is narrower than the line. The rows' widths are set by Enclosure's
   *  numbers, and Tak's text is longer. The text keeps each number with its word (takView.ts). */
  export const TEXT_BREAKS = "whitespace-normal";
</script>

<script lang="ts">
  // A player's name, side and score, in the row above the board, facing the other player: the name, then the numbers
  // under it (design 06). In the narrowest row, three lines: the points, then the second number. The widths are the
  // row's own (container queries), set by the widest numbers of a game (points in thousands) in the font's digits (ch):
  // with the bar, where it keeps its 6rem; with the gauge, where the two tags meet.
  import Swatch from "@abstractclass/site/Swatch.svelte";

  interface Props {
    player: Player;
    name: string;
    tag?: string | null; // a word after the name: the side ("Blue") where the names are not the sides
    points: number; // the points so far
    word?: string; // the points' word: the game's name of its score ("flats"), "points" by default
    one?: string; // the word where the card writes 1 ("flat"): "point" for "points", else `word`, by default
    second?: CardNumber | null; // the game's second number (Enclosure's area), or none
    toMove?: boolean; // the player to move: marked as the board marks the last move
    komi?: CardKomi | null; // the game's komi, where the points leave it out (game.ts, ScoreName.komi), or none
  }
  let { player: p, name, tag = null, points, word, one, second = null, toMove = false, komi = null }: Props =
    $props();
</script>

<div class={[playerBox(p), toMove && "bg-panel-2 shadow-[inset_0_-2px_0_var(--last)]"]} data-player-card>
  <span class={playerName(p)}>
    <Swatch player={p} />
    <span class="font-semibold truncate">{name}</span>
    {#if tag}<span class="text-xs text-muted whitespace-nowrap">{tag}</span>{/if}
  </span>
  <span class={playerNumbers(p)}>
    <span><strong class="text-[1.1em] text-ink">{fmtScore(points)}</strong> {cardWord(points, word, one)}{#if komi}{" "}<span
      class="text-ink" title={komi.title} data-komi>{komi.text}</span>{/if}</span>
    {#if second}
      <span class={NUMBER_DOT} aria-hidden="true">·</span>
      {#if second.text}
        <span class={TEXT_BREAKS} title={second.title} data-card-text>{#each second.text as part, i (i)}{#if typeof part === "number"}<strong
          class={["text-[1.1em]", second.accent ? "text-accent" : "text-ink"]}>{fmtScore(part)}</strong>{:else}{part}{/if}{/each}</span>
      {:else}
        <span><strong class={["text-[1.1em]", second.accent ? "text-accent" : "text-ink"]}
                      title={second.title}>{fmtScore(second.value)}</strong> {cardWord(second.value, second.word, second.one)}</span>
      {/if}
    {/if}
  </span>
</div>
