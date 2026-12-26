<script lang="ts">
  // The Analysis board (Hedge School's design 21; docs/design/34-tak-site.md, "The Analysis board and its starts"): a
  // free board in the browser, from a line brought after the `#`: `#record=` (a record, whose moves become the main
  // line, and `&at=`, the place on it), `#position=` (a start in TPS: the empty board of a trained size from the New
  // menu, or a set-up position from the board editor or the Import), or the lines of a shared analysis or an analysis
  // file loaded (`#packed=`, game/board.ts, with `&at=`). A file's lines come with its network (`&network=`), which the
  // board keeps as its own. Each Tak board has its start in TPS: its size's empty board, or a set-up position (a
  // record's `TPS` tag, a link's or a file's). With no board kept here and none brought, the board is the empty 5x5
  // board, the size of most of playtak's games. "Play the bot from here" opens Practice from the position on screen.
  // The engine checks a record brought as the review checks a game: it plays each move from the record's start, and
  // confirms each flattening mark (review/recordCheck.ts). It reads a set-up start, brought alone or as a record's, and
  // checks that a game can reach it, so it analyzes no position that no game reaches. A record or a start that fails
  // leaves the board kept here, with a notice. One that passes asks first when the board kept here has moves, as Hedge
  // School's board does ("Replace your analysis?"). A board kept here that cannot open (game/board.ts,
  // keptBoardProblem, or a set-up start that no game reaches) gives way to a new board, with a notice.
  // The engine searches the position on screen only, and the moves the player asks to evaluate: no pass runs over the
  // line (GameAnalysis's board form). The tree is the player's: its first line is the main line, which "Make main line"
  // changes. One board in each browser, kept as the player leaves it. The engine's settings are the review's, on the
  // CPU (analysis/engineSettings.ts). The New menu starts the board again: from the standard start of each trained size,
  // the board editor, a position or moves imported (the komi comes with a record's `Komi` tag), or an analysis file. The
  // Export menu shares the board by link, or saves it as an analysis file or as an annotated record, with the board's
  // start (design 34, "The annotated record").
  // The page counts its events as Hedge School's board does (its design 17): the board's open, a line brought (an
  // import, or a load of saved work) and its failure, the engine's errors, the settings changed, the features used and
  // the exports. The analytics start once a line brought has left the address.
  import { assignPage, openLinked, openPage, reloadPage } from "@abstractclass/site/tabPage.svelte.ts";
  import { onDestroy, onMount, untrack } from "svelte";
  import { replaceState } from "$app/navigation";
  import ReviewView, { reviewSkeleton } from "@abstractclass/review/ReviewView.svelte";
  import ReplaceAnalysis, { ReplaceQuestion } from "@abstractclass/review/ReplaceAnalysis.svelte";
  import NotKeptNote from "@abstractclass/review/NotKeptNote.svelte";
  import ChooseNetwork, { NetworkChoice } from "@abstractclass/review/ChooseNetwork.svelte";
  import { GameAnalysis } from "@abstractclass/analysis/analysis.svelte.ts";
  import { LABEL_VISITS } from "@abstractclass/analysis/cache.ts";
  import { BOARD_ID, boardOfLine, keptShipped, openingNotice, readKept, type KeptBoard } from "@abstractclass/analysis/kept.ts";
  import { onlyJudged, review } from "@abstractclass/analysis/model.ts";
  import { EngineSession } from "@abstractclass/analysis/session.svelte.ts";
  import { lastMove, mainIndex, parentKey, pathKey } from "@abstractclass/analysis/tree.ts";
  import { linkAt } from "@abstractclass/analysis/boardLink.ts";
  import { modelOf } from "@abstractclass/engine/client.ts";
  import Icon from "@abstractclass/site/Icon.svelte";
  import { practiceHref as practiceAddress } from "@abstractclass/practice/practice.ts";
  import ExportMenu from "@abstractclass/review/ExportMenu.svelte";
  import NewMenu from "@abstractclass/review/NewMenu.svelte";
  import ImportDialog from "@abstractclass/review/ImportDialog.svelte";
  import { BOARD_EXPORTS, boardRecordNote, deliverBoardExport, wholeBranches, type ExportKind,
           type ExportResult } from "@abstractclass/review/exports.ts";
  import { addressNetwork, boardRefusal, fileEngine, loadBoardFile, shippedModels } from "@abstractclass/analysis/files.ts";
  import { holdsGame } from "@abstractclass/site/addressHash.ts";
  import { errorSentence, errorText } from "@abstractclass/engine/errors.ts";
  import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
  import { loadFailure, refusedGame } from "@abstractclass/analysis/games.ts";
  import { boardOpens, reportCheck } from "@abstractclass/site/checkReport.ts";
  import { boardAgain, engineLine, sessionLines, inSiteWords, unreadLine, type Again } from "@abstractclass/site/engineLines.ts";
  import { readLocal, writeLocal } from "@abstractclass/storage/local.ts";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import { EDGE_RANGES, range } from "@abstractclass/site/measure.ts";
  import { tak, type ReviewData, type Tak } from "#lib/review/tak.ts";
  import { ANALYSIS_PAGE_SCRIPT, boardLinkRead } from "#lib/review/pageMarks.ts";
  import { skeletonOpens } from "#lib/review/reserve.ts";
  import { takView } from "#lib/review/takView.ts";
  import { loadDisplay } from "#lib/review/display.ts";
  import { answeredStartProblem, checkRecord, checkStart, recordChecked, rulesBy }
    from "#lib/review/recordCheck.ts";
  import { boardChoice, loadEngine, networkName, reviewVisits, saveEngine, shipsNetwork, withBoardNetwork,
           type EngineSettings } from "#lib/analysis/engineSettings.ts";
  import { takeRecord, type GameRecord } from "#lib/game/record.ts";
  import { emptyBoard, setUpStart } from "#lib/game/tps.ts";
  import { TRAINED_SIZES } from "#lib/game/komi.ts";
  import { PRACTICE_RULES } from "#lib/practice/takumi.ts";
  import { givenStart, readPasted } from "#lib/game/paste.ts";
  import { tpsOf } from "#lib/board/position.ts";
  import { boardLink, boardOfRecord, boardTags, keptBoardProblem, readBoardLink } from "#lib/game/board.ts";
  import { analysisFileName, exportAnalysis, fileKind, openAnalysisFile } from "#lib/game/analysisFile.ts";
  import { annotatedRecord } from "#lib/review/annotate.ts";
  import { BOARD_AT_KEY, ENGINE_NAME, SITE_NAME, SITE_VERSION } from "#lib/site.ts";
  import { trackSettingChange } from "#lib/analysis/settingChanges.ts";
  import { engineError, startAnalytics, siteError, track, trackOnce } from "#lib/analytics.svelte.ts";
  import { isImportSource, trackExport, trackImport, trackImportFailed, trackLoad, trackLoadFailed, type ImportSource,
           type LoadSource } from "#lib/game/sources.ts";

  const MESSAGE = "box-content max-w-184 mx-auto my-8 px-4";
  const PLAYERS: ReviewData["players"] = { blue: "White", red: "Black" };
  /** The board with no board kept here and none brought: the empty 5x5 board, the size of most of playtak's games. */
  const NEW_BOARD: KeptBoard = boardOfLine([], emptyBoard(5));

  let game = $state<GameAnalysis<Tak> | null>(null);
  let error = $state("");
  let notice = $state(""); // a line brought, or a kept board (keptBoardProblem), that could not open
  let start = $state<string[] | null>(null); // where the view opens
  /** What the skeleton's cards hold: the new board's, then the kept board's at its place (keptBoard), or those of a board
   *  brought after the `#` (broughtOpens). */
  let opens = $state.raw(skeletonOpens(NEW_BOARD.start));
  let current = $state<string[]>([]); // the position on screen
  const engine = $state(loadEngine());
  $effect(() => saveEngine($state.snapshot(engine)));
  // The board's own network (KeptBoard's `network`): an analysis file's, so that the file's results show at once, then
  // the one chosen in the engine settings (Hedge School's design 21). The settings kept in the browser keep their
  // network for every other page, and the rest of them serve the board too. Null: the browser's network.
  let own = $state<string | null>(null);
  const settings = $derived(withBoardNetwork(engine, own));
  const budget = $derived(reviewVisits(engine)); // "Evaluate quality" searches to the review's depth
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
    trackSettingChange(change, settings, ofBoard); // Hedge School's design 17
    if (!ofBoard) { Object.assign(engine, change); return; }
    own = network;
    void game?.setBoardNetwork(network);
    Object.assign(engine, rest);
  }
  // What the player opens again when the engine fails (boardAgain). It is the link from the time that a link's board
  // leaves the address until this browser keeps that board, the rules refuse it, or the player keeps their own.
  let again = $state<Again>("page");
  // The engine's failure shows as the site's line: the error goes in the report only
  const lines = $derived(sessionLines(session, ENGINE_NAME, again));
  const failure = $derived(error || lines.failure);

  const data = $derived(game?.data(PLAYERS) ?? null);
  // The review of the main line, with labels only on the moves evaluated (Hedge School's design 21). Its losses are in
  // the flat margin, as the review's (design 34, "The lead").
  const fullReview = $derived(data && review(tak, data, "margin", LABEL_VISITS));
  const R = $derived.by(() => {
    const g = game;
    if (!fullReview || !g) return null;
    const judged = g.judgedMain, keys = g.mainKeys;
    return onlyJudged(fullReview, i => !!judged[keys[i + 1]] && !g.awaitsGreat(keys[i + 1]));
  });

  // The position on screen, kept for the next visit.
  $effect(() => {
    const key = pathKey(current);
    untrack(() => { if (game?.rulesReady) writeLocal(BOARD_AT_KEY, key); });
  });

  /** A board brought after the `#`: its tree, its place on the main line, what it is (for a notice), and the record
   *  whose moves the engine checks, else the start that the engine reads. */
  interface Brought { board: KeptBoard; at: number; kind: "record" | "position" | "link" | "file"; record?: GameRecord }
  /** What a board brought counts as (Hedge School's design 17): an import by its source, or a load of saved work.
   *  The address names the source (`via`): a tool's game or a pasted one from the import page, or the Import's paste.
   *  A record or a position with none is a link's. The site's own pages count as neither: the board editor's
   *  position, New's start, a practice game's "Analyze the game", and a practice game from a set-up start in Your
   *  games. */
  let imported: ImportSource | undefined, loaded: LoadSource | undefined;
  const OWN: string[] = ["editor", "new", "practice", "your_games"];
  /** Why the board kept here could not open, or null: openingNotice gives it. */
  let keptGone: string | null = null;
  /** The browser failed to read the board kept here: a new board opens, and a change of it is written only once the
   *  kept one is read (analysis.svelte.ts, readAgain), or the player replaces it (`replace`). A board brought asks
   *  before it replaces the one that was not read. */
  let keptUnread = false;
  /** Why a board brought could not open (refuse), or null: the board kept here opens in its place. */
  let refused: string | null = null;
  /** The board kept here, as it opens: its own network only while the site ships it (kept.ts, keptShipped). A kept
   *  board with no start of a trained size, or beyond its size's komi limit (game/board.ts, keptBoardProblem), does
   *  not open: a new board opens, and replaces it in the store at its first change. */
  async function keptBoard(): Promise<KeptBoard | null> {
    const read = await readKept<KeptBoard>(BOARD_ID), kept = keptShipped(read.kept, shipsNetwork);
    keptUnread = read.unread;
    const problem = keptBoardProblem(kept);
    if (!problem) {
      const at = readLocal(BOARD_AT_KEY) ?? "";
      if (kept && !holdsGame(location.hash))
        opens = skeletonOpens(kept.start, kept.nodes.some(([key]) => key === at) ? at.split(" ") : [], kept.komi);
      return kept;
    }
    keptGone = problem;
    return null;
  }
  /** The skeleton's cards for a board brought after the `#`, which chooseBoard reads once the engine's files come. A
   *  link gives its nodes and no main line: the board then follows each position's first node (GameAnalysis.reindex). A
   *  board that does not read has the new board's cards. */
  function broughtOpens(p: URLSearchParams) {
    const text = p.get("record"), position = p.get("position"), at = p.get("at");
    try {
      const board = text !== null ? boardOfRecord(takeRecord(text))
        : position !== null ? boardOfLine([], givenStart(position)) : readBoardLink(p.get("packed") ?? "", at).board;
      const first = (key: string) => board.nodes.filter(([k]) => parentKey(k) === key).sort((a, b) => a[1] - b[1])[0]?.[0];
      const line: string[] = [];
      for (let next = first(""); next && line.length < linkAt(at); next = first(next)) line.push(lastMove(next));
      opens = skeletonOpens(board.start, line, board.komi);
    } catch { /* chooseBoard says why */ }
  }
  /** The board kept here (`kept`, from keptBoard), at its kept place, and a board brought after the `#`, which leaves
   *  the address: a record's line, a start alone (`position`), or a link's or a file's lines, once they are read. The engine checks it before it
   *  replaces the kept board (recordCheck.ts). A file's lines come with its network (`network`, which its address
   *  names: analysisFile.ts), and the board keeps it as its own. */
  async function chooseBoard(kept: KeptBoard | null, network: string | null): Promise<{ kept: KeptBoard | null; at: string[]; brought?: Brought }> {
    const at = readLocal(BOARD_AT_KEY), keptAt = at ? at.split(" ") : [];
    if (!holdsGame(location.hash)) { startAnalytics(); return { kept, at: keptAt }; }
    const p = new URLSearchParams(location.hash.slice(1)), text = p.get("record"), packed = p.get("packed");
    const position = p.get("position");
    const via = p.get("via"), brings = text !== null || position !== null; // moves or a start, not saved work
    imported = !brings || OWN.includes(via ?? "") ? undefined : isImportSource(via) ? via : "site_link";
    loaded = brings ? undefined : via === "analysis_file" ? via : "analysis_share_link";
    again = boardAgain(via);
    await replaceState("/analysis", {}); // async: the address changes only once it resolves
    startAnalytics();
    if (text === null && position !== null) {
      try {
        return { kept, at: keptAt, brought: { board: boardOfLine([], givenStart(position)), at: 0, kind: "position" } };
      } catch (e) {
        refuse(errorText(e), "position", e);
        return { kept, at: keptAt };
      }
    }
    if (text === null) {
      const kind = loaded === "analysis_file" ? "file" : "link";
      try {
        const read = readBoardLink(packed ?? "", p.get("at"));
        return { kept, at: keptAt, brought: { ...read, board: network ? { ...read.board, network } : read.board, kind } };
      } catch (e) {
        refuse(errorText(e), kind, e);
        return { kept, at: keptAt };
      }
    }
    try {
      const record = takeRecord(text);
      return { kept, at: keptAt, brought: { board: boardOfRecord(record), at: linkAt(p.get("at")), kind: "record", record } };
    } catch (e) {
      refuse(errorText(e), "record", e);
      return { kept, at: keptAt };
    }
  }
  /** A board brought that cannot open: the board kept here opens, and openingNotice says why. The failure counts by
   *  why, its error `e` (@abstractclass/analysis/games.ts, loadFailure): a line that the engine's rules refuse
   *  (`rejected`), an engine that failed in the check (`engine`), else a link, a file or a record that does not read. */
  function refuse(problem: string, kind: Brought["kind"], e: unknown) {
    if (loaded) trackLoadFailed(loaded, loadFailure(e, kind === "file" ? "file" : "link"));
    if (imported) trackImportFailed("analysis", imported, loadFailure(e, kind === "link" ? "link" : "record"));
    refused = boardRefusal(kind === "record" || kind === "position" ? "open" : "load", kind, problem);
  }
  // A board brought, when the board kept here has moves of its own: the player chooses which to keep.
  const question = new ReplaceQuestion();
  const replace = { ask: question.ask, reopen: reloadPage }; // for a kept board not read (analysis.svelte.ts, readAgain)
  // An analysis file of several networks, or of a network that the site no longer ships: the player chooses one.
  const networkChoice = new NetworkChoice();

  onMount(async () => {
    if (holdsGame(location.hash)) broughtOpens(new URLSearchParams(location.hash.slice(1)));
    boardLinkRead(); // in the same task, so the first cards on screen are the link's
    try {
      const [, kept] = await Promise.all([session.load(), keptBoard()]);
      // The engine starts with the network of the board that opens unless the board kept here stays: an analysis
      // file's, which its address names, else the kept board's own. The chosen board's own network then replaces it, if
      // it differs.
      const addressed = addressNetwork(new URLSearchParams(location.hash.slice(1)), shipsNetwork);
      own = holdsGame(location.hash) ? addressed : kept?.network ?? null;
      const opening = chooseBoard(kept, addressed);
      let board: KeptBoard = NEW_BOARD, brought: Brought | undefined, keptAt: string[] = [];
      let why: unknown = null; // why what was brought cannot open: an EngineFailed has sent its own report
      let keptFailure: unknown = null; // the engine's failure in the check of the kept board's start
      // The analysis starts from the board's start, so the engine's rules check a board brought first, once they work:
      // a record's moves from its start, or a link's or a file's set-up start. Only a board that they accept replaces
      // the board kept here.
      const g = await session.start(async pool => {
        const chosen = await opening, b = chosen.brought, rules = rulesBy(pool.rules);
        // A kept board whose set-up start no game reaches does not open, as a kept board that keptBoard refuses: a new
        // board opens, and replaces it in the store at its first change. An engine that fails in the check says nothing
        // of the start (answeredStartProblem): the board opens, as before the check, and the failure goes in the
        // opening's report (boardOpens).
        let kept = chosen.kept;
        const keptSetUp = setUpStart(kept?.start);
        const keptProblem = keptSetUp
          ? await answeredStartProblem(rules, keptSetUp, "its start").catch(e => { keptFailure = e; return null; })
          : null;
        if (keptProblem) {
          keptGone = keptProblem;
          kept = null;
        }
        // The notice says what cannot open, so the problem names the start by it: "this position: no game can reach
        // it", "this link: no game can reach its start". A link's or a file's start goes by the engine's answer only:
        // an engine that fails in its check refuses no start, but the board brought does not open either. A record and
        // a position alone go by the engine's answer too (recordCheck.ts), as on Hedge School. Each failure's notice
        // gives Takumi's line for it (inSiteWords), and each failure counts as `engine`.
        const setUp = setUpStart(b?.board.start), alone = b?.kind === "record" || b?.kind === "position";
        let problem: string | null = null;
        try {
          problem = !b ? null : b.record ? (await recordChecked(rules, b.record)).problem
            : setUp ? await answeredStartProblem(rules, setUp, alone ? "it" : "its start") : null;
          if (problem) why = refusedGame(new Error(problem));
        } catch (e) {
          problem = errorText(inSiteWords(e, ENGINE_NAME, again));
          reportCheck(e, engineError); // the engine's own words go in the report only
          why = e;
        }
        if (b && problem) refuse(problem, b.kind, why);
        brought = b && !problem && (!(keptUnread || kept?.nodes.length) || await question.ask()) ? b : undefined;
        if (!brought && !(why instanceof EngineFailed)) again = "page"; // refused, or the player keeps their own
        // "Keep mine" over a kept board that the browser did not read: the page loads again, to read and open it
        if (keptUnread && b && !problem && !brought) reloadPage();
        notice = openingNotice(keptGone, refused, !!brought);
        board = brought?.board ?? kept ?? NEW_BOARD;
        own = board.network ?? null;
        keptAt = chosen.at;
        // The board's start (its size) and komi are the chosen board's.
        return new GameAnalysis(tak, pool, [], BOARD_ID, board.start ?? null,
                                { komi: board.komi, unread: keptUnread && !brought, replace });
      }, async (g, pool) => {
        await g.start();
        await g.loadBoard(board);
        boardOpens(g, keptFailure, why instanceof EngineFailed, engineError); // one report for one failure
        const model = modelOf(session.manifest!, session.network)?.sha256;
        if (g.rulesReady && pool.search && model) await g.fromStore(pool.search, model).catch(() => {});
        // A brought board is now this browser's, unless the browser refuses it: a new load would lose it then
        if (brought && await g.keepWhole(again === "link")) again = "page";
        const at = brought ? g.mainNames.slice(0, brought.at)
          : mainIndex(keptAt, g.mainNames) !== null || pathKey(keptAt) in g.branches ? keptAt : [];
        start = at;
        current = at;
        game = g;
      });
      if (!g) return;
      // The board opened, and an import or a load when a line came with it, which the player kept
      track("analysis_open", { edges: range(g.mainNames.length, EDGE_RANGES) });
      if (brought && imported) trackImport("analysis", imported, g.mainNames.length);
      if (brought && loaded) trackLoad(loaded, g.mainNames.length);
      await session.sweep(g); // makes the engine ready, unless another network's pool does (EngineSession.sweep)
    } catch (e) {
      error = engineLine("unstarted", ENGINE_NAME, again);
      engineError(e, "load");
    }
  });
  onDestroy(() => session.end());

  /** The New menu's standard start of `size`: a board brought after the `#`, as on Hedge School. The page's opening asks
   *  first where the board kept here has moves (Hedge School's design 21, item 5), and the board takes the place of a
   *  kept board that cannot open, with the short notice (its design 24, item 15). */
  function newBoard(size: number) {
    importAddress(new URLSearchParams({ position: emptyBoard(size), via: "new" }));
  }
  /** The standard starts in the New menu, in the glossary's words for the sizes. */
  const STARTS = TRAINED_SIZES.map(n => ({ size: `${n} × ${n}`, onselect: () => newBoard(n) }));

  // The position on screen, which the board editor starts from in TPS (Lichess's editor starts from its board).
  const onScreen = $derived(game?.positionAt(current));
  const editorHref = $derived(onScreen ? `/editor#${new URLSearchParams({ position: tpsOf(onScreen) })}` : "/editor");
  /** Practice's address from the position on screen: the board's start and the moves to it (design 24, item 4). */
  const practiceHref = $derived(game ? practiceAddress(game.startPosition, current, PRACTICE_RULES) : null);
  /** The size of the board on screen: a plain list of moves imported with no position and no size is of this size. */
  const boardSize = $derived(onScreen?.size ?? 5);

  // The board's Import (Hedge School's design 21, item 5): a position in TPS, moves or both pasted, checked here by the
  // engine's rules in a worker of their own, as an import is. Then they go after the `#`, and the page loads again, so
  // that its opening checks them with the board's rules and asks before it replaces the analysis kept here. A record's
  // `Komi` tag gives the board its komi, in the trained range of its size (game/komi.ts), which the reader checks.
  let importing = $state(false);
  /** The Import's refusal of `what` ("this position", "these moves"), and why, as one sentence. */
  const importRefusal = (what: string, why: unknown) => new Error(`${SITE_NAME} cannot open ${what}: ${errorSentence(why)}`);
  /** An engine that fails in the Import's check of `what`: its report, and the refusal that the dialog shows. */
  function failedCheck(what: string, e: unknown): Error {
    reportCheck(e, engineError);
    return importRefusal(what, e);
  }
  async function importPasted(position: string, pasted: string) {
    if (!pasted.trim()) {
      let start: string;
      try {
        start = givenStart(position);
      } catch (e) {
        throw importRefusal("this position", e);
      }
      // An engine that fails in the check refuses nothing: its line, in the same frame (recordCheck.ts)
      const problem = setUpStart(start)
        ? await checkStart(start).catch(e => { throw failedCheck("this position", e); }) : null;
      if (problem) throw importRefusal("this position", problem);
      importAddress(new URLSearchParams({ position: start, via: "pasted_position" }));
      return;
    }
    const read = readPasted(pasted, position || null, boardSize);
    const { problem } = await checkRecord(read.record, "their start")
      .catch(e => { throw failedCheck("these moves", e); });
    if (problem) throw importRefusal("these moves", problem);
    importAddress(new URLSearchParams({ record: read.recordText, via: position ? "pasted_position" : "pasted_record" }));
  }
  function importAddress(hash: URLSearchParams) {
    void openPage(`/analysis#${hash}`);
  }

  /** An analysis file loaded from the New menu: its results go to this browser's store, and its lines to the board's
   *  address, so that the page's opening reads them and asks before it replaces the board kept here. A review file
   *  loads in the Review tab, as on Hedge School. */
  async function loadFile(file: File) {
    notice = "";
    const problem = await loadBoardFile(file, fileKind, text => openAnalysisFile(text, session.manifest, networkChoice.ask),
                                        address => { // `/analysis#packed=…`
                                          void openPage(address);
                                        });
    if (problem) {
      notice = problem;
      trackLoadFailed("analysis_file", "file");
    }
  }

  /** The board shared or exported (Hedge School's design 21, item 7): a link to it, its analysis file, or its record with
   *  the lines as branches. */
  async function exportAs(kind: ExportKind): Promise<ExportResult | void> {
    const g = game, r = R;
    if (!g || !r) return;
    return deliverBoardExport(kind, {
      link: () => boardLink(location.origin, g.keptBoard(), mainIndex(current, g.mainNames) ?? 0),
      // The file names the board's network, which the board that opens it takes (Hedge School's design 21).
      file: () => exportAnalysis(g.keptBoard(), SITE_VERSION, shippedModels(session.manifest),
                                 fileEngine(session.manifest, session.network)),
      fileName: analysisFileName(),
      annotated: () => {
        const engine = networkName(session.network);
        return annotatedRecord({ R: r, unit: "turn", tags: boardTags(g.startPosition, g.komi), result: "*",
                                 branches: wholeBranches(g, ENGINE_NAME, again),
                                 note: boardRecordNote(SITE_NAME, engine, session.network), engine });
      },
    });
  }
