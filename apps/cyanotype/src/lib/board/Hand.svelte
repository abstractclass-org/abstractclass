<script lang="ts" module>
  import { boxOf, center, GRID_TILE, GRID_TILE_PATH, hexAt, hexKey, hexPath, shift, TOUCHING, type Box, type Hex } from "./hex.ts";
  import { cellKey } from "./input.ts";
  import { blueprintCells, PLAYER_NAMES, sameHandHex, type BlueprintNumber, type Hand, type HandHex, type Player } from "./position.ts";
  import { stackY } from "./stack.ts";
  import type { Size } from "./view.ts";
  import Cell from "./Cell.svelte";
  import { CELL_SIZE } from "./cellMarks.ts";
  import LabelMark from "@abstractclass/review/LabelMark.svelte";
  import type { Label } from "@abstractclass/analysis/labels.ts";
  import { chipRow } from "./chips.ts";

  /** A cell moved within the hand, as the hand draws it: the last move's edit, a candidate's, or a line's. */
  export interface HandEdit { from: HandHex; to: HandHex }
  export interface HandMarks {
    last: HandEdit | null;
    turn: HandEdit[]; // the edits of the same turn before the last move, marked as the last move's is
    candidates: (HandEdit & { name: string; rank: number })[];
    placed: { blueprint: BlueprintNumber; name: string; rank: number }[]; // the placements' blueprints, for their chips
    line: (HandEdit & { n: number })[];
    labels: { at: HandHex; label: Label; note?: string }[]; // the quality labels of the turn just played's edits, on their new places
    ghost: HandEdit[]; // the edits of the game's turn where a mistake starts (learning from mistakes), drawn faintly
    ring: HandHex | null; // the cell that the last hint rings
  }
  /** The player's own move in the mover's hand: the blueprint and the cell chosen, the cell's marked new places, and
   *  the new place where the cell shows faded (the one that a tap shows, or the one under a mouse's pointer). */
  export interface HandInput {
    blueprint: BlueprintNumber | null;
    cell: HandHex | null;
    targets: HandHex[];
    ghost: HandHex | null;
  }
  /** The part of each blueprint's frame that the hand shows: its cells and every hex that touches them, the hex 0,0
   *  also when it is empty, and the hexes of the edits drawn on it. An edit's new place touches its blueprint's cells,
   *  or is an empty blueprint's 0,0 (the engine repository's games/blueprints/README.md), so every new place that a
   *  legal edit can have is in the box. The box does not depend on the player's own move: the hands keep their scale
   *  and their places whether the input is on or off, and when the player chooses a blueprint or a cell. */
  export function blueprintBoxes(hand: Hand, marks: HandMarks): Box[] {
    const edits = [marks.last, ...marks.turn, ...marks.candidates, ...marks.line, ...marks.ghost].filter(e => !!e);
    return hand.map((b, i) => {
      const n = (i + 1) as BlueprintNumber;
      const hexes: Hex[] = [[0, 0]];
      for (const { hex } of blueprintCells(b)) hexes.push(hex, ...shift(TOUCHING, hex));
      for (const e of edits) for (const h of [e.from, e.to]) if (h.blueprint === n) hexes.push(h.hex);
      return boxOf(hexes)!;
    });
  }
  /** In pixels: the room round a blueprint in its panel, the gap between two panels, the panel's label (and a chip),
   *  and the label's room from the panel's corner. */
  const PANEL_PAD = 6;
  const PANEL_GAP = 3;
  const LABEL = 16;
  const INSET = 3;
  type Direction = "row" | "column";
  /** A blueprint's panel: a third of the hand's row or column. */
  const panelSize = ({ width, height }: Size, direction: Direction): Size =>
    direction === "row" ? { width: width / 3, height } : { width, height: height / 3 };
  /** The most pixels per unit at which each blueprint's box fits its panel, in a hand of this size. */
  export function fitUnit(size: Size, direction: Direction, boxes: Box[]): number {
    const panel = panelSize(size, direction);
    return Math.min(...boxes.map(b =>
      Math.min((panel.width - 2 * PANEL_PAD) / (b.x1 - b.x0), (panel.height - 2 * PANEL_PAD) / (b.y1 - b.y0))));
  }
