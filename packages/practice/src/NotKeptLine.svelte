<script lang="ts">
  // A practice game that the browser did not keep in Your games after a fault (PracticePage, notKept): why, then the
  // line that helps (@abstractclass/analysis/games.ts, keepHelp). The page shows it at the game's end (GameEnd) and on
  // the settings card (PracticeNotice), until the next game. When the tab's memory holds the game, the line that says
  // until when the player can review it comes next (TabOnlyLine, `told`). Text that a player follows: strict
  // Simplified Technical English. Its red is site.css's error text.
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import { keepHelp, type NotKept } from "@abstractclass/analysis/games.ts";

  let { why }: { why: NotKept | null } = $props();
</script>

{#if why}
  <p class="mt-3 text-sm text-error" role="alert"><AlertText line="Your last game is not in Your games. {why.message}" /></p>
  <p class="mt-1 mb-2 text-sm">{keepHelp(why)}</p>
{/if}
