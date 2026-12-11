<script lang="ts">
  // The buttons after a practice game's end: the game's review, and a new game (Hedge School's design 24). The Review
  // tab reviews games from the standard start: a set-up start's game opens on the Analysis board. A game that the
  // browser could not keep has only the new game.
  import { sizeOfStart, type PracticeRules } from "./practice.ts";

  interface Props {
    page: { game: { status: string; savedId: string | null; kept: { start?: string | null }; record(): string } | null; toSettings(): void };
    rules?: PracticeRules; // a game with board sizes: the empty board of each is a standard start
  }
  let { page, rules }: Props = $props();
  const LINK = "btn-primary px-3 py-1 rounded text-sm no-underline";
</script>

{#if page.game?.status === "over"}
  {@const g = page.game}
  <div class="flex flex-wrap gap-2 mt-3">
    {#if g.savedId && g.kept.start && !sizeOfStart(rules, g.kept.start)}<a class={LINK}
        href="/analysis#{new URLSearchParams({ record: g.record(), via: 'practice' })}" data-sveltekit-reload>Analyze the game</a>
    {:else if g.savedId}<a class={LINK} href="/review#game={g.savedId}" data-sveltekit-reload>Review the game</a>{/if}
    <button type="button" class="text-sm" onclick={() => page.toSettings()}>New game</button>
  </div>
{/if}
