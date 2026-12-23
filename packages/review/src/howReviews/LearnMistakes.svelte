<script lang="ts">
  // The section "Learn from mistakes" of the sites' pages "How a review works" (Hedge School's design 35): what the mode
  // takes as a mistake (learn.ts, momentsOf), its hints (learn.svelte.ts), the verdict and its two looks (learn.ts,
  // judgeTry). `view` is the site's view of its game (game.ts). Its switch `noLearn` keeps the mode's buttons out of the
  // Report, and this section off the page. The words and the hints are the view's too, so that they follow the mode.
  // Text that a player follows: strict Simplified Technical English. The names in quotes are the buttons' (learnText.ts).
  import { LABEL_VISITS } from "@abstractclass/analysis/cache.ts";
  import { GOOD_WIN } from "@abstractclass/analysis/labels.ts";
  import { FIRST_LOOK_SECONDS, MOMENT_LABELS, SECOND_LOOK_SECONDS } from "@abstractclass/analysis/learn.ts";
  import { LABEL_TEXT } from "@abstractclass/analysis/model.ts";
  import { PLAYER_NAME, WHOLE, type ViewGame, type ViewTypes } from "../game.ts";
  import { wholePct } from "./format.ts";
  interface Props {
    view: Pick<ViewGame<ViewTypes>, "noLearn" | "oneMoveATurn" | "words" | "players"> & { map?: unknown; startOf?: unknown };
  }
  let { view }: Props = $props();
  const move = $derived(view.words.move), unit = $derived(view.oneMoveATurn ? move : "turn"); // what a try is
  const names = $derived(view.players ?? PLAYER_NAME);
  const labels = MOMENT_LABELS.map(l => LABEL_TEXT[l]).join(" or ");
</script>

{#if !view.noLearn}
  <h2>Learn from mistakes</h2>
  <p>The report has a button for each player: "Learn from {names[0]}'s mistakes" and "Learn from {names[1]}'s mistakes".
    The buttons work when the review is done. The page then shows you the position before each mistake, and you look for a
    better {unit}. The idea comes from "Learn from your mistakes" on Lichess.</p>
  <ul>
    <li><strong>A mistake</strong> is a {unit} with the quality label {labels}. The mistakes come in the order of the
      game.
      {#if !view.words.pass}A turn with a pass does not count, because the player's clock ran out.{/if}
      {#if !view.oneMoveATurn}If you set "Review by" to {view.words.Move}, a mistake is one {move}, and you look for a
        better {move}.{/if}</li>
    {#if view.map || view.startOf}
      <li><strong>The hints:</strong>
        {#if view.map}"Hint" shows an area map. Its minus signs show where the game's {unit} lost area.{/if}
        {#if view.startOf}"{view.map ? "Next hint" : "Hint"}" puts a ring on the board where the engine's best {unit} starts.
          {#if !view.oneMoveATurn}If one {move} of the game's turn is already right, the ring shows where the other {move}
            starts.{/if}
          {#if view.map}If the page has no map to show, or the map has no minus signs, the ring is the only hint.{/if}
        {/if}
        "Show the solution" plays the engine's best {unit}.</li>
    {/if}
    <li><strong>When the page accepts your {unit}:</strong> the {unit} must have the quality label {LABEL_TEXT.good} or
      better. Such a {unit} loses {wholePct(GOOD_WIN)} of win chance or less, or it is the engine's best {unit}. So more
      than one {unit} can be right. The page always refuses the {unit} from the game.</li>
    <li><strong>Why a refusal takes longer:</strong> the engine searches the position after your {unit}. After
      {FIRST_LOOK_SECONDS} seconds of search, the page can accept the {unit}, but it cannot refuse the {unit} yet. The page
      refuses a {unit} only at the review's depth, or after {SECOND_LOOK_SECONDS} seconds of search. A wrong refusal teaches you something
      false, so the engine searches longer before the page refuses. If the search is at the review's depth before
      {FIRST_LOOK_SECONDS} seconds, the answer comes at once. Each answer from a search needs
      {WHOLE.format(LABEL_VISITS)} visits or more, so a slow device can take longer.</li>
    <li><strong>The engine can be wrong:</strong> each search can have an error. So the page can refuse a good {unit}, or
      accept a {unit} that is not good. A deeper search can later change the quality label of a {unit}.</li>
  </ul>
{/if}