</script>

<script lang="ts">
  // A player's hand: the three blueprints, numbered 1 to 3, each in its own panel in the player's colour, in a row or
  // in a column. Each panel draws the blueprint's frame, its grid, so that a reader can count an edit's coordinates
  // (`I:q,r>J:q,r`, design 33, item 5), and an empty blueprint's hex 0,0 dashed: an edit can put a cell there. The
  // anchor cell has no mark of its own: it is the first in reading order. The edits drawn: the last move's (the cell
  // ringed at its new place, its old place dashed, and an arrow between them), the candidates' (the rank on the cell
  // that the edit moves, an arrow, and its new place dashed), and a line's (its numbers). A chip with a placement's
  // rank goes on the blueprint that it places, so that a reader sees which blueprint each candidate takes. All hands of
  // a board share one scale (`unit`), so that the same shape has the same size. The player's own move (`input`): the
  // chosen blueprint's panel outlined, the chosen cell ringed, its marked new places as dots, and the cell faded in the
  // new place under a mouse's pointer, or in the one that a tap shows. The boxes do not depend on it.
  interface Props {
    hand: Hand;
    player: Player;
    width: number;
    height: number;
    direction: Direction;
    unit: number; // pixels per unit (a hex's radius)
    boxes: Box[]; // blueprintBoxes(hand, marks)
    marks: HandMarks;
    input?: HandInput | null; // the player's own move begun, in the mover's hand
    hover?: HandHex | null;
    onhover?: (at: HandHex | null) => void;
    onpick?: (at: HandHex, touch: boolean) => void; // a click on a hex of a blueprint's frame, and whether a touch made it
  }
  let { hand, player, width, height, direction, unit, boxes, marks, input = null, hover = null, onhover, onpick }: Props = $props();

  const uid = $props.id();
  const gridId = `${uid}-grid`;
  const cells = $derived(hand.map(blueprintCells));
  // Each panel's place in the hand, the box that it draws (`inner`: less half the gap all round), and the point of the
  // panel where the blueprint's frame has its origin, so that the blueprint's box sits in the panel's middle.
  const panels = $derived(boxes.map((box, i) => {
    const { width: w, height: h } = panelSize({ width, height }, direction);
    const x = direction === "row" ? i * w : 0, y = direction === "row" ? 0 : i * h;
    const ox = x + w / 2 - ((box.x0 + box.x1) / 2) * unit, oy = y + h / 2 - ((box.y0 + box.y1) / 2) * unit;
    const inner = { left: x + PANEL_GAP / 2, top: y + PANEL_GAP / 2, width: w - PANEL_GAP, height: h - PANEL_GAP };
    return { n: (i + 1) as BlueprintNumber, x, y, w, h, ox, oy, inner };
  }));
  /** A hex of a blueprint, in the hand's pixels. */
  const at = (h: HandHex): [number, number] => {
    const p = panels[h.blueprint - 1], [x, y] = center(h.hex);
    return [p.ox + x * unit, p.oy + y * unit];
  };
  /** An edit's arrow: its shaft, from the cell's old place to the neck, and its head's three points, the tip first, short
   *  of the new place's centre. None where the two places are one. */
  function arrowOf(e: HandEdit) {
    const [x1, y1] = at(e.from), [x2, y2] = at(e.to), d = Math.hypot(x2 - x1, y2 - y1);
    if (d <= unit) return null;
    const ux = (x2 - x1) / d, uy = (y2 - y1) / d, size = 5;
    /** The point `back` pixels before the tip, and `side` pixels beside the shaft. */
    const point = (back: number, side = 0): [number, number] =>
      [x2 - ux * (0.55 * unit + back) - uy * side, y2 - uy * (0.55 * unit + back) + ux * side];
    return { from: [x1, y1], neck: point(size), head: [point(0), point(1.6 * size, size), point(1.6 * size, -size)] };
  }
  /** The edits of the turn so far, the last move's and an earlier one's. */
  const turnEdits = $derived([...marks.turn, ...(marks.last ? [marks.last] : [])]);
  const chipsOf = (n: BlueprintNumber) => marks.placed.filter(c => c.blueprint === n).sort((a, b) => a.rank - b.rank);
  /** The height in the hand of the round badge, of radius `r`, of `ats[i]`, whose place on its cell is at `y`. The badges
   *  of one cell stand one above the other, the first of them highest (stack.ts): up from that place, but all inside
   *  the hand's top edge, so down from there where the room ends. */
  const badgeY = (ats: readonly HandHex[], i: number, y: number, r: number): number =>
    Math.max(stackY(ats, i, sameHandHex, r + 1, 2 * r + 1, "down"), stackY(ats, i, sameHandHex, y, 2 * r + 1, "up"));
  /** A panel's chips that fit in one row beside its number (chips.ts): the best, then "+N". */
  const chipsIn = (n: BlueprintNumber, width: number) => chipRow(chipsOf(n), width - 2 * INSET - LABEL - 2, LABEL, 2, moreWidth);
  /** The "+N" chip's width: its text's, in the label's bold 9-pixel font, and the label's width at least. */
  const moreWidth = (more: number) => Math.max(LABEL, 7 + 5.5 * `+${more}`.length);

  // The player's own move: the chosen cell's kind, for its ghost.
  const ghostKind = $derived(input?.cell ? hand[input.cell.blueprint - 1][hexKey(input.cell.hex)] ?? null : null);

  let svg: SVGSVGElement;
  let touched = false; // the last press was not a mouse's
  function pointed(ev: MouseEvent): HandHex | null {
    const r = svg.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
    const p = panels.find(p => px >= p.x && px < p.x + p.w && py >= p.y && py < p.y + p.h);
    return p ? { blueprint: p.n, hex: hexAt((px - p.ox) / unit, (py - p.oy) / unit) } : null;
  }
  function move(ev: PointerEvent) {
    if (ev.pointerType !== "mouse") return;
    const h = pointed(ev);
    if (h && hover ? !sameHandHex(h, hover) : h !== hover) onhover?.(h);
  }
