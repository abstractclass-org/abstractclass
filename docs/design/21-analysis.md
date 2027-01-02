# The Analysis board

**Status:** in force. The board editor and starts from another position are built, on the engine's release `27a7414`
(requests 16 and 17). **Decided:** 2026-10-14.

## Context

Lichess and chess.com both have a game's review and a free Analysis board, and the two look alike.

- **Lichess** has one tool in two states. A game's computer analysis (made on Lichess's servers) puts its judgements
  on that game's Analysis board: inaccuracies, mistakes, blunders, the accuracy and the advantage chart. `/analysis` is
  the same board without a game.
- **chess.com** has two products. Game Review is the guided report: its Highlights, the advantage graph, the Coach's
  summary and the move classifications. Its Analysis board ("Self Analysis") is the free tool: engine lines, arrows,
  any moves.

Hedge School's review already follows Lichess: it has inline variations, the engine on the position on screen, its
candidates and lines (designs 07 and 09). So the difference between the two pages is where each starts, and what the
engine does by itself.

## Decision

1. **Review and Analysis:**

   | | Review | Analysis |
   |---|---|---|
   | Starts from | a played game | the start, or a line brought in |
   | The engine | searches the whole game: the sweep, the labels, the Greats' confirmations | searches the position on screen only |
   | The line | the game's line, fixed: the player's moves are variations | the player's: "Make main line" |
   | Labels | every move | none, until the player asks: "Evaluate quality" |
   | Report, chart, review mark | yes | no |
   | Answers | how did I play, and where did the game turn? | what about this position, or this idea? |

