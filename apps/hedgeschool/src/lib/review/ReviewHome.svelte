<script lang="ts">
  // The Review tab without a game (design 22): import a game to review it by pasting its record, or load a review file,
  // continue the last review, and the player's games, kept in this browser. A review opens on a game the player
  // brought: there is no sample game (design 11). An analysis file loaded here goes to the Analysis board.
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { playerNames, parseRecord, type GameRecord } from "#lib/game/record.ts";
  import { setUpStart } from "#lib/engine/notation.ts";
  import { deleteGame, lastReview, listGames, reviewAgainWhy, reviewCovers, reviewMark,
           type StoredGame } from "#lib/game/store.ts";
  import { loadEngine, settingsFor } from "#lib/analysis/engineSettings.ts";
  import { manifestToLoad } from "#lib/game/check.ts";
  import { importRecord } from "#lib/game/import.ts";
  import { pastedSource, readPasted } from "#lib/game/paste.ts";
  import { fileKind, openAnalysisFile } from "#lib/game/analysisFile.ts";
  import { loadReviewTabFile, type TabFileProblem } from "@abstractclass/analysis/files.ts";
  import { keepStorage, storageKept } from "@abstractclass/storage/persist.ts";
  import { errorText } from "@abstractclass/engine/errors.ts";
  import { keepHelp, loadFailure } from "@abstractclass/analysis/games.ts";
  import { openHeld } from "@abstractclass/import/openReview.ts";
  import { SITE_NAME, SITE_VERSION } from "#lib/edition.ts";
  import { deliverExport, loadReviewFile, reviewExports, type ExportKind } from "#lib/game/reviewFile.ts";
  import { loadManifest, type Manifest } from "@abstractclass/engine/client.ts";
  import { annotatedFromStore } from "#lib/review/exportText.ts";
  import { setVisitor, siteError, track } from "#lib/analytics.svelte.ts";
  import { trackExport, trackImport, trackImportFailed, trackLoad, trackLoadFailed } from "#lib/game/sources.ts";
  import { GAME_RANGES, range } from "@abstractclass/site/measure.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";
  import GameList, { type GameRow } from "@abstractclass/review/GameList.svelte";
  import ChooseNetwork, { NetworkChoice } from "@abstractclass/review/ChooseNetwork.svelte";
  import { intoViewClearOfCard } from "@abstractclass/site/pageScroll.ts";

  // The page has chosen the Review tab (src/routes/review/+page.svelte). Before, its address may name a game, and the
  // tab only shows, as prerendered, where the address names none.
  let { chosen }: { chosen: boolean } = $props();

  let text = $state("");
  let problem = $state("");
  let pasteHelp = $state<string | null>(null); // the line that helps after a pasted game that the browser did not keep
  let checking = $state(false);
  let games = $state.raw<{ game: StoredGame; record: GameRecord }[]>([]); // raw: replaced, never changed in place
  let lastId = $state<string | null>(null);
  const last = $derived(games.find(g => g.game.id === lastId) ?? null); // the game reviewed last, when it is still kept
  // The review a game's export needs (design 13): with this site's engine, and the network and review depth that the
  // game reviews with (engineSettings.ts, settingsFor).
  let manifest = $state.raw<Manifest | null>(null);
  let manifestLoad: Promise<Manifest | null> = Promise.resolve(null); // asked for as the tab opens, for the exports too
  const engine = loadEngine();
  const wanted = (g: StoredGame) => {
    const s = settingsFor(g, engine);
    return manifest && reviewMark(manifest, s.network, s.visits);
  };
  // Whether the browser keeps the games for good (@abstractclass/storage/persist.ts): it asked when a game was kept.
  let kept = $state(false);
  // The tab's fixed parts are in the prerendered page: the heading, the text, the import and the footer. "Continue your
  // last review", the list and the storage line come together once the browser's games are read (`read`). Until then
  // the link's room is kept where the head's script found a last review (pageMarks.ts, `review-last`), and the footer
  // under the list waits, so that nothing moves when they come (a layout shift). The reads start once the page has
  // chosen the tab, and take a few milliseconds. The request for persistent storage comes after: Firefox asks the
  // visitor, and the tab does not wait for the answer.
  let read = $state(false);
  $effect(() => { if (chosen) untrack(() => void open()); });
  async function open() {
    manifestLoad = loadManifest();
    // A failure shows where a file or an export needs the manifest. Here it is no error to report.
    manifestLoad.then(m => (manifest = m), () => {});
    // A file chosen before the page's code ran: the prerendered page shows the input before Svelte attaches a handler.
    if (fileInput) loadInputFile(fileInput);
    [games, kept] = await Promise.all([listGames(), storageKept().then(Boolean)]); // the list with its line on storage
    lastId = lastReview();
    read = true;
    setVisitor({ games_stored: range(games.length, GAME_RANGES) }); // how many games a visitor keeps (design 17)
    if (games.length && !kept) void keepStorage().then(k => (kept = k));
  }

  // A game's Delete asks first (GameList, design 11). A confirmed delete deletes the game, and its row goes at once.
  // Each decision counts (design 17): a "no" is a delete that the question stopped, a slip or a change of mind. An
  // "undecided", the second click of a double click, is no decision.
  async function removeGame(id: string) {
    await deleteGame(id);
    games = games.filter(g => g.game.id !== id);
    track("game_delete");
  }

  /** The pasted game, kept and reviewed. The import counted by its source and the game's length, and a failure by why
   *  (design 17): no record leaves. */
  async function importGame(event: SubmitEvent) {
    event.preventDefault();
    problem = "";
    pasteHelp = null;
    let pasted: ReturnType<typeof readPasted>;
    try {
      pasted = readPasted(text);
    } catch (e) {
      problem = (e as Error).message;
      trackImportFailed("review", pastedSource(text), "record");
      return;
    }
    checking = true;
    let id: string;
    try {
      id = await importRecord(pasted.recordText, pasted.record);
    } catch (e) {
      problem = errorText(e);
      pasteHelp = keepHelp(e);
      trackImportFailed("review", pasted.source, loadFailure(e, "rejected")); // design 17
      openHeld(e, id => location.assign(`/review#game=${id}`)); // a fault: the tab's memory holds the game
      return;
    } finally {
      checking = false;
    }
    trackImport("review", pasted.source, pasted.record.moves.length);
    location.assign(`/review#game=${id}`); // the review loads it (hashchange)
  }

  // Files (designs 13 and 21), chosen or dropped on the page: a review file is kept and reviewed, and an analysis file
  // goes to the Analysis board, its results kept here.
  let fileProblem = $state.raw<TabFileProblem | null>(null);
  let loadingFile = $state(false);
  let dragging = $state(false);
  let fileInput = $state<HTMLInputElement>();
  // An analysis file of several networks, or of a network that the site no longer ships: the player chooses one first.
  const networkChoice = new NetworkChoice();

  /** A game's export, as on the review page: the annotated record is written from the stored results, with no search. */
  async function exportGame(id: string, record: string, kind: ExportKind) {
    const m = await manifestLoad;
    return deliverExport(kind, id, record, m, SITE_VERSION, () => annotatedFromStore(id, m));
  }

  async function loadFile(file: File | undefined) {
    if (!file) return;
    fileProblem = null;
    loadingFile = true;
    fileProblem = await loadReviewTabFile(file, SITE_NAME, fileKind, {
      open: async text => openAnalysisFile(text, await manifestToLoad(manifestLoad), networkChoice.ask),
      go: goto,
      review: async text => {
        const { id, file } = await loadReviewFile(text, await manifestToLoad(manifestLoad));
        trackLoad("review_file", parseRecord(file.record).moves.length, { with_results: file.analyses.length > 0 });
        location.assign(`/review#game=${id}`); // the review loads it (hashchange)
      },
      failed: trackLoadFailed,
      held: id => location.assign(`/review#game=${id}`),
    });
    loadingFile = false;
  }

  /** Loads the input's file, then empties the input: the same file chosen again then loads again. */
  function loadInputFile(input: HTMLInputElement) {
    void loadFile(input.files?.[0]);
    input.value = "";
  }

  function dropped(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    void loadFile(event.dataTransfer?.files[0]);
  }

  // A game's link loads the page again (data-sveltekit-reload): a change of the `#` alone would leave this page as it is.
  const title = (r: GameRecord) => { const p = playerNames(r.tags); return `${p.blue} against ${p.red}`; };
  // "Continue your last review" and its room: two lines on a phone and one from 640 pixels, and the link cuts its game
  // to fit. So the page knows the link's height before it reads the games.
  const CONTINUE = "flex-col sm:flex-row sm:items-baseline gap-x-3 gap-y-1 px-5 py-3.5 bg-panel border border-line rounded-lg";
  // The list's rows (GameList): a game from a set-up start (a practice game from the Analysis board's Play) opens on the
  // Analysis board, since the Review tab reviews games from the standard start.
  const rows = $derived(games.map(({ game, record }): GameRow => {
    const setUp = !!setUpStart(record.tags.Position), want = wanted(game);
    return {
      id: game.id, title: title(record),
      href: setUp ? `/analysis#${new URLSearchParams({ record: game.record, via: "your_games" })}` : `/review#game=${game.id}`,
      detail: `${record.moves.length} edges${record.result && record.result !== "*" ? ` · ${record.result}` : ""} · `
        + `added ${new Date(game.added).toLocaleDateString()}`,
      exports: { run: kind => exportGame(game.id, game.record, kind), items: reviewExports(), ontrack: trackExport,
        onfail: siteError,
        ready: reviewCovers(game.reviewed, want),
        why: setUp ? "A game from a set-up start opens on the Analysis board: export it there."
          : !game.reviewed ? "Open the game to review it, then export."
          : reviewAgainWhy(game.reviewed, want) ? "The engine has a new version: open the game, choose Review again, then export."
          : "Open the game to finish its review with the engine settings now, then export." },
    };
  }));
