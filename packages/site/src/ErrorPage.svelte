<script lang="ts">
  // Each site's error page (pageError.ts), in the site's frame: SvelteKit shows it in the place of a page that failed.
  // Its line tells the player what failed and its link or button what to do. The button loads the page again, as the
  // load notice's does (loadNotice.ts). That notice stands down while this page shows, so that a full load of a page
  // whose code fails says so once. The page stays out of search results.
  import { onMount } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { navigating, page } from "$app/state";
  import PageMeta from "./PageMeta.svelte";
  import { ALERT_DELAY, LOAD_NOTICE, standDown } from "./loadNotice.ts";
  import { HOME_ACTION, NOT_LOADED_LINE, errorLine } from "./pageError.ts";
  import { PROSE } from "./prose.ts";

  let { site }: { /** The site's name, for the page's title. */ site: string } = $props();
  const line = $derived(errorLine(page.status, page.error));

  // Each page that fails is announced once to a screen reader. By a link, SvelteKit's announcer tells the page's title.
  // It is silent at a full load, at the first link after a full load that failed, and where its text stays the same
  // (the same failure twice). There the alert says the line. The alert is empty first and gets the line ALERT_DELAY
  // later, because a screen reader announces a change of an alert that it knows (loadNotice.ts). It is hidden from
  // sight and apart from the heading, which so shows at once and keeps its name in Chromium's accessibility tree.
  /** How long the alert keeps the line, in milliseconds, so that a player who reads through the page meets the line
   *  once. The time is React Aria's (LIVEREGION_TIMEOUT_DELAY in its LiveAnnouncer.tsx). */
  const ALERT_STAYS = 7000;
  const byLink = navigating.to !== null;
  let alertText = $state(""), announced = "", timer: ReturnType<typeof setTimeout> | undefined;
  const announcerText = () => document.getElementById("svelte-announcer")?.textContent.trim() ?? "";
  /** Empties the alert, then gives it the line, unless `silent` says that the player has heard of this failure. */
  function announce(silent: () => boolean) {
    clearTimeout(timer);
    alertText = "";
    timer = setTimeout(() => {
      if (silent()) return;
      alertText = line.text;
      timer = setTimeout(() => { alertText = ""; }, ALERT_STAYS);
    }, ALERT_DELAY);
  }
  onMount(() => {
    const said = standDown();
    // By a link, afterNavigate comes next. The announcer still has the text of the page before.
    announced = announcerText();
    if (!byLink && line === NOT_LOADED_LINE) announce(() => said);
    return () => clearTimeout(timer);
  });
  afterNavigate(({ type }) => {
    if (type === "enter") return; // a full load: onMount's
    announce(() => {
      const before = announced;
      announced = announcerText();
      return announced !== before;
    });
  });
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
