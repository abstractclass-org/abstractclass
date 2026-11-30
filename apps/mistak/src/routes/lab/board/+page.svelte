<script lang="ts">
  // The board's lab (design 34): Tak's board on fixed positions (lib/board/fixtures.ts), or on a TPS that the box
  // takes, with the engine's rules. The engine (Takumi's CPU module, in a rules worker) describes the position: its
  // stacks, its legal moves and the end of the game, and its check whether a game can reach the position. A position
  // that the engine refuses or that no game reaches shows the engine's reasons. The player's own moves come from the
  // engine's legal moves (lib/board/takInput.svelte.ts), and the engine plays them on. The address can choose the
  // position, a TPS and the turned board, and a choice on the page goes into the address: ?p=2&turned=1, ?tps=....
  import { onDestroy, onMount } from "svelte";
  import { EngineWorker, loadManifest } from "@abstractclass/engine/client.ts";
  import { errorText } from "@abstractclass/engine/errors.ts";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import Board from "#lib/board/Board.svelte";
  import { boardOf, outcomeWords, type DescribeReply } from "#lib/board/described.ts";
  import { FIXTURES, GAME_DATA } from "#lib/board/fixtures.ts";
  import { firstStatus, inputStatus, PIECES, placeable } from "#lib/board/input.ts";
  import { PLAYER_NAMES, positionOf } from "#lib/board/position.ts";
  import { stackLine } from "#lib/board/squares.ts";
  import { TakInput } from "#lib/board/takInput.svelte.ts";
  import { engineProblem, rulesBy, type Rules } from "#lib/review/recordCheck.ts";
  import { readPosition } from "#lib/game/tps.ts";
  import { SITE_NAME } from "#lib/site.ts";

  let index = $state(0);
  let turned = $state(false);
  let pointed = $state<number | null>(null);
  /** The TPS that the box took, or null for the fixture's. */
  let typed = $state<string | null>(null);
  let text = $state(""); // the box's text
  const fixture = $derived(FIXTURES[index]);
  const start = $derived(typed ?? fixture.tps);
  /** The moves that the player made from the start. */
  let moves = $state.raw<string[]>([]);

  type Engine = { at: "loading" } | { at: "ready"; rules: Rules } | { at: "none"; why: string };
  let engine = $state.raw<Engine>({ at: "loading" });
  let worker: EngineWorker | null = null;
  /** The engine's answer on the start and the moves: its description, or its refusal. */
  type Answer = { reply: DescribeReply; refused: null } | { reply: null; refused: string };
  let answer = $state.raw<Answer | null>(null);

  const input = new TakInput(move => (moves = [...moves, move]), move => (moves = [...moves.slice(0, -1), move]));

  /** The site's own reading of the start, for the board while the engine has not described it, or when it refuses
   *  it. */
  const own = $derived.by(() => {
    const tps = start.trim().split(/\s+/).slice(0, 3).join(" ");
    return typeof readPosition(tps) === "string" ? null : positionOf(tps);
  });
  const reply = $derived(answer?.reply ?? null);
  const position = $derived(reply ? boardOf(reply) : own);
  const line = $derived(pointed === null || !position ? ""
    : stackLine(position.size, pointed, position.squares[pointed] ?? []));
  const unreached = $derived(reply?.check && !reply.check.possible ? reply.check.reasons : []);
  const status = $derived.by(() => {
    if (!reply || !position) return null;
    if (reply.outcome) return outcomeWords(reply.outcome);
    if (!reply.legal.length) return "No move is legal in this position.";
    return inputStatus(input, position.mover) ?? firstStatus(input, position.mover);
  });
  const chosen = $derived(input.pending?.from ?? null);
  /** The board as the move begun shows it: the pieces dropped so far, and the carried pieces over their square. */
  const shown = $derived(position ? input.shown(position) : null);

  // The engine describes each start and each move. A later answer replaces an earlier one only when it is the last one
  // asked for.
  let asked = 0;
  $effect(() => {
    const q = { position: start, moves }, ready = engine.at === "ready" ? engine.rules : null;
    input.reset();
    input.rules = null;
    if (!ready) { answer = null; return; }
    const ask = ++asked;
    ready.describe(q).then(
      r => { if (ask === asked) answer = { reply: r, refused: null }; },
      e => { if (ask === asked) answer = { reply: null, refused: engineProblem(e) }; },
    );
  });
  $effect(() => {
    input.rules = reply && !reply.outcome ? { position: boardOf(reply), legal: reply.legal } : null;
  });

  onMount(async () => {
    const q = new URLSearchParams(location.search), p = Number(q.get("p"));
    if (Number.isInteger(p) && p >= 0 && p < FIXTURES.length) index = p;
    turned = q.get("turned") === "1";
    const tps = q.get("tps");
    if (tps?.trim()) { typed = tps.trim(); text = typed; }
    try {
      const manifest = await loadManifest();
      if (!manifest) { engine = { at: "none", why: "This site has no engine files." }; return; }
      worker = new EngineWorker();
      await worker.init(manifest);
      engine = { at: "ready", rules: rulesBy(worker) };
    } catch (e) {
      engine = { at: "none", why: `The engine did not start: ${errorText(e)}` };
    }
  });
  onDestroy(() => worker?.terminate());

  function address() {
    const url = new URL(location.href);
    for (const [k, v] of [["p", index ? String(index) : ""], ["turned", turned ? "1" : ""], ["tps", typed ?? ""]]) {
      if (v) url.searchParams.set(k, v); else url.searchParams.delete(k);
    }
    history.replaceState(history.state, "", url);
  }
  /** A new start, with no move: the box's TPS, or null for the fixture's. */
  function begin(tps: string | null) {
    typed = tps;
    text = tps ?? "";
    moves = [];
    input.forget();
    address();
  }
  function show(ev: SubmitEvent) {
    ev.preventDefault();
    begin(text.trim() || null);
  }
  function onkeydown(ev: KeyboardEvent) {
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
    if (input.key(ev, pointed)) ev.preventDefault();
  }
