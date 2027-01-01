<script lang="ts" module>
  import type { Component } from "svelte";
  import Swatch from "@abstractclass/site/Swatch.svelte";
  import PlayerCard, { stripBox, stripRoom } from "./PlayerCard.svelte";
  import PlayerRow from "./PlayerRow.svelte";
  import PlayerCardSkeleton, { BONE } from "./PlayerCardSkeleton.svelte";
  import ShareBar from "./ShareBar.svelte";
  import Icon from "@abstractclass/site/Icon.svelte";
  import StepBar from "./StepBar.svelte";
  import { fitStrip } from "./fitStrip.ts";
  import { linesRoom } from "./linesRoom.ts";
  import { ONE_COLUMN } from "./oneColumn.ts"; // the analysis under the board, as the style below has it
  import { byMouse } from "./byMouse.ts";
  import { intoView, pageScrollTop } from "@abstractclass/site/pageScroll.ts";
  import { GROUP_HOVER, MOVE_BOX, MOVE_HERE, MOVE_HOVER, MOVE_LIST, ROUND_GROUP, ROUND_HERE, ROUND_HOVER, TURN_NUMBER, TURN_REM, keepInView, moveButton,
           turnRow } from "./moveList.ts";
  import { chartMarks, listed, type Analysis } from "@abstractclass/analysis/model.ts";
  import type { GameTypes, MoveNumber, Player } from "@abstractclass/analysis/game.ts";
  import type { LearnEvent, Moment } from "@abstractclass/analysis/learn.ts";
  import type { BranchNode, MapState, ThreatCost, ThreatState, WallState } from "@abstractclass/analysis/analysis.svelte.ts";
  import { advantageLines, PLAYER_NAME, resultText, smallMargin, WHOLE, winParts, winPartsNote, winPartsText, type CardKomi, type CardNames, type CardText,
           type PlayerNames, type ViewTypes } from "./game.ts";
  import { resultAt, type GameResult, type ScoreResult } from "@abstractclass/analysis/result.ts";
  import { trainedKomiNotice } from "@abstractclass/analysis/trainedKomi.ts";

  /** The review in progress: what the engine does now, and the stages as parts of one bar, each with its share of the
   *  work (by visits) and how much of it is done (0 to 1). `waiting`: no work runs (the engine is off). `maps`: the
   *  review is done, and the bar shows the map stage alone (design 30): the review's counts are final. */
  export interface ReviewProgress { text: string; parts: { share: number; done: number }[]; waiting?: boolean; maps?: boolean }
  /** Why a game reviewed before is reviewed again: the engine or its network was updated (store.ts, reviewAgainWhy).
   *  `text` shows under the progress. The dialog, with `title` and `body`, says it once when `dialog` is set. */
  export interface ReviewAgain { title: string; text: string; body: string; dialog: boolean }
  /** A review by an earlier engine shown as it was (design 20): `text` says when and with what, and `onagain` reviews
   *  the game with the site's engine. Until then nothing is searched, and no move or variation changes. */
  export interface ReviewSnapshot { text: string; onagain: () => void }
  /** The Analysis board's form of the view (design 21): its main line's moves evaluated on request, by path key, and
   *  "Make main line". No report, no chart, no progress: the review's columns give way to the board and its moves. */
  export interface BoardForm { judged: Record<string, true>; onmain?: (path: string[]) => void } // no onmain: no "Make main line"
  /** A tree folded around the path (Hedge School's Openings, design 32, item 5): the moves of a fold hang under the move
   *  before them, folded under a chevron until the player opens it. The path to the position on screen is always open.
   *  Every path is a position's: the moves from the start. `next` is the move that the list shows after a position
   *  (none at a line's end): the game's next move on its line, else the position's first variation. */
  export interface MoveFold {
    /** The fold at a position: the moves that it holds (their names), its button's words, and whether it is open. A
     *  closed fold hides the variations that start with its moves, with their lines. Null: none. */
    at(path: string[], next: string | null): { moves: string[]; text: string; open: boolean } | null;
    toggle(path: string[], next: string | null): void;
    /** A variation move that ends with a link to the line that holds the position's subtree: its words and its path. */
    link(path: string[]): { text: string; to: string[] } | null;
  }
  /** The analysis behind the view (GameAnalysis): its variations, an engine error, the position searched for the player,
   *  the rules and the results the view asks for, and the changes of the tree. */
  export interface ReviewGame<G extends GameTypes> {
    readonly engineError: string; // the failure that the panel shows (GameAnalysis.engineError), or ""
    readonly komi: number; // the game's komi, Red's starting score (Hedge School's design 24): 0 for most games
    readonly takesBook: boolean; // the analysis takes the opening book: not on the board, nor at a komi (Hedge School's design 24)
    branches: Record<string, BranchNode<G>>; // the variations' positions, by path key (tree.ts), in the order added
    readonly shownBranches: Record<string, BranchNode<G>>; // these, and the player's try in learning from mistakes
    positionAt(path: string[]): G["position"] | undefined; // a position of the tree: the game's, or a variation's
    focusing: string | null; // the path key of the position searched for the player, while it runs
    engineReady: boolean; // the engine's network is loaded: the searches can start
    paused: boolean; // the engine is off: no search starts
    rulesAt(path: string[]): Promise<G["rules"]>; // a position's rules, for the player's own moves
    secondAt(path: string[]): Analysis<G["move"]> | undefined; // the position after the engine's second choice, which confirms a Great
    otherAt(path: string[], turn: (G["move"] | null)[]): Analysis<G["move"]> | undefined; // the same for a turn
    earlierAt(path: string[], mover: Player): Analysis<G["move"]> | undefined; // before the other player's last turn, which a Great must gain on
    valuesAt(path: string[]): Analysis<G["move"]> | undefined; // the values that judge a position: the book's where it holds it, else the engine's
    analysisOf(path: string[]): Analysis<G["move"]> | undefined; // a position's analysis, with the moves that give one position as twins
    nodesOf(path: string[]): string[]; // the path along the tree's nodes, where its moves give their positions
    awaitsGreat(key: string): boolean; // the move into this path key waits for the searches of its Great
    judgeFailed(key: string): boolean; // a search that the move into this path key waits for failed, and none runs since
    turnKeys(path: string[]): string[]; // the variation moves that evaluating this move's quality judges
    pending(path: string[]): boolean; // the review's own searches can still change this position's analysis
    stoppedByTime(path: string[]): boolean; // the position's search stopped at its time limit
    lineSteps(path: string[], line: G["move"][]): Promise<G["step"][]>; // a line's moves played: what the board draws after each (the rules)
    linePlayed(path: string[], line: G["move"][]): Promise<{ steps: G["step"][]; end: G["position"] }>; // the same, and the position after the last
    deleteFrom(path: string[]): Promise<void>; // deletes a variation node and what follows it
    promote(path: string[]): Promise<void>; // promotes a variation one step among the variations from its fork
    judge(path: string[]): Promise<void>; // evaluates a variation move's quality: searches its two positions
    mapAt(path: string[]): number[] | undefined; // a position's ownership: its result's, or the map added to it (design 30)
    winAt(path: string[]): number | undefined; // the board's own win chance of a position, ahead of a search's (Openings: the book's)
    mapFailed(path: string[]): boolean; // the short search of the position's map failed
    hasNoMap(path: string[]): boolean; // the position gets no map: the engine did not search it (the game ends there)
    // The state of a position's map: there, its search runs, it waits for the engine, none can come, or none is asked
    mapState(path: string[]): MapState;
    passMaps(on: boolean, from: string[]): void; // the map stage: the game's missing maps while the map is on (design 30)
    labelled: number; // the positions that the label stage has searched
    passCount: number; // the positions that the review's stages search
    // Adds a map to these positions where they have none, in their order: of the tree, or of a line from it
    askOwnership(paths: string[][]): void;
    // The weak walls (a prototype, Hedge School's design 30): the position's, asked for while they show, and their state
    askWalls(path: string[] | null): void;
    wallsAt(path: string[]): G["walls"] | undefined;
    wallState(path: string[]): WallState;
    // The threat (Lichess's "Show threat"): the search of the position after a pass by the side to move here, or none
    askThreat(path: string[] | null): void;
    threatAt(path: string[]): Analysis<G["move"]> | undefined; // the analysis of the position after the pass
    passedAt(path: string[]): G["position"] | undefined; // the position after the pass, from the rules
    threatState(path: string[]): ThreatState; // its search runs, waits, is done, or cannot come
    // What the pass costs the side to move, against the position's result with the threat's settings
    threatCost(path: string[]): ThreatCost | undefined;
    // Learning from mistakes (Hedge School's design 35): the moment that is open, and the player's try of it
    openMoment(moment: Moment<G> | null): void;
    playTry(path: string[], tell: (event: LearnEvent<G>) => void): Promise<void>;
    dropTry(): void;
    trySeconds(path: string[]): number; // the seconds that the try's searches have run
    tryError(path: string[]): string; // the engine's failure that ended the try's search, or ""
  }

  // The numbers' formats, made once: a formatter is costly to make, and the move list and the tables format many numbers
  // at each result (and WHOLE, game.ts).
  const ONE_DIGIT = new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  /** Points in at most 5 characters: "105", or "1.2k" from 1,000 on. */
  const shortPoints = (a: number) => (a >= 999.5 ? `${(a / 1000).toFixed(1)}k` : `${Math.round(a)}`);

  /** Three columns from Lichess's width for them (its $x-large, 1,260 pixels): the summary gets its own column, and the
   *  Report is no longer a tab. */
  export const WIDE = "min-width: 1260px";
  const PANEL = "min-w-0 px-4 py-3 bg-panel border border-line rounded-md";
  /** The note under the progress while the review has work to run (design 06, item 7): a browser gives a hidden tab's
   *  processes the lowest priority (Chromium on Windows: the Idle class and power throttling), so a review there can be
   *  slower when other programs use the processor (decisions/product.md, "A review in a hidden tab"). Text that a
   *  player follows: strict Simplified Technical English. The title says why. Where the line is cut, as with a larger
   *  text size, the title gives the line in full before the reason (hiddenTabCut). */
  const HIDDEN_TAB = { text: "A review in a hidden tab can be slower.",
                       title: "When you cannot see this tab, the browser can give the review less processor time." };
  export { reviewSkeleton };
  /** The game's parts that the skeleton shows (the view's game interface, game.ts): its empty board, the word of the
   *  players' second number or its widest card text, the score's word, and the players' names. */
  export interface SkeletonParts {
    EmptyBoard: Component;
    second?: { word?: string; card?: { widest: CardText } };
    cardNames?: CardNames; // or the names of the cards' two numbers, before them
    /** What the two cards hold as the game opens, where the page knows it before the engine comes: each card's text in
     *  place of the widest, and the komi on the second player's card (Mistak's reserve.ts). */
    opens?: { cards: readonly [CardText, CardText]; komi: CardKomi | null };
    score?: { word: string };
    players?: PlayerNames;
    box?: { form: "fill"; oneColumn: string };
  }
</script>

