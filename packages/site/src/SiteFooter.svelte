<script lang="ts">
  // The footer of the pages that scroll (home, about, the tools, the notation, for developers, privacy, notices), on
  // each site (Hedge School's design 11): the pages about the site that the header does not hold, the site's version,
  // its copyright, and the credit of the game beside it (its designer or its home), so that the copyright does not read
  // as the game's. The header holds Tools from a tablet's width, so Tools is here on a phone only. The review has none:
  // it fills the window. The version names the build's commit: footerCommit in releaseLock.ts reads it after "version".
  //
  // The credit is text, and a link after it when the game's home is on another site. It is not a snippet: the text
  // before the link, with the space before the link, stays one text node with the name, the version and the
  // copyright, as each site's own footer had it. So the space is not in the {#if} block. A snippet starts a second
  // text node, and Chromium then places the line's glyphs a fraction of a pixel apart.

  // The pages about the site that the header does not hold, on every site.
  const LINKS = [{ href: "/how-reviews-work", label: "How reviews work" }, { href: "/tools", label: "Tools", phoneOnly: true },
                 { href: "/developers", label: "For developers" }, { href: "/privacy", label: "Privacy" },
                 { href: "/notices", label: "Notices" }];
  let { name, version, copyright, credit, creditLink }:
    { name: string; version: string; copyright: string; credit: string;
      creditLink?: { href: string; text: string } } = $props();
</script>

<footer class="box-content max-w-[1000px] mx-auto mt-8 mb-6 px-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
  {#each LINKS as { href, label, phoneOnly } (href)}<a {href} class={["text-muted no-underline hover:text-ink", phoneOnly && "sm:hidden"]}>{label}</a>{/each}
  <span class="ml-auto">{name}, version {version} · {copyright} · {credit}{creditLink ? " " : ""}{#if creditLink}<a
    class="text-muted hover:text-ink" href={creditLink.href}>{creditLink.text}</a>{/if}</span>
</footer>