2. **The line:** the first line from the start is the main line, in the move list's turns. The other lines are
   variations, as a review's variations are.
   - A move at the main line's end makes the main line longer. Any other new move starts a variation.
   - **Make main line** (Lichess's): the line of the move becomes the main line, and the main line from that point
     becomes a variation. **Promote variation** and **Delete from here** work as in a review, on the main line too.
   - **Generate image** works as in a review (design 07, item 17), in the theme that the page shows. A position
     made in the board editor has only a main line: the image of a main line move ahead of the position on screen
     numbers the line from there.
3. **Labels on request:** "Evaluate quality" on a move of any line, main line too, searches the two positions to the
   label budget, as for a review's variation move (design 10). Other moves have no label.
   - **A move that is the engine's only good move** also searches the position before the enemy's last turn, which
     no pass searches on the board, unless the player looked at it. A Great needs that position (design 10, item 6).
     The move has no label, and its tooltip says "Not analyzed yet", until that search and the Great's confirmation
     end. No extra search runs where that position has its result, or where the move is not the only good one.
   - **A hard position's ◆ is the position's,** not a label (design 14): every move of the board's lines whose
     position before it has a result gets it, main line and variations, evaluated or not. A move whose position before
     it has no result says "Not searched yet" in its tooltip, and a marked move says "Hard position". The annotated
     record keeps "A hard position." for the moves evaluated only, as before.
4. **The engine:** the position on screen only, with the engine settings of the review (design 09): the network, the
   depth on screen, the time limit, the workers and the GPU. The review's depth applies only to "Evaluate quality",
   and the engine settings name it so ("Evaluate quality: Depth").
   - **The settings that never apply on the board are hidden,** not greyed out: "Review for" (the board labels the
     moves asked for, on both sides, and ignores it), and the Advantage chart's lines (the board has no chart). The
     help of the depth on screen and of the network leaves out the review.
   The results go to the browser's store, keyed by the position, as the review's (design 05). A position searched in
   a review opens with its result here, and the other way. The board reads the stored results of every position of
   its main line and of its variations before it shows, in one read of the store, as the review reads its own. It
   only reads: the engine searches nothing more. The labels and notes of the moves evaluated are in its first frame,
   and do not move the bar under the moves when they come (a layout shift). The other positions' results give their
   ◆ (item 3), so that a mark does not show only where the player stood during this visit. They give no label. They
   also give the lead in the moves' tooltips, and their evaluations in the record (item 7).
   - **With the engine off, the board shows the stored results,** as the review does: the position on screen shows its
     candidates and its search's visits from the store, and asks the engine for nothing. The end of a line whose game
     goes on is one of the positions read: the rules say there that the game is not over. With the engine on, the
     board shows the same result once and searches nothing for that position. Until the store's read ends, the board
     shows its loading skeleton, so it never says "Not analyzed yet." on a stored position first.
     `tests/board-stored-result.spec.ts` checks these points on Hedge School, Cyanotype and Mistak. A position with no
     stored result says "Not analyzed yet.".
5. **The ways in:**
   - **Analysis** in the header: the board as the player left it.
   - **A link** that carries a line: `/analysis#record=…` (a record), or `/analysis#packed=…` (a shared analysis),
     with `&at=` for the position (design 22). Without `at`, the board opens at the start (`linkAt` in
     `packages/analysis/src/boardLink.ts`).
   - **A game from the bookmarklet or the userscript** (design 11): the import page (`/import`, design 22) asks first,
     "Review the game" or "Analyze on the board" (`src/lib/review/Arrival.svelte`, in the choice's frame that
     Cyanotype shares, `packages/import/src/ToolChoice.svelte`). A player who watches a game on
     meaf.us or strategyjam.org often wants to show how a move could have gone, not to wait for the review of the whole
     game. When a player's name is wider than the line, this page breaks it inside the word. So do a shared review's
     arrival, the Review tab's list of games and the question before a delete. The players' cards and "Continue your
     last review" cut the name with "…".
     - **Review the game** keeps the game in the list of games, and reviews it.
     - **Analyze on the board** keeps no game in the list. The page goes to `/analysis#record=…&at=…&via=…`
       (`analysisAddress` in `packages/import/src/importHash.ts`): the game's moves are the main line, so each line that
       the player draws is a variation of the game. The board opens at the position that the game's page showed (`at`,
       design 11), else at the game's last move, the position that a page without a replay shows. `via` names the tool,
       for the import's source. The board checks the record and asks before it replaces the player's board, as for any
       record brought.
     - **The choice is the site's,** not the tools': the bookmark's loader stays as it is (`BOOKMARK_VERSION`), and the
       userscript updates itself, so no player installs a tool again. An older bookmark, or a userscript that
       Tampermonkey has not yet updated, gets the choice too, on the review if it opens the review. Its game carries no
       `at`, so the page gives the board the game's end as its `at`, and the board opens there.
     - **The page asks before it keeps anything.** It reads the record first, so a record that it cannot read fails at
       once. The engine's rules check the record on the page chosen. A player who closes the page imports nothing.
     - **A way that the site refuses for the game is off before the click** (`wayRefusals` in
       `src/lib/game/import.ts`, the choice's `refusal`). The player cannot click its button. Its reason takes the
       place of what it does. A game from a set-up start turns off the review only. Its reason has the words that
       Cyanotype shows too (`setUpRefusal` in `packages/record`), and sends the player to the Analysis board, which
       takes the game. A game of other rules turns off both ways, each with its own reason. The review's reason says
       that Hedge School reviews games of the online rules only. The board's reason says that the Analysis board shows
       only those games. Each reason is the one that its page gives after the click (`variantProblem`), so the card
       and the page cannot say different things.
     - **A kept game from a set-up start at the review's own address** gets the same refusal, on Hedge School and on
       Cyanotype. The games' list opens such a game on the Analysis board, so only an address written by hand names it
       there. The page starts no engine and does not keep the game as the last review. In the refusal, "the Analysis
       board" is a link that opens this game there, at the address that the list gives it
       (`packages/review/src/SetUpRefusal.svelte`, `onBoardHref`). Mistak's review reads a game from a set-up start.
     - **A partner's link** (design 18) goes straight to the review. Its button says "Review".
   - **The board's New menu,** beside its Export: every way to start the board again. Each replaces the analysis kept
     here, after the board asks (item 6).
     - **Standard start:** a new analysis from the game's start. Lichess's board needs none, since it keeps no
       analysis. This board keeps one, so the player needs a way back to an empty one.
     - **Board editor** (item 10), from the position on screen.
     - **Import a position or moves:** the position field and the moves field (item 9). The moves field asks for the
       moves "from the position": a game record, finished or not, or a plain list of edges. "A game" alone would read
       as a finished game. A position alone opens the board at it. A record is checked as an import is (the
       rules, the variant), and its line becomes the main line. It is not kept in the list of games. Its variations
       stay behind: the record's reader keeps the line only.
     - **Load an analysis file,** with the file chooser. An analysis file dropped in the Review tab comes here too. A
       file that cannot be read leaves the board as it was, with a line that says why.
   - **A link or a file with a move that the rules refuse** never opens cut short with no word, on the three sites:
     - **In the main line,** the board refuses the whole link or file, as it refuses a record. The notice names the
       move in the words of a record's refusal: "The Analysis board cannot load this link: Edge 4 (A10-D9), in turn 3,
       is not legal in its position. Your own analysis is here instead.", or "this file". Cyanotype and Mistak say
       "Move" in the place of "Edge". Mistak adds the engine's reason: "Move 4 (a1), in turn 2, is not legal in its
       position: a1 is not empty." The words do not say to check the record, because the player has none. The link
       leaves the address, and the player's own analysis stays. The check comes before the question "Replace your
       analysis?" (item 6), so the board never asks for a link or a file that it then refuses.
     - **In a variation,** the board opens with all the rest, and the notice says: "This link has a move that the rules
       do not allow. The board left out that move and the moves after it.", or "This file". Several such variations get
       this one notice. The game that the sender shows is whole, so a refusal of it all would take more than the fault
       does.
     - **An engine that fails** in the main line's check refuses nothing. The board opens, and reads the line again
       as it loads. An engine that fails there too gives the engine's line (item 6), and one error report goes for
       both.
     - **The notice stands at the board's left edge,** in the first row of the view, on the three sites. The board gets
       smaller by the notice's room, so that the step buttons stay in the window
       ([design 06](06-review-layout.md), item 1).
     - The main line's check is `linesProblem` (`packages/analysis/src/broughtCheck.ts`), with each site's words
       (`lineProblem`). The moves left out come from the board's load (`GameAnalysis.loadBoard`), and
       `leftOutNotice` (`kept.ts`) gives the notice.
6. **One board in each browser:** its main line, its variations and the moves evaluated, in the browser's store (the
   `branches` store, under `board`), and the position on screen, in the browser's local storage. It stays when the
   player leaves, as the review's variations stay. A link or a record brought in replaces it. The page asks first when
   the board has moves ("Replace your analysis?", `packages/review/src/ReplaceAnalysis.svelte`, which Cyanotype's
   board uses too).
   - **An engine that fails while the kept lines load takes none of them away.** The engine's rules read each kept line
     when the board opens. Only the engine's refusal of a move drops that move and the rest of its line. An engine that
     fails there (a worker that fails or ends, a trap of its module) says nothing of the line. The board then opens with
     the lines that the engine read, and the panel shows the engine's line: "The engine has an error. Load the page
     again." The line stays for that visit, also after a change of the network. A kept move whose name the site's own
     code cannot read is no failure of the engine: it drops, as a refused move does. Else a damaged name would show the
     engine's line at each visit.
   - **A refused move of the kept board drops with no word.** The rules allowed each of its moves when the board took
     it, so a refusal there means a damaged store or changed rules. The player brought nothing, and has nothing to open
     again. A link or a file is another case: its notice (item 5) tells the player that the sender's analysis is not
     whole.
   - **What the browser keeps in that visit** is the kept tree as it was, with the player's new moves after it, and the
     kept main line. So a new load of the page brings the analysis back whole, with the new moves. The board stays open
     because a module that fails at one kept line each time would else lock the player out of the board and its New
     menu. A new board, a link, a record or a file that the player opens replaces the kept board whole, as always.
   - **Two tabs with the board open** keep the changes of both ([design 07](07-lines-and-variations.md), item 7). A link,
     a record, a file or New in one tab replaces the kept board whole. A move in the other tab then joins the new board,
     with the moves before it, when the two boards have the same start and komi. The rest of the old board does not come
     back. A new board of another start or komi has no place for the move, also when it has no moves yet. The other
     tab's page then asks "Replace your analysis?", as below. A network chosen for the board in one tab stays through a
     move in the other.
   - **A move at the end of the main line is a choice of the main line,** also in a tab that does not show the other
     tab's changes. When one tab makes another line the main line, and the player then plays at the end of the main line
     that the other tab still shows, that line with its new move is the main line again. It is the player's later choice
     ([design 07](07-lines-and-variations.md), item 7), and it is the main line on the screen where they play. The line
     that the first tab chose stays as a variation.
   - **A deletion, a promotion, "Make main line" and "Evaluate quality" of a kept move** show on the screen in that
     visit, and the store does not get them. The board on the screen is not the whole tree, so a deletion there could
     take moves away that the player does not see. The panel's line tells the player to load the page again, and the
     change can then be made on the whole tree. The page shows the tree once its load has ended, so each change
     comes after the failure ([design 07](07-lines-and-variations.md), item 7). The promotion of a new move above other
     variations does reach the store. A new move made the main line does not become it there.
   - **An engine that fails at the same kept line at each visit** holds the whole tree at each visit. The player's new
     moves are kept, but no deletion reaches the store, and the page has no control that removes that line alone. On a
     board, New is the way out. A reviewed game has one way out: Delete in the list of games, then a new import of the
     game. That removes all the variations of the game. A review file of the game has the line too.
   - **A browser that fails to read the kept board takes nothing of it away.** The page reads a second time after a
     failure. When that fails too, a new board opens, and a change of it reads the kept board again before it writes.
     The browser then keeps the kept board, with the new moves after it. A kept board of another start or komi has no
     place for those moves, and a board whose read fails again cannot take them. The page then asks "Replace your
     analysis?", as for a link. It does not ask where the kept board has no moves. "Replace it" keeps the new board in
     place of the kept one. "Keep mine" loads the page again, which opens the kept board. A link, a record or a file
     asks first, as it does over a kept board with moves, and "Keep mine" loads the page again there too.
     The Openings page has one start and no komi, so its two boards always join, and it asks nothing. It never
     writes its whole board when it opens, because another tab can have changed the kept one. When a change of the
     player's is on the screen alone, a line over the board says so, as in a review (design 07, item 7): "The browser
     did not read your lines on Openings, so it does not keep your new ones. It still keeps the earlier ones. Load the
     page again to see them." The lines that the page adds from the book do not bring it, because the book gives them
     again at each visit. When a link brought a line that the browser did not keep, the last sentence is "Open the link
     again to see them.", because a new load of the page would lose that line. When the browser does not keep the
     player's change for another reason, the note of design 07, item 7, says why, with the words "your lines on
     Openings". The Analysis board has that note too, with the words "this analysis".
   - **A link or an analysis file made in that visit** holds the whole kept tree too, not only the lines on the screen.
     A new move that the player promoted above other variations comes before the kept ones there, as in the browser's
     store. A new move made the main line on the screen comes after the kept ones. Its place among the new moves can
     differ from its place in the store.
     The link counts its place on the main line on the screen, so it can open at another move of the kept main line.
   - The same rule holds for a link's board as it opens, for the Openings page's board, and for a game's variations in
     its review ([design 07](07-lines-and-variations.md), item 7), on the three sites.