<script lang="ts" generics="G extends ViewTypes">
  // The review of one game (docs/research/01-ux-survey.md, section 8): a Report (chess.com's Highlights) and free analysis
  // (Lichess). Learning from the mistakes is to come back as a mode of the analysis (decisions/open-items.md). The
  // review may be partial while the engine works: an edge with no label yet shows none. The layout is design 06 (docs/design/06-review-layout.md): the board fills the window's height,
  // with the summary on its left from 1,260 pixels (Lichess's three columns), and the analysis on its right.
  import { ContextMenu, Dialog, Switch, Tabs } from "bits-ui";
  import { untrack, type ComponentProps, type Snippet } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { innerHeight, innerWidth } from "svelte/reactivity/window";
  import { CUSTOM_REVIEW, DEPTHS, REVIEW_PRESETS, TIME_LIMITS, maxWorkers, nearestStep, type EngineSettings, type GpuMode,
           type ReviewDepth } from "@abstractclass/analysis/settings.ts";
  import { ownMoves } from "./ownMoves.ts";
  import { gpuStatusText, type GpuStatus } from "@abstractclass/analysis/gpu.svelte.ts";
  import { SIDE_BG, SIDE_BORDER, SIDE_ON, SIDE_TEXT } from "@abstractclass/site/side.ts";
  import AdvantageChart from "./AdvantageChart.svelte";
  import DifficultyChart from "./DifficultyChart.svelte";
  import { DIGITS, fmtScore, GLYPH_SEPARATOR, inGlyphs, type BoardCandidate, type BoardMark, type BookJudgment,
           type Display, type LayerSetting, type LineMove, type NotePart, type ViewGame } from "./game.ts";
  import { askOrder, changeMap, differenceMap, differenceReading, mapStep, ownershipMap, signInk, valueText, type AreaMark,
           type MapStyle } from "./ownership.ts";
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import SettingChoice from "@abstractclass/site/SettingChoice.svelte";
  import SettingToggle from "@abstractclass/site/SettingToggle.svelte";
  import { SETTINGS_HEAD, SWITCH, SWITCH_THUMB, settingId } from "@abstractclass/site/settings.ts";
  import { engineLine, type Again } from "@abstractclass/site/engineLines.ts";
  import { beforeLeave } from "@abstractclass/site/leaving.ts";
  import Glyph from "./Glyph.svelte";
  import LearnCard from "./LearnCard.svelte";
  import { LearnMode, type MapHint } from "./learn.svelte.ts";
  import type { LearnEnd } from "./learnEvents.ts";
  import { learnText, openLearnText } from "./learnText.ts";
  import LabelBadge from "./LabelBadge.svelte";
  import { fitSizes } from "./nameSize.ts";
  import { NETWORK_LOADS } from "./networkLoads.ts";
  import { NOT_ANALYZED, noSearchReason, unlabeledText } from "./searchWait.ts";
  import { searchFill, visitsText } from "./searchLine.ts";
  import { LINE_STEP_MS, LineDrawing } from "./lineDrawing.svelte.ts";
  import { imageLine, lineFrames } from "./lineImage.ts";
  import TwinsMark from "./TwinsMark.svelte";
  import { twinsTitle } from "./twinsTitle.ts";
  import Toast from "@abstractclass/site/Toast.svelte";
  import { momentsOf } from "@abstractclass/analysis/learn.ts";
  import {
    moveNumber, moveRows, opensTurn, HARD_NOTE, complexity, deepEnough, isHard, turnComplexity, likelyMoves, HARD, METER_GROUPS, turnCost, judgeTurn, judgeBranchMove, labelInTurn, valuesAfter, endValues, finalOf, moverWin, chancePct, costText, pct, shownCandidates, distinctCandidates, rankOf, twinsOf, enoughVisits, threatTurn, trustedLine, type Candidate, LABELS, LABEL_TEXT, LABEL_GLYPH, type Label, type MoveJudgment, type Review, type Unit, type TurnJudgment, type TurnReview,
  } from "@abstractclass/analysis/model.ts";
  import { branchChildren, branchLine, branchRows, mainIndex, nextFork, pathKey, prefixKeys, prevFork, sharedLength, siblingLine, treeLines, treeMarks, withLine,
           type BranchRow } from "@abstractclass/analysis/tree.ts";

  interface Props {
    // The game's part of the view (game.ts): its board, its moves, its texts, its settings and tools. It gives the
    // game's types (G): the other props take them from it (NoInfer).
    view: ViewGame<G>;
    R: Review<NoInfer<G>>;
    progress?: ReviewProgress | null; // the review in progress, or null when it is complete
    // The analysis behind the view: the tree's positions (positionAt) and variations come from it, so each page gives
    // it with `R`
    game?: ReviewGame<NoInfer<G>>;
    deepVisits?: number; // the budget of the position on screen: its search bar is full at this many visits
    deeperPositions?: number; // positions with a result deeper than the review's: by the Depth, or an older review
    again?: ReviewAgain | null; // why a game reviewed before is reviewed again, when the site's engine changed
    // What the panel's line for an engine failure tells the player to open again (engineLine): the link, where a board
    // came by one and this browser did not keep it, since a new load of the page would lose it
    opensAgain?: Again;
    snapshot?: ReviewSnapshot | null; // a review by an earlier engine, shown as it was (design 20)
    board?: BoardForm | null; // the Analysis board (design 21)
    start?: string[]; // the position to open at: its path (the start when none)
    // The page's menus in the step bar, before the display settings' button: the Analysis board's New menu (design 21),
    // and the Export menu (design 13), which labels an export by the labels' unit given
    tools?: Snippet<[Unit]>;
    linesOver?: Snippet; // the lines over the view, such as a notice: at its left edge, and its height leaves out theirs
    // The game's own page, from its record's tags. `note` is a small line under the two links
    siteLink?: { href: string; host: string; note?: string } | null;
    // The game in another program at the position on screen, beside the link to its own page: Mistak's PTN Ninja.
    // Its `note` is a small line too, under siteLink's
    openIn?: { href: string; name: string; note?: string } | null;
    // The game keeps its own network and depth, and where from (Hedge School's engineSettings.ts), or the board keeps its
    // own network, from an analysis file ("analysis_file", Hedge School's design 21).
    ownSettings?: "stored" | "mark" | "analysis_file";
    onfeature?: (name: string) => void; // a feature used (design 17): the page counts its first use in each review
    onlearnend?: (end: LearnEnd) => void; // learning from mistakes ended after a try (design 17, `learn_end`): the page sends it
    // A failure that the view caught, for the site's error report (design 17): an image that it did not make. The view
    // shows the site's line, and the error's message goes into the report only.
    onfail?: (error: unknown, kind: "image") => void;
    onposition?: (path: string[]) => void; // the position on screen changed: its path in the game's tree
    onplay?: (path: string[]) => Promise<boolean>; // adds a line from the start to the tree: whether the tree holds it then
    reviewVisits?: number; // the review's depth: a position searched less is a first estimate on the chart
    labelVisits?: number; // the label budget: a move is judged once both its positions have this many visits
    engine?: EngineSettings; // the engine's settings (design 09), shown in the settings panel
    onengine?: (change: Partial<EngineSettings>) => void; // a setting changed in the panel
    // What the GPU does in this review, and its first download (design 15). None: the page offers no GPU, and the
    // engine settings do not show it.
    gpu?: { status: GpuStatus; downloadMB: string };
    fold?: MoveFold | null; // the move list's tree folded around the path (Openings)
    // Why the engine does not search the position on screen while its switch is on: the page holds that search
    // (Openings, at a book position: design 32, item 5). The engine header's values line says it while the position has
    // no result, and the threat's line while the threat's size waits for the position's result. The threat itself and a
    // move asked to evaluate do not wait.
    engineNote?: string | null;
  }
  let { view, R, progress = null, game, deepVisits = 0, onposition, onplay, labelVisits = 0, engine, onengine, gpu, reviewVisits = 0,
        deeperPositions = 0, again = null, snapshot = null, board = null, start, tools: pageTools, linesOver, siteLink = null, openIn = null,
        ownSettings, onfeature, onlearnend, onfail, opensAgain = "page", fold = null, engineNote = null }: Props = $props();
  const branches = $derived(game?.shownBranches ?? {});
  const used = (name: string) => onfeature?.(name);
  const last = $derived(R.data.positions.length - 1);
  const TABLE_ROWS = 5; // the Analysis table shows this many rows and scrolls, so the move list under it does not move
  const ROW_EM = 1.9; // a table row's height, in em
  // Class lists used in several places.
  // A label's badge in the text. Its mark is 56% of the circle, as on the board (0.4 in 0.72), and bold, not extra bold,
  // because small text in heavy weights runs together.
  const MENU_ITEM = "menu-item data-disabled:opacity-50 data-disabled:cursor-default";
  const TAB = "flex-1 bg-transparent border-transparent border-b-2 border-b-line rounded-none data-[state=active]:border-b-accent data-[state=active]:font-semibold";

  type Stage = "highlights" | "analysis";
  let stage = $state<Stage>("highlights");
  // The place on screen: a path in the game's tree (tree.ts), the game's own moves or a variation (design 07).
  let path = $state<string[]>(untrack(() => start ?? []));
  let hover = $state<G["move"] | null>(null);
  const wide = new MediaQuery(WIDE);
  const threeCols = $derived(wide.current && !board); // the summary column: the review's
  const tabbed = $derived(!wide.current && !board); // the review's Report and Analysis as tabs, below 1,260 pixels
  // The display settings, kept in this browser by the site (the game's `display`). They open in the analysis column,
  // in the place of the analysis (Lichess's analysis menu takes the move list's place), so that the board shows each
  // change.
  const display = $state(untrack(() => view.display.load()));
  // Each change of a display setting is kept, and counted by its name (design 17): not the settings as they load.
  let shownDisplay = $state.snapshot(display);
  $effect(() => {
    const now = $state.snapshot(display);
    view.display.save(now as G["display"]);
    const was = shownDisplay;
    for (const k of Object.keys(now) as (keyof typeof now & string)[]) if (JSON.stringify(now[k]) !== JSON.stringify(was[k])) used(`display ${k}`);
    shownDisplay = now;
  });
  // What the labels judge (design 10): each turn as a whole, or each edge. It sets the labels' unit in the move list, on
  // the board, in the counts and on the chart. A game that numbers its moves apart from its turns has one move a turn:
  // by turn and by move judge the same, so it has no choice ("Review by"), and each move shows its own label.
  const unit = $derived<Unit>(view.numbers ? "edge" : display.judge);
  // The players' names in the texts: the game's (Tak's White and Black), else Blue and Red (game.ts, PLAYER_NAME).
  const sideName = $derived(view.players ?? PLAYER_NAME);
  // The unit after the lead and the margin, where the game names its score (Tak's " flats"), else none.
  const scoreUnit = $derived(view.score ? ` ${view.score.word}` : "");
  // The score of the review's losses beside the win chance (model.ts, `review`'s kind): the lead, or the margin where
  // the game's engine gives no lead (Tak's, design 34, "The lead"). A variation's moves are judged in it too, and the
  // move list's tooltips, the chart's note and the Report name it.
  const scoreKind = $derived(R.kind);
  /** A result's or a candidate's lead, where the game's engine gives one. */
  const leadOf = (x: { lead?: number } | undefined) => (view.noLead ? undefined : x?.lead);
  /** The engine header's row after its margin: the margin's unit, then the lead where the game's engine gives one. One
   *  string, so that the row is one text node: a split there moves the lead's glyphs by a fraction of a pixel. */
  const afterMargin = (x: { lead?: number } | undefined) => {
    const lead = leadOf(x);
    return lead === undefined ? scoreUnit : `${scoreUnit} · lead ${sideText(lead, 0, "0")}${scoreUnit}`;
  };
  // The candidates' Lead column, where the engine gives a lead: a property of the game, so that the column never comes
  // or goes after the table shows (measureColumns keeps the table's layout).
  const leadColumn = $derived(!view.noLead);
  // The threat's words for the side to move that does nothing: the game's where it has no pass (Tak's), else a pass's.
  const passWords = $derived(view.words.pass ?? { you: "pass", side: "passes", noun: "pass" });
  // The Advantage chart's lines beside the win chance: the score's, and the second number's where the game has one.
  const chartLines = $derived(advantageLines(view, sideName[0]));
  // Whose moves the review explains ("Review for"): both, or one player. The other's moves show without labels, numbers,
  // notes or the engine's lines, on the board and on the chart too. The counts keep both players.
  // The labels of the player chosen in "Review for". The board labels the moves the player asked for, on both sides.
  const forSide = (p: Player) => !!board || display.reviewFor === "both" || (display.reviewFor === "blue") === (p === 0);
  /** The quality label of the game's edge `i` by `by`: its turn's by turn, its own by edge, and none for the player
   *  that "Review for" leaves out. By the review's unit, the default, it is the label that the move list shows. */
  const shownLabel = (i: number, by: Unit = unit): Label | null => {
    const e = R.edges[i];
    return !e || !forSide(e.player) ? null : by === "edge" ? e.label : R.turnOf[i]?.label ?? null;
  };
  /** The review's judgment of the edge `i`, or by turn of the turn that starts at it (`shownLabel`'s label, with the
   *  loss that the label comes from). Null when the review has no label for it. */
  const shownJudgment = (i: number): BookJudgment | null => {
    const label = shownLabel(i), x = unit === "edge" ? R.edges[i] : R.turnOf[i];
    return label && x ? { label, loss: x.loss } : null;
  };
  let settingsOpen = $state(false);
  // The engine's settings (design 09) open under the engine header, from its gear, as Lichess's open from the gear in
  // its engine box: the header's values and its search bar stay in view while they change. The display settings take the
  // header's place, so one panel shows at a time.
  let engineOpen = $state(false);
  // The side columns end where the window ends, less the page's margin, but never above the board's bottom edge, so that
  // the step controls stay in view and the page fits the window. They are measured again whenever the board's column or
  // the page changes size, not only the window: the row above the board, where its text takes more lines, or a bar of
  // the browser's own, move it too.
  let boardCol = $state<HTMLElement>(), boardWrap = $state<HTMLElement>();
  let sideHeight = $state<string>(); // in pixels, once it is measured
  function measureSide() {
    if (!boardCol) return;
    const col = boardCol.getBoundingClientRect();
    const margin = parseFloat(getComputedStyle(document.documentElement).fontSize); // the page's 1rem
    sideHeight = `${Math.max(col.bottom, window.innerHeight - pageScrollTop() - margin) - col.top}px`;
  }
  $effect(() => {
    if (!boardCol) return;
    const watch = new ResizeObserver(measureSide);
    watch.observe(boardCol);
    watch.observe(document.body);
    return () => watch.disconnect();
  });
  $effect(() => { void innerWidth.current; void innerHeight.current; void wide.current; void display.win; measureSide(); });
  // Learning from mistakes (Hedge School's design 35, learn.svelte.ts): the mode's card takes the candidates' place, and
  // while a mistake is not solved, the page leaves out what gives its answer. What follows asks the mode what that is.
  // None on the Analysis board, which has no review, nor in a game whose part is still to come (`noLearn`).
  const learn = untrack(() => (board || view.noLearn ? null : new LearnMode<G>({
    view, review: () => R, game: () => game, unit: () => unit, names: () => mainNames, path: () => path, depth: () => reviewVisits,
    settings: () => `${unit} ${display.reviewFor} ${engine?.network} ${reviewVisits}`,
    mapHint, rings: !!view.startOf, showBoard, go: p => setPath(p), playLine: p => playPath(p, null),
    ended: end => onlearnend?.(end),
  })));
  // As the page goes, `learn_end` goes with the last events that PostHog's client sends
  $effect(() => (learn ? beforeLeave(() => learn.ends()) : undefined));
  /** Whether the area map of a mistake's turn can be a hint. Where the review has its two maps, they must mark a fall at the
   *  player's smallest value, as the card says that the minus signs show where the turn lost area. Else they come from
   *  the page's short searches (askOwnership), with the engine on. */
  function mapHint(m: Moment<G>): MapHint {
    const paths = [m.start, m.end].map(n => mainNames.slice(0, n)), [before, after] = paths.map(p => game?.mapAt(p));
    if (!view.map || !game) return "none";
    if (!before || !after) return game.paused || paths.some(p => game.hasNoMap(p) || game.mapFailed(p)) ? "none" : "comes";
    return differenceMap(aligned(before, after), after, m.player, display.mapMin.difference).some(x => x?.kind === "fall") ? "ready" : "empty";
  }
  // The game's moves and positions: the same arrays from one result to the next, so that what is derived from them is
  // not derived again at each result.
  const moves = $derived(R.data.moves);
  const gamePositions = $derived(R.data.positions);
  const mainNames = $derived(moves.map(m => view.moveName(m.edge)));
  // The path key of each position of the game: the first i moves.
  const mainKeys = $derived(prefixKeys(mainNames));
  const here = $derived(pathKey(path));
  const mainAt = $derived(mainIndex(path, mainNames)); // the place on the game's line, or null in a variation
  const pos = $derived(mainAt ?? sharedLength(path, mainNames)); // on the game's line: here, or where the variation leaves it
  const branchNode = $derived(mainAt === null ? branches[here] : undefined);
  const position = $derived(branchNode?.position ?? R.data.positions[pos]);
  /** The place that the ring marks, with its name: where the engine's best turn starts. */
  const hintPlace = $derived(learn?.moment && learn.best ? view.startOf?.(learn.best.move, learn.moment.position, learn.best.before, position) : undefined);
  // The game has ended here: only the rules end it. A game that ended early (a resignation, a forfeit) or a line that
  // stops (the Analysis board's, an unfinished game) has a search at its last position, as any position.
  const over = $derived(!!position.over);
  // The engine's own result: where the review takes a position's values from the book, the analysis column shows the
  // engine's search there (ReviewData `searched`). Both come with their twins by position (GameAnalysis.analysisOf).
  // While a try waits for its verdict, the page keeps the values of the position before it (`valued`).
  const valued = $derived(learn?.valued(path) ?? path);
  const valuedKey = $derived(pathKey(valued)), valuedAt = $derived(mainIndex(valued, mainNames));
  const valuedPosition = $derived(learn?.trying ? R.data.positions[valued.length] : position);
  const valuedOver = $derived(!!valuedPosition.over);
  const analysis = $derived(valuedOver ? undefined : valuedAt !== null ? (R.data.searched ?? R.data.analysis)[valuedAt] : branchNode && game?.analysisOf(path));
  // The engine's choices there: none where they give the answer of a mistake that is not solved
  const hidden = $derived(!!learn?.hides(path));
  const choices = $derived(hidden ? undefined : analysis);
  // The position's complexity (model.ts), and its likely edges for the meter
  const difficulty = $derived(complexity(analysis, valuedPosition.player));
  const meter = $derived(likelyMoves(choices, position.player));
  const METER_WORDS = { good: "good or better", inaccuracy: "inaccuracy", mistake: "mistake", blunder: "blunder" } as const;
  const meterText = (m: NonNullable<typeof meter>) =>
    `Likely ${view.words.moves}: ${METER_GROUPS.map(g => `${Math.round(100 * m[g])}% ${METER_WORDS[g]}`).join(" · ")}` +
    (m.unsearched >= 0.005 ? ` · ${Math.round(100 * m.unsearched)}% not searched` : "");
  // The difficulty line's tooltip and accessible name: the mark's meaning, the complexity in words, then the meter's
  // shares. None before the search gives the position's edges.
  const difficultyNote = $derived([
    isHard(difficulty) ? `${HARD_NOTE}.` : "",
    difficulty !== undefined ? `Difficulty ${costText(difficulty)}: the engine's likely ${view.words.moves} lose ${pct(difficulty)} of win chance here`
      + ` on average. A position is hard from ${Math.round(100 * HARD)}%.` : "",
    meter ? meterText(meter) : "",
  ].filter(Boolean).join(" ") || undefined);
  const mover = $derived(position.player as Player);
  const lastPlayed = $derived(moveInto(path)); // the move that led here, in the game or a variation
  /** The moves of the turn before the last move of `p`, as far as there: a turn has two at most. The board marks them
   *  with it, by turn and by move alike, as the review's unit changes the grouping of the labels only, and in a played
   *  move's preview too. */
  function earlierOf(p: string[]): G["played"][] {
    if (p.length < 2 || moveFrom(p.slice(0, -1)).first) return [];
    const m = moveInto(p.slice(0, -1));
    return m ? [m] : [];
  }

  // The tree's children: the game's next move first, on its line, then the variations, in the order they were added.
  // Derived from the variations' keys in their order: a variation's search result changes neither.
  const branchOrder = $derived(Object.entries(branches).sort((a, b) => a[1].order - b[1].order).map(([k]) => k).join("\n"));
  const kids = $derived(branchChildren(branchOrder ? branchOrder.split("\n").map(k => k.split(" ")) : []));
  const allKids = (p: string[]) => kids.get(pathKey(p)) ?? [];
  /** The move that the list shows after a position: the game's next move on its line, else its first variation. */
  function nextOf(p: string[]): string | null {
    const i = mainIndex(p, mainNames);
    return (i !== null && i < mainNames.length ? mainNames[i] : allKids(p)[0]?.at(-1)) ?? null;
  }
  /** A position's fold (Openings), with the move that the list shows after it. */
  const foldAt = (p: string[]) => fold?.at(p, nextOf(p)) ?? null;
  // The moves of the path that a closed fold holds, by their keys: they stay, as the path to the position on screen is
  // always open. A string, so that the list's rows run again only when the path goes into or out of a folded line, not
  // at each step.
  const pathFolded = $derived.by(() => {
    if (!fold) return "";
    const keys: string[] = [];
    for (let k = 1; k <= path.length; k++) {
      const f = foldAt(path.slice(0, k - 1));
      if (f && !f.open && f.moves.includes(path[k - 1])) keys.push(pathKey(path.slice(0, k)));
    }
    return keys.join("\n");
  });
  const keptOpen = $derived(new Set(pathFolded.split("\n")));
  /** A position's variations that the list shows: not those of a mistake that is not solved (learn.svelte.ts), and with
   *  a fold (Openings), those that a closed fold does not hide, and the path to the position on screen. The move that the
   *  list shows after the position is never in its fold. */
  function branchKids(p: string[]): string[][] {
    const all = allKids(p).filter(c => !learn?.hidesBranch(c)), f = foldAt(p);
    return !f || f.open ? all : all.filter(c => !f.moves.includes(c.at(-1)!) || keptOpen.has(pathKey(c)));
  }
  function childrenOf(p: string[]): string[][] {
    const i = mainIndex(p, mainNames);
    return [...(i !== null && i < mainNames.length ? [[...p, mainNames[i]]] : []), ...branchKids(p)];
  }
  const positionOf = (p: string[]): G["position"] | undefined => game?.positionAt(p);
  // The turn of the move from a place, and whether it is the turn's first edge: the game's own turns on its line, and in
  // a variation the turn goes on while the same player moves.
  const turnCache = $derived.by(() => { void gamePositions; void branches; return new Map<string, MoveNumber>(); });
  function moveFrom(p: string[]): MoveNumber {
    const i = mainIndex(p, mainNames);
    if (i !== null && i < R.edges.length) return { turn: R.turnOf[i].number, first: opensTurn(R.turnOf[i], i) };
    if (!p.length) return view.turn(positionOf([])?.count ?? 0);
    const key = pathKey(p), known = turnCache.get(key);
    if (known) return known;
    const parent = p.slice(0, -1), up = moveFrom(parent);
    const first = positionOf(p)?.player !== positionOf(parent)?.player;
    const t = { turn: up.turn + (first ? 1 : 0), first };
    turnCache.set(key, t);
    return t;
  }
  // The notation's numbers: the turns', or the game's own where it numbers its moves apart from its turns (Game.numbers)
  const ownNumber = (played: number) => moveNumber(view, positionOf([])?.count, played);
  const numberFrom = (p: string[]): MoveNumber => ownNumber(p.length) ?? moveFrom(p);
  /** The numbers of edges played one after another from a place, by who plays them. */
  function turnsFrom(p: string[], players: Player[]): MoveNumber[] {
    if (view.numbers) return players.map((_, k) => ownNumber(p.length + k)!);
    const out: MoveNumber[] = [];
    players.forEach((pl, k) => {
      if (k === 0) { out.push(moveFrom(p)); return; }
      const first = pl !== players[k - 1];
      out.push({ turn: out[k - 1].turn + (first ? 1 : 0), first });
    });
    return out;
  }
  const turnText = (t: MoveNumber) => `${t.turn}${t.first ? "." : "..."}`;
  /** A move's number as the record writes it before the move: "12. ", and "12... " for a turn's second edge. */
  const turnBefore = (index: number) => {
    const t = R.turnOf[index];
    return `${turnText(ownNumber(index) ?? { turn: t.number, first: opensTurn(t, index) })} `;
  };
  /** A move in the record's notation with its turn: "12. L10-N11", and "12... N11-Q10" for a turn's second edge. */
  const moveText = (index: number) => `${turnBefore(index)}${view.notation(R.edges[index])}`;
  // The move list explains these labels under their turn.
  const COMMENTED: Label[] = ["great", "mistake", "blunder"];

  // A candidate's row, tinted by Blue's win chance after it: blue when it favours Blue, red when it favours Red. The
  // tint is a diverging scale in equal steps per side, not a continuous one: steps are easier to tell apart than shades.
  // The steps start at chess.com's win-chance bands (labels.ts: 2%, 5%, 10%, 20%), here as the distance from 50%, so
  // that they are narrow near 50%, where small differences matter. Under 2% from 50%, no tint. Each step's colour is a
  // token of the site's style sheets, over the table's background (site.css, `--table-bg` and `--blue-step-1` to
  // `--red-step-4`): a site whose sides' colours are near its panel's lightness sets them (Mistak).
  const TINT_STEPS = [0.02, 0.05, 0.10, 0.20]; // where each step starts
  function rowTint(blueWin: number) {
    const step = TINT_STEPS.findLastIndex(from => Math.abs(blueWin - 0.5) >= from) + 1;
    return step ? `background: var(--${blueWin > 0.5 ? "blue" : "red"}-step-${step})` : "";
  }

  // The engine's candidates on the board (model.ts), each with its note: rank 1's own values, and the others' cost
  // against rank 1 (costText), even when it is 0. A candidate after rank 1 in the engine's order can be better than
  // it, by a little: its cost then has a plus. A symmetric twin is drawn too, with its move's rank and note: it is the
  // same move, and either edge can be played.
  const candidates = $derived<BoardCandidate<G["move"]>[]>(shownCandidates(view, choices, mover).flatMap(({ c, rank, gap, gapPts, twins }) => {
    const chances = rank === 1 ? ownChances(c) : null, lead = leadOf(c);
    const note = chances ? `${sideName[mover]} wins ${chances.win}${chances.draw !== null ? ` · draw ${chances.draw}` : ""}${lead !== undefined ? ` · lead ${sideText(lead, 1, "0")}` : ""}`
      : costText(gap, gapPts);
    return [c, ...twins].map(x => ({ move: x.edge, rank, note }));
  }));

  // The opening book (design 32, items 3 and 8): its table in the candidates' place, with the switch "Book" or
  // "Candidates", off until the player turns it on, each page with its own kept choice (place.svelte.ts). Only in the
  // early edition, and only where the book's index loads: elsewhere the column stays as it was, with no switch. The
  // table's rows and the board's numbers point at each other (`book.pointed`), and the row pointed at draws its line as
  // a candidate's does. A book move played from the table is a variation, as any move that the player plays. The rows
  // follow "Review by" (`unit`): by turn, at a turn's start, each row is a whole turn.
  // The notation of each position on the path from the start: the game's as far as the path follows it, then the
  // variation's nodes'
  const pathNotations = $derived.by(() => {
    const { start, keys } = branchLine(path, mainNames);
    return [...gamePositions.slice(0, start.length + 1), ...keys.map(k => branches[k]?.position)]
      .map(p => (p ? view.book?.notation(p) : undefined));
  });
  // The site's book (the game's `book`), on this page: none where the site has none. It takes the game's komi: at a
  // komi, the Book tab says that the book's values are the engine's at komi 0 (Hedge School's design 24).
  const book = untrack(() => view.book?.place(board ? "board" : "review", () => pathNotations, () => unit,
                                              { path: () => path, used, komi: () => game?.komi ?? 0 })) ?? null;
  /** The book, while the table shows it: not where it gives the answer of a mistake that is not solved. */
  const openBook = $derived(book?.showsBook && !hidden ? book : null);
  /** The book's place on this page, which the view made from the game's `book.place`: Openings reads its own. */
  export function bookPlace() { return book; }

  // The engine's line from the candidate pointed at, on the board or in the table (KaTrain's and Lizzie's way), each
  // edge with its mover. Only for a candidate with enough visits (the board's rule), and only as far as the search
  // trusts it (trustedLine): the line of a barely searched move means little. A line needs an edge after the candidate.
  const trusted = (c: Candidate<G["move"]>): G["move"][] | null => {
    if (!analysis || !enoughVisits(analysis, c)) return null;
    const edges = trustedLine(c);
    return edges.length < 2 ? null : learn?.cut(path, edges) ?? edges;
  };
  const hoverCandidate = $derived(hover && choices ? choices.candidates.find(c => view.equal(c.edge, hover!)) : undefined);

  // The line listed under the table (Lichess lists the engine's line under its header, one line by default): the line
  // of the candidate pointed at, or else of the selected one, rank 1 or the candidate last clicked (in the table or
  // on the board). So the pointer can go from a row to its line. Pointing at an edge of the list draws the line up to it on the board, all at once, and a
  // click plays the line up to it as a variation (Lichess's playUciList).
  // A click on a candidate, in the table or on the board, selects and pins it: its line stays on the board, and goes on
  // drawing, when the pointer leaves. A second click unpins it.
  let selectedRank = $state(1);
  let pinned = $state(false);
  let listHover = $state<number | null>(null); // a new position starts with none of these (setPath)
  function pick(rank: number) {
    if (pinned && selectedRank === rank) pinned = false;
    else { selectedRank = rank; pinned = true; }
  }
  // Ranks count the engine's distinct moves (rankOf): a symmetric twin has its move's rank.
  const selectedCandidate = $derived(choices ? distinctCandidates(choices)[selectedRank - 1] : undefined);
  const pinnedCandidate = $derived(pinned ? selectedCandidate : undefined);
  const listCandidate = $derived(hoverCandidate ?? selectedCandidate);
  const listRank = $derived(listCandidate && analysis ? rankOf(view, analysis, listCandidate.edge) : 0);
  const listLine = $derived(listCandidate ? trusted(listCandidate) : null);
  const listTurns = $derived(listLine ? turnsFrom(path, view.lineMovers(position, listLine.length)) : []);
  const selectRank = (move: G["move"]) => {
    const k = rankOf(view, analysis, move);
    if (k > 0) pick(k);
  };
  const hoverRank = $derived(hover ? rankOf(view, analysis, hover) : 0);
  /** The path of an engine's line from a position of the tree, along the tree's moves that give its positions (nodesOf):
   *  the tree can have a move of the line under another name. */
  const linePath = (start: string[], line: G["move"][]): string[] => {
    const p = [...start, ...line.map(m => view.moveName(m))];
    return game?.nodesOf(p) ?? p;
  };
  // How far the listed line follows the tree from here: its edges played in the game, or in a variation.
  const listKnown = $derived(treeMarks(linePath(path, listLine ?? []), path.length, mainNames, key => key in branches));
  const play = (k: number) => { if (listLine) playPath([...path, ...listLine.slice(0, k + 1).map(m => view.moveName(m))], "listed line played"); };
  /** Plays a line from the start: along the tree where it is there, as a new variation where it is not, then goes there.
   *  It goes nowhere where the player deleted the line's start meanwhile (`onplay`). A review snapshot plays along the
   *  tree alone, and its bar says why (nudge). `feature`: what the player used, or null for
   *  a mistake's solution, which `learn_end` counts (`learn_shown`). `stepwise`: it goes there edge by edge, at the
   *  engine's line's pace (a trap and its refutation, design 32, item 7). */
  async function playPath(target: string[], feature: string | null, stepwise = false) {
    target = game?.nodesOf(target) ?? target; // a move that gives a node's position goes there
    if (snapshot && !positionOf(target)) { nudge(); return; }
    if (feature) used(feature);
    if (onplay && !(await onplay(target))) return;
    clearInterval(stepping);
    if (!stepwise || matchMedia("(prefers-reduced-motion: reduce)").matches || sharedLength(target, path) !== path.length) {
      setPath(target, true);
      return;
    }
    // Each step from the position on screen, while the player does not go elsewhere
    let k = path.length;
    const step = () => {
      if (k >= target.length || mainIndex(path, target) !== k) clearInterval(stepping);
      else setPath(target.slice(0, ++k), true);
    };
    step();
    stepping = setInterval(step, LINE_STEP_MS);
  }
  let stepping: ReturnType<typeof setInterval> | undefined;
  $effect(() => () => clearInterval(stepping));
  /** Goes to a line from the start, which the page adds to the tree first where it is not there (`onplay`): Openings'
   *  links to another line and its "Back to the main line" (design 32, item 5). */
  export async function visit(target: string[]) {
    if (onplay && !positionOf(target) && !(await onplay(target))) return;
    clearInterval(stepping);
    setPath(target);
  }
  /** A row from the book's table or its number on the board: its edge or its turn, or a trap and its refutation
   *  (`refutation`). More than one edge plays edge by edge. */
  function playBook(edges: string[], refutation = false) {
    playPath([...path, ...edges], refutation ? "book refutation played" : "book move played", edges.length > 1);
  }
  let nudged = $state(false), nudgeTimer: ReturnType<typeof setTimeout> | undefined;
  function nudge() {
    nudged = true;
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(() => (nudged = false), 2500);
  }
  // Space plays the pinned candidate, or rank 1 (Lichess's Space plays its best move): the book's, while the table
  // shows the book.
  function playCandidate() {
    if (openBook) { if (openBook.rows[0]) playBook(openBook.rows[0].edges); return; }
    const c = pinnedCandidate ?? choices?.candidates[0];
    if (c) playPath([...path, view.moveName(c.edge)], "candidate played");
  }

  // The player's own moves, always on (Lichess's Analysis board): the puzzles' edge input, on the position's rules from
  // the engine. A move that is the game's goes along the game; another makes a variation.
  // A move that the input replaces plays from the position before it (ownMoves.ts).
  const own = untrack(() => ownMoves(view, () => path, target => game?.nodesOf(target) ?? target,
                                     target => {
    if (learn?.takesMove) { void learn.play(target); return; }
    // The line goes to the tree first: the positions of a try that it goes on from are then the player's, and stay
    void playPath(target, `own ${view.words.move} played`);
    learn?.leave();
  }));
  const input = own.input;
  // A move's shape in the lists (the game's `Shape`), read once: a component read from `view` in the markup is made
  // anew for each move, with effects of its own.
  const Shape = untrack(() => view.Shape);
  // The player's notes on the board, by position, for this visit only (Lichess keeps an Analysis board's shapes on each
  // position of its tree).
  let notesAt = $state<Record<string, G["note"][]>>({});
  const knownRules = new Map<string, G["rules"]>();
  $effect(() => {
    const key = here, end = over;
    own.shown(key);
    input.rules = null;
    if (end || !game) return;
    const known = knownRules.get(key);
    if (known) { input.rules = known; return; }
    let current = true;
    game.rulesAt(key ? key.split(" ") : [])
      .then(r => { knownRules.set(key, r); if (current) input.rules = r; })
      .catch(() => {}); // without the rules, no own moves here
    return () => { current = false; };
  });

  // The board's line: the listed line up to the edge pointed at in the list, or the line of the candidate pointed at, or
  // of the pinned one. While the table shows the book, the line of the book's row pointed at.
  const lineEdges = $derived(openBook ? openBook.line : listHover !== null && listLine ? listLine.slice(0, listHover + 1)
    : hoverCandidate ? trusted(hoverCandidate) : pinnedCandidate ? trusted(pinnedCandidate) : null);
  // The board's numbers, and what pointing at one and clicking it do: the book's rows while the table shows the book,
  // else the engine's candidates. A book row's number is on its first move, and on that move's twin where it has one.
  // A click plays the row, or the twin.
  const numbers = $derived(openBook ? {
    candidates: openBook.numbers, pointed: openBook.numbered ? view.parseMove(openBook.numbered) : null,
    point: (e: G["move"] | null) => openBook.point(e === null ? null : view.moveName(e)),
    click: (e: G["move"]) => playBook(openBook.movesAt(view.moveName(e))), dblclick: undefined,
  } : {
    candidates, pointed: hover ?? pinnedCandidate?.edge ?? null, point: (e: G["move"] | null) => { hoverOnBoard = true; hover = e; },
    click: selectRank, dblclick: (e: G["move"]) => playPath([...path, view.moveName(e)], "candidate played"),
  });

  // The threat (Lichess's "Show threat", its key x, the engine header's switch): the engine searches the position after
  // a pass by the side to move (GameAnalysis.askThreat), and the board draws the other player's best turn from there, as it
  // draws the engine's line, in the other player's colour. At a turn's start the pass forfeits the whole turn, and in its
  // middle the turn's second edge. The header shows the position's values after the pass, and what the pass costs the
  // player, in the units of a move's loss (design 10). A candidate pointed at or pinned shows its own line in its place.
  // For the visit only, as on Lichess. Its numbers are in warning triangles, so that it reads as a threat (Lichess draws
  // its threat as the one red arrow, and red is a player's colour here).
  let threatAsked = $state(false);
  const threatOn = $derived(threatAsked && !hidden);
  // Why the position has no threat, where the game's engine refuses the position after a pass (Game.noPass: Tak's
  // first two plies and the end of a game): the switch's title and the note say it. Text that a player follows.
  const noThreat = $derived(view.noPass?.(position));
  // The threat's line is the other player's turn: a move, where each turn is one (Tak's)
  const threatTurnWord = $derived(view.oneMoveATurn ? view.words.move : "turn");
  const threatWords = $derived(`the ${view.words.opponent}'s best ${threatTurnWord} if you ${passWords.you}`);
  // The switch's title: why there is no threat here, what a review snapshot shows, or what the threat is
  const threatTitle = $derived(noThreat ? `Show threat: none here. ${noThreat[0].toUpperCase()}${noThreat.slice(1)}.`
    : snapshot ? "Show threat: a review snapshot shows only a threat that was saved. It does no searches."
    : `Show threat: ${threatWords}`);
  function toggleThreat() {
    if (hidden) return;
    threatAsked = !threatAsked;
    if (threatAsked) used("threat shown");
  }
  const threatPath = $derived([...path, view.moveName(null)]);
  $effect(() => {
    const p = threatOn ? (here ? here.split(" ") : []) : null;
    untrack(() => game?.askThreat(p));
  });
  const threat = $derived(threatOn ? game?.threatAt(path) : undefined);
  const threatState = $derived<ThreatState | null>(threatOn && game ? game.threatState(path) : null);
  const passed = $derived(threatOn ? game?.passedAt(path) : undefined); // the position after the pass
  // The threat's line: the other player's turn of the first choice's line after the pass (threatTurn)
  const threatEdges = $derived(threat?.candidates[0] && passed ? threatTurn(threat.candidates[0], view.movesLeft(passed)) : null);
  // What the pass costs the player: the position's value less the value after the pass, from the player's side, in win
  // chance and in the lead, as a move's loss (design 10). Both from searches with the same settings
  // (GameAnalysis.threatCost), so that the size does not mix depths.
  const threatCost = $derived(threat && game?.threatCost(path));
  // The board shows the threat while no candidate's line shows: its line starts after the pass
  const threatShown = $derived(!lineEdges && !!threatEdges);
  const boardEdges = $derived(lineEdges ?? threatEdges);
  const line = $derived.by((): LineMove<G>[] | null => {
    const from = lineEdges ? position : passed;
    if (!boardEdges || !from) return null;
    const movers = view.lineMovers(from, boardEdges.length);
    return boardEdges.map((move, i) => ({ move, player: movers[i], step: stepsNow?.[i] }));
  });

  // The listed line's edges played, from the engine's rules, asked once for each line: the edge each one cuts, and the
  // regions and areas after it. The board's line is a part of the listed line, so their steps are the same. The board
  // shows the cut edges cut, and the regions as they become.
  // The steps of each line that the rules played, by the line's start and edges (lineKey): asked once for each line.
  // Without them, a line still shows.
  let stepsByLine = $state.raw<Record<string, G["step"][]>>({});
  const askedSteps = new Set<string>();
  const lineKey = (start: string[], edges: G["move"][]) => `${pathKey(start)}|${edges.map(m => view.moveName(m)).join(" ")}`;
  function askSteps(start: string[], edges: G["move"][]) {
    const key = lineKey(start, edges);
    if (!game || key in stepsByLine || askedSteps.has(key)) return;
    askedSteps.add(key);
    game.lineSteps(start, edges).then(steps => (stepsByLine = { ...stepsByLine, [key]: steps })).catch(() => {});
  }
  type StepsHad = { at: string; edges: G["move"][]; steps: G["step"][] };
  /** The last steps that came for the line that `line` gives (its start and edges), with the position on screen then:
   *  asked for once for each line (askSteps), and read by stepsOf. */
  function keptSteps(line: () => { start: string[]; edges: G["move"][] } | null): { readonly had: StepsHad | null } {
    let had = $state<StepsHad | null>(null);
    const key = $derived.by(() => { const l = line(); return l ? lineKey(l.start, l.edges) : null; });
    $effect(() => {
      const k = key, steps = k ? stepsByLine[k] : undefined;
      if (!k) return;
      untrack(() => {
        const l = line()!;
        if (steps) had = { at: here, edges: l.edges, steps };
        else askSteps(l.start, l.edges);
      });
    });
    return { get had() { return had; } };
  }
  // The board's line in full (lineEdges is a part of it): the book's row's while the table shows the book, else the
  // listed line
  const lineStepsKept = keptSteps(() => {
    const edges = openBook ? openBook.line : listLine;
    return edges ? { start: path, edges } : null;
  });
  // The threat's, from the position after the pass
  const threatStepsKept = keptSteps(() => (threatEdges ? { start: threatPath, edges: threatEdges } : null));
  // The steps of a line from here, as far as it matches the line whose steps came (`had`). The search can lengthen or
  // change a line while it shows: until the new line's steps come, the steps of the edges it shares with the line
  // before stay.
  function stepsOf(edges: G["move"][] | null, had: StepsHad | null): G["step"][] | null {
    if (!edges || !had || had.at !== here) return null;
    let k = 0;
    while (k < edges.length && k < had.edges.length && view.equal(edges[k], had.edges[k])) k++;
    return had.steps.slice(0, k);
  }
  const stepsNow = $derived(stepsOf(boardEdges, lineEdges ? lineStepsKept.had : threatStepsKept.had));
  const listSteps = $derived(stepsOf(listLine, lineStepsKept.had));

  // The line as far as drawn (lineDrawing.svelte.ts): one edge at a time (the default, a display setting), or all at
  // once. Pointing at another candidate draws its line again; a line that the search lengthens goes on from the edges
  // drawn. Its edges as one string, so that the drawing goes on while the search sends the same line again.
  // The threat's line is drawn from the position after the pass.
  const lineText = $derived(boardEdges ? boardEdges.map(m => view.moveName(m)).join(" ") : null);
  const lineStart = $derived(lineEdges ? here : pathKey(threatPath));
  const lineDrawing = new LineDrawing();
  // The line pointed at in the list shows at once, as far as the edge pointed at.
  $effect(() => lineDrawing.draw(lineText === null ? null : lineStart, lineText ? lineText.split(" ") : [],
                                 !display.lineSteps || listHover !== null));
  const drawnLine = $derived(line && line.slice(0, Math.max(1, lineDrawing.shown)));

  // A variation's preview (design 07): pointing at a variation's move in the move list shows the variation's line on the board,
  // from the position where it leaves the game, up to the move (branchLine, tree.ts). A row that forks from another
  // variation shows the edges the two share too. It shows as the engine's line shows: its edges numbered, one at a time or
  // all at once (the same display setting), with the edges they cut and the regions they close, from the variation's own
  // positions. The rows of dots or pills look alike, and the board tells them apart. It ends when the pointer leaves.
  // The engine's line shown as a variation under a bad turn's note (bestLine): pointing at one of its edges previews it as a
  // variation's line, from where it leaves the game. Its cuts and regions come from the line's steps once the rules have
  // played it. A played move's preview: below.
  type Preview = { kind: "move"; index: number } | { kind: "branch"; path: string[] }
    | { kind: "engine"; start: string[]; line: G["move"][]; k: number };
  let preview = $state<Preview | null>(null);
  // The preview under the pointer, where the display settings have it. None at the move that the board shows already
  const pointedPreview = $derived(preview && (preview.kind === "move" ? display.previewMoves && preview.index + 1 !== mainAt : display.previewBranches)
    ? preview : null);
  // The line that the card of learning from mistakes shows (the enemy's answer to a refused turn, or the game's turn), as
  // a preview of an engine's line is drawn. It gives way while the pointer shows another line or move, and to an edge that
  // the player begins.
  const learnLine = $derived.by((): Preview | null => {
    const l = learn?.drawn;
    return l && !pointedPreview && !lineEdges && !input.pending ? { kind: "engine", start: l.start, line: l.line, k: l.line.length - 1 } : null;
  });
  const shownPreview = $derived(pointedPreview ?? learnLine);
  $effect(() => { const p = shownPreview; if (p?.kind === "engine") untrack(() => askSteps(p.start, p.line)); });
  const branchPreview = $derived.by(() => {
    const p = shownPreview;
    if (!p || p.kind === "move") return null;
    if (p.kind === "engine") {
      const { start, line, k } = p, from = positionOf(start);
      if (!from) return null;
      const steps = stepsByLine[lineKey(start, line)], movers = view.lineMovers(from, k + 1);
      const edges = line.slice(0, k + 1).map((move, i): LineMove<G> => ({ move, player: movers[i], step: steps?.[i] }));
      return { start, from, edges };
    }
    const { start, keys } = branchLine(p.path, mainNames), from = positionOf(start);
    if (!from) return null;
    const { edges } = treeLine(keys.map(k => k.split(" ")));
    return edges.length ? { start, from, edges } : null;
  });
  // Pointing at a later move of the same line goes on from the edges drawn.
  const previewStart = $derived(branchPreview ? pathKey(branchPreview.start) : null);
  const previewText = $derived(branchPreview ? branchPreview.edges.map(e => view.moveName(e.move)).join(" ") : "");
  const previewDrawing = new LineDrawing();
  $effect(() => previewDrawing.draw(previewStart, previewText ? previewText.split(" ") : [], !display.lineSteps));
  const previewLine = $derived(branchPreview && branchPreview.edges.slice(0, Math.max(1, previewDrawing.shown)));
  // A played move's preview: pointing at one of the game's moves in the move list shows the position after it, with the
  // move as the last edge. Not Lichess's (its move list has none; it shows a small board only for a move of an engine
  // line, ui/lib/src/ceval/view/main.ts): the board tells apart the moves that the list shows as text. It ends when the
  // pointer leaves the move list, so that the board does not flicker between moves.
  const movePreview = $derived(pointedPreview?.kind !== "move" ? null
    : { index: pointedPreview.index, position: gamePositions[pointedPreview.index + 1], move: moves[pointedPreview.index] });
  // Either preview: the board shows nothing of the position on screen.
  const previewing = $derived(!!branchPreview || !!movePreview);
  // The line on the board is the mode's own at the mistake's start, over the game's turn: a move that the player begins
  // takes it off.
  const underLine = $derived(learnLine && learn?.atStart ? learn.ghost : null);
  // A preview starts when the pointer comes onto a move and ends a moment after it leaves the move (PREVIEW_END_MS),
  // so that the pointer can cross the gap to the next move without the board going back between them. Each preview is
  // a display setting (Move list).
  const PREVIEW_END_MS = 120;
  let previewEnd: ReturnType<typeof setTimeout> | undefined;
  function startPreview(p: Preview) {
    clearTimeout(previewEnd);
    preview = p;
  }
  function endPreview() {
    clearTimeout(previewEnd);
    previewEnd = setTimeout(() => (preview = null), PREVIEW_END_MS);
  }
  // The engine's best line from a position, shown as a variation under a bad turn's note (Lichess shows the engine's line
  // after a mistake as a variation): its first choice's line, as far as the search trusts it (trustedLine, by visits).
  const bestLine = (start: string[]): G["move"][] => {
    const first = analysisAt(start)?.candidates[0];
    const line = first ? trustedLine(first) : [];
    return learn?.cut(start, line) ?? line;
  };
  // That line in the move list, from where it leaves the game, merged into the variations there (withLine, as Lichess's
  // computer lines are nodes of its tree): an edge the player has played shows as the variation's own, and the rest of the
  // line follows it, faded. The line follows the search, and the player's variations stay. When the line changes, a
  // variation off the new line shows as a variation of its own, and a variation on it merges into it.
  type EngineStep = { k: number; mover: Player; turn: MoveNumber };
  interface EngineBranch { search: string[]; start: string[]; line: G["move"][]; paths: string[][]; steps: Map<string, EngineStep> }
  function engineBranch(search: string[]): EngineBranch | null {
    const best = bestLine(search), nodes = linePath(search, best), start = nodes.slice(0, sharedLength(nodes, mainNames));
    const line = best.slice(start.length - search.length), from = positionOf(start);
    if (!line.length || !from) return null;
    const movers = view.lineMovers(from, line.length), turns = turnsFrom(start, movers);
    const paths = line.map((_, k) => nodes.slice(0, start.length + k + 1));
    return { search, start, line, paths, steps: new Map(paths.map((p, k) => [pathKey(p), { k, mover: movers[k], turn: turns[k] }])) };
  }
  /** A turn or an edge as its note names it: without the engine's best where that is the answer of a mistake that is not
   *  solved. `start`: the index of its first move. */
  const forNote = <T extends { best: unknown }>(played: T, start: number): T => (learn?.hidesNote(start) ? { ...played, best: undefined } : played);
  const bad = (l: Label | null) => l === "mistake" || l === "blunder";
  /** A turn's variations, a group for each of its edges: the lines from the position before the edge. Under a Mistake's
   *  or a Blunder's note, the engine's best line from where it started (by turn, from the turn's start) joins the
   *  group where it leaves the game, first. A line that leaves the game after the turn shows nowhere: the engine
   *  played the turn as the player did. */
  function turnGroups(t: TurnReview<G>): { rows: BranchRow[]; engine: EngineBranch | null }[] {
    const engines = new Map<number, EngineBranch>();
    if (display.notes) for (const e of t.edges) {
      if (!forSide(e.player) || !(unit === "turn" ? e.index === t.start && bad(t.label) : bad(e.label))) continue;
      const engine = engineBranch(mainNames.slice(0, e.index));
      if (engine && !engines.has(engine.start.length)) engines.set(engine.start.length, engine);
    }
    return t.edges.map(e => {
      const engine = engines.get(e.index) ?? null, kidsOf = engine ? withLine(branchKids, engine.paths) : branchKids;
      return { rows: kidsOf(mainNames.slice(0, e.index)).flatMap(first => branchRows(first, kidsOf)), engine };
    });
  }
  /** The variations from the end of the main line, with its fold first. A turn's groups start before each of its
   *  edges, so these have no turn. On Openings they are the lines played or folded after the book's main line ends
   *  (design 32, `AnalysisOptions.fixedMain`). */
  const endGroup = $derived.by(() => ({
    fold: foldAt(mainNames),
    rows: branchKids(mainNames).flatMap(first => branchRows(first, branchKids)),
  }));
  // The area map (design 30), in its style (the display setting "Area map style"), on the points whose value is at
  // least the style's smallest value. Off on the review and on on the Analysis board by default, each page's own
  // setting. One rule: the map is the map of the position that the board shows. That is the position on screen, or,
  // while a line or a preview shows, the position after its last drawn edge: the engine's line steps with its drawing,
  // and a line drawn all at once, or pointed at in the list up to an edge, shows its last edge's. In Forecast vs board,
  // the board is the board as drawn (drawnBoard). A position's map is its result's, or else a map added to it
  // (askOwnership): a short search of the position, asked for while the map shows the line, in the order of drawing.
  // While the map of the edge drawn now is searched, the board keeps the latest map of the line before it (mapStep),
  // and the legend names the position that the map is from.
  // The styles' names, by what each compares, in the order of Shift+T
  const MAP_STYLE_NAME: Record<MapStyle, string> = { ownership: "Forecast", change: "Forecast vs board", difference: "After vs before" };
  const MAP_STYLES = Object.keys(MAP_STYLE_NAME) as MapStyle[];
  // How the lists write a move (the display setting `notation`): the game's glyphs while the setting asks for them,
  // else its notation. The candidates' table writes its moves so too, in the table's text colour.
  const glyphs = $derived(display.notation !== "text" ? view.glyphs : undefined);
  // A middle dot between a turn's two moves in the variations and the engine's lines: in the shapes, where the game
  // asks for it (`shape.turnDot`: Blueprints' edit arrow ends at the next move's hex), and in notation while the moves
  // are in glyphs, which have spaces of their own, as in a note (inGlyphs). Not with dots: a disc never reaches its
  // neighbour, and a middle dot between discs would read as a smaller disc. Not in the notation's text, which keeps the
  // record's space.
  const turnDots = $derived(!view.numbers && (display.branchForm === "pills" ? !!view.shape.turnDot : display.branchForm === "text" && !!glyphs));
  /** A note's parts: its text, and the moves that it names (a note of text alone is one part). */
  const partsOf = (note: string | NotePart<G>[]): NotePart<G>[] => (typeof note === "string" ? [note] : note);
  /** A note as text, its moves in their notation: its title, and how a turn's notes say a note once. */
  const noteText = (note: NotePart<G>[]) => note.map(p => (typeof p === "string" ? p : view.notation(p))).join("");
  const onceEach = (notes: NotePart<G>[][]) => notes.filter((n, i) => notes.findIndex(m => noteText(m) === noteText(n)) === i);
  // The switch in the board's margin: off, or a style, one click for each. The style changes as often as the player
  // reads a position, so it is on the page, and on the keys: t shows or hides the map, and Shift+T goes to the next
  // style, which shows the map.
  const MAP_SWITCH = ["off", ...MAP_STYLES] as const;
  type MapChoice = (typeof MAP_SWITCH)[number];
  const mapPage = $derived<keyof Display["areaMap"]>(board ? "board" : "review"); // each page keeps its map on or off
  // The mistake whose map learning from mistakes shows (design 35, item 3): the first hint, or with the game's turn. It
  // takes the place of the player's own map, whose setting stays as it is: the switch and the keys then choose for this
  // map alone. It starts in After vs before at each mistake and at its outcome, and the player's choice holds between
  // them, also after the enemy's answer or another position showed.
  const learnMap = $derived(learn?.mapOf && !pointedPreview && (!learn.drawn || learnLine) ? learn.mapOf : null);
  let learnChoice = $derived.by((): MapChoice => { void learn?.moment; return "difference"; });
  const mapChoice = $derived<MapChoice>(learnMap ? learnChoice : display.areaMap[mapPage] ? display.mapStyle : "off");
  const mapOn = $derived(!!view.map && mapChoice !== "off");
  const mapStyle = $derived(mapChoice === "off" ? display.mapStyle : mapChoice);
  function setMap(value: MapChoice) {
    if (learnMap) { learnChoice = value; return; }
    if (value !== "off") display.mapStyle = value;
    display.areaMap[mapPage] = value !== "off";
  }
  const toggleMap = () => setMap(mapOn ? "off" : learnMap ? "difference" : display.mapStyle);
  const nextMapStyle = () => setMap(MAP_STYLES[(MAP_STYLES.indexOf(mapStyle) + 1) % MAP_STYLES.length]);
  // The review's own work runs: its counts are partial. The map stage, after it, leaves them final.
  const reviewRuns = $derived(!!progress && !progress.maps);
  // The line that the board draws, from its start: its edges, the ones drawn so far, and how the legend names it
  // The threat's line starts after the pass, whose position is the board's own with the other player to move.
  type MapLine = { kind: "here" | "line" | "threat" | "branch" | "move"; start: string[]; from: G["position"]; all: LineMove<G>[];
                   drawn: LineMove<G>[] };
  const mapLine = $derived.by((): MapLine => {
    if (learnMap && mapStyle === "difference") // the position after the game's turn, whatever the board draws
      return { kind: branchPreview ? "move" : "here", start: mainNames.slice(0, learnMap.end), from: gamePositions[learnMap.end], all: [], drawn: [] };
    if (learn?.trying) return { kind: "here", start: valued, from: valuedPosition, all: [], drawn: [] }; // whatever a preview shows
    if (branchPreview && previewLine)
      return { kind: shownPreview?.kind === "engine" ? "line" : "branch", start: branchPreview.start, from: branchPreview.from,
               all: branchPreview.edges, drawn: previewLine };
    if (movePreview) return { kind: "move", start: mainNames.slice(0, movePreview.index + 1), from: movePreview.position, all: [], drawn: [] };
    if (line && drawnLine) return threatShown ? { kind: "threat", start: threatPath, from: position, all: line, drawn: drawnLine }
      : { kind: "line", start: path, from: position, all: line, drawn: drawnLine };
    return { kind: "here", start: path, from: position, all: [], drawn: [] };
  });
  /** The path of the line's position after its edge `j` (0: its start). */
  const stepPath = (l: MapLine, j: number) => [...l.start, ...l.all.slice(0, j).map(e => view.moveName(e.move))];
  /** A position's map: the position on screen's from its analysis, which can be the search running now. */
  const mapOf = (p: string[]) => (pathKey(p) === valuedKey ? analysis?.ownership : undefined) ?? game?.mapAt(p);
  // The step of the line whose map shows: the drawn edge's, or the latest one before it while that is searched. A
  // number, then an array, so that a batch of results that changes neither redraws nothing.
  const drawnCount = $derived(mapLine.drawn.length);
  const shownStep = $derived(!mapOn ? null
    : mapStep(Array.from({ length: drawnCount + 1 }, (_, j) => mapOf(stepPath(mapLine, j))), drawnCount));
  const shownOwnership = $derived(shownStep === null ? undefined : mapOf(stepPath(mapLine, shownStep)));
  // The difference style (KaTrain's loss grid, with the rises): two forecasts, before and after. While a line or a
  // variation's preview shows, its start against the step shown, for the player to move at its start. Else the last move
  // to the position shown, by the labels' unit (the turn that ends there, so far, or the edge), for its player. The
  // threat: the position before the pass against the step shown, for the player who passes, so that the map shows where
  // the forecast falls if the player passes.
  type DiffBase = { before: string[]; mover: Player; played: boolean };
  const diffBase = $derived.by((): DiffBase | null => {
    if (mapStyle !== "difference") return null;
    const l = mapLine;
    if (l.kind === "threat") return { before: path, mover: position.player, played: false };
    if (l.kind === "line" || l.kind === "branch") return { before: l.start, mover: l.from.player, played: false };
    const p = l.start, mover = p.length ? positionOf(p.slice(0, -1))?.player : undefined;
    if (mover === undefined) return null;
    let b = p.length - 1;
    if (unit === "turn") while (b > 0 && !moveFrom(p.slice(0, b)).first) b--;
    return { before: p.slice(0, b), mover, played: true };
  });
  /** The map `before` at the points of the map `after` (the game's `map.align`, where its maps hold other points). */
  const aligned = (before: number[], after: number[]) => view.map?.align?.(before, after) ?? before;
  // The forecast before, at the points of the map shown
  const beforeMap = $derived.by(() => {
    const before = diffBase ? mapOf(diffBase.before) : undefined;
    return before && shownOwnership ? aligned(before, shownOwnership) : before;
  });
  // The point under the pointer, for its numbers, and each point's state on the board shown (occupancy): for the change
  // style, and for the numbers
  let mapPoint = $state.raw<G["point"] | null>(null);
  const pointing = $derived(mapPoint !== null);
  // The board that the map's step shows: the line's start, and its moves drawn as far as the step. While none is drawn,
  // the same values from result to result, so that the board's state is not computed again at each.
  const NO_MOVES: LineMove<G>[] = [];
  const mapFrom = $derived(mapLine.from);
  const mapDrawn = $derived(shownStep ? mapLine.drawn.slice(0, shownStep) : NO_MOVES);
  // The state of that board (the game's `map.now`), for the change style and the point's numbers
  const boardNow = $derived(shownStep !== null && shownOwnership && view.map && (mapStyle === "change" || pointing)
    ? view.map.now(mapFrom, mapDrawn, shownOwnership) : null);
  const shownMap = $derived.by(() => {
    if (!shownOwnership) return null;
    const min = display.mapMin[mapStyle];
    if (mapStyle === "ownership") return ownershipMap(shownOwnership, min);
    if (mapStyle === "change") return boardNow && changeMap(shownOwnership, boardNow, min);
    return beforeMap && diffBase ? differenceMap(beforeMap, shownOwnership, diffBase.mover, min) : null;
  });
  $effect(() => {
    const l = mapLine, d = diffBase;
    const before = d && (d.played || l.kind === "threat") ? [d.before] : []; // else the line's start, its step 0
    const paths = mapOn ? [...askOrder(drawnCount, l.all.length).map(j => stepPath(l, j)), ...before] : [];
    untrack(() => game?.askOwnership(paths));
  });
  /** The legend's name of the position after the line's edge `j`: none for the position on screen. */
  function stepName(l: MapLine, j: number): string {
    if (l.kind === "move") return `After ${moveText(l.start.length - 1)}`;
    if (l.kind === "here") return "";
    if (l.kind === "threat") return j ? `After ${view.words.move} ${j} of the threat` : `After the ${passWords.noun}`;
    return j ? `After ${view.words.move} ${j} of the ${l.kind}` : `Before the ${l.kind}`;
  }
  /** The difference style's name of its two positions: the move or the turn, or the line's step against its start. */
  function diffName(l: MapLine, j: number, d: DiffBase): string {
    if (l.kind === "threat") return `${stepName(l, j)} vs before the ${passWords.noun}`;
    if (!d.played) return j ? `${stepName(l, j)} vs before the ${l.kind}` : stepName(l, j);
    const p = l.start, from = numberFrom(p.slice(0, -1));
    return unit === "turn" ? `After turn ${from.turn} vs before it` : `After ${turnText(from)} ${p.at(-1)} vs before it`;
  }
  // The legend's start: the position that the map is from (in the difference style, its two positions), and the edge
  // drawn now while its map is searched (or has none: the game ends there)
  const mapPlace = $derived.by(() => {
    if (shownStep === null) return "";
    const name = diffBase ? diffName(mapLine, shownStep, diffBase) : stepName(mapLine, shownStep);
    if (shownStep === drawnCount || !game?.hasNoMap(stepPath(mapLine, drawnCount))) return name;
    return `${name} (${view.words.move} ${drawnCount}: no map)`;
  });
  // The legend's lead, then each mark with its meaning: none for the forecast, whose shade says it all. A sign of the
  // difference style is in its own colour, as the board draws it (signInk): good or bad for the player who chose.
  type LegendMark = { kind: Exclude<AreaMark["kind"], "hold">; text: string };
  const mapLegend = $derived.by((): { lead: string; marks: LegendMark[] } => {
    if (mapStyle === "ownership")
      return { lead: `${mapPlace ? `${mapPlace}: who` : "Shade: who"} the engine expects to hold each ${view.map?.point}`, marks: [] };
    if (mapStyle === "change")
      return { lead: mapPlace ? `${mapPlace}, forecast vs board:` : "Forecast vs board:",
               marks: [{ kind: "close", text: view.map?.close ?? "" }, { kind: "lose", text: view.map?.lose ?? "" }] };
    const mover = diffBase?.mover ?? 0, name = sideName[mover];
    return { lead: `${mapPlace}:`, marks: [{ kind: "fall", text: `fell for ${name}` }, { kind: "rise", text: `rose for ${name}` }] };
  });
  // The map's work, always in the legend's slot while the map is on (design 30): for a line, how many of its positions
  // have their maps; for a position, whether its map waits for the engine (the review's searches run first), is
  // searched now, or cannot come. `busy`: work goes on, which the site's sign of work in progress shows (bar-glider).
  // Nothing when the map shown is the board's own and ready.
  // The note reads the map as the board does (mapOf): a map that shows is ready, whatever the analysis's state says.
  // A map that nothing asks for has no note: a note shows only a state that ends.
  const stateOf = (p: string[]): MapState => (mapOf(p) ? "ready" : game?.mapState(p) ?? "unasked");
  const mapWork = $derived.by((): { text: string; busy: boolean } | null => {
    if (!mapOn || !game) return null;
    const l = mapLine, n = l.all.length;
    const working = (st: MapState) => st === "waiting" || st === "searching";
    if (n) {
      const states = Array.from({ length: n }, (_, k) => stateOf(stepPath(l, k + 1)));
      const done = states.filter(st => st === "ready" || st === "none").length;
      // In the difference style, the forecast before too: the line's start, or the position before the threat's pass
      return { text: `Maps of the ${l.kind === "threat" ? "threat" : "line"}: ${done} of ${n}`,
               busy: states.some(working) || (!!diffBase && working(stateOf(diffBase.before))) };
    }
    // The difference style at the game's start: no move comes before it
    if (mapStyle === "difference" && !diffBase) return { text: "No map: the game starts here", busy: false };
    // A position: its map, and in the difference style the map before the move, which the board needs too
    const states = [l.start, ...(diffBase?.played ? [diffBase.before] : [])].map(stateOf);
    if (states.includes("searching")) return { text: "Map: searching", busy: true };
    if (states.includes("waiting")) return { text: "Map: waiting for the engine", busy: true };
    if (states[0] === "none") return { text: "No map: the game ends here", busy: false };
    if (states.includes("unavailable")) return { text: "No map saved: review snapshots do no searches", busy: false };
    return null;
  });
  // The map stage, for an older review: while the map is on, once the review's stages are done (labelled). The
  // analysis starts it once, from the position on screen, and stops it when the map goes off. A hint's map starts none.
  $effect(() => {
    const on = !!view.map && display.areaMap[mapPage] && !board && !snapshot && !!game && game.labelled >= game.passCount, from = path;
    untrack(() => game?.passMaps(on, from));
  });
  // The numbers of the point under the pointer while the map shows: the ownership, the state now and the change, or in
  // the difference style, the forecast before and after, and how it fell or rose for the player who moved
  const mapReading = $derived.by(() => {
    if (mapPoint === null || !shownOwnership || !view.map) return null;
    const i = view.map.index(mapPoint, shownOwnership);
    if (i < 0) return null;
    const reading = diffBase && beforeMap ? differenceReading(beforeMap[i], shownOwnership[i], diffBase.mover)
      : boardNow && view.map.reading(shownOwnership[i], boardNow[i]);
    return reading && `${view.map.name(mapPoint)} · ${reading}`;
  });

  // The weak walls (a prototype, Hedge School's design 30, "The weak walls"): beside the area map, for a game that has
  // them (the view game's `walls`), off by default on each page. The engine gives them for a position from one
  // evaluation on a CPU worker (askWalls). They are the position on screen's: while a line or a preview shows, the
  // board shows another position, and the walls hide. The key w shows or hides them.
  const wallsOn = $derived(!!view.walls && display.weakWalls[mapPage]);
  function setWalls(on: boolean) {
    display.weakWalls[mapPage] = on;
  }
  $effect(() => {
    const p = wallsOn ? valued : null;
    untrack(() => game?.askWalls(p));
  });
  const shownWalls = $derived(wallsOn && mapLine.kind === "here" ? game?.wallsAt(valued) ?? null : null);
  // The walls' note, in the legend's slot, as the map's (mapWork): nothing once they show. While a line shows with the
  // area map, the map's legend names the line's position, and the walls need no note. Each text fits the margin of a
  // window 360 pixels wide, as the review's other one-line texts do (decisions/product.md, "The review's one-line
  // texts at 360 pixels"): a phone shows no title.
  const wallWork = $derived.by((): { text: string; busy: boolean } | null => {
    if (!wallsOn || !game || !view.walls) return null;
    const name = view.walls.name;
    if (mapLine.kind !== "here") return shownMap ? null : { text: `${name}: not with a line`, busy: false };
    const st = game.wallState(valued);
    if (st === "searching") return { text: `${name}: searching`, busy: true };
    if (st === "waiting") return { text: `${name}: waiting`, busy: true };
    if (st === "none") return { text: `${name}: the game ends here`, busy: false };
    if (st === "unavailable") return { text: `${name}: none in snapshots`, busy: false };
    if (st === "unsupported") return { text: `${name}: not in this engine`, busy: false };
    return null;
  });
  // The point under the pointer: whose edges pass there, and the chance that one of them is cut
  const wallReading = $derived(mapPoint !== null && shownWalls && view.walls ? view.walls.reading(mapPoint, shownWalls) : null);
  // The margin's note: one at a time, the map's first, and none while the map's numbers or the walls' reading of a
  // point show under the pointer. The walls' note takes the map legend's place, and the map's note the walls' legend:
  // two texts do not fit side by side at 360 pixels.
  const marginNote = $derived(mapReading || wallReading ? null : mapWork ?? wallWork);
  const wallNoteShown = $derived(!!wallWork && marginNote === wallWork);

  // The players' second numbers in their cards (the game's `second`: Enclosure's areas): now, or, while a line shows,
  // after its last drawn move (from the rules).
  const lineStep = $derived(drawnLine ? stepsNow?.[drawnLine.length - 1] : undefined);
  const lineSeconds = $derived(lineStep && view.second ? view.second.of(position, lineStep) ?? null : null);
  const seconds = $derived(lineSeconds ?? view.second?.of(position));
  // The cards' texts of the second number, where the game gives them (Tak's reserves), as the numbers above.
  const lineCards = $derived(lineStep && view.second?.card ? view.second.card.of(position, lineStep) ?? null : null);
  const cards = $derived(lineCards ?? view.second?.card?.of(position));

  // The table: every candidate, in the engine's order, in a box of TABLE_ROWS rows that scrolls. The rows on the board
  // have their number in a badge, as the board draws it.
  const onBoard = $derived(new Set(candidates.map(c => c.rank)));
  const tableRows = $derived(choices ? distinctCandidates(choices).map((c, k) => ({ c, rank: k + 1, twins: twinsOf(view, choices, c) })) : []);
  // The names, each with its twins' mark's words: what fitNames measures, and the title that it gives a name whose mark
  // is gone. A deleted variation can take a twin away and change no name.
  const tableNames = $derived(tableRows.map(r => view.moveName(r.c.edge) + twinsTitle(view, r.twins)).join(" "));
  let tableBox = $state<HTMLElement | null>(null);
  let table = $state<HTMLTableElement | null>(null);
  // The Move header opens its column (movesOpen): each move at its full size, in a column as wide as the widest move,
  // and the table as wide as it then needs, so that the box scrolls to the columns after it. A second click closes it.
  // It stays open from position to position until the next click, and the page does not keep it.
  let movesOpen = $state(false);
  // From the names' measure (fitNames): whether a name is smaller than its full size or cut (`short`), and whether a
  // twins' mark has no room and is gone (`markGone`), both as the closed table was last measured: for either, the header
  // offers to open the column. And the open table's width. The box takes in its scroll bar's height, so that its rows
  // stay in view.
  let nameFit = $state({ short: false, markGone: false, open: 0 });
  let scrollBar = $state(0);
  let boxWidth = $state(0); // the box's width, as its observer (below) last saw it
  /** The fixed columns' widths in px (#, the win column, Draw, Lead and Visits: 0 for a column that the table does not
   *  have) and the table's least width, from measureColumns. The Move column takes the rest. Until they are measured,
   *  the columns' classes give their widths. */
  const px = (w: number | undefined) => (w === undefined ? undefined : `${w}px`);
  let colWidths = $state<{ rank: number; win: number; draw: number; lead: number; visits: number; least: number } | null>(null);
  // The widest lead and the most visits of the review's results and of the position's, in the forms that the table
  // shows, each digit as an 8: the texts that the Lead and Visits columns must hold. As forms, they change only when a
  // number gets another digit, so the table keeps its layout from position to position. A table with no Lead column
  // (a game whose engine gives no lead) has no lead forms.
  const most = $derived.by(() => {
    let lead = 0, visits = 0;
    for (const a of [analysis, ...R.data.analysis, ...(R.data.searched ?? [])])
      for (const c of a?.candidates ?? []) { lead = Math.max(lead, Math.abs(c.lead ?? 0)); visits = Math.max(visits, c.visits); }
    return { lead, visits };
  });
  const eights = (text: string) => text.replace(/\d/g, "8");
  // The style of a probe that measures texts in the table's box (measureColumns, measureNames)
  const HIDDEN = "position: absolute; visibility: hidden; white-space: pre";
  const leadForms = $derived(!leadColumn ? "" :
    [...new Set([most.lead, -most.lead, ...(most.lead >= 999.5 ? [999, -999] : [])].map(lead => eights(sideShort(lead))))].join("\n"));
  const visitsForm = $derived(eights(String(Math.round(most.visits))));
  /** Measures the fixed columns' texts in the page's font, and sets the columns' widths (`colWidths`) for the box's
   *  width. A width in `ch` or in rem follows the font's digit or the root's size, not the text: in CI's DejaVu Sans,
   *  the texts are up to 20% wider than in Segoe UI. Each column needs its widest text and its padding: # the rank's
   *  badge ("99"), the win column its headers for both sides and ">99.9%" or "100.0%", Draw the same chances and its
   *  header, Lead (where the engine gives a lead) its header and the widest lead (`leadForms`), Visits its header
   *  and the most visits. The texts of the rows are measured in the first row's semibold, the headers in their medium.
   *  The Move column needs its header and its mark ("Move ›"), which it shows when it can open. Each column keeps
   *  its own width where the box has room (# 1.75rem, Wins 4.5rem, Lead 4.75rem and 5.5rem from a 24rem box, Visits
   *  3rem), or its need where that is wider. In a narrower box the columns give their spare room, each down to its
   *  need, so that the Move column keeps its least width. In a box narrower still, the table keeps its least width,
   *  and the box scrolls sideways. */
  function measureColumns() {
    if (!tableBox || !table) return;
    const box = tableBox.clientWidth, th = table.querySelector("th");
    if (!box || !th) return; // a hidden tab's box measures nothing
    const probe = document.createElement("span");
    probe.style.cssText = HIDDEN;
    tableBox.append(probe);
    const widest = (weight: number, ...texts: string[]) => Math.max(...texts.map(text => {
      probe.textContent = text;
      probe.style.fontWeight = String(weight);
      return probe.getBoundingClientRect().width;
    }));
    const { paddingLeft, paddingRight } = getComputedStyle(th), pad = parseFloat(paddingLeft) + parseFloat(paddingRight);
    const chances = [">99.9%", "100.0%"];
    const head = { rank: widest(500, "#"), win: widest(500, ...(view.words.Wins ? [view.words.Wins] : sideName.map(s => `${s} wins`))),
                   draw: widest(500, "Draw"), lead: widest(500, "Lead"), visits: widest(500, "Visits") };
    const rows = { rank: widest(600, "99"), win: widest(600, ...chances), lead: widest(600, "–", ...leadForms.split("\n")),
                   visits: widest(600, "–", visitsForm) };
    // The badge: rankBadge's text size, weight and padding
    probe.style.cssText = `${HIDDEN}; font-size: 0.8em; padding: 0 0.2em`;
    const badge = widest(700, "99");
    // The Move header with its mark, as its button lays them out
    probe.style.cssText = `${HIDDEN}; display: inline-flex; gap: 0.3em; font-weight: 500`;
    probe.replaceChildren(view.words.Move, Object.assign(document.createElement("span"), { textContent: "›" }));
    const move = probe.getBoundingClientRect().width + pad;
    probe.remove();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const need = [Math.max(head.rank, rows.rank, badge), Math.max(head.win, rows.win), drawColumn ? Math.max(head.draw, rows.win) : -pad,
                  leadColumn ? Math.max(head.lead, rows.lead) : -pad, Math.max(head.visits, rows.visits)].map(w => Math.ceil(w + pad));
    const own = [1.75, 4.5, 0, leadColumn ? (box >= 24 * rem ? 5.5 : 4.75) : 0, 3].map((r, i) => Math.max(r * rem, need[i]));
    const spare = own.map((w, i) => w - need[i]), spared = spare.reduce((a, b) => a + b, 0);
    const least = need.reduce((a, b) => a + b, 0) + Math.ceil(move);
    // The share of its spare room that each column keeps: all of it where the Move column has its least width beside
    // them, none where the box is no wider than the table's least width
    const share = spared ? Math.min(1, Math.max(0, box - least) / spared) : 1;
    const widths = need.map((w, i) => w + Math.floor(spare[i] * share));
    // The pixels that the floors leave go to the columns too, one each, so that the Move column keeps its least width
    // until every other column has its own
    let left = share < 1 ? Math.max(0, box - least) - widths.reduce((a, w, i) => a + w - need[i], 0) : 0;
    for (let i = 0; i < widths.length && left >= 1; i++) if (widths[i] + 1 <= own[i]) { widths[i]++; left--; }
    const [rank, win, draw, lead, visits] = widths, next = { rank, win, draw, lead, visits, least }, old = colWidths;
    if (!old || (Object.keys(next) as (keyof typeof next)[]).some(k => old[k] !== next[k])) colWidths = next;
  }
  // The name slot (`--name-em`): the review's widest name, in em of the table's font (measureNames)
  let nameEm = $state(0);
  let nameEmOf: unknown = null; // the names' form (`glyphs`) that nameEm measured
  /** Makes `nameEm` (`--name-em`) as wide as `width` px at least, in em of the table's font, rounded up to 0.01 em. It
   *  only grows, so that the slot keeps its width in the review, and starts again when the names change their form. */
  function growNameEm(width: number) {
    if (nameEmOf !== glyphs) { nameEmOf = glyphs; nameEm = 0; measured.clear(); }
    const em = Math.ceil(100 * width / parseFloat(getComputedStyle(table!).fontSize)) / 100;
    if (em > nameEm) nameEm = em;
  }
  // The names of the review's results, each once: the candidates of each position's results and of the searched
  // results (the table's names come from these, from the variations' results and from the position's, `analysis`)
  const resultNames = $derived.by(() => {
    const names = new Set<string>();
    for (const a of [...R.data.analysis, ...(R.data.searched ?? [])])
      if (a) for (const c of distinctCandidates(a)) names.add(view.moveName(c.edge));
    return names;
  });
  // The names of the variations' results. A stored variation has its results when the review opens (fromStore), so the
  // slot has room for its names before the player steps into it. Apart from resultNames, which each result of the
  // game's line makes again.
  const variationNames = $derived.by(() => {
    const names = new Set<string>();
    for (const [key, node] of Object.entries(branches)) {
      const a = node.analysis && game?.analysisOf(key.split(" "));
      if (a) for (const c of distinctCandidates(a)) names.add(view.moveName(c.edge));
    }
    return names;
  });
  const reviewNames = $derived.by(() => {
    const names = new Set([...resultNames, ...variationNames]);
    if (analysis) for (const c of distinctCandidates(analysis)) names.add(view.moveName(c.edge));
    return [...names].join("\n");
  });
  // The names that nameEm holds (measureNames), each by its text, and what a name's width in em depends on: the
  // table's font and size, how many web fonts of that font have loaded, and the screen's pixels (devicePixelRatio, which
  // a zoom changes). A change of these clears the set, as does a new form of the names (growNameEm). A font that the
  // table's font does not name, such as Fira Code, clears nothing when it loads: it changes no width here.
  const measured = new Set<string>();
  let measuredIn = "";
  /** Measures the review's widest name (`reviewNames`) for the name slot (`--name-em`, Hedge School's `nameText`,
   *  enclosureView.ts), so that the table's names keep one size from position to position: each name in the rows'
   *  weights, the first row's semibold and the others' regular (Segoe UI's semibold is the narrower, DejaVu Sans' the
   *  wider), with a hidden probe in the table's box, as measureColumns measures its texts. It measures only the names
   *  that it has not measured (`measured`): nameEm only grows, and each name is in a box of its own, so the widest of
   *  the new names and nameEm is the widest of all. A result with no new name makes no probe and no layout. A new text
   *  is a new name, also for a move whose name changes its form (Mistak's notation). In glyphs, a name is a drawing
   *  (`glyphs.Label`) that the probe cannot make from its text: fitNames measures the names that the table shows
   *  instead. */
  function measureNames() {
    if (!tableBox || !table || glyphs) return;
    const { fontFamily, fontSize } = getComputedStyle(table);
    const loaded = [...document.fonts ?? []].filter(face =>
      face.status === "loaded" && fontFamily.includes(face.family.replace(/["']/g, ""))).length;
    const key = `${fontFamily} ${fontSize} ${loaded} ${devicePixelRatio}`;
    if (key !== measuredIn || nameEmOf !== glyphs) { measured.clear(); measuredIn = key; }
    const names = reviewNames.split("\n").filter(text => !measured.has(text));
    if (!names.length || !tableBox.clientWidth) return; // a hidden tab's box measures nothing
    // Each name a box of its own, as in its cell: in one line, a name's last letter can be shaped with the next name's
    // first (a kerning pair)
    const probe = document.createElement("div");
    probe.style.cssText = `${HIDDEN}; display: flex; flex-direction: column; align-items: start`;
    const spans = names.map(text => Object.assign(document.createElement("span"), { textContent: text }));
    probe.append(...spans);
    tableBox.append(probe);
    const widest = Math.max(0, ...[400, 600].flatMap(weight => {
      probe.style.fontWeight = String(weight);
      return spans.map(span => span.getBoundingClientRect().width);
    }));
    probe.remove();
    growNameEm(widest);
    for (const text of names) measured.add(text);
  }
  /** Measures the table's names. A name's full width is its content's width at its cell's font size. Closed, a name is
   *  as large as its cell allows where the game asks for it (`fitName`, nameSize.ts): its full size, or smaller where
   *  it is wider than the cell, down to the game's least size, where it is cut. It is measured again at that size, and
   *  made smaller again where it is still wider (fitSizes: a renderer can draw a font at whole-pixel advances, as
   *  Linux's Chromium draws Fira Code). Else its class (`nameText`) gives its
   *  size. Open, each name is at its full size, as wide as the widest. A cut name fades at its end (data-cut).
   *
   *  A twins' mark shows whole or not at all, and the name comes first. Closed, the mark goes where it would pass its
   *  cell, or where the name is cut beside it: the name then has the whole cell. The board's number on each twin says
   *  the same where the board draws the row, and the name's title takes the mark's words. A touch shows no title, so
   *  the header then opens the column, which has room for each mark. */
  function fitNames() {
    if (!table) return;
    const range = document.createRange();
    const width = (el: HTMLElement) => { range.selectNodeContents(el); return range.getBoundingClientRect().width; };
    const names = [...table.querySelectorAll<HTMLElement>("[data-name]")];
    const marks = names.map(el => el.nextElementSibling as HTMLElement | null);
    // The writes and the reads in turn, not a name at a time, so that the page lays out the table twice where a name's
    // width is proportional to its size: each name at its full size, then each at its own size. Where a mark goes, once
    // more, for all the rows together.
    names.forEach((el, i) => {
      const mark = marks[i];
      el.style.fontSize = "1em";
      el.style.width = el.style.maxWidth = "";
      el.removeAttribute("title");
      if (mark) mark.hidden = false;
    });
    const full = names.map(width), room = names.map(el => el.clientWidth), widest = Math.ceil(Math.max(0, ...full));
    // In glyphs, the widest name that the table has shown (measureNames measures the text's names)
    if (glyphs) growNameEm(widest);
    const isCut = (el: HTMLElement) => width(el) > el.clientWidth + 0.5;
    const fit = (els: HTMLElement[], rooms: number[], fulls: number[], least: number) => fitSizes(rooms, fulls, least, sizes => {
      els.forEach((el, i) => { el.style.fontSize = sizes[i] < 1 ? `${sizes[i]}em` : ""; });
      return els.map(el => [width(el), el.clientWidth]);
    });
    if (movesOpen) for (const el of names) el.style.width = `${widest}px`;
    else if (!view.fitName) for (const el of names) el.style.fontSize = "";
    else fit(names, room, full, view.fitName);
    // The marks: the open column has room for the widest one
    const at = marks.map(mark => mark?.getBoundingClientRect());
    const after = Math.max(0, ...marks.map((mark, i) => mark
      ? at[i]!.width + parseFloat(getComputedStyle(mark.parentElement!).columnGap) : 0));
    const out = movesOpen ? [] : names.flatMap((el, i) => {
      const mark = marks[i];
      return mark && (isCut(el) || at[i]!.right > mark.closest("td")!.getBoundingClientRect().right + 0.05) ? [i] : [];
    });
    // Without its mark, a fitted name has the whole width of the box around the two: read before the writes
    const alone = view.fitName ? out.map(i => names[i].parentElement!.clientWidth) : [];
    for (const i of out) {
      marks[i]!.hidden = true;
      names[i].title = marks[i]!.title;
      names[i].style.maxWidth = "100%";
    }
    if (view.fitName) fit(out.map(i => names[i]), alone, out.map(i => full[i]), view.fitName);
    // The open table keeps the closed one's answer. Without it, the close would take the header's button away until the
    // next measure, and a new button does not have the focus of the key's press.
    const markGone = movesOpen ? nameFit.markGone : out.length > 0;
    let short = movesOpen && nameFit.short;
    const cuts = names.map(el => {
      const cut = isCut(el), cell = getComputedStyle(el.parentElement!);
      short ||= cut || parseFloat(getComputedStyle(el).fontSize) < parseFloat(cell.fontSize) - 0.05;
      return cut;
    });
    const head = table.querySelector<HTMLElement>("[data-move-head]")!, { paddingLeft, paddingRight } = getComputedStyle(head);
    const open = Math.ceil(table.getBoundingClientRect().width - head.getBoundingClientRect().width
                           + parseFloat(paddingLeft) + parseFloat(paddingRight) + widest + after);
    names.forEach((el, i) => el.toggleAttribute("data-cut", cuts[i]));
    if (nameFit.short !== short || nameFit.markGone !== markGone || nameFit.open !== open)
      nameFit = { short, markGone, open };
  }
  // The table's names (fitNames) are measured once the table shows a position's rows, in their form, open or closed;
  // again when the columns' widths change, or the box's width changes (a hidden tab's box has none); and when the fonts
  // load. The columns are measured when the table comes, when the Draw column comes or goes, when a column's texts change, when
  // the box's width changes, and when the fonts load: when the fonts of the page's start are ready, and when a font
  // loads later (a face that the page asks for only when its text shows, such as a bold).
  $effect(() => {
    void drawColumn; void table; void leadForms; void visitsForm; void sideName; void view.words;
    untrack(measureColumns);
  });
  // The review's names are measured when the table comes, when they change (a search on the Analysis board) or change
  // their form, when the box gets a width (a hidden tab's box has none), and when a web font of the table's loads. A
  // name's width in em does not change with the box's width. In glyphs, measureNames measures nothing, so the effect
  // does not read the names: nothing else reads them, and they are not made at each result.
  $effect(() => {
    void glyphs; void table;
    if (!glyphs) void reviewNames;
    untrack(measureNames);
  });
  $effect(() => {
    void here; void tableNames; void glyphs; void movesOpen; void table; void colWidths; void nameEm;
    untrack(fitNames);
  });
  $effect(() => {
    if (!tableBox) return;
    let width = -1;
    const sized = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === width) return;
      const hadNoWidth = width <= 0; // measureNames measures nothing in a box with no width
      width = boxWidth = entry.contentRect.width;
      measureColumns(); if (hadNoWidth) measureNames(); fitNames();
    });
    sized.observe(tableBox);
    // Both: WebKit gives `ready` alone. The second finds the names measured (measureNames, its key).
    const fontsLoaded = () => { measureColumns(); measureNames(); fitNames(); };
    void document.fonts?.ready.then(fontsLoaded);
    document.fonts?.addEventListener("loadingdone", fontsLoaded);
    return () => { sized.disconnect(); document.fonts?.removeEventListener("loadingdone", fontsLoaded); };
  });
  // The scroll bar of the open table, under its rows, and of a table that is wider than its box while it is closed too
  // (its least width, measureColumns)
  $effect(() => {
    void nameFit; void movesOpen; void colWidths; void boxWidth;
    if (tableBox) scrollBar = tableBox.offsetHeight - tableBox.clientHeight;
  });
  // A new position starts the table at its top.
  $effect(() => { void here; if (tableBox) tableBox.scrollTop = 0; });
  // A candidate pointed at on the board brings its row into view, below the header. A row pointed at in the table does
  // not move it: a table that scrolls under the pointer moves the row away from it.
  let hoverOnBoard = false;
  $effect(() => {
    void hover;
    const row = tableBox?.querySelector<HTMLElement>("tr.lit");
    if (!tableBox || !row || !hoverOnBoard) return;
    const head = tableBox.querySelector("thead")!.getBoundingClientRect().height;
    const r = row.getBoundingClientRect(), at = r.top - tableBox.getBoundingClientRect().top + tableBox.scrollTop;
    const top = at - head, bottom = at + r.height - tableBox.clientHeight;
    if (tableBox.scrollTop > top) tableBox.scrollTop = top;
    else if (tableBox.scrollTop < bottom) tableBox.scrollTop = bottom;
  });

  // A variation move's label, when the player asked for its quality (its menu's "Evaluate quality"): judged as the game's
  // moves are, once its two positions have the label budget. Other variation moves have none: a line played to show
  // something should cost no search (design 07). Where the tree holds its whole turn, the turn counts too (labelInTurn), as
  // on the game's line. A move that begins several turns is Best when one of them is the engine's. A turn that learning
  // from mistakes hides does not count: the label would tell of it.
  function branchLabel(p: string[]): Label | null {
    const key = pathKey(p), node = branches[key];
    if (!node?.judged || game?.awaitsGreat(key)) return null; // a Great's searches run or are to come: "Evaluating…"
    const parent = p.slice(0, -1), { player } = node.move;
    const own = judgeBranchMove(view, analysisAt(parent), valuesAfter(node.position, analysisAt(p), scoreKind, labelVisits), player,
                                node.move.edge, scoreKind, labelVisits, game?.secondAt(parent), game?.earlierAt(parent, player));
    const turns = moveInto(parent)?.player === player ? [[parent, p]]
      : allKids(p).filter(q => moveInto(q)?.player === player && !learn?.hidesBranch(q)).map(q => [p, q]);
    return turns.reduce((label, turn) =>
      labelInTurn(view, label, turn.indexOf(p), turn.map(q => moveInto(q)?.edge ?? null),
                  [turn[0].slice(0, -1), ...turn].map(analysisAt), labelVisits), own);
  }
  /** The move that leads to `p` (none at the start), and the analysis at `p`: the game's or a variation's. */
  function moveInto(p: string[]): G["played"] | undefined {
    const i = mainIndex(p, mainNames);
    return !p.length ? undefined : i !== null ? moves[i - 1] : branches[pathKey(p)]?.move;
  }
  /** A line in the tree, by the path after each of its moves (the game's or a variation's), as a preview draws it: each
   *  move with its mover and what the board draws after it (the game's `treeStep`), and the position after the last. A
   *  pass ends it. */
  function treeLine(paths: string[][]): { edges: LineMove<G>[]; end?: G["position"] } {
    const edges: LineMove<G>[] = [];
    let end: G["position"] | undefined;
    for (const p of paths) {
      const m = moveInto(p), after = positionOf(p);
      if (m?.edge == null || !after) break;
      edges.push({ move: m.edge, player: m.player, step: view.treeStep(m, after) });
      end = after;
    }
    return { edges, end };
  }
  /** The analysis that judges the moves at `p`: the book's values where the book holds the position (design 32). */
  function analysisAt(p: string[]): Analysis<G["move"]> | undefined {
    const i = mainIndex(p, mainNames);
    return i !== null ? R.data.analysis[i] : game?.valuesAt(p);
  }
  /** The paths of the turn that a variation move ends, or null where the turn goes on after it. */
  function branchTurnPaths(p: string[]): string[][] | null {
    const node = branches[pathKey(p)];
    if (!node || (!node.position.over && node.position.player === node.move.player)) return null;
    const parent = p.slice(0, -1), before = moveInto(parent);
    return before && before.player === node.move.player ? [parent, p] : [p];
  }
  /** A move's word on its difficulty in its tooltip, where the engine searches only what the player looks at (a variation,
   *  the board): a hard position, or that a position before the move has no result yet. */
  const searchNote = (hard: boolean, before: (Analysis<G["move"]> | undefined)[]) => (hard ? HARD_NOTE : before.some(a => !a) ? "Not searched yet" : "");
  /** A move's tooltip: its parts that have something to say, or none. */
  const tooltip = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" · ") || undefined;
  /** A variation move's ◆ (design 14) and its word, for the side reviewed, from the results of the positions before it: by
   *  edge, the move's own. By turn, at the move that ends the turn, the harder of the turn's, as a game turn's. Null
   *  where the move shows none. */
  function branchHardness(p: string[]): { hard: boolean; note: string } | null {
    const node = branches[pathKey(p)];
    if (!node || !forSide(node.move.player)) return null;
    const paths = unit === "edge" ? [p] : branchTurnPaths(p);
    if (!paths) return null;
    const before = paths.map(q => analysisAt(q.slice(0, -1)));
    const hard = isHard(turnComplexity(before.map(a => complexity(a, node.move.player))));
    return { hard, note: searchNote(hard, before) };
  }
  /** The turn that a variation move ends (design 10), by turn: its moves' paths, and its judgment (judgeTurn) once the player
   *  asked for its quality and its searches have the label budget. Null where the move does not end a turn, or where
   *  the turn was not asked for. */
  function branchTurnAt(p: string[]): { paths: string[][]; judgment: TurnJudgment | null } | null {
    const node = branches[pathKey(p)], paths = branchTurnPaths(p);
    if (!node || !paths) return null;
    if (!paths.every(q => mainIndex(q, mainNames) !== null || branches[pathKey(q)]?.judged)) return null;
    if (game?.awaitsGreat(pathKey(p))) return { paths, judgment: null }; // a Great's searches run or are to come
    const parent = p.slice(0, -1), twice = paths.length > 1;
    const start = p.slice(0, twice ? -2 : -1), turn = paths.map(q => moveInto(q)?.edge ?? null);
    return { paths, judgment: judgeTurn(view, node.move.player, turn, analysisAt(start), twice ? analysisAt(parent) : undefined,
                                        valuesAfter(node.position, analysisAt(p), scoreKind, labelVisits), !!node.position.over,
                                        game?.otherAt(start, turn), twice ? game?.secondAt(parent) : undefined,
                                        game?.earlierAt(start, node.move.player), scoreKind, labelVisits) };
  }
  // By turn, on the game's line, the turn that ends here: the turn just played, whole. In its middle, none.
  const endedTurn = $derived(unit === "turn" && mainAt !== null && mainAt > 0 && R.turnOf[mainAt - 1].end === mainAt
    ? R.turnOf[mainAt - 1] : null);
  // Label badges on the turn just played, as far as the current position, each with its note. By turn, the turn's badge
  // on both its edges, one label (design 10), once the turn has ended. By edge, each edge's badge: the game's, and a
  // variation's that were evaluated (a variation's edges are judged one by one, on request, whatever the unit).
  const marks = $derived.by((): BoardMark<G["move"]>[] => (learn?.trying ? [] : marksHere()).filter(m => forSide(m.player)).map(({ player, ...m }) => m));
  function marksHere(): (BoardMark<G["move"]> & { player: Player })[] {
    if (unit === "turn" && mainAt !== null) {
      const t = endedTurn, label = t?.label;
      if (!t || !label) return [];
      const note = `${LABEL_TEXT[label]}: ${turnCost(t)}`;
      return t.edges.flatMap((e, i) => (e.edge != null
        ? [{ move: e.edge, label, back: t.edges.length - 1 - i, note, group: t.number, player: t.player }] : []));
    }
    if (unit === "turn") { // in a variation: the variation's turn that ends here, when it was asked for
      const bt = branchTurnAt(path), j = bt?.judgment;
      if (!bt || !j) return [];
      const note = `${LABEL_TEXT[j.label]}: ${costText(j.rawLoss, j.rawPoints)}`;
      return bt.paths.flatMap((q, i) => {
        const m = moveInto(q);
        return m?.edge != null ? [{ move: m.edge, label: j.label, back: bt.paths.length - 1 - i, note, group: 0, player: m.player }] : [];
      });
    }
    const out: (BoardMark<G["move"]> & { player: Player })[] = [];
    let p = path;
    for (let k = 0; k < 2 && p.length; k++) { // a turn has at most two edges
      const i = mainIndex(p, mainNames), e = i !== null ? R.edges[i - 1] : null, move = e ?? moveInto(p);
      const edge = move?.edge ?? null, label = e ? e.label : branchLabel(p), player = move?.player ?? 0;
      if (edge != null && label) out.push({ move: edge, label, back: k, player,
                                    note: e ? `${LABEL_TEXT[label]}: ${costText(e.rawLoss, e.rawPoints)}` : LABEL_TEXT[label] });
      if (moveFrom(p.slice(0, -1)).first) break; // the turn began with this edge
      p = p.slice(0, -1);
    }
    return out;
  }

  // A move's sound (design 08), a button or a pencil stroke, and another for a move that removes the other player's
  // edges or cells (the game's `sounds.play` tells which): a step one move on plays it, from any key or button, and so
  // does a move played or clicked in the move list. Other jumps (back, the start and the end, the chart, the fork keys)
  // are silent, and so is a click on the place already on screen: the board does not change.
  function setPath(p: string[], sound = false) {
    learn?.moved(p);
    const step = p.length === path.length + 1 && sharedLength(p, path) === path.length;
    if (pathKey(p) === here) sound = false;
    else { selectedRank = 1; pinned = false; forkPick = null; }
    path = p;
    hover = null;
    if (book) book.pointed = null;
    listHover = null;
    preview = null;
    // The sound of the move that leads to the place: the game's move, or a variation's (a played move's variation exists
    // before its sound plays: playPath waits for it)
    if (view.sounds && display.sound && (sound || step) && p.length) view.sounds.play(display.volume, display.moveSound, moveInto(p));
  }
  $effect(() => { if (display.sound) view.sounds?.preload(display.moveSound); });

  /** A network's name in the settings: "HedgeFund 0.2 Lite (6.5 MB)". Its parts hold no-break spaces, so that a narrow
   *  panel breaks the name only before the parenthesis. */
  const networkLabel = (id: string) => `${view.networks.name(id).replaceAll(" ", "\u00a0")} (${view.networks.mb(id)}\u00a0MB)`;
  // Lichess's move menu on a variation's move (ui/analyse/src/treeView/contextMenu.ts): "Promote variation" and "Delete
  // from here". In a review they are off on the game's own moves: the review is of the game, so its line stays first.
  // The Analysis board's main line has them, and "Make main line" for a variation (design 21). Every move has the submenu
  // "Generate image" (copyImage, saveImage).
  let menuPath = $state<string | null>(null); // the key of the move under the menu
  // A long press opens the menu, and in some browsers its release then clicks the move (Chromium's touch emulation does,
  // after 900 ms and after 1,500 ms). That click goes nowhere: it would move the position on screen under the menu, and
  // the image of a main line move ahead of it would show the position after the move. A later click, on a move or to
  // close the menu, works as before. The engine's line under the table has the same guard (lineGuard): there the click
  // would play the line.
  function clickGuard() {
    let pressAt = 0, menuAt = 0; // when the last press began, and when the menu opened (0: closed)
    return {
      opened: (open: boolean) => (menuAt = open ? performance.now() : 0),
      pressed: (e: PointerEvent) => (pressAt = e.timeStamp),
      click: (e: MouseEvent) => { if (menuAt && pressAt < menuAt) { e.preventDefault(); e.stopPropagation(); } },
    };
  }
  const moveGuard = clickGuard(), lineGuard = clickGuard();
  // The menu of the engine's lines: a right-click or a long press on an edge of the engine's line under the table, or on
  // a candidate's row, opens it with the image's items only, since its other items act on the tree. Its line
  // (lineMenuImage), kept when the press begins or the menu opens: the engine's line from the position on screen up to
  // that edge, or the row's candidate's line, as the board draws it. The menu that the keyboard opens on an edge in
  // focus takes that edge's line too. Elsewhere, and on a candidate with too few visits for a line, the browser's own
  // menu opens.
  let lineMenuImage = $state.raw<ImageSource | null>(null);
  function engineLineAt(target: Element): ImageSource | null {
    const edge = target.closest<HTMLElement>("[data-line-edge]")?.dataset.lineEdge;
    if (edge !== undefined) return listLine ? engineImage(path, listLine.slice(0, Number(edge) + 1)) : null;
    const rank = Number(target.closest<HTMLElement>("tr[data-rank]")?.dataset.rank);
    const c = tableRows.find(r => r.rank === rank)?.c, line = c && trusted(c);
    return line ? engineImage(path, line) : null;
  }
  const menuBranch = $derived(menuPath !== null && (board || menuPath in (game?.branches ?? {})) ? menuPath : null); // a move the menu edits: not a try's
  /** A variation can be promoted when a variation node on its path, from its end back, is not the first variation from its parent. */
  function canPromote(key: string | null): boolean {
    if (!key) return false;
    if (board) return key in branches;
    const p = key.split(" ");
    for (let k = p.length; k > 0; k--) {
      const sub = p.slice(0, k);
      if (!(pathKey(sub) in branches)) return false;
      if (pathKey(allKids(sub.slice(0, -1))[0] ?? []) !== pathKey(sub)) return true;
    }
    return false;
  }
  // The image of a line (design 07, item 17; lineImage.ts): the board where the line of the move under the menu starts,
  // its edges numbered all at once with their cuts and regions, the player's notes there, and the caption. Copied, or
  // where the clipboard refuses an image, a note that says so and offers Save. The note's text is text that a player
  // follows: strict Simplified Technical English. The animated image is a GIF that plays the line one edge at a time,
  // each frame drawn as the static image is (lineFrames). It is saved only: the clipboard takes a PNG, and keeps only
  // its first frame.
  let imageNote = $state.raw<ComponentProps<typeof Toast> | null>(null);
  type LineImage = { file: Promise<Blob>; name: string; animated: boolean };
  /** The line that an image draws: the path where it starts, its number of edges, and `drawn`, which takes the position
   *  at `start` and gives the line's edges as a preview draws them and the position after the last (none: the image is
   *  of the position at `start`). A line of the tree has them at once. The engine's line asks the rules for them. */
  type ImageSource = {
    start: string[]; count: number;
    drawn(from: G["position"]): Promise<{ edges: LineMove<G>[]; end: G["position"] | null }>;
  };
  /** The line of the image of the move `key` (imageLine), in the tree. */
  function treeImage(key: string): ImageSource {
    const { start, paths } = imageLine(key.split(" "), path, mainNames), { edges, end } = treeLine(paths);
    return { start, count: edges.length, drawn: async () => ({ edges, end: end ?? null }) };
  }
  /** The line of the image of the engine's `moves` from the position at `start`: the engine's line under the table, up
   *  to the edge under the menu, or a candidate's line. The rules play it, as they play the line that the board draws. */
  function engineImage(start: string[], moves: G["move"][]): ImageSource {
    return { start, count: moves.length, drawn: async from => {
      if (!game) throw new Error("the position is not in the tree");
      const { steps, end } = await game.linePlayed(start, moves), movers = view.lineMovers(from, moves.length);
      return { edges: moves.map((move, i) => ({ move, player: movers[i], step: steps[i] })), end };
    } };
  }
  function imageOf(line: ImageSource, animated = false): LineImage {
    const { start } = line, from = positionOf(start), image = view.image;
    if (!from || !image) return { file: Promise.reject(new Error("the position is not in the tree")), name: "", animated };
    // Twice the board's size on screen, and at least 1,200 pixels wide.
    const width = Math.max(1200, Math.round(2 * (boardWrap?.getBoundingClientRect().width ?? 0)));
    const notes = $state.snapshot(notesAt[pathKey(start)] ?? []) as G["note"][];
    const layers = { ...$state.snapshot(display.layers), candidates: false, marks: false } as G["display"]["layers"];
    // The board with the line's first `k` moves. While none is drawn, it marks the move that led to the start and the
    // earlier move of its turn, as the page's board marks the turn's moves. With a move of the line drawn, it marks
    // neither, as the page's board shows a variation's preview.
    const turn = { last: moveInto(start) ?? null, earlier: earlierOf(start) }, none = { last: null, earlier: [] };
    const file = line.drawn(from).then(({ edges, end }) => {
      // The notation's number, and whether the move opens its turn: where the notation has its own numbers, each move does.
      const caption = image.caption({ turn: numberFrom(start).turn, first: moveFrom(start).first, position: from }, end, edges.length);
      const board = (k: number) => ({ position: from, ...(k ? none : turn), line: edges.slice(0, k), notes, layers });
      return animated ? image.animate(lineFrames(edges.length).map(f => ({ board: board(f.edges), ms: f.ms })), caption, width)
        : image.draw(board(edges.length), caption, width);
    });
    return { file, name: image.name(start, line.count, animated), animated };
  }
  // The image's line of the move under the move menu.
  const menuImage = $derived(menuPath === null ? null : treeImage(menuPath));
  // An image that the site did not make: the site's line, and the error in the site's error report only (`onfail`).
  // The causes: the rules did not play the engine's line, the line's position left the tree, or the browser did not
  // draw or encode the image (a canvas too large for its memory). A second try draws it again.
  const imageFailed = (e: unknown) => {
    imageNote = { text: "The site did not make the image. Try again.", failed: true };
    onfail?.(e, "image");
  };
  function saveImage({ file, name, animated }: LineImage) {
    used(animated ? "animated image saved" : "image saved");
    imageNote = null;
    file.then(b => view.image?.download(name, b), imageFailed);
  }
  function copyImage(line: ImageSource) {
    used("image copied");
    const image = imageOf(line);
    // The note with Save stays longer: the player reads it, then chooses.
    (view.image?.copy(image.file) ?? Promise.resolve(false)).then(copied => (imageNote = copied ? { text: "Image copied" }
      : { text: "This browser cannot copy an image. Save the image as a file.", failed: true, ms: 15000,
          action: { label: "Save image", onclick: () => saveImage(image) } }), imageFailed);
  }
  async function deleteFrom(key: string) {
    used("branch deleted");
    const p = key.split(" ");
    if (here === key || here.startsWith(`${key} `)) setPath(p.slice(0, -1)); // the place on screen goes too
    await game?.deleteFrom(p);
  }

  // At a fork, ↑ and ↓ pick the line that → follows (Lichess's fork.select): the board shows the picked edge.
  let forkPick = $state<number | null>(null); // none picked: → follows the first line
  const picked = $derived(forkPick === null ? undefined : childrenOf(path)[forkPick]);
  // The picked move is marked in the move list (a dashed outline) and brought into view.
  const pickedKey = $derived(picked ? pathKey(picked) : null);
  // A move's outlines are drawn inside its box (negative offsets): the move list's scroll area clips what is drawn outside
  // it, at the right column's edge.
  const PICKED = "picked outline-2 outline-dashed outline-accent -outline-offset-2";
  /** The state of a move in the move list, by its path's key: on the board (`hereLook`), picked, or the pointer's look
   *  (`hover`). By turn, a turn's label (the game's judgement cell, or a variation's) takes its last edge's "here" and
   *  picked, and the pointer on it lights the turn's group instead of its own look (design 06, item 8). */
  const moveState = (key: string, hover: string, hereLook = MOVE_HERE) => (here === key ? hereLook : pickedKey === key ? PICKED : hover);
  $effect(() => { if (pickedKey) movelist?.querySelector(".mv.picked")?.scrollIntoView({ block: "nearest" }); });
  /** Goes to a position on the game's line. */
  const go = (p: number, sound = false) => setPath(mainNames.slice(0, Math.max(0, Math.min(last, p))), sound);
  /** The handlers that show the preview `p` while a mouse is on an element. */
  const previews = (p: Preview) => ({
    onpointerenter: byMouse(() => startPreview(p)), onpointerleave: byMouse(endPreview),
  });
  /** What makes an element of the move list act as the game's move `index`: the move menu's key (`data-path`), a click
   *  to the position after the move, and its preview while the pointer is on it. A move's button, and by turn the
   *  turn's judgement cell as its last edge (design 06, item 8: a row's parts behave the same by edge and by turn). */
  const asMove = (index: number) => ({
    "data-path": mainKeys[index + 1], tabindex: -1,
    onclick: () => go(index + 1, true),
    ...previews({ kind: "move", index }),
  });
  /** The same for a variation's move `p`: its button, and by turn the turn's label as the turn's last edge (design 07,
   *  item 11). */
  const asBranch = (p: string[]) => ({
    "data-path": pathKey(p), tabindex: -1,
    onclick: () => setPath(p, true),
    ...previews({ kind: "branch", path: p }),
  });
  // By turn, the pointer on a turn's label (the game's judgement cell, or a variation's label) lights the turn's edges
  // in the label's row and the label as one group, in the pointer's style of the row (design 06, item 8). An overlay
  // draws it, behind the row's content (the row is `isolate`): one box for each line of the row that holds members,
  // so a turn that wraps lights each line's part, and an edge in another row (a variation that starts in a turn's
  // middle) stays out. The group is the label's, by its key (its `data-path`, its last edge's).
  let lit = $state.raw<{ key: string; boxes: { x: number; y: number; w: number; h: number }[] } | null>(null);
  /** The attachment that lights a turn's label's group while a mouse is on the label: the label, and the elements of
   *  its row that act as one of the turn's edges (`keys()`, their paths' keys; the label acts as the last). Only a
   *  mouse lights it, as only a mouse starts the label's preview (`byMouse`): a touch or a pen lights nothing, as a
   *  move's pointer outline (`hover:`) does not show on a touch screen. While the pointer stays, the boxes follow the
   *  row's elements as they change size or move (a "…" that becomes a label, a narrower list, an element that comes
   *  into the row before them). The group goes out when the pointer leaves, and when the label goes from under it (a
   *  turn whose label the list does not show), which ends the label's preview too. */
  const lightsTurn = (keys: () => string[]) => (label: HTMLElement) => {
    let stop: (() => void) | null = null; // stops the watch of the row, while the pointer is on the label
    function measure() {
      const row = label.parentElement, key = label.dataset.path;
      if (!row || !key) return;
      const members = keys(), origin = row.getBoundingClientRect(), lines: DOMRect[][] = [];
      for (const m of row.querySelectorAll<HTMLElement>(":scope > [data-path]")) {
        if (!members.includes(m.dataset.path!)) continue;
        const r = m.getBoundingClientRect(), mid = (r.top + r.bottom) / 2;
        const line = lines.find(l => Math.abs((l[0].top + l[0].bottom) / 2 - mid) < r.height / 2);
        if (line) line.push(r); else lines.push([r]);
      }
      lit = { key, boxes: lines.map(l => {
        const x = Math.min(...l.map(r => r.left)), y = Math.min(...l.map(r => r.top));
        return { x: x - origin.left, y: y - origin.top, w: Math.max(...l.map(r => r.right)) - x, h: Math.max(...l.map(r => r.bottom)) - y };
      }) };
    }
    function over() {
      const row = label.parentElement;
      if (!row) return;
      stop?.();
      // The row and each of its elements, but the group's boxes: a change of size measures again, and so does the
      // first watch of each (now, and an element that comes into the row later, which can move the members)
      const sizes = new ResizeObserver(measure);
      const watch = (m: Element) => { if (!m.hasAttribute("data-lit")) sizes.observe(m, { box: "border-box" }); };
      const added = new MutationObserver(records => {
        for (const r of records) for (const n of r.addedNodes) if (n instanceof Element) watch(n);
      });
      watch(row);
      for (const m of row.children) watch(m);
      added.observe(row, { childList: true });
      stop = () => { sizes.disconnect(); added.disconnect(); };
    }
    function out() {
      stop?.();
      stop = null;
      if (lit?.key === label.dataset.path) lit = null;
    }
    const enter = byMouse(over);
    label.addEventListener("pointerenter", enter);
    label.addEventListener("pointerleave", out);
    return () => {
      if (stop) endPreview();
      out();
      label.removeEventListener("pointerenter", enter);
      label.removeEventListener("pointerleave", out);
    };
  };
  // Along the line on screen, as Lichess's arrows: back to the parent, forward to the first child (the game's move on
  // its line), and to the line's end.
  // A try is taken back whole, as its card's button does (design 35, item 2)
  const back = () => { if (learn?.trying) learn.toMistake(); else if (path.length) setPath(path.slice(0, -1)); };
  const forward = () => { const kids = childrenOf(path), next = kids[forkPick ?? 0] ?? kids[0]; if (next) setPath(next); };
  function toEnd() {
    let p = path;
    for (let next = childrenOf(p)[0]; next; next = childrenOf(p)[0]) p = next;
    setPath(p);
  }
  $effect(() => onposition?.(path));

  // The opening book in the review (design 32, item 4): the Report's rows on the game's opening, and the move list's
  // mark on each book move, from the site's one book (`openingBook`). In the early edition only, and only
  // where the book loads: a site that serves no book shows neither, and the Report has no opening row while the book
  // loads or when it did not load. Only where the analysis takes the book (GameAnalysis.takesBook): the Analysis board
  // has none, and a game at a komi has none either (Hedge School's design 24), and so no variation's mark.
  // The game's opening, once every part of the book that the game's positions need has loaded
  const opening = $derived.by(() => {
    const parts = view.book;
    if (!game?.takesBook || !book || !parts) return null;
    return parts.opening(gamePositions.map(p => parts.notation(p)), mainNames);
  });
  // The row follows "Review by" (design 32, item 4): by turn, the turn that left the book and the turn's quality label,
  // and the row goes to the turn's start. By edge, the edge and its label. Its earlier book move has the review's label
  // too.
  const openingRow = $derived(opening && view.book
    && view.book.openingRow(opening, mainNames, shownLabel(opening.at), unit, shownJudgment));
  // The game's book moves, by the edge's index, each with the words of the position symbol after it
  const bookMoves = $derived(new Map(opening?.bookMoves.map(m => [m.index, m.after])));
  /** The words of the position symbol after the move into `p` where it is a book move, else undefined: a move of the
   *  game by the game's marks (bookMoves), a variation's by the same rule on its two positions (the book's `opening` of
   *  that one move), once their parts of the book load. Only where the game's marks show: in a review whose book
   *  loaded. Each lookup can load a part of the book, so the move list asks only for a move that shows a label. */
  function bookAfterAt(p: string[]): string | undefined {
    const i = mainIndex(p, mainNames);
    if (i !== null) return i > 0 ? bookMoves.get(i - 1) : undefined;
    const parts = view.book, after = positionOf(p), before = positionOf(p.slice(0, -1));
    if (!opening || !parts || !after || !before) return undefined;
    return parts.opening([parts.notation(before), parts.notation(after)], [p.at(-1)!])?.bookMoves[0]?.after;
  }
  /** The same for the last of the moves into `paths` (by turn, a turn's), where each of them is a book move. It asks no
   *  further after a move outside the book. */
  function bookAfterAll(paths: string[][]): string | undefined {
    let after: string | undefined;
    for (const p of paths) if ((after = bookAfterAt(p)) === undefined) break;
    return after;
  }
  /** Goes to a position of the game from the Report's rows, and shows the book there for this review only: the switch
   *  shows "Book", and the choice that the browser keeps does not change. */
  function openBookAt(at: number, feature: string) {
    used(feature);
    go(at);
    book?.showForNow();
    if (tabbed) stage = "analysis";
  }

  // The move list's rows come in the frame after the rest of the view, in a task of their own: with the rows in it, the
  // review's first frame was one long task, and a click during it waited (decisions/product.md, "The review's first
  // frame"). Until then the list shows grey bars. The rows wait only where the list's box keeps its size without them:
  // in two and three columns, where the box has a set height, and in the Analysis tab while it is hidden. Elsewhere
  // (the Analysis board in one column, ONE_COLUMN) the list's height follows its rows, and notes, variations and rows of
  // two lines make them taller than the bars, so the list would grow: the rows come at once. So they do where the
  // player opens the Analysis tab in one column before they came. A hidden page draws no frame, so it draws the rows at
  // once too. The rows' task has a mark in the browser's performance timeline (`review:moves`), for measuring it.
  let rowsDrawn = $state(false);
  $effect(() => {
    if (rowsDrawn) return;
    const wait = !matchMedia(ONE_COLUMN).matches || (tabbed && stage !== "analysis");
    if (document.hidden || !wait) { rowsDrawn = true; return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => (timer = setTimeout(() => { rowsDrawn = true; performance.mark("review:moves"); })));
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  });
  // The move list keeps the current move a fixed distance from its top (four rows), as the position changes, once its
  // rows are there.
  let movelist = $state<HTMLElement | null>(null);
  $effect(() => { void here; if (rowsDrawn) keepInView(movelist); });

  // The arrow keys step through the game, except in the controls that use them: fields, the tabs, the display menu.
  // So the move list's moves are not in the Tab order (tabindex -1), as on Lichess: a click still goes to a move.
  // The keys (the list on "?"): Lichess's (ui/analyse/src/keyboard.ts), with single keys beside its Shift keys from
  // other analysis tools. ← and → along the line (k and j, Lichess's); at a fork ↑ and ↓ pick the line that → follows,
  // elsewhere they go to the start and the end; the previous and the next fork by Shift + ← and →, b and n (KaTrain's b
  // goes back to the last variation point), [ and ], or Shift + k and j (Lichess's); the line before and after this one by
  // Shift + ↑ and ↓, or comma and period; Space plays the engine's choice; e or l turns the engine on or off (l is
  // Lichess's; e, for "engine", is the site's own: Lichess's e opens its opening explorer, which this site does not
  // have); x shows or hides the threat (Lichess's). Escape closes the settings, or cancels the edge that the player
  // started. Keys kept free for later: m and Shift + m (the next and the previous mistake, KaTrain's n), and Delete. The
  // controls' notes name no keys: the list does.
  let keysOpen = $state(false);
  let againOpen = $derived(!!again?.dialog); // closed by the player
  // Whether the hidden tab's note (HIDDEN_TAB) was cut when the pointer last came to it: the browser reads the title
  // after the pointer's arrival, so the title then gives the line in full.
  let hiddenTabCut = $state(false);
  function onkeydown(ev: KeyboardEvent) {
    if (ev.defaultPrevented || ev.target instanceof HTMLInputElement || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === "Escape") {
      if (settingsOpen) settingsOpen = false;
      else if (engineOpen) engineOpen = false;
      else if (input.pending) input.reset();
      else if (learn?.trying) learn.toMistake();
      else return;
      ev.preventDefault();
      return;
    }
    const target = ev.target instanceof Element ? ev.target : null;
    if (target?.closest('[role="tablist"], [role="dialog"], [role="radiogroup"], [role="menu"]')) return;
    const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key, shift = ev.shiftKey;
    const kids = childrenOf(path);
    const line = (step: 1 | -1) => { const l = siblingLine(path, childrenOf, step); if (l) setPath(l); };
    if (key === "?" || (key === "/" && shift)) { keysOpen = !keysOpen; used("keys list"); }
    else if ((key === "e" || key === "l") && engine && onengine) { if (snapshot) nudge(); else onengine({ on: !engine.on }); }
    else if (key === "t" && shift && view.map) nextMapStyle();
    else if (key === "t" && view.map) toggleMap(); // KaTrain's key for its Territory
    else if (key === "w" && view.walls) setWalls(!wallsOn);
    else if (key === "x") toggleThreat(); // Lichess's key for its "Show threat"
    else if (key === "o" && book?.ready) { if (!hidden) book.toggle(); } // the book's table or the candidates (design 32, item 9)
    else if ((key === "ArrowLeft" && shift) || key === "b" || key === "[" || (key === "k" && shift)) setPath(prevFork(path, childrenOf));
    else if ((key === "ArrowRight" && shift) || key === "n" || key === "]" || (key === "j" && shift)) setPath(nextFork(path, childrenOf));
    else if ((key === "ArrowUp" && shift) || key === ",") line(-1);
    else if ((key === "ArrowDown" && shift) || key === ".") line(1);
    else if (key === "ArrowLeft" || key === "k") back();
    else if (key === "ArrowRight" || key === "j") { if (!learn?.atStart) forward(); } // not off a mistake by accident, as on Lichess
    else if (key === "ArrowUp" || key === "ArrowDown") {
      const step = key === "ArrowUp" ? -1 : 1;
      if (kids.length > 1) forkPick = ((forkPick ?? 0) + step + kids.length) % kids.length;
      else if (step < 0) setPath([]);
      else toEnd();
    }
    else if (key === "Home") setPath([]);
    else if (key === "End") toEnd();
    else if (key === " " && !target?.closest('button, [role="switch"], [role="radio"], [role="tab"]')) playCandidate();
    else return;
    ev.preventDefault();
  }
  // The list of keys, as Lichess's "?" list, and the clicks. The book's show where its table does.
  const BOOK_KEYS: [string[], string][] = [
    [["o"], "Show the book's moves or the engine's candidates"],
    [["Tab", "↑ / ↓", "Enter"], "Go into the book's table, go to a different row, and play its move. Escape goes back to the page"],
  ];
  const BOOK_CLICKS: [string, string][] = [["Click a book move, in the table or on the board", "Play it"]];
  const MAP_KEYS: [string[], string][] = [
    [["t"], "Show or hide the area map"],
    [["Shift + t"], `The area map's next style: ${MAP_STYLES.map(s => MAP_STYLE_NAME[s]).join(", ")}`],
  ];
  const KEYS = $derived<[string[], string][]>([
    [["← / →", "k / j"], "Back and forward along the line on screen"],
    [["↑ / ↓"], "At a fork, pick the line that → follows. Elsewhere, the start and the line's end"],
    [["Shift + ← / →", "b / n", "[ / ]", "Shift + k / j"], "The previous and the next fork"],
    [["Shift + ↑ / ↓", ", / ."], "The line before and after this one, from the fork above"],
    [["Home / End"], "The start, and the line's end"],
    [["Space"], "Play the pinned candidate, or rank 1"],
    [["e", "l"], "Set the engine switch to on or off"],
    [["x"], `Show or hide the threat: ${threatWords}`],
    ...(view.map ? MAP_KEYS : []),
    ...(view.walls ? [[["w"], `Show or hide the ${view.walls.name.toLowerCase()}`] as [string[], string]] : []),
    ...(book?.ready ? BOOK_KEYS : []),
    [["Escape"], `Close the settings, or cancel the ${view.words.move} that you started`],
    [["?"], "This list"],
  ]);
  const MOUSE = $derived<[string, string][]>([
    ...(book?.ready ? BOOK_CLICKS : []),
    ["Click a candidate", "Pin its line on the board. Click the candidate again to unpin it"],
    ["Double-click a candidate", "Play it"],
    [`Click the ${view.words.Move} header`, `If the column is too narrow for the ${view.words.moves} and their marks ⇅, show each ${view.words.move} in full with its mark. Click the header again to make the column narrow`],
    ...view.clicks,
    ["Right-click a variation's move", "Evaluate it, promote its variation, or delete from it"],
  ]);

  const scoreDiff = $derived(gamePositions.map(p => p.scores[0] - p.scores[1]));
  // The players' second numbers (the game's `second`: Enclosure's areas), Blue's less Red's, for the chart's line
  const areaDiff = $derived(gamePositions.map(p => { const a = view.second?.of(p); return a ? a[0] - a[1] : 0; }));
  // The charts' marks: every turn or edge with a label that the move list shows, for the side reviewed (chartMarks).
  // And the Difficulty chart's bars: a turn's or an edge's complexity, for the side reviewed.
  const chartDots = $derived(chartMarks(R, unit, forSide));
  const rows = $derived(moveRows(view, R)); // the move list's
  const difficultyBars = $derived((unit === "turn"
    ? R.turns.map(t => ({ from: t.start, to: t.end, c: t.complexity, hard: t.hard, player: t.player,
                          title: `${t.number}. ${sideName[t.player]} to play`, played: t.edges.map(e => view.notation(e)).join(" ") }))
    : R.edges.map(e => {
        const t = R.turnOf[e.index], k = e.index - t.start, own = ownNumber(e.index);
        return { from: e.index, to: e.index + 1, c: e.complexity, hard: e.hard, player: e.player, played: view.notation(e),
                 title: `${own ? turnText(own) : `${t.number}.`} ${sideName[e.player]} to play${t.edges.length > 1 ? `, ${view.words.move} ${k + 1}` : ""}` };
      }))
    .flatMap(({ player, c, played, ...b }) => (c !== undefined && forSide(player)
      ? [{ ...b, c, details: [`Played ${played}`, ...(b.hard ? [HARD_NOTE] : [])] }] : [])));
  // The chart's score and area lines: the display settings say whether they show when the review opens, and the boxes in
  // the chart's legend show or hide them for the moment, without changing the settings. A change of a setting applies
  // again.
  let showScore = $derived(display.scoreLine);
  // The chart shown above the counts, as Lichess's tabs choose among its charts: the advantage, or the difficulty
  let chart = $state<"advantage" | "difficulty">("advantage");
  let showArea = $derived(display.areaLine);
  const ending = $derived(view.ending(R.data, R.endedByRules)); // the outcome, in the game's words
  const status = $derived.by(() => {
    // The position's own turn, in a variation and on the board: the turn as in the game.
    const turnHere = () => {
      const t = moveFrom(path), k = t.first ? 1 : 2;
      return `${view.words.Turn ?? "Turn"} ${numberFrom(path).turn} · ${sideName[mover]} to play${
        view.oneMoveATurn ? "" : `, ${view.words.move} ${k} of ${k - 1 + view.movesLeft(position)}`}`;
    };
    if (mainAt === null) return `A variation from ${view.words.ply ?? view.words.move} ${pos + 1} · ${over ? "Game over" : turnHere()}`; // where it leaves the game
    if (board) {
      if (over) return `Game over · ${resultText(resultAt(position), view.fmtMargin, sideName)}`;
      return `${view.words.Ply ?? view.words.Move} ${(position.count ?? path.length) + 1} · ${turnHere()}`;
    }
    if (pos === last) return R.endedByRules ? `Game over · ${ending}` : `The record ends here · ${ending}`;
    const t = R.turnOf[pos];
    const k = t.edges.findIndex(e => e.index === pos) + 1;
    return `${view.words.Ply ?? view.words.Move} ${pos + 1} of ${last} · ${view.words.Turn ?? "Turn"} ${ownNumber(pos)?.turn ?? t.number} · ${sideName[mover]} to play${
      view.oneMoveATurn ? "" : `, ${view.words.move} ${k} of ${t.edges.length}`}`;
  });
  // Learning from mistakes: the Report's buttons, one for each side that the review explains, each with its number of
  // mistakes, once the label stage is done (until then a label can change), and the card's words. A review snapshot's
  // buttons only say why the mode does not open.
  const learnSides = $derived(learn ? ([0, 1] as Player[]).filter(forSide) : []);
  const learnReady = $derived(!!snapshot || (!!game && game.labelled >= game.passCount));
  function openLearn(p: Player) {
    if (snapshot) { nudge(); return; } // no new moves and no searches there (design 20)
    learn?.open(p);
    used("learning started");
    if (tabbed) stage = "analysis";
    showBoard();
  }
  /** On a phone the board is above the Report and the card: it comes back into view, and the status line says what the
   *  card says. */
  function showBoard() { if (phone.current) boardWrap?.scrollIntoView({ block: "nearest" }); }
  const tryWord = $derived(unit === "turn" ? "turn" : view.words.move); // what a try is, in the texts
  const learnWords = $derived.by(() => {
    const s = learn?.state;
    if (!learn || !s) return null;
    const m = s.moments[s.at];
    const names = (moves: G["move"][]) => moves.map(e => view.moveName(e)).join(" ");
    return learnText(s, {
      side: sideName[learn.player], enemy: sideName[learn.player === 0 ? 1 : 0], unit: tryWord, move: view.words.move, first: learn.first,
      played: m ? `${turnBefore(m.start)}${names(m.moves)}` : "", best: m ? names(m.best) : "",
      right: learn.best?.right, kind: learn.best && learn.moment && view.kindOf?.(learn.best.move, learn.moment.position), ring: hintPlace?.name,
      answer: names(learn.line?.answer ?? []),
      wait: learn.error ? engineLine("error", view.engineName) : game?.engineReady ? undefined : NETWORK_LOADS,
    });
  });
  const phone = new MediaQuery(ONE_COLUMN);
  const previewWords = $derived(branchPreview && `${branchPreview.edges.length} ${branchPreview.edges.length > 1 ? view.words.moves : view.words.move}, numbered from ${
    branchPreview.start.length ? `the position after ${view.words.move} ${branchPreview.start.length}` : "the start"}.`);
  const statusLine = $derived(
    previewWords && !learnLine ? `Variation preview: ${previewWords} Click to go there.`
    : movePreview ? `Preview: the position after ${view.words.move} ${movePreview.index + 1}, ${moveText(movePreview.index)}. Click to go there.`
    : view.inputStatus(input, mover) ?? (phone.current ? learnWords?.short : undefined) ?? (previewWords ? `Preview: ${previewWords}` : status));
  // A played move's preview in glyphs: the status line's text round the move, which the line writes as the move list
  // does (written)
  const statusMove = $derived(!branchPreview && movePreview && glyphs ? {
    before: `Preview: the position after ${view.words.move} ${movePreview.index + 1}, ${turnBefore(movePreview.index)}`,
    played: R.edges[movePreview.index], after: ". Click to go there." } : null);
  // The win chance above the board: the board's own where it has one (Openings: the book's at a book position, design
  // 32), else the review's or the search's
  const boardWin = $derived(game?.winAt(path));
  const blueWin = $derived(boardWin ?? (valuedAt !== null ? R.blueWin[valuedAt]
    : over ? endValues(position).blueWin : analysis?.blueWin ?? NaN));
  // The draw chance of the same values, for the bar's tooltip, in a game whose engine gives it. None of the book's
  // values, and none at the game's end.
  const draw = $derived(valuedOver || boardWin !== undefined ? undefined
    : valuedAt !== null ? R.data.analysis[valuedAt]?.draw : analysis?.draw);
  // The table's column of draw chances: in a game whose engine gives them
  const drawColumn = $derived(analysis?.draw !== undefined || R.data.analysis.some(a => a?.draw !== undefined));
  // The bar's three parts in a game whose engine gives draws (design 34, "Draws"): Blue's win, the draw and Red's win,
  // with their texts, which add up to 100.0%. At the game's end there, the result's: all to the winner, or all the
  // draw. None in a game with no draws: the bar has two parts, the win chance and the rest.
  const parts = $derived(valuedOver && drawColumn && !Number.isNaN(blueWin) ? winParts(blueWin, blueWin === 0.5 ? 1 : 0)
    : winParts(blueWin, draw));
  const partsText = $derived(parts && winPartsText(parts));
  const partsWhole = $derived(parts && winPartsText(parts, 0)); // where the bar has no room for one decimal
  const partsNote = $derived(parts ? winPartsNote(parts, sideName) : undefined);
  // A candidate's chances as the table and its rank's tooltip write them: in a game with draws, the mover's own win and
  // the draw, by the bar's rule (winPartsText); else the mover's win chance, and no draw
  function ownChances(c: { blueWin: number; draw?: number }): { win: string; draw: string | null } {
    const p = winParts(c.blueWin, c.draw);
    if (!p) return { win: chancePct(moverWin(c.blueWin, mover)), draw: null };
    const t = winPartsText(p);
    return { win: mover === 0 ? t.blue : t.red, draw: t.draw };
  }
  // A turn's or an edge's loss in the move list: the mover's loss in the review's score (scoreKind: the lead, or the
  // margin), in at most 5 characters (−1.2k), or the win chance lost when the analysis has no scores. Nothing until it
  // is judged.
  function lossShort(e: Pick<MoveJudgment<G["move"]>, "label" | "loss" | "pointsLost">): string {
    if (!e.label) return "";
    const text = e.pointsLost === undefined ? `${Math.round(100 * e.loss)}%` : shortPoints(e.pointsLost);
    return text === "0" || text === "0%" ? "0" : `−${text}`;
  }
  // Who is ahead, from Blue's value: the side ahead named, and a number never below 0 ("Red +105"), whoever is to move
  // (Go writes "B+3.5"). Even: "even" in a sentence, "0" among numbers. In short, from 1,000 on: "Red +1.2k".
  const sideText = (blue: number, digits = 0, even = "even") => {
    const v = Number(Math.abs(blue).toFixed(digits));
    return v === 0 ? even : `${sideName[blue > 0 ? 0 : 1]} +${(digits ? ONE_DIGIT : WHOLE).format(v)}`;
  };
  // A game's result in the same form, with one decimal, by the rule for a draw (resultOfScores): `even` for a draw, and
  // a win that one decimal writes as 0.0 with more decimals, "Red +0.03" (smallMargin). The game's own result has no
  // margin: its words.
  const resultSide = (r: GameResult | ScoreResult, even = "even") => {
    if ("words" in r) return r.words;
    return r.winner === null ? even : `${sideName[r.winner]} +${smallMargin(r.margin) ?? ONE_DIGIT.format(r.margin)}`;
  };
  // The position whose number is the game's result: the end of a game that the rules ended (the model's rule,
  // R.endedByRules). The end of a record that ends before is not: its number is the engine's lead.
  const isResult = (i: number) => i === last && R.endedByRules;
  // The game's own result there, which the scores do not give (a road): the tip has no margin, and the scores are those
  // on the board, as at the end of a record that ends before
  const ownResult = $derived(R.endedByRules ? finalOf(R.data).result : undefined);
  // The number after a move with its name, in the move's tooltip in the move list and in the chart's tip, or undefined
  // before its analysis: the lead, "Lead: Red +27.5", the engine's estimate (GLOSSARY.md, "Lead"). After a game's last
  // move, when the rules ended it, the number is the game's result, so its name is "Result:", and it takes the rule
  // for a draw (resultSide), so that a win by 0.03 never reads "even": "Result: Red +0.03". A record that ends before
  // the rules end the game keeps the engine's lead there. A review in the margin (scoreKind: Tak's, whose engine gives
  // no lead) has the margin there: "Margin: White +1.0 flats".
  const leadOrResult = (i: number) => {
    if (isResult(i)) return `Result: ${resultSide(resultAt(finalOf(R.data)))}`;
    const s = R.blueScore[i];
    return s === undefined ? undefined : `${scoreKind === "margin" ? "Margin" : "Lead"}: ${sideText(s, 1)}${scoreUnit}`;
  };
  const sideShort = (blue: number) =>
    Math.abs(blue) >= 999.5 ? `${sideName[blue > 0 ? 0 : 1]} +${shortPoints(Math.abs(blue))}` : sideText(blue, 0, "0");
  // The chart's hover, as Lichess's: the move that led to the position and its label, then one number. The number is
  // the engine's lead, which KaTrain's graph plots (B+n) and from which the loss in the lead comes, or the game's
  // result after its last move when the rules ended it (leadOrResult). Under it, the score and the area of the lines
  // shown: the lines are scaled and have no axis, so their numbers are only here. The result repeats the score, so a
  // position with the result (isResult) has no score. The end of a record that ends before has one, as any position:
  // there the score so far is in no other line. So has the end with the game's own result (ownResult): its words give
  // no score. Made for the position pointed at only: the chart asks for one note at a time.
  function chartTip(i: number) {
    const e = i > 0 ? R.edges[i - 1] : null, t = e ? R.turnOf[e.index] : null;
    // By turn, the chart shows the turns' ends only: the turn whole, with its label.
    const label = e ? shownLabel(e.index) : null;
    const move = !e ? "" : unit === "edge" ? moveText(e.index) : `${t!.number}. ${t!.edges.map(m => view.notation(m)).join(" ")}`;
    const title = e ? `${move}${listed(label) ? ` [${LABEL_TEXT[label]}]` : ""}` : "The start";
    // The end of a game that the rules ended is settled (chartSettled): its result never reads as a first estimate.
    const words = leadOrResult(i);
    const value = words === undefined ? "Not analyzed yet" : `${words}${chartSettled[i] ? "" : " · first estimate"}`;
    const details = [showScore && (!isResult(i) || !!ownResult) && `${chartLines.score.name}: ${sideText(scoreDiff[i], 1)}`,
                     showArea && !!chartLines.second && `${view.second!.name}: ${sideText(areaDiff[i], 1)}`].filter(d => d !== false);
    return { title, value, details };
  }
  // The positions whose search has the review's depth (or the book's values), and the end when the rules ended the
  // game, whose value is the result: the chart draws the rest as a first estimate. The end of a record that ends before
  // has a search, as any position: the sweep's, then the label stage's (analysis.svelte.ts, passCount).
  const chartSettled = $derived(R.data.positions.map((_, i) =>
    isResult(i) || deepEnough(R.data.analysis[i], reviewVisits)));
  const chartRough = $derived(R.blueWin.some((v, i) => !Number.isNaN(v) && !chartSettled[i]));
  // The position's search, as Lichess shows its depth: the bar fills to the budget and stays full when the search ends
  // (searchLine.ts, searchFill). With the threat on, the header shows the threat's search, as Lichess's engine box shows
  // its threat's.
  const shownSearch = $derived(threatOn ? threat : analysis);
  // The search stopped at its time limit
  const timedOut = $derived(!!game?.stoppedByTime(threatOn ? threatPath : valued));
  // The position is searched for the player now, or its threat
  const searching = $derived(!!game && (threatOn ? threatState === "searching" : game.focusing === valuedKey));
  // A search of the position, or of its threat, runs or waits to run (the review's stages, or the threat's search
  // behind others): its visits can still grow. The visits line gives the budget only then (searchLine.ts).
  const searchGoesOn = $derived(searching || (threatOn ? threatState === "waiting" : !!game?.pending(valued)));
  const searched = $derived(shownSearch ? searchFill({ visits: shownSearch.visits, budget: deepVisits, timedOut }) : null);
  // The threat's line in the header's third row, in the place of the position's difficulty: what the pass costs the
  // player, or why it shows nothing. Text that a player follows: strict Simplified Technical English. `busy`: work goes
  // on, as the area map's note shows it.
  const threatNote = $derived.by((): { text: string; busy: boolean; title?: string } | null => {
    if (!threatState) return null;
    const name = sideName[mover];
    if (threatState === "none") {
      return { text: `No threat: ${noThreat ?? (over ? "the game is over" : `a ${passWords.noun} ends the game`)}`, busy: false };
    }
    if (threatState === "unavailable") return { text: "No threat saved: review snapshots do no searches", busy: false };
    if (threatCost) return {
      text: `Threat to ${name}: ${costText(threatCost.win, view.noLead ? undefined : threatCost.points)}`, busy: false,
      title: `What ${name} loses with a ${passWords.noun}: the value now less the value after the ${passWords.noun}.`
        + (threatEdges ? ` ${sideName[passed!.player]} then plays ${threatEdges.map(m => view.moveName(m)).join(" ")}.` : ""),
    };
    // No search of the threat or its size runs while a mistake is open (design 35, item 4). A threat found before still
    // shows, without a size that nothing searches now
    if (learn?.moment && threatState !== "off" && (!engine || engine.on))
      return threat ? null : { text: `Threat: off while you look for a better ${tryWord}`, busy: false };
    if (threatState === "searching") return { text: "Threat: searching", busy: true };
    if (threatState === "waiting") return { text: "Threat: waiting for the engine", busy: true };
    // The threat is there, and its size is not: a result with the threat's settings, of the position or of the threat's
    // position, is still to come (GameAnalysis.threatCost)
    if (threat && snapshot) return { text: "No threat size saved: review snapshots do no searches", busy: false };
    if (threatState === "off" || (threat && engine && !engine.on)) return { text: "Threat: the engine is off", busy: false };
    // The size compares with the position's own result, whose search the page holds (`engineNote`). It does not wait for
    // that search where the result is as deep as the Depth (where it is deeper, the threat searches the position for its
    // size: GameAnalysis.askSizeResult), or where the search stopped at the time limit.
    const sizeWaits = (analysis?.visits ?? 0) < deepVisits && !game?.stoppedByTime(path);
    if (threat && engineNote && sizeWaits) return { text: engineNote, busy: false };
    if (threat) return { text: "Threat size: searching", busy: true };
    return null;
  });
  // The engine's network loads: no search of the position can start yet, so the header says so in the place of the
  // visits (design 06). A review snapshot searches nothing (design 20).
  const waitsForNetwork = $derived(!!game && !snapshot && !game.engineReady);
  // Why no search for a move can run now (searchWait.ts), or null when one can run or runs: a move that the player
  // asked to evaluate says "Evaluating…" and pulses only then (design 07, item 11). The engine's switch is its pause
  // (the session gives the analysis the switch), and a network that loads still counts: its search starts when it is
  // loaded. `keys`: the path keys of the move's edges (a turn's, by turn). The move says that the engine has an error
  // only where a search that it waits for failed (judgeFailed): another move's failed search does not stop its own.
  const whyNoSearch = (keys: string[]) =>
    noSearchReason({ snapshot: !!snapshot, paused: !!game?.paused, failed: keys.some(k => !!game?.judgeFailed(k)) });
  // The text of an asked-for move with no label yet. A review's game moves keep "Not analyzed yet": the review is
  // under way, and they are not asked for.
  const mainUnlabeled = (keys: string[]) => (board ? unlabeledText(whyNoSearch(keys)) : NOT_ANALYZED);
  // A slider's place while it moves, by its id: the setting changes when it is let go, so that a drag does not restart
  // the workers or the search at each step.
  let drafts = $state<Record<string, number>>({});
