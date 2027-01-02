<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { NetworkQuestion, ReviewTabSteps } from "@abstractclass/analysis/files.ts";
  import type { GameSettings, ReadGame } from "@abstractclass/analysis/games.ts";
  import type { Manifest } from "@abstractclass/engine/client.ts";
  import type { ImportFailure, importEvents } from "@abstractclass/import/importEvents.ts";
  import type { ExportItem, ExportKind, ExportResult } from "./exports.ts";
  import type { GameWords } from "./game.ts";

  /** The words of the tab's box: its label and an example. `autocomplete` "off": a reload empties the box. */
  interface TabBox { label: string; placeholder: string; autocomplete?: "off" }

  /** What the tab reads of a game's record. */
  interface TabRecord { tags: Record<string, string>; moves: string[]; result: string | null }

  /** The games that the browser keeps: each site's calls of the store (@abstractclass/analysis/games.ts). */
  interface TabStore<R> {
    listGames: () => Promise<ReadGame<R>[]>;
    lastReview: () => string | null;
    deleteGame: (id: string) => Promise<void>;
  }

  /** A kept game as its site shows it: the players' names, what its row says before its length (Mistak's board size),
   *  whether it opens on the Analysis board (`setUp`), and the network and the depth that it reviews with. */
  interface TabGame {
    players: { blue: string; red: string }; before?: string; setUp: boolean; settings: GameSettings;
  }

  /** A game that a text gave: its moves, and `keep`, which checks it by the engine's rules, keeps it and gives its id. */
  interface TabBrought { moves: string[]; keep: () => Promise<string> }

  /** A site's way from the text in the box to a game. `read` gives the game of a text, or throws why it reads as none.
   *  `source` and `unread` name a text's source and the failure of a text that does not read, for the events (none:
   *  "record"). `waiting` is the button's word meanwhile (none: "Checking…"). */
  interface TabImport<S extends string> {
    source: (text: string) => S;
    unread?: (text: string) => ImportFailure;
    waiting?: (text: string) => string;
    read: (text: string) => TabBrought | Promise<TabBrought>;
  }

  /** A site's files (Hedge School's designs 13 and 21). `kind` tells an analysis file from a review file, `open` keeps
   *  an analysis file's results and gives the board's address, which `go` opens, and `keep` keeps a review file's game.
   *  `manifest` gives both the engine's manifest from the tab's load of it, or throws why the site has none. `moves`
   *  counts the moves of a file's record. */
  interface TabFiles {
    kind: (text: string) => "review" | "analysis" | null;
    manifest: (load: Promise<Manifest | null>) => Promise<Manifest>;
    open: (text: string, manifest: Manifest,
           ask: (question: NetworkQuestion) => Promise<string | null>) => Promise<string | null>;
    go: ReviewTabSteps["go"];
    keep: (text: string, manifest: Manifest) => Promise<{ id: string; file: { record: string; analyses: unknown[] } }>;
    moves: (record: string) => number;
  }

  /** A site's exports of a kept game, as on its review page. The annotated record comes from the stored results, with no
   *  search. `engine` is the site's name for its engine (exportReady.ts). */
  interface TabExports {
    items: () => ExportItem[];
    run: (kind: ExportKind, id: string, record: string, manifest: Manifest | null) => Promise<ExportResult | void>;
    engine?: string;
  }

  /** A site's analytics (Hedge School's design 17): its events and its error reports. */
  interface TabEvents<S extends string> extends ReturnType<typeof importEvents<S>> {
    track: (name: string) => void;
    setVisitor: (properties: Record<string, string>) => void;
    engineError: (error: unknown, kind: "load") => void;
    siteError: (error: unknown, kind: "export" | "delete") => void;
    trackExport: (kind: ExportKind, result: ExportResult | void) => void;
  }
</script>

