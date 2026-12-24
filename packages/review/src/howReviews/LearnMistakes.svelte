<script lang="ts">
  // The section "Learn from mistakes" of the sites' pages "How a review works" (Hedge School's design 35): what the mode
  // takes as a mistake (learn.ts, momentsOf), its hints (learn.svelte.ts), the verdict and its two looks (learn.ts,
  // judgeTry). `game` is the site's facts of its game (game.ts, GameFacts), with no board. Its switch `noLearn` keeps the
  // mode's buttons out of the Report, and this section off the page. The words and the hints are the view's too.
  // The text is strict Simplified Technical English, as the card's. The names in quotes are the buttons' (learnText.ts).
  import { GOOD_WIN } from "@abstractclass/analysis/labels.ts";
  import { FIRST_LOOK_SECONDS, MOMENT_LABELS, SECOND_LOOK_SECONDS } from "@abstractclass/analysis/learn.ts";
  import { LABEL_TEXT } from "@abstractclass/analysis/model.ts";
  import { PLAYER_NAME, type GameFacts } from "../game.ts";
  import { openLearnText } from "../learnText.ts";
  import { wholePct } from "./format.ts";
  interface Props { game: GameFacts }
  let { game }: Props = $props();
  const move = $derived(game.words.move), unit = $derived(game.oneMoveATurn ? move : "turn"); // what a try is
  const names = $derived(game.players ?? PLAYER_NAME);
  const labels = MOMENT_LABELS.map(l => LABEL_TEXT[l]).join(" or ");
</script>

{#if !game.noLearn}
  <h2>Learn from mistakes</h2>
  <p>The report has a button for each player: "{openLearnText(names[0])}" and "{openLearnText(names[1])}".
    The buttons work when the review is done. The page then shows you the position before each mistake, and you look for a
    better {unit}.</p>
  <ul>
    <li><strong>A mistake</strong> is a {unit} with the quality label {labels}. The mistakes come in the order of the
      game.
      {#if !game.words.pass}A turn with a pass does not count, because the player's clock ran out.{/if}
      {#if !game.oneMoveATurn}If you set "Review by" to {game.words.Move}, a mistake is one {move}, and you look for a
        better {move}.{/if}</li>
    <li>
      {#if game.hints.map || game.hints.kindOf || game.hints.startOf}<strong>The hints:</strong>{/if}
      {#if game.hints.map}"Hint" shows an area map. Its minus signs show where the game's {unit} lost area.{/if}
      {#if game.hints.kindOf}"{game.hints.map ? "Next hint" : "Hint"}" tells you in words which kind of {move}
        {game.oneMoveATurn ? `the engine's best ${move} is` : "starts the engine's best turn"}.{/if}
      {#if game.hints.startOf}"{game.hints.map || game.hints.kindOf ? "Next hint" : "Hint"}" puts a ring on the board where the engine's best
        {unit} starts.
        {#if !game.oneMoveATurn}If one {move} of the game's turn is already right, {game.hints.kindOf
          ? `the hints are about the other ${move}` : `the ring shows where the other ${move} starts`}.{/if}
        {#if game.hints.map && !game.hints.kindOf}If the page has no map to show, or the map has no minus signs, the ring is the only hint.{/if}
      {/if}
      "Show the solution" plays the engine's best {unit}.</li>
    <li><strong>When the page accepts your {unit}:</strong> the {unit} must have the quality label {LABEL_TEXT.good} or
      better. Such a {unit} loses {wholePct(GOOD_WIN)} of win chance or less, or it is the engine's best {unit}. The
      page always refuses the {unit} from the game.</li>
    <li><strong>Why a refusal can take longer:</strong> for most {unit}s, the engine searches the position after your
      {unit}. After {FIRST_LOOK_SECONDS} seconds of search, the page can accept the {unit}, but it cannot refuse the {unit}
      yet. The page refuses a {unit} only at the review's depth, or after {SECOND_LOOK_SECONDS} seconds of search. A wrong
      refusal teaches you something false, so the engine searches longer before the page refuses. On a fast computer, both
      answers take the same time. On a slow device, the answer can take longer.</li>
    <li><strong>The engine can be wrong:</strong> each search can have an error. So the page can refuse a good {unit}, or
      accept a {unit} that is not good. A deeper search can later change the quality label of a {unit}.</li>
  </ul>
{/if}
