<script lang="ts" module>
  import type { BrushKeys } from "@abstractclass/review/notes.ts";

  /** Tak's keys for the notes' colours (docs/design/34-tak-site.md, "The review"): the right click plays a move on
   *  Tak's board (a capstone, or the other way of a stack move), so a note takes Alt (Option on a Mac) held with the
   *  right button. Ctrl adds yellow, Shift green, and both grey. */
  export const NOTE_BRUSHES: BrushKeys = [["purple", []], ["yellow", [["Ctrl"]]], ["green", [["Shift"]]],
                                          ["grey", [["Ctrl"], ["Shift"]]]];
  /** The same keys for the list of keys and clicks, with the Alt that every note takes. */
  export const NOTE_KEYS = NOTE_BRUSHES.map(([brush, groups]) => [brush, [["Alt"], ...groups]] as const);
</script>

<script lang="ts">
  // Tak's board in the review (design 34, "The review"): the view's board (@abstractclass/review/game.ts, BoardProps)
  // as Mistak's board takes it (board/Board.svelte), with the review's marks over its squares (board/lines.ts): the
  // squares of the move that led to the position, the candidates' ranks, the engine's line or a pinned candidate's,
  // the quality labels and the player's notes. Under the board: the pieces to choose for a placement, and the whole
  // stack of the square pointed at, as the board's lab shows them. A click on a square keeps its stack's line after the
  // mouse leaves, as a tap does. The board's keys (F, S or W, C, and 1 to 8) go to the input before the view's.
  import type { BoardProps } from "@abstractclass/review/game.ts";
  import LabelMark from "@abstractclass/review/LabelMark.svelte";
  import { brushFor, drawnNote, sameEndpoints, toggleNote, type BoardNote } from "@abstractclass/review/notes.ts";
  import Board from "../board/Board.svelte";
  import { PIECES, placeable } from "../board/input.ts";
  import { arrow, centre, endOf, lineDrawing, moveParts, slotPlace, touched } from "../board/lines.ts";
  import { drawStack } from "../board/pieces.ts";
  import { placeOf, squareName, stackLine } from "../board/squares.ts";
  import type { Stone } from "../game/tps.ts";
  import type { Tak } from "./tak.ts";

  // `image`: the board alone, as wide as its box, for the image of a line (takImage.ts)
  let { position, last, candidates, pointed, line, preview, previewPlayer, marks, layers, input, inputOn, notes,
        onnotes, oncandidate, oncandidateclick, oncandidatedblclick, image = false }:
    BoardProps<Tak> & { image?: boolean } = $props();

  const size = $derived(position.size);
  const uid = $props.id();
  let square = $state<number | null>(null); // the square pointed at, for the stack's line and the count keys

  const shown = $derived(inputOn ? input.shown(position) : { position, lifted: null });
  const at = (s: number) => centre(size, s, false);
  const corner = (s: number) => { const { column, row } = placeOf(size, s, false); return [column * 100, row * 100]; };

  // The move that led to the position: an outline on each square that it touched.
  const lastSquares = $derived(last?.edge ? touched(moveParts(size, last.edge)) : []);
  // The candidates' ranks at the square where each move ends, side by side where several end on one square.
  const ranks = $derived.by(() => {
    if (!layers.candidates || line) return [];
    const slots = new Map<number, number>();
    return candidates.map(c => {
      const end = endOf(moveParts(size, c.move)), slot = slots.get(end) ?? 0;
      slots.set(end, slot + 1);
      return { ...c, end, slot };
    });
  });
  const drawnLine = $derived(line ? lineDrawing(size, position.squares, position.count, line.map(l =>
    ({ name: l.move, player: l.player, after: l.step?.squares }))) : []);
  // The move shown faintly (the candidate pointed at, or the move that → plays at a fork), where no line shows.
  const ghost = $derived(preview && !line ? lineDrawing(size, position.squares, position.count,
    [{ name: preview, player: previewPlayer }])[0] : null);
  // The quality labels, at the square where the move that led to the position ends.
  const labels = $derived(layers.marks && last?.edge ? marks.map(m => ({ ...m, end: endOf(moveParts(size, m.move)) })) : []);

  // The player's notes: Alt with the right button, from the square under the pointer to the square where it lets go.
  // Alt with a click clears them.
  let sketch = $state.raw<{ from: number; to: number; brush: BoardNote["brush"] } | null>(null);
  const point = (s: number): [number, number] => [s % size, Math.floor(s / size)];
  const squareOfPoint = (p: readonly [number, number]) => p[1] * size + p[0];
  const shownNotes = $derived([...notes, ...(sketch ? [drawnNote(point(sketch.from), point(sketch.to), sketch.brush)] : [])]);
  const noting = (ev: MouseEvent) => !!onnotes && (ev.altKey || ev.metaKey);
  function onpointerdown(ev: PointerEvent) {
    if (!noting(ev) || ev.button !== 2 || square === null) return;
    sketch = { from: square, to: square, brush: brushFor(ev, NOTE_BRUSHES) };
    ev.preventDefault();
    ev.stopPropagation();
  }
  function onpointerup(ev: PointerEvent) {
    if (!sketch) return;
    const note = drawnNote(point(sketch.from), point(sketch.to), sketch.brush);
    sketch = null;
    onnotes?.(toggleNote(notes, note, sameEndpoints));
    ev.stopPropagation();
  }
  function onclick(ev: MouseEvent) {
    if (!noting(ev)) return;
    if (notes.length) onnotes?.([]);
    ev.preventDefault();
    ev.stopPropagation();
  }
  function oncontextmenu(ev: MouseEvent) {
    if (!noting(ev)) return;
    ev.preventDefault();
    ev.stopPropagation();
  }
  function onpoint(s: number | null) {
    if (s !== null) square = s;
    else if (!sketch) square = null;
    if (sketch && s !== null) sketch = { ...sketch, to: s };
  }

  // The board's keys, before the view's: the piece to place, and how many pieces to pick up or drop on the square
  // pointed at. Not in a text field or a dialog.
  function onkeydown(ev: KeyboardEvent) {
    if (!inputOn || ev.defaultPrevented || ev.target instanceof HTMLInputElement) return;
    if (ev.target instanceof Element && ev.target.closest('[role="dialog"], [role="menu"], [role="tablist"]')) return;
    if (input.key(ev, square)) ev.preventDefault();
  }

  const stoneClass = (s: Stone) => (s.player === 1 ? "white" : "black");
  const topShape = (stack: readonly Stone[]) => drawStack(stack, size).shapes.at(-1);
  const pieceName = { flat: "Flat", wall: "Wall", capstone: "Capstone" } as const;
