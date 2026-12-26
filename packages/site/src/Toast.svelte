<script lang="ts">
  // A note in a box at the foot of the window (a toast, as Gmail's "Link copied"), that says what an action did or why
  // it failed: the Export menu's, and the move menu's image. `text`: none, or "", for no toast. `action`: a button beside
  // the text, such as "Save image" where the clipboard refuses an image. `onclose`: the × that closes it, none while the
  // action runs. With `onclose`, it also closes itself, `ms` after its text shows: by default 4 seconds, and 10 for a
  // longer text, which takes longer to read. `ms` null: it stays until the page or the × takes it away
  // (NotKeptNote.svelte in packages/review). On a phone it shows above the step bar (--step-dock, review.css in
  // packages/review), which is fixed at the window's foot there: over the bar, it would cover the steps and the button
  // that it answers.
  //
  // The page renders the toast from its opening on, with no text. Its status is then in the page before the text comes,
  // so that a screen reader says the text (W3C's technique ARIA22: https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22).
  // The empty status has no size, and moves nothing.
  import { tick } from "svelte";
  import { ALERT_DELAY } from "./alertDelay.ts";

  let { text = "", failed = false, action, onclose, ms }:
    { text?: string; failed?: boolean; action?: { label: string; onclick: () => void }; onclose?: () => void; ms?: number | null } = $props();

  // A toast can come into the page with its text, as on a board that opens with a note. It then holds the text back for
  // ALERT_DELAY, as React Aria's LiveAnnouncer does after it adds its status. With no window (a render in Node) it
  // holds nothing back.
  let held = $state(typeof window !== "undefined");
  $effect(() => {
    const timer = setTimeout(() => (held = false), ALERT_DELAY);
    return () => clearTimeout(timer);
  });
  const shown = $derived(held ? "" : text);

  const wait = $derived(ms === undefined ? (shown.length > 40 ? 10000 : 4000) : ms);
  $effect(() => {
    void text; // a new toast with the same text, as of a second image copied, has the whole time again
    if (!shown || !onclose || wait === null) return;
    const timer = setTimeout(onclose, wait);
    return () => clearTimeout(timer);
  });

  // A button of the toast that leaves the page while it holds the focus would leave the focus on the page's body, and
  // the next Tab would start at the top. So the focus goes back to where it was before the toast took it. Where that
  // element is gone or disabled, it goes to the nearest control before the toast that takes it, or after it. Only for a
  // player at the keys: a mouse gives a button the focus too, and there the focus stays the browser's.
  let status: HTMLElement;
  let before: HTMLElement | null = null; // what had the focus before the toast
  let byKey = false; // a key gave the toast its focus, or pressed its button last
  function took({ target, relatedTarget }: FocusEvent) {
    byKey = (target as Element).matches(":focus-visible");
    if (relatedTarget && !status.contains(relatedTarget as Node)) before = relatedTarget as HTMLElement;
  }
  /** The click of a button of the toast, which runs `run`. A click by key has no count of clicks (`detail`). */
  const pressed = (run: () => void) => (e: MouseEvent) => {
    byKey = e.detail === 0;
    run();
  };
  const TABBABLE = "a[href], button, input, select, textarea, summary, [tabindex]";
  /** Gives `el` the focus, and says whether it took it: one that is gone, hidden or disabled does not. */
  function tryFocus(el: HTMLElement | null) {
    el?.focus();
    return !!el && document.activeElement === el;
  }
  function giveBack(to: HTMLElement | null) {
    if (tryFocus(to)) return;
    const all = [...document.querySelectorAll<HTMLElement>(TABBABLE)].filter(el => el.tabIndex >= 0);
    const earlier = all.filter(el => status.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING);
    [...earlier.reverse(), ...all.slice(earlier.length)].some(tryFocus);
  }
  // Before each change of what the toast shows
  $effect.pre(() => {
    void [action, onclose];
    const to = before;
    if (!shown) before = null; // the next toast has nothing to do with this one's
    if (!byKey || !status?.contains(document.activeElement)) return;
    void tick().then(() => {
      if (status?.isConnected && document.activeElement === document.body) giveBack(to);
    });
  });
</script>

<div class="fixed bottom-5 one-column-on-screen:bottom-[calc(var(--step-dock,0px)+1.25rem)] left-1/2 -translate-x-1/2 z-50
            w-max max-w-[min(32rem,calc(100vw-2rem))]"
     role="status" aria-live="polite" bind:this={status} onfocusin={took}>
  {#if shown}
    <div class="flex items-start gap-3 px-4 py-2.5 raised rounded-lg text-sm">
      <p class={failed ? "error-quote" : "text-ink"}>{shown}</p>
      {#if action}<button type="button" class="flex-none px-2 py-0 text-sm" onclick={pressed(action.onclick)}>{action.label}</button>{/if}
      {#if onclose}<button type="button" class="-mr-1 px-1.5 py-0 text-muted bg-transparent border-0" aria-label="Close"
                           onclick={pressed(onclose)}>×</button>{/if}
    </div>
  {/if}
</div>
