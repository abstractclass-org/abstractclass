<script lang="ts">
  // The review page (docs/design/34-tak-site.md, item 10; Hedge School's designs 05 and 06, as on Cyanotype): one game
  // of Tak analysed in the browser by Takumi (@abstractclass/analysis), in the review's view with Tak's parts
  // (takView.ts). `#game=ID` opens a game kept in this browser (game/store.ts), as on Hedge School. Without it, the page
  // is the Review tab (ReviewHome.svelte): a pasted game, the last review a click away, and the player's games. One tab
  // reviews a game at a time (@abstractclass/analysis/reviewLock.ts). A shared review after the `#` (`#packed=`,
  // game/share.ts) leaves the address at once, and shows what it holds first (SharedArrival.svelte). So does a
  // partner's page that sends a review that it kept (`#from=`): the page waits for the review file, keeps it, and opens
  // its review (PartnerArrival.svelte). Each game starts from its own start (game/record.ts, startOf): its size's empty
  // board, or the position of its TPS tag. The analysis, the stored results' keys and the game's id name that start and
  // the record's komi, in flats. The board works from the engine's rules at once, and the record's flattening marks are
  // checked against what each move did (storedReview.ts). Then the sweep, the label stage, the Greats' confirmations,
  // and deeper searches where the player looks (Hedge School's design 05). The losses count in the win chance and in
  // the flat margin: Takumi's network has no lead (design 34, "The lead"). A game that is not over (`*`) is reviewed to
  // its last move. The engine's settings apply as they change: the workers and the network. Mistak has no GPU module
  // yet, so the engine runs on the CPU alone (engineSettings.ts). A game that keeps its own network and depth (a
  // shared review's, Hedge School's design 09) reviews with them. The engine's results are kept by position
  // (@abstractclass/analysis/cache.ts), so a review opened again shows them at once. Once the review is done, the game
  // keeps its mark (game/store.ts), and its Export menu shares it by link, as a review file or as an annotated record
  // (reviewExports.ts), and a link opens that record in PTN Ninja at the position on screen (exportText.ts). A game
  // reviewed with an earlier engine opens as that review, from the stored results with the engine's rules alone, until
  // the player chooses Review again (Hedge School's design 20). The page counts its events as Hedge School's review does
  // (its design 17). The analytics start once a game has left the address (holdsGame), else from the layout.
  import { onDestroy, onMount, untrack } from "svelte";
  import { afterNavigate, replaceState } from "$app/navigation";
  import { MediaQuery } from "svelte/reactivity";
  import ReviewView, { WIDE, reviewSkeleton, type ReviewAgain } from "@abstractclass/review/ReviewView.svelte";
  import { ReviewBar } from "@abstractclass/review/progress.svelte.ts";
  import { wholeBranches, type ExportKind, type ExportResult } from "@abstractclass/review/exports.ts";
  import { LABEL_VISITS, SWEEP_VISITS, lineKeyMoves, warmCache } from "@abstractclass/analysis/cache.ts";
  import { GameAnalysis } from "@abstractclass/analysis/analysis.svelte.ts";
  import { openSnapshot as sharedSnapshot } from "@abstractclass/analysis/storedReview.ts";
  import { review, type GameEnding } from "@abstractclass/analysis/model.ts";
  import { EnginePool } from "@abstractclass/engine/pool.ts";
  import { EngineSession } from "@abstractclass/analysis/session.svelte.ts";
  import { holdReview } from "@abstractclass/analysis/reviewLock.ts";
  import { modelOf, moduleOf, type Manifest } from "@abstractclass/engine/client.ts";
  import { errorText } from "@abstractclass/engine/errors.ts";
  import { engineLine, sessionLines, unreadLine } from "@abstractclass/site/engineLines.ts";
  import { readSession, writeSession } from "@abstractclass/storage/local.ts";
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import LinesOver from "@abstractclass/review/LinesOver.svelte";
  import { cannotLook, gameTabOnly, heldOfGame, missingGame } from "@abstractclass/analysis/games.ts";
  import { reviewLoads } from "@abstractclass/import/importHash.ts";
  import { refusedAtOpen } from "@abstractclass/storage/db.ts";
  import { reloadPage } from "@abstractclass/site/tabPage.svelte.ts";
  import ExportMenu from "@abstractclass/review/ExportMenu.svelte";
  import { ownResult, tak, type ReviewData, type Tak } from "#lib/review/tak.ts";
  import { skeletonOpens } from "#lib/review/reserve.ts";
  import { takView } from "#lib/review/takView.ts";
  import { loadDisplay } from "#lib/review/display.ts";
  import { changeOwn, loadEngine, networkName, offersNetwork, ownSettings, reviewChoice, reviewVisits, saveEngine,
           withOwn, type EngineSettings, type OwnSettings } from "#lib/analysis/engineSettings.ts";
  import { trackSettingChange } from "#lib/analysis/settingChanges.ts";
  import { reportCheck, reviewOpens } from "@abstractclass/site/checkReport.ts";
  import { engineError, startAnalytics, siteError, track, trackOnce } from "#lib/analytics.svelte.ts";
  import { trackExport } from "#lib/game/sources.ts";
  import { CORE_RANGES, EDGE_RANGES, MINUTE_RANGES, range } from "@abstractclass/site/measure.ts";
  import { flatteningMarksStep, startChecked } from "#lib/review/storedReview.ts";
  import { playerNames, startOf, type GameRecord } from "#lib/game/record.ts";
  import { playtakLink } from "#lib/import/ways.ts";
  import { loadGame, markReviewed, rememberReview, reviewAgainWhy, reviewCovers, reviewMark, setGameSettings,
           type ReviewMark } from "#lib/game/store.ts";
  import { PRACTICE_EVENT } from "#lib/practice/takumi.ts";
  import { ENGINE_NAME, SITE_NAME } from "#lib/site.ts";
  import { deliverExport, reviewExports } from "#lib/review/reviewExports.ts";
  import { annotatedText, ptnNinjaPage } from "#lib/review/exportText.ts";
  import type { GamePartner } from "#lib/game/partners.ts";
  import SharedArrival from "@abstractclass/review/SharedArrival.svelte";
  import PartnerArrival from "@abstractclass/review/PartnerArrival.svelte";
  import { ARRIVAL } from "#lib/review/arrival.ts";
  import ReviewHome from "#lib/review/ReviewHome.svelte";
  import { REVIEW_PAGE_SCRIPT, markReviewPage } from "#lib/review/pageMarks.ts";

  const MESSAGE = "box-content max-w-184 mx-auto my-8 px-4";

  let game = $state<GameAnalysis<Tak> | null>(null);
  // A review by an earlier engine shown as it was (Hedge School's design 20): its depth and its bar's text. Nothing is
  // searched until the player chooses Review again.
  let snapshot = $state<{ visits: number; text: string } | null>(null);
  // The review snapshot's analysis, an earlier engine's results. It stays after Review again, which ends the review
  // snapshot, until the new review's analysis replaces it (ReviewBar's `stale`).
  let snapshotGame = $state.raw<GameAnalysis<Tak> | null>(null);
  // The game in review, with its start (startOf): the analysis, the store's keys and the exports name it.
  let kept = $state.raw<{ id: string; text: string; record: GameRecord; start: string; partner?: GamePartner } | null>(null);
  // The partner site the game came from by its link, for the Export menu's "Save to …".
  const partnerName = $derived(kept?.partner?.name ?? null);
  let packed = $state<string | null>(null); // a shared review's link, which the page shows first
  // A partner's page that sends a review that it kept: its origin, and the link's save page.
  let fromPartner = $state.raw<{ from: string; save: string | null } | null>(null);
  let error = $state("");
  // Why the browser did not keep the game, or a change of it, which this tab alone holds (games.ts, heldOfGame), else
  // null
  const tabOnly = $derived(kept && heldOfGame(kept.id));
  let current = $state<string[]>([]); // the position on screen: its path in the game's tree
  const engine = $state(loadEngine());
  $effect(() => saveEngine($state.snapshot(engine)));
  // A game that keeps the settings it came with (a shared review's, game/import.ts) reviews with its own network and
  // depth. So does a game whose last review used a network that has left the menus (engineSettings.ts, ownSettings,
  // "mark"): its mark holds them, so a change of its depth lasts for the page alone, and a network of the menu gives it
  // the browser's settings. The settings kept in the browser serve the other games, and the rest of them serve this one
  // too. The engine settings show and change the game's two (withOwn and changeOwn). Raw: the store cannot copy a proxy.
  let own = $state.raw<OwnSettings | null>(null);
  const settings = $derived(own ? withOwn(engine, own) : engine);
  // The engine (session.svelte.ts). A review snapshot searches nothing: the settings wait for Review again. The settings
  // keep the GPU off (engineSettings.ts), so the session starts no GPU worker.
  const session = new EngineSession({ settings: () => settings, game: () => game, position: () => current,
                                      frozen: () => !!snapshot, tracker: { track, engineError, networkName },
                                      dropped: () => bar.reset(),
                                      // The network in use and the game's own settings, put back when the one chosen
                                      // does not load
                                      choice: reviewChoice({
                                        engine, own: () => own, setOwn: o => (own = o),
                                        store: s => { if (kept) void setGameSettings(kept.id, s); },
                                      }) });
  // The engine's failure shows as the site's line: the error goes in the report only
  const lines = $derived(sessionLines(session, ENGINE_NAME));
  const failure = $derived(error || lines.failure);
  function changeEngine(change: Partial<EngineSettings>) {
    const { network, review, customReview, ...rest } = change;
    if (own?.from === "mark" && network !== undefined && offersNetwork(network)) own = null;
    trackSettingChange(change, settings, !!own); // Hedge School's design 17
    if (own && kept && (network !== undefined || review !== undefined || customReview !== undefined)) {
      own = changeOwn(own, engine, change);
      if (own.from === "stored") void setGameSettings(kept.id, own.settings);
      Object.assign(engine, rest);
      return;
    }
    Object.assign(engine, change);
  }

  const players = $derived<ReviewData["players"]>(kept ? playerNames(kept.record.tags) : { blue: "White", red: "Black" });
  // How the game ended: the record's result, in Tak's own words where it names one (tak.ts, ownResult). A game that is
  // not over (`*`, or no result) has none.
  const ending = $derived<GameEnding | undefined>(kept ? { result: kept.record.result, own: ownResult(kept.record.result) }
                                                       : undefined);
  // The game's page on playtak.com, for the review's link to it, when the record names a playtak game.
  const siteLink = $derived(kept && playtakLink(kept.record));
  const budget = $derived(reviewVisits(settings)); // the label stage's
  const depth = $derived(snapshot?.visits ?? budget); // the depth of the review on screen
  const data = $derived(game?.data(players, ending) ?? null);
  // The review shows once the stored results are read, so that a review opened again shows them in its first frame.
  // Its losses beside the win chance are in the flat margin: Takumi's network has no lead (design 34, "The lead").
  let preloaded = $state(false);
  const R = $derived(data && preloaded ? review(tak, data, "margin", LABEL_VISITS) : null);
  const deeperPositions = $derived(game ? game.analysis.filter(a => !!a && a.visits >= 1.5 * depth).length : 0);
  // The review's work as one bar. A review snapshot's has none: its analysis stays on screen after Review again, until
  // the new review's analysis replaces it.
  const bar = new ReviewBar({ game: () => game, moves: () => kept?.record.moves.length ?? 0, budget: () => budget,
                              frozen: () => !!snapshot, stale: () => game === snapshotGame });
  // The annotated record in PTN Ninja, at the position on screen. It waits for the review's end, as the Export menu does.
  // A link that is too long leaves the engine's notes out, and a line under it says so. Where the engine failed to read
  // a kept variation, or the browser did not give them, no link shows (the menu's wholeBranches). The panel has the
  // engine's line, and the menu has the line for either.
  const ninja = $derived(R && kept && game && !game.readFailure && bar.done
    ? ptnNinjaPage(R, "turn", kept.record, game.branches, session.network, current) : null);
  const openIn = $derived(ninja && { href: ninja.href, name: "PTN Ninja", note: ninja.notesLeftOut
    ? "This game is long, so the PTN Ninja link leaves out the engine's evaluations. "
      + "The annotated record in Export has them."
    : undefined });
  // The review's events (Hedge School's design 17): when it opens and when it ends, with what it ran with and how long
  // it took. The time counts from the review's start, or from a change of its network or depth, which starts it again.
  // A review that opened already done (doneBefore: its mark covers it, or the store held every step's results) sends
  // no end.
  let startedAt = 0, doneBefore = false;
  function reviewParams(): Record<string, string | number | boolean> {
    return {
      network: networkName(settings.network), depth, depth_on_screen: engine.visits, time_limit: engine.seconds ?? 0,
      workers: engine.workers, gpu_mode: engine.gpu, cores: range(navigator.hardwareConcurrency || 1, CORE_RANGES),
      edges: range(kept?.record.moves.length ?? 0, EDGE_RANGES), own_settings: !!own,
      practice_game: kept?.record.tags.Event === PRACTICE_EVENT, // a game against the bot (Hedge School's design 24)
    };
  }
  $effect(() => {
    void budget; void settings.network;
    untrack(() => { if (startedAt) { startedAt = performance.now(); doneBefore = false; } });
  });
  // The review is done (bar.done): every step of the bar. The game keeps the mark of it (store.ts), so that the Review
  // tab can offer its export, and the Export menu opens (Hedge School's design 13).
  $effect(() => {
    if (!bar.done) return;
    untrack(() => {
      const mark = session.manifest && reviewMark(session.manifest, session.network, budget);
      if (kept && mark) void markReviewed(kept.id, mark);
      if (!kept || !startedAt || doneBefore) return;
      const seconds = (performance.now() - startedAt) / 1000, speed = session.pool?.workerSpeed;
      trackOnce(`${kept.id} done ${session.network} ${budget}`, "review_done", {
        ...reviewParams(), review_seconds: Math.round(seconds), minutes: range(seconds / 60, MINUTE_RANGES),
        ...(speed ? { worker_speed: 5 * Math.round(speed / 5) } : {}),
      });
    });
  });
  const wide = new MediaQuery(WIDE);

  let markBefore: ReviewMark | undefined; // the game's mark when the page opened it
  // A game reviewed before that is reviewed again because the site's engine or network changed (reviewAgainWhy): the
  // view says why under its progress, and in a dialog once in a visit for each game and engine (Hedge School's design
  // 11). After Review again on a review snapshot (`chosen`), the line alone: the player knows why.
  let again = $state<ReviewAgain | null>(null);
  function againFor(why: "engine" | "network", want: { module: string }, chosen: boolean): ReviewAgain {
    const what = why === "engine" ? "the engine" : modelOf(session.manifest!, session.network)?.displayName ?? "the network";
    const key = `mistak:review-again:${kept!.id}:${want.module}`;
    let dialog = !chosen;
    if (dialog) { dialog = !readSession(key); writeSession(key, "1"); } // blocked storage: each time
    return { title: `A new version of ${what}`, dialog,
      text: `We updated ${what} after this game's last review, so the engine reviews the game again.`,
      body: `This game's last review used an earlier version of ${what}, so the engine reviews the game again.` };
  }

  // The game shown, or none (null) for the Review tab. Undefined until the page has read its address, as in the
  // prerendered page: the page then holds both the Review tab and the line of text, and the marks of the script in its
  // head show one of them (pageMarks.ts). The script runs again here, for an address that a navigation in the page
  // opened.
  let shown = $state<string | null | undefined>(undefined);
  if (typeof document !== "undefined") markReviewPage();
  // Another game named after the `#` than the one the page shows, or a game named where it shows none (the Review tab's
  // box, an address typed, back and forward): the page reviews that one from the start. So does a shared review or a
  // partner's kept review after the `#`. A change of the `#` alone is the browser's own navigation, with no router's: it
  // fires `hashchange`. Only once the page has chosen what it shows (`shown`).
  const addressHash = () => new URLSearchParams(location.hash.slice(1));
  // The kept game that the address names, or none: an empty id (`#game=`) names none, as on Hedge School.
  const gameIn = (hash: URLSearchParams) => hash.get("game") || null;
  const otherGame = () => {
    if (shown === undefined) return;
    const hash = addressHash();
    if (gameIn(hash) !== shown || reviewLoads(location.hash)) reloadPage();
  };
  afterNavigate(otherGame);
  onMount(() => {
    window.addEventListener("hashchange", otherGame);
    return () => window.removeEventListener("hashchange", otherGame);
  });

  // The game open in another tab: before this tab's review started ("open"), or after another tab took it ("taken"),
  // which stops the review here. "Review here" takes the game's lock, then loads the page again, which starts the
  // review with the lock held.
  let elsewhere = $state<"open" | "taken" | null>(null);
  let lock: Promise<(() => void) | null> = Promise.resolve(null); // the game's lock (holdReview), once asked for
  async function reviewHere() {
    if (!kept) return;
    (await holdReview(kept.id, true, () => {}))?.();
    reloadPage();
  }

  onMount(async () => {
    const hash = addressHash(), link = hash.get("packed"), from = hash.get("from");
    // A shared review, or a partner's kept review. The analytics start once the game has left the address (async: it
    // changes once it resolves).
    if (reviewLoads(location.hash)) {
      await replaceState("/review", {});
      startAnalytics();
      if (link !== null) packed = link;
      else if (from !== null) fromPartner = { from, save: hash.get("save") };
      return;
    }
    // The game to review: the one named in the address. Without one, the Review tab.
    const id = gameIn(hash);
    shown = id;
    if (!id) return;
    // The game, its lock and the engine's manifest are read at the same time. The rules worker needs only the
    // manifest: it starts once the manifest is read and the lock held, so a game open in another tab starts no engine.
    lock = holdReview(id, false, () => {
      elsewhere = "taken";
      session.end();
    });
    const engineReady = Promise.all([session.load(), lock]).then(([manifest, free]) => {
      if (free) session.startRules(manifest);
      return manifest;
    });
    engineReady.catch(() => {}); // a missing game is said first
    try {
      const record = await readGame(id);
      if (!(await lock)) { elsewhere = "open"; return; }
      const manifest = await engineReady;
      if (session.ended) return; // another tab took the game meanwhile, or the page closed
      const want = reviewMark(manifest, settings.network, budget);
      const why = reviewCovers(markBefore, want) ? null : reviewAgainWhy(markBefore, want);
      if (why && (await openSnapshot(record, why))) return;
      await startReview(record, manifest, false);
    } catch (e) {
      // A review stopped for another tab, or by the page's close, fails its searches: no error to show.
      if (!session.ended) { error = kept ? engineLine("unstarted", ENGINE_NAME) : errorText(e); if (kept) engineError(e, "load"); }
      if (!kept) stop(); // a game this browser lacks: its lock free for the tab that imports it
    }
  });

  let canPaste = $state(true); // whether the page of a game that it did not find offers the paste (readGame)
  /** Reads the game to review, `id`, the one named in the address, and answers its record. Throws when this browser
   *  lacks it. */
  async function readGame(id: string): Promise<GameRecord> {
    const stored = await loadGame(id);
    if (!stored) {
      // A review's address opened in a browser that lacks its game (a review's address sent to someone): counted. Where
      // another tab has the store, the browser can have the game: no count, and no line that offers the paste.
      const refused = await refusedAtOpen();
      canPaste = !cannotLook(refused);
      if (canPaste) track("game_missing");
      throw new Error(missingGame(id, refused));
    }
    // A game that this tab alone holds is no last review: a later visit would not find it
    if (!gameTabOnly(id)) rememberReview(id);
    kept = { id, text: stored.game.record, record: stored.record, start: startOf(stored.record.tags),
             partner: stored.game.partner };
    markBefore = stored.game.reviewed;
    own = ownSettings(stored.game); // a network that the site no longer ships: the browser's
    return stored.record;
  }

  /** Reviews the game with the site's engine: the rules, the record's flattening marks, then the sweep. `chosen`: the
   *  player chose Review again on a review snapshot, whose pool ends once the new one has the rules, so that the board
   *  keeps working meanwhile. */
  async function startReview(record: GameRecord, manifest: Manifest, chosen: boolean) {
    // The stored results, read while the engine starts: the review shows them in its first frame. The record's komi
    // and the game's start: the searches ask at them, and its results' keys name them.
    const moves = record.moves, komi = record.komi, start = kept!.start;
    const model = modelOf(manifest, settings.network)?.sha256, search = moduleOf(manifest)?.search;
    const warm = search && model
      ? warmCache(search, model, lineKeyMoves(moves, komi, start), SWEEP_VISITS).catch(() => {})
      : Promise.resolve();
    let opens = false; // whether the game opened: else the page shows why
    const g = await session.start(pool => new GameAnalysis(tak, pool, moves, kept!.id, start, { komi }), async (g, pool) => {
      // The rules, then the record's flattening marks (storedReview.ts, whose steps the label snapshot takes too)
      const problem = await startChecked(g, record, budget);
      opens = reviewOpens(g, !!problem, engineError, track); // at once: the player can leave before the network loads
      if (problem) { error = problem; return; }
      await warm;
      if (g.rulesReady && pool.search && model) await g.fromStore(pool.search, model).catch(() => {});
      if (game) await g.takeFrom(game); // Review again: the changes made on the old board meanwhile. Nothing waits after it
      preloaded = true;
      game = g;
    });
    if (!g || !opens) return; // no `g`: the session ended, or a later start took its place
    const want = reviewMark(manifest, session.network, budget);
    doneBefore = reviewCovers(markBefore, want) || bar.done; // done from the store: nothing has searched yet
    const why = doneBefore ? null : reviewAgainWhy(markBefore, want);
    again = why && want ? againFor(why, want, chosen) : null;
    startedAt = performance.now();
    if (!chosen) track("review_open", { ...reviewParams(), done_before: doneBefore }); // a review snapshot counted the open
    await session.sweep(g); // none when the next network's pool sweeps it (EngineSession.sweep)
  }

  /** Opens the game's last review, by an earlier engine or network file, as it was (Hedge School's design 20): the
   *  engine's rules alone, no network, the record's flattening marks checked, and the stored results of the mark's
   *  search (@abstractclass/analysis/storedReview.ts, openSnapshot). False, with nothing kept, when the store lacks them
   *  or the record's flattening marks are wrong: the review then runs, or says why it cannot. True, with nothing kept,
   *  when the session ended meanwhile (another tab took the game, or the page closed). */
  async function openSnapshot(record: GameRecord, why: "engine" | "network"): Promise<boolean> {
    const mark = markBefore!, manifest = session.manifest!, network = settings.network;
    const rules = new EnginePool(0, session.takeRules());
    try {
      const g = await sharedSnapshot({ game: tak, id: kept!.id, moves: record.moves, komi: record.komi, start: kept!.start },
                                     rules, manifest, network, mark, why, flatteningMarksStep(record));
      if (!g) { rules.terminate(); return false; }
      if (session.ended) { rules.terminate(); return true; }
      const date = new Date(mark.at).toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" });
      const what = why === "engine" ? "the engine" : (modelOf(manifest, network)?.displayName ?? "the network");
      snapshot = { visits: mark.visits, text: `Reviewed on ${date} with an earlier version of ${what}.` };
      session.pool = rules; // the rules alone, until Review again starts the engine (EngineSession.start)
      session.network = network;
      preloaded = true;
      game = snapshotGame = g;
      reportCheck(g.openFailure, engineError); // at a kept line
      track("review_open", { ...reviewParams(), done_before: true });
      trackOnce(`${kept!.id} snapshot opened`, "feature", { feature_name: "snapshot opened" });
      return true;
    } catch {
      rules.terminate();
      return false;
    }
  }

  /** Review again, on a review snapshot: the game reviewed with the site's engine, as a new review. The board stays. */
  async function reviewAgain() {
    if (!snapshot || !kept) return;
    trackOnce(`${kept.id} review again`, "feature", { feature_name: "review again" });
    snapshot = null;
    try {
      await startReview(kept.record, session.manifest!, true);
    } catch (e) {
      if (!session.ended) { error = engineLine("unstarted", ENGINE_NAME); engineError(e, "load"); }
    }
  }

  /** Ends the engine and frees the game's lock, now or once it is held: the page closed, or this browser lacks the
   *  game. */
  function stop() {
    session.end();
    void lock.then(free => free?.());
  }
  onDestroy(stop);

  /** The review exported (reviewExports.ts): its review file to the partner site the game came from, its link, with
   *  what the game's mark names, its review file, with the engine's results, or its annotated record, copied or as a
   *  file. */
  async function exportAs(kind: ExportKind): Promise<ExportResult | void> {
    const k = kept;
    if (!k) throw new Error("no game is open");
    return deliverExport(kind, k.id, k.text, session.manifest, () => {
      if (!R || !game) throw new Error("the review is not ready");
      return annotatedText(R, "turn", k.record, wholeBranches(game, ENGINE_NAME), session.network);
    }, k.partner);
  }
