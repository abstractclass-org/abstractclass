<script lang="ts">
  // The tools that bring games from playtak.com (docs/design/34-tak-site.md, "The tools for playtak's pages"; Hedge
  // School's design 22): the bookmarklet and the userscript, which open the import page with the game on playtak's
  // board, or with the number of a past game of playtak's, after the `#` (src/lib/import/tools.ts). The import page
  // shows the game. The steps are strict Simplified Technical English: the player follows them.
  import { onMount } from "svelte";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import { bookmarkletHref, TOOL_NAME } from "#lib/import/tools.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";

  let href = $state("");
  onMount(() => { href = bookmarkletHref(location.origin); });
</script>

<PageMeta title="Bring your games from playtak.com · Mistak"
          description="Bring your Tak games from playtak.com to Mistak in one click, with a bookmarklet or a Tampermonkey userscript, also a game that is not finished." />

<!-- The list of past games. Its link opens a new tab, so that the steps stay in view. -->
{#snippet pastGames()}
  <a href="https://playtak.com/games" target="_blank" rel="noopener noreferrer">the list of past games</a>
{/snippet}

<main class="box-content max-w-184 mx-auto my-6 px-4 grid gap-4">
  <h1 class="text-2xl font-bold">Bring your games from playtak.com</h1>
  <p>
    The <a href="/review">Review tab</a> takes a link to a finished game on playtak.com. A game that is not finished
    has no such link yet. A bookmarklet brings any game that the playtak.com board shows: you keep it in your browser's
    bookmarks bar, and click it on playtak.com. It reads the game from that page and opens it here. In the list of past
    games on playtak.com, a click on it puts a button beside each finished game that Mistak takes. At the address of one
    past game, the click also opens that game here.
  </p>
  <p>
    The bookmarklet sends nothing to playtak.com and reads nothing from your login. A button in the list of past games,
    or a click at the address of one past game, gives the number of the game to this site. This site then gets the game
    from playtak.com, as it does for a link. At each click, the bookmarklet loads its code from this site, so it always
    has the newest code.
  </p>
  <ol class="grid gap-2.5 pl-5 list-decimal">
    <li>Show the bookmarks bar. In Chrome and Edge, press Ctrl+Shift+B. In Firefox, press Ctrl+Shift+B, or use the View
      menu. On a Mac, press Command+Shift+B.</li>
    <li>
      Drag this button to the bookmarks bar:
      {#if href}<a class="inline-block ml-1.5 px-3 py-1 rounded-full bg-accent text-on-accent font-semibold no-underline cursor-grab"
                   {href} onclick={e => e.preventDefault()}>{TOOL_NAME}</a>{/if}
    </li>
    <li>Open a game on <a href="https://playtak.com">playtak.com</a>: a game that you play or watch, a game that ended
      there, or a game that you load.</li>
    <li>Click <strong>{TOOL_NAME}</strong> in the bookmarks bar. Mistak opens the game in a new tab.</li>
  </ol>
  <p>
    You can also start from a list. Open {@render pastGames()}. Click <strong>{TOOL_NAME}</strong> in the bookmarks bar.
    A button with the Mistak logo shows beside each finished game on a 5 × 5 or 6 × 6 board. A game has no button if the
    list shows that it has no result, that its opening is not the swap opening, or that its number of pieces is not the
    standard number. The buttons need the ID column or the Review column of the list. They stay until you leave the page
    or load it again. Click the button beside a game. Mistak opens the game in a new tab. If you then click
    <strong>Analyze on the board</strong>, the Analysis board shows the position after the last move.
  </p>
  <h2 class="mt-2 text-lg font-bold">Or with Tampermonkey</h2>
  <p>
    With the Tampermonkey extension, a userscript does the same. It puts the same buttons in the list of past games by
    itself. It also adds a button to the playtak.com board, and an entry to Tampermonkey's menu. It updates itself. It
    sends nothing to playtak.com and reads nothing from your login.
  </p>
  <ol class="grid gap-2.5 pl-5 list-decimal">
    <li>Install <a href="https://www.tampermonkey.net/">Tampermonkey</a>. In Chrome and Edge from version 138, also set
      <strong>Allow User Scripts</strong> to on. This setting is in the details of Tampermonkey, on the extensions page
      of the browser.</li>
    <li>Open <a href="/mistak.user.js" data-sveltekit-reload>the Mistak userscript</a>. Tampermonkey shows it with an
      <strong>Install</strong> button. Click <strong>Install</strong>.</li>
    <li>Open a game on playtak.com. Then click the Mistak button, or click <strong>Open this game in Mistak</strong> in
      Tampermonkey's menu. The button shows the Mistak logo. It is under the list of moves, below the row of buttons
      that step through the moves. Mistak opens the game in a new tab.</li>
  </ol>
  <p>
    In {@render pastGames()}, click the button with the Mistak logo beside a game. Mistak opens the game in a new tab.
  </p>
  <p class="text-sm text-muted">
    Both depend on how playtak.com builds its pages. If playtak.com changes its page, they possibly find no game there
    until this site updates them. Both then update themselves.
  </p>
</main>
<SiteFooter />
