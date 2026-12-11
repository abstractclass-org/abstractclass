<script lang="ts">
  // The notices page, as on every site (packages/site's NoticesPage.svelte, design 11), with Takumi's terms and
  // notices from the engine's lock. The lock has the CPU module alone, so the page names no ONNX Runtime Web, which the
  // engine on the GPU brings (abscls-shfz.18.28). Tak has draws, so the engine's outputs hold draw chances (`draws`).
  // lz-string is Mistak's alone: it reads and writes ptn.ninja's links (src/lib/import/ways.ts). The sounds are
  // Hedge School's, as on Cyanotype (@abstractclass/site/SoundNotices.svelte). Practice plays them.
  import NoticesPage from "@abstractclass/site/NoticesPage.svelte";
  import SoundNotices from "@abstractclass/site/SoundNotices.svelte";
  import { ENGINE_NAME, SITE_COPYRIGHT, SITE_NAME } from "#lib/site.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";
  import lock from "../../../engine.lock.json" with { type: "json" };

  const LIBRARIES: [string, string, string][] = [["lz-string", "https://github.com/pieroxy/lz-string", "Copyright (c) 2013 pieroxy"]];
</script>

<NoticesPage site={SITE_NAME} copyright={SITE_COPYRIGHT} engine={ENGINE_NAME} {lock} draws libraries={LIBRARIES}>
  {#snippet sounds()}<SoundNotices />{/snippet}
</NoticesPage>

<SiteFooter />
