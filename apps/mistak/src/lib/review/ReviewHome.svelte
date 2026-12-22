<script lang="ts">
  // The Review tab without a game (docs/design/34-tak-site.md, item 10; Hedge School's design 22), as Hedge School's and
  // Cyanotype's: import a game to review it, by a link or a record in the box or by a review file (game/reviewFile.ts),
  // continue the last review, and the player's games, kept in this browser (game/store.ts), with their Export and their
  // Delete (GameList). The box takes a link to a playtak game, a PTN Ninja link or PTN (ways.ts tells them apart). The
  // engine's rules check the game, then the tab keeps it and opens its review (game/import.ts). A game that the site
  // does not take shows why under the box, and the text stays, so that the player can correct it. The box's border is
  // then red and the reason is in the text's own colour. A review opens on a game the player brought: there is no
  // sample game. An analysis file dropped here goes to the Analysis board, as on Hedge School. The tab counts its
  // events as Hedge School's does (its design 17): the games kept, a delete and a delete stopped, an import and its
  // failure by its source, a review file loaded, a file that cannot load, and the exports. The heading and its line
  // invite: plain web writing. The form's texts are followed: strict Simplified Technical English.
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import ChooseNetwork, { NetworkChoice } from "@abstractclass/review/ChooseNetwork.svelte";
  import GameList, { type GameRow } from "@abstractclass/review/GameList.svelte";
  import type { ExportKind } from "@abstractclass/review/exports.ts";
  import { keepStorage, storageKept } from "@abstractclass/storage/persist.ts";
  import { loadManifest, type Manifest } from "@abstractclass/engine/client.ts";
  import { errorText } from "@abstractclass/engine/errors.ts";
  import { keepHelp, loadFailure } from "@abstractclass/analysis/games.ts";
  import { openHeld } from "@abstractclass/import/openReview.ts";
  import { loadReviewTabFile, type TabFileProblem } from "@abstractclass/analysis/files.ts";
  import { GAME_RANGES, range } from "@abstractclass/site/measure.ts";
  import { intoViewClearOfCard } from "@abstractclass/site/pageScroll.ts";
  import { parseRecord, playerNames, startOf, type GameRecord } from "#lib/game/record.ts";
  import { setUpStart } from "#lib/game/tps.ts";
  import { PRACTICE_EVENT } from "#lib/practice/takumi.ts";
  import { keepChecked } from "#lib/game/import.ts";
  import { deleteGame, lastReview, listGames, reviewAgainWhy, reviewCovers, reviewMark,
           type StoredGame } from "#lib/game/store.ts";
  import { loadReviewFile } from "#lib/game/reviewFile.ts";
  import { fileKind, openAnalysisFile } from "#lib/game/analysisFile.ts";
  import { loadEngine, settingsFor } from "#lib/analysis/engineSettings.ts";
  import { bringGame, readWay, type Brought, type Way } from "#lib/import/ways.ts";
  import { checkRecord, manifestToLoad } from "./recordCheck.ts";
  import { deliverExport, reviewExports } from "./reviewExports.ts";
  import { annotatedFromStore } from "./exportText.ts";
  import { ENGINE_NAME, SITE_NAME } from "#lib/site.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";
  import { setVisitor, siteError, track } from "#lib/analytics.svelte.ts";
  import { pastedSource, trackExport, trackImport, trackImportFailed, trackLoad,
           trackLoadFailed } from "#lib/game/sources.ts";

  // The page has chosen the Review tab (src/routes/review/+page.svelte), as on Hedge School. Before, its address may
  // name a game, and the tab only shows, as prerendered, where the address names none.
  let { chosen }: { chosen: boolean } = $props();

  const EXAMPLE = '[Size "6"]\n[Komi "2"]\n1. a1 f6\n2. c3 d4 …';
  let text = $state(""), problem = $state(""), busy = $state(false);
  let pasteHelp = $state<string | null>(null); // the line that helps after a pasted game that the browser did not keep
  let games = $state.raw<{ game: StoredGame; record: GameRecord }[]>([]); // raw: replaced, never changed in place
  let lastId = $state<string | null>(null);
  const last = $derived(games.find(g => g.game.id === lastId) ?? null); // the game reviewed last, when it is still kept
  // The review a game's export needs (Hedge School's design 13): with this site's engine, and the network and review
  // depth that the game reviews with (engineSettings.ts, settingsFor).
  let manifest = $state.raw<Manifest | null>(null);
  let manifestLoad: Promise<Manifest | null> = Promise.resolve(null); // asked for as the tab opens, for the files too
  const engine = loadEngine();
  const wanted = (g: StoredGame) => {
    const s = settingsFor(g, engine);
    return manifest && reviewMark(manifest, s.network, s.visits);
  };
  // Whether the browser keeps the games for good (@abstractclass/storage/persist.ts): it asked when a game was kept.
  let kept = $state(false);
  // The tab's fixed parts are in the prerendered page: the heading, the text, the import and the footer, as on Hedge
  // School. "Continue your last review", the list and the storage line come together once the browser's games are read
  // (`read`). Until then the link's room is kept where the head's script found a last review (pageMarks.ts,
  // `review-last`), and the footer under the list waits, so that nothing moves when they come (a layout shift).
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
    setVisitor({ games_stored: range(games.length, GAME_RANGES) }); // how many games a visitor keeps
    if (games.length && !kept) void keepStorage().then(k => (kept = k));
  }

  /** A confirmed delete (GameList): the game goes from the store, and its row at once. A "no" counts as a delete that
   *  the question stopped. */
  async function removeGame(id: string) {
    await deleteGame(id);
    games = games.filter(g => g.game.id !== id);
    track("game_delete");
  }

  /** The way of the text in the box (ways.ts): a link when it reads as no way. */
  const way = $derived.by((): Way["way"] => {
    try { return readWay(text).way; } catch { return "link"; }
  });
  /** Whether the text is a game that another site holds, so that the button says what it waits for. */
  const asks = $derived(way === "playtak" || way === "short");

  /** The game in the box: read or fetched (ways.ts), checked by the engine's rules, kept and reviewed (game/import.ts).
   *  The import counts by its source and the game's length, and a failure by its step: no record leaves. */
  async function review(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    problem = "";
    pasteHelp = null;
    busy = true;
    const sent = way;
    let brought: Brought;
    try {
      brought = await bringGame(text, fetch);
    } catch (e) {
      problem = errorText(e);
      trackImportFailed("review", pastedSource(sent), sent === "pasted" ? "record" : "link");
      busy = false;
      return;
    }
    let id: string;
    try {
      id = await keepChecked(brought.text, brought.game, await checkRecord(brought.game));
    } catch (e) {
      problem = errorText(e);
      pasteHelp = keepHelp(e);
      trackImportFailed("review", pastedSource(sent), loadFailure(e, "rejected")); // design 17
      openHeld(e, id => location.assign(`/review#game=${id}`)); // a fault: the tab's memory holds the game
      return;
    } finally {
      busy = false;
    }
    trackImport("review", pastedSource(sent), brought.game.moves.length);
    location.assign(`/review#game=${id}`); // the review loads it (hashchange)
  }

  // Files (Hedge School's designs 13 and 21), chosen or dropped on the page: a review file is kept and reviewed, and an
  // analysis file goes to the Analysis board, its results kept here.
  let fileProblem = $state.raw<TabFileProblem | null>(null);
  let loadingFile = $state(false);
  let dragging = $state(false);
  let fileInput = $state<HTMLInputElement>();
  // An analysis file of several networks, or of a network that the site no longer ships: the player chooses one first.
  const networkChoice = new NetworkChoice();

  /** A game's export, as on the review page: the annotated record is written from the stored results, with no
   *  search (exportText.ts). */
  async function exportGame(id: string, record: string, kind: ExportKind) {
    const m = await manifestLoad;
    return deliverExport(kind, id, record, m, () => annotatedFromStore(id, m));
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

  const title = (r: GameRecord) => { const p = playerNames(r.tags); return `${p.blue} against ${p.red}`; };
  const movesText = (n: number) => `${n} ${n === 1 ? "move" : "moves"}`;
  /** The board's size, from the start: "6x6". */
  const sizeText = (r: GameRecord) => { const n = r.tags.Size?.trim() || ""; return /^\d$/.test(n) ? `${n}x${n} · ` : ""; };
  // "Continue your last review" and its room: two lines on a phone and one from 640 pixels, and the link cuts its game
  // to fit. So the page knows the link's height before it reads the games.
  const CONTINUE = "flex-col sm:flex-row sm:items-baseline gap-x-3 gap-y-1 px-5 py-3.5 bg-panel border border-line rounded-lg";
  // The list's rows (GameList). A practice game from a set-up start opens on the Analysis board, as its own "Analyze
  // the game" does and as on both sites. An imported record with a `TPS` tag keeps its review. The Export's text when it
  // does not open: text that a player follows, in strict Simplified Technical English.
  const rows = $derived(games.map(({ game, record }): GameRow => {
    const want = wanted(game);
    const setUp = record.tags.Event === PRACTICE_EVENT && !!setUpStart(startOf(record.tags));
    return {
      id: game.id, title: title(record),
      href: setUp ? `/analysis#${new URLSearchParams({ record: game.record, via: "your_games" })}` : `/review#game=${game.id}`,
      detail: `${sizeText(record)}${movesText(record.moves.length)}`
        + `${record.result && record.result !== "*" ? ` · ${record.result}` : ""} · added ${new Date(game.added).toLocaleDateString()}`,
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
      <span class="truncate text-muted">{title(last.record)}, {movesText(last.record.moves.length)}</span>
    </a>
  {:else if !read}
    <div class="{CONTINUE} hidden review-last:flex invisible"><strong>Continue your last review</strong><span>&nbsp;</span></div>
  {/if}

  <section class="bg-panel border border-line rounded-lg px-5 py-5">
    <h1 class="mb-1 text-2xl font-bold text-balance">Review your Tak game</h1>
    <p class="mb-4 max-w-160 text-muted">See where the game turned, which moves cost you, and what was better.
      {ENGINE_NAME}, our engine, runs in your browser.</p>
    <form onsubmit={review}>
      <label for="game" class="block mb-1 text-sm font-semibold">A link to a game, or a game record</label>
      <textarea id="game" rows="4" bind:value={text} oninput={() => (problem = "")} spellcheck="false" autocomplete="off"
                aria-describedby="game-hint" aria-invalid={problem !== ""}
                class="w-full px-2.5 py-2 font-mono text-sm/[1.4] bg-page text-ink border border-line aria-invalid:border-(--error) rounded resize-y focus:outline-2 focus:outline-accent"
                placeholder={EXAMPLE}></textarea>
      {#if problem}<div {@attach intoViewClearOfCard}><p class="mt-1.5 text-error [overflow-wrap:anywhere]" role="alert">{problem}</p>
        <!-- The line that helps after a game that the browser did not keep (keepHelp): strict Simplified Technical English. -->
        {#if pasteHelp}<p class="mt-1 text-sm">{pasteHelp}</p>{/if}</div>{/if}
      <div class="flex flex-wrap items-center gap-3 mt-2">
        <button class="btn-primary" type="submit" disabled={!text.trim() || busy}>{busy ? (asks ? "Getting the game…" : "Checking…") : "Review"}</button>
        <span id="game-hint" class="flex-1 min-w-56 text-xs text-muted">Paste a link to a finished game on playtak.com, a
          PTN Ninja link, or the game's record in <a href="/notation">PTN</a>.</span>
      </div>
      <p class="mt-2.5 text-xs text-muted">For a game on playtak.com that is not finished, use the
        <a href="/tools">bookmarklet or the userscript</a>: one click on the game's page.</p>
    </form>
    <div class="flex flex-wrap items-center gap-3 mt-4 pt-3 border-t border-line">
      <label class={["px-3 py-1 text-sm rounded border border-line bg-panel-2", loadingFile ? "opacity-50" : "hover:border-accent"]}>
        {loadingFile ? "Loading…" : "Load a review file"}
        <!-- data-ready: the page has chosen the tab. By then Svelte has attached the handler, and open() reads a file
             chosen earlier in the same step. So a file chosen from now on loads. -->
        <input bind:this={fileInput} type="file" accept=".json,application/json" class="sr-only" disabled={loadingFile}
               data-ready={chosen || undefined}
               onchange={e => loadInputFile(e.currentTarget)} />
      </label>
      <span class="flex-1 min-w-56 text-xs text-muted">Load a review file that {SITE_NAME} exported, from this browser or
        from a different browser. You can also drop the file on this page. The review opens immediately, with the results
        of the engine in the file.</span>
    </div>
    {#if fileProblem}<div {@attach intoViewClearOfCard}><p class="mt-1.5 text-error" role="alert">{fileProblem.text}</p>
      {#if fileProblem.help}<p class="mt-1 text-sm">{fileProblem.help}</p>{/if}</div>{/if}
  </section>

  <GameList games={rows} {kept} site={SITE_NAME} ondelete={removeGame}
            ondecide={answer => { if (answer === "no") track("game_delete_cancel"); }} />
</main>

<!-- With a script, the footer waits for the list of games, which comes above it. With no script, it shows. -->
<div class={[!read && "invisible noscript:visible"]}><SiteFooter /></div>

<ChooseNetwork choice={networkChoice} />
