<script lang="ts">
  // Cyanotype's footer (the package's SiteFooter.svelte): its links, and Blueprints' home as the credit.
  import SiteFooter, { type FooterLink } from "@abstractclass/site/SiteFooter.svelte";
  import { SITE_COPYRIGHT, SITE_NAME, SITE_VERSION } from "#lib/site.ts";

  const LINKS: FooterLink[] = [{ href: "/how-reviews-work", label: "How reviews work" },
                               { href: "/tools", label: "Tools", phoneOnly: true },
                               { href: "/developers", label: "For developers" }, { href: "/privacy", label: "Privacy" },
                               { href: "/notices", label: "Notices" }];
</script>

<SiteFooter links={LINKS} name={SITE_NAME} version={SITE_VERSION} copyright={SITE_COPYRIGHT}
            credit="Blueprints from"
            creditLink={{ href: "https://strategyjam.org", text: "strategyjam.org" }} />
