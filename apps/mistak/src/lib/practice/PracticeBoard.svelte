<script lang="ts" module>
  /** The board's box in one column: the window's width for the board, then the reserve and the stack's line under it. */
  export const ONE_COLUMN_HEIGHT = "calc(100vw + 5.25rem)";
</script>

<script lang="ts">
  // Practice's board (docs/design/34-tak-site.md, "Practice against Takumi"): the review's board (ReviewBoard.svelte)
  // with the last move's outline, the player's notes and the line of the stack pointed at, no engine's marks, and the
  // player's reserve under it. A click off the board puts the piece chosen or the stack in hand back, as Escape does.
  import type { BoardNote } from "@abstractclass/review/notes.ts";
  import type { Player } from "../board/position.ts";
  import type { TakInput } from "../board/takInput.svelte.ts";
  import ReviewBoard from "../review/ReviewBoard.svelte";
  import type { Played, Position } from "../review/tak.ts";
  import Reserve from "./Reserve.svelte";

  interface Props {
    position: Position;
    last: Played | null; // the move that led to the position
    input: TakInput;
    inputOn: boolean; // the board takes the player's move
    player: Player;
    notes: BoardNote[];
    onnotes: (notes: BoardNote[]) => void;
  }
  let { position, last, input, inputOn, player, notes, onnotes }: Props = $props();
  const nothing = () => {};

  // Before the board's own handlers (capture): the board draws a square's pieces anew at a click, so a piece clicked may
  // have left the page by the time the click has reached the window.
  function onclick(ev: MouseEvent) {
    if (ev.target instanceof Element && !ev.target.closest("[data-square], [data-reserve]")) input.reset();
  }
</script>

<svelte:window onclickcapture={onclick} />

<ReviewBoard {position} {last} earlier={[]} candidates={[]} pointed={null} line={null} lineShape="circle" preview={null}
             previewPlayer={0} marks={[]} layers={{ candidates: false, marks: false }} {input} {inputOn} areaMap={null}
             areaOf={null} walls={null} {notes} {onnotes} oncandidate={nothing} oncandidateclick={nothing} onpointat={nothing}>
  {#snippet reserve()}<Reserve {input} on={inputOn} {player} reserves={position.reserves} ply={position.ply} />{/snippet}
</ReviewBoard>
