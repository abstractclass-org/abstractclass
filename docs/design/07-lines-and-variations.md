# The engine's lines and the player's variations

**Status:** in force, and built. **Decided:** 2026-10-10 and 2026-10-11, from KaTrain's and Lizzie's lines on the
board, Lichess's lines, variations, keys and move menu, and Go's way of showing a variation without notation.

## Context

The review showed the engine's candidates for a position with their values, but not why a candidate is good or why
the game's edge was bad. The answer is in the moves that follow: the engine's expected line (KataGo's `pv`, in every
analysis reply) and the player's own tries.

The tools that the site follows:

- **KaTrain and Lizzie** (Go): point at a candidate on the board, and its line appears on the board as numbered
  stones. KaTrain draws them one move at a time (`set_animating_pv`, `katrain/gui/badukpan.py`, with an option to
  turn it off).
- **Lichess** (chess): the engine's lines as text under the engine's header. Pointing at a move shows a small board at
  that move, and clicking it plays the line up to there into the analysis as a variation (`renderPvs`,
  `ui/lib/src/ceval/view/main.ts`). A move made on the board that differs from the game's makes a variation, shown in
  brackets under the move in the move list. Its keys (`ui/analyse/src/keyboard.ts`): ← and → go along the line. At a
  fork, ↑ and ↓ pick the line that → follows, and elsewhere they go to the first and the last move. Shift + ← and → go
  to the previous and the next fork, and Shift + ↑ and ↓ to the line beside this one. Space plays the engine's best
  move. A
  right-click on a move opens its menu (`ui/analyse/src/treeView/contextMenu.ts`): "Promote variation", "Make main
  line", "Delete from here", and copying the line's text.
  Lichess lists one line by default (`ceval.multipv`, 1, up to 5 in its settings), and keeps a game's analysis tree,
  the player's variations with it, in the browser (`ui/analyse/src/idbTree.ts`, the IndexedDB store `analyse-state`).
- **Go tools** (KaTrain, Sabaki, Lizzie) show a variation without notation: numbered stones on the board, and the
  game tree as circles.
- **chess.com** has an "Explore" mode in its Game Review: free play, left by a button. It judges the moves tried there.
- **KaTrain** analyses each move added to its tree (`analyze_fast`) and colours each node by the points it lost. A
  middle click plays the line under the pointer. Its keys (`gui/theme.py`): z and x beside ← and →, b back to the last
  variation point, n to the next mistake.
- **En Croissant** (`src/state/keybinds.ts`): x and c for the previous and the next variation, Shift + ← and → for the
  branching points, the Delete key removes a move. **Sabaki** (`src/menu.js`): Ctrl + ↑ and ↓ for the previous and the
  next fork.

Enclosure differs from Go in one way that matters here: an edge can cut enemy edges, and a line's edges can
cut edges that are on the board, so a line drawn over the board can show edges that the line itself removes.

## Decision

