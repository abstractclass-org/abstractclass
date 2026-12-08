<script lang="ts">
  // Tak's board (docs/design/34-tak-site.md, "The board"), drawn from a position: the squares with their files and ranks,
  // and each square's stack (pieces.ts). It has no rules: with `onsquare`, it tells the page of each click on a square
  // (a pointer's, or Enter or Space on the square with the focus), and the page's input (takInput.svelte.ts) decides
  // what it does. The right button is the player's notes' (the review's board), or with `onremove` the board editor's:
  // it takes the top piece off the square. The page gives the position as the
  // move begun shows it (the pieces dropped so far on their squares), the carried pieces (`lifted`: the board draws
  // them over their square, as PTN Ninja does), the squares that the next click can go to (`targets`) and the square
  // of the move begun (`chosen`). The board is one stop of the Tab key, and the arrow keys, Home and
  // End walk its squares as the screen shows them (squares.ts). Each square says its stack in words. The board tells
  // the page which square is pointed at, for the line with its whole stack (squares.ts, stackLine). A mouse's press
  // does not give a square the focus, so that a click leaves the arrow keys to the page (the review's steps through the
  // game): the keyboard comes to the board by the Tab key. With `fill`, the board fits the box that the page gives it
  // (the review's), else it is as wide as its box. The page draws over the squares with `overlay` (the review's
  // candidates, lines and notes, ReviewBoard.svelte), in the board's measures.
  import type { Snippet } from "svelte";
  import { drawStack, LIFT, overhang, raisedLine } from "./pieces.ts";
  import { PLAYER_NAMES, type BoardPosition } from "./position.ts";
  import { fileName, squareAt, squareByKey, squareWords } from "./squares.ts";

  interface Props {
    position: BoardPosition;
    turned?: boolean; // seen from Black's side
    /** The square under the mouse, else the one with the keyboard's focus or the last one tapped, else null. */
    onpoint?: (square: number | null) => void;
    /** A click on a square: `touch` when a finger made it. Without it, the board takes no click. */
    onsquare?: (square: number, touch: boolean) => void;
    /** A click with the right button on a square (the board editor's): the browser's menu does not open. A finger's
     *  long press opens no menu and removes nothing: the editor's Take off tool does that on a touch screen. */
    onremove?: (square: number) => void;
    targets?: readonly number[];
    /** The squares that the engine's reasons name (the board editor's, when no game reaches its position): a soft glow
     *  over each square, as Hedge School's board makes the reasons' edges glow and Cyanotype's their hexes. It is not
     *  the targets' mark (an outline and a dot), which says where the next click can go. */
    named?: readonly number[];
    chosen?: number | null;
    /** The carried pieces: the square that they are over, and how many of its top pieces they are. */
    lifted?: { at: number; count: number } | null;
    fill?: boolean;
    overlay?: Snippet;
    /** The same room right of the board as the rank numbers take on its left: the image of a line, which has no panel
     *  around the board. */
    balanced?: boolean;
  }
  let { position, turned = false, onpoint, onsquare, onremove, targets = [], named = [], chosen = null, lifted = null, fill = false,
        overlay, balanced = false }: Props =
    $props();
  const marked = $derived(new Set(targets));
  const glowing = $derived(new Set(named));

  const size = $derived(position.size);
  const side = $derived(size * 100);
  // The room of the files and the ranks, and their letters' size: a part of the board's side, so that they are as large
  // on a board of 8x8 as on one of 3x3. The room over the board is for the tallest pile of the row farthest away.
  const margin = $derived(side * 0.052), letter = $derived(side * 0.035);
  const room = $derived(overhang(size) + 2);
  const indexes = $derived(Array.from({ length: size }, (_, i) => i));

  // The board's box in pixels, 0 before the page has measured it, and a square's side: the drawing fits the box's width,
  // and with `fill` its height too
  let width = $state(0), height = $state(0);
  const right = $derived(balanced ? margin : 1); // the room right of the board
  const scale = $derived(Math.min(width / (side + margin + right), fill && height ? height / (side + margin + room) : Infinity));
  const pixels = $derived(width ? scale * 100 : 90);

  let walked = $state(0); // the square that the Tab key comes to
  const current = $derived(walked < size * size ? walked : 0);

  let hovered: number | null = null; // under the mouse
  let held: number | null = null; // with the focus, or tapped
  let pointer = ""; // the type of the last pointer pressed on a square: a click is "touch" when a finger made it
  function point(to: { hovered?: number | null; held?: number | null }) {
    ({ hovered = hovered, held = held } = to);
    onpoint?.(hovered ?? held);
  }

  function onkeydown(ev: KeyboardEvent & { currentTarget: SVGGElement }, square: number) {
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
    if (onsquare && (ev.key === "Enter" || ev.key === " ")) {
      onsquare(square, false);
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    const to = squareByKey(size, square, ev.key, turned);
    if (to === null) return;
    walked = to;
    ev.currentTarget.ownerSVGElement?.querySelector<SVGGElement>(`[data-square="${to}"]`)?.focus();
    // The page's own keys (the review's arrows walk the game) stay out of a key that the board takes.
    ev.preventDefault();
    ev.stopPropagation();
  }
</script>

<div role="presentation" class={{ fill }} bind:clientWidth={width} bind:clientHeight={height} onpointerleave={() => point({ hovered: null })}>
  <svg class="board" viewBox="{-margin} {-room} {side + margin + right} {side + margin + room}" role="grid"
       aria-label="Tak board, {size} by {size}, {PLAYER_NAMES[position.mover]} to move"
       style:--raised="{raisedLine(pixels)}px">
    <!-- The rows from the one farthest away: a pile can reach into the square behind it, and paints over it. -->
    {#each indexes as row (row)}
      <g role="row">
        {#each indexes as column (column)}
          {@const square = squareAt(size, column, row, turned)}
          {@const stack = position.squares[square]}
          {@const drawing = drawStack(stack, size, pixels)}
          {@const carried = lifted?.at === square ? lifted.count : 0}
          {@const firstLifted = drawing.shapes.length - carried}
          <g role="gridcell" tabindex={square === current ? 0 : -1} data-square={square}
             class={{ input: !!onsquare, target: marked.has(square), chosen: chosen === square }}
             aria-label={squareWords(size, square, stack.slice(0, stack.length - carried))
               + (chosen === square ? ", chosen" : "")
               + (carried ? `, ${carried} ${carried === 1 ? "piece" : "pieces"} carried over it` : "")
               + (marked.has(square) ? ", marked" : "")
               + (glowing.has(square) ? ", named by a reason" : "")}
             aria-selected={onsquare ? chosen === square : undefined}
             transform="translate({column * 100} {row * 100})"
             onkeydown={ev => onkeydown(ev, square)}
             onclick={() => onsquare?.(square, pointer === "touch")}
             oncontextmenu={ev => { if (onremove) { ev.preventDefault(); if (pointer !== "touch") onremove(square); } }}
             onpointerenter={ev => { if (ev.pointerType === "mouse") point({ hovered: square }); }}
             onpointerdown={ev => { pointer = ev.pointerType; point({ held: square }); }}
             onmousedown={ev => ev.preventDefault()}
             onfocus={() => { walked = square; point({ held: square }); }}
             onblur={() => { if (held === square) point({ held: null }); }}>
            <rect class="square" width="100" height="100" />
            {#if chosen === square}<rect class="chosen-fill" x="1" y="1" width="98" height="98" />{/if}
            <!-- Inside the square's lines and clear of the neighbours' (drawn later, 0.75 into this square), so that
                 the glow shows whole. The pieces stand on it. -->
            {#if glowing.has(square)}<rect class="named" x="2.5" y="2.5" width="95" height="95" rx="3" />{/if}
            {#each drawing.shapes as { shape: [tag, attributes], owner, part }, i (i)}
              {#if i < firstLifted}
                <svelte:element this={tag} {...attributes} class={["piece", part, owner ? "black" : "white"]} />
              {:else}
                <g class="lifted" transform="translate(0 {-LIFT})">
                  <svelte:element this={tag} {...attributes} class={["piece", part, owner ? "black" : "white"]} />
                </g>
              {/if}
            {/each}
            {#if drawing.count && !carried}
              {@const { text, x, y, size: font, on } = drawing.count}
              <text class={["count", on === null ? "on-square" : on ? "on-black" : "on-white"]} {x} {y} font-size={font}
                    text-anchor={on === null ? "start" : "middle"}>{text}</text>
            {/if}
            {#if marked.has(square)}<circle class="target-dot" cx="86" cy="86" r="7" />{/if}
            <rect class="focus" x="3" y="3" width="94" height="94" rx="4" />
          </g>
        {/each}
      </g>
    {/each}
    {#if overlay}<g class="overlay">{@render overlay()}</g>{/if}
    <g class="edge" aria-hidden="true" font-size={letter}>
      {#each indexes as i (i)}
        {@const file = turned ? size - 1 - i : i}
        <text x={i * 100 + 50} y={side + margin * 0.76} text-anchor="middle">{fileName(file)}</text>
        <text x={-margin / 2} y={i * 100 + 50 + letter * 0.35} text-anchor="middle">{turned ? i + 1 : size - i}</text>
      {/each}
    </g>
  </svg>
</div>

<style>
  /* The carried pieces over a tall pile of the row farthest away may reach past the board's top. */
  .board { display: block; width: 100%; height: auto; user-select: none; overflow: visible; }
  .fill { width: 100%; height: 100%; }
  .fill .board { height: 100%; }
  .overlay { pointer-events: none; }
  .square { fill: var(--board-bg); stroke: var(--board-line); stroke-width: 1.5; }
  [role="gridcell"]:focus { outline: none; }
  .focus { fill: none; stroke: none; pointer-events: none; }
  .input { cursor: pointer; }
  /* The move begun and the squares that the next click can go to: a colour and a mark, so that the colour is not the
     only sign. */
  .chosen-fill { fill: var(--accent); opacity: 0.22; pointer-events: none; }
  .target .square { stroke: var(--accent); stroke-width: 3; }
  .target-dot { fill: var(--accent); stroke: var(--board-bg); stroke-width: 2; pointer-events: none; }
  .named { fill: var(--accent); fill-opacity: 0.3; stroke: var(--accent); stroke-width: 3; stroke-opacity: 0.6;
           pointer-events: none; }
  .lifted { pointer-events: none; }
  [role="gridcell"]:focus-visible .focus { stroke: var(--accent); stroke-width: 5; }
  .piece { stroke-width: 1.25px; vector-effect: non-scaling-stroke; }
  .piece.raised { stroke-width: var(--raised); }
  .piece.pile { stroke-width: 0.9px; }
  .piece.bar { stroke-width: 0.6px; }
  .white { fill: var(--piece-white); stroke: var(--piece-white-line); }
  .black { fill: var(--piece-black); stroke: var(--piece-black-line); }
  /* The height, only while the square is pointed at with a mouse or has the keyboard's focus. */
  .count { display: none; font-weight: 700; pointer-events: none; }
  [role="gridcell"]:focus-visible .count { display: inline; }
  @media (hover: hover) { [role="gridcell"]:hover .count { display: inline; } }
  .on-square { fill: var(--text); }
  .on-white { fill: var(--piece-black); }
  .on-black { fill: var(--piece-white); }
  .edge text { fill: var(--muted); }
</style>
