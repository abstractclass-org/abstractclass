<script lang="ts" generics="G extends GameTypes">
  // The card of "learning from mistakes" (docs/design/35-learning-from-mistakes.md, item 3), above the move list: whose
  // mistakes and how far, what the player does next or the verdict, and the buttons of the step. The mode is
  // learn.svelte.ts, and the words are learnText.ts. The card has one height in all its states, so that nothing under
  // it moves: room for three lines of text, for the search's bar and for the buttons, in one row or, in a narrow card,
  // in two.
  import type { GameTypes } from "@abstractclass/analysis/game.ts";
  import type { LearnMode } from "./learn.svelte.ts";
  import { LEARN_BUTTONS, learnButtonText, type LearnButton } from "./learnText.ts";

  interface Props {
    mode: LearnMode<G>;
    side: string; // the name of the side whose mistakes these are
    other: string | null; // the other side's name, or null where the review does not explain its moves ("Review for")
    text: string; // the state's words
    onother: () => void; // the other side's mistakes
  }
  let { mode, side, other, text, onother }: Props = $props();
  const id = $props.id();
  const total = $derived(mode.state?.moments.length ?? 0);
  const buttons = $derived.by(() => {
    const s = mode.state;
    return !s ? [] : LEARN_BUTTONS[s.step].filter(b => b !== "other" || other !== null)
      .map(button => ({ button, words: learnButtonText(button, s, other ?? "") }));
  });
  const ONWARD: LearnButton[] = ["next", "resume"]; // in the accent colour: never the button that gives the answer
  const DO: Record<LearnButton, () => void> = {
    back: () => mode.toMistake(), resume: () => mode.toMistake(), solution: () => void mode.solution(), skip: () => mode.skip(),
    next: () => mode.next(), again: () => mode.again(), other: () => onother(),
  };
</script>

<!-- A click does not focus a button, as in the move list, so that the page's keys stay on the game. The Tab key reaches the
     buttons. The text is the status region: a screen reader says each new state, and not the buttons with it. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class="@container/learn flex-none mb-3 px-3 py-2 border border-line rounded-md text-sm bg-(--table-bg) [--muted:var(--table-muted)]" aria-labelledby="{id}-title"
         data-learn={mode.state?.step} onmousedown={e => e.preventDefault()}>
  <div class="flex items-center gap-2">
    <h3 id="{id}-title" class="font-semibold truncate">{side}'s mistakes</h3>
    {#if total}<span class="flex-none text-muted tabular-nums">{Math.min((mode.state?.at ?? 0) + 1, total)} / {total}</span>{/if}
    <button type="button" class="flex-none ml-auto px-2 py-0.5 text-xs" onclick={() => mode.close()}>Close</button>
  </div>
  <p id="{id}-text" class="h-[3.75rem] mt-1 leading-5" role="status">{text}</p>
  <div class="h-[3px] my-1.5 rounded-sm overflow-hidden">
    {#if mode.progress !== null}
      <div class="h-full rounded-sm bg-panel-2" role="progressbar" aria-labelledby="{id}-text" aria-valuemin="0" aria-valuemax="100"
           aria-valuenow={Math.round(100 * mode.progress)}>
        <div class="h-full bg-accent transition-[width] duration-200" style:width="{100 * mode.progress}%"></div>
      </div>
    {/if}
  </div>
  <div class="flex flex-wrap content-start gap-1.5 h-[3.625rem] @min-[19.5rem]/learn:h-[1.625rem]">
    {#each buttons as { button, words } (button)}
      <button type="button" class={["px-2.5 py-0.5 h-[1.625rem] text-xs whitespace-nowrap", ONWARD.includes(button) && "btn-primary"]} onclick={DO[button]}>
        {words}
      </button>
    {/each}
  </div>
</section>
