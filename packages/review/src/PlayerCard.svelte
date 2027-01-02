<script lang="ts" module>
  import type { Player } from "@abstractclass/analysis/game.ts";
  import { cardWord, fmtScore, type CardKomi, type CardNames, type CardText } from "./game.ts";

  /** A number of the player's beside the points (the game's second number: Enclosure's area), with its word after
   *  it (`one`: the word where the card writes 1, "star"), or none where `cardNames` names it, and its title. `accent`:
   *  it is not the position's, but a line's (the engine's line), in the accent colour. `text`: the card's text in place
   *  of the number and its word, where they do not say it (Tak's reserve). */
  export interface CardNumber { value: number; word?: string; one?: string; title: string; accent?: boolean; text?: CardText }

  // The row above the board (design 06), in the review, in its skeleton and in Practice: the classes that set its
  // height, the same in each, so that a skeleton's board has the page's size. Each card has two lines, its name over its
  // numbers, so that the cards are narrow and the bar between them long. The narrowest row takes three (the points, then
  // the second number). The row's container is `bar` with the win bar or the points' bar between the players, `gauge`
  // without. The page gives the row its room from these widths and lines (stripRoom), and not from the row's measured
  // height: change them together.
  //
  // The narrow form's widths hold two cards with a game's widest numbers on one line. The widest that a card has had
  // is "6,026 points · 157 area", 18.5ch, where 1ch is a digit's width in the row's font (149.8 pixels in Segoe UI,
  // 176.45 in DejaVu Sans, abscls-hy5yu). Hedge School's "Score 6,026 · Area 157" is 18.2ch (147.56 and 173.68
  // pixels). Each card takes 18.8ch and its padding (0.75rem). The row adds its two gaps (0.5rem each) and, with the
  // bar, the bar's 6rem: 8.5rem + 37.6ch with the bar (27.5rem in Segoe UI), 2.5rem + 37.6ch with the gauge (21.5rem in
  // Segoe UI). In ch, the widths grow with the font's digits, as the numbers do. In rem, they held Segoe UI's numbers,
  // and DejaVu Sans's ran past their cards. review.css holds the two widths (--container-cards-bar and
  // --container-cards-gauge).
  export const stripBox = (gauge: boolean) => (gauge ? "@container/gauge" : "@container/bar");
  /** The room of the row above the board, with its margin (0.5rem), as --strip on the page's <main>, in the review
   *  (ReviewView.svelte) and in Practice (PracticeFrame.svelte in packages/practice): two lines (--strip-2: 2.8125rem, a
   *  name over its numbers, and the margin), or three where the row is at most --wrap-at wide (the container queries
   *  below). The page gives --board-2, the row's width with two lines, from the window's size alone. With three lines, a
   *  board that takes its size from the window's height is smaller still, so the row stays narrow. The height of the row
   *  at hand must not decide it: one window size could then have two layouts. A row that needs more room gets it from
   *  fitStrip.
   *  The clamp is a step: the third line's height (1.375rem) where --board-2 is --wrap-at or less (0.005 pixels, less
   *  than a layout unit, keeps the width of --wrap-at itself on that side), else none. The difference times 10,000 reaches
   *  one end of the clamp or the other, except within 0.0022 pixels of the step. --wrap-at is in the font's digits (ch),
   *  and each element that takes these sizes (the page and its columns) resolves the ch in its own font. These elements
   *  have the same font and font size as the row's box, where the container queries resolve their ch. */
  export const stripRoom = (gauge: boolean) => ["[--strip-2:3.3125rem]",
    "[--strip:calc(var(--strip-2)+clamp(0px,calc((var(--wrap-at)+0.005px-var(--board-2))*10000),1.375rem))]",
    gauge ? "[--wrap-at:--theme(--container-cards-gauge)]" : "[--wrap-at:--theme(--container-cards-bar)]"];
  // In the narrow form with the bar, a card's numbers never pass the card: where they are wider than its share of the
  // row beside a bar of 6rem, the card takes what they need, and the bar is that much shorter. It is so in a window of 320
  // pixels with a score of four digits: "Score 6,026" and the card's padding take 89.8 pixels in Segoe UI and 104.4 in
  // DejaVu Sans. The share is 80.5 there beside a scroll bar of 15 pixels, and 88 without one. A name or a text gives
  // the card no more than its share (CARD_SHARE), so the bar keeps its 6rem wherever the numbers fit. At a larger text
  // size in the browser, a text's widest line takes more where it must (TEXT_BREAKS). The bar's least is 1rem: at a
  // text size of 20 pixels, Cyanotype's points of four digits leave it 20.3 pixels in a window of 320, in Segoe UI.
  // CARD_SHARE is a card's share without its padding: half of the row less half of the bar (3rem), a gap (0.5rem) and
  // the padding (0.75rem).
  // The row's gaps, a card's padding and the gaps beside a name do not grow over their pixels at the default text size:
  // at a larger one, the names have that room, and the two widths above, in rem, are a few pixels more than the row
  // needs. The bar's 6rem grows, as its percentages need it.
  // Mistak's app.css ([data-card-text]) takes the numbers of CARD_SHARE, stripRow and playerBox: change them together.
  const CARD_SHARE = "@max-cards-bar/bar:max-w-[calc(50cqw-3rem-min(1.25rem,20px))]";
  export const stripRow = (gauge: boolean) => ["grid items-center gap-[min(0.5rem,8px)]",
    gauge ? "grid-cols-[auto_1fr_auto]"
      : "grid-cols-[auto_minmax(6rem,1fr)_auto] @max-cards-bar/bar:grid-cols-[auto_minmax(1rem,1fr)_auto]"];
  export const playerBox = (p: Player) => ["flex flex-col leading-tight px-[min(0.375rem,6px)] py-0.5 rounded min-w-0 max-w-64",
    p === 0 ? "items-start" : "items-end"];
  /** The name's line. It asks for no more than the card's share (CARD_SHARE), and it is as wide as the card
   *  (min-w-full), which the numbers can make wider. A percentage counts as 0 in the width that the card takes from its
   *  content, so min-w-full does not widen the card. */
  export const playerName = (p: Player) => ["flex items-baseline gap-[min(0.375rem,6px)] min-w-full max-w-full",
    CARD_SHARE, p === 1 && "flex-row-reverse"];
  export const playerNumbers = (p: Player) => ["flex items-baseline gap-x-1 text-sm text-muted tabular-nums whitespace-nowrap",
    "@max-cards-bar/bar:flex-col @max-cards-gauge/gauge:flex-col",
    p === 1 && "text-right @max-cards-bar/bar:items-end @max-cards-gauge/gauge:items-end"];
  /** The dot between the points and the second number, which the narrowest row leaves out. */
  export const NUMBER_DOT = "@max-cards-bar/bar:hidden @max-cards-gauge/gauge:hidden";
  /** A card's text in place of the second number (Tak's reserve, "30 stones, 1 capstone"): it breaks where its text
   *  lets it, in each form of the row, when the card is narrower than the line. The rows' widths are set by Enclosure's
   *  numbers, and Tak's text is longer. The text keeps each number with its word (takView.ts). At a text size over
   *  the default, its least width is its widest line's (min-w-min), over the card's share: the card grows and the bar
   *  is shorter, as for the numbers. At the default size that line fits without it, and the bar keeps its length (in
   *  some windows from 320 to 354 pixels the line reaches into the card's padding). The query is a step: it holds for
   *  each row where a rem is over 16 pixels, and for none where it is 16 or less. */
  export const TEXT_BREAKS = `whitespace-normal @max-[calc((1rem-16px)*10000)]:min-w-min ${CARD_SHARE}`;
