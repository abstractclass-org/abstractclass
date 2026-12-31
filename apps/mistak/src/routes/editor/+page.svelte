<script lang="ts">
  // The board editor (docs/design/34-tak-site.md, "The board editor", after Hedge School's design 21, item 10, and
  // Cyanotype's design 33): sets up a Tak position for the Analysis board, as Lichess's board editor does for its
  // Analysis board and PTN Ninja's board editor for its own. The player chooses the size (each size that the network
  // learned), builds each square's stack piece by piece (a flat, a wall or a capstone of either player on top), and sets
  // the player to move and the number of the move. The page writes the position in TPS (#lib/game/tps.ts) and draws it at
  // once. A TPS holds no komi: a record's `Komi` tag gives the Analysis board its komi, through the Import. The engine
  // reads the position at each change, as the Analysis board reads a start (startChecked), and says what is wrong with
  // it: its refusal (the counts beyond the reserves), and whether a game can reach it (the engine's position check),
  // with the squares that each reason names glowing on the board. Analyze opens the board from a position that a game
  // can reach and that is not over. Its way in: `#position=`, from the Analysis board's New menu and Import (the position
  // on screen). The position leaves the address at once. The position being made is kept in this browser, so that a
  // reload keeps it. The page counts its open and Analyze, as the two other sites' editors do (Hedge School's design 17).
  // The analytics start once the position has left the address.
  import Board from "#lib/board/Board.svelte";
  import { errorSentence } from "@abstractclass/engine/errors.ts";
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import EditorKeys from "@abstractclass/review/EditorKeys.svelte";
  import EditorPosition, { FIELD } from "@abstractclass/review/EditorPosition.svelte";
  import { BoardEditor } from "@abstractclass/review/editor.svelte.ts";
  import { engineLine } from "@abstractclass/site/engineLines.ts";
  import { boardPosition, PLAYER_NAMES } from "#lib/board/position.ts";
  import { outcomeWords } from "#lib/board/described.ts";
  import { squareOf, stackLine } from "#lib/board/squares.ts";
  import { emptyPosition, writePosition, type Position, type StoneKind } from "#lib/game/tps.ts";
  import { TRAINED_SIZES } from "#lib/game/komi.ts";
  import { editablePosition, putPiece, putProblem, removeAll, takePiece, withNumber, withPlayer } from "#lib/editor/position.ts";
  import { rulesBy, startChecked, type StartChecked } from "#lib/review/recordCheck.ts";
  import { EDITOR_KEY, ENGINE_NAME, SITE_NAME } from "#lib/site.ts";
  import { analytics } from "#lib/analytics.svelte.ts";

  type Tool = StoneKind | "take";
  let made = $state.raw<Position>(emptyPosition(5)); // the position as the player made it
  let player = $state<1 | 2>(1); // the tool's player
  let tool = $state<Tool>("flat");
  let pointed = $state<number | null>(null); // the square under the pointer or with the keyboard
  let hint = $state(""); // why the last click did nothing

  const tps = $derived(writePosition(made));
  const shown = $derived(boardPosition(made));
  const editor = new BoardEditor<StartChecked>({
    key: EDITOR_KEY,
    notation: () => tps,
    read(text) {
      const p = editablePosition(text.trim());
      if (typeof p === "string") return `This is not a position that the editor can set up: ${p}.`;
      load(p);
      return null;
    },
    ask: (engine, position) => startChecked(rulesBy(engine), position),
    analytics,
  });
  const read = $derived(editor.reading ? null : editor.answer);
  const reply = $derived(read?.reply ?? null);
  const analyzable = $derived(!!reply?.check?.possible && !reply.outcome);
  // The squares that the reasons name, each once: two reasons can name one square
  const named = $derived([...new Set(reply?.check?.reasons.flatMap(r => r.squares ?? []))].map(n => squareOf(made.size, n)));
  const other = (p: 1 | 2): 1 | 2 => (p === 1 ? 2 : 1);

  /** A whole position, as it is: the tools stay. */
  function load(p: Position) { made = p; hint = ""; }

  /** A click on a square: the tool's piece on top of its stack, or the top piece off with Take off. */
  function click(square: number) {
    if (tool === "take") return remove(square);
    hint = putProblem(made, square) ?? "";
    if (!hint) made = putPiece(made, square, player, tool);
  }
  function remove(square: number) { hint = ""; made = takePiece(made, square); }

  const TOOL_KEYS: Record<string, Tool> = { f: "flat", s: "wall", w: "wall", c: "capstone" };
  /** X swaps the player, F, S (or W) and C choose the piece, and Delete or Backspace takes the top piece off the square
   *  under the pointer or with the keyboard, as long as no field has the keyboard. */
  function key(ev: KeyboardEvent) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || (ev.target as HTMLElement).closest?.("input, textarea, select")) return;
    const k = ev.key.toLowerCase();
    if (k === "x") { player = other(player); hint = ""; }
    else if (TOOL_KEYS[k]) { tool = TOOL_KEYS[k]; hint = ""; }
    else if ((ev.key === "Delete" || ev.key === "Backspace") && pointed !== null) { ev.preventDefault(); remove(pointed); }
  }

  const TOOLS: [Tool, string][] = [["flat", "Flat"], ["wall", "Wall"], ["capstone", "Capstone"], ["take", "Take off"]];
  // The tools' help, in strict Simplified Technical English: the player follows it.
  const toolHelp = $derived(tool === "take"
    ? "Click a square to remove the top piece of its stack."
    : `Click a square to put a ${PLAYER_NAMES[player - 1]} ${tool} on top of its stack. Right-click a square to remove the top piece.`);
  // The page's keys and clicks, as the review lists its own (ReviewView's KEYS and MOUSE).
  const CLICKS: [string, string][] = [
    ["Click a square", "Put a piece of the selected player and kind on top of its stack. With Take off, remove the top piece"],
    ["Right-click a square", "Remove the top piece of its stack"],
  ];
  const KEYS: [string, string][] = [
    ["X", "Change the player from White to Black, or from Black to White"],
    ["F", "Select the flat"], ["S", "Select the wall"], ["C", "Select the capstone"],
    ["Delete", "Remove the top piece of the square under the pointer"],
  ];
  const CHOICE = "px-3 py-1 text-sm";
  const pointedLine = $derived(pointed === null ? "" : stackLine(made.size, pointed, made.squares[pointed] ?? []));
