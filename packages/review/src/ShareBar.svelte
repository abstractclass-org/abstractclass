<script lang="ts" module>
  /** A side's area against its own points, for the bar's second lane: a side with no points yet and some area has the
   *  whole lane. */
  export const ownShare = (area: number, points: number) => (points > 0 ? area / points : area > 0 ? 1 : 0);
</script>

<script lang="ts">
  // A share between Blue and Red as a bar: Blue's part from the left, or, upright as a gauge beside the board, from the
  // bottom (Lichess's and chess.com's gauge), and Red's the rest. The review's win chance, and Practice's points. Each
  // side's text at its own end, where it has room. `sub`: a second, thinner lane beside the bar, each side's part as a
  // share of its own part of the bar (Practice's areas, against each player's points), from the same end. `draw`: a
  // third part between the two sides' parts, in a game with draws (Tak's win chance: design 34, "Draws"). Red's part
  // is then the rest after Blue's and the draw's.
  import { SIDE_BG, SIDE_ON } from "@abstractclass/site/side.ts";

  interface Props {
    share: number; // Blue's share, 0 to 1. NaN: none yet
    draw?: number; // the draw's part, 0 to 1, between Blue's and Red's. None: two parts
    upright?: boolean;
    labels?: [string, string] | [string, string, string] | null; // Blue's text, then Red's, then the draw's
    short?: [string, string, string] | null; // `labels` in fewer digits, for the line under a bar of three parts
    empty?: string; // the text of a bar with no share yet
    emptyShort?: string; // `empty` in fewer words, for a flat bar with no room for it
    sub?: [number, number] | null; // each side's part of its own part, 0 to 1 (two parts only)
    title: string; // what the bar shows: its tooltip, and the gauge's name
    note?: string; // the numbers in words, after the title (the three chances). A gauge with one has a tooltip
  }
  let { share, draw, upright = false, labels = null, short = null, empty = "", emptyShort = "not analyzed", sub = null, title,
        note }: Props = $props();

  const GAUGE_TEXT_PX = 40; // the length of a side's part of the gauge that has room for its text, written up
  const GAUGE_TEXT = "absolute left-1/2 -translate-x-1/2 rotate-180 [writing-mode:vertical-rl] text-[0.6rem] leading-none font-semibold tracking-[0.1em] tabular-nums";
  // Each side's fill with its rim, and its text in the side's colour for text on its fill (site.css's tokens)
  const BLUE = `${SIDE_BG[0]} ${SIDE_ON[0]}`, RED = `${SIDE_BG[1]} ${SIDE_ON[1]}`;
  const DRAW = "bg-draw text-on-draw";
  const none = $derived(Number.isNaN(share));
  const full = $derived(note ? `${title} · ${note}` : title);
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  let height = $state(0);

  // The flat bar's texts, but for the two parts' own: each shows only where its box has room for it, measured, and no
  // text widens its box or leaves it. The box is a content box (contentRect), without the padding, which a text cannot
  // use, and the widths are in fractions of a pixel. Before the first measure, nothing fits. A text with no room stays
  // in the page, unseen, so that it is measured again when it, its font or its box changes.
  type Box = DOMRectReadOnly | null | undefined;
  /** Whether `texts` in one row have room in `box`, with `spare` pixels more. */
  const fits = (texts: Box[], box: Box, spare = 0) => !!box && texts.every(t => !!t)
    && texts.reduce((sum, t) => sum + t!.width, spare) <= box.width;

  // The three parts of a bar with a draw: Blue's, the draw's and Red's, from the left, each as wide as its chance. A
  // text is EDGE pixels or more from the next part, so that two parts' texts never touch: a side's part has one such
  // edge (its padding is at the bar's end), and the draw's part two. The label of each part in `labels`: Blue's, the
  // draw's (third), Red's (second).
  const three = $derived(draw !== undefined && !none);
  const widths = $derived(draw === undefined ? [] : [share, draw, Math.max(0, 1 - share - draw)]);
  const PARTS = [{ fill: BLUE, label: 0, edges: 1, place: "justify-start pl-1.5" },
                 { fill: DRAW, label: 2, edges: 2, place: "justify-center" },
                 { fill: RED, label: 1, edges: 1, place: "justify-end pr-1.5" }] as const;
  const EDGE = 3;
  let room = $state<Box[]>([]), text = $state<Box[]>([]);
  const shown = $derived(PARTS.map((part, i) => fits([text[i]], room[i], part.edges * EDGE)));
  // A part's text with no room (a phone's narrow bar): the three numbers then show on a line under the bar, all three
  // together: `labels` where they fit, else `short`, else none.
  const LINE_GAP = 4; // the line's gap-1
  let line = $state<Box>(), lineText = $state<Box[][]>([[], []]);
  const lineTexts = $derived([labels, short]);
  const under = $derived(PARTS.some((part, i) => !!labels?.[part.label] && !shown[i]) // its place in lineTexts, or -1
    ? lineText.findIndex(texts => fits(PARTS.map((_, i) => texts[i]), line, 2 * LINE_GAP)) : -1);
  // The text of a bar with no share yet: `empty` where it fits, else `emptyShort`, else none. Where `empty` has no room,
  // the bar's name and tooltip give it (`unseen`).
  let emptyRoom = $state<Box>(), emptyText = $state<Box[]>([]);
  const emptyTexts = $derived(empty ? [empty, emptyShort] : []);
  const emptyShown = $derived(emptyTexts.findIndex((_, k) => fits([emptyText[k]], emptyRoom))); // its place, or -1
  const unseen = $derived(none && empty && emptyShown !== 0 ? `${title} · ${empty}` : undefined);
</script>

