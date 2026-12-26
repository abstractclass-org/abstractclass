<script lang="ts">
  // Each site's error page (pageError.ts), in the site's frame: SvelteKit shows it in the place of a page that failed.
  // Its line tells the player what failed and its link or button what to do. The button loads the page again, as the
  // load notice's does (loadNotice.ts). That notice stands down while this page shows, so that a full load of a page
  // whose code fails says so once. The page stays out of search results.
  import { onMount } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import PageMeta from "./PageMeta.svelte";
  import { ALERT_DELAY } from "./alertDelay.ts";
  import { LOAD_NOTICE, standDown } from "./loadNoticeWords.ts";
  import { HOME_ACTION, errorLine } from "./pageError.ts";
  import { PROSE } from "./prose.ts";

  let { site }: { /** The site's name, for the page's title. */ site: string } = $props();
  const line = $derived(errorLine(page.status, page.error));

  // Each page that fails is announced to a screen reader. By a link, SvelteKit's announcer tells the page's title. The
  // alert says the line where the announcer does not tell the failure:
  // - at a full load. For an address that a site does not have, Cloudflare sends an empty page (404.html), and the
  //   scripts put the line in it: a screen reader that starts to read at once can find nothing there,
  // - at the first link after a full load that failed, and where the announcer's text stays the same (the same failure
  //   twice),
  // - where a page stops as it renders, or later: this page comes in after the announcer's turn. After a link, the
  //   announcer has then told the title of the page before.
  // The alert is empty first and gets the line ALERT_DELAY later (alertDelay.ts says why). It is hidden from sight and
  // apart from the heading, which so shows at once and keeps its name in Chromium's accessibility tree.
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
    // At a full load the load notice can have said the line. Where a link's page failed before it rendered,
    // afterNavigate comes next and starts anew.
    if (!standDown()) announce();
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
