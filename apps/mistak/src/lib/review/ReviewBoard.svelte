<script lang="ts">
  // Tak's board in the review (design 34, "The review"): the view's board (@abstractclass/review/game.ts, BoardProps)
  // as Mistak's board takes it (board/Board.svelte), with the review's marks over its squares (board/lines.ts): the
  // squares of the move that led to the position, the candidates' ranks, the engine's line or a pinned candidate's,
  // the quality labels and the player's notes. Under the board: the pieces to choose for a placement, and the whole
  // stack of the square pointed at, as the board's lab shows them. A click on a square keeps its stack's line after the
  // mouse leaves, as a tap does. The board's keys (F, S or W, C, and 1 to 8) go to the input before the view's.
  // Practice's board is this board with its reserve in place of the pieces' buttons (practice/PracticeBoard.svelte).
  import type { Snippet } from "svelte";
  import { arrowPath, NOTE_ARROW } from "@abstractclass/review/arrow.ts";
  import type { BoardProps } from "@abstractclass/review/game.ts";
  import LabelMark from "@abstractclass/review/LabelMark.svelte";
  import { BRUSH_KEYS, brushFor, drawnNote, sameEndpoints, toggleNote, type BoardNote } from "@abstractclass/review/notes.ts";
  import Board from "../board/Board.svelte";
  import { PIECES, placeable } from "../board/input.ts";
  import { warningTriangle } from "@abstractclass/review/warningTriangle.ts";
  import { centre, endOf, LINE_ARROW, lineDrawing, moveParts, NUMBER_DISC, NUMBER_TRIANGLE, rankPlaces, slotPlace,
           touched, trianglePlace } from "../board/lines.ts";
  import { drawStack } from "../board/pieces.ts";
  import { placeOf, squareName, stackLine } from "../board/squares.ts";
  import type { Stone } from "../game/tps.ts";
  import type { Tak } from "./tak.ts";

  // `image`: the board alone, as wide as its box, for the image of a line (takImage.ts). `reserve`: Practice's reserve,
  // in the place of the pieces' buttons.
  let { position, last, candidates, pointed, line, lineShape, preview, previewPlayer, marks, layers, input, inputOn, notes,
        onnotes, oncandidate, oncandidateclick, oncandidatedblclick, image = false, reserve }:
    BoardProps<Tak> & { image?: boolean; reserve?: Snippet } = $props();

  const size = $derived(position.size);
  const uid = $props.id();
  let square = $state<number | null>(null); // the square pointed at, for the stack's line and the count keys

  const shown = $derived(inputOn ? input.shown(position) : { position, lifted: null });
  const at = (s: number) => centre(size, s, false);
  const corner = (s: number) => { const { column, row } = placeOf(size, s, false); return [column * 100, row * 100]; };

  // The move that led to the position: an outline on each square that it touched.
  const lastSquares = $derived(last?.edge ? touched(moveParts(size, last.edge)) : []);
  // The candidates' ranks at the square where each move ends, side by side where several end on one square. While a
  // line shows, the rank pointed at stays under the pointer, so that leaving it ends the line (lines.ts, rankPlaces).
  const ranks = $derived(layers.candidates ? rankPlaces(size, candidates, !!line, pointed) : []);
  const drawnLine = $derived(line ? lineDrawing(size, position.squares, position.count, line.map(l =>
    ({ name: l.move, player: l.player, after: l.step?.squares }))) : []);
  // The move shown faintly (the candidate pointed at, or the move that → plays at a fork), where no line shows.
  const ghost = $derived(preview && !line ? lineDrawing(size, position.squares, position.count,
    [{ name: preview, player: previewPlayer }])[0] : null);
  // The quality labels, at the square where the move that led to the position ends.
  const labels = $derived(layers.marks && last?.edge ? marks.map(m => ({ ...m, end: endOf(moveParts(size, m.move)) })) : []);

  // The player's notes: the right button, from the square under the pointer to the square where it lets go, as on
  // Hedge School's board and Lichess's. The left button clears them (chessground's eraseOnClick), and goes on to the
  // board: a click that clears the notes also plays.
  let sketch = $state.raw<{ from: number; to: number; brush: BoardNote["brush"] } | null>(null);
  const point = (s: number): [number, number] => [s % size, Math.floor(s / size)];
  const squareOfPoint = (p: readonly [number, number]) => p[1] * size + p[0];
  const shownNotes = $derived([...notes, ...(sketch ? [drawnNote(point(sketch.from), point(sketch.to), sketch.brush)] : [])]);
  function onpointerdown(ev: PointerEvent) {
    if (!onnotes) return;
    if (ev.button === 0 && notes.length) onnotes([]);
    if (ev.button !== 2 || square === null) return;
    sketch = { from: square, to: square, brush: brushFor(ev, BRUSH_KEYS) };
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
  // No menu of the browser: the right button is the notes', also while a preview leaves `onnotes` out for a moment.
  function oncontextmenu(ev: MouseEvent) {
    ev.preventDefault();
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
      <g class={["ghost-arrow", ghost.player ? "by-black" : "by-white"]}>
        <path class="arrow" d={arrowPath(at(ghost.from), at(ghost.path.at(-1)!), LINE_ARROW, { roundTail: true })} />
      </g>
    {/if}
  {/if}

  <!-- The line: first the cover of each square whose stack an earlier move of the line moved away, under all of the
       line's marks, so that it hides no earlier move's arrow. Then each placement's piece on top of its stack, each
       stack move's arrow with the pieces that it drops on each square, and each move's number in its player's colour
       at its square's corner: in a disc, or in a warning triangle where the line is the threat (Hedge School's design
       31), its outline first and its rounded fill over it. -->
  {#each drawnLine as l (l.n)}
    {#if l.kind === "place" && l.covers}
      {@const [x, y] = corner(l.at)}
      <rect class="cover" x={x + 3} y={y + 3} width="94" height="94" rx="4" />
    {/if}
  {/each}
  {#each drawnLine as l (l.n)}
    {#if l.kind === "place"}
      {@const [x, y] = corner(l.at)}
      {@const shape = topShape(l.stack)}
      {#if shape}<g class="line-piece" transform="translate({x} {y})">
        <svelte:element this={shape.shape[0]} {...shape.shape[1]} class={["piece", stoneClass(l.stack.at(-1)!)]} />
      </g>{/if}
    {:else}
      <g class={["line-arrow", l.player ? "by-black" : "by-white"]}>
        <path class="arrow" d={arrowPath(at(l.from), at(l.path.at(-1)!), LINE_ARROW, { roundTail: true })} />
      </g>
      {#if l.drops.length > 1}
        {#each l.path as s, k (s)}
          {@const [x, y] = corner(s)}
          <text class="drop" x={x + 82} y={y + 94}>{l.drops[k]}</text>
        {/each}
      {/if}
    {/if}
    {@const [x, y] = corner(l.kind === "place" ? l.at : l.from)}
    {@const [dx, dy] = lineShape === "triangle" ? trianglePlace(l.slot) : slotPlace(l.slot)}
    <g class={["number", l.player ? "by-black" : "by-white"]} style:font-size="{NUMBER_DISC.text}px">
      {#if lineShape === "triangle"}
        {@const points = warningTriangle(x + dx, y + dy, NUMBER_TRIANGLE.r)}
        <polygon class="triangle-outline" {points} stroke-width={NUMBER_TRIANGLE.round + 2 * NUMBER_TRIANGLE.outline} />
        <polygon class="triangle" {points} stroke-width={NUMBER_TRIANGLE.round} />
      {:else}
        <circle cx={x + dx} cy={y + dy} r={NUMBER_DISC.radius} />
      {/if}
      <text x={x + dx} y={y + dy + 4.5}>{l.n}</text>
    </g>
  {/each}

  <!-- The candidates' ranks: a small badge at the square's top right corner, 20 by 17 in a square of 100, so that the
       board's pieces stay in front. The pointer and a click take a larger room round it. -->
  {#each ranks as c (c.move)}
    {@const [x, y] = corner(c.end)}
    {@const cx = x + 85 - c.slot * 24}
    <g class={["rank", { pointed: pointed === c.move, first: c.rank === 1 }]} role="button" tabindex="-1"
       aria-label="{c.rank}: {c.move}" onpointerenter={() => oncandidate(c.move)}
       onpointerleave={() => oncandidate(null)} onclick={() => oncandidateclick(c.move)}
       ondblclick={() => oncandidatedblclick?.(c.move)} onkeydown={() => {}}>
      <title>{c.move}{c.note ? `: ${c.note}` : ""}</title>
      <rect class="hit" x={cx - 12} y={y} width="24" height="26" />
      <rect x={cx - 10} y={y + 4} width="20" height="17" rx="4" /><text x={cx} y={y + 17}>{c.rank}</text>
    </g>
  {/each}

  {#each labels as b, i (i)}
    {@const [x, y] = corner(b.end)}
    <g role="img" aria-label={b.note}><title>{b.note}</title>
      <circle cx={x + 86} cy={y + 14} r="17" style:fill="var(--{b.label}-fill)" filter="url(#{uid}-shadow)" />
      <LabelMark label={b.label} transform="translate({x + 69} {y - 3}) scale({34 / 24})" />
    </g>
  {/each}

  <!-- The player's notes, and the one being drawn, as Lichess and chess.com draw theirs: a thick arrow from one
       square's centre to the other's with a large head (@abstractclass/review/arrow.ts), and a ring inside a
       square, in the brush's colour, which lets the pieces show through. -->
  {#each shownNotes as n, i (i)}
    <g class={["note", { drawing: !!sketch && i === shownNotes.length - 1 }]} style:--note="var(--note-{n.brush})">
      {#if n.to}
        <path class="note-arrow" d={arrowPath(at(squareOfPoint(n.at)), at(squareOfPoint(n.to)), NOTE_ARROW)} />
      {:else}
        {@const [cx, cy] = at(squareOfPoint(n.at))}
        <circle class="note-ring" {cx} {cy} r="44" />
      {/if}
    </g>
  {/each}
{/snippet}

{#if image}
  <div data-board-image><Board {position} overlay={drawn} balanced /></div>
{:else}

<div class="flex size-full min-h-0 flex-col">
  <div class="relative min-h-0 flex-1" role="presentation" onpointerdowncapture={onpointerdown}
       onpointerupcapture={onpointerup} oncontextmenucapture={oncontextmenu}
       onpointerleave={() => { sketch = null; }}>
    <Board position={shown.position} fill {onpoint} lifted={shown.lifted}
           onsquare={inputOn ? input.clickSquare : undefined}
           targets={inputOn ? input.targets : []} chosen={inputOn ? (input.pending?.from ?? null) : null}
           overlay={drawn} />
  </div>
  <!-- The pieces to choose for a placement, while the board takes moves, and the stack of the square pointed at. The
       row keeps its height, so that the board does not move. A screen reader has the square's own words. -->
  {#if reserve}
    <!-- Practice's row: the reserve under the board's middle with the stack's line right of it, or where the board is
         narrow, the line under the reserve. Either way the line is one line, and cuts its text. -->
    <div class="@container shrink-0">
      <div class="grid grid-cols-1 gap-y-1 pt-1 @min-[44rem]:grid-cols-[1fr_auto_1fr] @min-[44rem]:items-center @min-[44rem]:gap-x-3">
        <div class="@min-[44rem]:col-start-2">{@render reserve()}</div>
        {@render stackOf("h-5 leading-5 truncate text-center @min-[44rem]:text-left")}
      </div>
    </div>
  {:else}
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
    {@render stackOf("flex-1")}
  </div>
  {/if}
</div>
{/if}

{#snippet stackOf(form: string)}
  <span class="min-w-0 font-mono text-xs text-muted {form}" aria-hidden="true" data-stack-line>
    {square !== null ? `${squareName(size, square)}: ${stackLine(size, square, shown.position.squares[square] ?? [])}` : ""}
  </span>
{/snippet}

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
  /* Each arrow in its player's colour, the faint arrow too, as one path (@abstractclass/review/arrow.ts, arrowPath),
     with one outline in the piece's line colour round it: the stroke under the fill, 2 outside it all round, so that
     White's pale arrow shows on the light board and no line crosses the arrow between its head and its shaft */
  .arrow { stroke-width: 4; paint-order: stroke; stroke-linejoin: round; }
  .by-white .arrow { fill: var(--piece-white); stroke: var(--piece-white-line); }
  .by-black .arrow { fill: var(--piece-black); stroke: var(--piece-black-line); }
  /* The theme's text colour, as the page's text: light on the dark theme's board and badges, dark on the light one's */
  .drop { font-size: 20px; font-weight: 700; fill: var(--text); stroke: var(--board-bg); stroke-width: 4px;
          paint-order: stroke; text-anchor: middle; }
  /* A line's number: a disc as wide as a rank's badge, its number as high and as heavy (lines.ts, NUMBER_DISC) */
  .number text { font-weight: 600; text-anchor: middle; }
  .number circle { stroke-width: 1.5; }
  .number.by-white circle { fill: var(--piece-white); stroke: var(--piece-white-line); }
  .number.by-white text { fill: var(--piece-black); }
  .number.by-black circle { fill: var(--piece-black); stroke: var(--piece-black-line); }
  .number.by-black text { fill: var(--piece-white); }
  /* The threat's triangle (lines.ts, NUMBER_TRIANGLE): its corners rounded, and an outline as the disc's */
  .number polygon { stroke-linejoin: round; }
  .number.by-white .triangle-outline { fill: var(--piece-white-line); stroke: var(--piece-white-line); }
  .number.by-white .triangle { fill: var(--piece-white); stroke: var(--piece-white); }
  .number.by-black .triangle-outline { fill: var(--piece-black-line); stroke: var(--piece-black-line); }
  .number.by-black .triangle { fill: var(--piece-black); stroke: var(--piece-black); }
  .rank { pointer-events: auto; cursor: pointer; outline: none; }
  .rank rect.hit { fill: transparent; stroke: none; }
  .rank rect:not(.hit) { fill: color-mix(in srgb, var(--panel) 85%, transparent); stroke: var(--border); stroke-width: 1.5; }
  .rank.first rect:not(.hit) { stroke: var(--engine); stroke-width: 2; }
  .rank.pointed rect:not(.hit) { fill: color-mix(in srgb, var(--engine) 35%, var(--panel)); }
  .rank text { font-size: 13px; font-weight: 600; fill: var(--text); text-anchor: middle; pointer-events: none; }
  .note { opacity: 0.7; }
  .note.drawing { opacity: 0.45; }
  .note-ring { fill: none; stroke: var(--note); stroke-width: 7; }
  .note-arrow { fill: var(--note); }
</style>