{#if !upright && three}
  <!-- An image with a name, as the gauge is: a screen reader gets the three chances in words, whichever texts show -->
  <div class="grid gap-0.5 min-w-0" role="img" aria-label={full} title={full}>
    <div class="flex h-[1.15rem] rounded-[3px] overflow-hidden bg-panel-2">
      {#each PARTS as part, i (i)}
        <!-- A part with no width has no padding, as in the two-part bar -->
        <div class={["flex flex-none min-w-0 items-center overflow-hidden text-xs font-bold transition-[width] duration-200",
                     part.fill, widths[i] > 0 && part.place]}
             style="width: {100 * widths[i]}%" bind:contentRect={room[i]}>
          <!-- A text with no room is out of the flow and unseen, so that its part hides nothing: it stays measured. -->
          {#if labels?.[part.label]}<span class={["whitespace-nowrap", !shown[i] && "invisible absolute"]}
                bind:contentRect={text[i]}>{labels[part.label]}</span>{/if}
        </div>
      {/each}
    </div>
    <!-- Where a part's text has no room, the three numbers on one line under the bar, each under its own end and the
         draw's in the middle. The line keeps its height at every move, its numbers shown or not, so that a step that
         gives a part room or takes it away does not move the page. Its numbers do not widen the bar (min-w-0). The
         labels and their short texts are in one place, both measured, and one of them or none is seen. -->
    {#if labels}
      <div class="grid grid-cols-[minmax(0,1fr)] min-w-0 text-[0.65rem] leading-none font-semibold tabular-nums whitespace-nowrap text-ink"
           aria-hidden="true" bind:contentRect={line}>
        {#each lineTexts as texts, k (k)}
          {#if texts}
            <div class={["[grid-area:1/1] flex justify-between gap-1 min-w-0", under !== k && "invisible"]}>
              {#each PARTS as part, i (i)}<span bind:contentRect={lineText[k][i]}>{texts[part.label]}</span>{/each}
            </div>
          {/if}
        {/each}
      </div>
    {/if}
  </div>
{:else if !upright}
  <div class="grid gap-0.5 min-w-0" role={unseen ? "img" : undefined} aria-label={unseen} title={unseen ?? full}>
    <div class={["flex rounded-[3px] overflow-hidden", sub ? "h-3" : "h-[1.15rem]", none ? "items-center justify-center bg-panel-2" : "bg-red"]}
         bind:contentRect={emptyRoom}>
      {#if !none}
        <!-- A flex item is never narrower than its padding, so a side with no share has no padding (and no sliver). -->
        <div class={["flex items-center text-xs font-bold transition-[width] duration-200", BLUE, share > 0 && "pl-1.5"]}
             style="width: {100 * share}%">
          {#if labels && share >= 0.12}<span>{labels[0]}</span>{/if}
        </div>
        <div class={["flex flex-1 items-center justify-end text-xs font-bold", RED, share < 1 && "pr-1.5"]}>
          {#if labels && share <= 0.88}<span>{labels[1]}</span>{/if}
        </div>
      {:else}
        {#each emptyTexts as words, k (k)}
          <span class={["text-xs text-muted whitespace-nowrap", emptyShown !== k && "invisible absolute"]}
                bind:contentRect={emptyText[k]}>{words}</span>
        {/each}
      {/if}
    </div>
    {#if sub}
      <div class="flex justify-between h-1.5 rounded-[2px] overflow-hidden bg-panel-2">
        {#if !none}
          <div class="bg-blue transition-[width] duration-200" style="width: {100 * share * clamp(sub[0])}%"></div>
          <div class="bg-red transition-[width] duration-200" style="width: {100 * (1 - share) * clamp(sub[1])}%"></div>
        {/if}
      </div>
    {/if}
  </div>
{:else}
  <div class="flex flex-none self-stretch gap-0.5 mr-1.5">
    <div class={["relative flex flex-col-reverse w-4 rounded-[3px] overflow-hidden", none ? "bg-panel-2" : RED]}
         role="img" aria-label={full} title={note ? full : undefined} bind:clientHeight={height}>
      {#if !none}
        <div class={["transition-[height] duration-200", BLUE]} style="height: {100 * share}%"></div>
        {#if draw !== undefined}<div class={["transition-[height] duration-200", DRAW]} style="height: {100 * draw}%"></div>{/if}
        <!-- Each side's text at its own end, inside the gauge. Small and written up the gauge, so that it can be narrow.
             The draw's text at the middle of its part. -->
        {#if labels && (1 - share - (draw ?? 0)) * height >= GAUGE_TEXT_PX}<span class="{GAUGE_TEXT} top-1.25 text-on-red">{labels[1]}</span>{/if}
        {#if labels && share * height >= GAUGE_TEXT_PX}<span class="{GAUGE_TEXT} bottom-1.25 text-on-blue">{labels[0]}</span>{/if}
        {#if draw !== undefined && labels?.[2] && draw * height >= GAUGE_TEXT_PX}<span class="{GAUGE_TEXT} translate-y-1/2 text-on-draw"
              style="bottom: {100 * (share + draw / 2)}%">{labels[2]}</span>{/if}
      {/if}
    </div>
    {#if sub}
      <div class="flex flex-col-reverse justify-between w-1.5 rounded-[2px] overflow-hidden bg-panel-2" aria-hidden="true">
        {#if !none}
          <div class="bg-blue transition-[height] duration-200" style="height: {100 * share * clamp(sub[0])}%"></div>
          <div class="bg-red transition-[height] duration-200" style="height: {100 * (1 - share) * clamp(sub[1])}%"></div>
        {/if}
      </div>
    {/if}
  </div>
{/if}
