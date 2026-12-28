<script lang="ts">
  // The review page's refusal of a kept game from a set-up start. `words` are the import's words in their three parts
  // (@abstractclass/record's setUpRefusalParts): the second, "the Analysis board", is a link that opens the game there,
  // by the address that the games' list gives it (onBoard.ts). For a site whose review takes games from the standard
  // start only: Hedge School and Cyanotype. Mistak's review reads a game from a set-up start, so its page has no
  // refusal. The caller's element has the role and the look (AlertText).
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import { onBoardHref } from "./onBoard.ts";

  let { words, record }: { words: readonly [before: string, board: string, after: string]; record: string } = $props();
</script>

<AlertText>{words[0]}<a href={onBoardHref(record)} data-sveltekit-reload>{words[1]}</a>{words[2]}</AlertText>
