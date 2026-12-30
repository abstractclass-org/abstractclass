<script lang="ts">
  // The tools that bring games from other sites (design 22): the bookmarklet and the userscript, for meaf.us and
  // strategyjam.org, which open the import page with a game after the `#` (tools.ts). The import page asks the player
  // to review the game or to analyze it on the board, and says when the tool is out of date (Arrival.svelte).
  import { onMount } from "svelte";
  import { bookmarkletHref } from "#lib/game/tools.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";

  let href = $state("");
  onMount(() => { href = bookmarkletHref(location.origin); });
</script>

<PageMeta title="Bring your games from strategyjam.org and meaf.us · Hedge School"
          description="Bring your Enclosure games from strategyjam.org and meaf.us to Hedge School in one click, with a bookmarklet or a Tampermonkey userscript, and review or analyze them." />

<!-- The step that opens the history list, for both tools. Its links open new tabs, so that the steps stay in view.
     strategyjam.org's opens the list itself: the site's menu, which has History, is closed at each load. -->
{#snippet openList()}
  Log in to strategyjam.org or meaf.us. For strategyjam.org, open
  <a href="https://strategyjam.org/enclosure/#history" target="_blank" rel="noopener noreferrer">the history list of
  Enclosure</a>. If Enclosure is already open there, open the menu at the top left, and then click
  <strong>History</strong>. For meaf.us, open
  <a href="https://meaf.us/sst1/" target="_blank" rel="noopener noreferrer">Enclosure</a>. Then click
  <strong>Game history</strong>.
{/snippet}

<main class="box-content max-w-184 mx-auto my-6 px-4 grid gap-4">
  <h1 class="text-2xl font-bold">Bring your games from strategyjam.org and meaf.us</h1>
  <p>
    <a href="https://strategyjam.org/enclosure/">strategyjam.org</a> and <a href="https://meaf.us/sst1/">meaf.us</a> do
    not let other sites read their games, so this site cannot get them. A bookmarklet can get them: you keep it in your
    browser's bookmarks bar. In the history list of either site, a click on it puts a button beside each finished game.
    On a game page, a click on it opens that game here, to review it or to analyze it on the board.
  </p>
  <p>
    The bookmarklet sends nothing to the game's site and reads nothing from your login. A button in the history list
    opens the game on its own site first, as you do by hand, and then here. At each click, the bookmarklet loads its
    code from this site, so it always has the newest code.
  </p>
  <ol class="grid gap-2.5 pl-5 list-decimal">
    <li>Show the bookmarks bar. In Chrome and Edge, press Ctrl+Shift+B. In Firefox, press Ctrl+Shift+B, or use the View
      menu. On a Mac, press Command+Shift+B.</li>
    <li>
      Drag this button to the bookmarks bar:
      {#if href}<a class="inline-block ml-1.5 px-3 py-1 rounded-full bg-accent text-on-accent font-semibold no-underline cursor-grab"
                   {href} onclick={e => e.preventDefault()}>Review in Hedge School</a>{/if}
    </li>
    <li>{@render openList()}</li>
    <li>Click <strong>Review in Hedge School</strong> in the bookmarks bar. A button with the Hedge School collie
      shows beside each finished game. A game with no moves has no button. The buttons stay until you leave the page or
      load it again.</li>
    <li>Click the button beside a game. Hedge School opens the game in a new tab.</li>
    <li>Click <strong>Review the game</strong> or <strong>Analyze on the board</strong>. If you click
      <strong>Analyze on the board</strong>, the Analysis board shows the position after the last move.</li>
  </ol>
  <p>
    You can also start from a game's own page. Open a finished game, or a game that you play or watch. On meaf.us, wait
    until your own game is over. Click <strong>Review in Hedge School</strong> in the bookmarks bar. Hedge School opens
    the game in a new tab. If you then click <strong>Analyze on the board</strong>, the Analysis board shows the same
    position as the game's page.
  </p>
  <h2 class="mt-2 text-lg font-bold">Or with Tampermonkey</h2>
  <p>
    With the Tampermonkey extension, a userscript does the same. It puts a button beside each finished game in the
    history lists by itself. It also adds a button to the game pages, and an entry to Tampermonkey's menu. It updates
    itself. It sends nothing to the game's site and reads nothing from your login.
  </p>
  <ol class="grid gap-2.5 pl-5 list-decimal">
    <li>Install <a href="https://www.tampermonkey.net/">Tampermonkey</a>. In Chrome and Edge from version 138, also set
      <strong>Allow User Scripts</strong> to on. This setting is in the details of Tampermonkey, on the extensions page
      of the browser.</li>
    <li>Open <a href="/hedge-school.user.js" data-sveltekit-reload>the Hedge School userscript</a>. Tampermonkey shows
      it with an <strong>Install</strong> button. Click <strong>Install</strong>.</li>
    <li>{@render openList()}</li>
    <li>Click the button with the Hedge School collie beside a game. Hedge School opens the game in a new tab.</li>
    <li>Click <strong>Review the game</strong> or <strong>Analyze on the board</strong>.</li>
  </ol>
  <p>
    On a game page, click the button with the collie, or click <strong>Open this game in Hedge School</strong> in
    Tampermonkey's menu. On strategyjam.org, the button is at the end of the move list. On meaf.us, it is in the lower
    right corner of the page.
  </p>
  <p class="text-sm text-muted">
    Both depend on how strategyjam.org and meaf.us build their pages. If a site changes its page, they may find no game
    there until this site updates them. Both then update themselves. You can always paste a game record in the <a href="/review">Review tab</a>.
  </p>
</main>
<SiteFooter />
