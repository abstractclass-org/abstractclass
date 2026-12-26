<script lang="ts">
  // What a Practice page tells the player about a start or a game, in one of two places: on the settings card, or beside
  // the game in progress. The card gives each line that holds: the browser did not keep the last game after a fault
  // (NotKeptLine), this tab alone holds the last game (TabOnlyLine), the page could not make the last game, set it aside
  // or save its end (UNMADE_LINES), the page refused a start brought, the game aborted, the start of the next game, and
  // a kept game whose network the site no longer has. After a fault, the line of the game aborted does not show: the
  // fault's line says that the game is not in Your games. Beside a game, only the refusal shows, as the game in
  // progress goes on. The card's lines on the last game are in one box, which the page scrolls to when a side pressed
  // starts no game (PracticePage, linesAt).
  import type { NotKept } from "@abstractclass/analysis/games.ts";
  import type { TabOnly } from "@abstractclass/storage/db.ts";
  import TabOnlyLine from "@abstractclass/review/TabOnlyLine.svelte";
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import NotKeptLine from "./NotKeptLine.svelte";
  import { UNMADE_LINES, broughtLine, type Brought, type PracticeRules, type Unmade } from "./practice.ts";

  interface Props {
    page: {
      unmade: Unmade | null; notice: string; abortedId: string | null; brought: Brought | null; dropped: boolean;
      notKept: NotKept | null; // why the browser did not keep the last game, if it did not
      tabOnly: TabOnly | null; // why the browser did not keep the last game, which this tab alone holds
      linesAt: (element: HTMLElement) => () => void; // an attachment for the box of the lines on the last game
      gameRules?: PracticeRules; // a game with board sizes, for the line of a start brought
    };
    place: "card" | "game";
    words?: [one: string, many: string]; // the game's words for a move, in the same line
  }
  let { page, place, words = ["move", "moves"] }: Props = $props();
</script>

{#if place === "game"}
  {#if page.notice}<p class="mt-1 text-xs error-quote" role="alert"><AlertText line={page.notice} /></p>{/if}
{:else}
  {#if page.notKept || page.tabOnly || page.unmade}
    <!-- A grid with the card's gap (PracticeCard), so that the lines lie as the card's other lines do -->
    <div class="grid grid-cols-1 gap-1 scroll-mt-2" {@attach page.linesAt}>
      <NotKeptLine why={page.notKept} />
      {#if page.tabOnly}<TabOnlyLine why={page.tabOnly} last told={!!page.notKept} class="mb-1" />{/if}
      {#if page.unmade}<p class="mb-1 text-sm text-error" role="alert"><AlertText line={UNMADE_LINES[page.unmade]} /></p>{/if}
    </div>
  {/if}
  {#if page.notice}<p class="mb-1 text-sm error-quote" role="alert"><AlertText line={page.notice} /></p>{/if}
  {#if page.abortedId && !page.notKept}<p class="mb-1 text-sm" role="status">The game you aborted is in <a href="/review">Your games</a>, unfinished.</p>{/if}
  {#if page.brought}<p class="mb-1 text-sm">{broughtLine(page.brought, words, page.gameRules)}</p>{/if}
  {#if page.dropped}<p class="mb-1 text-sm" role="status">This site does not have the network of your last game. You cannot
    continue that game.</p>{/if}
{/if}
