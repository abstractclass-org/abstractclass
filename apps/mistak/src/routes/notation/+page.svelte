<script lang="ts">
  // The notation page (design 34, "The pages"): Tak's own formats, PTN for moves and games and TPS for a position, as
  // the US Tak Association's pages give them, with links to both. No notation of Mistak's own. The page also gives the
  // site's short form of a move (design 34, "Decision", item 4), its marks (item 5), its record's tags (item 6) and its
  // position's field (item 7). The facts of PTN and TPS are the engine repository's research
  // (games/tak/docs/research/ptn-ninja.md, section 5). The annotated record is the one that review/ptn.ts writes
  // (design 34, "The annotated record"). The examples are in a module of their own, whose test gives them to the site's
  // reader.
  import { PROSE } from "@abstractclass/site/prose.ts";
  import PageMeta from "@abstractclass/site/PageMeta.svelte";
  import { SITE_NAME } from "#lib/site.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";
  import {
    AFTER_ONE, AFTER_THE_GAME, ANNOTATED, BLACK_FIRST, EMPTY, ENGINE_NOTE, FIRST_PAIR, GAME_ENDS, INNER_VARIATION,
    MOVES, NOTE, RECORD, STACK, TWO_FLATS, VARIATION, WORDS,
  } from "#lib/game/notationExamples.ts";

  const PTN = "https://ustak.org/portable-tak-notation/";
  const TPS = "https://ustak.org/tak-positional-system-tps/";
</script>

<PageMeta title="The notation of Tak · {SITE_NAME}"
          description="Tak's notation as Mistak reads and writes it: PTN for moves and games, and TPS for a position." />