7. **Share and export the analysis,** as the review's Export menu does:
   - **The link:** the main line, the variations, the moves evaluated, and the position on screen, packed as a
     review's shared link packs them (design 13). It holds no engine results: the recipient's browser searches what it
     shows.
   - **The analysis file,** to open elsewhere: the lines and the engine's results for every position of them, and of
     the positions one move from them, as a review file chooses them (`src/lib/game/analysisFile.ts`). It opens at
     once, from the board's Load. Item 11 gives its network.
   - **The record,** copied or as a file: the main line, the variations, the result `*` (unfinished, engine design
     04), the marks of the moves evaluated, and the evaluations of the positions searched (design 13's marks and
     `[%eval]` comments). It is written from the lines on the screen. When the engine failed to read a kept line, no
     record comes, and the menu shows the engine's line (design 13, "An engine that fails"). No record comes either
     while the board on the screen lacks a kept board that the browser did not give (design 13).
8. **Unfinished games:** the notation's result `*` marks a game not finished or not known. A record with `*` can be
   reviewed as any game, or opened on the board.
9. **A start from another position:**
   - **The board's start** is the standard start, or a set-up position in the notation. The standard start written out
     is no set-up start (`setUpStart` in `src/lib/engine/notation.ts`), so its stored results stay its own. Every query
     of the board sends it (`position`, with the moves after it), and the stored results' keys name it (`keyMoves` in
     `packages/analysis/src/cache.ts`), so that a line from one start never takes another start's results.
   - **The record carries the start:** the notation's `[Position "…"]` tag (engine design 04, as PGN's `FEN` tag),
     with the moves after it. The board reads it, and its record export writes it. A review refuses such a record,
     and says to open it on the board (`variantProblem` in `src/lib/game/import.ts`): a review is of a game played
     from the standard start. The board takes the record. It refuses a record of other rules in its own words
     (item 5).
   - **A link and a file carry it:** the board's link packs it in its tags as `Position`, as a record carries it, and
     the analysis file keeps it in its board (`start`). A record's komi goes the same way (design 24): `Komi` in the
     link's tags, and `komi` in the file's board.
   - **The turns number from the start's:** the edge count fixes the turn, so a line from edge 4 starts at turn 3,
     and its first edge can be a turn's second, written `3... D10-G12` in the record and "3. …" in the move list.
   - **The Import takes a position and moves apart,** as Lichess's board takes a FEN and a PGN: a position field
     (empty for the standard start) and the moves from it. With both, the record's own `Position` tag must be the same
     or absent. When a box changes, the dialog closes or the player leaves the page during the Import's check, that
     check opens nothing. With both, once the moves read, a problem of the position has the words that it has with
     no moves.
   - **A start that no game reaches does not open** (protocol 0.5's check, as the board editor's). The board's notice
     goes on after its colon with the words that the three sites share: "cannot import this position: no game can reach
     it." for a position, and "cannot import this record: no game can reach its start." for a record (`unreached` in
     `packages/engine/src/protocol.ts`). The Import shows the problem alone, so it says "No game can reach this
     position." (`src/lib/game/check.ts`). Each of the engine's reasons follows, as a sentence of its own.
     A shared analysis and an analysis file get the same check of their start, before their main line's (item 5):
     "cannot load this link: no game can reach its start.", or "this file". The player's own analysis stays. The board
     kept in this browser gets it too, because it can come from a visit before the check. A new board then opens in
     its place, as for a kept board beyond the komi's limit (design 24, item 15): "cannot open your own analysis: no
     game can reach its start." The browser keeps the old board until the first change on the new one, or until a
     link, a file or New brings another. Only the engine's answer on the start refuses it: its check, or its refusal
     of a start that it cannot read. An engine that fails in the check (a worker that fails or ends, a trap of its
     module) gives no answer. The kept board then opens, because its loss cannot be undone. A link or a file does not
     open, and its notice gives the site's line for the failure: "The engine has an error.", then "Open the link
     again." for a link, or "Load the page again." for a file.
