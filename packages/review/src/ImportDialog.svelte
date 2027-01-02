<script lang="ts">
  // The Analysis board's Import (Hedge School's design 21, item 5), from its New menu: a position, moves, or both
  // pasted. Lichess's Analysis board takes a FEN and a PGN apart: here a position and the moves from it, both in the
  // site's notation. The page checks them as an import is checked (`onimport`, which throws an Error that says what is
  // wrong), and gives the call that opens them. An analysis file has its own Load. Each site gives its board editor's
  // address, its examples, and the word for its moves in a plain list.
  import { Dialog } from "bits-ui";
  import { wholeSentence } from "@abstractclass/engine/errors.ts";
  import type { ImportBox } from "@abstractclass/record/record.ts";
  let { open = $bindable(false), editor, positionExample, movesExample, moveWord, onimport }: {
    open?: boolean;
    editor: string; // the board editor's address, from the position on screen
    positionExample: string; // the position field's placeholder
    movesExample: string; // the moves field's placeholder
    moveWord: string; // the moves of a plain list: Hedge School's "edges", Cyanotype's "moves"
    // The position with its spaces made single. An error's `box` says which box it is about, where the site can tell
    // (@abstractclass/record/record.ts, aboutBox). It opens nothing itself: it gives the call that does.
    onimport: (position: string, moves: string) => Promise<() => void>;
  } = $props();

  const texts = $state<Record<ImportBox, string>>({ position: "", moves: "" }); // what each box holds
  /** The texts of the check that runs, or null. A dialog that closes, or whose page goes, leaves its check: the answer
   *  then opens nothing and shows nothing, also when the player has opened the dialog again. */
  let check = $state.raw<Record<ImportBox, string> | null>(null);
  $effect(() => (open ? () => { check = null; } : undefined));
  /** The last Import's problem, and the boxes that it marks: the one that it is about, else each that held text. */
  let problem = $state.raw<{ text: string; boxes: ImportBox[] } | null>(null);
  const marks = (box: ImportBox) => !!problem?.boxes.includes(box);
  /** A change of a marked box takes the problem away, as in the Review tab. A change of the other box leaves it. */
  const typed = (box: ImportBox) => { if (marks(box)) problem = null; };

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const sent = check = { ...texts };
    problem = null; // the old line leaves the page during the await, so a screen reader says the same problem again
    try {
      const opens = await onimport(sent.position.trim().replace(/\s+/g, " "), sent.moves);
      // A change of a box during the check: the answer is about a text that is gone, and the dialog keeps the new one
      if (check === sent && texts.position === sent.position && texts.moves === sent.moves) opens();
    } catch (e) {
      const { message, box } = e as Error & { box?: ImportBox };
      const held = (["position", "moves"] as const).filter(b => sent[b].trim());
      const boxes = box && held.includes(box) ? [box] : held;
      // A change of a marked box during the check takes the problem away too: the text that was wrong is gone.
      if (check === sent && boxes.every(b => texts[b] === sent[b])) problem = { text: wholeSentence(message), boxes };
    } finally {
      if (check === sent) check = null;
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Portal>
    <Dialog.Overlay class="dialog-overlay" />
    <Dialog.Content class="dialog-box w-[min(94vw,34rem)]">
      <Dialog.Title class="mb-2 font-semibold">Import a position or moves</Dialog.Title>
      <!-- A problem marks its box with a red border and comes first in the box's description. -->
      <form onsubmit={submit}>
        <label for="board-position" class="block text-sm">Position</label>
        <p id="board-position-hint" class="mb-1 text-xs text-muted">Leave it empty for the standard start. Or set one up in the
          <a href={editor}>board editor</a>.</p>
        <input id="board-position" bind:value={texts.position} oninput={() => typed("position")} spellcheck="false" autocomplete="off"
               aria-invalid={marks("position")}
               aria-describedby={marks("position") ? "board-problem board-position-hint" : "board-position-hint"}
               class="w-full mb-3 px-2.5 py-1.5 font-mono text-sm bg-page text-ink border border-line aria-invalid:border-(--error) rounded focus:outline-2 focus:outline-accent"
               placeholder={positionExample} />
        <label for="board-record" class="block text-sm">Moves</label>
        <p id="board-record-hint" class="mb-1 text-xs text-muted">The moves played from the position: a game record, finished or not, or a plain
          list of {moveWord}, in the <a href="/notation" target="_blank" rel="noopener noreferrer">notation</a>.</p>
        <textarea id="board-record" rows="4" bind:value={texts.moves} oninput={() => typed("moves")} spellcheck="false"
                  aria-invalid={marks("moves")}
                  aria-describedby={marks("moves") ? "board-problem board-record-hint" : "board-record-hint"}
                  class="w-full px-2.5 py-2 font-mono text-sm/[1.4] bg-page text-ink border border-line aria-invalid:border-(--error) rounded resize-y focus:outline-2 focus:outline-accent"
                  placeholder={movesExample}></textarea>
        {#if problem}<p id="board-problem" class="mt-1.5 text-sm error-quote" role="alert">{problem.text}</p>{/if}
        <div class="flex flex-wrap items-center gap-3 mt-2">
          <button class="btn-primary" type="submit" disabled={(!texts.moves.trim() && !texts.position.trim()) || !!check}>{check ? "Checking…" : "Import"}</button>
          <Dialog.Close type="button" class="ml-auto px-3 py-1 text-sm">Cancel</Dialog.Close> <!-- not the form's submit -->
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