</script>

<svelte:head>{@html `<script>${REVIEW_PAGE_SCRIPT}</script>`}</svelte:head>
<PageMeta title="{kept ? 'Game review' : 'Review a game'} · {SITE_NAME}" noindex={!!kept}
          description="Review your Tak game: {ENGINE_NAME}, the engine in your browser, judges each move, and shows where the game turned and what was better." />

{#if packed !== null}
  <SharedArrival site={ARRIVAL} {packed} class={MESSAGE} />
{:else if fromPartner}
  <main class="{MESSAGE} grid gap-4"><PartnerArrival site={ARRIVAL} {...fromPartner} /></main>
{:else if elsewhere}
  <!-- Text that a player follows: strict Simplified Technical English. -->
  <div class={MESSAGE}>
    <p class="mb-3">{elsewhere === "taken" ? "This game is now open in another tab, so its review here stopped."
      : "This game is open in another tab."} {SITE_NAME} reviews a game in one tab at a time, so that two tabs do not
      do the same work twice.</p>
    <button class="btn-primary" type="button" onclick={reviewHere}>Review here</button>
  </div>
{:else if failure}
  <div class={MESSAGE}>
    <p class="error-quote" role="alert"><AlertText line={failure} /></p>
    {#if !kept && canPaste}<p class="mt-2">You can paste a game's PTN in the <a href="/review" data-sveltekit-reload>Review tab</a>.</p>{/if}
  </div>
{:else if !shown}
  {#if shown === undefined}<p class="{MESSAGE} text-muted hidden review-game:block">Reading the game with the engine's rules…</p>{/if}
  <div class={["contents", shown === undefined && "review-game:hidden"]}><ReviewHome chosen={shown !== undefined} /></div>
{:else if game?.error && !game.rulesReady}
  <p class="{MESSAGE} text-error" role="alert"><AlertText line={unreadLine(game, "game", ENGINE_NAME)} /></p>
{:else if R}
  <LinesOver {tabOnly} {game} back={lines.back} class="{MESSAGE} mb-0" />
  <ReviewView view={takView} {R} progress={bar.progress} {deeperPositions} {again} {siteLink} {openIn} game={game ?? undefined}
              snapshot={snapshot && { text: snapshot.text, onagain: reviewAgain }}
              deepVisits={snapshot ? 0 : engine.visits} onposition={path => (current = path)} onplay={path => game!.addLine(path)}
              reviewVisits={depth} labelVisits={LABEL_VISITS} engine={settings} onengine={changeEngine}
              onfail={siteError}
              onfeature={name => kept && trackOnce(`${kept.id} ${name}`, "feature", { feature_name: name })}
              onlearnend={end => track("learn_end", end)}
              ownSettings={own?.from}>
    {#snippet tools()}
      <!-- Export (Hedge School's design 13): once the review is done, "Save to …" first for a partner's game, a link
           that shares it, its review file, or its annotated record. -->
      <ExportMenu icon run={exportAs} items={reviewExports(partnerName)} ready={bar.done}
                  ontrack={trackExport} onfail={siteError}
                  why={snapshot ? "Review again to export: this review used an earlier engine." : "Export once the review is done."} />
    {/snippet}
  </ReviewView>
{:else if kept}
  {@const opens = skeletonOpens(kept.start, [], kept.record.komi)}
  {@render reviewSkeleton({ ...takView, opens }, wide.current, loadDisplay().win === "gauge", players, false)}
{:else}
  <p class="{MESSAGE} text-muted">Reading the game with the engine's rules…</p>
{/if}
