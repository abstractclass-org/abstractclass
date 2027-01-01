<script lang="ts">
  // The words beside a board editor's count (Hedge School's design 21, item 10), on the sites whose count gives the turn:
  // what is left of it. The words keep the room of the longest ones. Longer words can take a line of their own, and the
  // buttons under them would then move in a press that takes in the field's position. `left`: the moves left, 0 when the
  // game is over. `unit`: the site's word for one of them.
  let { left, unit }: { left: number; unit: "edge" | "move" } = $props();
  const words = (n: number) => (n ? `${n} ${unit}${n === 1 ? "" : "s"} left in the turn` : "The game is over");
</script>

<span class="grid text-muted">
  <span class="col-start-1 row-start-1">{words(left)}</span>
  <span class="col-start-1 row-start-1 invisible" aria-hidden="true">{words(2)}</span>
</span>