</script>

<svelte:window onkeydown={key} />

<!-- A choice of one of the radio groups (the size, the player, the piece, the player to play): the chosen one in the
     accent colour. -->
{#snippet choice(on: boolean, onclick: () => void, label: string)}
  <button type="button" role="radio" aria-checked={on} class={[CHOICE, on && "border-accent text-accent"]} {onclick}>{label}</button>
{/snippet}

<PageMeta title="Board editor · {SITE_NAME}"
          description="Set up any Tak position: choose the size, build each stack piece by piece, and the engine reads it. Then analyze it on the board." />

<main class="box-content grid grid-cols-[minmax(0,1fr)] items-start gap-5 max-w-[1100px] mx-auto my-4 px-4 min-[961px]:grid-cols-[minmax(0,1fr)_minmax(280px,22rem)]">
  {#if editor.failed}
    <p class="text-error col-span-full" role="alert"><AlertText line={engineLine("unstarted", ENGINE_NAME)} /></p>
  {:else}
    <section class="grid gap-2 min-w-0 max-w-[40rem] w-full justify-self-center" aria-label="The position being set up">
      <Board position={shown} onsquare={click} onremove={remove} onpoint={square => (pointed = square)} {named} />
      <p class="min-h-5 text-sm text-muted" aria-live="polite">{pointedLine}</p>
    </section>

    <!-- The hint goes as the player types. Gone at the read, in a press, it would move the buttons from the pointer -->
    <section class="grid gap-4 bg-panel border border-line rounded-lg px-4 py-4" oninput={() => (hint = "")}>
      <h1 class="text-xl font-bold">Board editor</h1>

      <div class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-sm">
        <span>Size</span>
        <span class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Size">
          {#each TRAINED_SIZES as n (n)}
            {@render choice(made.size === n, () => { if (made.size !== n) load(emptyPosition(n)); }, `${n} × ${n}`)}
          {/each}
        </span>
      </div>
      <p class="-mt-2 text-xs text-muted">A change of size clears the board.</p>

      <div class="grid gap-1.5">
        <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Player">
          {#each [1, 2] as const as p (p)}
            {@render choice(player === p, () => { player = p; hint = ""; }, `${PLAYER_NAMES[p - 1]} pieces`)}
          {/each}
        </div>
        <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Piece">
          {#each TOOLS as [t, name] (t)}
            {@render choice(tool === t, () => { tool = t; hint = ""; }, name)}
          {/each}
        </div>
        <p class="text-xs text-muted">{toolHelp}</p>
        {#if hint}<p class="text-xs text-error" role="status">{hint}</p>{/if}
        <EditorKeys keys={KEYS} clicks={CLICKS} touch="On a touch screen, use Take off to remove a piece." />
      </div>

      <div class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-sm">
        <span>To play</span>
        <span class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="To play">
          {#each [1, 2] as const as p (p)}
            {@render choice(made.player === p, () => (made = withPlayer(made, p)), `${PLAYER_NAMES[p - 1]} to play`)}
          {/each}
        </span>
        <label for="move-number">Move number</label>
        <input id="move-number" type="number" min="1" step="1" value={made.number} class={[FIELD, "w-20"]}
               onchange={e => {
                 made = withNumber(made, e.currentTarget.valueAsNumber);
                 e.currentTarget.value = String(made.number); // a number that the editor refuses goes back
               }} />
      </div>
      <p class="-mt-2 text-xs text-muted">At move 1, each player places a flat of the other player. Only the top piece of
        a stack can be a wall or a capstone. The engine counts each player's pieces against the reserves of the size.</p>

      <EditorPosition {editor} engine={ENGINE_NAME} reading={!read}
                      refused={read?.refused == null ? "" : errorSentence(read.refused)}
                      check={reply?.check ?? null} places="squares" {analyzable} over={!!reply?.outcome}
                      buttons={[["Standard start", () => load(emptyPosition(made.size))],
                                ["Remove all pieces", () => load(removeAll(made))]]}>
        Position, in <a href="/notation" target="_blank" rel="noopener noreferrer">TPS</a>
        {#snippet reached()}
          {#if reply?.outcome}<p class="text-sm">The game is over at this position: {outcomeWords(reply.outcome)}.</p>{/if}
        {/snippet}
      </EditorPosition>
    </section>
  {/if}
</main>
