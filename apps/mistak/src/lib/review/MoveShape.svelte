<!-- A move's shape in the variations and the engine's line (the view's game interface, `Shape`), in its mover's
     colours (design 34, "The review"): a placement is its piece (a flat, a wall or a capstone), and a stack move an
     arrow in its direction. Hollow when the move is in the tree already. The engine's line shows its moves in order,
     with no numbers, as the board numbers them. Each player's first move places the other player's flat: its shape is
     still the mover's, as the shape tells who moves. -->
<script lang="ts">
  import type { ShapeProps } from "@abstractclass/review/game.ts";
  import { moveParts } from "../board/lines.ts";
  import { pieceShape } from "../board/pieces.ts";

  let { move, player, hollow, class: cls }: ShapeProps<string> = $props();
  // The board's size does not change a move's parts but its edge: a 8x8 board holds every move's name
  const parts = $derived(move ? moveParts(8, move) : null);
  const ROTATE = { "+": 0, ">": 90, "-": 180, "<": 270 } as const;
</script>

<span class={["relative inline-flex flex-none items-center", cls]}>
  {#if parts?.kind === "place"}
    {@const [tag, attributes] = pieceShape({ player: player ? 2 : 1, kind: parts.piece }, 0, 0)}
    <svg class="size-[1.05em] flex-none overflow-visible" viewBox="-30 -30 60 60" aria-hidden="true">
      <svelte:element this={tag} {...attributes} class={["shape", player ? "black" : "white", { hollow }]} />
    </svg>
  {:else if parts}
    <svg class="size-[1.05em] flex-none overflow-visible" viewBox="-30 -30 60 60" aria-hidden="true">
      <polygon points="-6,25 6,25 6,-5 16,-5 0,-25 -16,-5 -6,-5" transform="rotate({ROTATE[parts.direction]})"
               class={["shape", player ? "black" : "white", { hollow }]} stroke-linejoin="round" />
    </svg>
  {/if}
</span>

<style>
  .shape { stroke-width: 5; }
  .white { fill: var(--piece-white); stroke: var(--piece-white-line); }
  .black { fill: var(--piece-black); stroke: var(--piece-black-line); }
  .hollow { fill: none; }
</style>
