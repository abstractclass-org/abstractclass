<script module lang="ts">
  /** The look of the editor's fields: the position's, and each site's numbers. */
  export const FIELD = "px-2 py-1 bg-page text-ink border border-line rounded focus:outline-2 focus:outline-accent";
</script>

<script lang="ts">
  // The end of a board editor's panel (Hedge School's design 21, item 10), on every site: the position's field with
  // Copy, Analyze with the site's other buttons, that the browser refused Copy, why the field's text does not read, and
  // what the engine says of the position (PositionCheckStatus). The texts stand under the buttons. A press on a button
  // takes the focus from the field, which reads its text then. A line that came in above the button would move it away
  // before the release, and the browser would send no click. The reason stands apart from the field, so it is also the
  // field's description.
  // `children` is the field's label. `over`: the game is over at the position, and `reached` follows the line for a
  // position that a game reaches. `engine` is the site's name for its engine, as engineLine takes it. `ontype`: the
  // player types in the field. The page then takes away its line about a click on the board, which stands above the
  // buttons: gone at the field's read, in a press, it would move them from the pointer.
  import { onMount, tick, type ComponentProps, type Snippet } from "svelte";
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import { engineLine } from "@abstractclass/site/engineLines.ts";
  import type { BoardEditor } from "./editor.svelte.ts";
  import PositionCheckStatus from "./PositionCheckStatus.svelte";
  let { editor, children, over, buttons, reached, engine, ontype, ...status }:
    { editor: BoardEditor<unknown>; engine?: string; ontype: () => void;
      children: Snippet; over: boolean; buttons: [string, () => void][]; reached?: Snippet }
    & Omit<ComponentProps<typeof PositionCheckStatus>, "children" | "failure"> = $props();

  // A player can click in the prerendered field, still empty, before this code runs. The first position then comes in
  // under the caret, and a paste would land behind it. So the field's text is selected once, as the page opens, and a
  // paste takes its place. No later write selects it: the caret stays after Enter.
  let input: HTMLInputElement, analyze: HTMLButtonElement, said: HTMLDivElement;
  // The height that the texts keep from the start of a press to its click. The press takes in the field's text, and
  // the engine's reasons for the position before then go. On a page scrolled to its end, a shorter page would move the
  // buttons down, away from the pointer, and the browser would send no click.
  let room = $state(0);
  // A press can end with no click: a right click, or a finger that moves off. So the room also goes some time after the
  // pointer's up, and not at once: a finger's click is an event of its own, which comes after the up. A system's own
  // menu can take the up of a right click: its `contextmenu` counts as the up.
  let up: ReturnType<typeof setTimeout> | undefined;
  const free = () => { room = 0; };
  const ended = () => { clearTimeout(up); up = setTimeout(free, 500); };
  /** Copy. Where the browser refuses the clipboard, the position in the field is selected for the player to copy. */
  async function copy() {
    await editor.copy();
    if (!editor.copyRefused?.inField) return;
    input.focus();
    input.select();
  }
  onMount(() => {
    if (input.value) return; // the player typed a text before this code ran (BoardEditor.open reads it)
    void tick().then(() => { if (document.activeElement === input) input.select(); });
  });
</script>

<!-- A click or a letter anywhere else ends the wait of a press on Analyze -->
<svelte:window onclick={e => { free(); if (!analyze.contains(e.target as Node)) editor.stay(); }} oninput={editor.stay}
               onpointerdown={() => { clearTimeout(up); room = said.getBoundingClientRect().height; }}
               onpointerup={ended} oncontextmenu={ended} onpointercancel={free}
               onchange={editor.allowPress} />

<div class="grid gap-1">
  <label for="position-text" class="text-sm">{@render children()}</label>
  <!-- The field starts at no width and grows to fill the row (w-0, flex-1). At its default width of 20
       characters it would set the panel's least width, wider than the panel at 320 pixels. -->
  <span class="flex gap-1.5">
    <input id="position-text" bind:this={input} bind:value={editor.field} spellcheck="false" autocomplete="off" class={[FIELD, "flex-1 w-0 font-mono text-sm aria-invalid:border-(--error)"]}
           aria-invalid={!!editor.fieldError} aria-describedby={editor.fieldError ? "position-problem" : undefined}
           oninput={ontype} onchange={editor.readField} />
    <button type="button" class="text-sm" onclick={copy}>{editor.copied ? "Copied" : "Copy"}</button>
  </span>
  <p class="text-xs text-muted">Paste a position here to set it up.</p>
</div>

<div class="flex flex-wrap items-center gap-2">
  <button type="button" class="btn-primary" bind:this={analyze} disabled={!editor.pressable}
          onclick={() => { if (!editor.analyze()) input.focus(); }}
          title={editor.pressable ? "Open the Analysis board from this position" : over ? "The game is over at this position" : "Analyze a position that a game can reach"}>Analyze</button>
  {#each buttons as [name, onclick] (name)}
    <button type="button" class="text-sm" onclick={() => editor.press(onclick)}>{name}</button>
  {/each}
</div>

<div class="grid content-start gap-4" bind:this={said} style:min-height="{room}px">
  <!-- A new line for each refusal. It stands first, where the press on Copy was: a reason can take seven lines -->
  {#key editor.copyRefused}
    {#if editor.copyRefused}
      <p class="text-xs error-quote" role="alert"><AlertText line={editor.copyRefused.line} /></p>
    {/if}
  {/key}
  <!-- A new line for each text that does not read, also for the same reason: a screen reader says it again -->
  {#key editor.fieldError}
    {#if editor.fieldError}
      <p id="position-problem" class="text-xs error-quote" role="alert"><AlertText line={editor.fieldError.reason} /></p>
    {/if}
  {/key}

  <!-- Where no line judges the position (BoardEditor.showsAnswer), the lines on the engine itself stay -->
  <PositionCheckStatus {...status} {...(editor.showsAnswer ? {} : { refused: "", check: null })}
    failure={editor.broken ? engineLine("error", engine) : ""} children={reached} />
</div>