<main class={PROSE}>
  <h1>The notation of Tak</h1>
  <p>Tak has its own notation, and {SITE_NAME} uses it as it is: Portable Tak Notation (PTN) for moves and games, and
    the Tak Positional System (TPS) for a position. The US Tak Association keeps both:
    <a href={PTN}>its page on PTN</a> and <a href={TPS}>its page on TPS</a>. This page gives a summary of both, and the
    form in which {SITE_NAME} writes them.</p>

  <h2>The board</h2>
  <p>A square is its file, a letter from <code>a</code>, then its rank, a number from <code>1</code>: from
    <code>a1</code> to <code>e5</code> on 5 × 5, and from <code>a1</code> to <code>f6</code> on 6 × 6. The square
    <code>a1</code> is the lower left corner on White's side. The files go to the right and the ranks go up, as White
    sees the board. White is the first player, and Black the second.</p>

  <h2>Moves</h2>
  <ul>
    <li><strong>A placement</strong> is the piece, then the square: <code>{MOVES.flat}</code> puts a flat stone on a1,
      <code>{MOVES.wall}</code> a wall on d3, and <code>{MOVES.capstone}</code> a capstone on b4. The letter
      <code>S</code> stands for the printed rules' standing stone, which is a wall. A flat stone can also be written
      with its letter: <code>{MOVES.flatByLetter}</code>.</li>
    <li><strong>A stack move</strong> is the number of pieces, the square, the direction, then the pieces that drop on
      each square of the path. <code>{MOVES.spread}</code> takes three pieces from b2 up, and drops one on b3, one on
      b4 and one on b5. <code>{MOVES.allOnNext}</code> takes four pieces from c3 and drops all four on d3.</li>
  </ul>
  <table>
    <thead><tr><th>Direction</th><th>The stack moves</th></tr></thead>
    <tbody>
      <tr><td><code>+</code></td><td>up: to a higher rank</td></tr>
      <tr><td><code>-</code></td><td>down: towards rank 1</td></tr>
      <tr><td><code>&lt;</code></td><td>left: towards file a</td></tr>
      <tr><td><code>&gt;</code></td><td>right: away from file a</td></tr>
    </tbody>
  </table>
  <p>PTN lets a record leave out two parts. The number of pieces can go when it is 1: <code>{MOVES.one}</code> moves
    one piece from a1 to b1. The drops can go when all the pieces drop on the next square, as in
    <code>{MOVES.allOnNext}</code>.</p>

  <h3>The form that {SITE_NAME} writes</h3>
  <p>{SITE_NAME} writes each move in one form, the short one, which PTN Ninja also writes: no <code>F</code>, no
    number of 1, and no drops when all the pieces drop on the next square. So it writes <code>{MOVES.flat}</code>,
    <code>{MOVES.shortOne}</code> and <code>{MOVES.shortDrops}</code>. It reads every form that PTN allows, and reads
    it as the short form: <code>{MOVES.long}</code> is <code>{MOVES.shortOfLong}</code>.</p>

  <h2>Marks</h2>
  <p>A mark comes at the end of a move.</p>
  <ul>
    <li><code>*</code>: the move's capstone flattened a wall. {SITE_NAME} writes it on each flattening, as the
      PTN page recommends most strongly. It refuses a record with a <code>*</code> on a move that flattens
      nothing.</li>
    <li><code>'</code>: tak, a road on the next move. <code>"</code> or <code>''</code>: Tinuë, a tak that the
      opponent cannot stop. {SITE_NAME} reads both marks, and does not check them.</li>
    <li><code>!!</code>, <code>!</code>, <code>!?</code>, <code>?!</code>, <code>?</code> and <code>??</code>: a
      judgement of the move, from brilliant to a blunder. The review marks its quality labels with them: Great
      <code>!</code>, Inaccuracy <code>?!</code>, Mistake <code>?</code> and Blunder <code>??</code>. Best, Excellent
      and Good have no mark. On a move that flattens a wall, the mark comes after the <code>*</code>.</li>
  </ul>

  <h2>A game record</h2>
  <p>A record is its tags, one on each line, then its moves:</p>
  <pre>{RECORD}</pre>
  <ul>
    <li><strong>The moves</strong> come in pairs, one move of each player, after a number and a dot, as in chess. In the
      first pair, each player places a flat stone of the opponent's: <code>{FIRST_PAIR}</code> puts a Black piece on a6
      and a White piece on f1.</li>
    <li><strong>A comment</strong> is in braces, <code>{"{ … }"}</code>, between two moves.</li>
    <li><strong>The tags</strong> that {SITE_NAME} reads: <code>Size</code>, the board's width (<code>5</code> or
      <code>6</code>), <code>Komi</code>, flats or half flats for Black (<code>2</code>, <code>2.5</code>),
      <code>Opening</code>, <code>Player1</code> and <code>Player2</code>, <code>Rating1</code> and
      <code>Rating2</code>, <code>Date</code>, <code>Result</code>, <code>Site</code>, <code>PlayTakID</code>, the
      game's number on playtak.com, and <code>TPS</code>, a start other than the empty board.</li>
  </ul>
  <p>{SITE_NAME} reviews the sizes, the opening and the komi that its engine learned. It refuses a record of another
    size, another opening or a komi outside that range, and says why: an engine gives no true values for a game that it
    did not learn.</p>
  <p>The record of a game from <a href="/practice">Practice</a> has the same form. Its <code>Komi</code> tag gives the
    komi that you set, in flats or half flats for Black. Below 0, as in <code>-1.5</code>, the komi takes flats from
    Black's count. A game at komi 0 has no <code>Komi</code> tag.</p>
  <p>It also refuses a record with another number of stones or capstones. The <code>Flats</code> and <code>Caps</code>
    tags (and <code>Flats1</code>, <code>Caps1</code>, <code>Flats2</code> and <code>Caps2</code>, for one player each)
    can be left out. A tag that is there must give the size's own number: 21 stones and 1 capstone on 5 × 5, and 30 and
    1 on 6 × 6.</p>

  <h3>The annotated record</h3>
  <p>The Export menu gives a game as an annotated record. It holds the game, the review's notes and your variations, in
    the form that PTN Ninja reads. This example is not a real game. Its judgement and its numbers show the form
    only:</p>
  <pre>{ANNOTATED}</pre>
  <p>An annotated record gives no clock times for the moves, because {SITE_NAME} reads none from a PTN record.</p>

  <h3>Comments and variations</h3>
  <p>A comment can also come before the first move, after the tags, as a note on the whole game. A comment that starts
    with <code>*</code> is a text for a person, and PTN Ninja looks for no numbers in it. The review's words are such a
    comment, after the move that they judge: <code>{WORDS}</code>.</p>
  <p>A variation is other moves in place of a part of the game. The variations come after the main line, each after a
    blank line. A variation has its name in braces, then its moves:</p>
  <ul>
    <li><code>{VARIATION}</code> gives the number, the player and the place among the variations there. This one starts
      at number 3 with White's move (<code>w</code>), and is the first variation there. For Black's move, the letter is
      <code>b</code>.</li>
    <li><code>{INNER_VARIATION}</code> leaves another variation: it starts at Black's move 4 in
      <code>{VARIATION}</code>.</li>
    <li><code>{BLACK_FIRST}</code> starts a variation with Black's move. The <code>--</code> stands for White's move of
      that number, which the variation does not change. A game that starts with Black's move, from a <code>TPS</code>
      tag, starts in the same way.</li>
  </ul>
  <p>A line that you add after the game's last move is a note at that move: <code>{AFTER_THE_GAME}</code>. The
    variations of that line are in parentheses in the note.</p>

  <h3>The engine's note</h3>
  <p>The engine's view after a move is also a comment, in PTN Ninja's form:</p>
  <pre>{ENGINE_NOTE}</pre>
  <ul>
    <li><code>{NOTE.name}</code>: the name of the engine's network.</li>
    <li><code>{NOTE.value}</code>: White's advantage, from -1 to 1. It is White's chance to win less White's chance to
      lose, after a move of either player. It has its sign: <code>-</code> when Black is ahead,
      else <code>+</code>.</li>
    <li><code>{NOTE.visits}</code>: the visits, which count how much the engine searched the position.</li>
    <li><code>{NOTE.line}</code>: the engine's line, the moves that it expects next.</li>
  </ul>
  <p>A move has no such note when the engine has no result for it, or when the rules ended the game there.</p>

  <h3>Open in PTN Ninja</h3>
  <p>A review has a link that opens the same annotated record in PTN Ninja, which calls a variation a branch. When the
    link is too long, as for a very long game, it leaves out the engine's notes.</p>
  <p>The link opens the position on your screen. For a position after the game's last move, the main line in the link
    goes on to that position. The record then has the note <code>{GAME_ENDS}</code> at the game's last move, and no
    result.</p>

  <h3>The result</h3>
  <table>
    <tbody>
      <tr><td><code>R-0</code>, <code>0-R</code></td><td>White (Black) won by a road.</td></tr>
      <tr><td><code>F-0</code>, <code>0-F</code></td><td>White (Black) won on flats.</td></tr>
      <tr><td><code>1-0</code>, <code>0-1</code></td><td>White (Black) won another way: the other player resigned, or ran
        out of time.</td></tr>
      <tr><td><code>1/2-1/2</code></td><td>A draw.</td></tr>
    </tbody>
  </table>
  <p>The result comes after the last move, and in the <code>Result</code> tag. A record with no result, or with
    <code>*</code>, is a game that is not over. {SITE_NAME} reviews it too.</p>

  <h2>A position</h2>
  <p>TPS gives a position in one line of three fields, separated by single spaces: the board, the player to move
    (<code>1</code> for White, <code>2</code> for Black), and the number of the next pair of moves. The empty board of
    6 × 6, with White to move first:</p>
  <pre>{EMPTY}</pre>
  <ul>
    <li><strong>The rows</strong> start at the top rank, and a <code>/</code> separates them. A <code>,</code>
      separates the squares of a row.</li>
    <li><strong>An empty square</strong> is <code>x</code>, and <code>x3</code> is three empty squares.</li>
    <li><strong>A stack</strong> is its pieces from the bottom up, <code>1</code> for a White piece and <code>2</code>
      for a Black one: <code>{TWO_FLATS}</code> is a Black flat stone on a White one. <code>S</code> or <code>C</code>
      after the last digit makes the top piece a wall or a capstone: <code>{STACK}</code>.</li>
  </ul>
  <p>The position after <code>{FIRST_PAIR}</code>, with White to move in the second pair:</p>
  <pre>{AFTER_ONE}</pre>
  <p>TPS has no komi and no opening. A record's <code>Komi</code> and <code>Opening</code> tags give them with the
    <code>TPS</code> tag.</p>
</main>

<SiteFooter />
