<script lang="ts">
  // The tools that bring games from strategyjam.org (design 22, design 33): the bookmarklet and the userscript, which
  // open the import page with a game of Blueprints after the `#` (src/lib/game/tools.ts), which opens it in the review
  // or on the Analysis board. The steps are strict Simplified Technical English: the player follows them.
  import { onMount } from "svelte";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import { bookmarkletHref, TOOL_NAME } from "#lib/game/tools.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";

  let href = $state("");
  onMount(() => { href = bookmarkletHref(location.origin); });
</script>

<PageMeta title="Bring your games from strategyjam.org · Cyanotype"
          description="Bring your Blueprints games from strategyjam.org to Cyanotype in one click, with a bookmarklet or a Tampermonkey userscript." />

<!-- The step that opens the history list, for both tools. Its link opens a new tab, so that the steps stay in view. It
     opens the list itself: the site's menu, which has History, is closed at each load. -->
{#snippet openList()}
  Log in to strategyjam.org. Open
  <a href="https://strategyjam.org/blueprints/#history" target="_blank" rel="noopener noreferrer">the history list of
  Blueprints</a>. If Blueprints is already open there, open the menu at the top left, and then click
  <strong>History</strong>.
{/snippet}

<main class="box-content max-w-184 mx-auto my-6 px-4 grid gap-4">
  <h1 class="text-2xl font-bold">Bring your games from strategyjam.org</h1>
  <p>
    <a href="https://strategyjam.org/blueprints/">strategyjam.org</a> does not let other sites read its games, so this
    site cannot get them. A bookmarklet can get them: you keep it in your browser's bookmarks bar. In the history list
    of Blueprints, a click on it puts a button beside each finished game. On a game page, a click on it opens that game
    here, to review it or to analyze it on the board.
  </p>
  <p>
    The bookmarklet sends nothing to strategyjam.org and reads nothing from your login. A button in the history list
    opens the game on its own site first, as you do by hand, and then here. At each click, the bookmarklet loads its
    code from this site, so it always has the newest code.
  </p>
  <ol class="grid gap-2.5 pl-5 list-decimal">
    <li>Show the bookmarks bar. In Chrome and Edge, press Ctrl+Shift+B. In Firefox, press Ctrl+Shift+B, or use the View
      menu. On a Mac, press Command+Shift+B.</li>
    <li>
      Drag this button to the bookmarks bar:
      {#if href}<a class="inline-block ml-1.5 px-3 py-1 rounded-full bg-accent text-on-accent font-semibold no-underline cursor-grab"
                   {href} onclick={e => e.preventDefault()}>{TOOL_NAME}</a>{/if}
    </li>
    <li>{@render openList()}</li>
    <li>Click <strong>{TOOL_NAME}</strong> in the bookmarks bar. A button with the Cyanotype logo shows beside each
      finished game. A game with no moves has no button. The buttons stay until you leave the page or load it again.</li>
    <li>Click the button beside a game. Cyanotype opens the game in a new tab.</li>
    <li>Click <strong>Review the game</strong> or <strong>Analyze on the board</strong>. If you click
      <strong>Analyze on the board</strong>, the Analysis board shows the position after the last move.</li>
  </ol>
  <p>
    You can also start from a game's own page. Open a finished game, or a game that you play or watch. Click
    <strong>{TOOL_NAME}</strong> in the bookmarks bar. Cyanotype opens the game in a new tab. If you then click
    <strong>Analyze on the board</strong>, the Analysis board shows the same position as the game's page.
  </p>
  <h2 class="mt-2 text-lg font-bold">Or with Tampermonkey</h2>
  <p>
    With the Tampermonkey extension, a userscript does the same. It puts a button beside each finished game in the
    history list by itself. It also adds a button to the game pages, and an entry to Tampermonkey's menu. It updates
    itself. It sends nothing to strategyjam.org and reads nothing from your login.
  </p>
  <ol class="grid gap-2.5 pl-5 list-decimal">
    <li>Install <a href="https://www.tampermonkey.net/">Tampermonkey</a>. In Chrome and Edge from version 138, also set
      <strong>Allow User Scripts</strong> to on. This setting is in the details of Tampermonkey, on the extensions page
      of the browser.</li>
    <li>Open <a href="/cyanotype.user.js" data-sveltekit-reload>the Cyanotype userscript</a>. Tampermonkey shows
      it with an <strong>Install</strong> button. Click <strong>Install</strong>.</li>
    <li>{@render openList()}</li>
    <li>Click the button with the Cyanotype logo beside a game. Cyanotype opens the game in a new tab.</li>
    <li>Click <strong>Review the game</strong> or <strong>Analyze on the board</strong>.</li>
  </ol>
  <p>
    On a game page, click the button with the Cyanotype logo, or click <strong>Open this game in Cyanotype</strong> in
    Tampermonkey's menu. The button is at the end of the row that has the <strong>Sandbox</strong> button.
  </p>
  <p class="text-sm text-muted">
    Both depend on how strategyjam.org builds its pages. If strategyjam.org changes its page, they possibly find no game
    there until this site updates them. Both then update themselves. You can always paste a game record in the
    <a href="/review">Review tab</a>.
  </p>
</main>
<SiteFooter />