<script lang="ts" generics="R extends TabRecord, S extends string">
  // The Review tab without a game (Hedge School's design 22), the same on each site: import a game to review it, by the
  // box or by a review file, continue the last review, and the player's games, kept in this browser. A review opens on a
  // game the player brought: there is no sample game (Hedge School's design 11). An analysis file loaded here goes to the
  // Analysis board. A site gives its game's words, its box, its store, its files, its exports and its events (each site's
  // src/lib/review/ReviewHome.svelte).
  import { flushSync, untrack } from "svelte";
  import { loadReviewTabFile, type TabFileProblem } from "@abstractclass/analysis/files.ts";
  import { cannotLook, keepHelp, listLine, loadFailure } from "@abstractclass/analysis/games.ts";
  import { loadManifest } from "@abstractclass/engine/client.ts";
  import { errorText } from "@abstractclass/engine/errors.ts";
  import { openHeld } from "@abstractclass/import/openReview.ts";
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import { reportCheck } from "@abstractclass/site/checkReport.ts";
  import { GAME_RANGES, range } from "@abstractclass/site/measure.ts";
  import { intoViewClearOfCard } from "@abstractclass/site/pageScroll.ts";
  import { refusedAtOpen, type StoreFailure } from "@abstractclass/storage/db.ts";
  import { keepStorage, storageKept } from "@abstractclass/storage/persist.ts";
  import ChooseNetwork, { NetworkChoice } from "./ChooseNetwork.svelte";
  import GameList, { type GameRow } from "./GameList.svelte";
  import { exportReady } from "./exportReady.ts";
  import { onBoardHref } from "./onBoard.ts";

  let { chosen, site, words, heading, intro, box, hint, from, store, describe, imports, files, exports, events, footer }: {
    // The page has chosen the Review tab (each site's src/routes/review/+page.svelte). Before, its address may name a
    // game, and the tab only shows, as prerendered, where the address names none.
    chosen: boolean;
    site: string; // the site's name
    words: GameWords; // the game's words, for a game's length
    // The heading and its line invite: plain web writing. The form's texts are followed: strict Simplified Technical
    // English.
    heading: string; intro: string;
    box: TabBox;
    hint: Snippet; // what the box takes, beside the button: the element `game-hint`
    from: Snippet; // the ways from the game's own site
    store: TabStore<R>;
    describe: (kept: ReadGame<R>) => TabGame;
    imports: TabImport<S>;
    files: TabFiles;
    exports: TabExports;
    events: TabEvents<S>;
    footer: Snippet;
  } = $props();

  const form = $state({ text: "", problem: "" }); // the text in the box and the problem under it
  let importHelp = $state<string | null>(null); // the line that helps after a game that the browser did not keep
  let importing = $state(false);
  let games = $state.raw<ReadGame<R>[]>([]); // raw: replaced, never changed in place
  let lastId = $state<string | null>(null);
  // The engine's manifest, for the games' exports (exportReady.ts): undefined while it loads, null when it did not load.
  let manifest = $state.raw<Manifest | null>();
  let manifestLoad: Promise<Manifest | null> = Promise.resolve(null); // asked for as the tab opens, for the files too
  // Whether the browser keeps the games for good (@abstractclass/storage/persist.ts): it asked when a game was kept.
  let kept = $state(false);
  let refused = $state<StoreFailure | null>(null); // why the page has no store, as it read the games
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
    // A failure shows where a file needs the manifest, and in the exports' tooltips. Here it is no error to report.
    manifestLoad.then(m => (manifest = m), () => (manifest = null));
    // A file chosen before the page's code ran: the prerendered page shows the input before Svelte attaches a handler.
    if (fileInput) loadInputFile(fileInput);
    [games, kept] = await Promise.all([store.listGames(), storageKept().then(Boolean)]); // the list with its line on storage
    refused = await refusedAtOpen();
    lastId = store.lastReview();
    read = true;
    if (cannotLook(refused)) return; // the store can hold more games than the list shows
    events.setVisitor({ games_stored: range(games.length, GAME_RANGES) }); // how many games a visitor keeps
    if (games.length && !kept) void keepStorage().then(k => (kept = k));
  }

  // A game's Delete asks first (GameList, Hedge School's design 11). A confirmed delete deletes the game, and its row
  // goes at once. A delete that the browser fails keeps both: the row shows its line, and the error goes to the site's
  // error report only (its design 17). The line goes as the next delete starts, so that a screen reader says the line of
  // a second failure too. Each decision counts (its design 17): a "no" is a delete that the question stopped, a slip or
  // a change of mind. An "undecided", the second click of a double click, is no decision.
  let deleteProblem = $state.raw<{ id: string; text: string } | null>(null);
  async function removeGame(id: string) {
    deleteProblem = null;
    try {
      await store.deleteGame(id);
    } catch (e) {
      const newer = (await refusedAtOpen()) === "newerTab"; // no error: only a tab of the newer version can delete it
      deleteProblem = { id, text: `The site did not delete the game. ${newer ? "Load this page again. Then try" : "Try"} again.` };
      if (!newer) events.siteError(e, "delete");
      return;
    }
    games = games.filter(g => g.game.id !== id);
    events.track("game_delete");
  }

  const review = (id: string) => location.assign(`/review#game=${id}`); // the review loads it (hashchange)

  /** The game in the box, kept and reviewed. The import counts by its source and the game's length, and a failure by why
   *  (Hedge School's design 17): no record leaves. A text that does not read is no refusal of a game (`game` is null). */
  async function importGame(event: SubmitEvent) {
    event.preventDefault();
    if (importing) return;
    form.problem = "";
    importHelp = null;
    // The old line leaves the page before the text is read, which can fail in the same step. The same problem again is
    // then a new line, and a screen reader says it again. No frame shows the page without the line.
    flushSync();
    const { text } = form, source = imports.source(text);
    let game: TabBrought | null = null, id: string;
    importing = true;
    try {
      game = await imports.read(text);
      id = await game.keep();
    } catch (e) {
      form.problem = errorText(e);
      importHelp = keepHelp(e);
      events.trackImportFailed("review", source, game ? loadFailure(e, "rejected") : imports.unread?.(text) ?? "record");
      reportCheck(e, events.engineError);
      openHeld(e, review); // a fault: the tab's memory holds the game
      return;
    } finally {
      importing = false;
    }
    events.trackImport("review", source, game.moves.length);
    review(id);
  }

  // Files (Hedge School's designs 13 and 21), chosen or dropped on the page: a review file is kept and reviewed, and an
  // analysis file goes to the Analysis board, its results kept here.
  let fileProblem = $state.raw<TabFileProblem | null>(null);
  let loadingFile = $state(false);
  let dragging = $state(false);
  let fileInput = $state<HTMLInputElement>();
  // An analysis file of several networks, or of a network that the site no longer ships: the player chooses one first.
  const networkChoice = new NetworkChoice();

  async function loadFile(file: File | undefined) {
    if (!file) return;
    fileProblem = null;
    loadingFile = true;
    fileProblem = await loadReviewTabFile(file, site, files.kind, {
      open: async text => files.open(text, await files.manifest(manifestLoad), networkChoice.ask),
      go: files.go,
      review: async text => {
        const { id, file } = await files.keep(text, await files.manifest(manifestLoad));
        events.trackLoad("review_file", files.moves(file.record), { with_results: file.analyses.length > 0 });
        review(id);
      },
      failed: (source, failure, e) => {
        events.trackLoadFailed(source, failure);
        reportCheck(e, events.engineError);
      },
      held: review,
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

  const title = ({ players }: TabGame) => `${players.blue} against ${players.red}`;
  const lengthText = ({ moves }: R) => `${moves.length} ${moves.length === 1 ? words.move : words.moves}`;
  const last = $derived(games.find(g => g.game.id === lastId)); // the game reviewed last, when it is still kept
  // "Continue your last review" and its room: two lines on a phone and one from 640 pixels, and the link cuts its game
  // to fit. So the page knows the link's height before it reads the games.
  const CONTINUE = "flex-col sm:flex-row sm:items-baseline gap-x-3 gap-y-1 px-5 py-3.5 bg-panel border border-line rounded-lg";
  // The list's rows (GameList). A game that its site gives as `setUp` (a practice game from a set-up position) opens on
  // the Analysis board, not in the review.
  const rows = $derived(games.map((stored): GameRow => {
    const { game, record } = stored, shown = describe(stored), { setUp, settings } = shown;
    return {
      id: game.id, title: title(shown),
      href: setUp ? onBoardHref(game.record) : `/review#game=${game.id}`,
      detail: `${shown.before ?? ""}${lengthText(record)}${record.result && record.result !== "*" ? ` · ${record.result}` : ""} · `
        + `added ${new Date(game.added).toLocaleDateString()}`,
      exports: { run: async kind => exports.run(kind, game.id, game.record, await manifestLoad), items: exports.items(),
        ontrack: events.trackExport, onfail: events.siteError,
        ...exportReady({ mark: game.reviewed, setUp, settings, manifest, engine: exports.engine }) },
    };
  }));
</script>

<main class={["box-content max-w-[1000px] mx-auto my-6 px-4 grid gap-5 rounded-lg", dragging && "outline-2 outline-dashed outline-accent"]}
      role="region" aria-label="Review a game"
      ondragover={e => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); dragging = true; } }}
      ondragleave={e => { if (e.target === e.currentTarget) dragging = false; }}
      ondrop={dropped}>
  {#if last}
    {@const shown = describe(last)}
    <!-- A game's link loads the page again (data-sveltekit-reload): a change of the `#` alone would leave this page as it
         is. min-w-0: the game's text, on one line, does not widen the page's column. -->
    <a class="{CONTINUE} flex min-w-0 text-ink no-underline hover:border-accent" href="/review#game={last.game.id}" data-sveltekit-reload>
      <strong class="shrink-0">Continue your last review</strong>
      <span class="truncate text-muted">{title(shown)}, {lengthText(last.record)}</span>
    </a>
  {:else if !read}
    <div class="{CONTINUE} hidden review-last:flex invisible"><strong>Continue your last review</strong><span>&nbsp;</span></div>
  {/if}

  <section class="bg-panel border border-line rounded-lg px-5 py-5">
    <h1 class="mb-1 text-2xl font-bold text-balance">{heading}</h1>
    <p class="mb-4 max-w-160 text-muted">{intro}</p>
    <form onsubmit={importGame}>
      <!-- A problem marks the box with a red border and comes first in its description, until the player types. -->
      <label for="record" class="block mb-1 text-sm font-semibold">{box.label}</label>
      <textarea id="record" rows="4" bind:value={form.text} oninput={() => (form.problem = "")} spellcheck="false"
                autocomplete={box.autocomplete} aria-invalid={form.problem !== ""}
                aria-describedby={form.problem ? "record-problem game-hint" : "game-hint"}
                class="w-full px-2.5 py-2 font-mono text-sm/[1.4] bg-page text-ink border border-line aria-invalid:border-(--error) rounded resize-y focus:outline-2 focus:outline-accent"
                placeholder={box.placeholder}></textarea>
      {#if form.problem}<div {@attach intoViewClearOfCard}><p id="record-problem" class="mt-1.5 error-quote" role="alert">{form.problem}</p>
        <!-- The line that helps after a game that the browser did not keep (keepHelp): strict Simplified Technical English. -->
        {#if importHelp}<p class="mt-1 text-sm">{importHelp}</p>{/if}</div>{/if}
      <div class="flex flex-wrap items-center gap-3 mt-2">
        <button class="btn-primary" type="submit" disabled={!form.text.trim() || importing}>{importing ? imports.waiting?.(form.text) ?? "Checking…" : "Review"}</button>
        <span id="game-hint" class="flex-1 min-w-[min(14rem,100%)] text-xs text-muted">{@render hint()}</span>
      </div>
      <p class="mt-2.5 text-xs text-muted">{@render from()}</p>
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
      <span class="flex-1 min-w-[min(14rem,100%)] text-xs text-muted">A review file that {site} exported, from this browser or another. You
        can also drop it on this page. It opens at once, with the engine's results it holds.</span>
    </div>
    {#if fileProblem}<div {@attach intoViewClearOfCard}><p class="mt-1.5 error-quote" role="alert"><AlertText line={fileProblem.text} /></p>
      {#if fileProblem.help}<p class="mt-1 text-sm">{fileProblem.help}</p>{/if}</div>{/if}
  </section>

  <GameList games={rows} {kept} line={listLine(refused, games.length > 0)} {site} problem={deleteProblem} ondelete={removeGame}
            ondecide={answer => { if (answer === "no") events.track("game_delete_cancel"); }} />
</main>

<ChooseNetwork choice={networkChoice} />

<!-- With a script, the footer waits for the list of games, which comes above it. With no script, it shows. -->
<div class={[!read && "invisible noscript:visible"]}>{@render footer()}</div>
