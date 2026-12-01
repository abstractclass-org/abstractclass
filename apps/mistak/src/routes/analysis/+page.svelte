<script lang="ts">
  // The Analysis board (Hedge School's design 21; docs/design/34-tak-site.md, "The Analysis board and its starts"): a
  // free board in the browser, from a line brought after the `#`: `#record=` (a record, whose moves become the main
  // line, and `&at=`, the place on it), or the lines of a shared analysis or an analysis file loaded (`#packed=`,
  // game/board.ts, with `&at=`). A file's lines come with its network (`&network=`), which the board keeps as its own.
  // Each Tak board has its start in TPS: its size's empty board, or a set-up position that a link or a file carries
  // (game/board.ts). With no board kept here and none brought, the board is the empty 5x5 board, the size of most of
  // playtak's games. The board's starts (the standard start of each trained size, the board editor, the Import) come
  // with design 34's ticket 19, and "Play the bot from here" with Practice.
  // The engine checks a record brought as the review checks a game: it plays each move from the record's start, and
  // confirms each flattening mark (review/recordCheck.ts). It reads a set-up start, brought alone or as a record's, and
  // checks that a game can reach it, so it analyzes no position that no game reaches. A record or a start that fails
  // leaves the board kept here, with a notice. One that passes asks first when the board kept here has moves, as Hedge
  // School's board does ("Replace your analysis?"). A board kept here that cannot open (game/board.ts,
  // keptBoardProblem, or a set-up start that no game reaches) gives way to a new board, with a notice.
  // The engine searches the position on screen only, and the moves the player asks to evaluate: no pass runs over the
  // line (GameAnalysis's board form). The tree is the player's: its first line is the main line, which "Make main line"
  // changes. One board in each browser, kept as the player leaves it. The engine's settings are the review's, on the
  // CPU (analysis/engineSettings.ts). The New menu loads an analysis file. The Export menu shares the board by link, or
  // saves it as an analysis file. The annotated record waits for its own ticket (abscls-shfz.18.13).
  // The page counts its events as Hedge School's board does (its design 17): the board's open, a line brought (an
  // import, or a load of saved work) and its failure, the engine's errors, the settings changed, the features used and
  // the exports. The analytics start once a line brought has left the address.
  import { onDestroy, onMount, untrack } from "svelte";
  import { replaceState } from "$app/navigation";
  import ReviewView, { reviewSkeleton } from "@abstractclass/review/ReviewView.svelte";
  import ReplaceAnalysis, { ReplaceQuestion } from "@abstractclass/review/ReplaceAnalysis.svelte";
  import ChooseNetwork, { NetworkChoice } from "@abstractclass/review/ChooseNetwork.svelte";
  import { GameAnalysis } from "@abstractclass/analysis/analysis.svelte.ts";
  import { LABEL_VISITS } from "@abstractclass/analysis/cache.ts";
  import { BOARD_ID, boardOfLine, keptBoardNotice, keptShipped, type KeptBoard } from "@abstractclass/analysis/kept.ts";
  import { onlyJudged, review } from "@abstractclass/analysis/model.ts";
  import { EngineSession } from "@abstractclass/analysis/session.svelte.ts";
  import { mainIndex, pathKey } from "@abstractclass/analysis/tree.ts";
  import { linkAt } from "@abstractclass/analysis/boardLink.ts";
  import { modelOf } from "@abstractclass/engine/client.ts";
  import ExportMenu from "@abstractclass/review/ExportMenu.svelte";
  import NewMenu from "@abstractclass/review/NewMenu.svelte";
  import { BOARD_EXPORTS, deliverBoardExport, type ExportKind, type ExportResult } from "@abstractclass/review/exports.ts";
  import { addressNetwork, boardRefusal, fileEngine, loadBoardFile, shippedModels } from "@abstractclass/analysis/files.ts";
  import { holdsGame } from "@abstractclass/site/addressHash.ts";
  import { errorText } from "@abstractclass/engine/errors.ts";
  import { engineLine, unreadLine } from "@abstractclass/site/engineLines.ts";
  import { STORES, dbGet, dbPut } from "@abstractclass/storage/db.ts";
  import { readLocal, writeLocal } from "@abstractclass/storage/local.ts";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import { EDGE_RANGES, range } from "@abstractclass/site/measure.ts";
  import { tak, type ReviewData, type Tak } from "#lib/review/tak.ts";
  import { takView } from "#lib/review/takView.ts";
  import { loadDisplay } from "#lib/review/display.ts";
  import { recordChecked, rulesBy, startProblem } from "#lib/review/recordCheck.ts";
  import { loadEngine, networkName, reviewVisits, saveEngine, shipsNetwork, withBoardNetwork,
           type EngineSettings } from "#lib/analysis/engineSettings.ts";
  import { takeRecord, type GameRecord } from "#lib/game/record.ts";
  import { emptyBoard, setUpStart } from "#lib/game/tps.ts";
  import { boardLink, boardOfRecord, keptBoardProblem, readBoardLink } from "#lib/game/board.ts";
  import { analysisFileName, exportAnalysis, fileKind, openAnalysisFile } from "#lib/game/analysisFile.ts";
  import { BOARD_AT_KEY, ENGINE_NAME, SITE_NAME, SITE_VERSION } from "#lib/site.ts";
  import { trackSettingChange } from "#lib/analysis/settingChanges.ts";
  import { engineError, startAnalytics, siteError, track, trackOnce } from "#lib/analytics.svelte.ts";
  import { isImportSource, trackExport, trackImport, trackImportFailed, trackLoad, trackLoadFailed, type ImportSource,
           type LoadSource } from "#lib/game/sources.ts";

  const MESSAGE = "box-content max-w-184 mx-auto my-8 px-4";
  const PLAYERS: ReviewData["players"] = { blue: "White", red: "Black" };
  /** The board with no board kept here and none brought: the empty 5x5 board, the size of most of playtak's games. */
  const NEW_BOARD: KeptBoard = boardOfLine([], emptyBoard(5));
  /** The Export menu: the link and the analysis file. The annotated record waits for abscls-shfz.18.13. */
  const EXPORTS = BOARD_EXPORTS.filter(([kind]) => kind !== "record_copy" && kind !== "record_file");

  let game = $state<GameAnalysis<Tak> | null>(null);
  let error = $state("");
  let notice = $state(""); // a line brought, or a kept board (keptBoardProblem), that could not open
  let start = $state<string[] | null>(null); // where the view opens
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
                                      tracker: { track, engineError, networkName } });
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
  // The engine's failure shows as the site's line: the error goes in the report only
  const failure = $derived(error || (session.error && engineLine("unstarted", ENGINE_NAME)));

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
  interface Brought { board: KeptBoard; at: number; kind: "record" | "link" | "file"; record?: GameRecord }
  /** What a board brought counts as (Hedge School's design 17): an import by its source, or a load of saved work.
   *  The address names the source (`via`): a tool's game or a pasted one from the import page. A record with none is
   *  a link's. */
  let imported: ImportSource | undefined, loaded: LoadSource | undefined;
  /** Why the board kept here could not open, or null: openingNotice gives it. */
  let keptGone: string | null = null;
  /** Why a board brought could not open (refuse), or null: the board kept here opens in its place. */
  let refused: string | null = null;
  /** The board kept here, as it opens: its own network only while the site ships it (kept.ts, keptShipped). A kept
   *  board with no start of a trained size, or beyond its size's komi limit (game/board.ts, keptBoardProblem), does
   *  not open: a new board opens, and replaces it in the store at its first change. */
  async function keptBoard(): Promise<KeptBoard | null> {
    const kept = keptShipped((await dbGet<KeptBoard>(STORES.branches, BOARD_ID)) ?? null, shipsNetwork);
    const problem = keptBoardProblem(kept);
    if (!problem) return kept;
    keptGone = problem;
    return null;
  }
  /** The board kept here (`kept`, from keptBoard), at its kept place, and a board brought after the `#`, which leaves
   *  the address: a record's line, or a link's or a file's lines, once they are read. The engine checks it before it
   *  replaces the kept board (recordCheck.ts). A file's lines come with its network (`network`, which its address
   *  names: analysisFile.ts), and the board keeps it as its own. */
  async function chooseBoard(kept: KeptBoard | null, network: string | null): Promise<{ kept: KeptBoard | null; at: string[]; brought?: Brought }> {
    const at = readLocal(BOARD_AT_KEY), keptAt = at ? at.split(" ") : [];
    const p = new URLSearchParams(location.hash.slice(1)), text = p.get("record"), packed = p.get("packed");
    if (text === null && packed === null) { startAnalytics(); return { kept, at: keptAt }; }
    await replaceState("/analysis", {}); // async: the address changes only once it resolves
    startAnalytics();
    const via = p.get("via");
    imported = text === null ? undefined : isImportSource(via) ? via : "site_link";
    loaded = text !== null ? undefined : via === "analysis_file" ? via : "analysis_share_link";
    if (text === null) {
      const kind = loaded === "analysis_file" ? "file" : "link";
      try {
        const read = readBoardLink(packed ?? "", p.get("at"));
        return { kept, at: keptAt, brought: { ...read, board: network ? { ...read.board, network } : read.board, kind } };
      } catch (e) {
        refuse(errorText(e), kind);
        return { kept, at: keptAt };
      }
    }
    try {
      const record = takeRecord(text);
      return { kept, at: keptAt, brought: { board: boardOfRecord(record), at: linkAt(p.get("at")), kind: "record", record } };
    } catch (e) {
      refuse(errorText(e), "record");
      return { kept, at: keptAt };
    }
  }
  /** A board brought that cannot open: the board kept here opens, and openingNotice says why. The failure counts by
   *  why: a link or a file that does not read, a record that does not read, or a line that the engine's rules refuse
   *  (`rules`). */
  function refuse(problem: string, kind: Brought["kind"], rules = false) {
    if (loaded) trackLoadFailed(loaded, rules ? "rejected" : kind === "file" ? "file" : "link");
    if (imported) trackImportFailed("analysis", imported, rules ? "rejected" : kind === "record" ? "record" : "link");
    refused = boardRefusal(kind === "record" ? "open" : "load", kind, problem);
  }
  /** The opening's notice, once the board is chosen, in Hedge School's words and order: the notice of the board kept
   *  here that cannot open (keptGone), which names the new board in its place, then the refusal of a board brought
   *  (refuse). A refusal alone says that the board kept here is on screen. A board brought (`replaced`: a link or an
   *  analysis file) takes the place of a kept board that cannot open, and the notice then names no new board. */
  function openingNotice(replaced: boolean): string {
    const gone = keptGone ? keptBoardNotice(keptGone, replaced) : "";
    if (!refused) return gone;
    return gone ? `${gone} ${refused}` : `${refused} Your own analysis is here instead.`;
  }
  // A board brought, when the board kept here has moves of its own: the player chooses which to keep.
  const question = new ReplaceQuestion();
  // An analysis file of several networks, or of a network that the site no longer ships: the player chooses one.
  const networkChoice = new NetworkChoice();

  onMount(async () => {
    try {
      const [, kept] = await Promise.all([session.load(), keptBoard()]);
      // The engine starts with the network of the board that opens unless the board kept here stays: an analysis
      // file's, which its address names, else the kept board's own. The chosen board's own network then replaces it, if
      // it differs.
      const addressed = addressNetwork(new URLSearchParams(location.hash.slice(1)), shipsNetwork);
      own = holdsGame(location.hash) ? addressed : kept?.network ?? null;
      const opening = chooseBoard(kept, addressed);
      let board: KeptBoard = NEW_BOARD, brought: Brought | undefined, keptAt: string[] = [];
      // The analysis starts from the board's start, so the engine's rules check a board brought first, once they work:
      // a record's moves from its start, or a link's or a file's set-up start. Only a board that they accept replaces
      // the board kept here.
      const g = await session.start(async pool => {
        const chosen = await opening, b = chosen.brought, rules = rulesBy(pool.rules);
        // A kept board whose set-up start no game reaches does not open, as a kept board that keptBoard refuses: a new
        // board opens, and replaces it in the store at its first change.
        let kept = chosen.kept;
        const keptSetUp = setUpStart(kept?.start);
        const keptProblem = keptSetUp ? await startProblem(rules, keptSetUp, "its start") : null;
        if (keptProblem) {
          keptGone = keptProblem;
          kept = null;
        }
        const broughtSetUp = setUpStart(b?.board.start);
        const problem = !b ? null : b.record ? (await recordChecked(rules, b.record)).problem
          : broughtSetUp ? await startProblem(rules, broughtSetUp, "its start") : null;
        if (b && problem) refuse(problem, b.kind, true);
        brought = b && !problem && (!kept?.nodes.length || await question.ask()) ? b : undefined;
        notice = openingNotice(!!brought);
        board = brought?.board ?? kept ?? NEW_BOARD;
        own = board.network ?? null;
        keptAt = chosen.at;
        // The board's start (its size) and komi are the chosen board's.
        return new GameAnalysis(tak, pool, [], BOARD_ID, board.start ?? null, { komi: board.komi });
      }, async (g, pool) => {
        await g.start();
        await g.loadBoard(board);
        const model = modelOf(session.manifest!, session.network)?.sha256;
        if (g.rulesReady && pool.search && model) await g.fromStore(pool.search, model).catch(() => {});
        if (brought) await dbPut(STORES.branches, BOARD_ID, g.keptBoard()); // a brought board is now this browser's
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
      await g.sweep(); // the board's sweep makes the engine ready
    } catch (e) {
      error = engineLine("unstarted", ENGINE_NAME);
      engineError(e, "load");
    }
  });
  onDestroy(() => session.end());

  /** An analysis file loaded from the New menu: its results go to this browser's store, and its lines to the board's
   *  address, so that the page's opening reads them and asks before it replaces the board kept here. A review file
   *  loads in the Review tab, as on Hedge School. */
  async function loadFile(file: File) {
    notice = "";
    const problem = await loadBoardFile(file, fileKind, text => openAnalysisFile(text, session.manifest, networkChoice.ask),
                                        address => { // `/analysis#packed=…`
                                          history.replaceState(null, "", address);
                                          location.reload();
                                        });
    if (problem) {
      notice = problem;
      trackLoadFailed("analysis_file", "file");
    }
  }

  /** The board shared or exported (Hedge School's design 21, item 7): a link to it, or its analysis file. */
  async function exportAs(kind: ExportKind): Promise<ExportResult | void> {
    const g = game;
    if (!g) return;
    return deliverBoardExport(kind, {
      link: () => boardLink(location.origin, g.keptBoard(), mainIndex(current, g.mainNames) ?? 0),
      // The file names the board's network, which the board that opens it takes (Hedge School's design 21).
      file: () => exportAnalysis(g.keptBoard(), SITE_VERSION, shippedModels(session.manifest),
                                 fileEngine(session.manifest, session.network)),
      fileName: analysisFileName(),
      annotated: () => { throw new Error("the board has no annotated record yet"); },
    });
  }
</script>

<PageMeta title="Analysis board · {SITE_NAME}"
          description="A free Tak Analysis board: play any line, and {ENGINE_NAME}, the engine in your browser, searches the position on screen." />

{#if failure}
  <p class="{MESSAGE} text-blunder" role="alert">{failure}</p>
{:else if game?.error && !game.rulesReady}
  <p class="{MESSAGE} text-blunder" role="alert">{unreadLine(game, "board", ENGINE_NAME)}</p>
{:else if R && game && start}
  {@const g = game}
  {#if notice}<p class="{MESSAGE} mb-0 text-blunder" role="alert">{notice}</p>{/if}
  <ReviewView view={takView} {R} game={g} deepVisits={engine.visits} onposition={path => (current = path)} {start}
              onplay={path => g.playLine(path)} reviewVisits={budget} labelVisits={LABEL_VISITS} engine={settings}
              onengine={changeEngine} ownSettings={own ? "analysis_file" : undefined}
              onfail={siteError}
              onfeature={name => trackOnce(`board ${name}`, "feature", { feature_name: name })}
              board={{ judged: g.judgedMain, onmain: path => g.setMain(path) }}>
    {#snippet tools()}
      <!-- New (Hedge School's design 21): an analysis file. The standard starts, the board editor and the Import come
           with design 34's ticket 19. -->
      <NewMenu site={SITE_NAME} onload={loadFile} />
      <!-- Export: the link or the analysis file. -->
      <ExportMenu icon run={exportAs} items={EXPORTS} ontrack={trackExport} onfail={siteError} />
    {/snippet}
  </ReviewView>
{:else}
  {@render reviewSkeleton(takView, false, loadDisplay().win === "gauge", PLAYERS, true)}
{/if}

<ReplaceAnalysis {question} />
<ChooseNetwork choice={networkChoice} />