</script>

<script lang="ts">
  // A player's name, side and score, in the row above the board, facing the other player: the name, then the numbers
  // under it (design 06). In the narrowest row, three lines: the points, then the second number. The widths are the
  // row's own (container queries), set by the widest numbers of a game (points in thousands) in the font's digits (ch):
  // with the bar, where it keeps its 6rem (in the narrow form, the numbers come first: stripRow); with the gauge, where
  // the two tags meet.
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
    cardNames?: CardNames; // the two numbers' names, before them, in place of the words after them
  }
  let { player: p, name, tag = null, points, word, one, second = null, toMove = false, komi = null,
        cardNames }: Props = $props();
</script>

<div class={[playerBox(p), toMove && "bg-panel-2 shadow-[inset_0_-2px_0_var(--last)]"]} data-player-card>
  <span class={playerName(p)}>
    <Swatch player={p} />
    <span class="font-semibold truncate">{name}</span>
    {#if tag}<span class="text-xs text-muted whitespace-nowrap">{tag}</span>{/if}
  </span>
  <span class={playerNumbers(p)}>
    <span>{cardNames ? `${cardNames.score} ` : ""}<strong class="text-[1.1em] text-ink">{fmtScore(points)}</strong>{cardNames ? "" : ` ${cardWord(points, word, one)}`}{#if komi}{" "}<span
      class="text-ink" title={komi.title} data-komi>{komi.text}</span>{/if}</span>
    {#if second}
      <span class={NUMBER_DOT} aria-hidden="true">·</span>
      {#if second.text}
        <span class={TEXT_BREAKS} title={second.title} data-card-text>{#each second.text as part, i (i)}{#if typeof part === "number"}<strong
          class={["text-[1.1em]", second.accent ? "text-accent" : "text-ink"]}>{fmtScore(part)}</strong>{:else}{part}{/if}{/each}</span>
      {:else}
        <span>{cardNames ? `${cardNames.second} ` : ""}<strong class={["text-[1.1em]", second.accent ? "text-accent" : "text-ink"]}
          title={second.title}>{fmtScore(second.value)}</strong>{cardNames ? "" : ` ${cardWord(second.value, second.word ?? "", second.one)}`}</span>
      {/if}
    {/if}
  </span>
</div>
