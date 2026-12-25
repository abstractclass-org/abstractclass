<script lang="ts">
  // Cyanotype's footer (the package's SiteFooter.svelte), with Blueprints' home as the credit.
  import SiteFooter from "@abstractclass/site/SiteFooter.svelte";
  import { SITE_COPYRIGHT, SITE_NAME, SITE_VERSION } from "#lib/site.ts";
</script>

<SiteFooter name={SITE_NAME} version={SITE_VERSION} copyright={SITE_COPYRIGHT}
            credit="Blueprints from"
            creditLink={{ href: "https://strategyjam.org", text: "strategyjam.org" }} />
