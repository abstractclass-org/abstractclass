<script lang="ts">
  // Each site's error page (pageError.ts), in the site's frame: SvelteKit shows it in the place of a page that failed.
  // Its line tells the player what failed and its link or button what to do. The button loads the page again, as the
  // load notice's does (loadNotice.ts). That notice stands down while this page shows, so that a full load of a page
  // whose code fails says so once. The page stays out of search results.
  import { onMount } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import PageMeta from "./PageMeta.svelte";
  import { ALERT_DELAY, LOAD_NOTICE, standDown } from "./loadNotice.ts";
  import { HOME_ACTION, NOT_FOUND_LINE, errorLine } from "./pageError.ts";
  import { PROSE } from "./prose.ts";

  let { site }: { /** The site's name, for the page's title. */ site: string } = $props();
  const line = $derived(errorLine(page.status, page.error));

  // Each page that fails by a link is announced once to a screen reader. SvelteKit's announcer tells the page's title.
  // It is silent at the first link after a full load that failed, and where its text stays the same (the same failure
  // twice). There the alert says the line. The announcer is silent at a full load too: there the alert says the line,
  // but for an address that the site does not have: that page takes the place of no other. The alert is empty first and
  // gets the line ALERT_DELAY later (loadNotice.ts says why). It is hidden from sight and apart from the heading, which
  // so shows at once and keeps its name in Chromium's accessibility tree.
  /** How long the alert keeps the line, in milliseconds, so that a player who reads through the page meets the line
   *  once. The time is React Aria's (LIVEREGION_TIMEOUT_DELAY in its LiveAnnouncer.tsx). */
  const ALERT_STAYS = 7000;
  let alertText = $state(""), timer: ReturnType<typeof setTimeout> | undefined;
  const announcerText = () => document.getElementById("svelte-announcer")?.textContent.trim() ?? "";
  /** Empties the alert, then gives it the line, unless the announcer gets a new text meanwhile. */
  function announce() {
    const before = announcerText();
    clearTimeout(timer);
    alertText = "";
    timer = setTimeout(() => {
      if (announcerText() !== before) return;
      alertText = line.text;
      timer = setTimeout(() => { alertText = ""; }, ALERT_STAYS);
    }, ALERT_DELAY);
  }
  onMount(() => {
    // For a full load: the load notice can have said the line. By a link, afterNavigate comes next and starts anew.
    if (!standDown() && line !== NOT_FOUND_LINE) announce();
    return () => clearTimeout(timer);
  });
  // The announcer still has its old text here: SvelteKit calls each afterNavigate in one go, and the announcer's own
  // changes a state, which reaches the page after them.
  afterNavigate(({ type }) => { if (type !== "enter") announce(); });
</script>

<PageMeta title="{line.title} · {site}" noindex />

<main class={PROSE} data-error-page>
  <h1>{line.text}</h1>
  {#if line.action === "reload"}
    <p><button class="btn-primary" type="button" onclick={() => location.reload()}>{LOAD_NOTICE.action}</button></p>
  {:else}
    <p><a href="/">{HOME_ACTION}</a></p>
  {/if}
  <div class="sr-only" role="alert">{alertText}</div>
</main>
