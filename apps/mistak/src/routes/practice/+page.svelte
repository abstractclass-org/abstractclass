<script lang="ts">
  // Practice (docs/design/34-tak-site.md, "Practice against Takumi"): a game against Takumi's practice bot in the
  // player's browser, with no clock, as Hedge School's Practice (its design 24) and Cyanotype's. Before the game, the
  // settings card (@abstractclass/practice): the board's size, the bot's network, visits and variety, the komi in half
  // flats, the player's name, then a side, which starts the game. During the game, the practice's frame: the players'
  // row with each player's flats and reserve and the points bar, the board with the player's reserve under it
  // (PracticeBoard.svelte), and a side column with the bot's line, the move list and the step bar with the status line.
  // The player's notes on the board, by position, for the visit. One game in progress, kept in this browser and resumed.
  // A game that ends goes into Your games, and to the site in a build that stores practice games (Hedge School's design
  // 25), and a game set aside by a start brought goes into both too, unfinished. The rules run in the engine's worker, and the bot in its own, on the
  // CPU (analysis/engineSettings.ts). The page counts a game's start and end, the engine's errors and the features used,
  // as Hedge School's does (its design 17).
  // Its ways in from a position are the Analysis board's "Play the bot from here" (practice/address.ts). The start
  // leaves the address at once, then the analytics start. The engine's rules check it as the Analysis board checks a
  // record or a start (recordCheck.ts): a start that no game reaches, or a move that the rules refuse, starts no game,
  // and the page says why. The page's flow is the practice's (@abstractclass/practice/page.svelte.ts).
  import { onMount } from "svelte";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import Icon from "@abstractclass/site/Icon.svelte";
  import SettingChoice from "@abstractclass/site/SettingChoice.svelte";
  import { engineLine } from "@abstractclass/site/engineLines.ts";
  import PlayerCard from "@abstractclass/review/PlayerCard.svelte";
  import PlayerRow from "@abstractclass/review/PlayerRow.svelte";
  import { BONE } from "@abstractclass/review/PlayerCardSkeleton.svelte";
  import { MOVE_HERE, TURN_NUMBER, moveButton, turnRow } from "@abstractclass/review/moveList.ts";
  import { resultOfScores, resultText } from "@abstractclass/review/game.ts";
  import { keepHelp, type NotKept } from "@abstractclass/analysis/games.ts";
  import { numberedRows } from "@abstractclass/analysis/model.ts";
  import type { Player } from "@abstractclass/analysis/game.ts";
  import { loadManifest, megabytes } from "@abstractclass/engine/client.ts";
  import { errorSentence } from "@abstractclass/engine/errors.ts";
  import ConfirmEnd from "@abstractclass/practice/ConfirmEnd.svelte";
  import GameEnd from "@abstractclass/practice/GameEnd.svelte";
  import PlayersSkeleton from "@abstractclass/practice/PlayersSkeleton.svelte";
  import PointsBar from "@abstractclass/practice/PointsBar.svelte";
  import PracticeActions from "@abstractclass/practice/PracticeActions.svelte";
  import PracticeCard from "@abstractclass/practice/PracticeCard.svelte";
  import PracticeFrame from "@abstractclass/practice/PracticeFrame.svelte";
  import PracticeMoves from "@abstractclass/practice/PracticeMoves.svelte";
  import PracticeNotice from "@abstractclass/practice/PracticeNotice.svelte";
  import PracticeSettings from "@abstractclass/practice/PracticeSettings.svelte";
  import ReplaceGame from "@abstractclass/practice/ReplaceGame.svelte";
  import { BOT_WHERE } from "@abstractclass/practice/botForms.ts";
  import { practiceDisplay } from "@abstractclass/practice/moveSounds.svelte.ts";
  import { PracticePage, seconds } from "@abstractclass/practice/page.svelte.ts";
  import { gaugeWidth, komiLine, komiTaken, networkLabel, stoppedLine, upright, type ScoreWords } from "@abstractclass/practice/practice.ts";
  import { keptScore } from "@abstractclass/practice/scoreDisplay.svelte.ts";
  import { PLAYER_NAMES } from "#lib/board/position.ts";
  import { TakInput } from "#lib/board/takInput.svelte.ts";
  import { loadEngine } from "#lib/analysis/engineSettings.ts";
  import { readAddress } from "#lib/practice/address.ts";
  import { PracticeGame, saveUnfinished } from "#lib/practice/game.svelte.ts";
  import { sendPractice } from "#lib/practice/send.ts";
  import PracticeBoard, { ONE_COLUMN_HEIGHT } from "#lib/practice/PracticeBoard.svelte";
  import { turnStatus } from "#lib/practice/status.ts";
  import { botName, keptGame, NETWORKS, networkName, offersNetwork, practiceChoices, startOfGame, type KeptPractice }
    from "#lib/practice/takumi.ts";
  import { loadDisplay, saveDisplay } from "#lib/review/display.ts";
  import EmptyBoard from "#lib/review/EmptyBoard.svelte";
  import { cardKomi } from "#lib/review/komiCard.ts";
  import { answeredStartProblem, recordChecked, rulesBy } from "#lib/review/recordCheck.ts";
  import { fmtMargin, numberOf } from "#lib/review/tak.ts";
  import { takView } from "#lib/review/takView.ts";
  import { browserNumber, engineError, startAnalytics, track, trackOnce } from "#lib/analytics.svelte.ts";
  import { ENGINE_NAME, PRACTICE_DISPLAY_KEY, SITE_NAME } from "#lib/site.ts";

  let settingsOpen = $state(false); // the display settings, in the side column's place
  // Why the browser did not keep the last game, until the next game: the page says it at the game's end, and on the card
  // after Abort or a game set aside.
  let notKept = $state.raw<NotKept | null>(null);
  const tellNotKept = (why: NotKept) => { notKept = why; };

  // The page's flow, with Mistak's game. A game's end goes to the site too (Hedge School's design 25).
  const page = new PracticePage<KeptPractice, PracticeGame>({
    game: "tak", choices: practiceChoices, kept: keptGame, networkName, engine: loadEngine,
    boardSize: k => { const { size } = startOfGame(k); return `${size}x${size}`; },
    offers: offersNetwork, // the site ships only its lock's networks, so a new build can drop a kept game's network
    create: (kept, rules, bot) => { notKept = null; return new PracticeGame(kept, rules, bot, tellNotKept); },
    track, trackOnce, engineError,
    ended: (g, outcome) => sendPractice(g.stored(outcome, browserNumber())),
    setAside: (kept, rules) => saveUnfinished(kept, rules, tellNotKept),
    settings: () => { settingsOpen = false; },
    forward: played => hear(played),
  });
  const game = $derived(page.game);
  const shown = $derived(page.shown);

  /** The size of the next game, for the card: the start brought has its own. A komi that the new size does not take goes
   *  back to 0, as the card has one komi for every size. */
  function chooseSize(size: string) {
    page.choices.size = size;
    if (!komiTaken(page.choices.komi, page.komiRule)) page.choices.komi = 0;
  }

  /** The start after the `#`, read. It leaves the address, then the analytics start: the layout does not start them
   *  while the address holds a start (holdsGame). Null for none, and a notice for one that cannot be read. */
  function readBrought() {
    const given = readAddress(location.hash.slice(1), page.choices.size);
    history.replaceState(null, "", location.pathname); // the start is kept below, not in the address
    startAnalytics();
    if ("reason" in given) { page.refuse(given.what, given.reason); return null; }
    if (given.size) chooseSize(given.size);
    return given.start === null ? null : { start: given.start, record: given.record };
  }

  onMount(() => {
    const bringing = readBrought();
    void page.mount(!!bringing, async () => {
      const manifest = await loadManifest(); // its failure goes into the report as it is
      if (!manifest?.artifacts.some(a => a.kind === "practice-module")) throw new Error("the manifest has no practice module");
      return manifest;
    }, async w => {
      // The start brought, checked by the rules: a record's start and moves, or a start alone. Only the engine's answer
      // refuses it (recordCheck.ts): an engine that fails throws, and the page stops as for any failure of its engine.
      if (!bringing) return;
      const rules = rulesBy(w), { start, record } = bringing;
      const problem = record ? (await recordChecked(rules, record)).problem
        : await answeredStartProblem(rules, start, "it");
      if (problem) page.refuse(record ? "record" : "position", errorSentence(problem));
      else page.brought = { start, moves: record?.moves ?? [] };
    });
  });

  // The player's own moves (TakInput), on the latest position, on the player's turn. The input keeps the rules of the
  // player's last turn through the bot's turn, so that the reserve stays as it is.
  const input = new TakInput(move => void game?.play(move));
  $effect(() => {
    const r = game?.rules ?? null;
    input.forget();
    input.rules = r;
  });
  // A look back, and the way to the latest position, put the piece chosen or the stack in hand back.
  $effect(() => { void shown; input.reset(); });

  // Practice's own display settings (Hedge School's design 24, @abstractclass/practice): the points bar, which counts
  // the flats with the komi, as the result does. No area: Tak has none.
  const score = keptScore(PRACTICE_DISPLAY_KEY, false, name => page.used(name));
  const BAR: ScoreWords = { names: PLAYER_NAMES, unit: "Flat counts with the komi", format: String };
  const BAR_SETTING = { label: "Flat count bar", help: "Each player's share of the flat counts, with the komi." };

  // The display settings that Practice shares with the review (Hedge School's design 08): the move sounds. A stack move
  // that covers an opponent's piece has the removal's sound (#lib/sound.ts).
  const { display, hear } = practiceDisplay({ load: loadDisplay, save: saveDisplay }, () => page, played => played.covers);

  const RESERVE = takView.second!; // the cards' reserve, in the review's words
  const nameOf = (k: KeptPractice, p: Player) => (p === k.human ? k.name || "You" : ENGINE_NAME);
  // The status line, in the step bar, two lines high: whose move it is, and on the player's turn what the board takes
  // next, in the order that the sites share (page.line). Strict Simplified Technical English (CLAUDE.md, "Writing the
  // site's text").
  const statusText = $derived.by(() => {
    const g = game, p = g?.position, line = page.line;
    const stopped = stoppedLine(line, ENGINE_NAME); // the site's words: the error goes in the report only
    if (stopped) return stopped;
    if (line === "starting" || !g || !p) return `${ENGINE_NAME} starts…`;
    if (line === "resigned") return `You resigned. ${ENGINE_NAME} wins.`;
    if (line === "over") return `The game is over. ${resultText(p.result ?? resultOfScores(p.scores), fmtMargin, PLAYER_NAMES)}.`;
    if (!page.atLatest) return `You look at move ${shown}. To go back to the game, go to the last move.`;
    if (line === "bot") return `${ENGINE_NAME} thinks… ${page.thinking}`;
    return line === "human" ? turnStatus(input, g.human) : "";
  });

  /** The number of the game's move `k`, from 0 at the game's start: a set-up start has its own number. */
  const numberAt = (k: number) => numberOf((game?.positions[0]?.count ?? 0) + k);
  /** The size that the card shows: the start brought has its own, and the player cannot change it. */
  const broughtSize = $derived.by(() => {
    if (!page.brought) return null;
    const { size } = startOfGame({ start: page.brought.start ?? undefined });
    return `${size}x${size}`;
  });