</script>

<svelte:window {onkeydown} />
<PageMeta title="Board lab · {SITE_NAME}" noindex />

<!-- The board is as wide as the page, and at most as high as the page area leaves under the rows above it. -->
<main class="mx-auto flex flex-col gap-2 px-4 pt-2 pb-4" style:max-width="max(20rem, 100dvh - var(--site-header) - 10rem)">
  <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
    <label class="flex min-w-0 items-center gap-2">Position
      <select class="min-w-0 rounded-md border border-line bg-panel px-2 py-1" bind:value={index} onchange={() => begin(null)}>
        {#each FIXTURES as f, i (f.name)}<option value={i}>{f.name}</option>{/each}
      </select>
    </label>
    <label class="flex items-center gap-1"><input type="checkbox" bind:checked={turned} onchange={address} /> Turn the board</label>
  </div>
  <form class="flex min-w-0 items-center gap-2 text-sm" onsubmit={show}>
    <label class="flex min-w-0 flex-1 items-center gap-2">TPS
      <input class="min-w-0 flex-1 rounded-md border border-line bg-panel px-2 py-1 font-mono text-xs" bind:value={text}
             placeholder="x5/x5/x5/x5/x5 1 1" spellcheck="false" autocomplete="off" />
    </label>
    <button type="submit">Show</button>
  </form>
  <p class="text-sm text-muted">{typed ? "The position of the TPS box." : fixture.source}</p>

  {#if engine.at === "none"}
    <p class="text-sm" role="status">{engine.why} The page shows the positions only, and takes no move.</p>
  {:else if engine.at === "loading"}
    <p class="text-sm text-muted" role="status">Starting the engine…</p>
  {/if}
  {#if answer?.refused}
    <p class="text-sm [overflow-wrap:anywhere]" role="alert" data-refused>
      The engine refuses this position. {answer.refused}
    </p>
  {:else if unreached.length}
    <div class="text-sm" role="alert" data-unreached>
      <p>No game can reach this position:</p>
      <ul class="list-disc pl-5">
        {#each unreached as reason, i (i)}
          <li>{reason.text}{reason.squares?.length ? ` (${reason.squares.join(", ")})` : ""}.</li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if position && shown}
    <p class="text-sm">
      Ply {position.ply} · {PLAYER_NAMES[position.mover]} to move · Flats on top: White {position.flats[0]},
      Black {position.flats[1]}
      {#if reply}· Reserves: White {reply.reserves.white.stones} + {reply.reserves.white.capstones}C,
        Black {reply.reserves.black.stones} + {reply.reserves.black.capstones}C{/if}
    </p>
    <Board position={shown.position} {turned} onpoint={square => (pointed = square)}
           onsquare={input.rules ? input.clickSquare : undefined}
           onaltsquare={input.rules ? input.altSquare : undefined}
           targets={input.targets} {chosen} lifted={shown.lifted} />
  {/if}
  <!-- What the move needs next. Two lines of room are kept, so that the board does not move. Then the pieces to place,
       as PTN Ninja's unplayed pieces: the one chosen goes on the next empty square clicked. -->
  <div class="flex min-h-10 flex-wrap items-center gap-2 text-sm">
    {#if status}<p class="min-w-0 flex-1 basis-60" role="status" aria-live="polite" data-input-status>{status}</p>{/if}
    {#if input.pending}<button type="button" onclick={input.reset}>Stop the move</button>{/if}
  </div>
  {#if engine.at === "ready" && position && !reply?.outcome}
    {@const legal = input.legal}
    <div class="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="The piece to place">
      <span class="text-muted">Piece to place:</span>
      {#each PIECES as piece (piece)}
        <button type="button" aria-pressed={input.chosen === piece} disabled={!legal || !placeable(legal, piece)}
                class={input.chosen === piece ? "border-accent bg-accent text-on-accent" : ""}
                onclick={() => input.choosePiece(piece)}>{piece[0].toUpperCase() + piece.slice(1)}</button>
      {/each}
    </div>
  {/if}
  {#if moves.length}
    <div class="flex flex-wrap items-center gap-2 text-sm">
      <p class="min-w-0 font-mono text-xs [overflow-wrap:anywhere]" data-moves>{moves.join(" ")}</p>
      <button type="button" onclick={() => { moves = moves.slice(0, -1); input.forget(); }}>Take back the move</button>
    </div>
  {/if}
  <!-- The whole stack of the square pointed at. Two lines of room are kept, so that nothing moves. A screen reader has
       the square's own words. -->
  <p class="min-h-10 text-sm leading-5" aria-hidden="true" data-stack-line>{line}</p>
  <p class="font-mono text-xs break-all text-muted">{reply?.position ?? start}</p>
  <p class="text-xs break-words text-muted">The bot's games: engines {GAME_DATA.commit}, {GAME_DATA.command}</p>
</main>