</script>

<svelte:window {onkeydown} />

<!-- A label in the move list and the variations, in the form the display settings choose: a badge, or its mark in the
     label's colour. A book move's quality label takes the book's brown in the place of its colour (`color`). -->
{#snippet mark(label: Label, color?: string)}
  {#if display.marks === "badges"}<LabelBadge {label} fill={color} />
  {:else}<span class="font-extrabold" style:color={color ?? `var(--${label})`}><Glyph glyph={LABEL_GLYPH[label]} /></span>{/if}
{/snippet}

<!-- A book move's mark in the move list (design 32, item 4), in the label's slot: its quality label on the book's brown,
     or an open book in the label's colour, as the display settings choose, each as a badge or as its quality mark
     alone. Its title and its name are the move's tooltip (`tip`, by turn the turn's), between "Book move" and the
     position symbol after the move (`after`, its words). It has no click or preview of its own: pointing at it and
     clicking it do what they do on a quality label in the same slot. -->
{#snippet bookMark(label: Label, tip: string | undefined, after: string)}
  {@const name = tooltip("Book move", tip, `${after} after it`)}
  <span role="img" aria-label={name} title={name}>{#if display.bookMoves === "label"}{@render mark(label, "var(--book)")}
    {:else if display.marks === "badges"}<LabelBadge {label} book />
    {:else}<span style:color="var(--{label})"><Icon name="book" /></span>{/if}</span>
{/snippet}

<!-- The label slot in the move list, by edge a move's and by turn a turn's: the book mark (`bookAfter`, the words of the
     position symbol after it), or a quality label that the list shows. Assistive technology does not read the label's
     badge, so the label's word names the slot. A book mark has its own name. -->
{#snippet labelSlot(label: Label | null, tip: string | undefined, bookAfter: string | undefined, cls: string)}
  {@const word = bookAfter === undefined && listed(label) ? LABEL_TEXT[label] : undefined}
  <span class={cls} role={word ? "img" : undefined} aria-label={word}>{#if label && bookAfter !== undefined}{@render bookMark(label, tip, bookAfter)}{:else if listed(label)}{@render mark(label)}{/if}</span>
{/snippet}

<!-- The top of the side panel: a komi past the range that the network learned (the view's trainedKomi, Hedge School's
     design 24, item 15), on the review and on the Analysis board, then the review's progress or an engine error. -->
{#snippet panelHead()}
  {@const komiNotice = trainedKomiNotice(game?.komi ?? 0, view.trainedKomi, view.komiUnit)}
  {#if komiNotice}<p class="mb-2.5 px-3 py-2 rounded-md bg-panel-2 text-xs" role="status" data-komi-notice>{komiNotice}</p>{/if}
  {#if game?.engineError}
    <p class="mb-2.5 text-sm text-error select-text" role="alert"><AlertText line={engineLine("error", view.engineName, opensAgain)} /></p>
  {:else if progress}
    <!-- One height for the review's slot, while it runs and once it is done, each line on one line: the report and the
         moves under it never move as the review goes (Cloudflare measured the page's layout shift). The second line
         says why the review runs again, or else, while it has work to run, that a hidden tab can make it slower. -->
    <div class="mb-2.5 h-[2.75rem]">
      <div class={["flex gap-0.5 h-1.5 rounded-[3px]", !progress.waiting && "bar-glider"]} role="progressbar" aria-label="The review" aria-valuemin="0" aria-valuemax="100"
           aria-valuenow={Math.round(100 * progress.parts.reduce((s, p) => s + p.share * p.done, 0))}>
        {#each progress.parts as part, k (k)}
          <div class="bg-panel-2 rounded-[3px] overflow-hidden" style="flex: {part.share}">
            <div class="h-full bg-accent transition-[width] duration-200" style="width: {100 * part.done}%"></div>
          </div>
        {/each}
      </div>
      <p class="mt-1 text-xs text-muted truncate" title={progress.text}>{progress.text}</p>
      {#if again}<p class="mt-0.5 text-xs text-ink truncate" title={again.text}>{again.text}</p>
      {:else if !progress.waiting}<p class="mt-0.5 text-xs text-muted truncate"
          title={hiddenTabCut ? `${HIDDEN_TAB.text} ${HIDDEN_TAB.title}` : HIDDEN_TAB.title}
          onpointerenter={e => (hiddenTabCut = e.currentTarget.scrollWidth > e.currentTarget.clientWidth)}>{HIDDEN_TAB.text}</p>{/if}
    </div>
  {:else if !board && !snapshot}
    <div class="mb-2.5 h-[2.75rem]">
      <div class="h-1.5 rounded-[3px] bg-accent" role="progressbar" aria-label="The review" aria-valuemin="0"
           aria-valuemax="100" aria-valuenow="100"></div>
      <p class="mt-1 text-xs text-muted truncate">Review done: {reviewVisits.toLocaleString("en")} visits a move.</p>
    </div>
  {:else if snapshot}
    <!-- A review snapshot (design 20): when and with what, and Review again. A move it cannot add brings out its second line. -->
    <div class={["mb-2.5 px-3 py-2 rounded-md bg-panel-2 text-xs border", nudged ? "border-accent" : "border-transparent"]} role="status">
      <div class="flex items-center gap-2">
        <p class="flex-1">{snapshot.text}</p>
        <button class="btn-primary flex-none px-3 py-0.5 text-xs" type="button" onclick={snapshot.onagain}>Review again</button>
      </div>
      <p class={["mt-1", nudged ? "text-ink" : "text-muted"]}>A review snapshot: no searches and no new moves. Review again to explore.</p>
    </div>
  {/if}
{/snippet}

<!-- A player's name, side and score, in the row above the board (PlayerCard), and the game's second number (Enclosure's
     area). While the engine's line shows, the second number after its last drawn move, in the accent colour. -->
{#snippet player(p: Player)}
  <PlayerCard player={p} name={p === 0 ? R.data.players.blue : R.data.players.red} tag={board ? null : sideName[p]} points={(view.score?.card?.(position) ?? position.scores)[p]}
              word={view.score?.word} one={view.score?.one} cardNames={view.cardNames} second={view.second && seconds ? { value: seconds[p], word: view.second.word, one: view.second.one, accent: !!lineSeconds, text: cards?.[p],
                      title: lineSeconds ? `${view.second.after} ${threatShown ? "the threat" : "the engine's line"}` : view.second.title } : null}
              toMove={!over && mover === p} komi={p === 1 ? view.score?.komi?.(game?.komi ?? 0) : null} />
{/snippet}

<!-- The charts under the board (design 06), as Lichess has its chart: always in view, the board a little smaller for it.
     The area is as high as the page lets it be (--chart): short where the board fills the window's height, taller
     where the board's width leaves room. A row of the tabs, which choose the chart as Lichess's tabs choose among its
     charts, and of the shown chart's legend, then the chart, which takes the rest of the area's height. -->
{#snippet charts()}
  <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 mb-1 text-xs">
    <div class="flex gap-3" role="group" aria-label="Chart">
      {#each [["advantage", "Advantage"], ["difficulty", "Difficulty"]] as [key, name] (key)}
        <button class={["px-0 py-0.5 bg-transparent border-0 border-b-2 rounded-none",
                        chart === key ? "border-accent text-ink font-semibold" : "border-transparent text-muted hover:text-ink"]}
                aria-pressed={chart === key} onclick={() => { chart = key as typeof chart; used(`chart ${key}`); }}>{name}</button>
      {/each}
    </div>
    <!-- A click on a box does not focus it, so that the arrow keys still step through the moves (the key handler
         leaves the keys to a focused input). The Tab key still reaches the boxes. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <p class="flex flex-wrap items-center gap-x-3 gap-y-0.5 ml-auto text-muted" onmousedown={e => e.preventDefault()}>
      {#if chart === "difficulty"}
        <span class="inline-flex items-center gap-1"><span class="inline-block size-2.5 bg-ink"></span> Hard position</span>
        <span class="inline-flex items-center gap-1"><span class="inline-block size-2.5 bg-muted/50"></span> Easier</span>
      {:else}
        <span class="inline-flex items-center gap-1"><span class="inline-block w-[1.2em] h-0.5 bg-ink"></span> Win chance for {sideName[0]}</span>
        {#if chartRough}<span class="inline-flex items-center gap-1" title="Refined as the review runs">
          <span class="inline-block w-[1.2em] h-0.5 flex-none bg-ink opacity-35"></span> Win chance, first estimate</span>{/if}
        {@render lineBox(chartLines.score.legend, "bg-score", "accent-score", () => showScore, v => (showScore = v))}
        {#if chartLines.second}{@render lineBox(chartLines.second.legend, chartLines.second.swatch, chartLines.second.tint, () => showArea, v => (showArea = v))}{/if}
      {/if}
    </p>
  </div>
  <div class="flex-1 min-h-0">
    {#if chart === "difficulty"}
      <DifficultyChart positions={gamePositions.length} current={pos} onjump={i => { used("chart jump"); go(i); }} dots={chartDots} bars={difficultyBars} />
    {:else}
    <AdvantageChart blueWin={R.blueWin} {scoreDiff} {areaDiff} current={pos} {showScore} showArea={showArea && !!chartLines.second}
           tip={chartTip} settled={chartSettled} onjump={i => { used("chart jump"); go(i); }} dots={chartDots}
           points={unit === "turn" ? [0, ...R.turns.map(t => t.end)] : undefined} />
    {/if}
  </div>
{/snippet}

{#snippet highlights()}
  <p class="mb-3 text-xs text-muted">Analyzed in your browser. Quality labels judge each move by the engine's win chance. ◆ marks a
    hard position. <a href="/how-reviews-work" target="_blank" rel="noopener noreferrer">How it works</a></p>
  <p class="mb-3.75">
    <strong>{ending}</strong>
    ({fmtScore(R.data.result.blue)} to {fmtScore(R.data.result.red)}{R.endedByRules && !ownResult ? "" : " on the board"}).
    {#if reviewRuns}The review is still running: the counts below are partial.{/if}
  </p>
  <!-- The game's own page, when its record's Site tag is an address (Lichess's way): back to the site it was played on.
       Beside it, the game in another program, where the site has one. -->
  {#if siteLink || openIn}
    <p class={["-mt-2 mb-3 text-sm", openIn && "flex flex-wrap gap-x-4"]}>
      {#if siteLink}<a href={siteLink.href} target="_blank" rel="noopener noreferrer">View this game on {siteLink.host}</a>{/if}
      {#if openIn}<a href={openIn.href} target="_blank" rel="noopener noreferrer">Open in {openIn.name}</a>{/if}
    </p>
    {#if siteLink?.note}<p class="-mt-2 mb-3 text-xs text-muted">{siteLink.note}</p>{/if}
    {#if openIn?.note}<p class="-mt-2 mb-3 text-xs text-muted">{openIn.note}</p>{/if}
  {/if}
  <!-- The positions searched deeper than the review by the position on screen's Depth (design 16), here or in the
       browser that a review file came from, and those that an older review searched at twice its depth: their results
       replace the review's, so this report follows them. The note names no cause: it has two. -->
  {#if deeperPositions}
    <p class="mb-3 text-xs text-muted">{deeperPositions} {deeperPositions === 1 ? "position was" : "positions were"} searched
      deeper than the review: the labels there, and this report, use the deeper searches.</p>
  {/if}
  <!-- The number columns are as wide as their content, and the labels take the rest. -->
  <table class="w-full text-sm">
    <thead>
      <tr class="[&>th]:pb-1 [&>th+th]:pl-3 [&>th]:font-semibold [&>th]:text-right [&>th]:whitespace-nowrap">
        <th></th>
        <th><Swatch player={0} /> {sideName[0]}</th>
        <th><Swatch player={1} /> {sideName[1]}</th>
      </tr>
    </thead>
    <tbody class={["[&_td]:py-0.5 [&_td]:border-t [&_td]:border-line [&_td+td]:w-px [&_td+td]:pl-3 [&_td+td]:text-right",
                   "[&_td+td]:whitespace-nowrap [&_td+td]:tabular-nums", reviewRuns && "[&_td+td]:italic [&_td+td]:text-muted"]}>
      <tr class="text-[1.1em] font-bold">
        <td>Accuracy</td>
        {#each R.summary[unit] as s, p (p)}<td>{Number.isNaN(s.accuracy) ? "–" : s.accuracy.toFixed(1)}</td>{/each}
      </tr>
      <tr>
        <td title="Loss in the {scoreKind} a {unit === "turn" ? "turn" : view.words.move}, on average">Avg {scoreKind} loss</td>
        {#each R.summary[unit] as s, p (p)}<td>{s.meanPointsLost?.toFixed(1) ?? "–"}</td>{/each}
      </tr>
      {#each LABELS as l (l)}
        <tr>
          <td><LabelBadge label={l} /> {LABEL_TEXT[l]}</td>
          {#each R.summary[unit] as s, p (p)}<td>{s.counts[l]}</td>{/each}
        </tr>
      {/each}
    </tbody>
  </table>
  <!-- Learning from mistakes (design 35, question 1). The line under the buttons keeps its height once it goes, so that
       nothing under it moves. A click does not focus a button, so that the page's keys stay on the game. -->
  {#if learnSides.length}
    <div class="flex flex-col items-start gap-1.5 mt-4" data-learn-buttons>
      {#each learnSides as p (p)}
        <button type="button" class="px-3 py-1 text-sm text-left" disabled={!learnReady} onmousedown={e => e.preventDefault()}
                onclick={() => openLearn(p)}>{openLearnText(sideName[p])} ({momentsOf(R, unit, p).length})</button>
      {/each}
      <p class="min-h-4 text-xs text-muted">{learnReady ? "" : "Ready when the review is done"}</p>
    </div>
  {/if}
  <!-- The game's opening in the book (design 32, item 4): where the game left the book, then each trap that it played.
       A click on a row goes to the position before the move, and turns the book on for this review only. -->
  {#if openingRow}
    <p class="mt-4 mb-1 text-sm font-semibold">Opening</p>
    {@render bookRow(openingRow.text, openingRow.at, "book opening row")}
  {/if}
  {#if opening?.traps.length}
    <p class="mt-4 mb-1 text-sm font-semibold">Traps</p>
    {#each view.book?.trapRows(opening) ?? [] as t (t.at)}{@render bookRow(t.text, t.at, "book trap row")}{/each}
  {/if}
{/snippet}

<!-- A Report's row on the game's opening: its text, and the link to the position. The whole row takes the click. A click
     does not focus it, so that the Space key does not click it again. -->
{#snippet bookRow(text: string, at: number, feature: string)}
  <button type="button" class="block w-full px-0 py-1.5 text-left text-sm bg-transparent border-0 border-t border-line rounded-none hover:bg-panel-2"
          onmousedown={e => e.preventDefault()} onclick={() => openBookAt(at, feature)}>
    {text} <span class="text-accent underline">Show the position</span>
  </button>
{/snippet}

<!-- The engine's candidates: their table, and the line listed under it. -->
{#snippet engineTable()}
  <!-- One row for each distinct move: a symmetric twin, the same move with the same numbers, is named in its row's
       mirror mark. The row is the searched edge: pointing at it lights that edge and draws its line. A game's name can
       have a slot as wide as the review's widest name (`--name-em`, measureNames), so the marks line up in a column. -->
  <!-- The table's box: a fixed height (from TABLE_ROWS), a scroll bar when there are more rows, and room for the
       scroll bar kept at all times, so that the columns do not move when it appears. Fixed columns: the table
       keeps its layout from position to position. Each fits its widest text in the page's font, measured
       (measureColumns): a rank's badge, the header "Blue wins", the win and draw chances, the widest lead of the
       review with its side ("Blue +999" or "Blue +1.2k"), the most visits. The space left goes to the edge column.
       That column is never narrower than its header with its mark ("Move ›"): in a narrower box the other columns
       give their spare room first, and then the table keeps its least width and the box scrolls sideways.
       When the edge column is narrower than a name, the name's text gets smaller instead of being cut: Hedge School's
       names together, by their cell's width (enclosureView.ts), and where the game's names differ much in width
       (`fitName`), each name by its own width, as large as its cell allows. Below the game's least size the text would
       be hard to read, so the name is cut there. A name never passes its cell, so that a name that the cell clips
       counts as cut. A cut name fades at its end. While a name is smaller or cut, or a twins' mark is gone, the Move
       header is a button that opens the column: each name at its full size with its mark, the column as wide as the
       widest name, and the table wider than its box, which then scrolls to the other columns. The # and Move columns
       come first, so they show at the scroll's start. A name's glyphs (`glyphs`) sit on the middle of its line: their
       Label sets that (game.ts, `Label`). The Draw column, in a game whose results have a draw chance, sits beside the
       win column. A game whose engine gives no lead (game.ts, `noLead`: Tak's) has no Lead column.
       The box is a named container (`candidates`), as wide as the closed table: its content width leaves out the
       scroll bar's room. Where it is 24rem wide or more, the Lead column takes 5.5rem in place of 4.75rem, so that a
       lead has room to spare beside the visits. 24rem is the four other columns and the widest name of Cyanotype's
       test game at its full size, in Glyphs: from there that game's names keep their full size. The rule goes by the
       box, not the window, since the window's height sets the side column's width too (docs/decisions/product.md,
       "The Lead column in a wide window, measured on Cyanotype"). Design 06, item 12, gives the rule. -->
  <!-- The menu of the engine's lines (lineMenuImage): on an edge of the line under the table, or on a candidate's row.
       Its box adds no box to the layout (`contents`). A long press's release clicks nothing (lineGuard). The line comes
       from the press (a long press opens the menu from it) and again from the contextmenu event, which a menu that the
       keyboard opens sends with no press. -->
  <ContextMenu.Root onOpenChange={lineGuard.opened}>
  <ContextMenu.Trigger disabled={!lineMenuImage || !view.image}>
  {#snippet child({ props })}
  <div {...props} class="contents" onpointerdowncapture={e => { lineGuard.pressed(e); lineMenuImage = engineLineAt(e.target as Element); }}
       oncontextmenucapture={e => (lineMenuImage = engineLineAt(e.target as Element))} onclickcapture={lineGuard.click}>
  <div class="@container/candidates flex-none mb-3 overflow-y-auto [scrollbar-gutter:stable] text-sm bg-(--table-bg) [--muted:var(--table-muted)]" bind:this={tableBox}
       style="height: calc({(TABLE_ROWS + 1) * ROW_EM}em + {scrollBar}px); --row: {ROW_EM}em">
  <!-- The columns' widths and the table's least width come from their texts, measured (measureColumns). Until then,
       the classes give the columns' own widths. -->
  <table class="w-full table-fixed [&_:is(th,td)]:px-1 [&_:is(th,td)]:py-0.5 [&_:is(th,td)]:border-b [&_:is(th,td)]:border-line [&_:is(th,td)]:truncate"
         bind:this={table} style:width={movesOpen ? `max(100%, ${nameFit.open}px)` : undefined}
         style:min-width={colWidths ? `${colWidths.least}px` : undefined} style:--name-em={nameEm || undefined}>
    <colgroup><col class="w-7" style:width={px(colWidths?.rank)} /><col /><col class="w-18" style:width={px(colWidths?.win)} />{#if drawColumn}<col
      class="w-[calc(6.9ch+0.5rem)]" style:width={px(colWidths?.draw)} />{/if}{#if leadColumn}<col class="w-19 @min-[24rem]/candidates:w-22"
      style:width={px(colWidths?.lead)} />{/if}<col class="w-12" style:width={px(colWidths?.visits)} /></colgroup>
    <thead>
      <tr class="[&>th]:sticky [&>th]:top-0 [&>th]:z-1 [&>th]:h-(--row) [&>th]:bg-(--table-bg) [&>th]:text-left [&>th]:font-medium [&>th]:text-muted">
        <!-- The Move header, while it can open or close the column: a button, its mark after the word. A click does not
             focus it, so that the page's keys stay on the game. -->
        <th>#</th>
        <th data-move-head>{#if movesOpen || nameFit.short || nameFit.markGone}<button type="button" aria-expanded={movesOpen}
              class="inline-flex max-w-full items-baseline gap-[0.3em] p-0 border-0 rounded-none bg-transparent text-inherit hover:text-ink"
              title={movesOpen ? "Make the column narrow again" : `Show the ${view.words.moves} ${nameFit.short ? "in full" : "with their marks ⇅"}`}
              onmousedown={e => e.preventDefault()} onclick={() => (movesOpen = !movesOpen)}>{view.words.Move}<span
              aria-hidden="true">{movesOpen ? "‹" : "›"}</span></button>{:else}{view.words.Move}{/if}</th>
        <!-- A game with a unit for its score (Tak's flats) gives it in the Lead heading's title only ("Lead (flats)"), so
             that the heading fits its column. A game's short word for the win chance's heading (Tak's "Wins") has the
             side's name and "wins" in its title. A game with neither has no titles. The Draw column, in a game with
             draws, is beside the win column: a row's mover's win and draw add up with the bar's parts. -->
        <th title={view.words.Wins || view.score ? `${sideName[mover]} wins` : undefined}>{view.words.Wins ?? `${sideName[mover]} wins`}</th>{#if drawColumn}<th>Draw</th>{/if}{#if leadColumn}<th
          title={view.score ? `Lead (${view.score.word})` : undefined}>Lead</th>{/if}
        <th>Visits</th>
      </tr>
    </thead>
    <tbody>
      {#each tableRows as { c, rank, twins } (rank)}
        {@const chances = ownChances(c)}
        <tr class={["h-(--row)", rank === 1 && "font-semibold", hoverRank === rank && "lit outline outline-accent -outline-offset-1",
                    pinned && rank === selectedRank && "shadow-[inset_3px_0_0_var(--accent)]"]}
            style={rowTint(c.blueWin)} onpointerenter={byMouse(() => { hoverOnBoard = false; hover = c.edge; })} onpointerleave={byMouse(() => (hover = null))}
            onclick={() => pick(rank)} data-rank={rank}
            title={analysis && !trusted(c) ? "Too few visits to show the engine's line" : undefined}>
          <!-- A candidate on the board has its number in a badge, as the board draws it. The others have a plain number. -->
          <td>{@render rankBadge(rank, onBoard.has(rank) ? "On the board" : undefined)}</td>
          <!-- A name never passes its cell. A name that fits its cell (`fitName`) leaves room for the twins'
               mark, which goes where the two do not fit (fitNames). -->
          <td><div class="@container flex items-center gap-1 min-w-0"><span data-name class="flex-none overflow-hidden whitespace-nowrap {view.nameText} {twins.length && view.fitName ? 'max-w-[calc(100%_-_1.25em)]' : 'max-w-full'} [--on-text:var(--panel)]
                data-cut:text-clip data-cut:[mask-image:linear-gradient(to_right,#000_calc(100%_-_1.25em),transparent)]">{#if glyphs}<glyphs.Label played={glyphs.asPlayed(c.edge, mover, position)} />{:else}{view.moveName(c.edge)}{/if}</span>{#if twins.length}<TwinsMark {view} {twins} />{/if}</div></td>
          <td>{chances.win}</td>{#if drawColumn}<td>{chances.draw ?? "–"}</td>{/if}
          {#if leadColumn}<td>{c.lead !== undefined ? sideShort(c.lead) : "–"}</td>{/if}
          <td>{c.visits}</td>
        </tr>
      {/each}
      {#each Array.from({ length: Math.max(0, TABLE_ROWS - tableRows.length) }, (_, k) => k) as k (k)}
        <tr class="h-(--row)">
          <td class="italic text-muted" colspan={4 + Number(drawColumn) + Number(leadColumn)}>{k === 0 && !tableRows.length ? (over ? "The game is over." : "Not analyzed yet.") : ""}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  </div>
  {@render lineList()}
  </div>
  {/snippet}
  </ContextMenu.Trigger>
  <ContextMenu.Portal>
    <ContextMenu.Content class="z-10 min-w-36 menu-box">
      <ContextMenu.Group>
        <ContextMenu.GroupHeading class="px-2 py-1 text-xs text-muted">Generate image</ContextMenu.GroupHeading>
        {@render imageItems(lineMenuImage)}
      </ContextMenu.Group>
    </ContextMenu.Content>
  </ContextMenu.Portal>
  </ContextMenu.Root>
{/snippet}

<!-- The image's items of a menu (design 07, item 17): Copy static, Save static, and for a line of one edge or more
     Save animated. The move menu's "Generate image" submenu, and the menu of the engine's lines. -->
{#snippet imageItems(line: ImageSource | null)}
  <ContextMenu.Item onSelect={() => line && copyImage(line)} class={MENU_ITEM}>Copy static</ContextMenu.Item>
  <ContextMenu.Item onSelect={() => line && saveImage(imageOf(line))} class={MENU_ITEM}>Save static</ContextMenu.Item>
  {#if line?.count}
    <ContextMenu.Item onSelect={() => line && saveImage(imageOf(line, true))} class={MENU_ITEM}>Save animated</ContextMenu.Item>
  {/if}
{/snippet}

<!-- The Analysis: the candidates table, or the book's table in its place, and the move list. -->
{#snippet analysisView()}
  {#if learn && learnWords}
    <LearnCard mode={learn} side={sideName[learn.player]} text={learnWords.text} unit={tryWord} opponent={view.words.opponent} onother={() => openLearn(learn.player === 0 ? 1 : 0)}
               other={learnSides.length > 1 ? sideName[learn.player === 0 ? 1 : 0] : null} />
  {/if}
  {#if hidden}
    <!-- The engine's choices here are the answer of a mistake that is not solved: they are not on the page at all -->
  {:else if book?.ready && view.book}
    {@const Table = view.book.Table}
    <!-- The book's table (design 32, items 3 and 8, the site's), with the switch in its title row: the engine's
         candidates under it when the player chooses them. Outside the book the table shows the candidates alone, as
         the column does with no book. While it shows the book, it takes at most a little over half the column, and
         scrolls, so that the move list keeps its room. -->
    <div class={["flex flex-col min-h-0", book.showsBook ? "flex-[0_1_auto] max-h-[55%] mb-3" : "flex-none"]}>
      <Table place={book} onplay={playBook}>
        {#snippet candidates()}{@render engineTable()}{/snippet}
      </Table>
    </div>
  {:else}
    {@render engineTable()}
  {/if}
  <!-- A right-click, or a long press on a touch screen, anywhere in the move list opens the move menu (Bits UI's
       ContextMenu), not the browser's: on a variation's move with its actions. On the game's moves in a review, only the
       image's, since the game's line stays as it is and its moves are evaluated already. Elsewhere (the engine's line,
       a note) each action is off. -->
  <ContextMenu.Root onOpenChange={moveGuard.opened}>
  <ContextMenu.Trigger>
  {#snippet child({ props })}
  <!-- A click on a move does not focus it (Lichess's moves take no focus): the keys move through the game from the page,
       and a move kept in focus would show the browser's focus ring once a key is pressed, and take Space for itself. -->
  <div {...props} class={MOVE_LIST} bind:this={movelist}
       onpointerdowncapture={e => { moveGuard.pressed(e); menuPath = (e.target as Element).closest<HTMLElement>("[data-path]")?.dataset.path ?? null; }}
       onclickcapture={moveGuard.click}
       onmousedown={e => { if ((e.target as Element).closest("button")) e.preventDefault(); }}>
    {#if !rowsDrawn}
      <!-- Grey bars until the rows come (rowsDrawn), in one element for the frame they show: a bar for each row, a
           row's height apart (TURN_REM). -->
      <div class="w-[85%]" aria-hidden="true" style:height="{TURN_REM * rows.length}rem"
           style:background="repeating-linear-gradient(var(--panel-2) 0 0.75rem, transparent 0.75rem {TURN_REM}rem)"></div>
    {:else}
    <!-- A row: a turn, or the two turns of one number where the notation numbers the moves apart from the turns
         (moveRows), whose moves each carry their own label (`unit`). -->
    {#each rows as row (row.number)}
      <!-- A turn's number, then its edges in two equal columns (Lichess's move list), each at least a move wide:
           with room to spare, the second edge starts halfway across. By turn, a last column judges the whole turn. -->
      <div class={[turnRow(unit === "turn", view.oneMoveALine), unit === "turn" && "relative isolate"]}>
        <span class={TURN_NUMBER}>{row.number}.</span>
        {#if row.continued}<span class="px-[0.2rem] text-muted">…</span>{/if} <!-- its first edge was played before the start -->
        {#each row.turns as t (t.start)}{@render turnMoves(t)}{/each}
        <!-- By turn: the turn's glyph and its loss, in the same font and sizes as an edge's by edge, and the turn's note
             with each edge's loss in the review's score (scoreKind). -->
        {#if unit === "turn" && forSide(row.turns[0].player)}
          {@const t = row.turns[0]}
          {@const hard = isHard(t.complexity)}
          {@const end = t.edges.at(-1)!.index}
          <!-- A turn of book moves only: the mark, with the position symbol after the turn. -->
          {@const bookAfter = t.edges.every(e => bookMoves.has(e.index)) ? bookMoves.get(end) : undefined}
          {@const keys = t.edges.map(e => mainKeys[e.index + 1])}
          {@const tip = tooltip(t.label ? `${LABEL_TEXT[t.label]}: ${turnCost(t)}` : !board || keys.every(k => board.judged[k]) ? mainUnlabeled(keys) : "",
                                board ? searchNote(hard, t.edges.map(e => R.data.analysis[e.index])) : "")}
          {@const loss = lossShort(t)}
          {@const slotted = !!t.label && (bookAfter !== undefined || listed(t.label))}
          <!-- The cell's look is a move's (moveList.ts, MOVE_BOX), its label at the slot's left. With one move a line, the cell
               takes the third column and no row: it comes after the turn's moves, so the grid puts it on the row of the
               last (`turnRow`). The move on the board and the cell then light on one row. -->
          {@const cell = [view.oneMoveALine ? "col-start-3" : "col-start-4", MOVE_BOX, SIDE_TEXT[t.player]]}
          {#snippet judgement()}
            {@render labelSlot(t.label, tip, bookAfter, "w-[2.2ch]")}
            <span class="w-[1.2ch] text-[0.8em] text-muted text-center" title={hard ? HARD_NOTE : undefined}>{hard ? "◆" : ""}</span>
            <span class="w-[5ch] ml-auto text-[0.78em] text-right text-muted tabular-nums">{loss}</span>
          {/snippet}
          <!-- The whole cell (the label slot, the ◆ and the loss) is one button that acts as the turn's last edge, as a
               move's button holds them by edge: pointing anywhere in it previews the position after the turn, a click
               goes there, and a right-click opens that edge's move menu. Its state is that edge's too: "here" when the
               board is after the turn, or picked. The pointer on it lights the turn's group (lightsTurn), not the cell's
               own outline. It is no `.mv`, so the place on screen is one move (keepInView). A cell with nothing in it is
               a plain element. -->
          {#if slotted || hard || loss}
            <button type="button" {...asMove(end)} {@attach lightsTurn(() => t.edges.map(e => mainKeys[e.index + 1]))} title={tip}
                    class={[cell, "bg-transparent border-0", moveState(mainKeys[end + 1], "")]}>
              {@render judgement()}
            </button>
            {@render litGroup(mainKeys[end + 1], GROUP_HOVER)}
          {:else}
            <span class={cell} title={tip}>{@render judgement()}</span>
          {/if}
        {/if}
      </div>
      <!-- Under the turn, its notes and its variations in one band across the move list (Lichess's column view, its
           "interrupt"): a faint background and a rule above and below tie them to the turn, and they start at the
           list's left, so that a variation's row has the list's whole width. One line for each note, and a note said
           twice in a turn once (a turn of two Great edges). By turn, the turn's. Then the variations from the turn's
           positions, the lines from one position under one rule, and under a Mistake's or a Blunder's note, the
           engine's best line among them (turnGroups). A note's moves in glyphs (`glyphs`) sit on the middle of its
           line, as a name's in the table: an edit's begins with its cell's picture, whose baseline is its lower edge,
           so on the text's baseline it would stand higher than the move beside it (a turn's two moves). In glyphs, a
           middle dot stands between a turn's two moves (inGlyphs): a move there has spaces of its own. -->
      {@const notes = !display.notes ? [] : row.turns.flatMap(t => unit === "turn" ? (t.label && COMMENTED.includes(t.label) && forSide(t.player)
        ? [partsOf(view.turnShortNote(forNote(t, t.start), R.data.positions[t.start]))] : [])
        : onceEach(t.edges.filter(e => !!e.label && COMMENTED.includes(e.label) && forSide(e.player)).map(e => partsOf(view.shortNote(forNote(e, e.index), R.data.positions[e.index])))))}
      {@const groups = row.turns.flatMap(turnGroups)}
      <!-- With a fold (Openings), each edge's fold of the other moves at the position before it comes before that
           position's variations. -->
      {@const froms = fold ? row.turns.flatMap(t => t.edges.map(e => mainNames.slice(0, e.index))) : []}
      {@const folds = froms.map(p => foldAt(p))}
      {#if notes.length || groups.some(g => g.rows.length) || folds.some(Boolean)}
        <div class="my-1 py-1 bg-panel-2/50 border-y border-line">
          {#each notes as note, n (n)}
            <div class="mb-0.5 px-2 text-sm text-muted truncate" title={noteText(note)}>{#each glyphs ? inGlyphs(note) : note as part, k (k)}{#if typeof part === "string"}{part}{:else}<span class="{SIDE_TEXT[part.player]}">{@render written(part)}</span>{/if}{/each}</div>
          {/each}
          {#each groups as g, k (k)}
            {@const f = folds[k]}
            {#if f}{@render foldButton(froms[k], f, 0)}{/if}
            {@render branchGroup(g.rows, g.engine)}
          {/each}
        </div>
      {/if}
    {/each}
    <!-- After the last turn, the variations from the end of the main line in a band of their own (endGroup). -->
    {#if endGroup.fold || endGroup.rows.length}
      <div class="my-1 py-1 bg-panel-2/50 border-y border-line">
        {#if endGroup.fold}{@render foldButton(mainNames, endGroup.fold, 0)}{/if}
        {@render branchGroup(endGroup.rows, null)}
      </div>
    {/if}
    {/if}
  </div>
  {/snippet}
  </ContextMenu.Trigger>
  <ContextMenu.Portal>
    <ContextMenu.Content class="z-10 min-w-48 menu-box">
      {#if board?.onmain}
        {@const onmain = board.onmain}
        <ContextMenu.Item disabled={!menuPath || !(menuPath in branches)} onSelect={() => { if (menuPath) { used("main line made"); onmain(menuPath.split(" ")); } }}
                          class={MENU_ITEM}>Make main line</ContextMenu.Item>
      {/if}
      <ContextMenu.Item disabled={!!snapshot || !canPromote(menuBranch)} onSelect={() => { if (menuBranch) { used("branch promoted"); game?.promote(menuBranch.split(" ")); } }}
                        class={MENU_ITEM}>Promote variation</ContextMenu.Item>
      <ContextMenu.Item disabled={!!snapshot || !menuBranch || (game?.turnKeys(menuBranch.split(" ")) ?? [menuBranch]).every(k => !!branches[k]?.judged || !!board?.judged[k])}
                        onSelect={() => { if (menuBranch) { used("quality evaluated"); game?.judge(menuBranch.split(" ")); } }} class={MENU_ITEM}>Evaluate quality</ContextMenu.Item>
      <ContextMenu.Separator class="my-1 h-px bg-line" />
      {#if view.image}
      <ContextMenu.Sub>
        <ContextMenu.SubTrigger disabled={!menuPath} class="{MENU_ITEM} flex items-center justify-between gap-4 data-[state=open]:bg-panel">
          Generate image<span aria-hidden="true" class="text-muted">›</span>
        </ContextMenu.SubTrigger>
        <ContextMenu.SubContent class="z-10 min-w-36 menu-box" sideOffset={6}>
          {@render imageItems(menuImage)}
        </ContextMenu.SubContent>
      </ContextMenu.Sub>
      <ContextMenu.Separator class="my-1 h-px bg-line" />
      {/if}
      <ContextMenu.Item disabled={!!snapshot || !menuBranch} onSelect={() => menuBranch && deleteFrom(menuBranch)} class={MENU_ITEM}>Delete from here</ContextMenu.Item>
    </ContextMenu.Content>
  </ContextMenu.Portal>
  </ContextMenu.Root>
{/snippet}

<!-- A number centred in its badge: the inner block is trimmed to the digits' height (DIGITS, game.ts). Without
     text-box (Firefox for now), a line box of the font's size sets them within a quarter pixel. -->
{#snippet digits(n: number)}
  <span class={DIGITS}>{n}</span>
{/snippet}

<!-- A candidate's rank: in a badge where the board draws the candidate (rank 1 in the engine's colour), else plain.
     `drawn`: in a badge whatever the board shows. -->
{#snippet rankBadge(rank: number, title: string | undefined, cls = "", drawn = false)}
  <span class={["inline-flex items-center justify-center min-w-[1.3em] h-[1.3em] px-[0.2em] rounded-[0.3em] text-[0.8em] font-bold leading-none", cls,
                drawn || onBoard.has(rank) ? `${rank === 1 ? "bg-engine" : "bg-candidate"} text-on-badge` : "text-muted"]}
        {title}>{@render digits(rank)}</span>
{/snippet}

<!-- An edge of the listed line: a circle in its mover's colour with its number, as the board numbers the line (Go's
     way). Hollow when the edge is already in the tree: played in the game, or in a variation. -->
{#snippet edgeCircle(n: number, player: Player, hollow: boolean, cls: string)}
  <span class={["inline-flex items-center justify-center min-w-[1.55em] h-[1.55em] px-[0.15em] rounded-full font-sans text-[0.75em] font-bold leading-none",
                hollow ? `border-2 ${SIDE_BORDER[player]} ${SIDE_TEXT[player]}` : `${SIDE_ON[player]} ${SIDE_BG[player]}`,
                cls]}>{@render digits(n)}</span>
{/snippet}

<!-- A move as the lists write it, by the display setting `notation`: its glyphs (the game's `glyphs`), or its
     notation. -->
{#snippet written(played: G["played"])}
  {#if glyphs}<glyphs.Label {played} />{:else}{view.notation(played)}{/if}
{/snippet}

<!-- A turn's moves in the move list, each a step to the position after it. -->
{#snippet turnMoves(t: TurnReview<G>)}
  {#each t.edges as e (e.index)}
    {@const words = leadOrResult(e.index + 1)}
    {@const asked = !board || !!board.judged[mainKeys[e.index + 1]]} <!-- the board's moves: evaluated on request -->
    {@const judged = unit === "edge" && forSide(e.player) && asked ? (e.label ? `${LABEL_TEXT[e.label]}: ${costText(e.rawLoss, e.rawPoints)}` : mainUnlabeled([mainKeys[e.index + 1]])) : ""}
    {@const shown = forSide(e.player) ? e.label : null}
    {@const bookAfter = bookMoves.get(e.index)}
    <!-- On the board too, where the position has a result: from the complexity, as the board's `hard` is the record's,
         on the moves evaluated only (onlyJudged). -->
    {@const hard = forSide(e.player) && isHard(e.complexity)}
    {@const tip = tooltip(judged, words, unit === "edge" && board ? searchNote(hard, [R.data.analysis[e.index]]) : "")}
    <!-- A move fills its column. By edge, its label, the hard position's ◆ and its loss stand together at the
         column's right, as a turn's do at the turn's right, so that they line up down the list. The loss is
         last, where Lichess's move list has its evaluation: the mover's loss in the score, so that a number never needs
         a side to read. The score after the move is in its note. The move's text has one width, so a column is never
         narrower than the widest move: the widest in the notation is 8 characters (D10-G10x), then by edge the
         label's slot (2.2 characters: a badge, or ?? as text). The loss: at most 5 characters (−1.2k), smaller and
         right-aligned. The font is monospaced, so ch is one character of the span's own size. Before the loss, by edge
         and by turn, a slot for a hard position's ◆ (design 14) on every row, marked or not: a mark never moves
         the label or widens the column. The ◆ marks the position before the move (by turn, the turn's harder),
         on the board too, wherever that position has a result: the board's tooltips say where it has none. -->
    <button {...asMove(e.index)} aria-current={here === mainKeys[e.index + 1] ? "location" : undefined}
            class={moveButton(e.player, moveState(mainKeys[e.index + 1], MOVE_HOVER))}
            title={tip}>
      <span class={view.moveText}>{@render written(e)}</span>
      {#if unit === "edge"}
        <!-- A book move's mark takes the label's slot, whatever the label. -->
        {@render labelSlot(shown, tip, bookAfter, "w-[2.2ch] ml-auto")}
        <span class="w-[1.2ch] text-[0.8em] text-muted text-center" title={hard ? HARD_NOTE : undefined}>{hard ? "◆" : ""}</span>
        <span class="w-[5ch] text-[0.78em] text-right text-muted tabular-nums">{forSide(e.player) ? lossShort(e) : ""}</span>
      {/if}
    </button>
  {/each}
{/snippet}

<!-- The variations in the move list from one position: their rows (tree.ts), indented by depth, and Lichess's tree beside
     them (its column view): a rule from the fork down to its last line, with a tick to each line, and the rules of a
     shallower fork passing the lines nested in it. Every turn has its number, as in the record. Without notation, an
     edge is a dot in its mover's colour (Go tools show a variation without names): the turn numbers place it, so the
     dots carry no numbers of their own. Where a variation forks again, its continuations follow, one step further in
     (Lichess's way inside a variation). Pointing at a move shows its line on the board, from where it leaves the game, up
     to that move (branchPreview). -->
{#snippet branchGroup(rows: BranchRow[], engine: EngineBranch | null)}
  {@const lines = treeLines(rows)}
  {@const engineStart = engine ? pathKey(engine.paths[0]) : null}
  {#each rows as row, r (r)}
    {@const rule = (depth: number) => `${depth - 0.55}rem`}
    <!-- A row of the engine's line gleams as the progress bars do while its position's search can still change it (the
         review's stages, or the position on screen): its first choice can change,
         and its line grows. -->
    {@const gleams = !!engine && row.paths.some(p => engine.steps.has(pathKey(p))) && !!game?.pending(engine.search)}
    <div class={["relative isolate flex flex-wrap items-center gap-y-0.5 py-0.5 font-mono text-[0.95em]",
                 display.branchForm === "text" ? "gap-x-1" : "gap-x-0.5", gleams && "bar-glider"]}
         style:padding-left="calc({rule(row.depth)} + 0.65rem)">
      {#each lines[r].through as d (d)}
        <span class="absolute top-0 bottom-0 border-l-2 border-line" style:left={rule(d)} aria-hidden="true"></span>
      {/each}
      <span class={["absolute top-0 border-l-2 border-line", lines[r].last ? "h-[0.95em]" : "bottom-0"]}
            style:left={rule(row.depth)} aria-hidden="true"></span>
      <span class="absolute top-[0.95em] w-[0.5rem] border-t-2 border-line" style:left={rule(row.depth)} aria-hidden="true"></span>
      {#each row.paths as p, k (pathKey(p))}
        {@const node = branches[pathKey(p)]}
        {@const step = node ? null : engine?.steps.get(pathKey(p))}
        {#if pathKey(p) === engineStart}{@render rankBadge(1, "The engine's best line from here", "mr-0.5 font-sans", true)}{/if}
        {@const t = numberFrom(p.slice(0, -1))}
        <!-- By turn, a turn's glyph after the move that ends it, once asked for (branchTurnAt). By edge, each edge's. -->
        {@const bt = unit === "turn" ? branchTurnAt(p) : null}
        <!-- "Review for" hides the other player's labels, and so their wait too, by edge and by turn alike. -->
        <!-- A try on the board shows no label before its verdict, also where the player had its line evaluated before. -->
        {@const sideShown = !node || (forSide(node.move.player) && !learn?.onTry(p))}
        {@const label = !sideShown ? null : unit === "edge" ? branchLabel(p) : bt?.judgment?.label ?? null}
        {@const waiting = sideShown && (unit === "edge" ? !!node?.judged && !label : !!bt && !bt.judgment)}
        <!-- Why no search for the waiting move can run (whyNoSearch), from its own edges' searches: by turn, the turn's -->
        {@const why = waiting ? whyNoSearch(bt?.paths.map(pathKey) ?? [pathKey(p)]) : null}
        {@const status = label ? LABEL_TEXT[label] : waiting ? unlabeledText(why) : ""}
        {@const hardness = branchHardness(p)}
        {#if node}
          {@const key = pathKey(p)}
          {@const text = display.branchForm === "text"}
          {@const fit = text ? "" : "flex leading-none"}
          {@const labelTip = tooltip(status, hardness?.note)}
          <!-- A book move's mark (design 32, item 4) comes with its quality label: by edge the move's, by turn the turn's,
               when all the turn's edges are book moves (the game's by the game's marks). -->
          {@const bookAfter = label ? bookAfterAll(bt?.paths ?? [p]) : undefined}
          <!-- The move's judgement: the label slot (a book mark or a quality label) or the pulsing "…" of its wait, then
               a hard position's ◆, small and muted as the move list's. In the round forms each part is as tall as its
               glyph (`fit`), not as its line: a label then keeps the row's height. A variation's parts have no fixed
               slots: its rows do not line up in columns. -->
          {@const slotted = bookAfter !== undefined || listed(label)}
          {@const pulse = !slotted && waiting && why === null}
          <!-- By turn, the turn's own button: with a label, a "…" or a ◆ only (design 07, item 11) -->
          {@const turnButton = unit === "turn" && (slotted || pulse || !!hardness?.hard)}
          <!-- The move's title: by edge with its judgement, which it holds. By turn, where the turn has its own button,
               the move only, as a game edge's by turn (design 06, item 8): the button's title holds the judgement. A
               turn with no such button has no other place for its tooltip, so the move that ends it holds the turn's
               (design 07, item 11): "Review by" changes how the moves are grouped, not what a row tells. -->
          {@const tip = tooltip(text ? "" : `${turnText(t)} ${view.notation(node.move)}`, turnButton ? "" : labelTip)}
          {#snippet judgement(tip: string | undefined)}
            {#if slotted}{@render labelSlot(label, tip, bookAfter, `text-[0.9em] ${fit}`)}
            {:else if pulse}<span class={["text-[0.9em] text-muted animate-pulse motion-reduce:animate-none", fit]} title={status}>…</span>{/if}
            {#if hardness?.hard}<span class={["text-[0.8em] text-muted", fit]} title={HARD_NOTE}>◆</span>{/if}
          {/snippet}
          {@const box = ["flex items-center bg-transparent border-0", SIDE_TEXT[node.move.player],
                         text ? "gap-1 px-[0.2rem] py-px whitespace-nowrap" : "gap-0.5 p-[0.08em] rounded-full"]}
          {@const hereLook = text ? MOVE_HERE : ROUND_HERE}
          {@render turnMark(t, k)}
          <!-- By edge, the move's button holds its judgement, as a game move's button does (design 06, item 8): pointing
               at any part previews the move's line, a click goes there, and a right-click opens the move's menu. By
               turn, the judgement is the turn's, not a move's (design 07, item 11): its own button after the move that
               ends the turn, as the game's judgement cell. That button acts as the move (asBranch), takes its "here"
               and picked, and is no `.mv`, so the place on screen is one move (keepInView). The pointer on it lights
               the turn's edges in this row with it (lightsTurn), not its own outline. -->
          <button class={["mv", box, moveState(key, text ? MOVE_HOVER : ROUND_HOVER, hereLook)]} {...asBranch(p)} title={tip}
                  aria-current={here === key ? "location" : undefined}>
            {#if text}{@render written(node.move)}{:else}{@render edgeShape(node.move.edge, node.move.player, positionOf(p.slice(0, -1)))}{/if}
            {#if unit === "edge"}{@render judgement(tip)}{/if}
          </button>
          {#if turnButton}
            <button type="button" {...asBranch(p)} {@attach lightsTurn(() => (branchTurnPaths(p) ?? [p]).map(pathKey))} title={labelTip}
                    class={[box, moveState(key, "", hereLook)]}>
              {@render judgement(labelTip)}
            </button>
            {@render litGroup(key, text ? GROUP_HOVER : ROUND_GROUP)}
          {/if}
          {@const link = fold?.link(p)}
          {#if link}
            <!-- The line ends here: its position's subtree is under another line (Openings, design 32, item 5) -->
            <button type="button" class="px-[0.2rem] py-px font-sans text-[0.9em] text-accent bg-transparent border-0 underline-offset-2 hover:underline"
                    onclick={() => visit(link.to)}>{link.text}</button>
          {/if}
        {:else if engine && step}
          {@render engineEdge(engine, p, step, k)}
        {/if}
      {/each}
    </div>
    {#if fold}
      <!-- The folds of the row's positions, under the row: a fold at its last position before that fork's lines -->
      {#each row.paths as p (pathKey(p))}
        {@const f = pathKey(p) in branches ? foldAt(p) : null}
        {#if f}{@render foldButton(p, f, row.depth)}{/if}
      {/each}
    {/if}
  {/each}
{/snippet}

<!-- A fold's chevron button (Openings, design 32, items 5 and 9): it says how many moves it holds and whether it is
     open, down when folded, up when open. Indented as a variation from the position, or at the list's left under a
     turn of the game's line (`depth` 0). -->
{#snippet foldButton(p: string[], f: { text: string; open: boolean }, depth: number)}
  <button type="button" aria-expanded={f.open} onclick={() => fold?.toggle(p, nextOf(p))}
          class="flex items-center gap-1 py-0.5 pr-2 font-sans text-sm text-left text-muted bg-transparent border-0 hover:text-ink"
          style:padding-left={depth ? `calc(${depth + 0.45}rem + 0.65rem)` : "0.5rem"}>
    <svg class={["flex-none size-[0.9em]", f.open && "rotate-180"]} viewBox="0 0 16 16" aria-hidden="true" fill="none"
         stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4" /></svg>
    {f.text}
  </button>
{/snippet}

<!-- By turn, the group that the pointer on the turn's label `key` lights (lightsTurn), in the pointer's style of the
     row's form (`look`): behind the row's content, one box for each line. It is absolutely placed, so its place among
     the row's elements does not matter: it goes with its label. -->
{#snippet litGroup(key: string, look: string)}
  {#if lit?.key === key}
    {#each lit.boxes as b, k (k)}
      <span class={["absolute -z-10 pointer-events-none rounded-md", look]} aria-hidden="true" data-lit
            style:left="{b.x}px" style:top="{b.y}px" style:width="{b.w}px" style:height="{b.h}px"></span>
    {/each}
  {/if}
{/snippet}

<!-- A variation edge's turn number, before the row's first edge and each turn's first: every turn has its number. Before
     a turn's second edge, the middle dot where the shapes or the glyphs ask for it (turnDots). -->
{#snippet turnMark(t: MoveNumber, k: number)}
  {#if k === 0 || t.first}<span class={["text-muted text-[0.9em]", k > 0 && "ml-1"]}>{turnText(t)}</span>
  {:else if turnDots}{@render turnDot()}{/if}
{/snippet}

<!-- The middle dot between a turn's two moves (turnDots), the notes' (GLYPH_SEPARATOR), muted as the turn numbers. -->
{#snippet turnDot()}<span class="text-muted text-[0.9em] leading-none" aria-hidden="true" data-turn-dot>{GLYPH_SEPARATOR.trim()}</span>{/snippet}

<!-- A variation edge without its notation: a pill along its direction, or a dot, in its mover's colour (the display
     setting). -->
{#snippet edgeShape(edge: G["move"] | null, player: Player, before?: G["position"])}
  {#if display.branchForm === "pills"}<Shape move={edge} {player} hollow={false} n={null} class="" {before} />
  {:else}<span class={["block w-[0.85em] h-[0.85em] rounded-full", SIDE_BG[player]]}></span>{/if}
{/snippet}

<!-- An edge of the engine's best line that the player has not played (engineBranch): after candidate 1's badge, as a
     variation's edge, a little faded, so that it reads as the engine's and the player's own edges as theirs. It is not
     kept, and follows the search. Pointing at it previews the line up to it on the board, and a click plays the line up
     to there as a variation (as the listed line's click does), which then shows here as the player's own. -->
{#snippet engineEdge(engine: EngineBranch, p: string[], step: EngineStep, k: number)}
  {@const e = engine.line[step.k]}
  {@const before = positionOf(p.slice(0, -1))} <!-- the position before the move, where the tree holds it -->
  {@const note = `${turnText(step.turn)} ${view.moveName(e)} · the engine's line · play it to here`}
  {@render turnMark(step.turn, k)}
  {#if display.branchForm === "text"}
    <button class={["mv px-[0.2rem] py-px bg-transparent border-0 whitespace-nowrap opacity-75 hover:opacity-100 hover:bg-panel-2", SIDE_TEXT[step.mover]]}
            onclick={() => playPath(p, "engine line played")}
            {...previews({ kind: "engine", start: engine.start, line: engine.line, k: step.k })} tabindex="-1" title={note}>{#if glyphs}<glyphs.Label played={glyphs.asPlayed(e, step.mover, before)} />{:else}{view.moveName(e)}{/if}</button>
  {:else}
    <button class={["mv flex p-[0.08em] bg-transparent border-0 rounded-full opacity-75 hover:opacity-100", ROUND_HOVER]}
            onclick={() => playPath(p, "engine line played")}
            {...previews({ kind: "engine", start: engine.start, line: engine.line, k: step.k })} tabindex="-1" title={note}>
      {@render edgeShape(e, step.mover, before)}
    </button>
  {/if}
{/snippet}

<!-- The engine's line under the table: the candidate's badge, then its edges. Pointing at an edge draws the line up to
     it on the board, and a click plays the line up to it as a variation. The edges already in the tree (the game's own
     moves or a variation's) show as such, since a click goes along them and the variation starts after them. A
     right-click or a long press on an edge opens the image's items for the line up to it (lineMenuImage). -->
{#snippet lineList()}
  <div class="flex-none h-[3.6em] mb-2 overflow-y-auto text-sm" role="group" aria-label="The engine's line"
       onpointerleave={byMouse(() => (listHover = null))}>
    {#if listLine}
      <div class={["flex flex-wrap items-center gap-y-0.5", display.branchForm === "text" ? "gap-x-1" : "gap-x-0.5"]}>
        {@render rankBadge(listRank, `The engine's line from candidate ${listRank}`, "mr-1")}
        {#each listLine as e, k (k)}
          {@const t = listTurns[k]}
          {@const player = view.lineMovers(position, k + 1)[k]}
          {@const name = view.lineNotation(e, listSteps?.[k])}
          {@const known = listKnown[k]}
          {@const where = known === "game" ? " · played in the game" : known === "branch" ? " · in a variation" : ""}
          {@const before = k === 0 ? position : listSteps?.[k - 1]} <!-- what the board shows before the move -->
          {#if display.branchForm === "text"}
            {#if k === 0 || t.first}<span class="text-muted text-[0.9em]">{turnText(t)}</span>{:else if turnDots}{@render turnDot()}{/if}
            <!-- A move played in the game or in a variation is underlined with dots. A glyph is a box of its own, which a
                 text's underline does not reach, so in glyphs the button's lower edge is dotted instead. -->
            <button class={["px-[0.2rem] py-px font-mono text-[0.95em] bg-transparent border-0 whitespace-nowrap", SIDE_TEXT[player],
                            known && !glyphs && "underline decoration-dotted underline-offset-3",
                            listHover !== null && k <= listHover ? "bg-panel-2" : "hover:bg-panel-2"]}
                    style:border-bottom={known && glyphs ? "1px dotted currentColor" : undefined}
                    onpointerenter={byMouse(() => (listHover = k))} onclick={() => play(k)} tabindex="-1" data-line-edge={k}
                    title="{name}{where} · play the line to here">{#if glyphs}<glyphs.Label played={glyphs.asPlayed(e, player, before, listSteps?.[k])} />{:else}{name}{/if}</button>
          {:else}
            {@const shade = listHover !== null && k <= listHover ? "" : "opacity-70 hover:opacity-100"}
            <!-- Between two turns a space, wider where a middle dot stands between a turn's two shapes (turnDots), so
                 that a turn's two shapes stay together. -->
            {#if k > 0}{#if t.first}<span class={turnDots ? "w-2" : "w-1"}></span>{:else if turnDots}{@render turnDot()}{/if}{/if}
            <button class="flex p-0 bg-transparent border-0 rounded-full" onpointerenter={byMouse(() => (listHover = k))} onclick={() => play(k)}
                    tabindex="-1" data-line-edge={k} title="{turnText(t)} {name}{where} · play the line to here">
              {#if display.branchForm === "pills"}<Shape move={e} {player} hollow={!!known} n={k + 1} class={shade} {before} />
              {:else}{@render edgeCircle(k + 1, player, !!known, shade)}{/if}
            </button>
          {/if}
        {/each}
      </div>
    {:else if listCandidate}
      <p class="italic text-muted">Too few visits to show the engine's line from candidate {listRank}.</p>
    {/if}
  </div>
{/snippet}

<!-- The area map's switch and its legend (design 30), which the game's board places in its margin (Enclosure's: its
     empty margin above its top row). The switch: off or one of the three styles, one click for each, on both pages. Its
     buttons take no focus from the page, whose keys step through the game. The legend, in one line: what the map shows,
     the position that the map is from while a line or a preview shows (mapPlace), and in the change and difference
     styles each mark's look. The point under the pointer shows its numbers there in its place. A text too long for the
     width ends in an ellipsis. -->
{#snippet mapControls()}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div role="radiogroup" aria-label="Area map style" tabindex="-1" onmousedown={e => e.preventDefault()}
       class="map-switch flex flex-none h-4/5 max-h-6 p-px gap-px rounded border border-line bg-panel-2 pointer-events-auto">
    {#each MAP_SWITCH as value (value)}
      {@const on = value === mapChoice}
      {@const name = value === "off" ? "Area map off" : MAP_STYLE_NAME[value]}
      <button role="radio" aria-checked={on} aria-label={name} title={name} tabindex={on ? 0 : -1}
              class={["h-full aspect-square p-0.5 border-0 rounded-sm", on ? "bg-accent text-on-accent" : "bg-transparent text-muted hover:text-ink"]}
              onclick={() => setMap(value)}>
        <svg class="size-full" viewBox="0 0 1 1" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="0.1" stroke-linecap="round">
          {#if value === "off"}
            <circle cx="0.5" cy="0.5" r="0.32" /><path d="M0.27 0.73L0.73 0.27" />
          {:else if value === "ownership"}
            <rect x="0.15" y="0.15" width="0.7" height="0.7" rx="0.08" /><path d="M0.15 0.15H0.85L0.15 0.85Z" fill="currentColor" stroke="none" />
          {:else if value === "change"}
            {#each [0.3, 0.7] as x (x)}{#each [0.3, 0.7] as y (y)}<circle cx={x} cy={y} r="0.1" fill="currentColor" stroke="none" />{/each}{/each}
          {:else}
            <path d="M0.5 0.12V0.48M0.32 0.3H0.68M0.32 0.75H0.68" />
          {/if}
        </svg>
      </button>
    {/each}
  </div>
  {#if view.walls}
    <!-- The weak walls' switch, beside the area map's: on or off. Its icon: a wall between two nodes, with a crack. -->
    <button aria-pressed={wallsOn} aria-label={view.walls.name} title="{view.walls.name} (w)" tabindex="-1" onmousedown={e => e.preventDefault()}
            class={["flex-none h-4/5 max-h-6 aspect-square p-0.5 rounded border border-line pointer-events-auto",
                    wallsOn ? "bg-accent text-on-accent" : "bg-panel-2 text-muted hover:text-ink"]}
            onclick={() => setWalls(!wallsOn)}>
      <svg class="size-full" viewBox="0 0 1 1" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="0.1" stroke-linecap="round">
        <path d="M0.12 0.5H0.4L0.46 0.36L0.54 0.64L0.6 0.5H0.88" />
        <circle cx="0.12" cy="0.5" r="0.09" fill="currentColor" stroke="none" />
        <circle cx="0.88" cy="0.5" r="0.09" fill="currentColor" stroke="none" />
      </svg>
    </button>
  {/if}
  <!-- The note stays on one line (design 30, item 9). Where the board is narrower than the note, as in a window 360 pixels
       wide, the note ends with an ellipsis, with its full text as its title, as the engine header's line does. The weak
       walls' notes fit there with no ellipsis (design 30, "The weak walls: a prototype"). -->
  {#if marginNote}
    <span class={["min-w-0 px-1.5 py-px rounded bg-panel-2 text-xs text-muted truncate", marginNote.busy && "bar-glider"]}
          role="status" title={marginNote.text}>{marginNote.text}</span>
  {/if}
  {#if shownWalls && view.walls && !marginNote && (wallReading || !shownMap)}
    <!-- The weak walls' legend, or the reading of the point under the pointer, while no note shows. With the area map,
         the map's legend shows, and the walls' reading takes its place under the pointer. -->
    <div class="map-legend flex flex-1 min-w-0 justify-center items-center gap-1 pr-1 text-xs text-muted whitespace-nowrap overflow-hidden" aria-label={view.walls.name}>
      <span class="min-w-0 truncate">{wallReading ?? view.walls.legend(shownWalls)}</span>
    </div>
  {:else if shownMap && !wallNoteShown}
    <div class="map-legend flex flex-1 min-w-0 justify-center items-center gap-3 pr-1 text-xs text-muted whitespace-nowrap overflow-hidden" aria-label="Area map">
      {#if mapReading}
        <!-- Too long for the board's width, it keeps its start (the point and its value) and ends in an ellipsis.
             The pixel at each end is room for the letters' soft edges, which the clip would cut -->
        <span class="min-w-0 -mx-px px-px truncate">{mapReading}</span>
      {:else}
        <span class="min-w-0 truncate">{mapLegend.lead}</span>
        {#each mapLegend.marks as m (m.kind)}
          <span class="inline-flex flex-none items-center gap-1">
            <svg class="size-3" viewBox="0 0 1 1" aria-hidden="true">
              {#if m.kind === "close"}
                {#each [0.25, 0.75] as x (x)}{#each [0.25, 0.75] as y (y)}<circle cx={x} cy={y} r="0.11" fill="currentColor" />{/each}{/each}
              {:else if m.kind === "lose"}
                {#each [-0.4, 0, 0.4, 0.8] as d (d)}<line x1={d} y1="1" x2={d + 1} y2="0" stroke="currentColor" stroke-width="0.1" />{/each}
              {:else}
                <path d={m.kind === "fall" ? "M0.15 0.5H0.85" : "M0.5 0.15V0.85M0.15 0.5H0.85"} stroke-width="0.16" stroke-linecap="round"
                      style:stroke={signInk(m.kind)} />
              {/if}
            </svg>{m.text}
          </span>
        {/each}
      {/if}
    </div>
  {/if}
{/snippet}

<!-- The display settings, grouped by where they show (Lichess groups its analysis settings so: Board, Move list), each
     with a line that says what it does. On and off is a switch, a choice of two is a pair of buttons (Bits UI's Switch
     and RadioGroup: their roles, focus and keys). -->
{#snippet settingsPanel()}
  <div id="display-settings" role="region" aria-label="Display settings" class="flex flex-col flex-1 min-h-0" {@attach intoView}>
    <div class="flex items-center justify-between mb-1">
      <h2 class="font-semibold">Display settings</h2>
      <button class="px-2 py-0.5 text-sm" onclick={() => (settingsOpen = false)}>Done</button>
    </div>
    <div class="flex-1 min-h-0 overflow-y-auto pr-1">
      <!-- A game with its own numbers judges each move: it has no choice of the unit. -->
      {#if !board || !view.numbers}<h3 class={SETTINGS_HEAD}>{board ? "Quality labels" : "Review"}</h3>{/if}
      {#if !view.numbers}
        {@render choice(board ? "Quality labels by" : "Review by", board ? `Each turn as a whole, or each ${view.words.move}: the quality labels and the move list's numbers. A turn's note also gives each ${view.words.move}'s loss in the ${scoreKind}.`
          : `Each turn as a whole, or each ${view.words.move}: the quality labels, the move list's numbers, the counts and the chart. A turn's note also gives each ${view.words.move}'s loss in the ${scoreKind}.`,
          [["turn", "Turn"], ["edge", view.words.Move]], () => display.judge, v => (display.judge = v as Unit))}
      {/if}
      {#if !board}<!-- the board's labels are the moves asked for, on both sides -->
        {@render choice("Review for", "Both players, or one: the quality labels, numbers, notes and the engine's lines of that player's moves. The counts keep both.",
          [["both", "Both"], ["blue", sideName[0]], ["red", sideName[1]]], () => display.reviewFor, v => (display.reviewFor = v as Display["reviewFor"]))}
      {/if}
      <h3 class={SETTINGS_HEAD}>Board</h3>
      {@render choice("Win chance", "A bar above the board, or a gauge beside it.",
        [["bar", "Top horizontal bar"], ["gauge", "Side vertical gauge"]], () => display.win, v => (display.win = v as "bar" | "gauge"))}
      {@render toggle("Candidates", "The engine's choices on the board, with their ranks.",
        () => display.layers.candidates, v => (display.layers.candidates = v))}
      {@render toggle("Quality labels", "Move quality badges on the turn just played.",
        () => display.layers.marks, v => (display.layers.marks = v))}
      {#each view.layers.filter(l => !l.afterMap) as l (l.key)}{@render layer(l)}{/each}
      {#if view.map}
        {@const map = view.map}
        {@render toggle("Area map", map.help, () => display.areaMap[mapPage], v => (display.areaMap[mapPage] = v))}
        {@render choice("Area map style", map.styleHelp,
          Object.entries(MAP_STYLE_NAME), () => display.mapStyle, v => (display.mapStyle = v as MapStyle))}
        <div class="flex items-center justify-between gap-3 py-1.5">
          <div class="min-w-0">
            <label for="setting-map-min" class="text-sm font-medium">Smallest value marked</label>
            <p class="text-xs text-muted">{MAP_STYLE_NAME[display.mapStyle]}: from 0 to 1. At 0, the map marks every {map.point} that has a value. Hold the pointer over a {map.point} to see its numbers.</p>
          </div>
          <span class="text-sm tabular-nums">{valueText(display.mapMin[display.mapStyle])}</span>
          <input id="setting-map-min" type="range" min="0" max="100" step="5" value={display.mapMin[display.mapStyle]}
                 oninput={e => (display.mapMin[display.mapStyle] = e.currentTarget.valueAsNumber)}
                 class="w-28 flex-none accent-(--accent)" />
        </div>
      {/if}
      {#if view.walls}
        {@render toggle(view.walls.name, view.walls.help, () => wallsOn, setWalls)}
      {/if}
      {#each view.layers.filter(l => l.afterMap) as l (l.key)}{@render layer(l)}{/each}
      {@render choice("Lines on the board", `The engine's line and a variation's preview: one ${view.words.move} at a time, or all at once.`,
        [["animated", "Animated"], ["static", "Static"]], () => (display.lineSteps ? "animated" : "static"),
        v => (display.lineSteps = v === "animated"))}
      <h3 class={SETTINGS_HEAD}>Move list</h3>
      {@render choice("Quality labels", "Each quality label as a badge, as in the report and on the board, or as its quality mark in the badge's colour.",
        [["badges", "Badges"], ["text", "Text"]], () => display.marks, v => (display.marks = v as Display["marks"]))}
      {#if view.glyphs}
        {@render choice("Move notation", view.glyphs.help, [["glyphs", "Glyphs"], ["text", "Text"]],
          () => (display.notation === "text" ? "text" : "glyphs"), v => (display.notation = v as "glyphs" | "text"))}
      {/if}
      <!-- Only where the move list can show a book move: the game has a book opening, so none where the site has no
           book, where it did not load, on the board, or at a komi (GameAnalysis.takesBook) -->
      {#if opening}
        {@render choice("Book moves", "Each book move's quality label in brown, or an open book in the quality label's colour.",
          [["label", "Brown"], ["book", "Book"]], () => display.bookMoves, v => (display.bookMoves = v as Display["bookMoves"]))}
      {/if}
      {@render toggle("Notes on the key moves", "A line under each Great, Mistake and Blunder.",
        () => display.notes, v => (display.notes = v))}
      {@render toggle("Preview played moves", "Pointing at a move of the game shows the position after it on the board.",
        () => display.previewMoves, v => (display.previewMoves = v))}
      {@render toggle("Preview variations", "Pointing at a variation's move draws its line on the board, from where it leaves the main line, as the engine's line.",
        () => display.previewBranches, v => (display.previewBranches = v))}
      {@render choice("Variations and lines", view.shape.help,
        [["pills", view.shape.name], ["dots", "Dots"], ["text", "Notation"]], () => display.branchForm,
        v => (display.branchForm = v as Display["branchForm"]))}
      {#if view.sounds}{@const Sounds = view.sounds.Settings}<Sounds sound={display.sound} moveSound={display.moveSound} volume={display.volume} move={view.words.move} set={v => Object.assign(display, v)} />{/if}
      <h3 class={SETTINGS_HEAD}>Keyboard</h3>
      <div class="flex items-start justify-between gap-3 py-1.5">
        <div class="min-w-0">
          <p class="text-sm font-medium">Keys and clicks</p>
          <p class="text-xs text-muted">The keys for moving through the game and its variations, and what the clicks do.{view.map ? " The key t shows or hides the area map, and Shift + t goes to its next style." : ""} The key x shows or hides the threat.{book?.ready ? " The key o shows the book's moves or the engine's candidates." : ""}</p>
        </div>
        <button class="flex-none px-2 py-0.5 text-sm" onclick={() => (keysOpen = true)}>Show <kbd class="kbd">?</kbd></button>
      </div>
      {#if !board}<!-- the board has no chart -->
        <h3 class={SETTINGS_HEAD}>Advantage chart</h3>
        {@render toggle(chartLines.score.setting, chartLines.score.help,
          () => display.scoreLine, v => (display.scoreLine = v))}
        {#if chartLines.second}
          {@render toggle(chartLines.second.setting, chartLines.second.help, () => display.areaLine, v => (display.areaLine = v))}
        {/if}
      {/if}
    </div>
  </div>
{/snippet}

<!-- The engine's settings (design 09), grouped by what they search: the position on screen, the game's review, and the
     engine itself. Each has one short line of help. A value in steps is a slider, as in Lichess's engine settings. -->
{#snippet engineSettingsPanel(e: EngineSettings, set: (change: Partial<EngineSettings>) => void)}
  <div id="engine-settings" role="region" aria-label="Engine settings" class="flex flex-col flex-1 min-h-0">
    <h2 class="font-semibold mb-1">Engine settings</h2>
    <div class="flex-1 min-h-0 overflow-y-auto pr-1">
      {#if ownSettings}
        <!-- A game's network off the menu (an earlier one, which the site still ships): the Network setting has none
             chosen, so the note names it. -->
        <p class="mb-1.5 text-xs text-muted">{#if ownSettings === "mark"}This game keeps the network and depth per move of
          its last review, so that the review opens as the engine made it. A change of the depth here applies to this game
          only.
          {:else if ownSettings === "analysis_file"}This board came from an analysis file. It keeps its own network,
          {view.networks.name(e.network)}. At first this is the file's network, so that the file's results show at once.
          A network chosen here applies to this board only.
          {:else}This game came with a network and depth per move, from a review file or a shared link. It keeps them, so
          that its review stays the one it came with. A change of them here applies to this game only.{/if}
          {#if !view.networks.offered.some(n => n.id === e.network)}Its network, {view.networks.name(e.network)}, is an earlier one, and the Network setting
            does not offer it. Choose a network there to {board ? "search the board" : "review the game"} again with it.{/if}</p>
      {/if}
      <h3 class={SETTINGS_HEAD}>Position on screen</h3>
      {@render visitsSteps("Depth", board ? "How far to search it." : "How far to search it. Deeper than the review, it also updates the review there: the quality labels and the report.",
        DEPTHS, () => e.visits, v => set({ visits: v }))}
      {@render steps("Time limit", "Stop sooner if this runs out.", TIME_LIMITS.length, () => TIME_LIMITS.indexOf(e.seconds),
        k => set({ seconds: TIME_LIMITS[k] }), k => (TIME_LIMITS[k] === null ? "None" : `${TIME_LIMITS[k]} s`))}
      <!-- On the board, the review's depth sets only how deep "Evaluate quality" searches (design 21). -->
      <h3 class={SETTINGS_HEAD}>{board ? "Evaluate quality" : "Game review"}</h3>
      {@render choice(board ? "Depth" : "Depth per move",
        `${board ? "How far it searches the positions before and after the move. " : ""}Lite: ${REVIEW_PRESETS.lite} visits. Standard: ${REVIEW_PRESETS.standard.toLocaleString("en")}, surer quality labels in twice the time.`,
        [["lite", "Lite"], ["standard", "Standard"], ["custom", "Custom"]], () => e.review, v => set({ review: v as ReviewDepth }))}
      {#if e.review === "custom"}
        {@render visitsSteps("Custom", "", CUSTOM_REVIEW, () => e.customReview, v => set({ customReview: v }))}
      {/if}
      <h3 class={SETTINGS_HEAD}>Engine</h3>
      {@render choice("Network", view.networks.help(!!board),
        view.networks.offered.map(n => [n.id, networkLabel(n.id)]), () => e.network, v => set({ network: v }))}
      {@render steps("Workers", "Positions searched at the same time. Each worker uses more of your computer's memory. Use only as many workers as your computer's memory can hold.", maxWorkers(),
        () => e.workers - 1, k => set({ workers: k + 1 }), k => `${k + 1} of ${maxWorkers()}`)}
      <!-- The GPU, where the site offers it (design 15): its control comes with the page's `gpu`. -->
      {#if gpu}
        {@render choice("GPU", `Many positions at once on the graphics card, with the workers. Auto tests it on first use, and keeps it where it is faster than a worker. Its first use downloads ${gpu.downloadMB} MB. While it searches, it uses more memory, as the workers do.`,
          [["auto", "Auto"], ["on", "On"], ["off", "Off"]], () => e.gpu, v => set({ gpu: v as GpuMode }))}
      {/if}
      {#if gpu && gpuStatusText(gpu.status)}
        <p class="-mt-1 mb-1 text-xs text-muted" aria-live="polite">{gpuStatusText(gpu.status)}</p>
      {/if}
      <!-- Done after the last setting, away from the gear that opened it (the display settings' Done is at their top,
           away from their ☰). -->
      <div class="flex justify-end mt-2 mb-1">
        <button class="px-2 py-0.5 text-sm" onclick={() => (engineOpen = false)}>Done</button>
      </div>
    </div>
  </div>
{/snippet}

<!-- A value in steps: its name and value, what it does, and a slider over the steps (Lichess's engine settings). The
     value shows as the slider moves, and the setting changes when it is let go. -->
{#snippet steps(label: string, help: string, count: number, get: () => number, set: (k: number) => void, text: (k: number) => string)}
  {@const id = settingId(label)}
  {@const k = drafts[id] ?? get()}
  <div class="py-1.5">
    <div class="flex items-baseline justify-between gap-3">
      <label for={id} class="text-sm font-medium">{label}</label>
      <span class="text-sm tabular-nums">{text(k)}</span>
    </div>
    {#if help}<p class="text-xs text-muted">{help}</p>{/if}
    <input {id} type="range" min="0" max={count - 1} step="1" value={k} aria-valuetext={text(k)}
           oninput={ev => (drafts[id] = +ev.currentTarget.value)}
           onchange={ev => { set(+ev.currentTarget.value); delete drafts[id]; }}
           class="w-full mt-1 accent-(--accent)" />
  </div>
{/snippet}

<!-- A number of visits: a slider over doublings, and a box that takes any whole number in their range. The slider shows
     the doubling nearest a typed number. The setting changes when the slider is let go or the box is left. -->
{#snippet visitsSteps(label: string, help: string, steps: number[], get: () => number, set: (visits: number) => void)}
  {@const id = settingId(label)}
  {@const k = drafts[id] ?? nearestStep(steps, get())}
  {@const visits = drafts[id] === undefined ? get() : steps[k]}
  <div class="py-1.5">
    <div class="flex items-center justify-between gap-3">
      <label for="{id}-visits" class="text-sm font-medium">{label}</label>
      <span class="text-sm">
        <input id="{id}-visits" type="number" min={steps[0]} max={steps.at(-1)} step="1" value={visits}
               class="w-[4.5rem] text-right tabular-nums"
               onchange={ev => {
                 const t = ev.currentTarget, v = t.valueAsNumber;
                 const kept = Number.isFinite(v) ? Math.min(steps.at(-1)!, Math.max(steps[0], Math.round(v))) : get();
                 t.value = String(kept);
                 set(kept);
               }} />
        visits
      </span>
    </div>
    {#if help}<p class="text-xs text-muted">{help}</p>{/if}
    <input {id} type="range" min="0" max={steps.length - 1} step="1" value={k} aria-label={label}
           aria-valuetext={`${visits.toLocaleString("en")} visits`}
           oninput={ev => (drafts[id] = +ev.currentTarget.value)}
           onchange={ev => { set(steps[+ev.currentTarget.value]); delete drafts[id]; }}
           class="w-full mt-1 accent-(--accent)" />
  </div>
{/snippet}

<!-- A line of the Advantage chart that the reader can show or hide, in the chart's legend: its box, its colour, its name. -->
{#snippet lineBox(name: string, swatch: string, tint: string, get: () => boolean, set: (v: boolean) => void)}
  <label class="inline-flex items-center gap-1 select-none">
    <input type="checkbox" class="size-3 m-0 flex-none cursor-pointer {tint}" checked={get()} onchange={e => set(e.currentTarget.checked)} />
    <span class="inline-block w-[1.2em] h-0.5 {swatch}"></span> {name}
  </label>
{/snippet}

<!-- A layer of the game's own board (the game's `layers`): on or off. -->
{#snippet layer(l: LayerSetting)}
  {@const layers = display.layers as Record<string, boolean>}
  {@render toggle(l.label, l.help, () => layers[l.key], v => (layers[l.key] = v))}
{/snippet}

<!-- A setting that is on or off: its name and what it does, and a switch at the right. -->
{#snippet toggle(label: string, help: string, get: () => boolean, set: (v: boolean) => void)}<SettingToggle {label} {help} {get} {set} />{/snippet}

<!-- A choice of a few: its name and what it does, then the options side by side. -->
{#snippet choice(label: string, help: string, options: [string, string][], get: () => string, set: (v: string) => void)}<SettingChoice {label} {help} {options} {get} {set} />{/snippet}

<!-- The review's skeleton (Nielsen Norman Group's skeleton screen), while the engine's rules read the game: the layout
     of the review below, with its columns, the board and the charts at their sizes, and grey bars for the text. The
     review then takes its place, part for part. `parts`: the game's empty board and second number (SkeletonParts).
     `three`: the summary's own column (WIDE). `gauge`: the win chance as a gauge (the display settings). `players`:
     their names. `board`: the Analysis board's form, with no chart, its sides for names, and its own line while the
     engine's rules set the board up (design 21). -->
{#snippet reviewSkeleton(parts: SkeletonParts, three: boolean, gauge: boolean, players: { blue: string; red: string }, board: boolean)}
  <main class={["review select-none", three && "wide", board && "board-form", gauge && "gauge-mode", parts.box && "fill", stripRoom(gauge)]} aria-busy="true"
        style:--fill-h={parts.box?.oneColumn}>
    {#if three}
      <aside class="summary-col {PANEL} flex flex-col overflow-hidden">
        {@render skeletonHead()}
        {#each [90, 70, 80] as w (w)}<div class="h-3 mb-2.5 {BONE}" style:width="{w}%"></div>{/each}
        <div class="h-5 mt-3 mb-4 w-3/4 {BONE}"></div>
        {#each Array(8) as _, k (k)}<div class="h-4 mb-2.5 {BONE}"></div>{/each}
      </aside>
    {/if}
    <section class="board-col">
      <div class={["mb-2 ml-(--gauge-w)", stripBox(gauge)]} data-strip {@attach fitStrip}>
        <PlayerRow {gauge} label="Players and scores">
          {#snippet blue()}<PlayerCardSkeleton player={0} name={players.blue} tag={board ? null : (parts.players ?? PLAYER_NAME)[0]} word={parts.score?.word} cardNames={parts.cardNames} second={parts.opens?.cards[0] ?? parts.second?.card?.widest ?? parts.second?.word} />{/snippet}
          {#snippet red()}<PlayerCardSkeleton player={1} name={players.red} tag={board ? null : (parts.players ?? PLAYER_NAME)[1]} word={parts.score?.word} cardNames={parts.cardNames} second={parts.opens?.cards[1] ?? parts.second?.card?.widest ?? parts.second?.word} komi={parts.opens?.komi} />{/snippet}
          {#snippet bar()}<div class="h-[1.15rem] {BONE}"></div>{/snippet}
        </PlayerRow>
      </div>
      <div class="flex">
        {#if gauge}<div class="flex-none self-stretch w-4 mr-1.5 {BONE}"></div>{/if}
        <!-- The empty board: its colour, and the game's empty grid, where the board draws it. -->
        <div class={["board-wrap relative rounded overflow-hidden bg-board", !parts.box && "aspect-square"]}><parts.EmptyBoard /></div>
      </div>
      {#if !board}
        <div class="chart-area flex flex-col ml-(--gauge-w)">
          <div class="h-3 w-48 mb-1.5 {BONE}"></div>
          <div class="flex-1 {BONE}"></div>
        </div>
      {/if}
    </section>
    <section class="side {PANEL} flex flex-col overflow-hidden">
      {#if board}<p class="mb-2 text-xs text-muted truncate" role="status">Setting up the board with the engine's rules…</p>
      {:else if !three}{@render skeletonHead()}{/if}
      <div class="h-5 mb-2 {BONE}"></div>
      <div class="h-3 mb-3 w-2/3 {BONE}"></div>
      {#each Array(5) as _, k (k)}<div class="h-5 mb-1.5 {BONE}"></div>{/each}
      <div class="movelist flex-1 min-h-0 mt-2 pt-3 border-t border-line overflow-hidden">
        {#each Array(24) as _, k (k)}<div class="h-4 mb-3 {BONE}" style:width="{k % 3 === 2 ? 55 : 85}%"></div>{/each}
      </div>
      <!-- The step bar, where the review's is: on a phone, fixed to the bottom of the window (StepBar). -->
      <div class="step-dock mt-1.5 pt-1.5 border-t border-line">
        <div class="h-3 mb-2 w-1/2 {BONE}"></div>
        <div class="h-7 {BONE}"></div>
      </div>
    </section>
  </main>
{/snippet}

<!-- The skeleton's head: the review's progress slot, empty, and what the page does. -->
{#snippet skeletonHead()}
  <div class="mb-2.5 h-[2.75rem]">
    <div class="h-1.5 rounded-[3px] bg-panel-2"></div>
    <p class="mt-1 text-xs text-muted truncate" role="status">Reading the game with the engine's rules…</p>
  </div>
{/snippet}

<!-- The page's text is a tool's, not a document's: it takes no selection, so the pointer stays an arrow over it. An
     engine error can be selected, to be copied. -->
<main class={["review select-none", threeCols && "wide", board && "board-form", display.win === "gauge" && "gauge-mode", view.box && "fill",
              stripRoom(display.win === "gauge")]}
      style:--fill-h={view.box?.oneColumn}>
  {#if linesOver}
    <div class="lines-over flex flex-col gap-2 max-w-[1100px] select-text" {@attach lines => linesRoom(lines, () => untrack(measureSide))}>{@render linesOver()}</div>
  {/if}
  {#if threeCols}
    <aside class="summary-col {PANEL} flex flex-col overflow-y-auto" style:--side-h={sideHeight}>
      {@render panelHead()}
      {@render highlights()}
    </aside>
  {/if}

  <section class="board-col" bind:this={boardCol}>
    <!-- The players face each other left and right, as they start: Blue at A10-D10, Red at Q10-T10. The win-chance bar
         is between them. With the gauge, the row keeps the players, and starts after the gauge, at the board's edge. -->
    <div class={["mb-2 ml-(--gauge-w)", stripBox(display.win === "gauge")]} data-strip {@attach fitStrip}>
    <PlayerRow gauge={display.win === "gauge"} label={display.win === "bar" ? "Players, scores and win chance" : "Players and scores"}>
      {#snippet blue()}{@render player(0)}{/snippet}
      {#snippet red()}{@render player(1)}{/snippet}
      {#snippet bar()}
        <ShareBar share={parts ? parts.blue : blueWin} draw={parts?.draw} labels={partsText ? [partsText.blue, partsText.red, partsText.draw]
                  : [chancePct(blueWin), chancePct(1 - blueWin)]} short={partsWhole && [partsWhole.blue, partsWhole.red, partsWhole.draw]}
                  empty="not analyzed yet" emptyShort="not analyzed" title="Win chance from the engine's search" note={partsNote} />
      {/snippet}
    </PlayerRow>
    </div>
    <div class="flex">
      {#if display.win === "gauge"}
        <ShareBar upright share={parts ? parts.blue : blueWin} draw={parts?.draw}
                  labels={partsText ? [partsText.blue, partsText.red, partsText.draw] : [chancePct(blueWin), chancePct(1 - blueWin)]}
                  title={Number.isNaN(blueWin) ? "Win chance: not analyzed yet" : parts ? "Win chance from the engine's search"
                    : `${sideName[0]}'s win chance ${chancePct(blueWin)}`} note={partsNote} />
      {/if}
      <div class="board-wrap relative rounded overflow-hidden" bind:this={boardWrap}>
        <!-- The game's board (the game's `Board`). While a variation's preview shows, the board is at the row's start,
             with the row as its line; while a played move's shows, at the position after it. Nothing of the position on
             screen: no candidates, labels or own moves. -->
        <view.Board
          position={branchPreview?.from ?? movePreview?.position ?? position}
          last={branchPreview ? null : movePreview ? movePreview.move : lastPlayed ?? null}
          earlier={branchPreview ? [] : earlierOf(movePreview ? mainNames.slice(0, movePreview.index + 1) : path)}
          candidates={previewing ? [] : numbers.candidates}
          pointed={previewing ? null : numbers.pointed}
          line={branchPreview ? previewLine : movePreview ? null : drawnLine}
          wholeLine={branchPreview ? branchPreview.edges : movePreview ? null : line}
          lineShape={!previewing && threatShown ? "triangle" : "circle"}
          oncandidateclick={numbers.click}
          oncandidatedblclick={numbers.dblclick}
          {input}
          inputOn={!!input.rules && (!previewing || !!underLine)}
          {underLine}
          preview={line || previewing ? null : hover ?? (picked ? view.parseMove(picked.at(-1)!) : null)}
          previewPlayer={mover}
          marks={previewing ? [] : marks}
          ghost={previewing ? [] : learn?.ghost}
          ring={!previewing && learn?.marksBest ? hintPlace?.place : null}
          layers={display.layers}
          areaMap={shownMap}
          areaOf={shownMap ? shownOwnership ?? null : null}
          walls={shownWalls}
          onpointat={p => (mapPoint = p)}
          oncandidate={numbers.point}
          notes={previewing ? [] : notesAt[here] ?? []}
          onnotes={previewing ? undefined : n => { if (n.length > (notesAt[here]?.length ?? 0)) used("note drawn"); notesAt[here] = n; }}
          mapControls={view.map ? mapControls : undefined}
        />
      </div>
    </div>
    {#if !board}<div class="chart-area flex flex-col ml-(--gauge-w)">{@render charts()}</div>{/if}
  </section>

  <section class="side {PANEL} flex flex-col" style:--side-h={sideHeight}>
    {#if !threeCols}
      {@render panelHead()}
    {/if}
    {#if settingsOpen}
      {@render settingsPanel()}
    {:else}
    <!-- The position's engine header, as Lichess's engine box: a line with the engine's switch (the l key too), the
         search's progress and visits, and the engine settings' gear, and under it the values, across the column. -->
    <div class="mb-1.5">
      <div class="flex items-center gap-2">
        {#if engine && onengine && snapshot}
          <!-- A review snapshot searches nothing (design 20): its switch shows off and does not move, and a click on it lights the
               bar that says why (nudge). A disabled switch takes no click, so its wrapper does; the e and l keys do the same. -->
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <span class="flex-none inline-flex cursor-not-allowed" onclick={nudge}>
            <Switch.Root checked={false} disabled aria-label="Engine" title="Engine off: this is a review snapshot"
                         class={[SWITCH, "pointer-events-none opacity-60"]}>
              <Switch.Thumb class={SWITCH_THUMB} />
            </Switch.Root>
          </span>
        {:else if engine && onengine}
          {@const set = onengine}
          <Switch.Root checked={engine.on} onCheckedChange={v => set({ on: v })} aria-label="Engine" title="Engine on or off"
                       class={SWITCH}>
            <Switch.Thumb class={SWITCH_THUMB} />
          </Switch.Root>
        {/if}
        <div class={["flex-1 h-[3px] rounded-sm overflow-hidden bg-panel-2", searching && "bar-glider"]} role="progressbar"
             aria-label={threatOn ? "The threat's search" : "This position's search"} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(100 * (searched ?? 0))}>
          {#if searched !== null}<div class="h-full bg-accent transition-[width] duration-200" style="width: {100 * searched}%"></div>{/if}
        </div>
        <!-- The words and the visits are two elements: the visits that replace the words are new, and move nothing. Each
             stays on one line, and where the column is narrower than the line (360 pixels, a wide font), it ends with an
             ellipsis, with its full text as its title: the buttons after it stay in the column. -->
        {#if waitsForNetwork}<span class="min-w-0 text-xs text-muted truncate" title={NETWORK_LOADS}>{NETWORK_LOADS}</span>
        {:else if shownSearch}
          {@const line = visitsText({ visits: shownSearch.visits, budget: deepVisits, goesOn: searchGoesOn, timedOut })}
          <span class="min-w-0 text-xs text-muted tabular-nums truncate" title={line}>{line}</span>
        {/if}
        <!-- The threat's switch (Lichess's "Show threat" in its engine box, the key x), before the gear. A review snapshot shows a
             threat only where the store has it: the switch's note says why. -->
        {#if game}
          <button class="flex-none px-1.5 py-0 aria-pressed:border-accent aria-pressed:text-accent" aria-pressed={threatOn}
                  aria-label="Show threat" title={threatTitle} disabled={hidden}
                  onclick={toggleThreat}>
            <svg class="inline-block size-[1em] align-[-0.125em]" viewBox="0 0 1 1" aria-hidden="true" fill="none" stroke="currentColor"
                 stroke-width="0.09" stroke-linecap="round">
              <circle cx="0.5" cy="0.5" r="0.3" /><path d="M0.5 0.05V0.32M0.5 0.68V0.95M0.05 0.5H0.32M0.68 0.5H0.95" />
            </svg>
          </button>
        {/if}
        {#if engine && onengine}
          <button class="flex-none px-1.5 py-0 aria-expanded:border-accent aria-expanded:text-accent" aria-label="Engine settings"
                  title="Engine settings" aria-expanded={engineOpen} aria-controls="engine-settings"
                  onclick={() => (engineOpen = !engineOpen)}>⚙</button>
        {/if}
      </div>
      <p class="mt-1 text-xs text-muted tabular-nums">
        {#if threatOn}
          <!-- The threat's values: the position after the pass, as Lichess's engine box shows its threat's evaluation. -->
          {#if (view.noLead ? threat?.margin : threat?.lead) !== undefined}
            If {sideName[mover]} {passWords.side}: margin
            <strong class="text-ink">{sideText(threat!.margin!, 0, "0")} ± {Math.round(threat!.spread!)}</strong>{afterMargin(threat)}
          {:else}If {sideName[mover]} {passWords.side}: not analyzed yet{/if}
        {:else if (view.noLead ? analysis?.margin : analysis?.lead) !== undefined}
          <!-- Who is ahead, with the side named, as everywhere on the page. A game whose engine gives no lead shows the
               margin alone. -->
          Expected final margin
          <strong class="text-ink">{sideText(analysis!.margin!, 0, "0")} ± {Math.round(analysis!.spread!)}</strong>{afterMargin(analysis)}
        {:else if valuedOver}
          {position.result ? "Result" : "Final margin"} <strong class="text-ink">{resultSide(resultAt(position), "0")}</strong>
        {:else}{engineNote ?? "Not analyzed yet"}{/if}
      </p>
      {#if !engineOpen && threatOn}
        <!-- With the threat on, the third row gives what the pass costs, in the units of a move's loss (design 10), or
             why no threat shows. -->
        <p class={["h-4 mt-1 text-xs text-muted tabular-nums truncate", threatNote?.busy && "bar-glider"]} role="status"
           title={threatNote?.title}>{threatNote?.text ?? ""}</p>
      {:else if !engineOpen}
        <!-- The position's difficulty (design 14), in one row: a hard position's ◆, in a slot as wide as the move list's,
             the network's likely edges, and the complexity as a loss, as the notes write losses. The likely edges are a
             meter, as Maia's Blunder Meter shows a human's likely moves: the prior of the searched edges by the group of
             their loss, in the labels' colours. The rest of the bar, the panel's grey, is the prior of the edges the
             search did not visit. The number has the width of the longest (−99.9%), so that the meter keeps its width
             from one position to the next. Until the search gives the position's edges, the row keeps its height (an
             empty slot, the grey bar, no number): the table under it does not move. The engine settings cover it: it
             says nothing about them. -->
        <div class="flex items-center gap-1.5 h-4 mt-1 text-xs text-muted tabular-nums" role={difficultyNote ? "img" : undefined}
             aria-label={difficultyNote} aria-hidden={!difficultyNote} title={difficultyNote}>
          <span class="w-[1.2ch] text-center text-ink">{isHard(difficulty) ? "◆" : ""}</span>
          <div class="flex flex-1 h-1.5 rounded-full overflow-hidden bg-panel-2">
            {#if meter}{#each METER_GROUPS as g (g)}<span class="h-full" style:width="{100 * meter[g]}%" style:background="var(--{g}-fill)"></span>{/each}{/if}
          </div>
          <span class="w-[6.5ch] text-right whitespace-nowrap">{difficulty !== undefined ? costText(difficulty) : ""}</span>
        </div>
      {/if}
    </div>
    {#if engineOpen && engine && onengine}
      {@render engineSettingsPanel(engine, onengine)}
    {:else if !tabbed}
      <div class="flex flex-col flex-1 min-h-0 overflow-hidden">{@render analysisView()}</div>
    {:else}
      <!-- Below 1,260 pixels the Report and the Analysis share this column, as tabs. Bits UI gives them the tab
           roles, the arrow keys and the focus. -->
      <Tabs.Root value={stage} onValueChange={v => (stage = v as Stage)} class="flex flex-col flex-1 min-h-0">
        <Tabs.List class="flex gap-1 mb-2">
          <Tabs.Trigger value="highlights" class={TAB}>Report</Tabs.Trigger>
          <Tabs.Trigger value="analysis" class={TAB}>Analysis</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="highlights" class="flex flex-col flex-1 min-h-0 overflow-y-auto">{@render highlights()}</Tabs.Content>
        <Tabs.Content value="analysis" class="flex flex-col flex-1 min-h-0 overflow-hidden">{@render analysisView()}</Tabs.Content>
      </Tabs.Root>
    {/if}
    {/if}

    <!-- The step controls and the display settings' button, at the bottom of the analysis column (Lichess's place), in
         the bar that Practice shares (StepBar), under the status line. On a phone the bar is fixed to the bottom of the
         window, the status line with it: it says what an edge on the board needs next. A move in glyphs sits on the
         middle of the line, as in a note. -->
    <StepBar class="mt-1.5 pt-1.5 border-t border-line" onfirst={() => setPath([])} onback={back} onforward={forward} onlast={toEnd}>
      {#snippet above()}<p class="mb-1.5 text-xs text-muted truncate" title={statusLine}>{#if statusMove}{statusMove.before}<span
        class="{SIDE_TEXT[statusMove.played.player]}">{@render written(statusMove.played)}</span>{statusMove.after}{:else}{statusLine}{/if}</p>{/snippet}
      {#snippet tools()}
        <!-- The page's menus: New on the Analysis board (design 21), and Export (design 13) -->
        {@render pageTools?.(unit)}
        <!-- The menu button (Lichess's ☰ in the same place) opens the display settings in the analysis's place, and
             closes them. The gear is the engine's, in the engine header. -->
        <button class="btn-icon aria-expanded:border-accent aria-expanded:text-accent" aria-label="Display settings" title="Display settings"
                aria-expanded={settingsOpen} aria-controls="display-settings"
                onclick={() => { settingsOpen = !settingsOpen; engineOpen = false; }}><Icon name="menu" /></button>
      {/snippet}
    </StepBar>
  </section>

  <!-- Why the review runs again (ReviewAgain): a dialog when the review starts, once in a visit. The line under the
       progress says it while the review runs. -->
  <Dialog.Root bind:open={againOpen}>
    <Dialog.Portal>
      <Dialog.Overlay class="dialog-overlay" />
      <Dialog.Content class="dialog-box w-[min(94vw,28rem)]">
        <Dialog.Title class="mb-2 font-semibold">{again?.title}</Dialog.Title>
        <Dialog.Description class="text-sm">
          <p>{again?.body}</p>
          <p class="mt-2 text-muted">The site keeps each result with the engine that found it. The new engine searches each
            position again, which takes about as long as the first review, and the labels can change a little.</p>
        </Dialog.Description>
        <div class="flex justify-end mt-4"><Dialog.Close class="btn-primary px-4 py-1 text-sm">OK</Dialog.Close></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>

  <!-- The list of keys and clicks: a Bits UI dialog (its focus, Escape and outside click). -->
  <Dialog.Root bind:open={keysOpen}>
    <Dialog.Portal>
      <Dialog.Overlay class="dialog-overlay" />
      <Dialog.Content class="dialog-box w-[min(94vw,34rem)] max-h-[90vh] overflow-y-auto">
        <div class="flex items-center justify-between mb-2">
          <Dialog.Title class="font-semibold">Keys and clicks</Dialog.Title>
          <Dialog.Close class="px-2 py-0.5 text-sm">Close</Dialog.Close>
        </div>
        <table class="help-table text-sm">
          <tbody>
            {#each KEYS as [keys, what] (what)}
              <tr>
                <td class="pr-3 w-[45%]"><span class="flex flex-wrap gap-1">{#each keys as k (k)}<kbd class="kbd">{k}</kbd>{/each}</span></td>
                <td>{what}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        <table class="help-table text-sm mt-3">
          <tbody>
            {#each MOUSE as [how, what] (how)}
              <tr><td class="pr-3 w-[45%] text-muted">{how}</td><td>{what}</td></tr>
            {/each}
          </tbody>
        </table>
        <!-- The notes' colours and the keys held while drawing, each with its colour's stroke, where the board takes
             notes -->
        {#if view.noteKeys}
        <h3 class="mt-3 mb-1 text-sm font-semibold">Note colours</h3>
        <table class="help-table text-sm">
          <tbody>
            {#each view.noteKeys as [brush, keys] (brush)}
              <tr>
                <td class="pr-3 w-[45%]"><span class="inline-flex items-center gap-2"><span class="inline-block w-5 h-1 rounded-full"
                  style:background="var(--note-{brush})"></span>{brush[0].toUpperCase() + brush.slice(1)}</span></td>
                <td>{#if !keys.length}<span class="text-muted">No key</span>{:else}<span class="flex flex-wrap items-center gap-1">
                  <!-- Keys held together joined by +, a group's other keys by "or", in brackets beside another group -->
                  {#each keys as group, g (g)}{#if g}<span class="text-muted">+</span>{/if}{#if keys.length > 1 && group.length > 1}<span
                    class="text-muted">(</span>{/if}{#each group as k, i (k)}{#if i}<span class="text-muted">or</span>{/if}<kbd
                    class="kbd">{k}</kbd>{/each}{#if keys.length > 1 && group.length > 1}<span class="text-muted">)</span>{/if}{/each}</span>{/if}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        {/if}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>

  <!-- What the move menu's image did (copyImage): copied, or why not, with Save where the clipboard refuses it. -->
  <Toast {...imageNote} onclose={() => (imageNote = null)} />
</main>

<style>
  /* Design 06. The board's size is the smaller of the window's height (less the site's header, the bar above the
     board and a margin) and the width left after the other columns at their least (Lichess's uniboard). The columns:
     Lichess's side column (250 to 350 pixels) and an analysis column wider than its 240 to 400, for the five-column
     candidates table. The rest of the page's styles are Tailwind classes in the markup. */
  .review {
    --gap: 1.25rem;
    --row-gap: 0.8rem;
    --lines: 0px; /* the room of the lines over the view, with the row's gap (linesRoom.ts) */
    /* The board's width with two lines in the row above it (--board-2, from --tall-2), which gives the row its room
       (--strip: stripRoom in PlayerCard.svelte). The chart takes more than its least only where the width limits the
       board, so that width is the smaller of the width left and the height less the chart's least. An override of --tall
       or --board needs its own of --tall-2 or --board-2. */
    --tall-2: calc(100vh - var(--site-header) - var(--lines) - var(--strip-2) - 2rem);
    --board-2: min(calc(var(--tall-2) - var(--chart-gap) - var(--chart-min)), var(--broad));
    --gauge-w: 0px;
    --summary-min: 250px;
    --summary-max: 350px;
    --side-min: 364px; /* the move list by edge in Fira Code: 321 pixels of rows in 325 (design 06) */
    --side-max: 460px;
    --others: calc(var(--side-min) + var(--gap));
    /* The height and the width the board could have, then the charts' area under it: at least --chart-min, and what
       the width leaves of the height, up to --chart-max. The board then takes the rest of the height, or its width. */
    --tall: calc(100vh - var(--site-header) - var(--lines) - var(--strip) - 2rem);
    /* The page area's width (its container, which leaves out its scroll bar's room), less the page's padding, and 20
       pixels that the side columns share: the room a scroll bar took before the area kept its own. */
    --broad: calc(100cqw - var(--others) - var(--gauge-w) - 2rem - 20px);
    --chart-min: 6rem;
    --chart-max: 12rem;
    --chart-gap: 0.5rem;
    --chart: clamp(var(--chart-min), calc(var(--tall) - var(--chart-gap) - var(--broad)), var(--chart-max));
    --board: min(calc(var(--tall) - var(--chart-gap) - var(--chart)), var(--broad));
    --column: calc(var(--strip) + var(--board) + var(--chart-gap) + var(--chart));
    display: grid;
    grid-template-columns: calc(var(--board) + var(--gauge-w)) minmax(var(--side-min), var(--side-max));
    grid-template-areas: "board side";
    gap: var(--row-gap) var(--gap);
    justify-content: center;
    align-items: start;
    margin: 1rem auto;
    padding: 0 1rem;
  }
  .review.gauge-mode { --gauge-w: 1.375rem; } /* the gauge (w-4) and its margin (mr-1.5) */
  .review.wide {
    --others: calc(var(--summary-min) + var(--side-min) + 2 * var(--gap));
    grid-template-columns: minmax(var(--summary-min), var(--summary-max)) calc(var(--board) + var(--gauge-w))
      minmax(var(--side-min), var(--side-max));
    grid-template-areas: "summary board side";
  }
  /* The row before the areas' first one: with no line there is no such row, and no gap for it (linesRoom.ts) */
  .lines-over { grid-row: span 1 / 1; grid-column: 1 / -1; }
  .summary-col { grid-area: summary; max-height: var(--column); }
  .board-col { grid-area: board; }
  .board-wrap { width: var(--board); flex: none; }
  .chart-area { height: var(--chart); margin-top: var(--chart-gap); }
  /* The analysis column is as high as the board's column; the move list takes what is left. */
  .side { grid-area: side; height: var(--column); }
  /* The side columns are as high as --side-h (set in the script): to the window's bottom, from the board's bottom edge
     at least. Their height is set, so they do not make the row taller. Outside the one column: the negation of its
     query (ONE_COLUMN, oneColumn.ts), so that a width between 799 and 800 pixels, which a browser's zoom gives, takes
     one of the two layouts. */
  @media not all and (max-width: 799px) {
    .review .side, .review .summary-col {
      height: var(--side-h, max(var(--column), calc(100vh - var(--site-header) - 2rem)));
      max-height: none;
    }
  }
  /* One column below 800 pixels (Lichess's $small, ONE_COLUMN): the board as wide as the window, then the analysis. */
  @media (max-width: 799px) {
    .review, .review.wide {
      --board: calc(100cqw - 2rem - var(--gauge-w));
      --board-2: var(--board);
      --chart: 8rem;
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: "board" "side";
    }
    .side { height: auto; }
    .movelist { max-height: 22rem; }
    .board-wrap { width: auto; flex: 1; min-width: 0; } /* the column's width, whatever the scroll bar takes */
  }
  /* The Analysis board has no chart: the board takes its height (design 21). */
  .review.board-form { --chart: 0px; --chart-min: 0px; --chart-gap: 0px; }
  /* A board with no edge (the game's `box`, "fill": Blueprints', design 33). Its height is the window's less the row
     above it and the charts, whose area takes a share of the height that the width does not decide here. Its width is
     its height, a square, within the widths that the side columns leave at their widest (--broad-max) and at their
     least (--broad): in a wide window it takes all the room that the columns leave at their widest, and in a narrow
     one the columns give it room down to their least. The row's line count takes the width with two lines (--board-2),
     as the square's does. Each term is a custom property of its own: a calc() with min() inside max() stops Vite. In one
     column, the height that the game gives (--fill-h). */
  .review.fill {
    --broad-max: calc(var(--broad) - var(--side-max) + var(--side-min));
    --board-2: clamp(var(--broad-max), calc(var(--tall-2) - var(--chart-gap) - var(--chart-min)), var(--broad));
    --chart: clamp(var(--chart-min), calc(0.15 * var(--tall)), var(--chart-max));
    --board: calc(var(--tall) - var(--chart-gap) - var(--chart));
    --board-w: clamp(var(--broad-max), var(--board), var(--broad));
    grid-template-columns: calc(var(--board-w) + var(--gauge-w)) minmax(var(--side-min), var(--side-max));
  }
  .review.fill.wide {
    --broad-max: calc(var(--broad) - var(--side-max) + var(--side-min) - var(--summary-max) + var(--summary-min));
    grid-template-columns: minmax(var(--summary-min), var(--summary-max)) calc(var(--board-w) + var(--gauge-w))
      minmax(var(--side-min), var(--side-max));
  }
  .review.fill .board-wrap { width: var(--board-w); height: var(--board); }
  .review.fill.board-form { --chart: 0px; }
  @media (max-width: 799px) {
    .review.fill, .review.fill.wide {
      --board-2: calc(100cqw - 2rem - var(--gauge-w));
      --chart: 8rem;
      grid-template-columns: minmax(0, 1fr);
    }
    .review.fill .board-wrap { width: auto; height: var(--fill-h); }
  }
</style>
