# Learning from mistakes

**Status:** proposed, not built. Five points are open ("Open questions"). The text gives the recommended answer to each
one and marks it as open.

## Context

A review shows a player what each move cost and what the engine prefers. It does not ask the player to find anything.
Lichess's "Learn from your mistakes" does: it goes back to the position before each mistake, and the player looks for a
better move.

Hedge School had such a walk, the tab "Retry mistakes", and removed it
([decisions/product.md](../decisions/product.md), "The 'Retry mistakes' tab removed"). It asked for an edge as good as
the engine's first choice. That edge is often hard to spot, and sometimes no person would find it. So the retry taught
little. Its margin of 2% of win chance also came from a wrong reading of Lichess's code.

This design brings the walk back on Lichess's rules. These points are settled:

- It is a mode of the Analysis panel, above the move list, and it starts from the review's Report.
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
   takes the absolute value, so a gain counts too. A move also counts when a mate in 3 or fewer was on the board and is
   gone after it.
2. **The position before the move needs a computer line.** The server adds one only where it gave the move an advice,
   Inaccuracy or worse
   ([`TreeBuilder.scala`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/modules/tree/src/main/TreeBuilder.scala#L63-L72)),
   and only where the engine's first move is not the move played
   ([`AnalysisBuilder.scala`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/modules/fishnet/src/main/AnalysisBuilder.scala#L100-L110)).
   This is the server's one part in the choice.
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
   keeps no progress after a reload.

[research/01-ux-survey.md](../research/01-ux-survey.md) ("Learning from the game") has the two thresholds right. The
code corrects or completes it on these points:

- `nodeFinder.ts` is in `ui/analyse/src/`, not beside `retroCtrl.ts`.
- The swing is an absolute value. The survey does not say that a gain counts.
- The opening rule holds only in standard chess, before the middlegame, and for a move in more than one masters' game.
- The survey does not say that the computer line exists only after an Inaccuracy or worse, nor when an evaluation is
  enough.

## Decision

Items 1 to 6 are for Hedge School. Items 7 and 8 give what differs on Cyanotype and on Mistak.

### 1. The moments

**A moment is a turn of the side reviewed with the quality label Mistake or Blunder.** Nothing else chooses it. With
"Review by" set to Edge, a moment is an edge with one of these labels. So the number of moments is the Report's count of
Mistakes and Blunders, less the turns with a pass (below).

| Lichess's rule | Here | Does its reason hold? |
|---|---|---|
| A swing of more than 0.10 | A loss of more than 0.10: the lower end of the Mistake band ([design 10](10-labels.md), item 4) | Yes, by the site's own test and not by chess's curve. The two rules are one: on Lichess too, a Mistake starts at 0.10 of win chance (0.2 on its scale from −1 to +1). The bands on the engine's own win chance were tested on Enclosure: the flags fall as the players get stronger ([decisions/engine.md](../decisions/engine.md), "The label rules on games of known strength"). |
| Gains count too | They do not | A gain is the difference of two searches. It holds nothing to learn. |
| A lost mate in 3 | No rule | Enclosure has no mate. |
| A computer line | A quality label. It needs both positions at 256 visits or more, and a turn that is not the engine's best | Yes. The engine's best turn has the label Best whatever its loss, so it is never a moment. |
| Masters' opening moves are left out | No opening rule | No. The rule protects a move that strong people play from a shallow search. Enclosure has no games of masters. Where the opening book holds a position, the label already takes the book's values ([design 32](32-book-explorer.md)). A book move with the label Mistake is a trap, which is worth a try. |

- **A turn with a pass is no moment.** The player's clock ran out, so the player did not choose the turn.
- **No limit on the number.** The old limit of 8 had no source. The player can leave at any time.
- **The order is the game's,** as on Lichess.
- **The mode opens when the label stage is done.** Until then a label can change, and the review's searches hold the
  workers. The list of moments is fixed when the mode opens.

### 2. The unit: a turn

**A try is what the label judges: a whole turn, from its start.** The player plays both edges, and the verdict comes
after the second one. The enemy does not move between the two edges, and the score is paid at the turn's end. So the
turn is the decision that was wrong. With "Review by" set to Edge, a try is one edge.

- After the first edge, the card says so and waits. ← or Escape takes the edge back. There is no verdict on a first edge
  alone, because its value assumes the best second edge.
- The rules say when the turn ends: the player to move changes, or the game is over.
- The same two edges in the other order are the same turn.
- **Open (question 3):** a turn whose first edge was good could start at its second edge.

### 3. The steps, and their text

The mode is a card in the place of the candidates table, above the move list. The move list, the charts and the step
controls stay. The card has one height in all its states, so that nothing under it moves. On a phone the fixed bar's
status line repeats the state in short.

**While a moment is not solved,** the page hides what gives the answer at its start and along a try: the candidates on
the board and in the table, the engine's line, the threat, the opening book's table, the likely edges' meter, and the
engine's choice in the turn's note and under it. The game's turn shows on the board as a faint dashed line. At every
other position the page is as usual. → at the moment's start does nothing, as on Lichess, so that the player does not
leave by accident.

The text is text that a player follows, so it is strict Simplified Technical English. The moves and the numbers in it
are examples.

| State | Text | Buttons |
|---|---|---|
| In the Report | "Learn from Blue's mistakes (6)", "Learn from Red's mistakes (4)" (**open,** question 1) | |
| Title | "Blue's mistakes", "2 / 6" | Close |
| Find | "Blue played 7. G10-J13 H13-L14. Find a better turn for Blue." | Hint, Show the solution, Skip |
| After a first edge | "First edge: N9-Q10. Play the second edge." | Take back |
| Evaluating | "Evaluating your turn…", with a progress bar | |
| Refused | "This turn loses 12.3% of win chance. Try another turn for Blue." | Show the answer, Hint, Show the solution, Skip |
| The game's turn | "This is the turn from the game. Try another turn for Blue." | Hint, Show the solution, Skip |
| Accepted | "Good turn. It loses 1.2% of win chance. The engine's best turn: N9-Q10 M6-N9." | Next mistake |
| The engine's best turn | "This is the engine's best turn." | Next mistake |
| Solution | "The engine's best turn: N9-Q10 M6-N9." | Next mistake |
| Another position | "You are at another position." | Back to the mistake |
| End | "You finished Blue's mistakes: 4 solved, 1 solution shown, 1 skipped." | Start again, Red's mistakes, Close |
| No moments | "Blue has no Mistakes and no Blunders." | Red's mistakes, Close |

**The hints come one at a time (open, question 4):**

1. **The area map of the game's turn,** in the style After vs before ([design 30](30-area-maps.md)): where the forecast
   fell for the player. It shows what is at stake, and not the answer. The forecast before the turn is about the
   forecast after the engine's best turn: they differ by 0.006 a point on average.
2. **The start of the engine's best turn:** a ring on the point that the player clicks first to play its first edge.
   Lichess's puzzles give the same hint, the square of the piece to move
   ([`puzzle/src/ctrl.ts`](https://github.com/lichess-org/lila/blob/6c77a4e067d18dead9bdeafb9c1b9a126b247112/ui/puzzle/src/ctrl.ts#L529-L532)).

The second hint is there because the first one is often not clear. On 10 games of people, the map of a mistake was clear
on 42 of 128 turns ([decisions/product.md](../decisions/product.md), "The area maps on real games"). On the test
fixture's one Blunder, the forecast falls at 140 of the 361 points by the default smallest value or more.

**After a solved moment,** the candidates table comes back under the card, with the engine's line from the turn's start.
The board stays on the accepted turn or on the solution, and the player can explore from there.

**After a refused turn,** the board goes back to the moment's start. "Show the answer" draws the refused turn and the
enemy's next turn from the engine's line, as a variation's preview does (**open,** question 5). The result of the try's
search holds that line, so it costs no search.

### 4. The verdict

**A turn is accepted when its quality label is Good or better.** The mode gives the turn's two positions to the review's
own function (`judgeTurn`, or `judgeMove` for an edge). So the turn loses at most 0.05 of win chance, or it is the
engine's best turn.

- **0.05, not Lichess's 0.04 (open, question 2).** Lichess's number has no measured source. On Lichess it is just under
  the loss where an Inaccuracy starts (0.05). Here an Inaccuracy starts at more than 0.05. With 0.04, the page would
  refuse a turn that loses 0.045 and show the label Good on it.
- **The margin against the search's error.** The loss of the engine's own best turn should be 0, so what it measures is
  the error of two searches at 512 visits. In positions with a win chance from 10% to 90%:

  | Stored reviews | Turns | Median size | Loss over 0.04 | Loss over 0.05 |
  |---|---|---|---|---|
  | Enclosure, 5 games (4 of them of 12 or 24 edges) | 20 | 1.1% | 1 | 1 |
  | Blueprints, 5 games | 45 | 1.4% | 6 | 5 |

  So a right turn can be refused. The engine's best turn passes without a search for this reason. The samples are small,
  and all the games are bots' games.

**These verdicts need no search:**

- the engine's best turn, in either order: accepted
- the game's turn, in either order: refused
- a turn that ends the game: its result judges it
- a position with the opening book's values: the values judge it
- a position whose result is in the store, at the review's depth or deeper

**Any other turn is searched.** The search is the one of the position on screen, with its priority. The verdict comes at
the first of these:

1. The search has the review's depth per move (512 visits for Lite). The position before the mistake has the same depth,
   so the two searches are equal.
2. The search has run for 10 seconds and has at least 256 visits, the least that gives a label.
3. The search has ended.

This has the form of Lichess's rule. Its numbers do not carry over: Lichess takes 1,000,000 nodes as enough, and 3
seconds here give about 200 visits. 10 seconds is the limit for keeping a person's attention on a task
([Nielsen, "Response Times: The 3 Important Limits"](https://www.nngroup.com/articles/response-times-3-important-limits/)),
and it is the shortest time limit of the engine's settings ([design 09](09-engine-settings.md)).

The expected waits, computed from measured speeds of one worker and not measured in this mode:

| Engine and machine | Visits a second | 256 visits | 512 visits | The verdict at Lite |
|---|---|---|---|---|
| HedgeFund Lite, a desktop | 76 | 3.4 s | 6.7 s | 6.7 s |
| HedgeFund Lite, a fast laptop | 57 | 4.5 s | 9.0 s | 9.0 s |
| HedgeFund Lite, a slow device (the engine measure's assumption) | 26 | 9.8 s | 20 s | 10 s |
| HedgeFund (the larger network), a fast laptop | 20 | 13 s | 26 s | 13 s |
| StampDuty, a desktop | 16 | 16 s | 32 s | 16 s |
| StampDuty, a slow device (the engine measure's assumption) | 8.5 | 30 s | 60 s | 30 s |

**While the search runs,** the bar fills toward the verdict, by the rule that is nearer to its end. A search that waits
for a worker shows "Waiting for the engine". The other searches of the position on screen stay off while a moment is not
solved. So the workers are free for the tries, and the value before the mistake does not change between two tries. A
verdict does not change once it shows, though a deeper search can later change the turn's label.

**Without a search:**

- **The engine is off.** The mode opens: the moments, the hints, the solutions and the verdicts of the list above need
  no search. For another turn, the card says "The engine is off. To evaluate your turn, set the engine switch to on."
  The turn waits on the board. The mode does not start the engine itself, which departs from Lichess: on this site, off
  means that no search starts. An older review can lack the maps of the first hint. They come from a short search
  (design 30, item 6), so with the engine off the first hint is then the start of the best turn.
- **The network loads or the engine fails.** The card shows the page's own words ("Loading the engine's network…", "The
  engine has an error. Load the page again.").
- **A review snapshot** ([design 20](20-snapshot.md)) takes no new move and searches nothing, so the mode does not open
  there. A click on the Report's button lights the bar that has Review again, as the other controls do.
- **The store has no result for a position of the game.** That turn has no label, so the label stage is not done and the
  mode is not open yet. The button says "Ready when the review is done".

### 5. The packages

By [design 29](29-shared-packages.md), item 11, the mode is shared from its first commit.

| Part | Place |
|---|---|
| The moments, the verdict and the steps, as functions with no page | `packages/analysis/src/learn.ts` (new) |
| The try's search: the position on screen's, with the verdict's two limits | `packages/analysis/src/analysis.svelte.ts` |
| The mode's state on the page, and the card | `packages/review/src/learn.svelte.ts`, `packages/review/src/LearnCard.svelte` (new) |
| The Report's buttons, the hidden answers, the keys | `packages/review/src/ReviewView.svelte` |
| The game's own hints (their words and what they mark), and the word for a turn | the view's game interface (`packages/review/src/game.ts`), filled in by each site |
| The mark of a hint, and the game's turn drawn faintly | each site's board |

The player's own moves need no new part. The view's `input` already takes them on the engine's rules, on each site.

### 6. What it stores, and what it counts

**It stores nothing of its own.** A search that reaches its depth goes into the analysis store, as every search does. An
accepted turn stays as a variation of the game, which the browser keeps ([design 07](07-lines-and-variations.md), item
7). A refused turn leaves the tree, unless the player had added it before. Which moments are solved stays for the visit
only, as on Lichess.

**It counts two things** ([design 17](17-measurement.md): counts and ranges, never a game or a move):

| Event | When | Parameters | The decision it serves |
|---|---|---|---|
| `feature` with `learning started` | the mode's first opening in a review | none | whether players use it, beside the other features |
| `learn_end` | the mode closes, reaches its end, or the page goes, after one try or more | `learn_side` (blue, red), `learn_unit` (turn, edge), and as ranges `learn_moments`, `learn_solved`, `learn_shown`, `learn_skipped`, `learn_tries`, `learn_hints`, and `verdict_seconds` (the average wait) | whether players finish, whether the margin is too strict, whether the hints help, and whether the wait is bearable |

The ranges are ones that `packages/site/src/measure.ts` has: 0, 1, 2-4, 5-9, 10-24 and 25+ for the counts, and 0, 1-2,
3-9, 10-29 and 30+ for the seconds. The privacy page needs no change: these are counts of the kind that it names.

### 7. What differs on Cyanotype

Cyanotype gets the mode with Hedge School. Its unit is the same, a turn of two moves, and so are the steps, the
verdict's rule, the storage and the counts.

- **The words:** "move" for "edge", and "opponent" for "enemy".
- **The hints.** Cyanotype has no area map ([design 33](33-cyanotype.md), "No area map yet"), so both hints come from
  the engine's best turn:
  1. The kind of its first move, and its blueprint, in words: "The best turn starts with an edit of blueprint 2." or
     "The best turn starts with a placement of blueprint 1."
  2. The hex: for an edit, the cell that it takes from the hand. For a placement, its anchor hex on the field.

  If an area map comes later, it becomes the first hint, as on Hedge School.
- **The game's own turn.** Two moves can give one position (design 33, "Decision", item 9). A turn that gives the
  position of the game's turn is the game's turn, and the mode refuses it at once. A turn that gives the position of the
  engine's best turn passes at once. The shared code has both rules: `nodesOf` for the tree, and the twins for the
  engine's turn.
- **The wait is longer.** One worker searches about 16 visits a second on a desktop, so the 256 visits take about 16
  seconds, and about 30 on a slow device. So the 256 visits decide there, and not the 10 seconds. The progress bar
  matters more, and so does the later step that searches likely turns ahead.
- **The error is larger.** By the table in item 4, 5 of 45 of the engine's own best turns lost more than 0.05, so about
  one right turn in nine can be refused. The engine's best turn itself always passes. The logs have a test
  of the bands on Enclosure's games of known strength, and none on Blueprints'.
- **The number of moments:** 29 in the 5 whole games stored, about 6 a game for both sides. All are games of StampDuty
  against itself. No count of people's games exists here.

### 8. What differs on Mistak

Mistak gets the shared code with the two other sites. Its Report shows the button once the site has a trained network
([design 34](34-tak-site.md), "With a trained network"). The present network is random, so its labels mean nothing, and
its stored review counts for nothing in this document.

- **The unit is one move.** Each turn of Tak is one move, so there is no first move that waits for a second, and
  "Review by" does not show. Open question 3 does not concern Mistak.
- **The words:** "move" for "turn" and "edge", and White and Black for the players: "White played 8. c3-. Find a better
  move for White."
- **A placement is final while a moment is open,** as in Practice. On the review's board, a click on an empty square
  places a flat at once, and a click on that piece changes it to a wall. The mode could judge the flat before the
  player changes it. So the player chooses the piece first, with the buttons Flat, Wall and Capstone under the board.
  The input has this rule now (`final` in `apps/mistak/src/lib/board/input.ts`).
- **The hints.** Mistak has no area map: it waits for the engine's maps. So both hints come from the engine's best move:
  1. Its kind, in words: "The best move places a wall." or "The best move moves a stack."
  2. Its square: where the piece goes, or the stack that moves. On 25 or 36 squares this says much more than on
     Enclosure's 361 points, so the kind comes first.
- **A draw counts as half a win** in the win chance (design 34, "Draws"), so the verdict's rule works as it is. A move
  that turns a win into a draw loses up to 0.50.
- **A road ends the game,** so a move that makes one is judged at once by the result. So is a move that
  ends the game by the flats or in a draw.
- **There is no lead** in the card's texts, which give the win chance alone on each site.
- **The wait is not known.** It needs the trained network's speed on real machines. The verdict's two limits stay as
  they are until then.

### 9. What it does not do

- It gives no reason in words. The captions of mistakes were removed because they said nothing useful, and the study of
  three futures stopped ([decisions/product.md](../decisions/product.md), "Why a move is bad: the three futures'
  prototype stops").
- It is not on the Analysis board, which has no review, nor in Practice.
- It gives no points and no rating, and it does not change the accuracy.
- It does not choose puzzles.

**Later steps,** each on its own:

- Searches of likely turns while the player thinks, so that a verdict comes at once. This matters most for Cyanotype.
- The start at one mistake, from its move menu.
- The solved moments kept, and old mistakes shown again after some days.
- The keys m and Shift + m for the next and the previous mistake, which design 07 keeps free.

### 10. The departures from Lichess

| Lichess | Here | Why |
|---|---|---|
| Gains are moments | They are not | Item 1 |
| Masters' moves are left out | No opening rule | Item 1 |
| A try is one move | A try is a whole turn | Item 2 |
| No hints | Two hints before the solution | Item 3 |
| "You can do better" | The refused turn's loss, and the answer to it on request | Item 3 |
| A loss under 0.04 passes | A loss of 0.05 or less passes | Item 4 |
| 1,000,000 nodes or 3 seconds | The review's depth, or 10 seconds with 256 visits | Item 4 |
| The engine starts for a try when it is off | It stays off, and the card says so | Item 4 |
| The mode opens while the analysis runs | It opens when the label stage is done | Item 1 |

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
  less, so the second move was the mistake.

No engine search ran for this design. The counts come from the stored results and from the decision logs.

## Why

- **The labels choose the moments,** so that the Report's count, the marks in the move list and this mode agree. A rule
  of its own could call a turn a mistake here that the move list calls an Inaccuracy.
- **The labels give the verdict** for the same reason. The review has one rule for a good turn.
- **The whole turn,** because a player who finds a better plan often needs another first edge.
- **A hint before the solution,** because the old walk failed on answers that were too hard to find.
- **A verdict in about 10 seconds,** because a player tries several turns at one moment.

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
- **A verdict at 256 visits always:** half the wait on a fast machine, but at 256 visits a turn's points are off by 9.6
  on average, against 5.8 at 512 ([decisions/engine.md](../decisions/engine.md), "Label agreement by turn").
- **The mode in the place of the move list too** ([design 06](06-review-layout.md), "Consequences"): more room, but the
  player loses the game's context. The build changes that line of design 06.
- **A page of its own:** the board, the tree, the engine and the move list would be there twice.

## Open questions

1. **Whose mistakes, and how the mode starts.** Recommended: a button for each side in the Report. The site has no
   accounts, so it does not know which side is the visitor's. "Review for" set to one side leaves that side's button.
2. **The margin.** Recommended: 0.05, the label Good, in place of Lichess's 0.04.
3. **A turn whose first edge was good.** Recommended: the player plays the whole turn again.
4. **The hints.** Recommended: the area map, then the start of the engine's best turn. On Cyanotype and Mistak, the kind
   of the best move, then its place.
5. **What a refused turn shows.** Recommended: its loss, and the enemy's answer when the player asks for it.

## Consequences

- The wait for the verdict decides how well the mode plays. `verdict_seconds` measures it.
- A verdict after 10 seconds compares two searches of different depths, as some labels do now (design 10,
  "Consequences").
- A right turn can be refused by the search's error, more often on Cyanotype. The player can ask for the solution, which
  shows the engine's values.
- A refused turn whose search reached its depth leaves a result in the store, as large as one of the review's own.
- The page "How a review works" gets a section on the mode, and designs 06, 17 and 30 change with the build.

## Where it is

Not built. "The packages" gives the places. The parts that it uses are there now:

- `packages/analysis/src/model.ts`: `review`, `judgeTurn`, `judgeMove`, `trustedLine`. `labels.ts`: the bands.
- `packages/analysis/src/analysis.svelte.ts`: `focus`, `addLine`, `deleteFrom`, `rulesAt`.
- `packages/review/src/ReviewView.svelte`: `analysisView`, `highlights` (the Report), `playPath`, the previews.
- `packages/review/src/ownership.ts`: `differenceMap`.

## Log entries

- [decisions/product.md](../decisions/product.md): "The review wireframe, second feedback" (2026-10-09), "The 'Retry
  mistakes' tab removed" (2026-10-10), "The area maps on real games", "The mistakes' captions removed, and the ownership
  map back" and "The charts mark every label, and every label has the review's depth" (2026-10-21).
- [decisions/engine.md](../decisions/engine.md): "Label agreement by turn" (2026-10-11), "The label rules on games of
  known strength" (2026-10-12), "The engine measure on a visitor's device" (2026-11-08).
