<script lang="ts">
  // The Analysis board (docs/design/21-analysis.md): a free board in the browser, from the standard start, a set-up
  // position, or a line brought by its ways in (docs/design/22-site-map.md): `#record=` (a record, checked as an import
  // is), `#position=` (a set-up start, from the board editor or the Import; with `record=`, the record's start),
  // `#packed=` (a shared analysis, or an analysis file loaded, with `&network=`, the file's network, which the board
  // keeps as its own), and `&at=`, the place on the main line. A set-up start that no game reaches does not open, also
  // the kept board's: the engine's rules check it. The engine searches the position on screen only, and the moves the
  // player asks to evaluate: no pass runs over the line (GameAnalysis's board form). The tree is the player's: its first line is the
  // main line, which "Make main line" changes. One board in each browser, kept as the player leaves it. The engine
  // settings are the review's (docs/design/09-engine-settings.md), and the GPU worker joins as it does there.
  import { assignPage, openLinked, openPage, reloadPage } from "@abstractclass/site/tabPage.svelte.ts";
  import { onDestroy, onMount, untrack } from "svelte";
  import { replaceState } from "$app/navigation";
  import ReviewView, { reviewSkeleton } from "@abstractclass/review/ReviewView.svelte";
  import ReplaceAnalysis, { ReplaceQuestion } from "@abstractclass/review/ReplaceAnalysis.svelte";
  import NotKeptNote from "@abstractclass/review/NotKeptNote.svelte";
  import ChooseNetwork, { NetworkChoice } from "@abstractclass/review/ChooseNetwork.svelte";
  import { enclosureView } from "#lib/review/enclosureView.ts";
  import { loadDisplay } from "#lib/review/display.ts";
  import NewMenu from "@abstractclass/review/NewMenu.svelte";
  import ImportDialog from "@abstractclass/review/ImportDialog.svelte";
  import ExportMenu from "@abstractclass/review/ExportMenu.svelte";
  import Icon from "@abstractclass/site/Icon.svelte";
  import { STANDARD_START, setUpStart } from "#lib/engine/notation.ts";
  import { enclosure, onlyJudged, review, type Enclosure, type ReviewData, type Unit } from "#lib/review/enclosure.ts";
  import { annotatedRecord } from "#lib/review/annotate.ts";
  import { GameAnalysis } from "@abstractclass/analysis/analysis.svelte.ts";
  import { LABEL_VISITS } from "@abstractclass/analysis/cache.ts";
  import { EngineSession } from "@abstractclass/analysis/session.svelte.ts";
  import { modelOf, type EngineWorker } from "@abstractclass/engine/client.ts";
  import { boardChoice, loadEngine, networkName, reviewVisits, saveEngine, shipsNetwork, withBoardNetwork,
           type EngineSettings } from "#lib/analysis/engineSettings.ts";
  import { boardRefusal, fileEngine, loadBoardFile, shippedModels } from "@abstractclass/analysis/files.ts";
  import { trackSettingChange } from "#lib/analysis/settingChanges.ts";
  import { errorText } from "@abstractclass/engine/errors.ts";
  import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
  import { loadFailure, refusedGame } from "@abstractclass/analysis/games.ts";
  import { boardOpens, reportCheck } from "@abstractclass/site/checkReport.ts";
  import { boardAgain, engineLine, inSiteWords, sessionLines, unreadBoardLine, type Again } from "@abstractclass/site/engineLines.ts";
  import { BOARD_ID, type KeptBoard } from "#lib/game/store.ts";
  import { boardLink, boardOfRecord, keptKomiProblem, readBoardLink } from "#lib/game/board.ts";
  import { addressNetwork, linkAt } from "@abstractclass/analysis/boardLink.ts";
  import { BOARD_EXPORTS, boardRecordNote, deliverBoardExport, wholeBranches, type ExportKind,
           type ExportResult } from "@abstractclass/review/exports.ts";
  import { analysisFileName, exportAnalysis, fileKind, openAnalysisFile } from "#lib/game/analysisFile.ts";
  import { holdsGame } from "@abstractclass/site/addressHash.ts";
  import { parseRecord, startTags, withStart } from "#lib/game/record.ts";
  import { givenStartProblem, type ImportBox } from "@abstractclass/record/record.ts";
  import { variantProblem } from "#lib/game/import.ts";
  import { answeredStartProblem, checkMoves, checkPosition, lineProblem } from "#lib/game/check.ts";
  import { linesProblem } from "@abstractclass/analysis/broughtCheck.ts";
  import type { Unreached } from "@abstractclass/engine/protocol.ts";
  import { mainIndex, pathKey } from "@abstractclass/analysis/tree.ts";
  import { keptShipped, leftOutNotice, openingNotice, readKept } from "@abstractclass/analysis/kept.ts";
  import { engineError, startAnalytics, siteError, track, trackOnce } from "#lib/analytics.svelte.ts";
  import { isImportSource, trackExport, trackImport, trackImportFailed, trackLoad, trackLoadFailed, type ImportSource,
           type LoadSource } from "#lib/game/sources.ts";
  import { readPasted } from "#lib/game/paste.ts";
  import { readLocal, writeLocal } from "@abstractclass/storage/local.ts";
  import { BOARD_AT_KEY } from "#lib/keys.ts";
  import { practiceHref as practiceAddress } from "@abstractclass/practice/practice.ts";
  import { SITE_NAME, SITE_VERSION } from "#lib/edition.ts";
  import { EDGE_RANGES, range } from "@abstractclass/site/measure.ts";
  import BoardFailure from "@abstractclass/site/BoardFailure.svelte";
  import BoardLines from "@abstractclass/site/BoardLines.svelte";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";

  const MESSAGE = "box-content max-w-[1100px] mx-auto my-8 px-4";
  const PLAYERS: ReviewData["players"] = { blue: "Blue", red: "Red" };

  let game = $state<GameAnalysis<Enclosure> | null>(null);
  let error = $state("");
  let notice = $state(""); // a line brought, or the kept board (KeptOpening's gone), that could not open
  let start = $state<string[] | null>(null); // where the view opens
  let current = $state<string[]>([]); // the position on screen
  const engine = $state(loadEngine());
  $effect(() => saveEngine($state.snapshot(engine)));
  // The board's own network (KeptBoard's `network`): an analysis file's, so that the file's results show at once, then
  // the one chosen in the engine settings (design 21). The settings kept in the browser keep their network for every
  // other page, and the rest of them serve the board too. Null: the browser's network.
  let own = $state<string | null>(null);
  const settings = $derived(withBoardNetwork(engine, own));
  const budget = $derived(reviewVisits(engine)); // "Evaluate quality" searches to the review's depth
  // The engine, with the review's settings, and the GPU worker as the review has it (session.svelte.ts).
  const session = new EngineSession({ settings: () => settings, game: () => game, position: () => current,
                                      tracker: { track, engineError, networkName },
                                      // The network in use, put back when the one chosen does not load: the board's own,
                                      // kept with its tree, or the browser's (changeEngine)
                                      choice: boardChoice({ engine, own: () => own, setOwn: n => (own = n),
                                                            keep: n => void game?.setBoardNetwork(n) }) });
  /** A change in the engine settings: a network chosen is the board's own, kept with its tree, when the board has
   *  one (withBoardNetwork). The rest is the browser's. */
  function changeEngine(change: Partial<EngineSettings>) {
    const { network, ...rest } = change, ofBoard = !!own && network !== undefined;
    trackSettingChange(change, settings, ofBoard); // design 17
    if (!ofBoard) { Object.assign(engine, change); return; }
    own = network;
    void game?.setBoardNetwork(network);
    Object.assign(engine, rest);
  }
  // What the player opens again when the engine fails (boardAgain). It is the link from the time that a link's board
  // leaves the address until this browser keeps that board, the rules refuse it, or the player keeps their own.
  let again = $state<Again>("page");
  // The engine's failure shows as the site's line: the error goes in the report only
  const lines = $derived(sessionLines(session, undefined, again));
  const failure = $derived(error || lines.failure || unreadBoardLine(game, undefined, again));

  const data = $derived(game?.data(PLAYERS) ?? null);
  // The review of the main line, with labels only on the moves evaluated (design 21).
  const fullReview = $derived(data && review(data, "lead", LABEL_VISITS)); // every move's labels
  const R = $derived.by(() => {
    const g = game;
    if (!fullReview || !g) return null;
    const judged = g.judgedMain, keys = g.mainKeys;
    // A move waits for the searches of its Great (awaitsGreat) and shows its label once they end.
    return onlyJudged(fullReview, i => !!judged[keys[i + 1]] && !g.awaitsGreat(keys[i + 1]));
  });

  // The position on screen, kept for the next visit.
  $effect(() => {
    const key = pathKey(current);
    untrack(() => { if (game?.rulesReady) writeLocal(BOARD_AT_KEY, key); }); // storage blocked: the start next time
  });

  // A link's board, when the board kept here has moves of its own: the player chooses which to keep.
  const question = new ReplaceQuestion();
  const replace = { ask: question.ask, reopen: reloadPage }; // for a kept board not read (analysis.svelte.ts, readAgain)
  // An analysis file of several networks, or of a network that the site no longer ships: the player chooses one.
  const networkChoice = new NetworkChoice();

  /** The analysis to open, and where: the kept place (`at`, a path), or a brought line's place on the main line
   *  (`atMain`). How a brought line came (design 17): `imported` for a game from outside, `loaded` for saved work. None
   *  for the analysis kept here. */
  interface Opening {
    board: KeptBoard | null; at?: string[]; atMain?: number; imported?: ImportSource; loaded?: LoadSource;
    checkFailed?: boolean; // the engine failed in the check of what was brought, which sends its own report
  }
  // The ways in that this site's own pages name in the address (`via`): a pasted record, Constellation export or
  // position, and a tool's game that the player chose to analyze (Arrival), which are imports (sources.ts), an
  // analysis file (a load), and the board editor's position, the New menu's standard start and Openings' "Open in
  // Analysis" (neither: the site's own, design 17). Without one, `record=` and `position=` are another site's link, and
  // `packed=` a shared analysis.
  const OWN: string[] = ["editor", "new", "openings", "practice", "your_games"];
  /** The board kept in this browser as it opens (`board`), or why it cannot open (`gone`: a komi beyond the limit, or a
   *  start that no game reaches). A new board then opens, as Cyanotype's does for a kept board that it cannot open (its
   *  design 33), and replaces it in the store at its first change. A board brought replaces it at once: the notice
   *  then names no new board. `unread`: the browser failed to read the kept board. A new board opens then too, and a
   *  change of it is written only once the kept one is read (analysis.svelte.ts, readAgain), or the player
   *  replaces it (`replace`). A board brought asks before it replaces the one that was not read. */
  interface KeptOpening { board: KeptBoard | null; gone: string | null; unread: boolean }
  /** The board kept in this browser: its own network only while the site ships it (kept.ts, keptShipped). A kept board
   *  beyond the komi's limit (design 24), kept from a link before the link's check, does not open: the engine's numbers
   *  mean nothing beyond its cap, and a link or a file of the board would not open again. */
  async function keptBoard(): Promise<KeptOpening> {
    const read = await readKept<KeptBoard>(BOARD_ID), kept = keptShipped(read.kept, shipsNetwork);
    const gone = keptKomiProblem(kept);
    return { board: gone ? null : kept, gone, unread: read.unread };
  }
  // The engine's failure in a check that refuses nothing: of the kept board's start (reachedKept), or of the main line
  // of a link or a file (packedBoard)
  let keptFailure: unknown = null;
  /** The kept board (`kept`, from keptBoard), once the engine's `rules` find that a game can reach its set-up start:
   *  one kept before the check does not open (design 21). An engine that fails in the check says nothing of the start
   *  (answeredStartProblem): the board opens, as before the check, and the failure goes in the opening's report
   *  (`keptFailure`, boardOpens). */
  async function reachedKept(kept: KeptOpening, rules: Promise<EngineWorker>): Promise<KeptOpening> {
    const setUp = kept.board?.start;
    if (!setUp) return kept;
    const gone = await answeredStartProblem(await rules, setUp).catch(e => { keptFailure ??= e; return null; });
    return gone ? { board: null, gone, unread: false } : kept;
  }
  /** The analysis to open: one imported after the `#`, else the one kept in this browser (`stored`, from keptBoard). An
   *  imported one replaces the kept one, after the player agrees when the kept one has moves. It leaves the address at
   *  once, then the analytics start (design 22), and a reload keeps the analysis's own state. An analysis file's board
   *  comes with its network (`network`, which its address names: analysisFile.ts), and keeps it as its own. `rules`: the
   *  board's rules worker once it works, which checks the start of a link, of a file and of the kept board. */
  async function chooseBoard(stored: KeptOpening, network: string | null, rules: Promise<EngineWorker>): Promise<Opening> {
    const at = readLocal(BOARD_AT_KEY), keptAt = at ? at.split(" ") : [];
    const reached = reachedKept(stored, rules); // while a board brought is checked
    const hash = location.hash.slice(1);
    if (!holdsGame(hash)) {
      startAnalytics();
      const kept = await reached;
      notice = openingNotice(kept.gone, null, false);
      return { board: kept.board, at: keptAt };
    }
    const p = new URLSearchParams(hash), record = p.get("record"), position = p.get("position"), via = p.get("via");
    again = boardAgain(via);
    await replaceState("/analysis", {}); // async: the address changes only once it resolves
    startAnalytics();
    const brings = record !== null || position !== null; // moves or a start, not saved work
    const imported: ImportSource | undefined = !brings || OWN.includes(via ?? "") ? undefined
      : isImportSource(via) ? via : "site_link";
    const loaded: LoadSource | undefined = brings ? undefined : via === "analysis_file" ? via : "analysis_share_link";
    let brought: { board: KeptBoard; at: number };
    try {
      brought = record !== null ? await recordBoard(record, p.get("at"), position, "its start")
        : position !== null ? await positionBoard(position, "it")
        : await packedBoard(p.get("packed") ?? "", p.get("at"), rules);
    } catch (e) {
      // An engine that failed in a check (EngineFailed) refused nothing: the import or the load counts it as `engine`
      // (design 17), and the notice gives the failure's line, in a link's words for a link (inSiteWords).
      const kept = await reached, problem = inSiteWords(e, undefined, again);
      let refused: string;
      if (brings) {
        refused = boardRefusal(OWN.includes(via ?? "") ? "analyze" : "import", record !== null ? "record" : "position", problem);
        if (imported) trackImportFailed("analysis", imported, loadFailure(e, e instanceof BoardProblem ? e.failure : "link"));
      } else {
        const kind = loaded === "analysis_file" ? "file" : "link";
        refused = boardRefusal("load", kind, problem);
        trackLoadFailed(loaded!, loadFailure(e, kind));
      }
      notice = openingNotice(kept.gone, refused, false);
      // The engine's own words go in the report only, once the board's rules work. An engine that did not start fails
      // the board's start too, and that failure sends the one report (onMount).
      void rules.then(() => reportCheck(e, engineError));
      if (!(e instanceof EngineFailed)) again = "page"; // the link would be refused again
      return { board: kept.board, at: keptAt, checkFailed: e instanceof EngineFailed };
    }
    const kept = await reached;
    if ((kept.unread || kept.board?.nodes.length) && !(await question.ask())) {
      again = "page";
      if (kept.unread) reloadPage(); // to read and open the kept board
      return { board: kept.board, at: keptAt };
    }
    notice = openingNotice(kept.gone, null, true);
    return { board: network ? { ...brought.board, network } : brought.board, atMain: brought.at, imported, loaded };
  }
  /** A line brought that cannot open: an unreadable record (`record`), or a line refused by the rules or as a variant
   *  (`rejected`). */
  class BoardProblem extends Error {
    failure: "record" | "rejected";
    /** The Import's box that the problem is about, where the check can tell (ImportDialog.svelte). */
    box: ImportBox | undefined;
    constructor(message: string, failure: "record" | "rejected", box?: ImportBox) {
      super(message);
      this.failure = failure;
      this.box = box;
    }
  }
  /** A record brought to the board: checked as an import is (its variant, its start, then its moves by the engine's
   *  rules), and its line becomes the main line. `position` is its start when given apart, as the Import's position
   *  field gives it: the record's `Position` tag then must be the same or absent. A record without moves is refused by
   *  its reader. `what` names a start that no game reaches after the notice's colon (check.ts). The Import, which shows
   *  the problem alone, gives none. */
  async function recordBoard(text: string, at: string | null, position: string | null = null,
                             what?: Unreached): Promise<{ board: KeptBoard; at: number }> {
    let record: ReturnType<typeof parseRecord>;
    try { record = parseRecord(withStart(text, position)); } catch (e) { throw new BoardProblem(errorText(e), "record"); }
    const mismatch = givenStartProblem(record.tags, position, setUpStart);
    if (mismatch) throw new BoardProblem(mismatch, "rejected");
    if (position) record = { ...record, tags: { ...record.tags, Position: position } };
    const variant = variantProblem(record, "analysis");
    if (variant) throw new BoardProblem(variant, "rejected", "moves");
    const { problem, about } = await checkMoves(record, undefined, what);
    if (problem) throw new BoardProblem(problem, "rejected", about);
    return { board: boardOfRecord(record), at: linkAt(at) };
  }
  /** A position brought to the board, with no moves: the engine checks that it could occur (design 21). The standard
   *  start is no set-up start. `what` as recordBoard's. */
  async function positionBoard(position: string, what?: Unreached): Promise<{ board: KeptBoard; at: number }> {
    const start = setUpStart(position);
    const problem = start ? await checkPosition(start, what) : null;
    if (problem) throw new BoardProblem(problem, "rejected");
    return { board: { version: 2, main: [], nodes: [], ...(start ? { start } : {}) }, at: 0 };
  }
  /** A shared analysis or an analysis file brought to the board: a game can reach its set-up start, and the rules allow
   *  each move of its main line (design 21), by the board's own `rules`. An engine that fails in the start's check throws
   *  its failure, which is no refusal of the start. One that fails in the main line's check leaves the line to the
   *  board's load (broughtCheck.ts, linesProblem). */
  async function packedBoard(packed: string, at: string | null,
                             rules: Promise<EngineWorker>): Promise<{ board: KeptBoard; at: number }> {
    const read = readBoardLink(packed, at), worker = await rules;
    const problem = await linesProblem(read.board, read.board.start, {
      start: (start, what) => answeredStartProblem(worker, start, what), line: line => lineProblem(worker, line),
    }, e => { keptFailure ??= e; });
    if (problem) throw refusedGame(new BoardProblem(problem, "rejected"));
    return read;
  }

  onMount(async () => {
    try {
      const [, kept] = await Promise.all([session.load(), keptBoard()]);
      // The engine starts while the page chooses the board (an import may ask the player first): the analysis takes
      // the board's start once it is chosen. It starts with the network of the board that opens unless the player keeps
      // the board here: an analysis file's, which its address names, else the kept board's own. The chosen board's own
      // network then replaces it, if it differs.
      const hash = location.hash.slice(1), addressed = addressNetwork(new URLSearchParams(hash), shipsNetwork);
      own = holdsGame(hash) ? addressed : kept.board?.network ?? null;
      let rulesReady!: (rules: EngineWorker) => void; // the pool's rules work, for the checks of a start
      const opening = chooseBoard(kept, addressed, new Promise(resolve => (rulesReady = resolve)));
      // The board's start and komi (design 24) are the chosen board's.
      const g = await session.start(async pool => {
        rulesReady(pool.rules);
        const { board, atMain } = await opening;
        return new GameAnalysis(enclosure, pool, [], BOARD_ID, board?.start ?? null,
                                { komi: board?.komi, unread: kept.unread && atMain === undefined, // no board brought
                                  replace });
      }, async (g, pool) => {
        const chosen = await opening;
        own = chosen.board?.network ?? null;
        await g.start();
        const refused = chosen.board ? await g.loadBoard(chosen.board) : [];
        if (chosen.loaded) notice = leftOutNotice(notice, chosen.loaded === "analysis_file" ? "file" : "link", refused);
        boardOpens(g, keptFailure, !!chosen.checkFailed, engineError); // one report for one failure
        // The stored results of the board's lines, read before the board shows, as the review reads its own: the labels
        // and notes of the moves evaluated, and the hard positions' marks, come in the first frame, and do not move the
        // bar under the moves when they come (the layout shift). Reads only: the engine searches nothing more. The
        // search is the one that the rules worker names, the network the session's.
        const model = modelOf(session.manifest!, session.network)?.sha256;
        if (g.rulesReady && pool.search && model) await g.fromStore(pool.search, model).catch(() => {});
        // A link's board is now this browser's, unless the browser refuses it: a new load would lose it then
        if (chosen.atMain !== undefined && await g.keepWhole(again === "link")) again = "page";
        // The place to open: the link's on the main line, or the one kept here when it is still in the tree.
        const at = chosen.atMain !== undefined ? g.mainNames.slice(0, chosen.atMain)
          : chosen.at && (mainIndex(chosen.at, g.mainNames) !== null || pathKey(chosen.at) in g.branches) ? chosen.at : [];
        start = at;
        current = at;
        game = g;
      });
      if (!g) return; // the session ended, or a later start took its place
      // The board opened, and an import or a load when a line came with it (design 17).
      const chosen = await opening;
      track("analysis_open", { edges: range(g.mainNames.length, EDGE_RANGES) });
      if (chosen.imported) trackImport("analysis", chosen.imported, g.mainNames.length);
      if (chosen.loaded) trackLoad(chosen.loaded, g.mainNames.length);
      await session.sweep(g); // makes the engine ready, unless another network's pool does (EngineSession.sweep)
    } catch (e) {
      error = engineLine("unstarted", undefined, again);
      engineError(e, "load");
    }
  });
  onDestroy(() => session.end());

  // The board's Import and Load (designs 21 and 22): a position, moves or both pasted, checked here as an import is, or
  // an analysis file. Either goes after the `#`, and the page loads again, so that its opening checks it, asks before
  // it replaces the analysis kept here, and counts it.
  let importing = $state(false);
  // The position on screen in the notation, which the board editor starts from (Lichess's editor starts from its board).
  const onScreen = $derived.by(() => {
    const g = game;
    if (!g) return null;
    return g.positionAt(current)?.notation ?? null;
  });
  const editorHref = $derived(onScreen ? `/editor#${new URLSearchParams({ position: onScreen })}` : "/editor");
  // Practice from the position on screen (design 24): the board's set-up start when it has one, and the moves from the
  // start to the position on screen, as a record.
  const practiceHref = $derived(game ? practiceAddress(game.startPosition, current) : null);
  /** The New menu's standard start: a new analysis, after the board asks when it has moves. */
  function newBoard() {
    importAddress(String(new URLSearchParams({ position: STANDARD_START, via: "new" })));
  }
  function importAddress(hash: string) {
    void openPage(`/analysis#${hash}`);
  }
  /** The Import's position and moves (ImportDialog), checked: a problem throws, and the dialog shows it. An engine that
   *  fails in the check sends its report too. */
  async function importPasted(position: string, pasted: string) {
    try {
      await importChecked(position, pasted);
    } catch (e) {
      reportCheck(e, engineError);
      throw e;
    }
  }
  async function importChecked(position: string, pasted: string) {
    if (!pasted.trim()) {
      await positionBoard(position);
      importAddress(String(new URLSearchParams({ position, via: "pasted_position" })));
      return;
    }
    const read = readPasted(pasted, position || null);
    await recordBoard(read.recordText, null, position || null);
    importAddress(String(new URLSearchParams({ record: read.recordText, ...(position ? { position } : {}), via: position ? "pasted_position" : read.source })));
  }
  async function loadFile(file: File) {
    notice = "";
    const problem = await loadBoardFile(file, fileKind, text => openAnalysisFile(text, session.manifest, networkChoice.ask),
                                        address => importAddress(address.split("#")[1]));
    if (problem) {
      notice = problem;
      trackLoadFailed("analysis_file", "file");
    }
  }

  /** The board shared or exported (design 21): a link to it, or its record with the lines as variations. */
  async function exportAs(kind: ExportKind, unit: Unit): Promise<ExportResult | void> {
    const g = game, r = R;
    if (!g || !r) return;
    return deliverBoardExport(kind, {
      link: () => boardLink(location.origin, g.keptBoard(), mainIndex(current, g.mainNames) ?? 0),
      // The file names the board's network, which the board that opens it takes (design 21).
      file: () => exportAnalysis(g.keptBoard(), SITE_VERSION, shippedModels(session.manifest),
                                 fileEngine(session.manifest, session.network)),
      fileName: analysisFileName(),
      annotated: () => annotatedRecord({ R: r, unit, tags: startTags(g.startPosition, g.komi), result: "*",
                                         branches: wholeBranches(g, undefined, again), annotator: SITE_NAME,
                                         note: boardRecordNote(SITE_NAME, networkName(session.network), session.network) }),
    });
  }
