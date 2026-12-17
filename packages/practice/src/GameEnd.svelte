<script lang="ts">
  // The buttons after a practice game's end: the game's review, and a new game (Hedge School's design 24). The Review
  // tab reviews games from the standard start: a set-up start's game opens on the Analysis board. A game that the
  // browser did not keep after a fault has the line that says why (NotKeptLine) under the buttons. A game that this
  // tab alone holds (the browser refused it, or a fault) has its review, and the line that says until when
  // (TabOnlyLine), after the fault's line. A game that nothing holds has only the new game.
  import type { NotKept } from "@abstractclass/analysis/games.ts";
  import type { TabOnly } from "@abstractclass/storage/db.ts";
  import TabOnlyLine from "@abstractclass/review/TabOnlyLine.svelte";
  import NotKeptLine from "./NotKeptLine.svelte";
  import { isSetUpStart, type PracticeRules } from "./practice.ts";

  interface Props {
    page: {
      game: { status: string; savedId: string | null; kept: { start?: string | null }; record(): string } | null;
      gameRules?: PracticeRules; // a game with board sizes: the empty board of each is a standard start
      notKept: NotKept | null; // why the browser did not keep the game, if it did not
      tabOnly: TabOnly | null; // why the browser did not keep the game, which this tab alone holds
      toSettings(): void;
    };
  }
  let { page }: Props = $props();
  const LINK = "btn-primary px-3 py-1 rounded text-sm no-underline";
</script>

{#if page.game?.status === "over"}
  {@const g = page.game}
  <div class="flex flex-wrap gap-2 mt-3">
    {#if g.savedId && isSetUpStart(page.gameRules, g.kept.start)}<a class={LINK}
        href="/analysis#{new URLSearchParams({ record: g.record(), via: 'practice' })}" data-sveltekit-reload>Analyze the game</a>
    {:else if g.savedId}<a class={LINK} href="/review#game={g.savedId}" data-sveltekit-reload>Review the game</a>{/if}
    <button type="button" class="text-sm" onclick={() => page.toSettings()}>New game</button>
  </div>
  <NotKeptLine why={page.notKept} />
  {#if page.tabOnly}
    <TabOnlyLine why={page.tabOnly} told={!!page.notKept} last={!!page.notKept}
                 class={page.notKept ? "mb-2" : "mt-3 mb-2"} />
  {/if}
{/if}