</script>


<main class={["box-content max-w-[1000px] mx-auto my-6 px-4 grid gap-5 rounded-lg", dragging && "outline-2 outline-dashed outline-accent"]}
      role="region" aria-label="Review a game"
      ondragover={e => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); dragging = true; } }}
      ondragleave={e => { if (e.target === e.currentTarget) dragging = false; }}
      ondrop={dropped}>
  {#if last}
    <!-- min-w-0: the game's text, on one line, does not widen the page's column. -->
    <a class="{CONTINUE} flex min-w-0 text-ink no-underline hover:border-accent" href="/review#game={last.game.id}" data-sveltekit-reload>
      <strong class="shrink-0">Continue your last review</strong>
      <span class="truncate text-muted">{title(last.record)}, {last.record.moves.length} edges</span>
    </a>
  {:else if !read}
    <div class="{CONTINUE} hidden review-last:flex invisible"><strong>Continue your last review</strong><span>&nbsp;</span></div>
  {/if}

  <section class="bg-panel border border-line rounded-lg px-5 py-5">
    <h1 class="mb-1 text-2xl font-bold text-balance">Review your Enclosure game</h1>
    <p class="mb-4 max-w-160 text-muted">See where the game turned, which edges cost you, and what was better. The engine runs in your browser.</p>
    <form onsubmit={importGame}>
      <label for="record" class="block mb-1 text-sm font-semibold">A game record</label>
      <textarea id="record" rows="4" bind:value={text} spellcheck="false"
                class="w-full px-2.5 py-2 font-mono text-sm/[1.4] bg-page text-ink border border-line rounded resize-y focus:outline-2 focus:outline-accent"
                placeholder={'[Blue "you"] [Red "them"]\n1. D10-G10 2. N11-Q10 L10-N11 3. D10-G9 G9-H10 …'}></textarea>
      {#if problem}<div {@attach intoViewClearOfCard}><p class="mt-1.5 text-error" role="alert">{problem}</p>
        <!-- The line that helps after a game that the browser did not keep (keepHelp): strict Simplified Technical English. -->
        {#if pasteHelp}<p class="mt-1 text-sm">{pasteHelp}</p>{/if}</div>{/if}
      <div class="flex flex-wrap items-center gap-3 mt-2">
        <button class="btn-primary" type="submit" disabled={!text.trim() || checking}>{checking ? "Checking…" : "Review"}</button>
        <span class="flex-1 min-w-56 text-xs text-muted">In the engine's <a href="/notation">notation</a>: turns as <code>1.</code> and <code>2.</code>, edges as
          <code>D10-G10</code>, a cut as <code>D10-G10x</code>, a timeout as <code>pass</code>. A plain list of edges works too.</span>
      </div>
      <p class="mt-2.5 text-xs text-muted">From <a href="https://strategyjam.org/enclosure/" target="_blank" rel="noopener noreferrer">strategyjam.org</a>
        or <a href="https://meaf.us/sst1/" target="_blank" rel="noopener noreferrer">meaf.us</a>: use the <a href="/tools">bookmarklet or the
        userscript</a>, one click on the game's page.</p>
    </form>
    <div class="flex flex-wrap items-center gap-3 mt-4 pt-3 border-t border-line">
      <label class={["px-3 py-1 text-sm rounded border border-line bg-panel-2", loadingFile ? "opacity-50" : "hover:border-accent"]}>
        {loadingFile ? "Loading…" : "Load a review file"}
        <!-- data-ready: the page has chosen the tab. By then Svelte has attached the handler, and open() reads a file
             chosen earlier in the same step. So a file chosen from now on loads. The browser tests wait for it. -->
        <input bind:this={fileInput} type="file" accept=".json,application/json" class="sr-only" disabled={loadingFile}
               data-ready={chosen || undefined}
               onchange={e => loadInputFile(e.currentTarget)} />
      </label>
      <span class="flex-1 min-w-56 text-xs text-muted">A review file that {SITE_NAME} exported, from this browser or another. You can
        also drop it on this page. It opens at once, with the engine's results it holds.</span>
    </div>
    {#if fileProblem}<div {@attach intoViewClearOfCard}><p class="mt-1.5 text-error" role="alert">{fileProblem.text}</p>
      {#if fileProblem.help}<p class="mt-1 text-sm">{fileProblem.help}</p>{/if}</div>{/if}
  </section>

  <GameList games={rows} {kept} site={SITE_NAME} ondelete={removeGame}
            ondecide={answer => { if (answer === "no") track("game_delete_cancel"); }} />
</main>

<ChooseNetwork choice={networkChoice} />

<!-- With a script, the footer waits for the list of games, which comes above it. With no script, it shows. -->
<div class={[!read && "invisible noscript:visible"]}><SiteFooter /></div>
