<script lang="ts">
  // The jam games' sites' header (each one's src/routes/+layout.svelte, in SiteFrame's `header`): the site's logo and
  // name, the links, "Support Us" and the theme menu. The game's pages are on the left and the pages about the site on
  // the right, from 900 pixels, as Hedge School's (design 22). Below 900 they are in the site's menu, Tools only from
  // 640 pixels (`wide`), since the tools are for a computer's browser: the footer leads to it below 640. The others are
  // in the footer. Its two widths are the breakpoints of jamHeader.css, which each site's app.css imports: without
  // them, the classes below do nothing. Hedge School's header has other links and widths, and is its own.
  import type { Snippet } from "svelte";
  import { page } from "$app/state";
  import SiteMenu from "./SiteMenu.svelte";
  import SiteName from "./SiteName.svelte";
  import SupportButton from "./SupportButton.svelte";
  import ThemeMenu from "./ThemeMenu.svelte";

  let { name, logo, support }: { name: string; logo: Snippet; support: () => void } = $props();

  const NAV = [{ href: "/practice", label: "Practice" }, { href: "/review", label: "Review" }, { href: "/analysis", label: "Analysis" }];
  const ABOUT = [{ href: "/tools", label: "Tools", wide: true }, { href: "/notation", label: "Notation" },
                 { href: "/about", label: "About" }];
  const linkClass = (href: string) => ["no-underline hover:text-ink", page.url.pathname.startsWith(href) ? "text-ink" : "text-muted"];
</script>

<!-- "Early Access" beside the name, in the accent colour, leads to the About page's section on it (SiteName). The links
     and "Support Us" fit in one row from 900 pixels, in Linux's font too, which is wider than Windows' (design 33):
     Cyanotype's row, whose name is the wider, needs 890 pixels in DejaVu Sans with the gaps that the links have from 940
     pixels, and 858 with the narrower gaps below 940. Below 640 pixels, "Support Us" goes into the menu too.
     A larger text size in the browser grows the name to 7.5vw at most, so that the theme's button stays in the header
     of a narrow window. At the default size the name is smaller than that in every window from 320 pixels. -->
<span class="header-links:hidden"><SiteMenu tabs={NAV} about={ABOUT} {support} /></span>
<SiteName class="max-header-links:mr-auto">{@render logo()}<span class="text-[min(1.25rem,7.5vw)]">{name}</span></SiteName>
<nav class="flex gap-2.5 header-gaps:gap-4.5 max-header-links:hidden">
  {#each NAV as item (item.href)}<a href={item.href} class={linkClass(item.href)}>{item.label}</a>{/each}
</nav>
<nav class="flex gap-2.5 header-gaps:gap-4.5 ml-auto text-sm max-header-links:hidden">
  {#each ABOUT as item (item.href)}<a href={item.href} class={linkClass(item.href)}>{item.label}</a>{/each}
</nav>
<SupportButton onclick={support} />
<ThemeMenu />