1. **The engine's line is drawn on the board** while the pointer is on a candidate, on the board or in the candidates
   table (KaTrain's and Lizzie's way):
   - Its edges as far as the search trusts them (below), dashed in each mover's colour, each with a number in a circle
     of the mover's colour. The candidate is 1. The first build cut it at 6 edges (three turns), a number of the
     site's own, not of KaTrain's or Lizzie's: the visits alone end it now, as they end the listed line.
     A number stands on its edge's midpoint. Where two edges of the line have one midpoint, the later number would hide
     the earlier one. Each of the two then moves along its own edge, away from the other
     (`src/lib/board/lineNumbers.ts`). In the usual crossing it then stands on its own edge alone. The next distance
     between two midpoints is 0.5. Both numbers can be read there, so they do not move. A third number can stand near
     the two. They then take the most readable of their places, and one of the two can stay on the midpoint. An edge
     that the line draws later moves neither, unless its number would hide one of them.
   - The board shows what the line does: the edges it cuts leave the board and are drawn cut (faded, dashed, with ×,
     as the last edge's cut is), and the regions are the ones after the line's last drawn edge. The engine's rules
     give both (`describe` of each position along the line).
   - **One edge at a time** by default ("Animated" in the display settings, KaTrain's way): the first edge, then one
     more every half second, and the line stays drawn at its end. Pointing at the listed line's last edge shows the
     whole line at once. The menu offers "Static" (all at once) instead. With reduced motion asked for, the line is
     drawn all at once.
   - The players' tags above the board show the area after the line's last drawn edge, in the accent colour (design
     06), so the area that a line closes or opens shows as the line is drawn.
   - While a line shows, the other candidates leave the board, so that its only numbers are the line's. The table
     keeps the candidates' ranks.
   - A line is shown only for a candidate with enough visits: the engine's first choice, or 15% of the most visited
     candidate's visits (the board's own rule, KataGo's `minVisitPropForLCB`).
   - **A line stops where its search thins out:** before its first edge with fewer than 25 visits through it (KataGo's
     `pvEdgeVisits`, asked for with `includePVVisits`, [request 05](../requests/05-pv-visits.md)). 25 is KaTrain's
     `low_visits`: below it, KaTrain draws a candidate small and faint, without its numbers. A line needs one edge after
     the candidate. Another candidate's table row says that it has too few visits for a line.
   - **The line grows with the search.** While the position is searched, a line can lengthen or change. The edges
     already drawn stay, and the drawing goes on from there. The regions and areas of the shared edges stay until the
     rules give those of the new edges.
2. **One line is listed under the candidates table** (Lichess lists one by default): the line of the candidate
   pointed at, or else of the selected candidate, rank 1 or the row last clicked (a click on a candidate on the
   board selects it too). So the pointer can go from a row to its line. The list shows the trusted line, as the board
   does. Pointing at an edge of the list draws the line up to it on the board, all at once. A click plays
   the line up to it as a variation and goes there (Lichess's `playUciList`). Where the line is the game's own
   continuation, the click goes along the game. The list's edges that are already in the tree, the game's own or a
   variation's, show as hollow circles (in text, dotted underlines), with "played in the game" or "in a variation" in
   their tooltip, so that the player sees where a click's variation will start.
3. **A player's own moves are always on in the Analysis** (Lichess's way, not a separate mode): at any position, one
   of the mover's nodes, then a marked end (the puzzles' edge input, on the position's rules from the engine's
   `describe`). Only the points a click acts on take the pointer, so that the candidates under the other points keep
   their hover and their clicks. A move that is the game's goes along the game. Another move makes a variation, and the
   new position is searched. The status line says what the next click does ("Now the edge's second point"). Escape drops
   an edge started. **A drag plays an edge too** (Lichess drags a piece as well as taking two clicks): a press on a node
   and a move of more than 4 pixels starts the edge there, the dashed edge follows the pointer to a marked end, and the
   release there plays it. A release elsewhere leaves the edge started. A press and release on one point is a click. On
   a touch screen a drag that starts on a point plays, and does not scroll the page.
4. **The game is a tree, as Lichess's analysis tree.** A place is a path of moves from the start. A node's children are
   the game's next move, then its variations in the order they were added. A variation's positions come from the
   engine's rules, and each is searched, as the game's are, when the player looks at it. **Lichess's keys:** ← and → go
   along the line on screen, back to the parent and on to the first child. At a fork, ↑ and ↓ pick the line that →
   follows (the board shows the picked edge, and the move list marks the picked move with a dashed outline and brings it
   into view), and elsewhere they go to the start and the line's end. Shift + ← and → go to the previous and the next
   fork, and Shift + ↑ and ↓ to the line beside this one, from the nearest fork above. Home and End go to the start and
   the line's end. **Single keys beside the Shift keys,** from other tools: k and j go back and forward (Lichess's). b
   and n go to the previous and the next fork (KaTrain's b). So do [ and ], and Shift + k and j (Lichess's). Comma and
   period go to the line before and after. x shows or hides the threat (Lichess's key, design 31): En Croissant's x and
   c for the line beside this one gave way to it, and c went with x. t shows or hides the area map (KaTrain's key for
   its Territory, design 30), and Shift + t goes to its next style. None of them clash. Kept free for later: m and
   Shift + m for the next and the previous mistake (KaTrain's n, which the forks take here), and Delete. "?" opens the
   list of keys and clicks (Lichess's "?"), as does "Keys and clicks" in the display settings.
5. **Variations show in the move list** under the turn where they start, after its comments (Lichess's column view):
   each on its own row, indented, and every turn with its number ("19..." for a row that starts at a turn's second
   edge). Where a variation forks again, its row ends at the fork, and every line from the fork follows one step further
   in, the first line too, so that the lines from a fork stand side by side (Lichess's way inside a variation).
   Lichess's tree stands beside them (its column view, `ui/analyse/css/_tview.scss`): the lines from one position hang
   from one rule, each with a tick, the rule ends at the last line's tick, and a shallower fork's rule passes the lines
   nested in it (`treeLines`). A turn's notes and variations share one band across the move list, as Lichess's
   "interrupt": a faint background and a rule above and below tie them to the turn, and they start at the
   list's left, so that a variation's row has the list's whole width.
6. **Without notation by default** (Go's way): a variation's edges are marks in the mover's colour, after their turn's
   number. The turn numbers place the edges, so the marks carry no numbers: numbers of their own would read as a
   second, unrelated count beside the turns. The listed line's marks are numbered as the board numbers the line. A
   mark's tooltip names its turn and edge. The display settings offer "Pills" (the default), "Dots" (circles, Go's
   stones) and "Notation" (the record's, with the cut mark). The digits in the marks and the rank badges are centred
   on their own height (`text-box: trim-both cap alphabetic`).
   - **Pills by default:** Go tools show a variation as stones, since a Go move is a point and a stone is its shape.
     An Enclosure move is a line between two points, so a pill along it is the nearer form, and it shows what the
     turn numbers do not: the edge's direction. A dot shows only whose edge it is, which the turn already tells.
   - **Pills** are this site's own form: no published tool shows an edge's direction in a move list. Each edge is a
     capsule in its mover's colour, at the edge's exact slope on the board (24 slopes, since an edge has no head), and
     every pill has the same length, so that a short edge stays as plain as a long one. A pass is a round dot. In the
     listed line, the number stands upright on the pill's centre: the centre is a disc as wide as the pill, so the
     number has the pill's colour behind it at every slope. A pill is never taller than its length, so every pill has
     one height and a row stays even. Its box is only as wide as the pill turned, so a steep pill takes little width.
     The variation's pills are 1.15 by 0.5 times the text's size (the dots are 0.85 across). The line's pills are about
     1.6 times the text's size long, against 1.16 for its circles.
   - **Spacing:** dots and pills stand closer than words: an eighth of a rem between them (a quarter between words),
     and a dot's or pill's button has a small margin for the outline that marks the move on screen. Between turns the
     turn number, or a small gap in the line, keeps the turns apart.
7. **A game's variations are kept in this browser** (Lichess's way), under the game's id, each node with its place
   among the variations from its parent, and come back when the game is opened again. A variation's analyses are in the
   analysis cache, which is keyed by the moves. Only the engine's refusal of a move drops a kept variation. When the
   engine fails while the variations load, the review opens with the ones that it read, and the panel shows the engine's
   error. The browser keeps the others as they were, with the player's new moves after them. What a deletion does in
   that visit, and the way out when the engine fails there at each visit, are in [design 21](21-analysis.md), item 6.
   - **The review and the board show once the variations have loaded,** so the player changes no tree that is still
     incomplete. The analysis does not rely on that. A change during the load would lose none of the variations: its
     write carries the change alone. A board's main line stays the kept one. The load itself writes nothing.
   - **Two tabs with one review or one board open lose none of each other's changes**
     (`packages/analysis/src/kept.ts`, `TreeChange`). A write carries what the player changed: a line added, a
     deletion, a promotion, a move evaluated, a main line. One transaction reads the tree that the browser holds then,
     makes the change to it and writes it. A tab shows the other tab's changes when it loads again.
     - A line that both tabs add is there once. A new variation comes after all the others, also the other tab's.
     - A line that one tab deleted does not come back through a change of another line in the other tab.
     - When one tab deletes a line and the other goes on from it, the new moves stay, with the moves before them. This
       holds in either order. A deletion takes only the moves that its own tab had.
     - Of two promotions, the later one comes first. A promotion, a main line or a network that the browser refused (a
       full store) waits in its tab, and gives way to another tab's later one.
     - A game deleted in one tab keeps no variations through the other tab. The same transaction looks for the game.
     - A board has one main line, so the later choice of a main line stands. The moves of the other main line stay as
       a variation. When a deletion takes a move of the main line, the kept main line ends before it. The board carries
       it on along the first variation there when it opens.
     - [Design 21](21-analysis.md), item 6, says what happens when one tab opens another board.
   - **A browser that fails to read the variations takes none of them away** (`packages/analysis/src/kept.ts`,
     `readKept`). The site reads a second time after a failure. When that fails too, the review opens without the
     variations. A change then reads them again before it writes. The browser keeps the variations as they were, with
     the player's new moves after them, as after a failure of the engine. A deletion in that visit takes none of the
     kept variations away, because the player did not see them all. While the read still fails, the change stays on the
     screen alone, and the next change tries again.
   - **A line over the review says so,** on the three sites (`UnreadLine.svelte` in `@abstractclass/review`): "The
     browser did not read your variations of this game, so it does not keep your new ones. It still keeps the earlier
     ones. Load the page again to see them."
     - It shows from the player's first change that the browser does not keep (`GameAnalysis.changesUnkept`), and not
       from the opening. Each change reads the variations again first, and that read can succeed. So at the opening the
       line would not be true yet, and nothing is lost. It goes when a later change reads them and the browser keeps
       every change. When the write itself then fails, the note of changes not kept takes the line's place, because
       that is then the reason.
     - A game that another tab deleted has no such line from the player's next change on, because the browser then keeps
       no earlier variations. The note of changes not kept says it instead (the point below).
     - Its room is there from the opening, wherever the browser did not give the variations (`openedUnread`), with the
       text invisible. So nothing moves when the line comes or goes. The cost is an empty space over the review in that
       rare case.
     - It is a status and no error, because the review works.
     - A game that this tab alone holds shows the line on that game instead (`LinesOver.svelte`). A new load of the page
       would lose the game. When the browser keeps the game and refused only a change of it, both lines are true. Then
       both show, with the refused change first.
     - The Analysis board has no such line, because it asks "Replace your analysis?" ([design 21](21-analysis.md),
       item 6). The Openings page has the line with words of its own (the same item).
   - **Changes that the browser does not keep have a note with the reason,** on the three sites: in a review, on the
     Analysis board and on the Openings page (`NotKeptNote.svelte` in `@abstractclass/review`, `notKeptText` in
     `@abstractclass/analysis`). It starts: "The browser did not keep your latest changes to the variations of this
     game, because". The Analysis board says "this analysis" and the Openings page "your lines on Openings". The rest
     depends on the reason (`GameAnalysis.whyNotKept`):

     | Reason | The end of the text |
     | --- | --- |
     | A full store refused the write. | "its storage is full. To keep them, make space on this device, or delete the data of other sites in the browser's settings. Then add one more move in this tab." |
     | The write failed in another way. | "its storage had an error. To try again, add one more move in this tab." |
     | The store did not open, because it was full. | "its storage is full. To keep your next changes, make space on this device, or delete the data of other sites in the browser's settings. Then load the page again. That load removes your latest changes." |
     | The store did not open, because another tab of the site holds an older version of it open. | "another tab of this site blocks the storage. To keep your next changes, close the other tabs of this site. Then load the page again. That load removes your latest changes." |
     | The browser opens no store for the site. | "it does not let this site keep data. You lose them when you close this tab or load the page again. To keep your next changes, open this site in a window that is not private. Make sure that the browser's settings let the site keep data." |
     | Another tab deleted the game. | "you deleted the game in another tab. You lose them when you leave this page or load it again." |

     - When a newer version of the site takes the store (design 04, item 1), this note does not show: the site's own
       note says it, on every page, and one more move would not help.
     - One note shows at a time, with the latest reason. It never shows with the line above it ("did not read").
     - After a refused or failed write, the change is in the tab's memory alone. The next change that the store keeps
       takes it along, and the note goes. The store does not try again without a change, so the note asks for one more
       move.
     - An import's variations that wait beside the game take the player's refused changes along, when the store keeps
       the game's next write, such as the review's mark. The note goes then too, with no move of the player's
       (`db.ts`, `onKept`). It stays while one change of the player's is not kept.
     - When such a write finds that another tab deleted the game, the refused changes go with the game (design 04,
       item 1). The note then gives that reason, and no longer asks for one more move. The changes are on the screen
       alone, in the open review. Where the game is there again, the next change in that review that the store keeps
       takes them along, and the note goes. It stays until then, also when the store keeps another write of the game.
       The variations that the store had before the deletion do not come back, but for the moves that such a change
       goes on from.
     - When this tab itself deletes the game, the reason goes with the refused changes. A later review of the same game
       starts with no note. When the browser fails to delete the game, the changes and the note stay.
     - A store that the browser did not open keeps nothing, whatever the player does, until the page loads again. So the
       note does not ask for one more move there.
     - It is a note over the foot of the page (`Toast.svelte`), because it comes in the middle of a visit and nothing
       may move. It does not close itself, because the player loses the change with the tab. The player can close it.
       It then comes back only for another reason, for a refusal after a write that the browser kept, or when the game
       opens again in the tab, whose memory still holds the change.
     - Two rules hold for every toast of the sites (`Toast.svelte`), so for the Export menu's and the image's too. Its
       status is in the page before its text, so that a screen reader says the text
       ([ARIA22](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22)). When a toast closes while a key's focus is in it,
       the focus goes back to the control that had it. Where that one does not take it, the nearest control does.
     - A game that this tab alone holds has no such note, because the line on that game says it. So a review never shows
       the two reasons of a store that did not open. When the browser keeps the game and refused a change of the game
       too, the line over the review says how to make space. The note then ends: "because its storage is full. After you
       make space, add one more move in this tab."
     - On the Analysis board, a link, a file or New that replaces the board is a new write of the whole board
       (`GameAnalysis.keepWhole`). The note of the board before goes, because its changes went with that board. When the
       browser does not keep the new board, the note comes as the board opens, but not for a board from a link: the link
       still has it, so the note waits for the player's first change.
   - **A deletion stands.** A new move waits for the rules before it joins the tree. When the player deletes the
     variation that the move follows in that time, the site drops the move, and the position on screen stays where the
     deletion put it. So neither the tree nor the browser holds a position without its start. The move stays dropped
     when the player plays the deleted variation again before the rules answer. A review's own line has no deletion, so
     a move from it always joins. The Openings page is an exception: a move there waits for the book first, and a
     variation deleted in that wait comes back whole with the move.
8. **The candidates' ranks are rounded squares,** on the board, in the table and before the listed line, and the
   line's numbers are circles (Go's numbered stones), so a rank is never read as a line's number. The threat's numbers
   are warning triangles (design 31), so that the threat never reads as an engine's line. No other mark of the board
   is a triangle. While a line shows, the other candidates still leave the board.
   - **A rank is a distinct move.** In a position that is its own image (the start, under the mirror of row r to row
     20 - r), the engine searches one edge of each mirror pair and lists the other with the same numbers (protocol
     0.4, its "symmetric twins"). The table has one row for the pair, with a mirror mark (⇅) whose note names the
     twin ("Mirror: A10-D11"). The marks stand in one column, after a slot as wide as the widest edge's name.
     A mark shows whole or not at all, and the move comes first: where the cell has no room for both, as in a phone's
     window, the mark goes and the move has the whole cell (`fitNames`). The move's title then has the mark's words,
     because the board numbers only the rows that it draws. A touch shows no title, so the table's header opens the
     column where a mark is gone ("Edge ›", design 06, item 12), and the open column shows each mark. The board
     draws both edges with the pair's rank. Pointing lights one edge: the row is the searched edge, and on the board the
     edge under the pointer, with its own line. While that line shows, the other edge of the pair leaves the board, as
     the other candidates do. The ranks count the distinct moves, so the start's first five moves are ranks 1 to 5, not
     1 to 10. The opening book's rows and their numbers follow the same rule (design 32, item 3).
9. **A click on a candidate pins it,** on the board or in the table: the list shows its line, and the board keeps its
   line, still drawing, when the pointer leaves. A second click unpins it. The pinned row has an accent bar on its left.
10. **Playing a candidate:** Space plays the pinned candidate, or rank 1 (Lichess's Space plays its best move). A
    double-click on a candidate on the board plays it, and so does the listed line's first edge.
11. **A variation's edges have no labels unless asked,** and a variation's positions are searched only while the player
    looks at them (Lichess's way). A line is often played only to show something, and searches for its labels would
    take the machine from the game's review. The move menu's "Evaluate quality" asks for the labels of the move's
    turn: every variation move of the turn is evaluated, and the positions before and after each are searched to the
    label budget (after the position on screen, before the rest). A position that the opening book holds is not
    searched: the labels take the book's values there, as on the game's line (design 32, "A book position's
    values"). The turn is judged as the game's turns are (`judgeTurn`), and each edge as the game's edges are
    (`judgeMove`, the same bands): "Review by" chooses which shows. By edge, a variation's edge is also Best when its
    turn is the engine's best turn in either order, as on the game's line (`labelInTurn`, [design 10](10-labels.md)).
    Until then the move list shows a pulsing "…" after the move, and the move's tooltip says "Evaluating…", for as long
    as a search for the move can run or runs. A search can run when the engine is on, and its network is loaded or
    loads. Where none can, the move has no pulse, and its tooltip says "Not analyzed yet", as the game's moves say it,
    and then why and what the player can do: "The engine is off. To evaluate this move, set the engine switch to on."
    (the engine's switch is its pause), "The engine has an error." and "A review snapshot does no searches."
    (`searchWait.ts`). A move says that the engine has an error only when a search that the move waits for failed: the
    search of the position before it or after it, or a search that its Great waits for (`GameAnalysis.judgeFailed`).
    The failure stays until a new search of that position runs, until a search of it gives a result (also one that ran
    when the other failed), or until the store gives the position's result. Another move's failed search does not
    change the move's text, and another network clears every failure. While the analysis has a failure, the panel
    says "The engine has an error. Load the page again." For a link's board, or a line brought to Openings, that the
    browser did not keep, it says "Open the link again." The line of an engine that did not start ends in the same two
    ways. The error itself goes into the error report only. The rule is the same by edge and by turn (design 06,
    item 8), in the review and on the Analysis board.
    The board's main-line moves that the player evaluated get the same tooltips, and no "…": the game's moves have
    none. A player that "Review for" leaves out shows no labels, so
    their moves show no wait either. When the label comes, the move shows it as for the game (Great, Inaccuracy,
    Mistake, Blunder), by turn after the move that ends the turn, with every label in its tooltip, and the board shows
    the badges of the turn just played. A book move's label shows as the book mark (design 32, item 4). By edge, the
    label, the "…" and the ◆ are inside the move's button, in each form of the variations (text, pills and dots), as a
    game move's are (design 06, item 8). Pointing at any of them previews the move's line, a click goes there, and a
    right-click opens the move's menu. In pills and dots, the round button then grows into a capsule round the shape and
    its marks, and its outline goes round all of them. By turn, the label is the turn's, not a move's: the label, the
    "…" and the ◆ are the turn's own button after the move that ends the turn, as the game's judgement cell. That button
    acts as the move that ends the turn, takes its "here" and picked outlines, and its title is the turn's tooltip. The
    pointer on it lights the turn's edges in its row with it (design 06, item 8). The move's button stays round in pills
    and dots, and a turn with no label, no "…" and no ◆ has no such button. By turn, where the turn has such a button,
    a move's tooltip names the move only, as a game edge's tooltip names no label by turn: no label, no "Hard position"
    and no wait. In text the move then has no tooltip, and in pills and dots its tooltip is the turn's number and the
    move. A turn with no such button gives the turn's tooltip to the move that ends the turn, in each form, as the
    button would give it: the label (Best, Excellent or Good) or "Not analyzed yet" and the reason, then "Not searched
    yet". "Review by" changes how the moves are grouped, not what a row tells, and that move is the only place in the
    row for the turn's tooltip. Each part is as tall as its glyph, so a label keeps the row's height. A variation's
    parts have no slots of their own, because a variation's rows do not line up in columns. The moves evaluated are
    kept with the variations. A variation that stops in a turn's middle has no turn label until the turn ends.
    - **A move that is the engine's only good move** also asks for the position before the enemy's last turn, when
      that position has no result of the label budget: a Great needs it (design 10, item 6). A position of the game has
      it already. A position of a variation has it when the player looked at it or evaluated a move from it. The move
      list shows "…" until that search and the Great's confirmation end. Where the position has its result, or the
      engine does not find the move to be the only good one, no search is added.
    - **A hard position's ◆** (design 14) needs no request: it shows wherever the position before a variation move has a
      result, from the search of that position. By edge, it follows the move and its label, in the move's button. By
      turn, it is in the turn's own button after the move that ends the turn, from the harder of the turn's positions.
      It shows for the side reviewed only, as the labels. A marked move's tooltip says "Hard position". A move whose
      position before it (by turn, one of the turn's) has no result says "Not searched yet". A move without the mark and
      without that word is easy.
12. **Lichess's move menu** on a variation's move, by a right-click or a long press: "Evaluate quality" (item 11),
    "Promote variation" (the nearest variation on the path that is not the first from its parent becomes the first, as
    Lichess's `promoteAt`) and "Delete from here" (the move and what follows it, and the place on screen goes to the
    fork when it was inside). Every move, the game's own too, has the submenu "Generate image" (item 17). On the
    game's own moves in a review, the other actions are off: the review is of the game, so its line stays first, and
    its moves are evaluated already. On the engine's lines and the notes, the same menu opens with each action off,
    not the browser's menu. The Analysis board's main line has the actions, and "Make main line" for a variation's move
    (design 21). The release of a long press that opens the menu does not go to the move. Some browsers click the move
    on that release (Chromium's touch emulation does), and the position on screen would then change under the menu.
13. **A variation's preview:** pointing at a move of a variation's row in the move list shows the variation's line on
    the board, from the position where the line leaves the game, up to that move (`branchLine` in `tree.ts`). A row that
    forks from another variation starts at the fork, but its line starts at the game: the preview draws and numbers the
    edges that the row shares with the other variation too. With the game A1 A2 A3 A4 and the variations A1 B1 B2 B3 and
    A1 B1 C1 C2, pointing at B3 numbers B1, B2 and B3 as 1, 2 and 3 from the position after A1, and pointing at C2
    numbers B1, C1 and C2 as 1, 2 and 3. It is drawn as the engine's line is (item 3): the edges numbered, one at a time
    or all at once (the same display setting, "Lines on the board"), with the edges they cut and the regions they close,
    from the variation's own positions. Meanwhile the board shows nothing of the position on screen (no candidates,
    labels or own moves), and the status line says "Variation preview" and the position where the numbering starts. The
    engine's best line under a bad turn (item 15) shows in the same way, from where it leaves the game. The preview ends
    a moment (120 ms) after the pointer leaves the move, unless the pointer comes onto another move first, so that it
    can cross the gap between two moves without the board going back. A click goes to the move. A display setting turns
    it off ("Preview variations"). Rows of dots or pills look alike, and the board tells them apart. A small board that
    pops up beside the move (Lichess's board on its engine lines) was the other choice: the main board is larger, and it
    draws as the engine's line does.
14. **A played move's preview:** pointing at one of the game's moves in the move list shows the position after it,
    with the move as the last edge, and nothing of the position on screen. The status line says "Preview" and the
    move. It ends as the variation's preview does, a moment after the pointer leaves the move. A display setting turns
    it off ("Preview played moves"). This is the site's own: Lichess's move list has none (its small board shows only
    a move of an engine line, `ui/lib/src/ceval/view/main.ts`, `renderPvBoard`), and the help pages of chess.com and
    Sabaki name none. Hover previews exist in browser extensions for those sites and in one Go client (SWHub).
    - **A preview starts only from a mouse,** for every kind: a played move, a variation's move and a move of the
      engine's line. The move list listens to `pointerenter` and `pointerleave` and acts only when `pointerType` is
      `"mouse"`. A touch screen has no hover (design 33, item 6), and a pen counts as a touch (item 8). A browser also
      sends `mouseenter` for a touch, but it sends no `mouseleave` until the next touch elsewhere, so a preview that
      the touch started would stay on the board after the release, with a status line that says "Click to go there."
      On a touch screen a tap goes to the move at once, so a preview there has no use. The light of a turn's group
      (design 06, item 8) goes with the label's preview, so only a mouse lights it. The engine table's rows and the
      engine's line list under the table also act only for a mouse.
    - **Every hover of the review acts only for a mouse,** on the board and in the charts too. Hedge School's board
      lights a candidate and shows its line, shows a label's note, and tints a point and draws its ghost edge only for a
      mouse.
      The Advantage and Difficulty charts show their note and their line only for a mouse. A tap still does what it
      does without a hover: a tap on a candidate pins its line, a tap on a chart goes to its position, and a tap on a
      point begins or ends an edge. A tap on a label's badge does nothing. One helper, `byMouse` in
      `packages/review/src/byMouse.ts`, wraps each of these handlers, and no hover listens to `mouseenter`,
      `mousemove` or `mouseleave`. A browser also keeps the `:hover` state on a tapped element until the next tap
      elsewhere. So a candidate's light is a class that `byMouse` sets, and the point's tint is a `:hover` rule inside
      `@media (hover: hover)`, as Tailwind's `hover:` variant is. The accent border of a hovered button is one rule for
      every page of the sites (`packages/site/src/site.css`), inside the same query. The browser cases are in
      `tests/hover-touch.spec.ts`.
15. **The engine's best line as a variation** under a Mistake's or a Blunder's note (Lichess shows the engine's line
    after a mistake as a variation): candidate 1's line from where the mistake started (by turn, from the turn's start),
    as far as the search trusts it (by visits, as the listed line), behind candidate 1's badge.
    - **It starts where it leaves the game,** as a variation does, and is the first of the variations from there. A line
      that leaves the game only after the turn shows nowhere: the engine played the turn as the player did.
    - **It is part of the tree** (`withLine` in `tree.ts`), as Lichess's computer lines are nodes of its tree, marked as
      the computer's. Along the line, each edge is the first child of the edge before it. An edge the player has
      played shows as the variation's own (solid, with its label), and an edge not played shows a little faded, so that
      the engine's line and the player's own edges read apart. Where a variation follows the line, the two are one row.
      Where they part, the row forks: the line's way first, then the variation's.
    - **A click on a faded edge** plays the line up to there as a variation (as the listed line's click does). The
      played edges then show solid in the same row, with no second row. Pointing at a faded edge previews the line up to
      it on the board, as a variation's line (item 13): from where it leaves the game.
    - **The line follows the search, and the player's variations stay.** The faded edges are not kept. When the line
      changes, a variation the player played along the old line shows as a variation of its own, and a variation on the
      new line merges into it. While its position's search can still change it, the line's rows gleam as the progress
      bars do: the line updates after each slice of the search. That is while a search of the position runs to the
      visits that the line shows or more (a shallower result does not replace the line), or while the label stage has
      yet to reach those visits.
16. **The player's notes on the board** (Lichess's circles and arrows, from its chessground board's drawable shapes):
    a right-click on a point rings it, and a right drag from a point to another draws a line between them. A note is
    only a drawing: it is not an edge, and it cuts and encloses nothing. Drawing a note again removes it, and in
    another colour changes its colour. The keys held choose the colour, as chessground's brushes: purple with no key,
    yellow (Shift or Ctrl), green (Alt) and grey (both). Lichess's red and blue would read as the players' colours
    here. "Keys and clicks" lists the colours with their keys, so that each can be found. A left click
    on the board clears the position's notes (chessground's `eraseOnClick`). The notes belong to the position on
    screen, as Lichess keeps an Analysis board's shapes on each position of its tree, for the visit only: they are not
    kept in the browser. They hide while a preview shows another position.
17. **An image of a line** (the move menu's submenu "Generate image", item 12, in a review and on the Analysis
    board): players share lines with their community as screenshots, a position and how it could have gone, with the
    edges numbered. The image is a PNG of the board with a caption under it, made in the player's browser. The
    submenu has "Copy static", "Save static" and, for a line of one edge or more, "Save animated". These words stay
    as they were asked for: "Generate", "static" and "animated" are not approved words of Simplified Technical
    English.
    - **The line, by the move under the menu** (`imageLine` in `lineImage.ts`):
      - A variation's move: the variation's line from where it leaves the main line, numbered as its preview numbers it
        (item 13, `branchLine`). The position on screen does not change it.
      - A main line move ahead of the position on screen: the line from the position on screen to that move. A
        position made in the board editor has only a main line, so this is how a player shares a line from it.
      - Any other main line move (on screen, behind it, or on another line than the one on screen): the position
        after the move, with the edge that it cut, and no numbers.
    - **The engine's line:** a right-click, or a long press on a touch screen, on an edge of the engine's line under
      the candidates table opens a menu with the same three items, under the heading "Generate image". The line is
      the engine's line from the position on screen up to that edge. On a candidate's row, the line is the
      candidate's whole line, as the board draws it when the pointer is on the row. The menu has only the image's
      items, since the move menu's other items act on the tree, and the engine's line is not in it. The rules play
      the line for the image, as they play the line that the board draws. A candidate with too few visits for a
      line, and the rest of the table, keep the browser's own menu. The board's candidates keep it too: a
      right-click on the board writes the player's notes (item 16). A long press's release plays nothing, as in the
      move list. One function draws the image of a line of the tree and of the engine's line (`imageOf` in
      `ReviewView.svelte`): it takes the line's start, its number of edges, and a function that gives its edges and
      the position after the last.
    - **What the board draws:** all the line's edges at once with their numbers (the Static form of "Lines on the
      board", whatever the setting), the edges that they cut and the regions after the last edge, and the player's
      notes (item 16) on the position where the line starts. No candidates and no labels. The invincible edges follow
      the display setting.
    - **The caption** (text that explains): the turn and who plays where the line starts ("Turn 12. Blue plays two
      edges."), then each player's score and area there ("Before edge 1: Blue has a score of 34 and an area of 12. …")
      and after the line's last edge ("After edge 6: …"), and the site's name, small. A position with no line gives
      its numbers once.
    - **The drawing** (`boardImage.ts`): the site draws the board's component (`Board.svelte`) apart from the page,
      writes each element's computed colours and fonts into a copy of its SVG, and removes the board. A canvas draws
      the copy at twice the board's size on screen, at least 1,200 pixels wide, with the caption under it. The drawing
      is the review package's (`packages/review/src/boardImage.ts`), and Cyanotype's image of a line uses it too (its
      design 33, "The image of a line"): each site gives its board's component, its drawing of the board, and its
      words in the caption and the file's name.
    - **The look:** the theme that the page shows when the player chooses the item: the light look in the light
      theme, the dark look in the dark theme. With the theme "System", the image takes the theme that the page shows
      (`data-theme` on the page, `theme.svelte.ts`). The board's colours and the caption's background and text are the
      theme's. The site reads a board's styles in one task, which a change of theme cannot break into. The animated
      image styles each frame's board just before it draws it. A change of theme between two of its frames starts the
      image again, in the new theme. So no image mixes the two themes, and the page answers the player between frames.
    - **The clipboard:** `navigator.clipboard.write` with a `ClipboardItem` (Chrome, Edge, Safari, Firefox 127 and
      later). The write starts within the player's click, while the canvas still draws the image, as Safari and
      Firefox ask. Where the browser refuses an image, a note says "This browser cannot copy an image. Save the image
      as a file." with a "Save image" button. An image that the site does not make says "The site did not make the
      image. Try again.": the rules did not play the engine's line, the line's position left the tree, or the browser
      did not draw or encode the image (a canvas too large for its memory). A second try draws it again. The error's
      message goes into the error report only (design 17, "Error reports", `image`). "Save static" gives a file,
      `hedge-school-after-edge-N-line-M.png`: the line starts after edge N and has M edges.
    - **The animated image** ("Save animated"): an animated GIF that plays the line as the board's Animated form of
      "Lines on the board" draws it. The first frame is the whole line, for 2 seconds: an app that shows only an
      animation's first frame, or a still preview of it, shows the line. Next is the position where the line starts,
      with no edge, for 1 second. Each next frame adds one edge, with its number, the edge that it cuts and the regions
      after it, for half a second. Then the image plays again from the whole line, with no end (the NETSCAPE2.0
      extension's loop count 0). Each frame is drawn as the static image is, with the same size and the same caption,
      so the first frame and the frame of the last edge are the static image, but for the colours below. A position
      with no line has nothing to play: the submenu does not show the item. The file's name is the static image's,
      with `-animated.gif` in place of `.png`.
    - **GIF, not APNG:** an animated PNG (APNG) is an image of the PNG standard, and browsers play it. But Windows
      Photos and Discord show an APNG as a still image, its first frame. GIF plays in each of them.
    - **How the animated image is made** (`gif.ts`, `animatedBoardImage` in `boardImage.ts`): the canvas draws each
      frame, and the site's own code encodes the frames as one GIF89a, with GIF's LZW compression. The encoder is
      short, and its palette needs a rule of its own (below), so no library does it. After the first frame, a frame
      holds only the box of the pixels that changed, at its offset, drawn over the frame before it.
    - **The colours:** a GIF holds 256 colours, and the image holds more: its anti-aliased pixels blend the flat
      colours. The flat colours stay exact. The palette holds first the theme's colours of the board, its dots,
      the players, the numbers on the badges and the caption. A colour that the site does not give, such as the dots'
      on Mistak, takes no place. Then comes each colour that fills a 2 × 2 block of pixels somewhere (the regions,
      for example, blend a player's colour over the board), the colour of the most blocks first, to 192 colours. A
      median cut of the other colours gives the places that are left. Each pixel keeps its own colour where the
      palette holds it, and takes the nearest colour where it does not. Nothing is dithered.
    - **No "Copy animated":** the clipboard keeps one frame. Chromium's clipboard refuses an `image/gif`, and it
      encodes a PNG that a page writes again, as one frame: an animated PNG loses its frames there (the tests are in
      decisions/product.md, "An animated image of a line" and "The animated image of a line is a GIF"). So the
      submenu does not offer a copy of the animated image.

## Why

- **The board is where the line is read.** A line's edges matter by where they go: which region they close, which
  edge they cut. Text names the edges but leaves the player to find them on the board.
- **One edge at a time shows the order.** A line can jump from one side of the board to the other, and the numbers
  alone make the reader search for the next one. The list's last edge shows the whole line for a player who saw
  the order.
- **The cuts and the regions keep the line honest.** In the first test, a line of 6 edges cut 3 of the enemy's
  edges (the sample game after edge 30). Drawn over the board as it was, the line crossed edges that would be gone.
- **Two shapes for two kinds of number.** With the listed line, a candidate's rank and a line's numbers show side by
  side under the table, and in circles both read as a line. Hiding the other candidates was not enough.
- **A click pins, and does not jump.** A click that drew the whole line at once did two things. Pinning keeps the
  line the player chose on the board while the pointer goes to the list or the move list.
- **Lines from barely searched candidates mislead.** A candidate with a handful of visits has a line from a handful
  of visits, and the end of any line can rest on a visit or two. KaTrain and Lizzie draw the whole line and do not ask
  for its visits. The site cuts it, with the count that KaTrain uses for an uncertain candidate. The visits through a
  move can grow along a line (graph search), so a line stops at its first thin edge, not where the visits sum up.
- **Always-on moves and inline variations** are the Analysis board's common way (Lichess), and need no step to start.
- **Labels on variations only when asked:** a variation is often a demonstration (an engine line played out, or a try
  followed to its end), and a label needs both its positions searched to the label budget. Searching every position a
  variation adds spends the machine on lines nobody judges. A try the player wants judged costs two searches, on
  request.
- **A click pins, so playing needs another gesture.** Space is Lichess's. A double-click keeps the board's own way of
  playing a candidate, without a stray click changing the position.
- **One listed line** keeps the move list's room. The table already lists every candidate, so the list shows the line
  of the one the player picks.
- **Circles, not notation:** an edge's name is two points to find on a 19 × 19 board. Go tools leave notation out of
  their variations for a board of that size. Numbers that match the board's line badges are read on the board itself.
- **An image of a line has the look that the player sees.** The image matches the board on the player's screen. A
  player who uses the dark theme shares the board that they study, and a player who wants the light image for paper
  or for a light forum chooses the light theme first. The dark board keeps the edges' and the regions' contrast as the
  screen shows it, so its image reads as the board does.
- **An image made in the browser** keeps the site static: Lichess renders its board images on its server from the
  FEN, and this site has no server.

## Alternatives

- **Text lines only** (Lichess's lines): the board keeps the candidates, and the player reads the line from text.
- **The candidates as turns** (tried, and taken back): each candidate with the next edge of its line, at the first
  edge of a turn of two. One search gives one turn for each first edge, the best turn that starts with it. So the
  rows rank first edges, not turns. When A then B is the best turn, A then C the second, and B then D the third, the
  table shows A B and then B D, and A C not at all. The second row then reads as the second-best turn. The values do
  not change either: a first edge's values are already those of its best turn. The listed line under the table shows
  the second edge of the candidate pointed at.
- **All at once by default:** simpler, but the order of a scattered line is hard to follow.
- **Numbers on the new point** (Go's numbered stones): different from the candidates' badges by place, but an edge
  that joins two nodes has no new point.
- **A different shape for the line's numbers** (rounded squares): the line's numbers then differ from Go's numbered
  stones, and from the list's circles.
- **Numbered circles in the move list's variations:** they match the board's line, but beside the turn numbers they
  are a second count, and a variation's numbers do not say where it leaves its variation.
- **A fork's first line going on in its variation's row** (Lichess's column view, for the game's own line): the first
  line then reads as the variation, and the others as set apart from it.
- **A search when pointing at a weak candidate:** a line for every candidate, but the machine works while the player
  only looks, and the line comes late.
- **The thin edges drawn faint** (KaTrain's way for its uncertain candidates): more to see, but faint edges still draw
  the eye and invite a reading.
- **A share of the candidate's visits** as the line's threshold: it scales with the search, but no published tool uses
  one.
- **A separate Explore mode** (chess.com): a stray click never changes the line, but there is a step to start.
- **A tree beside the move list** (Sabaki, KaTrain): clear for many variations, but it takes space the analysis column
  lacks, and it is a large piece of work.
- **One listed line for each candidate on the board** (Lichess with more lines on): every line at once, but 2 to 8
  rows taken from the move list.
- **Variations for the visit only:** simpler, but the work on a variation is lost when the tab closes.
- **A click on a candidate plays it** (KaTrain, Lizzie): fast, but a stray click changes the position, and pinning
  would stay in the table only.
- **Labels on every variation edge** (KaTrain judges every move in its tree, chess.com the moves tried): each new
  position searched to the label budget at once. It was built and checked, then left out: the searches went to lines
  played only to show something.
- **Labels only on the player's own edges:** fewer searches, but still a search for every try.
- **No labels on variations at all** (Lichess): no searches, but a try could not be judged as the game's edges are.
- **Delete only, by a key or a button:** no way to order the variations.
- **"Make main line" in the review:** the review's labels, chart and summary would follow a line that was not played.
- **The symmetric twins as rows of their own** (KaTrain's, Lizzie's and Sabaki's way: KataGo lists each twin, and they
  show it as a candidate): the start's table then spent two rows on each move, with the same numbers, and the ranks
  counted each move twice. One row for the pair keeps the table's rows for distinct moves, and the board still shows
  both edges, since either can be played.
- **The light look in either theme:** the light board keeps its contrast on paper and on chats of either background,
  and the images of one line look alike whoever made them. But the image of a player who uses the dark theme then
  differs from the board that they study and share.
- **All of an animated image's boards styled in the player's click:** a change of theme cannot come between two
  frames. But the click's task then holds every frame. For a line of the whole game of
  `tests/fixtures/hedgefund-review.json` (122 frames), in headless Chromium, that task took 1.5 seconds, and the page
  kept every frame's SVG until the end.
- **A board image rendered on a server** (Lichess's Share & export): the same image for every browser, but the site
  then needs a server.
- **Screenshots only:** no work, but the player crops by hand, holds the pointer on a move for its preview, and has no
  caption.

## Consequences

- The analyses keep each candidate's line and the visits through each of its edges (the cache's shape version 4).
  Every search asks for them (`includePVVisits`).
- The review has a worker for the rules alone (`EnginePool.rules`): a line's positions and a player's moves need the
  rules at once, and a search worker takes one request at a time.
- A position in a variation needs its own analysis. Protocol 0.3 gives the network no moves from before the root, so a
  position gets the same analysis however it was reached.
- The browser's store has a third store, `branches` (its version 3): under the game's id (`gameId`, the SHA-256 of
  its moves), each variation node's path, its order, and whether its move was evaluated (the kept shape's version 2.
  Version 1 kept the lines, and is still read).
- An evaluation's searches have the pool's priority 7, between the position on screen and the review's stages.
  The searches of a Great that the player asked to evaluate have it too: the confirmation of the gap, and the position
  before the enemy's last turn. The game's own confirmations have the label stage's priority.
- The Report and the Advantage chart are the game's alone. In a variation, the chart marks the position where the
  variation leaves the game.

## Where it is

- `src/lib/board/Board.svelte`: the line as far as drawn (`line`), its cuts and regions, the hidden candidates.
- `packages/review/src/ReviewView.svelte`: the place in the tree (`path`), the line of the candidate pointed at, its
  animation, the click that shows it whole, the players' areas, the listed line (`lineList`), the variations in the
  move list (`branch`), and the keys.
- `packages/analysis/src/tree.ts`: paths, the game's line, a variation's rows, and the forks for the keys (`prevFork`,
  `nextFork`, `siblingLine`), with tests in `tree.test.ts`.
- `packages/analysis/src/analysis.svelte.ts`: `lineSteps` (the line's positions from the rules), `toAnalysis` (the
  line), `branches`, `addLine`, `deleteFrom`, `promote`, `judge`, `addNodes` and `keepBranches` (the variations and
  their keeping), `rulesAt` (the rules for the player's moves), and the searches on any path.
- `packages/analysis/src/model.ts`: `judgeMove` (a move's loss and label, for the game's moves and a variation's),
  `judgeBranchMove`, `valuesAfter` (tests in Hedge School's `src/lib/review/enclosure.test.ts`).
- `src/lib/board/Board.svelte`: `onlyActive` (the points that take the pointer), `oncandidatedblclick`, the pointer's
  press, drag and release (a click, a dragged edge, a note), and the notes drawn.
- `src/lib/board/lineNumbers.ts`: `numberPlaces`, where the line's numbers stand, with tests in `lineNumbers.test.ts`.
  The browser test, on the page and in the image: `tests/engine-line-image.spec.ts`.
- `packages/review/src/notes.ts`: the notes, `toggleNote` and `brushFor` (tests in `notes.test.ts`), which Cyanotype's
  board uses too (its design 33, "The player's notes"). Their colours are in `packages/review/src/review.css`.
  The browser test of the notes on Practice's board: `tests/notes.spec.ts`.
- The image of a line: `packages/review/src/lineImage.ts` (`imageLine`, the animation's frames `lineFrames`, tests in
  `lineImage.test.ts`), `src/lib/review/enclosureImage.ts` (`IMAGE_WORDS`: Enclosure's words, tests in
  `enclosureImage.test.ts`), Enclosure's part of the view (`src/lib/review/enclosureView.ts`, `image` and `imageBoard`),
  `packages/review/src/boardImage.ts` (`imageParts`, which takes the words: the board drawn apart from the page,
  `squareSvg`, the PNG, `copyPng`, the caption's place `captionLayout`, the caption's and the file name's rule
  `lineCaption` and `lineImageName`, and the animated image, with their tests in `boardImage.test.ts`),
  `packages/review/src/gif.ts` (the GIF and its frames, `addFrame`, tests in `gif.test.ts`), and in `ReviewView.svelte`,
  `imageTreeLine` (the line's edges, as a variation's preview draws them, by `treeLine`),
  `imageOf`, `copyImage` and `saveImage`. The note is
  `packages/site/src/Toast.svelte` (the Export menu's too). The board that the image draws takes the tokens of the
  theme that the page shows (`src/app.css`, `packages/site/src/site.css` and `packages/review/src/review.css`).
- `packages/analysis/src/model.ts`: `enoughVisits`, `trustedLine` (the 25-visit cut, with its tests in
  `src/lib/review/enclosure.test.ts`). `src/lib/review/enclosure.ts`: `lineMovers`, `LineStep`.
- `src/lib/review/display.ts`: the "one edge at a time" setting, and `branchText` (circles or notation).
- `packages/storage/src/db.ts`: the `branches` store.

## Log entries

- [decisions/product.md](../decisions/product.md), "The engine's line on the board", "The engine's line: where it
  stops", "The engine's line listed, and variations", its two rounds of feedback, and "The player's own moves, keys and
  the move menu", "An image of a line", and "An image of a line in the player's theme".
