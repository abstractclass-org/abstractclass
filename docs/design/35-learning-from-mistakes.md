# Learning from mistakes

**Status:** accepted for the build, with the recommended answers to its six questions. The answers are under review
("Questions under review"), so an answer can still change. Hedge School's review has the card, with the two hints, the
enemy's answer to a refused turn and the game's turn after a solved moment. These texts of the card are under review
too: "Finish" on the last mistake, no loss in the text where it reads 0.0%, and the words of the hints, of the enemy's
answer and of the game's turn. Cyanotype's review has the mode too, with its hint in words and its ring (item 7).
The texts of item 7's table are under review too. Mistak keeps the Report's buttons out.
**Decided:** 2026-12-23.

## Context

A review shows a player what each move cost and what the engine prefers. It does not ask the player to find anything.
Lichess's "Learn from your mistakes" does: it goes back to the position before each mistake, and the player looks for a
better move.

Hedge School had such a walk, the tab "Retry mistakes", and removed it
([decisions/product.md](../decisions/product.md), "The 'Retry mistakes' tab removed"). It asked for an edge as good as
the engine's first choice. That edge is often hard to spot, and sometimes no person would find it. So the retry taught
little. Its margin of 2% of win chance also came from a wrong reading of Lichess's code.

This design brings the walk back on Lichess's rules. These points are settled:

- It is a mode of the review's analysis column, above the move list, and it starts from the review's Report.
- The engine's line and an area map are its help.
- It judges a tried move by a search of the position after it.
- It accepts any move that keeps the win chance near the position's, not only the engine's first choice.
- Puzzles keep their own rule: one clearly best answer ([design 01](01-analysis-tool.md), principle 7). They share the
  move input and the search with this mode, and nothing else.
