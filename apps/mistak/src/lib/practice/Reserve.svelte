<script lang="ts">
  // The player's reserve under Practice's board (docs/design/34-tak-site.md, "Practice against Takumi"): each piece drawn
  // as on the board, with the number left. A click chooses the piece for the next placement, and a second click on the
  // chosen flat stands it up as a wall (board/input.ts, clickReserve). With no piece chosen, the flat shows as chosen,
  // since a click on an empty square places it (defaultPiece). The flat and the wall are the same stones, so they have
  // one number. In the first two plies each player places one of the opponent's flats: the flat is the opponent's,
  // and the wall and the capstone are off. While the bot moves, the pieces keep their colours, so that nothing
  // flickers, and no piece shows as chosen.
  import { placeable } from "../board/input.ts";
  import type { Reserve } from "../board/described.ts";
  import { pieceShape } from "../board/pieces.ts";
  import { PLAYER_NAMES, type Player } from "../board/position.ts";
  import type { TakInput } from "../board/takInput.svelte.ts";
  import type { StoneKind } from "../game/tps.ts";
  import { opens } from "./status.ts";

  interface Props {
    input: TakInput;
    on: boolean; // the board takes the player's move
    player: Player;
    reserves: readonly [Reserve, Reserve];
    ply: number; // the plies played before the position on the board
  }
  let { input, on, player, reserves, ply }: Props = $props();

  const NAMES: Record<StoneKind, string> = { flat: "Flat", wall: "Wall", capstone: "Capstone" };
  const opening = $derived(opens(ply));
  const chosen = $derived(on ? input.reserveChosen : null);
  const PIECES = ["flat", "wall", "capstone"] as const;
  const ownerOf = (piece: StoneKind): Player => (opening && piece === "flat" ? (1 - player) as Player : player);
  const left = (piece: StoneKind) => {
    const reserve = reserves[ownerOf(piece)];
    return piece === "capstone" ? reserve.capstones : reserve.stones;
  };
  let pointer = ""; // the type of the last pointer pressed here: a click is "touch" when a finger made it
</script>

<div class="flex justify-center gap-2" role="group" aria-label="The piece to place" data-reserve
     onpointerdown={ev => (pointer = ev.pointerType)}>
  {#each PIECES as piece (piece)}
    {@const owner = ownerOf(piece)}
    {@const none = !left(piece) || (opening && piece !== "flat")}
    {@const [tag, attributes] = pieceShape({ player: owner ? 2 : 1, kind: piece }, 32, 32)}
    <button type="button" disabled={!on || none || !input.legal || !placeable(input.legal, piece)}
            class={["flex h-11 min-w-0 max-w-28 flex-1 items-center justify-center gap-1.5 rounded-md border bg-panel px-2 @min-[44rem]:w-24",
                    chosen === piece ? "border-accent ring-2 ring-accent" : "border-line", !none && "disabled:opacity-100"]}
            aria-pressed={chosen === piece} title={NAMES[piece]}
            aria-label="{opening && piece === 'flat' ? `${PLAYER_NAMES[owner]}'s flat` : NAMES[piece]}, {left(piece)} left"
            onclick={() => input.clickReserve(piece, pointer === "touch")}>
      <svg class="size-9 shrink-0" viewBox="0 0 64 64" aria-hidden="true">
        <svelte:element this={tag} {...attributes} class={["piece", owner ? "black" : "white"]} />
      </svg>
      <span class="font-semibold tabular-nums">{left(piece)}</span>
    </button>
  {/each}
</div>

<style>
  .piece { stroke-width: 1.5px; vector-effect: non-scaling-stroke; }
  .white { fill: var(--piece-white); stroke: var(--piece-white-line); }
  .black { fill: var(--piece-black); stroke: var(--piece-black-line); }
</style>
