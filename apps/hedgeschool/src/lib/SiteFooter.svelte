<script lang="ts">
  // Hedge School's footer (the package's SiteFooter.svelte), with Enclosure's designer as the credit.
  import SiteFooter from "@abstractclass/site/SiteFooter.svelte";
  import { SITE_COPYRIGHT, SITE_NAME, SITE_VERSION } from "#lib/edition.ts";
</script>

<SiteFooter name={SITE_NAME} version={SITE_VERSION} copyright={SITE_COPYRIGHT}
            credit="Enclosure by webgoatguy" />
