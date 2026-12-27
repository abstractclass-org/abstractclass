<script lang="ts" module>
  import type { ExportItem, ExportKind, ExportResult } from "./exports.ts";
  /** A game of the list: its id, its name, the address that opens it, a line on it (its moves, its result, when it came)
   *  and its Export menu (ExportMenu.svelte), which opens once its review is done (`ready`), else says why. */
  export interface GameRow {
    id: string; title: string; href: string; detail: string;
    exports: { run: (kind: ExportKind) => Promise<ExportResult | void>; items: ExportItem[]; ready: boolean; why: string;
               ontrack?: (kind: ExportKind, result: ExportResult | void) => void;
               onfail?: (error: unknown, kind: "export") => void };
  }
</script>

<script lang="ts">
  // The player's games in the Review tab (Hedge School's designs 11 and 22), kept in this browser
  // (@abstractclass/analysis/games.ts): each game with its link, its Export and its Delete, and a line on what the
  // browser answered to the request to keep them (@abstractclass/storage/persist.ts). The Review tab gives the rows
  // (ReviewTab.svelte). A Delete asks first (ConfirmDialog). A confirmed delete calls `ondelete`, which deletes the game
  // and takes its row out at once: the dialog takes a double click's second click, so no other row moves under it.
  // `ondecide` takes each answer, for a site's analytics: a "no" is a delete that the question stopped, and an
  // "undecided", the second click of a double click, is no decision.
  // `problem` is the line of a delete that failed, by its game: it shows in the game's row, under the Delete that the
  // player clicked, since the list can be longer than the window. The page scrolls it into view, clear of the corner
  // card. Below 640 pixels the page keeps room for that scroll (site.css). From 640 pixels it keeps none, so the list
  // keeps the room under it while the line and the card show.
  // `line` takes the place of the line on what the browser keeps, when another tab of the site has the store (games.ts,
  // listLine): how to see the games. The section then shows with no games too.
  // Each row's Export is the menu's light form (ExportMenu.svelte, `light`): a plain button until its first use.
  import ExportMenu from "./ExportMenu.svelte";
  import ConfirmDialog, { type Answer } from "@abstractclass/site/ConfirmDialog.svelte";
  import { intoView, intoViewClearOfCard } from "@abstractclass/site/pageScroll.ts";

  let { games, kept, line = null, site, problem = null, ondelete, ondecide }:
    { games: GameRow[]; kept: boolean; line?: string | null; site: string; problem?: { id: string; text: string } | null;
      ondelete: (id: string) => Promise<void>; ondecide?: (answer: Answer) => void } = $props();

  // The game whose Delete was clicked, while its question shows.
  let deleting = $state<{ id: string; name: string } | null>(null);
  async function answerDelete(answer: Answer) {
    const id = deleting?.id;
    deleting = null;
    if (!id) return;
    ondecide?.(answer);
    if (answer === "yes") await ondelete(id);
  }
</script>

{#if games.length || line}
  <section class={["bg-panel border border-line rounded-lg px-5 py-5", problem && "sm:mb-[var(--corner-card,0px)]"]}>
    <h2 class="mb-2 text-lg font-bold">Your games</h2>
    {#if games.length}<ul class="grid gap-1.25 mb-1.5">
      {#each games as game (game.id)}
        <!-- A game's link leaves its click to the browser, not to the router (data-sveltekit-reload): a change of the
             `#` alone, which the review page answers with its review of that game (its hashchange). `anywhere`: a name
             wider than the row breaks inside the word. With `break-word`, the row keeps the longest word's width. -->
        <li class="flex flex-wrap items-baseline gap-2.5">
          <a class="[overflow-wrap:anywhere]" href={game.href} data-sveltekit-reload>{game.title}</a>
          <span class="text-sm text-muted">{game.detail}</span>
          <span class="ml-auto flex items-center gap-1.5"><ExportMenu side="bottom" light {...game.exports} />
            <button type="button" class="px-2 py-0 text-xs" aria-label="Delete {game.title}"
                    onclick={() => (deleting = { id: game.id, name: game.title })}>Delete</button></span>
          {#if problem?.id === game.id}
            <p class="basis-full text-error sm:text-right" role="alert" {@attach intoView} {@attach intoViewClearOfCard}>{problem.text}</p>
          {/if}
        </li>
      {/each}
    </ul>{/if}
    {#if line === null}<p class="text-sm text-muted">
      {#if kept}Kept in this browser until you delete them.
      {:else}Kept in this browser only, which may clear them when its disk is almost full, or Safari after seven days
        without a visit. Export the games you want to keep.{/if}
    </p>
    {:else if line}<p class="text-sm">{line}</p>{/if}
  </section>
{/if}
<!-- Text that a player follows: strict Simplified Technical English. -->
<ConfirmDialog open={!!deleting} title="Delete this game?" action="Delete" onanswer={answerDelete}>
  {site} will delete the game <strong class="wrap-break-word">{deleting?.name}</strong> from this browser.
  You cannot undo this action.
</ConfirmDialog>
