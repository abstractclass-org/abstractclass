<script lang="ts">
  // About Mistak (design 34): what the site is for, the early access (the header's "Early Access" link leads to its
  // section, as on both sites), the game, how a review works (with the link to its page) and the engine. It does not
  // show or explain the logo, as Cyanotype's page does not. The game's facts are design 34's ("Tak, as the site needs
  // it"). The review, the Analysis board and Practice run with the engine's test network (design 34, "Before the
  // network"), and the page says so.
  import { PROSE } from "@abstractclass/site/prose.ts";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import { ENGINE_NAME, SITE_NAME } from "#lib/site.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";
</script>

<PageMeta title="About · {SITE_NAME}"
          description="What Mistak is: a site that helps you learn Tak, with practice games, reviews of your games and an Analysis board, by an engine that runs in your browser." />

<main class={PROSE}>
  <h1>About {SITE_NAME}</h1>
  <p>{SITE_NAME} helps you learn Tak, the game of roads and stacks. The site has:</p>
  <ul>
    <li><strong><a href="/practice">Practice</a>:</strong> play {ENGINE_NAME}, the site's bot, on 5 × 5 or 6 × 6.</li>
    <li><strong><a href="/review">The review</a>:</strong> bring a game from <a href="https://playtak.com">playtak.com</a> by its link,
      paste its record, or paste a <a href="https://ptn.ninja">PTN Ninja</a> link. The engine shows where the game
      turned, which moves cost you, and what was better.</li>
    <li><strong><a href="/analysis">The Analysis board</a>:</strong> play any line, and the engine searches the position on the screen.</li>
  </ul>

  <h2 id="early-access">Early access</h2>
  <p><strong>Everything here can change:</strong> the pages and their addresses, the quality labels and how they judge a
    move, the engine and its network, the files and links that the site makes, and what it keeps in your browser. After
    a change, an old link or file can stop working, and a review can read differently.</p>
  <p>For now the engine runs with a test network that has no training. The bot's moves and the engine's verdicts mean
    nothing yet. They change when the trained network comes.</p>

  <h2>The game</h2>
  <p>Tak uses a square board, from 3 × 3 to 8 × 8. Most games on playtak.com use 5 × 5 or 6 × 6. Each player has
    stones and capstones: 21 stones and 1 capstone on 5 × 5, and 30 and 1 on 6 × 6.</p>
  <ul>
    <li><strong>A placement</strong> puts one piece on an empty square: a flat stone, a wall or a capstone. A
      wall is a stone that stands on its edge, which the printed rules call a standing stone.</li>
    <li><strong>A stack move</strong> moves a stack that your piece tops. It carries up to the board's width in pieces,
      in one direction, and drops at least one piece on each square of its path. Walls and capstones stop a stack. A
      capstone alone, at the end of its move, flattens a wall.</li>
    <li><strong>The first turn:</strong> each player places one flat stone of the opponent's.</li>
  </ul>
  <p>A <strong>road</strong> wins: a line of a player's flat stones and capstones that joins two opposite edges of the
    board. When the board is full, or a player has no pieces left, the game ends, and the player with more flat stones
    on top wins. A game can give the second player a komi: flats, or half flats, that add to their count. Equal counts
    are a draw.</p>
  <p>James Ernest and Patrick Rothfuss designed Tak in 2016. Its players meet on
    <a href="https://playtak.com">playtak.com</a> and in the <a href="https://ustak.org">US Tak Association</a>.</p>

  <h2>How a review works</h2>
  <ul>
    <li><strong>Your game:</strong> a game from playtak.com, its record in PTN, or a PTN Ninja link.
      <a href="/notation">The notation page</a> describes the records.</li>
    <li><strong>The engine</strong> takes a quick look at every position first, then searches each position
      deeper.</li>
    <li><strong>The quality labels</strong> judge each move by how much it lowered your chance of winning.</li>
  </ul>
  <p>The rules and their numbers are on <a href="/how-reviews-work">How a review works</a>.</p>

  <h2>The engine</h2>
  <p>{ENGINE_NAME} is the engine of the review and the Analysis board, and the bot in Practice: a neural network for
    Tak, with a search from <a href="https://github.com/lightvector/KataGo">KataGo</a>. It runs in your
    browser, on your computer, so it needs no server. It runs now with a test network. The training of its full network
    comes next.</p>
</main>

<SiteFooter />
