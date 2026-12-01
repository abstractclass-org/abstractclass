<!-- A move's shape in the variations and the engine's line (the view's game interface, `Shape`), in its mover's
     colours (design 34, "The review"): a placement is its piece (a flat, a wall or a capstone), and a stack move an
     arrow in its direction (lines.ts, SYMBOL_ARROW). Hollow when the move is in the tree already. The engine's line
     shows its moves in order, with no numbers, as the board numbers them. Each player's first move places the other
     player's flat: its shape is still the mover's, as the shape tells who moves. -->
<script lang="ts">
  import type { ShapeProps } from "@abstractclass/review/game.ts";
  import { moveParts, symbolArrow } from "../board/lines.ts";
  import { pieceShape } from "../board/pieces.ts";

  let { move, player, hollow, class: cls }: ShapeProps<string> = $props();
  // The board's size does not change a move's parts but its edge: a 8x8 board holds every move's name
  const parts = $derived(move ? moveParts(8, move) : null);
  const ROTATE = { "+": 0, ">": 90, "-": 180, "<": 270 } as const;
  const ARROW = symbolArrow();
</script>

<span class={["relative inline-flex flex-none items-center", cls]}>
  {#if parts?.kind === "place"}
    {@const [tag, attributes] = pieceShape({ player: player ? 2 : 1, kind: parts.piece }, 0, 0)}
    <svg class="size-[1.05em] flex-none overflow-visible" viewBox="-30 -30 60 60" aria-hidden="true">
      <svelte:element this={tag} {...attributes} class={["shape", player ? "black" : "white", { hollow }]} />
    </svg>
  {:else if parts}
    <svg class="size-[1.05em] flex-none overflow-visible" viewBox="-30 -30 60 60" aria-hidden="true">
      <polygon points={ARROW} transform="rotate({ROTATE[parts.direction]})"
               class={["shape", player ? "black" : "white", { hollow }]} />
    </svg>
  {/if}
</span>

<style>
  /* One outline round each shape: the stroke under the fill, so that only its outer half shows and no line cuts into
     the shape where the arrow's head meets its shaft. A border only where the fill alone is under 3:1 against the
     row (app.css, --shape-white-edge and --shape-black-edge). Elsewhere the edge is the fill's own colour, so that a
     shape with no border is as large as one with a border: 4 more all round. A hollow shape is its outline alone, in
     the colour that stands out from the row (--shape-white-hollow and --shape-black-hollow). */
  .shape { stroke-width: 8; paint-order: stroke; stroke-linejoin: round; }
  .white { fill: var(--piece-white); stroke: var(--shape-white-edge); }
  .black { fill: var(--piece-black); stroke: var(--shape-black-edge); }
  .white.hollow { fill: none; stroke: var(--shape-white-hollow); stroke-width: 5; }
  .black.hollow { fill: none; stroke: var(--shape-black-hollow); stroke-width: 5; }
</style>
