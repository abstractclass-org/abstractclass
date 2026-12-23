<script lang="ts">
  // The Export menu (Hedge School's designs 13 and 21), the same on the review page, on the Analysis board, and beside
  // each game on Hedge School's home page: each page gives its entries (exports.ts). A note says what it did, or why it
  // failed, in a box at the foot of the window (a toast, as Gmail's "Link copied"): beside the button, in a game's row
  // or the review's bar, it had no room for the link's length or a warning. It opens only once the game's review is
  // done (`ready`): before, `why` says what to do. In the step bar its button is an icon (`icon`), as New's beside it,
  // so that the bar's tools fit beside the steps on a phone (Hedge School's design 06, item 4). In a game's row it keeps
  // its word. `ontrack` takes each export done, for a site's analytics. An export that fails shows the site's line, in
  // strict Simplified Technical English (exports.ts, exportFailure): a failure that the player can mend gives its own,
  // such as a browser that blocks the partner's tab, and an engine that failed gives the engine's. Any other gives
  // EXPORT_FAILED: its message is the code's, and the page does not show it. `onfail` takes the error for the site's
  // error report, but not of a failure that the player can mend.
  // `light`, for a list with a menu in each row (GameList.svelte): a plain button with the trigger's look, name and
  // attributes stands in for the menu until its first use, so that a list of 500 games builds no menu that nobody
  // opens. The button's own click (a native button's click comes from a mouse, a tap, Enter and Space) puts the menu in
  // its place, open: the swap comes after the click, so a tap never loses its click to an element that changed under it
  // between its pointerdown and its click. ArrowDown, which opens bits-ui's trigger too, does the same at its keydown:
  // no click follows a key. The menu then puts the focus where it always does, and gives it back to its trigger as it
  // closes.
  import { DropdownMenu } from "bits-ui";
  import Icon from "@abstractclass/site/Icon.svelte";
  import Toast from "@abstractclass/site/Toast.svelte";
  import { exportFailure, type ExportItem, type ExportKind, type ExportResult } from "./exports.ts";
  let { run, items, side = "top", icon = false, ready = true, why = "", light = false, ontrack, onfail }:
    { run: (kind: ExportKind) => Promise<ExportResult | void>; items: ExportItem[]; side?: "top" | "bottom"; icon?: boolean;
      ready?: boolean; why?: string; light?: boolean;
      ontrack?: (kind: ExportKind, result: ExportResult | void) => void;
      onfail?: (error: unknown, kind: "export") => void } = $props();
  let note = $state(""), failed = $state(false), busy = $state(false);
  // The menu is in the page (`live`) from the start, or, light, from the first click of its stand-in (`woken`).
  let woken = $state(false), open = $state(false);
  const live = $derived(!light || woken);
  const wake = () => { woken = true; open = true; };
  // The trigger's state, name and look, the same on the stand-in. The icon's tooltip names the button while it opens:
  // before, the box's title says why it does not.
  const off = $derived(busy || !ready);
  const face = $derived({ disabled: off, "aria-label": icon ? "Export" : undefined,
                          title: icon && ready ? "Export" : undefined,
                          class: ["data-[state=open]:border-accent data-[state=open]:text-accent",
                                  icon ? "btn-icon" : "px-2 py-0 text-xs"] });

  async function choose(kind: ExportKind, done: string) {
    busy = true;
    note = "";
    failed = false;
    try {
      const r = await run(kind);
      note = r?.note || done;
      ontrack?.(kind, r);
    } catch (e) {
      const { line, report } = exportFailure(e);
      note = line;
      failed = true;
      if (report) onfail?.(e, "export");
    } finally {
      busy = false;
    }
  }
</script>

<span class="flex items-center gap-1.5" title={ready ? undefined : why}>
  {#if !ready && why}<span class="sr-only">{why}</span>{/if}
  {#if live}
    <DropdownMenu.Root bind:open>
      <DropdownMenu.Trigger {...face}>
        {#if icon}<Icon name="export" />{:else}Export{/if}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content {side} align="end" sideOffset={4}
                              class="z-10 min-w-72 max-w-[90vw] menu-box">
          {#each items as [kind, label, hint, done] (kind)}
            <DropdownMenu.Item class="menu-item" onSelect={() => choose(kind, done)}>
              {label}{#if hint}<span class="block text-xs text-muted">{hint}</span>{/if}
            </DropdownMenu.Item>
          {/each}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  {:else}
    <!-- The stand-in: the role, name and attributes of bits-ui's closed DropdownMenu.Trigger, with no menu. They copy
         its trigger's `props` in bits-ui 2.19.3 (dist/bits/menu/menu.svelte.js, DropdownMenuTriggerState) but its id:
         a bits-ui that changes them fails export-first-use.spec.ts's case of the row's tree and attributes. -->
    <button type="button" {...face} aria-haspopup="menu" aria-expanded="false" data-state="closed"
            data-disabled={off ? "" : undefined} data-dropdown-menu-trigger=""
            onclick={wake} onkeydown={e => { if (e.key === "ArrowDown") { e.preventDefault(); wake(); } }}>
      {#if icon}<Icon name="export" />{:else}Export{/if}
    </button>
  {/if}
</span>
{#if busy || note}
  <Toast text={busy ? "Exporting…" : note} {failed} onclose={busy ? undefined : () => (note = "")} />
{/if}