</script>

<!-- An arrow from a cell's old place to its new place. -->
{#snippet arrow(e: HandEdit, cls: string)}
  {@const a = arrowOf(e)}
  {#if a}
    <line x1={a.from[0]} y1={a.from[1]} x2={a.neck[0]} y2={a.neck[1]} class="arrow {cls}" />
    <polygon points={a.head.join(" ")} class="arrow-head {cls}" />
  {/if}
{/snippet}

<!-- The outlines of the edits' arrows, in the board's colour, in the hand's pixels. -->
{#snippet outlines(edits: HandEdit[])}
  {#each edits as e, i (i)}
    {@const a = arrowOf(e)}
    {#if a}<path d="M{a.from}L{a.neck}M{a.head.join("L")}Z" class="arrow-outline" />{/if}
  {/each}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<svg class="hand p{player}" class:takes={!!input} {width} {height} role="img" bind:this={svg} onpointermove={move}
     onpointerdown={ev => (touched = ev.pointerType !== "mouse")}
     onclick={ev => { const h = pointed(ev); if (h) onpick?.(h, touched); }}
     onpointerleave={() => { if (hover) onhover?.(null); }}
     aria-label="{PLAYER_NAMES[player]}'s blueprints">
  <defs>
    <pattern id={gridId} patternUnits="userSpaceOnUse" width={GRID_TILE.width} height={GRID_TILE.height}>
      <path d={GRID_TILE_PATH} class="grid" />
    </pattern>
  </defs>

  {#each panels as p (p.n)}
    {@const d = p.inner}
    <rect x={d.left} y={d.top} width={d.width} height={d.height} rx="6" class="panel" />
    <svg x={d.left} y={d.top} width={d.width} height={d.height} overflow="hidden">
      <g transform="translate({p.ox - d.left} {p.oy - d.top}) scale({unit})">
        <rect x={(p.x - p.ox) / unit} y={(p.y - p.oy) / unit} width={p.w / unit} height={p.h / unit} fill="url(#{gridId})" />
        {#each cells[p.n - 1] as c (`${c.hex}`)}
          <Cell hex={c.hex} owner={player} kind={c.kind} />
        {:else}
          <!-- A blueprint that an edit of the turn emptied gave its one cell, from 0,0: the old place's mark dashes it. -->
          {#if !turnEdits.some(e => e.from.blueprint === p.n)}
            <path d={hexPath(0, 0, CELL_SIZE)} class="empty-place" stroke-width={1.5 / unit}
                  stroke-dasharray="{3 / unit} {2 / unit}" />
          {/if}
        {/each}
      </g>
      <!-- Every arrow's outline, as the field's short lines have (Board.svelte, line-leader): an arrow in the player's
           colour shows on the player's cells. Each panel draws its part, over its cells and under its number and its
           chips. So all are under the arrows, the rings and the numbers, and none hides another arrow. A faint arrow's
           is as faint. In an SVG, not a group: the browser tests find the panel's scale and box by its one group. -->
      <svg x={-d.left} y={-d.top} {width} {height}>
        {@render outlines([...turnEdits, ...marks.candidates, ...marks.line])}
        <g class="game-turn-outlines">{@render outlines(marks.ghost)}</g>
      </svg>
    </svg>
    <rect x={d.left + INSET} y={d.top + INSET} width={LABEL} height={LABEL} rx="3" class="label" />
    <text x={d.left + INSET + LABEL / 2} y={d.top + INSET + LABEL / 2 + 4} class="label-number">{p.n}</text>
    <!-- The placements of this blueprint among the candidates: their ranks, at the panel's other corner, the best that
         fit in one row, and then how many more. -->
    {@const chips = chipsIn(p.n, d.width)}
    {#each chips.shown as c, k (c.name)}
      {@const x = d.left + d.width - INSET - (k + 1) * LABEL - 2 * k}
      <g class:first={c.rank === 1}>
        <rect {x} y={d.top + INSET} width={LABEL} height={LABEL} rx="4" class="rank-chip" />
        <text x={x + LABEL / 2} y={d.top + INSET + LABEL / 2 + 4} class="label-number">{c.rank}</text>
      </g>
    {/each}
    {#if chips.more}
      {@const k = chips.shown.length}
      {@const w = moreWidth(chips.more)}
      {@const x = d.left + d.width - INSET - k * (LABEL + 2) - w}
      <g role="img" aria-label="{chips.more} more candidates place blueprint {p.n}">
        <title>{chips.more} more candidates place blueprint {p.n}</title>
        <rect {x} y={d.top + INSET} width={w} height={LABEL} rx="4" class="more-chip" />
        <text x={x + w / 2} y={d.top + INSET + LABEL / 2 + 3.5} class="more-number">+{chips.more}</text>
      </g>
    {/if}
  {/each}

  <!-- The edits of the turn so far, the last move's and an earlier one's: the cell's old place dashed, the cell ringed
       at its new place, an arrow between them. -->
  {#each turnEdits as e, i (i)}
    <path d={hexPath(...at(e.from), 0.86 * unit)} class="old-place" />
    <path d={hexPath(...at(e.to), 0.86 * unit)} class="new-place" />
    {@render arrow(e, "last")}
  {/each}

  <!-- The game's turn where a mistake starts: the edit's arrow and the cell's new place, faint and dashed. -->
  {#each marks.ghost as e, i (i)}
    <g class="game-turn">
      <path d={hexPath(...at(e.to), 0.86 * unit)} class="game-turn-to" />
      {@render arrow(e, "line")}
    </g>
  {/each}

  <!-- The candidates' edits: the rank on the cell that the edit moves, an arrow, and the cell's new place dashed. -->
  {#each marks.candidates.toSorted((a, b) => b.rank - a.rank) as c (c.name)}
    {@const [x, y] = at(c.to)}
    {@const [fx, fy] = at(c.from)}
    <!-- The rank, in a small badge at the corner of the cell that the edit moves: the cell and its kind stay in view. -->
    {@const s = Math.max(11, 0.75 * unit)}
    {@const [bx, by] = [fx + 0.62 * unit, fy - 0.62 * unit]}
    <g class:first={c.rank === 1}>
      <path d={hexPath(x, y, 0.86 * unit)} class="target" />
      {@render arrow(c, "cand")}
      <rect x={bx - s / 2} y={by - s / 2} width={s} height={s} rx={s / 4} class="rank" />
      <text x={bx} y={by + 0.36 * s} font-size={0.75 * s} class="badge-number">{c.rank}</text>
    </g>
  {/each}

  {#each marks.line as l, i (l.n)}
    {@const [x, y] = at(l.to)}
    {@render arrow(l, "line")}
    <!-- The line's number, in a small disc at the corner of the cell's new place: the cell stays in view. Where the line
         moves a cell twice, both numbers are the cell's, the earlier one above. -->
    {@const r = Math.max(6, 0.45 * unit)}
    {@const [cx, cy] = [x + 0.62 * unit, badgeY(marks.line.map(o => o.to), i, y - 0.62 * unit, r)]}
    <circle {cx} {cy} {r} class="line-badge" />
    <text x={cx} y={cy + 0.4 * r} font-size={1.12 * r} class="badge-number">{l.n}</text>
  {/each}

  <!-- The player's own move: the chosen blueprint's panel, the chosen cell, its marked new places, and its ghost. -->
  {#if input}
    {#if input.blueprint}
      {@const p = panels[input.blueprint - 1].inner}
      <rect x={p.left + 1} y={p.top + 1} width={p.width - 2} height={p.height - 2} rx="5" class="chosen" />
    {/if}
    {#if input.cell}
      <path d={hexPath(...at(input.cell), 0.9 * unit)} class="chosen-cell" />
    {/if}
    {#if input.ghost && ghostKind}
      {@const [x, y] = at(input.ghost)}
      <g transform="translate({x} {y}) scale({unit})"><Cell hex={[0, 0]} owner={player} kind={ghostKind} look="ghost" /></g>
    {/if}
    {#each input.targets as t (cellKey(t.blueprint, t.hex))}
      {@const [x, y] = at(t)}
      {#if !(input.ghost && sameHandHex(input.ghost, t))}
        <circle cx={x} cy={y} r={0.22 * unit} class="dot" />
      {/if}
    {/each}
  {/if}

  <!-- The last hint's ring, as the board draws one (Board.svelte). -->
  {#if marks.ring}
    {@const [cx, cy] = at(marks.ring)}
    <circle {cx} {cy} r={0.62 * unit} class="ring-halo" /><circle {cx} {cy} r={0.62 * unit} class="ring" />
  {/if}

  <!-- The quality label of an edit of the turn just played, at the upper right of the cell's new place, as the board
       puts a placement's (Board.svelte). Where a turn's second edit moves the cell that its first one moved, both labels
       are the cell's: the last one in the usual place and the earlier one above it, inside the hand, so that neither
       covers more of the cell. So the key is the label's place in the list: Svelte stops the page at two entries with
       one key. -->
  {#each marks.labels as l, i (i)}
    {@const [x, y] = at(l.at)}
    {@const r = Math.max(7, 0.62 * unit)}
    {@const bx = x + 0.8 * unit}
    {@const by = badgeY(marks.labels.map(o => o.at), i, y - 0.75 * unit, r)}
    <g role="img" aria-label={l.note}><title>{l.note}</title>
      <circle cx={bx} cy={by} r={r} style:fill="var(--{l.label}-fill)" class="label-badge" />
      <LabelMark label={l.label} transform="translate({bx - r} {by - r}) scale({(2 * r) / 24})" />
    </g>
  {/each}

  {#if hover}
    <path d={hexPath(...at(hover), unit)} class="hover" />
  {/if}
</svg>

<style>
  .hand { display: block; user-select: none; }
  .hand.takes { cursor: pointer; }
  .hand.p0 { --own: var(--blue); }
  .hand.p1 { --own: var(--red); }
  .panel { fill: var(--board-bg); }
  .grid { fill: none; stroke: var(--board-dot); stroke-width: 0.04; opacity: 0.6; }
  .empty-place { fill: none; stroke: var(--own); opacity: 0.7; }
  .label { fill: var(--own); stroke: none; }
  .label-number { fill: var(--on-badge); font: 700 11px system-ui, sans-serif; text-anchor: middle; pointer-events: none; }
  .old-place { fill: none; stroke: var(--last); stroke-width: 1.5; stroke-dasharray: 3 2; }
  .new-place { fill: none; stroke: var(--last); stroke-width: 2.5; }
  .arrow-outline { fill: var(--board-bg); stroke: var(--board-bg); stroke-width: 3.5; stroke-linejoin: round; }
  .arrow { stroke-width: 1.5; fill: none; }
  .arrow.last { stroke: var(--last); }
  .arrow.cand { stroke: var(--candidate); stroke-width: 2.5; }
  .first .arrow.cand { stroke: var(--engine); }
  .arrow.line { stroke: var(--own); stroke-dasharray: 3 2; }
  .arrow-head { stroke: none; }
  .arrow-head.last { fill: var(--last); }
  .arrow-head.cand { fill: var(--candidate); }
  .first .arrow-head.cand { fill: var(--engine); }
  .arrow-head.line { fill: var(--own); }
  .game-turn, .game-turn-outlines { opacity: 0.6; pointer-events: none; }
  .game-turn-to { fill: none; stroke: var(--own); stroke-width: 1.5; stroke-dasharray: 3 2; }
  .ring-halo { fill: none; stroke: var(--board-bg); stroke-width: 5; pointer-events: none; }
  .ring { fill: none; stroke: var(--accent); stroke-width: 2.5; pointer-events: none; }
  .target { fill: none; stroke: var(--candidate); stroke-width: 1.5; stroke-dasharray: 2 2; }
  .first .target { stroke: var(--engine); }
  .rank-chip, .rank { fill: var(--candidate); stroke: var(--board-bg); stroke-width: 1; }
  .more-chip { fill: var(--panel); stroke: var(--candidate); stroke-width: 1; }
  .more-number { fill: var(--text); font: 700 9px system-ui, sans-serif; text-anchor: middle; pointer-events: none; }
  .first .rank-chip, .first .rank { fill: var(--engine); }
  .line-badge { fill: var(--own); stroke: var(--board-bg); stroke-width: 1; }
  .label-badge { stroke: var(--board-bg); stroke-width: 1; }
  .badge-number { fill: var(--on-badge); font-weight: 700; font-family: system-ui, sans-serif; text-anchor: middle; pointer-events: none; }
  .hover { fill: var(--last); fill-opacity: 0.25; stroke: var(--last); stroke-width: 1.5; pointer-events: none; }
  /* The player's own move: strategyjam.org's marks, a dot on each place that a click takes and a ring round the cell
     chosen, in the board's colours. */
  .chosen { fill: none; stroke: var(--own); stroke-width: 2; pointer-events: none; }
  .chosen-cell { fill: none; stroke: var(--text); stroke-width: 2; pointer-events: none; }
  .dot { fill: var(--own); pointer-events: none; }
</style>