</script>

<svelte:window onhashchange={openLinked} />

<PageMeta title="Analysis board · Hedge School"
          description="A free Enclosure Analysis board: play any line, from the standard start or a set-up start, and the engine in your browser searches the position on screen." />

{#if failure}
  <BoardFailure line={failure} class={MESSAGE} />
{:else if R && game && start}
  {@const g = game}
  <BoardLines back={lines.back} {notice} class={MESSAGE} />
  <NotKeptNote why={g.whyNotKept} what="analysis" />
  <ReviewView view={enclosureView} {R} game={g} deepVisits={engine.visits} onposition={path => (current = path)} {start}
              onplay={path => g.playLine(path)} reviewVisits={budget} labelVisits={LABEL_VISITS} engine={settings}
              onengine={changeEngine} ownSettings={own ? "analysis_file" : undefined}
              onfail={siteError} opensAgain={again}
              onfeature={name => trackOnce(`board ${name}`, "feature", { feature_name: name })} gpu={session.gpuView}
              board={{ judged: g.judgedMain, onmain: path => g.setMain(path) }}>
      {#snippet tools(unit)}
        <!-- Practice from the position on screen (design 24), as Lichess's "Continue from here": not a new board, so
             beside New, not in it. A robot's head, since the forward triangle is the step forward (design 06, item 4). -->
        <button class="btn-icon" disabled={!practiceHref} onclick={() => practiceHref && assignPage(practiceHref)}
                aria-label="Play the bot from here" title="Play the bot from here"><Icon name="bot" /></button>
        <NewMenu site={SITE_NAME} editor={editorHref} onstart={newBoard} onload={loadFile}
                 importer={{ open: () => (importing = true), hint: "A game record, finished or not, a list of edges, or a position." }} />
        <!-- Export (design 21): the analysis by link, as a file with the engine's results, or as the annotated record,
             labelled by the view's unit (@abstractclass/review/exports.ts, BOARD_EXPORTS). -->
        <ExportMenu icon run={kind => exportAs(kind, unit)} items={BOARD_EXPORTS}
                    ontrack={trackExport} onfail={siteError} />
      {/snippet}
    </ReviewView>
{:else}
  <!-- The board's skeleton until the board shows, from the prerendered page on (the review's, in its board form). -->
  {@render reviewSkeleton(enclosureView, false, loadDisplay().win === "gauge", PLAYERS, true)}
{/if}

<ReplaceAnalysis {question} />
<ChooseNetwork choice={networkChoice} />

<!-- The board's Import: a position, moves, or both pasted (design 21). An analysis file has its own Load. -->
<ImportDialog bind:open={importing} editor={editorHref} positionExample="A10-D10 Q10-T10 b1 0/0 0"
              movesExample={'1. D10-G10 2. N11-Q10 L10-N11 …'} moveWord="edges" onimport={importPasted} />
