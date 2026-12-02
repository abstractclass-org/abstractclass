<script lang="ts">
  // The engine measure on a visitor's device (packages/measure; Hedge School's docs/decisions/engine.md, "The engine
  // measure on a visitor's device"): the review's speed for each pool size, with Takumi. No page links to it, and it is
  // noindex. Mistak's part is its MeasureSite (lib/analysis/measureSite.ts). Mistak's engine runs on the processor only
  // until the GPU's path is measured (abscls-shfz.18.28): its build has no GPU module, so the measure's GPU part does
  // not run and says so.
  import MeasurePage from "@abstractclass/measure/MeasurePage.svelte";
  import { measureSite } from "#lib/analysis/measureSite.ts";
  import { SITE_NAME, SITE_VERSION } from "#lib/site.ts";
  import TEST_GAME from "#lib/review/fixtures/test-game.ptn?raw";

  const site = () => measureSite(TEST_GAME, SITE_VERSION);
</script>

<MeasurePage name={SITE_NAME} {site} />
