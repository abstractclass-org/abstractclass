<script lang="ts">
  // The site's frame (design 33): Hedge School's header, page area, theme, page metadata and site menu
  // (packages/site), with Cyanotype's name, links and keys. The analytics, as Hedge School's (design 33, "Analytics"),
  // and in a build that stores practice games, Hedge School's consent banner for its one purpose, the random number
  // that links the games (Hedge School's design 25).
  import "../app.css";
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { holdsGame } from "@abstractclass/site/addressHash.ts";
  import { removeUnreadResults } from "@abstractclass/analysis/cache.ts";
  import { ASKS_CONSENT, analytics, consentChosen, startAnalytics } from "#lib/analytics.svelte.ts";
  import { flushPractice } from "#lib/practice/send.ts";
  import ConsentBanner from "@abstractclass/site/ConsentBanner.svelte";
  import favicon from "#lib/assets/favicon.svg";
  import Logo from "#lib/brand/Logo.svelte";
  import { ENGINE_FILES, ENGINE_NAME, PLACES_KEY, SITE_NAME, SITE_ORIGIN, THEME_KEY } from "#lib/site.ts";
  import JamHeader from "@abstractclass/site/JamHeader.svelte";
  import SiteFrame from "@abstractclass/site/SiteFrame.svelte";
  import SiteHead from "@abstractclass/site/SiteHead.svelte";
  import SupportDialog from "@abstractclass/site/SupportDialog.svelte";
  import { Support } from "@abstractclass/site/support.svelte.ts";

  let { children } = $props();

  // Ko-fi's tip panel, in the site's own dialog (SupportDialog), as Hedge School's (design 33, "Support Us"). Opening
  // it counts: the tips are Ko-fi's.
  const support = new Support(analytics);
  // What the tips pay for: the engine's training and the site. Two lines, in Linux's font too, so that the dialog fits
  // a window of 1,280 × 900 with no scroll bar of its own, as Hedge School's (design 33, "Support Us").
  const SUPPORT_WORDS = `${SITE_NAME} is free. Tips through Ko-fi train ${ENGINE_NAME} and run the site.`;

  // The visit counts start here, unless the address holds a game after its `#` (holdsGame): the page that takes it out
  // of the address starts them then (Hedge School's design 22). The import page always takes its game out first, and
  // starts them itself. The banner shows in the browser only, never in the prerendered page.
  let mounted = $state(false);
  onMount(() => {
    mounted = true;
    if (page.route.id !== "/import" && !holdsGame(location.hash)) startAnalytics();
    void flushPractice(); // the practice games that could not be sent before (Hedge School's design 25)
    // The stored analyses that no reader reads: once after a change of their shape, and an earlier engine's that no
    // stored game needs, once after a change of the engine or of what the games need (Hedge School's design 20). The
    // removal's code loads only then, when the page is idle.
    removeUnreadResults(ENGINE_FILES, () => import("#lib/game/earlierResults.ts"));
  });
</script>

<!-- The icons, the logo (design 33, "The logo"), and the link previews' tags that every page shares (Hedge School's
     design 23). scripts/brand.mjs draws the preview picture from src/lib/brand/card.ts. -->
<SiteHead {favicon} name={SITE_NAME} origin={SITE_ORIGIN}
          imageAlt="Cyanotype: learn Blueprints. The logo, and a corner of a board with Blue's and Red's cells." />

<SiteFrame origin={SITE_ORIGIN} themeKey={THEME_KEY} placesKey={PLACES_KEY}>
  {#snippet header()}
    <JamHeader name={SITE_NAME} support={support.show}>{#snippet logo()}<Logo size={28} />{/snippet}</JamHeader>
  {/snippet}
  {@render children()}
</SiteFrame>

<!-- The logo at 56 pixels, where Hedge School's dialog has its collie. -->
{#snippet supportMark()}<Logo size={56} />{/snippet}
<SupportDialog bind:open={support.open} site={SITE_NAME} mark={supportMark}
               description={SUPPORT_WORDS} />

<!-- The card's logo, at 48 pixels, as Hedge School's card has its collie. -->
{#snippet logo()}<Logo size={48} />{/snippet}
{#if mounted && ASKS_CONSENT && !consentChosen()}<ConsentBanner {analytics} site={SITE_NAME} title="Help Cyanotype get better" mark={logo} />{/if}
