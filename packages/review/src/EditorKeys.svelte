<script lang="ts">
  // A board editor's keys and clicks, closed until the player opens them, as the review lists its own (ReviewView's
  // KEYS and MOUSE). Each site gives its rows, and `touch`: what a player on a touch screen uses in their place.
  let { keys, clicks, touch }: { keys: [string, string][]; clicks: [string, string][]; touch: string } = $props();
</script>

<details class="text-xs">
  <summary class="cursor-pointer text-muted">Keys and clicks</summary>
  <table class="help-table text-xs mt-1">
    <tbody>
      {#each keys as [k, what] (k)}
        <tr><td class="pr-3 w-[45%]"><kbd class="kbd">{k}</kbd></td><td>{what}</td></tr>
      {/each}
      {#each clicks as [how, what] (how)}
        <tr><td class="pr-3 w-[45%] text-muted">{how}</td><td>{what}</td></tr>
      {/each}
    </tbody>
  </table>
  <p class="mt-1 text-muted">{touch}</p>
</details>