</script>

<svelte:window onkeydowncapture={onkeydown} />

{#snippet drawn()}
  <defs>
    <filter id="{uid}-shadow" x="-50%" y="-50%" width="200%" height="200%">
      <feDropShadow dx="2" dy="3" stdDeviation="2" flood-opacity="0.5" />
    </filter>
  </defs>
  {#each lastSquares as s (s)}
    {@const [x, y] = corner(s)}
    <rect class="last" x={x + 3} y={y + 3} width="94" height="94" rx="4" />
  {/each}

  <!-- A move shown faintly: a placement's piece on its square's stack, or a stack move's arrow. -->
  {#if ghost}
    {#if ghost.kind === "place"}
      {@const [x, y] = corner(ghost.at)}
      {@const shape = topShape(ghost.stack)}
      {#if shape}<g class="ghost" transform="translate({x} {y})">
        <svelte:element this={shape.shape[0]} {...shape.shape[1]} class={["piece", stoneClass(ghost.stack.at(-1)!)]} />
      </g>{/if}
    {:else}
      {@const a = arrow(at(ghost.from), at(ghost.path.at(-1)!))}
      <g class="ghost-arrow">
        <line class="casing" x1={a.shaft[0]} y1={a.shaft[1]} x2={a.shaft[2]} y2={a.shaft[3]} />
        <line x1={a.shaft[0]} y1={a.shaft[1]} x2={a.shaft[2]} y2={a.shaft[3]} /><polygon points={a.head} />
      </g>
    {/if}
  {/if}

  <!-- The line: each placement's piece on top of its stack, each stack move's arrow with the pieces that it drops
       on each square, and each move's number in its player's colour at its square's corner. -->
  {#each drawnLine as l (l.n)}
    {#if l.kind === "place"}
      {@const [x, y] = corner(l.at)}
      {@const shape = topShape(l.stack)}
      {#if l.covers}<rect class="cover" x={x + 3} y={y + 3} width="94" height="94" rx="4" />{/if}
      {#if shape}<g class="line-piece" transform="translate({x} {y})">
        <svelte:element this={shape.shape[0]} {...shape.shape[1]} class={["piece", stoneClass(l.stack.at(-1)!)]} />
      </g>{/if}
    {:else}
      {@const a = arrow(at(l.from), at(l.path.at(-1)!))}
      <g class={["line-arrow", l.player ? "by-black" : "by-white"]}>
        <line class="casing" x1={a.shaft[0]} y1={a.shaft[1]} x2={a.shaft[2]} y2={a.shaft[3]} />
        <line x1={a.shaft[0]} y1={a.shaft[1]} x2={a.shaft[2]} y2={a.shaft[3]} /><polygon points={a.head} />
      </g>
      {#if l.drops.length > 1}
        {#each l.path as s, k (s)}
          {@const [x, y] = corner(s)}
          <text class="drop" x={x + 82} y={y + 94}>{l.drops[k]}</text>
        {/each}
      {/if}
    {/if}
    {@const [x, y] = corner(l.kind === "place" ? l.at : l.from)}
    {@const [dx, dy] = slotPlace(l.slot)}
    <g class={["number", l.player ? "by-black" : "by-white"]}>
      <circle cx={x + dx} cy={y + dy} r="14" /><text x={x + dx} y={y + dy + 6}>{l.n}</text>
    </g>
  {/each}

  <!-- The candidates' ranks: the pointer and a click take them. -->
  {#each ranks as c (c.move)}
    {@const [x, y] = corner(c.end)}
    {@const cx = x + 82 - c.slot * 30}
    <g class={["rank", { pointed: pointed === c.move, first: c.rank === 1 }]} role="button" tabindex="-1"
       aria-label="{c.rank}: {c.move}" onpointerenter={() => oncandidate(c.move)}
       onpointerleave={() => oncandidate(null)} onclick={() => oncandidateclick(c.move)}
       ondblclick={() => oncandidatedblclick?.(c.move)} onkeydown={() => {}}>
      <title>{c.move}{c.note ? `: ${c.note}` : ""}</title>
      <rect x={cx - 14} y={y + 4} width="28" height="26" rx="6" /><text x={cx} y={y + 23}>{c.rank}</text>
    </g>
  {/each}

  {#each labels as b, i (i)}
    {@const [x, y] = corner(b.end)}
    <g role="img" aria-label={b.note}><title>{b.note}</title>
      <circle cx={x + 86} cy={y + 14} r="17" style:fill="var(--{b.label}-fill)" filter="url(#{uid}-shadow)" />
      <LabelMark label={b.label} transform="translate({x + 69} {y - 3}) scale({34 / 24})" />
    </g>
  {/each}

  <!-- The player's notes, and the one being drawn: a ring inside a square, and an arrow between two squares'
       centres. Each has a halo in the board's colour, so that it reads on a piece of either player. -->
  {#each shownNotes as n, i (i)}
    <g class={["note", { drawing: !!sketch && i === shownNotes.length - 1 }]} style:--note="var(--note-{n.brush})">
      {#if n.to}
        {@const a = arrow(at(squareOfPoint(n.at)), at(squareOfPoint(n.to)), 30, 12)}
        <line class="note-halo" x1={a.shaft[0]} y1={a.shaft[1]} x2={a.shaft[2]} y2={a.shaft[3]} />
        <line class="note-line" x1={a.shaft[0]} y1={a.shaft[1]} x2={a.shaft[2]} y2={a.shaft[3]} />
        <polygon class="note-head" points={a.head} />
      {:else}
        {@const [x, y] = corner(squareOfPoint(n.at))}
        <rect class="note-halo" x={x + 7} y={y + 7} width="86" height="86" rx="10" />
        <rect class="note-ring" x={x + 7} y={y + 7} width="86" height="86" rx="10" />
      {/if}
    </g>
  {/each}
{/snippet}

{#if image}
  <div data-board-image><Board {position} overlay={drawn} balanced /></div>
{:else}

<div class="flex size-full min-h-0 flex-col">
  <div class="relative min-h-0 flex-1" role="presentation" onpointerdowncapture={onpointerdown}
       onpointerupcapture={onpointerup} onclickcapture={onclick} oncontextmenucapture={oncontextmenu}
       onpointerleave={() => { sketch = null; }}>
    <Board position={shown.position} fill {onpoint} lifted={shown.lifted}
           onsquare={inputOn ? input.clickSquare : undefined} onaltsquare={inputOn ? input.altSquare : undefined}
           targets={inputOn ? input.targets : []} chosen={inputOn ? (input.pending?.from ?? null) : null}
           overlay={drawn} />
  </div>
  <!-- The pieces to choose for a placement, while the board takes moves, and the stack of the square pointed at. The
       row keeps its height, so that the board does not move. A screen reader has the square's own words. -->
  <div class="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-sm">
    {#if inputOn && input.legal}
      {@const legal = input.legal}
      <span class="flex gap-1" role="group" aria-label="The piece to place">
        {#each PIECES as piece (piece)}
          <button type="button" class={["rounded-md border px-2 py-0.5", input.chosen === piece
                    ? "border-accent bg-accent text-on-accent" : "border-line bg-panel"]}
                  aria-pressed={input.chosen === piece} disabled={!placeable(legal, piece)}
                  onclick={() => input.choosePiece(piece)}>{pieceName[piece]}</button>
        {/each}
      </span>
    {/if}
    <span class="min-w-0 flex-1 font-mono text-xs text-muted" aria-hidden="true" data-stack-line>
      {square !== null ? `${squareName(size, square)}: ${stackLine(size, square, shown.position.squares[square] ?? [])}` : ""}
    </span>
  </div>
</div>
{/if}

<style>
  .last { fill: none; stroke: var(--accent); stroke-width: 4; opacity: 0.7; }
  .piece { stroke-width: 1.25px; vector-effect: non-scaling-stroke; }
  .white { fill: var(--piece-white); stroke: var(--piece-white-line); }
  .black { fill: var(--piece-black); stroke: var(--piece-black-line); }
  .ghost { opacity: 0.45; }
  .line-piece { opacity: 0.7; }
  .line-arrow { opacity: 0.75; }
  /* A square whose stack the line moved away before it places a piece there: the stack hides under the board's colour */
  .cover { fill: var(--board-bg); }
  .ghost-arrow { opacity: 0.4; }
  .ghost-arrow line, .line-arrow line { stroke-width: 10; stroke-linecap: round; }
  /* An outline in the piece's line colour under each shaft, so that White's pale arrow shows on the light board */
  .ghost-arrow line.casing, .line-arrow line.casing { stroke-width: 13; }
  .by-white line, .ghost-arrow line { stroke: var(--piece-white); }
  .by-white line.casing, .ghost-arrow line.casing { stroke: var(--piece-white-line); }
  .by-white polygon, .ghost-arrow polygon { fill: var(--piece-white); stroke: var(--piece-white-line); stroke-width: 1.5; }
  .by-black line { stroke: var(--piece-black); }
  .by-black line.casing { stroke: var(--piece-black-line); }
  .by-black polygon { fill: var(--piece-black); stroke: var(--piece-black-line); stroke-width: 1.5; }
  .drop { font-size: 20px; font-weight: 700; fill: var(--ink); stroke: var(--board-bg); stroke-width: 4px;
          paint-order: stroke; text-anchor: middle; }
  .number text { font-size: 18px; font-weight: 700; text-anchor: middle; }
  .number circle { stroke-width: 2; }
  .number.by-white circle { fill: var(--piece-white); stroke: var(--piece-white-line); }
  .number.by-white text { fill: var(--piece-black); }
  .number.by-black circle { fill: var(--piece-black); stroke: var(--piece-black-line); }
  .number.by-black text { fill: var(--piece-white); }
  .rank { pointer-events: auto; cursor: pointer; outline: none; }
  .rank rect { fill: var(--panel); stroke: var(--line); stroke-width: 2; }
  .rank.first rect { stroke: var(--engine); stroke-width: 3; }
  .rank.pointed rect { fill: color-mix(in srgb, var(--engine) 35%, var(--panel)); }
  .rank text { font-size: 18px; font-weight: 700; fill: var(--ink); text-anchor: middle; }
  .note { opacity: 0.85; }
  .note.drawing { opacity: 0.55; }
  .note-halo { fill: none; stroke: var(--board-bg); stroke-width: 14; stroke-linecap: round; }
  .note-ring { fill: none; stroke: var(--note); stroke-width: 7; }
  .note-line { stroke: var(--note); stroke-width: 9; stroke-linecap: round; }
  .note-head { fill: var(--note); stroke: var(--board-bg); stroke-width: 3; paint-order: stroke; }
</style>
