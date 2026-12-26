<script lang="ts">
  // Each site's error page (pageError.ts), in the site's frame: SvelteKit shows it in the place of a page that failed.
  // Its line tells the player what failed and its link or button what to do. The button loads the page again, as the
  // load notice's does (loadNotice.ts). That notice stands down while this page shows, so that a full load of a page
  // whose code fails says so once. The page stays out of search results.
  import { onMount } from "svelte";
  import { beforeNavigate } from "$app/navigation";
  import { navigating, page } from "$app/state";
  import PageMeta from "./PageMeta.svelte";
  import { LOAD_NOTICE, standDown } from "./loadNotice.ts";
  import { HOME_ACTION, NOT_LOADED_LINE, errorLine } from "./pageError.ts";
  import { PROSE } from "./prose.ts";

  let { site }: { /** The site's name, for the page's title. */ site: string } = $props();
  const line = $derived(errorLine(page.status, page.error));
  onMount(standDown);
  // By a link, SvelteKit's announcer tells a screen reader the page's title. It says nothing at a full load, where the
  // notice that stands down had the role alert: there the line has it. The role is around the heading, not in it: a
  // heading that holds an alert has no name in Chromium's accessibility tree.
  let byLink = $state(navigating.to !== null);
  beforeNavigate(() => { byLink = true; });
</script>

<PageMeta title="{line.title} · {site}" noindex />

<main class={PROSE} data-error-page>
  <div role={!byLink && line === NOT_LOADED_LINE ? "alert" : undefined}><h1>{line.text}</h1></div>
  {#if line.action === "reload"}
    <p><button class="btn-primary" type="button" onclick={() => location.reload()}>{LOAD_NOTICE.action}</button></p>
  {:else}
    <p><a href="/">{HOME_ACTION}</a></p>
  {/if}
</main>
