<script lang="ts">
  // Practice's display settings, in the side column's place (Hedge School's design 24, item 12, and its design 08): the
  // points bar, what the site adds for its board, and the move sounds. The settings are the page's: the panel changes
  // them in place.
  import type { Snippet } from "svelte";
  import SoundSettings from "@abstractclass/site/SoundSettings.svelte";
  import { intoView } from "@abstractclass/site/pageScroll.ts";
  import ScoreSettings from "./ScoreSettings.svelte";
  import type { SoundDisplay } from "./moveSounds.svelte.ts";
  import type { ScoreDisplay } from "./practice.ts";

  interface Props {
    score: ScoreDisplay;
    area: string | false; // what the area's lane shows, in a game that offers it
    bar?: { label: string; help: string }; // the bar's name and what it shows, where it is not "Points bar"
    display: SoundDisplay;
    move: string; // the game's word for a move
    children?: Snippet; // the site's settings of its board
    onclose: () => void;
  }
  let { score, area, bar, display, move, children, onclose }: Props = $props();
</script>

<div role="region" aria-label="Display settings" class="flex flex-col flex-1 min-h-0" {@attach intoView}>
  <div class="flex items-center justify-between mb-1">
    <h2 class="font-semibold">Display settings</h2>
    <button class="px-2 py-0.5 text-sm" onclick={onclose}>Done</button>
  </div>
  <div class="flex-1 min-h-0 overflow-y-auto pr-1">
    <ScoreSettings {score} {area} {...bar} set={v => Object.assign(score, v)} />
    {@render children?.()}
    <SoundSettings sound={display.sound} moveSound={display.moveSound} volume={display.volume} {move}
                   set={v => Object.assign(display, v)} />
  </div>
</div>