</script>

<svelte:window onhashchange={openLinked} />
<!-- Before the first paint: whether the address brings a board (pageMarks.ts) -->
<svelte:head>{@html `<script>${ANALYSIS_PAGE_SCRIPT}</script>`}</svelte:head>

<PageMeta title="Analysis board · {SITE_NAME}"
          description="A free Tak Analysis board: play any line, and {ENGINE_NAME}, the engine in your browser, searches the position on screen." />

{#if failure}
  <p class="{MESSAGE} text-error" role="alert">{failure}</p>
{:else if game?.error && !game.rulesReady}
  <p class="{MESSAGE} text-error" role="alert">{unreadLine(game, "board", ENGINE_NAME, again)}</p>
{:else if R && game && start}
  {@const g = game}
  {#if lines.back}<p class="{MESSAGE} mb-0 text-error" role="alert">{lines.back}</p>{/if}
  {#if notice}<p class="{MESSAGE} mb-0 error-quote" role="alert">{notice}</p>{/if}
  <NotKeptNote why={g.whyNotKept} what="analysis" />
  <ReviewView view={takView} {R} game={g} deepVisits={engine.visits} onposition={path => (current = path)} {start}
              onplay={path => g.playLine(path)} reviewVisits={budget} labelVisits={LABEL_VISITS} engine={settings}
              onengine={changeEngine} ownSettings={own ? "analysis_file" : undefined}
              onfail={siteError} opensAgain={again}
              onfeature={name => trackOnce(`board ${name}`, "feature", { feature_name: name })}
              board={{ judged: g.judgedMain, onmain: path => g.setMain(path) }}>
    {#snippet tools()}
      <button class="btn-icon" disabled={!practiceHref} onclick={() => practiceHref && assignPage(practiceHref)}
              aria-label="Play the bot from here" title="Play the bot from here"><Icon name="bot" /></button>
      <!-- New (Hedge School's design 21): the standard start of each trained size, the board editor from the position
           on screen, a position or moves imported, or an analysis file. -->
      <NewMenu site={SITE_NAME} editor={editorHref} starts={STARTS} onload={loadFile}
               importer={{ open: () => (importing = true), hint: "A game record, finished or not, a list of moves, or a position in TPS." }} />
      <!-- Export: the link, the analysis file, or the annotated record. -->
      <ExportMenu icon run={exportAs} items={BOARD_EXPORTS} ontrack={trackExport} onfail={siteError} />
    {/snippet}
  </ReviewView>
{:else}
  {@render reviewSkeleton({ ...takView, opens }, false, loadDisplay().win === "gauge", PLAYERS, true)}
{/if}

<ReplaceAnalysis {question} />
<ChooseNetwork choice={networkChoice} />

<!-- The board's Import: a position in TPS, moves, or both pasted (Hedge School's design 21). An analysis file has its own
     Load. The examples: the standard start of 6x6, and the first moves of a record made by hand. -->
<ImportDialog bind:open={importing} editor={editorHref} positionExample="x6/x6/x6/x6/x6/x6 1 1"
              movesExample={'[Size "6"]\n[Komi "2"]\n1. a1 f6\n2. c3 d4 …'} moveWord="moves" onimport={importPasted} />
