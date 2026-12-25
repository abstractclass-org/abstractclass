<script lang="ts">
  // Mistak's footer (the package's SiteFooter.svelte), with Tak's home as the credit. Tak's players meet on
  // playtak.com.
  import SiteFooter from "@abstractclass/site/SiteFooter.svelte";
  import { SITE_COPYRIGHT, SITE_NAME, SITE_VERSION } from "#lib/site.ts";
</script>

<SiteFooter name={SITE_NAME} version={SITE_VERSION} copyright={SITE_COPYRIGHT}
            credit="Tak on"
            creditLink={{ href: "https://playtak.com", text: "playtak.com" }} />
