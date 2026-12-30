<!-- The mark ⇅ on a row that stands for more than one move: its title names the row's twins (twinsTitle.ts). The
     candidates' table (ReviewView.svelte) and the opening book's table (Hedge School's BookTable.svelte) draw it. The
     board gives each twin the row's number (Hedge School's design 07, "A rank is a distinct move"). -->
<script lang="ts" generics="M">
  import { twinsTitle, type Twin } from "./twinsTitle.ts";

  let { view, twins }: { view: { moveName(move: M): string; twinWords?: string }; twins: Twin<M>[] } = $props();
</script>

<span class="flex-none leading-none font-normal text-muted" title={twinsTitle(view, twins)}>⇅</span>