</script>

<svelte:window onkeydown={ev => page.keydown(ev, settingsOpen, () => (settingsOpen = false))} />

<PageMeta title="Practice · {SITE_NAME}"
          description="Practise Tak against {ENGINE_NAME} in your browser: choose the board's size, its visits, variety and komi, then play." />

{#if page.failed}
  <main class="max-w-160 mx-auto my-6 px-4"><p class="text-blunder" role="alert">{engineLine("unstarted", ENGINE_NAME)}</p></main>
{:else if page.phase === "settings"}
  <PracticeCard bind:choices={page.choices} networks={NETWORKS.map(n => [n.id, networkLabel(n.name, megabytes(n.bytes))])}
                networkHelp="{ENGINE_NAME} runs with a test network that has no training. Its moves mean nothing yet."
                bot={ENGINE_NAME} ready={page.ready} komiRule={page.komiRule} names={PLAYER_NAMES} onside={side => page.newGame(side)}>
    {#snippet intro()}A game against {ENGINE_NAME}, the engine, in your browser, with no clock: it searches each move to
      the visits you set. The game then goes into <a href="/review">Your games</a>, for its review.{/snippet}
    {#snippet notes()}
      {@render unkept()}
      <PracticeNotice {page} place="card" />
    {/snippet}
    {#snippet settings()}
      {#if broughtSize}
        <p class="py-1.5 text-sm"><span class="font-medium">Board size</span> <span class="text-muted">{broughtSize}, from the position.</span></p>
      {:else}
        <SettingChoice label="Board size" help="" options={page.gameRules!.sizes!.map(s => [s.name, s.name])}
                       get={() => page.choices.size ?? page.gameRules!.sizes![0].name} set={chooseSize} />
      {/if}
    {/snippet}
  </PracticeCard>
{:else if page.phase === "game"}
  {@render gameView()}
{:else}
  <main class="min-h-[60vh]" aria-busy="true"></main>
{/if}

<!-- The game, in the practice's frame (@abstractclass/practice) with the board that fills the room. -->
{#snippet gameView()}
  {@const g = game}
  {@const pos = g?.positions[shown]}
  {@const gauge = upright(score)}
  <PracticeFrame form="fill" fillHeight={ONE_COLUMN_HEIGHT} {gauge} gaugeWidth={gaugeWidth(score)} {shown} last={page.last}
                 onstep={to => page.step(to)}>
    {#snippet strip()}
      {#if g && pos}
        <PlayerRow {gauge} label="Players and scores">
          {#snippet blue()}{@render card(g, 0)}{/snippet}
          {#snippet red()}{@render card(g, 1)}{/snippet}
          {#snippet bar()}<PointsBar {score} scores={pos.scores} upright={false} words={BAR} />{/snippet}
        </PlayerRow>
      {:else}
        {@const k = g?.kept ?? page.starting}
        <PlayersSkeleton {gauge} names={k ? [nameOf(k, 0), nameOf(k, 1)] : undefined} second={RESERVE.card!.widest} bar={score.bar} />
      {/if}
    {/snippet}
    {#snippet beside()}
      {#if gauge}<PointsBar {score} scores={pos?.scores ?? null} upright words={BAR} />{/if}
    {/snippet}
    {#snippet board()}
      {#if g && pos}
        <PracticeBoard position={pos} last={g.played[shown - 1] ?? null} {input} inputOn={page.taking} player={g.human}
                       notes={page.notesAt[shown] ?? []} onnotes={n => page.note(n)} />
      {:else}
        <EmptyBoard />
      {/if}
    {/snippet}
    {#snippet side()}
      {#if settingsOpen}
        <PracticeSettings {score} area={false} bar={BAR_SETTING} {display} move="move" onclose={() => (settingsOpen = false)} />
      {:else}
        <h1 class="text-lg font-bold">Practice</h1>
        <!-- A start brought that the rules refused, while the game in progress goes on. -->
        <PracticeNotice {page} place="game" />
        {#if g}<p class="text-xs text-muted">{botName(g.kept.bot)}{g.mode ? `, ${BOT_WHERE[g.mode]}` : ""}.{g.kept.komi ? ` ${komiLine(g.kept, ENGINE_NAME, page.gameRules)}` : ""}</p>{:else}<div class="h-3 mt-1 w-3/4 {BONE}"></div>{/if}
        <p class="min-h-[1.25rem] mt-1 mb-1.5 text-xs text-muted">
          {#if g?.lastTurnMs != null && g.status !== "over"}{ENGINE_NAME}'s last move took {seconds(g.lastTurnMs)}.{/if}
        </p>
        <!-- The review's move list (moveList.ts): White's and Black's move of one number in a row. -->
        <PracticeMoves {page} text={m => m.text} rows={turns => numberedRows(turns, (_, k) => numberAt(k))}>
          {#snippet row(r)}
            <div class={turnRow()}>
              <span class={TURN_NUMBER}>{r.number}.</span>
              {#if r.continued}<span class="px-[0.2rem] text-muted">…</span>{/if}
              {#each r.turns as t (t.moves[0].at)}
                {@const m = t.moves[0]}
                <button type="button" class={moveButton(t.player, shown === m.at ? MOVE_HERE : undefined)} tabindex="-1"
                        aria-current={shown === m.at ? "step" : undefined} onclick={() => page.step(m.at)}>{m.text}</button>
              {/each}
            </div>
          {/snippet}
        </PracticeMoves>
        <GameEnd {page} />
        {#if g?.status === "over"}{@render unkept()}{/if}
        {#if page.confirming && g}
          <ConfirmEnd what={page.confirming} words={{ resign: `Resign? ${ENGINE_NAME} wins, and the game goes into Your games.`,
                                                       abort: "Abort the game? It goes into Your games, unfinished." }}
                      onconfirm={() => page.confirm()} onkeep={() => (page.confirming = null)} />
        {/if}
      {/if}
    {/snippet}
    <!-- The status line, over the steps: two lines high. In one column it keeps that height, so that a text that changes
         does not move the board: the texts fit two lines of a phone (practice/status.ts). -->
    {#snippet above()}
      <p class={["min-h-10 one-column-layout:h-10 one-column-layout:overflow-hidden mb-1.5 text-sm", page.stopped && "text-blunder"]}
         role="status" aria-live="polite" data-testid="practice-status">{statusText}</p>
    {/snippet}
    <!-- The game's actions and the display settings' button, right of the steps. -->
    {#snippet tools()}
      <PracticeActions game={g} off={settingsOpen} ontakeback={() => page.takeback()} onask={what => (page.confirming = what)}>
        <button class="btn-icon aria-expanded:border-accent aria-expanded:text-accent" aria-label="Display settings" title="Display settings"
                aria-expanded={settingsOpen} onclick={() => (settingsOpen = !settingsOpen)}><Icon name="menu" /></button>
      </PracticeActions>
    {/snippet}
  </PracticeFrame>
{/snippet}

<!-- A player's card in the row above the board (the review's): the flats on top, which leave the komi out, and the pieces
     in reserve. Black's card names the komi. -->
{#snippet card(g: PracticeGame, p: Player)}
  {@const pos = g.positions[shown]}
  {@const left = RESERVE.of(pos)}
  <PlayerCard player={p} name={nameOf(g.kept, p)} points={pos.flats[p]} word={takView.score!.word}
              second={left && { value: left[p], word: RESERVE.word, title: RESERVE.title, text: RESERVE.card?.of(pos)?.[p] }}
              komi={p === 1 ? cardKomi(g.kept.komi ?? 0) : null}
              toMove={g.status !== "over" && shown === page.last && g.mover === p} />
{/snippet}

<!-- A game that the browser did not keep: why, then the line that helps (@abstractclass/analysis/games.ts, keepHelp), in
     strict Simplified Technical English. -->
{#snippet unkept()}
  {#if notKept}
    <p class="mt-3 text-sm text-blunder" role="alert">Your last game is not in Your games. {notKept.message}</p>
    <p class="mt-1 mb-2 text-sm">{keepHelp(notKept)}</p>
  {/if}
{/snippet}

<!-- A start brought while a game is in progress: the player chooses, once the rules have checked the start. -->
<ReplaceGame open={page.replacing} ready={page.ready} title="Play from this position?" play="Play from the position"
             description="Your game in progress goes into Your games, unfinished, so you can still review it. This browser keeps one game in progress."
             onanswer={fromBrought => page.answer(fromBrought)} />