10. **The board editor** (`/editor`, Lichess's board editor):
    - **Its entries:** the board's New menu and the Import's link, which start it from the position on screen, as
      Lichess's editor starts from its Analysis board, and a card on the home page. Its address is `/editor#position=…`.
      The position leaves the address at once, and the browser keeps the one being made, so that a reload keeps it.
      A link that the player opens over the editor, such as one pasted in its tab, loads the page again (`openLinked`,
      design 29, item 11). The link's position then takes the place of the one being made, as in a new tab.
    - **Three tools:** Blue's edges, Red's edges, and the marks. An edge is two clicks: its two points, at most 3 apart
      in each direction (the engine's 48 directions), or a drag from one to the other. The same edge again removes it,
      and the other player's tool gives it to that player. A mark is an edge of the turn: the waiting player's edges of
      the last turn (invincible, `*`) and the mover's edges of this turn so far (placed, `+`). The page writes `*` or
      `+` from the edge's player and the mover, so a mark follows a change of the edge count. A player has at most two
      marked edges.
    - **The right button draws the other player's edge,** as in drawing programs: in MS Paint the left button draws
      the main colour and the right button the second. With Blue's tool, a left click draws Blue and a right click
      Red, and the other way with Red's. The click that completes an edge sets its player, and the dashed edge shows
      the player of the last click's button. With the marks, the right button does what the left does. The editor has
      no notes, so its right button is free. The Analysis board keeps its right button for notes (design 07, item 16).
      **X** swaps the two players' tools, as Photoshop's X swaps its two colours. A touch screen has no right button,
      so it keeps the tool buttons.
    - **Chains:** after an edge, its end point stays as the next edge's first point, so an enclosure's chain of edges
      takes one click for each edge. **Escape** ends the chain, and so does a click on that point again (the way on a
      touch screen). A removed edge ends the chain. A point too far for an edge begins a new one, and a drag always
      begins its edge at the pressed point. The marks take two clicks each, with no chain. The cost: a new edge that
      starts near the last edge's end needs the chain ended first, or else the first click draws an edge from that end.
    - **The edge count follows the board:** it is the edges drawn, all but the two start edges (A10-D10 and Q10-T10,
      each player's edge before the first), until the player types a count, which then stays. A choice "Blue to play"
      or "Red to play" changes the count to the next count with that mover. With a count from the board, the choice
      stays as the player draws edges. A typed count changes to the next count from itself with that mover, and stays
      typed. The scores stay as they are until the player types them: 0/0 from the start. A position pasted or brought
      from another page follows the board when its count is the one that the board gives, with or without a mover
      chosen, and else keeps its count as typed (`CountRule` in `src/lib/editor/position.ts`). The browser keeps the
      rule with the position being made, so that a reload keeps it. The page says that the engine's numbers assume
      this count and these scores.
    - **The edge count and the scores are not the board's:** the notation stays a complete position. Neither follows
      from the edges on the board (the engine repository's design 04): a score adds each player's enclosed area at
      each turn's end, a cut removes an edge, and a timeout's forfeited edges count. The edges drawn are the edges
      played only when no edge was cut and no turn forfeited. An exact position comes from a real game: the import
      can analyze it.
    - **The edge count and the scores** are fields. The edge count fixes the mover and the edges left in its turn,
      which the page shows (a pass forfeits the rest of its turn, and the forfeited edges count). The page computes
      only the notation's turn structure (`moverOf` in `packages/analysis/src/turns.ts`, which Cyanotype's editor
      shares). The engine checks the rest. A score is 0 or more, and at most 2^53 - 1: a greater one, typed, pasted or
      from a link, becomes that limit. The engine gives no limit, but from 10^21 on the page would write a score with an
      exponent, which the notation does not have.
    - **Keys and clicks:** a list under the tools, closed until opened, gives the clicks, X and Escape.
    - **The position in the notation** is a field too, with a Copy button: it shows the position, and a position
      pasted there replaces it. The field starts at no width and fills its row beside the button (`w-0 flex-1`). A
      field's default width is 20 characters: as its least width, it made the panel wider than a 320-pixel window in
      DejaVu Sans and in Segoe UI. The editors of Cyanotype and Mistak have the same rule.
    - **Copy that the browser refuses says so,** on the three sites. The page selects the position in the field, and the
      line under the buttons gives the two ways to copy it by hand, as the engine measure's page does. While the field
      holds another text, the page selects nothing, and the line says to try again. The line goes at a Copy that works,
      at the next position that the page sets up, and at a text that does not read. The Export menu's line for a failure
      is a toast, and this line stands in the page: the selected field has the focus, and a phone's keyboard would cover
      a toast at the window's foot. The refusal goes in no error report, as the player can mend it.
    - **The buttons stand under the field, above what the page says of it:** first Analyze, Standard start and Remove
      all edges, then a refused Copy's line, then the reason of a text that does not read, then the engine's answer. A
      press on a button takes the focus from the field, so the page reads a typed text between the press and the
      release. A line that came in above a button moved it from under the pointer, and the browser sent no click. The
      reason can take seven lines on a phone, as it quotes up to 100 characters of the text, so no empty room waits for
      it. For a screen reader the reason is also the field's description, as the buttons stand between the two. The
      editors of Cyanotype and Mistak have the same order (`packages/review/src/EditorPosition.svelte`).
    - **The reason is one sentence on the three sites:** "This is not a position that the editor can set up: …." Each
      site's reader gives the words after the colon. The sentence is in `packages/review/src/editor.svelte.ts`.
    - **While the field's text does not read, the page does not judge a position.** The engine's answer is for the
      position that read before. Under the reason, "A game can reach this position." would seem to be about the text.
      So the engine's answer goes, be it good or bad. It comes back when the text reads again as that position. For
      another position, it does not come back while the engine reads: a screen reader would say the old answer again.
      A line on the engine itself stays ("The engine reads the position…", or that the engine failed).
    - **The line that says why a click on the board did nothing** stands above the buttons, under the tools. It goes
      when the player types in the position's field. So it does not go in a press on a button, where it would move the
      buttons up from under the pointer. A number typed in a box does not take it away: a press on an arrow of the box
      types too, and the arrow would leave the pointer. The editors of Cyanotype and Mistak do the same.
    - **The engine draws and checks the position** at each change (request 16, protocol 0.5's `describe`): the board
      with its regions, and whether a game could reach it. A position that no game reaches shows the engine's reasons,
      its named edges glow on the board, and Analyze is off. A finished game (120 edges) cannot be analyzed either.
    - **A position that the engine refuses** shows the engine's reason, and Analyze is off. The board keeps the last
      position that the engine drew. When the editor opens with such a position (a link, or the one that the browser
      kept), the engine has drawn none yet, and the board stays as it is before the first answer. Standard start, a
      pasted position and Remove all edges bring the engine's board back with no reload.
    - **Before the engine's first answer** the page shows its panel and the position as it is made, as the editors of
      Cyanotype and Mistak do. The board has the edges and their marks as the position gives them, with no regions
      (`madeBoard` in `src/lib/editor/position.ts`, which Learn's boards use too). The page says that the engine reads
      the position, and Analyze is off. The player can change the position as soon as the page's code runs. A position
      from the field, from a number's box or from a button turns Analyze on, and a press waits for the engine's answer
      ("Analyze right after a new position", below). So the page has its height at once, and Back opens it at the place
      where the player left it. Until the code runs, the page shows the standard start. The position of a link, or the
      one that the browser kept, then takes its place.
    - **An engine that fails after its start** refuses nothing (design 29, item 11, `answered`). The page shows the
      site's line for a failure ("The engine has an error. Load the page again.") in the place of the engine's answer,
      also when it had refused the position before. The player keeps all that does not need the engine: the tools, the
      numbers, the field, Copy, Standard start and Remove all edges. The board shows each position as it is made, with
      no regions, until the engine draws one again. Analyze is off, because nobody knows whether a game can reach the
      position. The browser keeps the position, so the page loaded again opens with it. The editor asks the engine
      again at each change, as an engine can answer again after a trap of its module. Its answer then takes the line
      away. The editors of Cyanotype and Mistak do the same, with their engines' names (`broken` in
      `packages/review/src/editor.svelte.ts`).
    - **Analyze** opens the Analysis board from the position (`/analysis#position=…`), after the board asks before it
      replaces its analysis.
    - **Analyze with a text in the field that does not read** keeps the player on the editor, by the mouse and by the
      keyboard. The reason shows, and the field gets the focus and a red border, as in the Import dialog. The board of
      the last position that read does not open: the player asked for the position in the field. So Analyze takes a
      press while the field holds such a text, or a text that the page has not read, also when the engine turned down
      the position before it. The editors of Cyanotype and Mistak do the same.
    - **Analyze right after a new position** waits for the engine's answer. The board opens at the answer when a game
      reaches the position. If not, the page stays and shows the engine's reasons. What the player does next ends the
      wait: a change of the position, a letter in a field, or a click on anything but Analyze. So does the leave of the
      page (`pagehide`): a browser can bring the page back as it was, and its engine answers then. So no board opens
      that the player did not ask for last. A new position from the field, from a number's box or from a button leaves
      Analyze on until the engine's answer. The editors of Cyanotype and Mistak do the same (`wanted` in
      `packages/review/src/editor.svelte.ts`).
    - **No button moves in a press.** A press on a button takes in the field's text. A button that then leaves the
      pointer gets no click. Three things keep it in its place:
      - The lines under the buttons keep their height from the start of a press to its click, on each site (`room` in
        `packages/review/src/EditorPosition.svelte`). The engine's reasons for the position before go in the press,
        and on a page scrolled to its end, a shorter page would move the buttons down. A press can also end with no
        click, such as a right click. The lines then let their height go half a second after the pointer's up. They do
        not do it at once, because a finger's click is an event of its own that comes after the up. A system's own menu
        can take the up of a right click, so the page's `contextmenu` event counts as an up.
      - The words beside the count ("1 edge left in the turn") keep the room of the longest ones, on Hedge School and
        on Cyanotype (`packages/review/src/TurnLeft.svelte`). Longer words can take a line of their own on a phone.
      - Cyanotype builds its board again for each new position. The browser does not scroll the page to follow the
        board's hexes (`overflow-anchor: none`).
    - **Standard start** and **Remove all edges** reset it. The field then shows the new position. A text in the field
      that did not read goes, with its reason, also when the board holds that position already.
11. **An analysis file opens with its own network,** as a review file's game reviews with its own (design 09). The
    browser's store keys each result by its network, so a board that searched with another network would not read the
    file's results. It would search every position again, and each move evaluated would say "Evaluating…" meanwhile.
    - **The file names its network:** `engine`, with the network's id, its name, its file's SHA-256 and the CPU
      module's search, as a review file's review names them (`FileEngine` in `packages/analysis/src/files.ts`). It is
      the network that the board searched with when the player saved the file. The field is new, so the file's version
      stays (design 13).
    - **A file without it,** written before, gives its network by its results' keys: the network that the site ships,
      when the results of the site's search are of one such network. A network that the site no longer ships does not
      count: no search of this site reads its results.
    - **A file of several networks asks the player** which network the board uses (`ChooseNetwork.svelte` in
      `packages/review`). The question names each network with its count of results, and says that the board uses one
      network at a time. Cancel keeps the board as it was, and keeps none of the file's results.
    - **A file of a network that the site no longer ships asks too.** The board cannot show its results, and it does
      not search the file's positions with another network until the player chooses one. The question names the
      file's network when the file names it, and offers the networks of the Network setting. Cancel keeps the board as
      it was. The engine lock keeps every network that a file can name today (design 09, "The earlier networks"), so
      this question comes only after a release that drops a network.
    - **The board keeps the network as its own:** the Load puts it in the board's address (`&network=`), and the board
      keeps it with its tree in the browser's store (`network` in `KeptBoard`, `packages/analysis/src/kept.ts`). So a
      reload keeps it. The board searches with it, and reads the file's results in its first frame, with no search.
      The settings kept in the browser keep their network for every other page, and their other settings serve the
      board too. The board keeps no depth of its own: "Evaluate quality: Depth" stays the browser's.
    - **The engine settings say so:** "This board came from an analysis file. It keeps its own network, …", with the
      network's name. A network chosen in the Network setting becomes the board's own, and the board searches again
      with it. The browser's network stays as it was. An earlier network, off the menu, has the note of design 09.
    - **A board brought another way** (New, the Import, a link, the board editor) has no network of its own: it uses the
      browser's. A link holds no results, so it names no network. A board whose own network has left the engine lock
      uses the browser's, as a game's own settings do.
    - **The file that the board saves** names the board's network, its own or the browser's.

## Why

- **Each page has one job.** The review judges a game played, and its line is the game. The board explores, and its
  line is the player's. Lichess and chess.com both keep a free board beside the review.
- **The board costs only what the player looks at:** no pass over a game, so it is ready at once on any machine.
- **Labels on request,** as a review's variations have them: a line played to see an idea should cost no search, and
  a label where the player did not ask is noise (design 07).
- **One board, not saved analyses:** Lichess's Analysis board is not saved either. Its Studies keep work. Studies
  are later here too (design 19), as files and links.
- **The record carries a start, not a position alone:** the moves since the start keep the line, which the move list
  shows and the network's history reads. The notation's `[Position]` tag does this, as PGN's `FEN` tag does.

## Alternatives

- **Analysis as a mode of the review page:** one page, but its line would have two meanings, and a game's review
  mark and report would sit beside a free board.
- **Saved analyses in the list of games:** the list would mix games played with lines explored. Studies are the
  place for kept work.
- **A link with a position only** (a FEN-like line): it loses the moves before it, and so the line on the board.
- **An analysis file opened with the browser's network** (the first build): the file's results waited unused, and the
  board searched every position again, unless the player chose the file's network. Nothing on the page named it.
- **A file without its network takes the network with the most results:** a file of several networks then opened
  with one that the player did not choose, and said nothing. The question names them and says why.
- **A file of a network that the site no longer ships, shown as a review snapshot** (design 20): the board would read
  the file's results with no network, and search nothing. It needs a board form of the review snapshot, and a store
  that keeps a network's results after the site stops shipping it (design 20, item 8). The engine lock still ships
  every network that a file can name, so the board asks instead. A later change shows these results, before a release
  that drops a network (beads abscls-iwbs).
- **An export of the lines alone,** with no results (the first choice): that is a board editor's output. The board's
  work is the engine's searches of the lines that the player explored, deeper than a review's, and the analysis file
  keeps them.
- **The editor before the engine's check:** a board that could not occur would be searched, and its numbers would
  mean nothing.

## Consequences

- **Practice** (request 15) can end on the board too: a practice game is a played game, so it opens in the review.
- **Analytics** (design 17): `editor_open` when the editor opens, and `editor_analyze` for its Analyze. A second press
  while the board's page loads is the same opening, and counts no more. `analysis_open` when the board opens. A game
  brought to it is an import, as one brought to the review: `import_game` with `import_to` = analysis, and a tool's game
  chosen for the board keeps its tool as its `import_source`. A shared analysis or an analysis file is a load:
  `load_saved` with `load_source`. The board's features, settings' changes and exports are the review's events: the
  page's address tells them apart in the reports.
- **An unfinished line's end is searched,** on the board and in a review of an unfinished game: the review reads a
  line's last position as the result only when the game is over there (`review` in `packages/analysis/src/model.ts`).
- **The early access shows the board** (design 11).

## Where it is

- `src/routes/analysis/+page.svelte`: the board, its store and its ways in. `packages/analysis/src/session.svelte.ts`:
  its engine, the review's (`EngineSession`). `packages/review/src/ReviewView.svelte`: the view, in its board form
  (`BoardForm`). `packages/analysis/src/analysis.svelte.ts`: the board form of the analysis (`setMain`, `playLine`,
  `judgedMain`, `keptBoard`), and the kept lines that the engine did not read (`addNodes`, `nodesToKeep`, with tests in
  `keptLoad.test.ts` and `tests/kept-lines-failure.spec.ts`). `src/lib/game/board.ts`: the link and a record's line.
  `src/lib/game/analysisFile.ts`: the analysis file. Their frames are shared with Cyanotype:
  `packages/analysis/src/boardLink.ts` (the link, and the network in the board's address: `withNetwork`,
  `addressNetwork`) and `packages/analysis/src/files.ts` (the file, its network: `fileNetwork`, `boardNetwork`,
  `networkQuestion`). The board's own network: `withBoardNetwork` in
  `packages/analysis/src/settings.ts`, `keptShipped` in `packages/analysis/src/kept.ts`, `setBoardNetwork` in
  `packages/analysis/src/analysis.svelte.ts`, and the question in `packages/review/src/ChooseNetwork.svelte`.
  `packages/review/src/NewMenu.svelte` and `ExportMenu.svelte`: the menus. `packages/review/src/ImportDialog.svelte`:
  the Import's dialog. `packages/analysis/src/model.ts`: `onlyJudged`. `src/lib/game/paste.ts`: a pasted record, with
  the start's tag and the place of a problem from `packages/record/src/record.ts` (`withStartTag`, `pastedError`).
  `src/routes/editor/+page.svelte` and `src/lib/editor/position.ts`: the board editor.
  `packages/review/src/editor.svelte.ts`, `EditorPosition.svelte` and `EditorKeys.svelte`: its shell (the opening, the
  engine, the field, Copy, Analyze and the events). `PositionCheckStatus.svelte` there: its status, the engine's
  reading and its position check. Cyanotype's and Mistak's editors share all four. Cyanotype has the board editor and
  the New menu too (its design 33, "The board editor"), and Mistak has them with a standard start for each trained size
  (its design 34, "The board editor").
  `packages/import/src/importEvents.ts`: the imports' events, with Hedge School's sources in `src/lib/game/sources.ts`.

## Log entries

- [decisions/product.md](../decisions/product.md): "The Analysis board" (2026-10-14).
- [decisions/product.md](../decisions/product.md): "An analysis file opens with its own network" (2026-11-11).
- [decisions/product.md](../decisions/product.md): "The Analysis board shows the stored results with the engine off"
  (2026-12-08).