- The key moments are gone ([decisions/product.md](../decisions/product.md), "The charts mark every label, and every
  label has the review's depth"). This mode chooses its own moments.

### What Lichess does

Read in lila at commit
[`6c77a4e`](https://github.com/lichess-org/lila/tree/6c77a4e067d18dead9bdeafb9c1b9a126b247112). `povDiff` is half the
difference of two winning chances from −1 to +1, so it is a difference of win chance from 0 to 1
([`winningChances.ts`, line 36](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/ui/lib/src/ceval/winningChances.ts#L36-L37)).

1. **The page chooses the moments, not the server**
   ([`nodeFinder.ts`, `evalSwings`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/ui/analyse/src/nodeFinder.ts#L19-L31)).
   A move of the side reviewed counts when the win chance before it and after it differ by more than 0.10. The rule
   takes the absolute value, but the next rule leaves out every gain. A move also counts when a mate in 3 or fewer was
   on the board and is gone after it.
2. **The position before the move needs a computer line.** The server adds one only where it gave the move an advice,
   Inaccuracy or worse
   ([`TreeBuilder.scala`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/modules/tree/src/main/TreeBuilder.scala#L63-L72)),
   and only where the engine's first move is not the move played
   ([`AnalysisBuilder.scala`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/modules/fishnet/src/main/AnalysisBuilder.scala#L100-L110)).
   This is the server's one part in the choice. An advice comes only after a loss, so a gain has no computer line and
   is never a moment.
3. **An opening move that masters play is left out**
   ([`retroCtrl.ts`, lines 102 to 125](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/ui/analyse/src/retrospect/retroCtrl.ts#L102-L125)).
   The rule holds in standard chess only, and only before the game's middlegame. The page asks the masters' database
   for the position when the moment comes up. It drops the moment when the database has the move in more than one game.
4. **Some tries pass or fail at once**
   ([`onJump`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/ui/analyse/src/retrospect/retroCtrl.ts#L130-L152)).
   The computer line's move, a masters' move and a checkmate pass. The game's own move fails.
5. **Any other try is searched in the position after it.** The evaluation is enough when the search has ended, has
   1,000,000 nodes, or has run for more than 3 seconds
   ([`isCevalReady`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/ui/analyse/src/retrospect/retroCtrl.ts#L154-L160)).
   This search runs also when the player's engine switch is off (`forceCeval`).
6. **The try passes when it loses less than 0.04 of win chance** against the position before the mistake
   ([`checkCeval`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/ui/analyse/src/retrospect/retroCtrl.ts#L162-L171)).
   The code gives no source for 0.04. It was 0.035 until a commit named 'tweak "learn from your mistakes" to be faster
   and easier' ([`a50f658a9`](https://github.com/lichess-org/lila/commit/a50f658a9)).
7. **What the player sees**
   ([`retroView.ts`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/ui/analyse/src/retrospect/retroView.ts#L39-L168)):
   - **Find:** "12. Nf3 was played", "Find a better move for white", "View the solution" and "Skip this move". A red
     arrow shows the game's move
     ([`autoShape.ts`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/ui/analyse/src/autoShape.ts#L138-L141)).
     The computer lines of the unsolved moments are hidden.
   - **Evaluating:** "Evaluating your move ..." and a progress bar.
   - **Fail:** "You can do better", "Try another move for white". The board goes back, and the try leaves the tree.
   - **Win:** "Good move", then "Next".
   - **View:** "Solution", "Best was Nf3", then "Next".
   - **Off track:** "You browsed away", "Resume learning".
   - **End:** "Done reviewing white's mistakes", "Do it again", "Review black's mistakes".

   A counter shows the progress. A solution viewed and a move skipped count as solved. There are no hints. The page
   keeps no progress after a reload. The side is the one at the bottom of the board. The mode opens while the server's
   analysis still runs, and at its end it then says "Waiting for analysis".

[research/01-ux-survey.md](../research/01-ux-survey.md) ("Learning from the game") has the two thresholds right. The
code corrects or completes it on these points:

- `nodeFinder.ts` is in `ui/analyse/src/`, not beside `retroCtrl.ts`.
- The swing is an absolute value in the code. The computer line is what leaves out the gains.
- The opening rule holds only in standard chess, before the middlegame, and for a move in more than one masters' game.
- The survey does not say that the computer line exists only after an Inaccuracy or worse, nor when an evaluation is
  enough.

## Decision

Items 1 to 6 are for Hedge School. Items 7 and 8 give what differs on Cyanotype and on Mistak.

### 1. The moments

**A moment is a turn of the side reviewed with the quality label Mistake or Blunder.** Nothing else chooses it. With
the setting "Review by" set to Edge, the review judges each edge, and a moment is an edge with one of these labels. So
the number of moments is the Report's count of Mistakes and Blunders, less the turns with a pass, or by edge less the
passes (below).

| Lichess's rule | Here | Does its reason hold? |
|---|---|---|
| A swing of more than 0.10 | A loss of more than 0.10: the lower end of the Mistake band ([design 10](10-labels.md), item 4) | Yes, by the site's own test and not by chess's curve. The two rules are one: on Lichess too, a Mistake starts at 0.10 of win chance (0.2 on its scale from −1 to +1). The bands on the engine's own win chance were tested on Enclosure: the flags fall as the players get stronger ([decisions/engine.md](../decisions/engine.md), "The label rules on games of known strength"). |
| A gain has no computer line, so it is no moment | Only a loss counts | Yes. The two rules agree. |
| A lost mate in 3 | No rule | Enclosure and Blueprints have no mate. Tak has a road in one move: item 8 names this gap. |
| A computer line | A quality label. It needs both positions at 256 visits or more, and a turn that is not the engine's best | Yes. The engine's best turn has the label Best whatever its loss, so it is never a moment. |
| Masters' opening moves are left out | No opening rule | No. The rule protects a move that strong people play from a shallow search. Enclosure has no games of masters. Where the opening book holds a position, the label already takes the book's values ([design 32](32-book-explorer.md)). A book move with the label Mistake is a trap, which is worth a try. |

- **A turn with a pass is no moment.** The player's clock ran out, so the player did not choose the turn. By edge, only
  the pass itself is no moment. The player chose the turn's other edge, and its label judges it alone: its loss counts
  the best second edge after it, not the pass ([design 10](10-labels.md), items 3 and 7).
- **A turn from a position with no best turn is no moment,** because the page has no solution to show. The engine's
  results always have a best turn. A position of the opening book can lack it by the book's form. No position of the
  test book does.
- **No limit on the number.** The old limit of 8 had no source. The player can leave at any time.
- **The order is the game's,** as on Lichess, with the opening's mistakes too (question 6).
- **The mode opens when the label stage is done,** the searches that give every turn its quality label. Until then a
  quality label can change, and the review's searches hold the workers. The list of moments is fixed when the mode
  opens.

### 2. The unit: a turn

**A try is what the label judges: a whole turn, from its start.** The player plays both edges, and the verdict comes
after the second one. The enemy does not move between the two edges, and the score is paid at the turn's end. So the
turn is the decision that was wrong. With "Review by" set to Edge, a try is one edge. At a turn's start, each of the two
edges of the engine's best turn is then the best one, as its label is once the turn is whole
([design 10](10-labels.md), item 5). Where such an edge is not the best one by itself, the card says only that it is
in the engine's best turn. The game's own edge stays refused.

- After the first edge, the card says so and waits. ← or Escape takes the edge back, and it leaves the tree. There is
  no verdict on a first edge alone, because its value assumes the best second edge.
- **After a whole try with no verdict yet,** ← (and k) or Escape takes the whole turn back, as the card's button Take
  back does. The turn is what the page judges, so it is also what the player takes back, and one press is always the way
  back to the mistake. The step bar's button for one step back does the same.
- The rules say when the turn ends: the player to move changes, or the game is over. Blue's first turn has one edge, and
  so has the last turn of a whole game (120 edges). The card never asks for a second edge there.
- **A record can stop in a turn's middle,** where a player resigned after the turn's first edge. The label judges that
  edge as a turn of one edge. The try is a whole turn there too, and the engine's best turn has both its edges.
- **Two turns are the same turn** when they have the same moves, in either order ([design 29](29-shared-packages.md),
  item 2). The labels have the same rule.
- **A turn whose first edge was good** starts at the turn's start too (question 3).

### 3. The steps, and their text

The mode is a card in the place of the candidates table, above the move list. The move list, the charts and the step
controls stay. The card has one height in all its states, so that nothing under it moves. On a phone the fixed bar's
status line repeats the state in short.

**While a moment is not solved,** the page leaves out what gives its answer. It does not only cover these things, so
that a tooltip and a screen reader do not give them either:

- **On the board and in the panel:** the candidates, the engine's line, the threat, the opening book's table and the
  likely edges' meter. The threat's switch keeps what the player chose before: where nothing is hidden, it is on again.
  Its search starts again once the moment has its outcome (item 4).
- **Not the weak walls** ([design 30](30-area-maps.md), "The weak walls: a prototype"). They stay as the player set
  them, as the area map does: the player turned them on, and they name no turn.
- **In the move list:** the engine's choice in the turn's note, the engine's line under the note, and the variations
  that start in the turn, also where a variation comes to the turn's start by the enemy's two edges in the other order.
  The browser keeps an accepted turn as a variation, so without this rule a review opened again shows the answer.
- **The values of a try, before its verdict:** the win-chance bar, the gauge, the engine header and the area map keep
  the values of the moment's start, and the board shows no quality label.
- **The keys:** Space (plays the engine's choice), x (the threat) and o (the book) do nothing. → and j at the start of
  the moment on the card do nothing, as on Lichess, so that the player does not leave by accident. At another moment's
  start they work, so that a player can walk through the game. A hidden variation is no fork, so the keys for forks and
  lines pass it. The other keys work as now.

This holds for each moment that is not solved, not only for the one on the card, as on Lichess. A moment that the
player skipped, or whose solution showed, is not hidden any more. The rule holds at the turn's start, at each position
of a try, and at the game's own position between the turn's two edges. Where the first edge was good, the engine's
first choice there is the answer. An engine's line from an earlier position can go through the moment's start, also by
the enemy's two edges in the other order: the page cuts it there. At every other position the page is as usual, with
the candidates table under the card. So the player can go to the position after the game's turn and turn the area map
on there. That map is the first hint, and not the answer.

The game's turn shows at the moment's start as faint dashed lines on the board. The Advantage chart stays as it is. By
turn it has one point for each turn, so it does not show which edge was bad. The page's address and title hold nothing
of the answer. A record or an image that the player exports holds the engine's choice, as now. The card's text is a
status region, so a screen reader says each new state.

The text is text that a player follows, so it is strict Simplified Technical English. The moves and the numbers in it
are examples. A line of the card never breaks inside a move's name. With "Review by" set to Edge, the texts say "edge"
for "turn". The row whose state starts with "By edge" has its text for Edge already, so its "turn" stays. On a phone the
status line repeats one sentence of the text, the one that says what to do or what the verdict is. A hint in words is
there in short (item 7).

| State | Text | Buttons |
|---|---|---|
| In the Report | "Learn from Blue's mistakes (6)", "Learn from Red's mistakes (4)" (question 1) | |
| In the Report, before the labels are done | "Ready when the review is done" | |
| Title | "Blue's mistakes", "2 / 6" | Close |
| Find | "Blue played 7. G10-J13 H13-L14. Find a better turn for Blue." | Hint, Show the solution, Skip |
| Find, after the area map | "The minus signs show where the game's turn lost area for Blue. Find a better turn for Blue." | Next hint, Show the solution, Skip |
| Find, after the ring | "The engine's best turn starts at N9 (the ring). Find a better turn for Blue." | Next hint, Show the solution, Skip |
| Find, after the ring, where the first edge of the game's turn is right | "The first edge of the game's turn is right. Find a different second edge. It starts at M6 (the ring)." | Next hint, Show the solution, Skip |
| Find, after the ring, where only its second edge is right | "The second edge of the game's turn is right. Find the edge that starts at M6 (the ring)." | Next hint, Show the solution, Skip |
| After a first edge | "First edge: N9-Q10. Play the second edge." | Take back |
| Waiting for a worker | "Waiting for the engine" | Take back |
| Evaluating | "Evaluating your turn…", with a progress bar | Take back |
| Not accepted at the first look (item 4) | "The engine is not sure about this turn. It searches deeper." | Take back |
| The engine is off | "The engine is off. To evaluate your turn, set the engine switch to on." | Take back, Show the solution, Skip |
| Refused | "This turn loses 12.3% of win chance. Try another turn for Blue." | Show the enemy's answer, Hint, Show the solution, Skip |
| The game's turn | "This is the turn from the game. Try another turn for Blue." | Hint, Show the solution, Skip |
| Refused, or The game's turn, after a hint there | "The minus signs show where the game's turn lost area for Blue. Try another turn for Blue." | Show the enemy's answer, Next hint, Show the solution, Skip |
| Refused, with the enemy's answer on the board | "This turn loses 12.3% of win chance. Red's best answer: N12-Q11 Q11-R10." | Show the enemy's answer, Next hint, Show the solution, Skip |
| Accepted | "Good turn. It loses 1.2% of win chance. The engine's best turn: N9-Q10 M6-N9." | Next mistake, Show the game's turn |
| Accepted, with a loss that reads 0.0% | "Good turn. The engine's best turn: N9-Q10 M6-N9." | Next mistake, Show the game's turn |
| The engine's best turn | "This is the engine's best turn." | Next mistake, Show the game's turn |
| By edge, the other edge of the engine's best turn | "This edge is in the engine's best turn." | Next mistake, Show the game's edge |
| Solution | "The engine's best turn: N9-Q10 M6-N9." | Next mistake, Show the game's turn |
| Solved, or Solution, with the game's turn on the board | "The game's turn lost 25.8% of win chance. Red's best answer: N12-Q11 Q11-R10." | Next mistake, Show the game's turn |
| The last mistake, solved or with its solution shown | The text of its state | Finish, Show the game's turn |
| Another position | "You are at another position." | Back to the mistake |
| End | "You finished Blue's mistakes: 4 solved, 1 solution shown, 1 skipped." | Start again, Red's mistakes, Close |
| No moments | "Blue has no Mistakes and no Blunders." | Red's mistakes, Close |

**Cases that the table does not show:**

- **The engine's rules for the position have not come yet.** The board takes no edge until they come, as now.
- **The turn ends the game.** The text is that of Accepted or Refused. There is no "Show the enemy's answer",
  because no turn follows.
- **The tab is in the background.** The search goes on, and the verdict is there when the player comes back. The looks
  read the worker's clock (item 4), because a browser slows the timers of a hidden page.
- **The player leaves a try before its verdict.** The search stops, the try leaves the tree, and it does not count. The
  same turn tried again goes on from there (item 4).
- **The player deletes a position of the try's line,** or the variation that the try starts with. The try ends in the
  same way, and the board goes to the position before the deleted one. The card follows it: it is Find at the moment's
  start, and Another position elsewhere.
- **The player leaves while a move of a try waits for the rules.** The move ends, and the board stays where the player
  went.
- **The player goes on from a whole try with a move of their own.** The try ends in the same way, its line stays as a
  variation, and the card shows that the player is at another position.
- **"Review by", "Review for", the network or the review's depth changes.** The mode closes, because the moments or
  their labels are no longer the same. The Report's buttons then give the new counts. A review opened again also starts
  with the mode closed and no moment solved.
- **Review again on a review snapshot closes the mode too,** when the new review's analysis replaces the earlier one
  ([design 20](20-snapshot.md), item 4). A try on the board goes back to the moment's start, as at a close.
- **By edge, a turn's first edge is refused.** There is no "Show the enemy's answer". The next move is the player's
  own, and the engine's choice for it can be the edge that the player looks for.
- **The opening book judged a refused turn,** and the position has no result of a search. There is no line, so there is
  no "Show the enemy's answer".

**The hints come one at a time (question 4):**

1. **The area map of the game's turn,** in the style After vs before ([design 30](30-area-maps.md)): where the forecast
   fell for the player. It shows what is at stake, and not the answer. The forecast before the turn is about the
   forecast after the engine's best turn: they differ by 0.006 a point on average, on a scale from −1 to 1
   ([decisions/product.md](../decisions/product.md), "The area maps on real games"). The board shows it as the area map
   shows any turn: with its legend ("After turn 7 vs before it:"), the numbers of the point under the pointer and the
   player's own smallest value.
2. **The start of the engine's best turn:** a ring on the point that the player clicks first to play its first edge.
   Lichess's puzzles give the same hint, the square of the piece to move
   ([`puzzle/src/ctrl.ts`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/ui/puzzle/src/ctrl.ts#L529-L532)).

**Where the game's turn already has the best turn's first edge,** the hints name the second one: "The first edge of the
game's turn is right. Find a different second edge." The ring is then on the second edge's first point. The ring's hint
and the hint in words (items 7 and 8) say so. The area map's does not, because it gives nothing of the answer. This
second edge is the engine's first choice at the game's position between the two edges, which has a search of its own. A
hint that names an edge of the game's turn tells the player nothing. This is so at 3 of the 29 moments of Blueprints
("How many moments a game gives"). Where the game's second edge is the best turn's first one, the ring is on the best
turn's other edge, for the same reason.

**The hint's second edge and the solution's can differ.** The solution is the line of the search at the turn's start,
and the hint reads the search after the first edge. In the stored reviews, the two name different second edges at 12 of
the 38 turns of Enclosure that start with the engine's first choice, and at 26 of 104 of Blueprints. After the first
edge, the page accepts each of the two at once, with no search (item 4). Where the player plays the hint's second edge
first, the turn is searched as any other.

**What shows, and for how long:**

- **The button** says "Hint", then "Next hint". After the last hint it stays, disabled, so that "Show the solution" does
  not come under the pointer.
- **A hint stays on the board** at the mistake's start until the mistake has its outcome, also after a refused turn. The
  map stays during a try too. The ring stays during a try only where it is about the turn's second edge. Neither shows
  at another position or while the enemy's answer shows.
- **The card gives the last hint's words** in Find. After a refused turn, the verdict's words come first, and the hint's
  take their place when the player asks for one there. The game's turn has the same words, without the button "Show the
  enemy's answer".
- **The player's own area map** gives way to the hint's map, and its setting does not change. The map's switch and its
  keys then work on the hint's map, and what they choose holds until the mistake has its outcome. The player's own map
  comes back after it.
- **On a phone,** the card is under the board. A button that draws on the board brings the board back into view.

**The map of the first hint** needs the forecast before the game's turn and after it:

- **The review has both:** the hint costs no search.
- **An older review lacks one, and the engine is on:** the press gives the hint and its words at once. The page then
  makes the maps as it makes any map that the board shows ([design 30](30-area-maps.md), item 6: a short search of 32
  visits each), and the map draws when they come. Until then the area map's own note says what it waits for ("Map:
  searching"). The next hint does not wait for it. The page drops the search when the player leaves the mistake.
- **No map can come:** the engine is off, the game's turn ended the game, or a search of its map failed. The ring is
  then the first hint, and the only one.
- **The engine goes off, or fails, while the maps are searched:** the ring takes the place of the hint that the player
  asked for. It stays when the engine is on again.
- **The maps mark no fall at the player's smallest value:** the ring is the first hint, because the words of the first
  hint promise minus signs. Where the maps come after the press and mark no fall, the ring takes the hint's place. A
  higher smallest value that the player sets after the hint changes no hint, because the ring tells more.

The second hint is there because the first one is often not clear. On 10 games of people, the map of a mistake was clear
on 42 of 128 turns ([decisions/product.md](../decisions/product.md), "The area maps on real games"). On the test
fixture's one Blunder, the forecast falls at 140 of the 361 points by the default smallest value or more.

**After a solved moment,** the candidates table comes back under the card, and the engine's line from the turn's start
comes back in the move list. The board stays on the accepted turn or on the solution, and the player can explore from
there. "Show the solution" plays the engine's best turn as a variation, as a click on the engine's line does.

**What the game's turn allowed** then has a button, "Show the game's turn". It draws the game's turn and the enemy's
best answer to it, with the area map of the first hint. The card gives the turn's cost: "The game's turn lost 25.8% of
win chance." It names the enemy's answer too: "Red's best answer: N12-Q11 Q11-R10." The stored review has all of this,
so it costs no search, but for the map of an older review, which comes as the first hint's does. On Cyanotype and
Mistak it has no map. By edge, where the turn's second edge is a mistake that is not solved, the line stops before that
edge: the engine's next edge is its answer.

**Where the engine's line holds one edge only,** the texts give that edge alone. None of the 30 stored moments below has
such a line.

**After a refused turn,** the board goes back to the moment's start. "Show the enemy's answer" draws the refused turn
and the enemy's next turn from the engine's line, as a variation's preview does (question 5). The result of
the try's search holds that line, so it costs no search. The line goes as far as the search trusts it, as each of the
engine's lines on the page does.

**The two buttons that draw a line** stay pressed while it shows, and a second press hides it. The line also goes when
the board moves, when the player begins an edge, and while the pointer shows another line. So the player can play the
next try from the board with the enemy's answer on it. The board's numbers give the order of the edges.

### 4. The verdict

**A turn is accepted when its quality label is Good or better.** The mode gives the turn's two positions to the review's
own function (`judgeTurn`, or `judgeMove` for an edge). So the turn loses at most 0.05 of win chance, or it is the
engine's best turn.

- **0.05, not Lichess's 0.04 (question 2).** Lichess's number has no measured source. On Lichess it is just under
  the loss where an Inaccuracy starts (0.05). Here an Inaccuracy starts at more than 0.05. With 0.04, the page would
  refuse a turn that loses 0.045 and show the label Good on it.
- **The margin against the search's error.** The loss of the engine's own best turn should be 0, so what it measures is
  the error of two searches at 512 visits. In positions with a win chance from 10% to 90%:

  | Stored reviews | Turns | Median size | Loss over 0.04 | Loss over 0.05 |
  |---|---|---|---|---|
  | Enclosure, 6 games (5 of them only 7 to 24 edges long) | 23 | 1.0% | 1 | 1 |
  | Blueprints, 5 games | 45 | 1.4% | 6 | 5 |

  So a right turn can be refused. The engine's best turn passes without a search for this reason. The samples are small,
  and all the games are bots' games.

**These verdicts need no search:**

- the engine's best turn (the same turn, by item 2, or each edge the first choice of its own search), or by edge one of
  its edges, but not the game's edge there (item 2): accepted. From a position of the opening book, the turn's second
  edge waits for a result after it, the book's or a search's, because the book judges an edge between two of its
  positions
- the game's turn (the same turn, by item 2): refused
- a turn that ends the game: its result judges it
- a position with the opening book's values: the values judge it
- a position whose result is in the store, at the review's depth or deeper

**Any other turn is searched.** The search is the one of the position on screen, with its priority. The card reads the
result at two looks:

1. **The first look** is after 10 seconds, and at 256 visits or more, the least that gives a label. A turn that is Good
   or better is accepted. Any other turn is not refused yet: the card says that the engine looks deeper.
2. **The second look** is at the review's depth per move (512 visits for Lite), or after 30 seconds and at 256 visits or
   more. The turn is accepted or refused. A device too slow for 256 visits in 30 seconds goes on to 256.

A search that reaches the review's depth in the first 10 seconds, or that ends with 256 visits or more, gives the
verdict at once. At the review's depth the two searches are equal, because the position before the mistake has that
depth too.

**The seconds are the search's own, by its worker's clock.** Each slice's result brings the time that the search has
run, without its wait for a worker. The page takes each look at such a result, and it stops the search once the verdict
is there. So no timer of the page takes part, and the worker gets no time limit, which would end a slow search short of
256 visits.

**A search that stops has not ended.** The engine's switch, another pool or another position on screen can stop it. It
goes on later, also when the player leaves the turn and tries it again:

- **Its seconds count,** and a first look that was taken is not taken again.
- **The new search starts from no visits** ([design 09](09-engine-settings.md), "Alternatives"). The look takes the
  deeper of the two searches' results, so the earlier one counts until the new one passes it.
- **Another network's results do not count.** The seconds do.
- **A turn that had its verdict** gets it again at once.
- **By turn and by edge, the looks are separate.** The same line can be a try of a turn and of that turn's second edge.

- **A refusal waits longer than an acceptance (question 2),** because a wrong refusal costs the player more than a
  wait does. The player drops a right turn and learns something false.
- **Two looks, and not one at each new result.** With many looks, a bad turn passes as soon as one result is too high by
  chance.
- **The numbers.** Lichess has one limit, and its numbers do not carry over: it takes 1,000,000 nodes as enough, and 3
  seconds here give about 200 visits. 10 seconds is the limit for keeping a person's attention on a task
  ([Nielsen, "Response Times: The 3 Important Limits"](https://www.nngroup.com/articles/response-times-3-important-limits/)).
  30 seconds is the default time limit of the position on screen ([design 09](09-engine-settings.md)).

The waits at Lite, computed from measured speeds. A measurement in a browser confirms the rule behind the rows of
HedgeFund Lite (below the table), and item 7 has a measurement of StampDuty. The larger network is not measured in this
mode:

| Engine and machine | Visits a second | The first look | The second look |
|---|---|---|---|
| HedgeFund Lite, a desktop | 76 | not needed | 6.7 s (512 visits) |
| HedgeFund Lite, a fast laptop | 66 | not needed | 7.8 s (512 visits) |
| HedgeFund Lite, a slow device (the engine measure's assumption) | 26 | 11 s (288 visits) | 20 s (512 visits) |
| HedgeFund (the larger network), a fast laptop | 22 | 12 s (256 visits) | 23 s (512 visits) |
| StampDuty, a desktop | 10 to 16 | 16 to 26 s (256 visits) | 30 to 32 s (320 to 480 visits) |
| StampDuty, a slow device (the engine measure's assumption) | 8.5 | 30 s (256 visits) | 30 s (256 visits) |

- So the second look changes nothing on a machine that reaches 512 visits in 10 seconds. On the slower machines a
  refusal takes 9 to 12 seconds more than an acceptance, and 6 to 14 for StampDuty on a desktop. For StampDuty on a
  slow device the two looks fall together.
- **Measured on Hedge School** (abscls-7e9.8), with HedgeFund Lite in headless Chromium. The machine was busy, and the
  searches ran at 14 to 101 visits a second. The rule was applied to each search's own values, at the times when they
  came. It gives the page's verdict in 118 of 118 tries. A look comes at the end of a slice of 32 visits, so the first
  one on a slow device is at 288 visits and not at 260.
- **The machine's speed can change a verdict near the limit.** The same try searched again gave the same values, in 13
  of 13 pairs. But the first look falls on fewer visits on a slower machine. Of 15 tries played twice, 2 got a yes
  there and a no at 512 visits. The tries were chosen near the limit, so this is no share of players' turns.
- **A worker that had ended adds under a second.** The search workers end after a minute with no search, so a player who
  thinks for longer waits for a new one: 0.3 to 0.9 seconds in 4 tries, with the network already loaded.
- The speeds are of one CPU worker, because the mode searches one position at a time. For StampDuty, 16 visits a second
  is one worker alone, and 10 is each of four workers at work. All its searches were of the position after 60 moves.
- The GPU setting changes nothing here. A search takes a free CPU worker first, and one search alone runs no faster on
  the GPU ([design 15](15-gpu.md)).

**While the search runs,** the bar fills toward the next look. After the first look, the player can wait, or take the
turn back and try another one. A search that waits for a worker shows "Waiting for the engine". The other searches of
the position on screen stay off while a moment is not solved: the search to the engine settings' Depth, and the threat
with its size. At another position the threat's switch can be on with no threat to show, so the engine header says why:
"Threat: off while you look for a better turn". So the workers are free for the tries, and the value before the mistake
does not change between two tries. A verdict does not change once it shows, though a deeper search can later change the
turn's label.

**The review's own searches go on,** because each comes after a try in the queue:

- **The sweep and the label stage** are done when the mode opens. They start again only after a change of the engine's
  settings, and then they search what the store lacks.
- **The Greats' confirmations** can still run. Where no worker is free, one of them gives way to the try, also one that
  ran before the moment opened. A confirmation runs in slices of 32 visits, and it stops at its slice's end. By the
  speeds of the table above, a slow device takes up to 1.2 seconds for a slice with HedgeFund Lite, and 3.8 with
  StampDuty. Without the stop, the try waits for the whole confirmation: 20 and 60 seconds at Lite's 512 visits, and
  longer where the review or the position after the played turn is deeper. The wait is measured with HedgeFund Lite and
  one worker, on 15 tries played with the stop and without it. "Waiting for the engine" took 0.5 seconds at the median
  and 1.5 at most with the stop, and 14 and 21 without it.
  - **It gives way only while a moment is open.** A confirmation that stops starts again from no visits, as a try's
    search does. In a normal review, the position on screen would stop it at each step of the player through the game,
    and it could never end. So nothing stops it there, and the position on screen waits for it.
  - **Each try stops it once at most,** and so does each map, or evaluation of the weak walls, that the page asks for
    meanwhile. The confirmation goes on while the player thinks, and it runs again after the try. The last ones end
    after the mode at the latest, and the review's progress bar then reaches its end. The Export menu and the game's
    mark as reviewed wait for that end too. One that still runs as a moment ends can stop once more, for the position
    on screen.
  - **Its result does not change.** A search in slices gives the same result as one search (design 09). A Great reads
    only a confirmation that has its full depth.
- **The area maps** come from the stored results, or else from short searches. The first hint can need one. The map
  stage gives way to a try at once.

**Without a search:**

- **The engine is off.** The mode opens: the moments, the hints, the solutions and the verdicts of the list above need
  no search. Another turn waits on the board, and the card says that the engine is off. The search starts when the
  player sets the switch to on. The mode does not start the engine itself, which departs from Lichess: on this site,
  off means that no search starts. An older review can lack the maps of the first hint. They come from a short search
  (design 30, item 6), so with the engine off the first hint is then the start of the best turn, and the only one
  (item 3).
- **The network loads or the engine fails.** The card shows the page's own words ("Loading the engine's network…",
  "The engine has an error. Load the page again."). The try has no verdict, and it is in the state "Waiting for a
  worker", with its button Take back. The page tells this from a wait by the try's own failure (`tryError`), because
  the panel's error can be another search's. A search that failed does not run again by itself. The engine's switch
  off and on, or the turn played again, starts it.
- **A review snapshot** ([design 20](20-snapshot.md)) takes no new move and searches nothing, so the mode does not open
  there. A click on the Report's button lights the bar that has Review again, as the other controls do.
- **The store has no result for a position of the game.** That turn has no quality label, so the label stage is not
  done and the mode is not open yet.

### 5. The packages

By [design 29](29-shared-packages.md), item 11, the mode is shared from its first commit.

| Part | Place |
|---|---|
| The moments, the verdict and the steps, as functions with no page | `packages/analysis/src/learn.ts` (new) |
| The try's search: the position on screen's, with the verdict's two looks | `packages/analysis/src/analysis.svelte.ts` |
| When two turns are the same turn (item 2) | `packages/analysis/src/model.ts` (`isSameTurn`), for the labels too |
| The mode's state on the page, and the card | `packages/review/src/learn.svelte.ts`, `packages/review/src/LearnCard.svelte` (new) |
| The Report's buttons, the hidden answers, the keys | `packages/review/src/ReviewView.svelte` |
| The words of the hints | `packages/review/src/learnText.ts` |
| The game's own hints of items 7 and 8 (their words and what they mark), and the word for a turn | the view's game interface (`packages/review/src/game.ts`), filled in by each site |
| "A move is final now" (item 8) | the view's game interface: the view tells the game's input while a moment is open. Mistak needs it |
| The switch that keeps the Report's buttons out | the view's game interface: `noLearn`, as `noLead` keeps the lead out. Mistak sets it (item 8) |
| The kind of a move, in words | the view's game interface: `kindOf`, an optional function. It gives no kind where the words say nothing at a position. The hint comes after the area map and before the ring |
| The place that a hint marks, with its name | the view's game interface: `startOf`, an optional function. Without it, the game has no such hint |
| The word for the other player | the view's game interface: `words.opponent` |
| The mark of a hint (`ring`), and the game's turn drawn faintly (`ghost`) | each site's board |

The player's own moves use the view's `input`, which takes them on the engine's rules on each site.

### 6. What it stores, and what it counts

**It stores nothing of its own.** A search that reaches its depth goes into the analysis store, as every search does. An
accepted turn stays as a variation of the game, which the browser keeps ([design 07](07-lines-and-variations.md), item
7). A refused turn leaves the tree, and so does a try that the player takes back or leaves, unless the player had added
it before. A try with no verdict yet is on the screen only. The game's variations do not have it, so no write to the
browser, link, export or review file takes it, and the move list's menu cannot change it. Which moments are solved stays
for the visit only, as on Lichess.

**It counts two things** ([design 17](17-measurement.md): counts and ranges, never a game or a move):

| Event | When | Parameters | The decision it serves |
|---|---|---|---|
| `feature` with `learning started` | the mode's first opening in a review | none | whether players use it, beside the other features |
| `learn_end` | the mode closes, reaches its end, or the page goes, after one try or more: once for each time that the mode was open | `learn_side` (blue, red), `learn_unit` (turn, edge), and as ranges `learn_moments`, `learn_solved`, `learn_shown`, `learn_skipped`, `learn_tries`, `learn_hints`, and `verdict_seconds` (the average wait, or none) | whether players finish, whether the margin is too strict, whether the hints help, and whether the wait is bearable |

The ranges are ones that `packages/site/src/measure.ts` has: 0, 1, 2-4, 5-9, 10-24 and 25+ for the counts, and 0, 1-2,
3-9, 10-29 and 30+ for the seconds. The privacy page needs no change: these are counts of the kind that it names.

**Each way that the mode ends, and what sends `learn_end`:**

| The way | What sends it |
|---|---|
| "Close" | the mode as it closes |
| the last mistake, by "Finish" or "Skip" | the mode as it reaches its end. "Close" after that sends nothing |
| "Start again" at the end | nothing: the end sent it. The new round counts afresh |
| the other side's mistakes, or the Report's button again | the mode as it opens again |
| a change of Review by, Review for, the network or the depth, which starts another review in the same page | the mode as it closes |
| another page of the site, or another review in the same page with no load | the view as it goes |
| a reload, another site, a closed tab, or another game's review | the page as it goes (`pagehide`), before PostHog's client sends its last events |
| the Report's tab in the review, or another tab of the browser | nothing: the mode stays open |

- **A phone can end a hidden tab with no `pagehide`.** That time is not counted.
- **A page that the browser brings back** (Back, from the browser's own copy) has the mode still open. Its event went,
  and what the player does then counts no more, until the mode opens again or starts again.
- **By the site's router, the event has the next page's address.** The router changes the address before the view goes.
  So a report on `learn_end` does not filter by the review's `$pathname`.
- **A try is a whole one,** also with no verdict yet: a player who leaves in the first wait is one that the question on
  the wait is about. `learn_tries` has the tries with a verdict, so it is 0 there. It is 0 too where the engine was off
  and no try had its verdict without a search. The first edge of a turn is no try.
- **`verdict_seconds` averages the waits of the verdicts that needed a search,** from the ask for the search to the
  verdict, with the wait for a worker or the network. The game's turn, the engine's best and a stored result have their
  verdict at once and would hide a long wait. The time with the engine off does not count, and the wait before it does.
- **"Show the solution" and a try's edges are no features of their own.** The solution plays the engine's line, but the
  player asked for the answer and did not use the listed line. `learn_shown` counts it. `learn_tries` counts the
  tries, and `own edge played` stays the player's own variations.

### 7. What differs on Cyanotype

Cyanotype gets the mode with Hedge School. Its unit is the same, a turn of two moves, and so are the steps, the
verdict's rule, the storage and the counts. Blue's first turn and the last turn of a whole game have one move there too
(item 2).

- **The words:** "move" for "edge", and "opponent" for "enemy".
- **The same turn.** The rule of item 2 holds here too, though the order of two moves can change the score in Blueprints
  ([design 33](33-cyanotype.md), "Decision", item 9). So the mode accepts the engine's two moves in the other order at
  once, also where that order gives fewer points. It refuses the game's own two moves in the other order at once, also
  where that order gives more points. One shared rule for every game was chosen over a rule for Blueprints alone,
  because that rule had more parts than a rare case is worth ([decisions/product.md](../decisions/product.md),
  "Blueprints takes a turn's two moves in either order again").
  - Two different moves can also give one position (design 33, "Decision", item 9), and they are then the same move.
    The shared code has this rule: `nodesOf` for the tree, and the twins for the engine's turn in its own order.
- **The hints.** Cyanotype has no area map ([design 33](33-cyanotype.md), "No area map yet"), so both hints come from
  the engine's best turn:
  1. The kind of its first move, and its blueprint, in words: "The best turn starts with an edit that takes a cell from
     blueprint 2." or "The best turn starts with a placement of blueprint 1."
  2. The hex: for an edit, the cell that it takes from the hand. For a placement, its anchor hex on the field.

  Where the game's first move already gives the position of the best turn's first move, both hints name the second move
  (item 3): "The first move of the game's turn is right. The best turn goes on with a placement of blueprint 1." If an
  area map comes later, it becomes the first hint, as on Hedge School. The texts that item 3's table does not have:

  | State | Text | Buttons |
  |---|---|---|
  | Find, after the kind of an edit | "The best turn starts with an edit that takes a cell from blueprint 2. Find a better turn for Blue." | Next hint, Show the solution, Skip |
  | Find, after the kind of a placement | "The best turn starts with a placement of blueprint 1. Find a better turn for Blue." | Next hint, Show the solution, Skip |
  | Find, after the kind, where the first move of the game's turn is right | "The first move of the game's turn is right. The best turn goes on with a placement of blueprint 1." | Next hint, Show the solution, Skip |
  | Find, after the kind, where only its second move is right | "The second move of the game's turn is right. The best turn also has an edit from blueprint 2." | Next hint, Show the solution, Skip |
  | Find, after the ring on a cell of a hand | "The engine's best turn starts at 2:1,0 (the ring). Find a better turn for Blue." | Next hint, Show the solution, Skip |
  | Find, after the ring on a hex of the field | "The first move of the game's turn is right. Find a different second move. It starts at 3,-1 (the ring)." | Next hint, Show the solution, Skip |
  | Refused, after the kind of a move there | "The best turn starts with a placement of blueprint 1. Try another turn for Blue." | Show the opponent's answer, Next hint, Show the solution, Skip |

  - **Where only the game's second move is right,** the hints go by the moves' names, as the same turn does (item 2).
    They say that the second move is right, also where the order changes the score, or where an edit gives the first
    one's blueprint another frame, so that its name means another cell.
  - **On a phone the status line gives the first hint in short,** because nothing on the board shows it: "First move: an
    edit from blueprint 2." The line has no room for the card's sentence at 390 pixels, and the blueprint's number is
    its last word.
  - **The card has room for three lines at 360 pixels,** in DejaVu Sans too, a wide font. So after a sentence on the
    right move, an edit has its short name ("an edit from blueprint 2"), and the ring's words give the place in the
    notation alone, as on Hedge School.
  - **A cell of a hand can have another place after an edit,** because each blueprint goes back to its own frame. The
    ring and its words use the frames of the hand that the board shows. At the mistake's start, a cell that the turn's
    first move brings to its place is ringed where it stands before that move. If the player's first move gives
    another hand, the board has no ring.
  - **The game's turn shows faintly** at the mistake's start: each placement's outline on the field, and each edit's
    arrow and new place in the hand.
  - **A try can begin while the opponent's answer shows,** as on Hedge School. The hand on the board is then the one
    after the answer's moves, so a click on it takes the cell at its place before them. The field keeps its view as the
    answer comes and goes. While any other line shows, such as a pinned engine line, Cyanotype's board takes no move.
  - **The ring keeps a radius of at least 9 pixels on the field,** because a big game makes the hexes small. The dashed
    outline of the game's turn keeps a width of at least 1.5 pixels there.
- **The wait is longer.** On a desktop, 256 visits take 16 to 26 seconds, so an acceptance comes then, and a refusal
  after 30 to 32. On a slow device both take about 30. The verdict needs 256 visits, however long they take: on a busy
  machine at 5 to 10 visits a second, 8 measured tries took 24 to 48 seconds. The progress bar matters more, and so
  does the later step that searches likely turns ahead.
- **The error is larger.** By the table in item 4, 5 of 45 of the engine's own best turns lost more than 0.05, which is
  one in nine. That was at 512 visits on both sides. Here a refusal comes at 256 to 480 visits, so expect more. The
  engine's best turn itself always passes. The logs have a test of the bands on Enclosure's games of known strength, and
  none on Blueprints'.
- **The number of moments:** 29 in the 5 whole games stored, about 6 a game for both sides. All are games of StampDuty
  against itself. No count of people's games exists here.

### 8. What differs on Mistak

Mistak gets the shared code with the two other sites. Its Report shows the buttons once the site has a trained network
([design 34](34-tak-site.md), "With a trained network"). The present network is random, so its labels mean nothing, and
its stored review counts for nothing in this document.

- **The switch** is `noLearn`, a field in `apps/mistak/src/lib/review/gameFacts.ts`. Each build sets it until Mistak
  has its part of the mode. The build then decides it, as it decides the edition (`packages/site/src/edition.ts`): the
  deployed site's build sets the switch, and the build that the tests run on does not. So a browser test opens the mode
  from the Report, as a player will.
- **Before the buttons show,** the loss of the engine's own best moves is measured on Tak at the review's depth, as the
  table in item 4 has it for the two other games.
- **The unit is one move.** Each turn of Tak is one move, so there is no first move that waits for a second, and
  "Review by" does not show. Question 3 does not concern Mistak.
- **The words:** "move" for "turn" and "edge", and White and Black for the players: "White played 8. c3-. Find a better
  move for White."
- **A placement is final while a moment is open,** as in Practice. On the review's board, a click on an empty square
  places a flat at once, and a click on that piece changes it to a wall. The mode could judge the flat before the
  player changes it. So the player chooses the piece first, with the buttons Flat, Wall and Capstone under the board.
  With no piece chosen, a click places a flat, so the flat shows as chosen from the start.
  - The input has this rule now: `final`, a field of the rules that the site gives (`InputRules`,
    `apps/mistak/src/lib/board/input.ts`). Only Practice sets it.
  - The review's rules (`apps/mistak/src/lib/review/tak.ts`) do not know that the mode is open, and the view keeps the
    rules of a position once they have come. So the view says that a move is final apart from the rules (item 5).
- **A stack move takes several clicks:** pick up, drop, go on. It is a try only when its last carried piece is down.
  Until then the card stays in Find with no verdict, and Escape puts the stack back.
- **The hints.** Mistak has no area map and gets none: its review will show what a Tak player needs in its place, such
  as the threats and the reply that refutes a move (abscls-shfz.18.29). So both hints come from the engine's best move:
  1. Its kind, in words: "The best move is a stack move.", or "The best move places a flat.", "a wall" or "a capstone".
  2. Its square: where the piece goes, or the stack that moves. On 25 or 36 squares this says much more than on
     Enclosure's 361 points, so the kind comes first.

  In the first two plies each player places one of the opponent's flats, so the kind says nothing. The square is the
  first and only hint there.
- **A draw counts as half a win** in the win chance (design 34, "Draws"), so the verdict's rule works as it is. A move
  that turns a win into a draw loses up to 0.50.
- **A road ends the game,** so a move that makes one is judged at once by the result. So is a move that ends the game
  by the flats or in a draw.
- **A missed road is a known gap.** Lichess counts a lost mate in 3 as a moment. Tak's counterparts are a road in one
  move and a tinuë. A player who misses one and still wins by far loses less than 0.10, so the move is no Mistake and no
  moment. The first version has no rule for it, so that the moments stay the labels. A later step can take the review's
  exact facts, which include a win that the played move missed (abscls-shfz.18.29). The page must then hide those facts
  while a moment is open, because a mark on the winning square is the answer.
- **There is no lead** in the card's texts, which give the win chance alone on each site.
- **The wait is not known.** It needs the trained network's speed on real machines. The verdict's two looks stay as they
  are until then.

### 9. What it does not do

- It gives no reason in words. The captions of mistakes were removed because they said nothing useful, and the study of
  three futures stopped ([decisions/product.md](../decisions/product.md), "Why a move is bad: the three futures'
  prototype stops").
- It is not on the Analysis board, which has no review, nor in Practice.
- It gives no points and no rating, and it does not change the accuracy.
- It does not choose puzzles.

**Later steps,** each on its own:

- Searches of likely turns while the player thinks, so that a verdict comes at once. This matters most for Cyanotype.
  On Hedge School with a Lite network on a desktop or a fast laptop, they are not worth building: they save 7 to 8
  seconds at most. On a slow device, with the larger network and on Cyanotype, it depends on how often a try is among
  the engine's first guesses, and on how long a player thinks. Nobody has measured either (abscls-7e9.8).
- A missed road as a moment on Mistak (item 8).
- The start at one mistake, from its move menu.
- The solved moments kept, and old mistakes shown again after some days.
- The keys m and Shift + m for the next and the previous mistake, which design 07 keeps free.

### 10. The departures from Lichess

| Lichess | Here | Why |
|---|---|---|
| A lost mate in 3 is a moment | No rule for it, also on Mistak, where a road in one move is its counterpart | Items 1 and 8 |
| Masters' moves are left out | No opening rule | Item 1 |
| A try is one move | A try is a whole turn | Item 2 |
| No hints | Two hints before the solution | Item 3 |
| "You can do better" | The refused turn's loss, and the answer to it on request | Item 3 |
| A loss under 0.04 passes | A loss of 0.05 or less passes | Item 4 |
| 1,000,000 nodes or 3 seconds, for each verdict | An acceptance after 10 seconds, a refusal at the review's depth or after 30, each with 256 visits | Item 4 |
| The engine starts for a try when it is off | It stays off, and the card says so | Item 4 |
| The mode opens while the analysis runs | It opens when the label stage is done | Item 1 |
| The side is the one at the bottom of the board | A button for each side | Question 1 |

## How many moments a game gives

- **People's games of Enclosure:** 128 turns lost 0.10 or more in 10 games of the meaf.us archive that were played to
  their end, so about 13 a game and 6 a side. 69 of them are in the first 20 edges
  ([decisions/product.md](../decisions/product.md), "The area maps on real games").
- **By strength:** 41, 35 and 19 of 100 turns are Mistakes or Blunders for players under 1600, from 1600 to 1800, and
  from 1800 ([decisions/engine.md](../decisions/engine.md), "The label rules on games of known strength"). A side has
  about 30 turns in a whole game, so that is about 12, 10 and 6 moments. An earlier network read these games.
- **The stored reviews of this repository** (`apps/hedgeschool/tests/snapshots/review-labels/`, by turn). They are 6
  whole games, and all are bots' games. Enclosure has only one, so it says little:

  | Review | Blue | Red |
  |---|---|---|
  | `hedgefund` (Enclosure, 1 visit against 128) | 1 | 0 |
  | `cyanotype-whole` (Blueprints, 4 visits against 64, as the next four) | 7 | 7 |
  | `cyanotype-seed12-whole` | 1 | 0 |
  | `cyanotype-seed13` | 5 | 2 |
  | `cyanotype-seed14` | 3 | 2 |
  | `cyanotype-seed16` | 2 | 0 |

- **More than one answer is usual, and not certain.** At the 29 moments of Blueprints, the search before the mistake
  holds a median of 2 first moves within 0.05 that have 25 visits or more. At 8 of the 29 it holds one. At Enclosure's
  one moment it holds 6. These are lower bounds: the search spends few visits on the other moves.
- **Where the loss is:** at 10 of the 29 moments of Blueprints, and at Enclosure's one, the first move lost 0.05 or
  less, so the second move was the mistake. At 3 of the 29, the first move was the engine's own first choice.

No engine search ran for this design. The counts come from the stored results and from the decision logs.

## Why

- **The labels choose the moments,** so that the Report's count, the marks in the move list and this mode agree. A rule
  of its own could call a turn a mistake here that the move list calls an Inaccuracy.
- **The labels give the verdict** for the same reason. The review has one rule for a good turn.
- **The whole turn,** because a player who finds a better plan often needs another first edge.
- **A hint before the solution,** because the old walk failed on answers that were too hard to find.
- **A verdict in about 10 seconds** where the machine can give it, because a player tries several turns at one moment.
- **A longer wait before a refusal,** because a wrong refusal teaches something false.

## Alternatives

- **The engine's first choice as the one answer** (the old tab): it teaches little, as above.
- **Inaccuracies as moments too** (chess.com's Retry): the stored games then give 64 moments in place of 30, and a loss
  of 0.05 to 0.10 is nearer to the error of the two searches.
- **The worst mistakes first:** a long list then starts with what matters most. But the positions jump about the game,
  and Lichess keeps the game's order.
- **The verdict from the search before the mistake,** where the tried edge is a candidate: at once, but most candidates
  there have few visits, and the search gives no value for a turn's second edge.
- **The verdict only at the review's depth:** about 20 seconds on a slow device, 60 there on Cyanotype, and over 3
  minutes on a desktop with a Custom review at 16,384 visits.
- **One look for both verdicts,** after 10 seconds and at 256 visits, as Lichess has one limit: a refusal comes 5 to 14
  seconds sooner on the slower machines of the table, but more right turns are refused.
- **A verdict at 256 visits always:** half the wait on a fast machine, but at 256 visits a turn's loss in the lead is
  off by 9.6 on average, against 5.8 at 512 ([decisions/engine.md](../decisions/engine.md), "Label agreement by turn").
- **The mode in the place of the move list too** ([design 06](06-review-layout.md), "Consequences"): more room, but the
  player loses the game's context. The build changes that line of design 06.
- **A page of its own:** the board, the tree, the engine and the move list would be there twice.
- **No Great's confirmation while a moment is open:** the one that runs as the moment opens needs a stop all the same.
  The other workers then stay idle while the player thinks, and the review's last step waits for the end of the mode.
- **A Great's confirmation that gives way at any time:** this is simpler. But in a normal review with one worker, a
  player who steps through the game stops it again and again.

## Questions under review

Each question gives its choices. The document is written for the recommended ones, and the build follows them. They are
under review, and an answer can still change.

1. **How does a player start, and with whose mistakes?** The site has no accounts, so it does not know which side is the
   visitor's. Lichess takes the side at the bottom of the board.
   - a. The Report has a button for each side, with its number of mistakes: "Learn from Blue's mistakes (6)". One click
     starts it.
   - b. The Report has one button, and the page then asks for the side. The Report is shorter, and the start takes one
     step more.
   - Recommended: a. With "Review for" set to one side, only that side's button shows.
2. **When is the player's turn good enough, and how sure must the page be before it says no?** The engine is not exact:
   on its own best turns, it sometimes saw a loss that was not there. A fast computer answers in about 7 seconds in
   Enclosure. The choice matters on slower ones, and on Cyanotype.
   - a. A turn may lose up to 5% of win chance, which is the label Good. The page can say yes after about 10 seconds. To
     say no, it searches longer, up to 30 seconds. So fewer right turns are refused, and a "no" on a slow device takes
     longer.
   - b. The same 5%, but yes and no both come after about 10 seconds. The player waits less, and more right turns are
     refused.
   - c. Up to 4%, Lichess's number, with either wait. It is a little stricter. The page then refuses some turns that the
     move list calls Good.
   - Recommended: a.
3. **When only the second edge of a turn was bad, where does the player start?** In the stored games this is so for 11
   of the 30 mistakes.
   - a. At the start of the turn, with both edges to play. The player can find another plan, and every mistake works the
     same way.
   - b. After the first edge, with one edge to play. It is easier and shorter. But it tells the player that the first
     edge was good, and no other plan can be tried.
   - Recommended: a.
4. **Which help does the player get before the solution?** The area map of the bad turn shows where the player lost
   area, but it was clear for only 42 of 128 mistakes in people's games.
   - a. Two hints: first the area map, then the point where the best turn starts.
   - b. The area map alone. The player finds more alone, but often gets no real help.
   - c. The area map, then the enemy's best answer to the bad turn. It shows why the turn was bad, but not where to
     look.
   - Recommended: a. Cyanotype and Mistak have no area map, so there the first hint is the kind of the best move, and
     the second one is its place.
5. **What does the page say when a turn is not good enough?**
   - a. Only "Try another turn", as Lichess does. The player gets no reason.
   - b. Also how much win chance the turn loses. The player sees whether they come nearer.
   - c. As b, and a button that shows the enemy's best answer on the board. The player sees why the turn fails.
   - Recommended: c.
6. **Are mistakes in the opening part of it?** In 10 games of people, 69 of the 128 mistakes were in the first 20 edges,
   which is about the first 10 turns. The area map is often not clear there (it was clear for 13 of 61 mistakes in the
   first 8 turns). Lichess leaves out only the opening moves that masters play, and Enclosure has no games of masters.
   - a. All mistakes, in the game's order. The player can skip one. The walk then starts with several
     opening turns.
   - b. Mistakes after the opening first, and the opening's at the end. The walk starts with clearer mistakes, but it
     jumps back in the game.
   - Recommended: a.

Item 10 lists every departure from Lichess. The ones with no question here are under review too: the engine stays off
when the player set it off, the mode opens only when every turn has its quality label, and a missed road on Mistak is no
mistake of its own in the first version.

## Consequences

- The wait for the verdict decides how well the mode plays. `verdict_seconds` measures it.
- A verdict before the review's depth compares two searches of different depths, as some labels do now (design 10,
  "Consequences").
- A right turn can still be refused by the search's error, more often on Cyanotype. The player can ask for the solution,
  which shows the engine's values.
- An accepted turn can get another label later, when a deeper search reaches its position.
- A refused turn whose search reached its depth leaves a result in the store, as large as one of the review's own.
- The page "How a review works" has a section on the mode, on each site that does not set `noLearn`. Designs 06,
  17 and 30 change with the build.

## Where it is

Built, on Hedge School's review and on Cyanotype's:

- `packages/analysis/src/learn.ts`: the moments (`momentsOf`), the verdict (`judgeTry`), the steps (`learnStart`,
  `learnAfter`, `learnCounts`), the moment that is open (`momentOpen`), where the best turn starts for the ring
  (`bestStart`), and a turn with the enemy's answer to it (`withAnswer`).
- `packages/analysis/src/analysis.svelte.ts`: the open moment (`openMoment`), and a try of it (`playTry`, `dropTry`,
  `trySeconds`, `tryError`), and whether a map's search failed (`mapFailed`). `playTry` tells the page each event that
  `learnAfter` takes. A view shows the variations with the try from `shownBranches`. All else reads `branches`, the
  player's own.
- `packages/review/src/learn.svelte.ts`: the mode on the page (`LearnMode`): its steps, by the board's moves (`moved`,
  `play`), what the page leaves out (`hides`, `hidesNote`, `hidesBranch`, `cut`, `valued`), the hints (`nextHint`,
  `mapOf`, `best`, `marksBest`) and the card's line (`line`, `drawn`), and when `learn_end` goes (`ends`). Its
  parameters are in `packages/review/src/learnEvents.ts`.
- `packages/review/src/LearnCard.svelte`: the card. `packages/review/src/learnText.ts`: its words and its buttons, which
  `learnText.test.ts` checks against the table above.
- `packages/review/src/ReviewView.svelte`: the Report's buttons (`highlights`, `openLearn`), the card's place
  (`analysisView`), the questions to the mode where the page shows the engine's choices (`choices`, `openBook`), whether
  a mistake has its map (`mapHint`), the hint's map in the place of the player's own (`learnMap`, `mapChoice`), and the
  card's line as a preview (`learnLine`).
- `packages/review/src/howReviews/LearnMistakes.svelte`: the section "Learn from mistakes" of the page "How a review
  works". It reads the site's facts of its game (`GameFacts` in `game.ts`, each site's
  `apps/<site>/src/lib/review/gameFacts.ts`): `noLearn`, the words, the players' names, whether a turn is one move, and
  which hints the game has (`map`, `kindOf`, `startOf`). The view takes all but the hints from the same module, which
  has no board, so the page stays light. Each site's `gameFacts.test.ts` checks the facts against its view, and that
  they load no board and no engine code (`packages/review/src/testing/gameFacts.ts`).
- `packages/review/src/game.ts`: `noLearn`, `kindOf`, `startOf`, and the board's `ghost` and `ring`
  (`apps/hedgeschool/src/lib/board/Board.svelte`). Enclosure's `startOf` is `startPoint` in
  `apps/hedgeschool/src/lib/review/enclosure.ts`.
- `apps/cyanotype/src/lib/review/learnHints.ts`: Blueprints' `kindOf` and `startOf`, and the game's turn in the hands at
  its start (`turnAtStart`). `apps/cyanotype/src/lib/board/Board.svelte` and `Hand.svelte` draw the ring and the faint
  turn, on the field and in the hands.
- The browser tests: `apps/hedgeschool/tests/learn.spec.ts`, `tests/how-reviews-work.spec.ts`, the counts in
  `tests/analytics.spec.ts`, and "layout of learning from mistakes" in `tests/layout.spec.ts`. Cyanotype's are
  `tests/cyanotype-learn.spec.ts` and "layout of learning from mistakes on Cyanotype" there.
- `src/lib/review/learnTries.test.ts` of each of the two sites: the verdict of each made-up try of those browser tests,
  with no browser and no engine. The made-up best turns and tries are in `apps/hedgeschool/tests/learn-data.ts` and
  `cyanotype-learn-data.ts`.

Not built: the part of Mistak (item 8). Its review page already sends the counts, once its mode opens.

## Log entries

- [decisions/product.md](../decisions/product.md): "The review wireframe, second feedback" (2026-10-09), "The 'Retry
  mistakes' tab removed" (2026-10-10), "The area maps on real games", "The mistakes' captions removed, and the
  ownership map back" and "The charts mark every label, and every label has the review's depth" (2026-10-21), "The
  card of learning from mistakes on Hedge School" (2026-12-23), "The hints of learning from mistakes on Hedge School"
  (2026-12-24), "The counts of learning from mistakes" (2026-12-24).
- [decisions/engine.md](../decisions/engine.md): "Label agreement by turn" (2026-10-11), "The label rules on games of
  known strength" (2026-10-12), "The engine measure on a visitor's device" (2026-11-08).
