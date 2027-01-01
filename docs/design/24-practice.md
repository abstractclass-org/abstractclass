# Practice: a game against HedgeFund in the browser

**Status:** in force, built. **Decided:** 2026-10-14. The visits to 8,192, and any number of them: 2026-10-17. The
komi: 2026-11-06. The opening book at a komi: 2026-11-07.

## Context

A player learns from games, not only from the review of one. Lichess and chess.com let a player play their engine at
a chosen level, then review the game. Hedge School runs no play between people (design 19), but a game against the
engine is practice: it needs no other player, no matchmaking and no server.

The engine repository built the practice bot for this (request 15, its v2 design 22), in release
`wasm-v2-engine-54486cd`. It is KataGo's GTP engine with the bot's play settings (`gtp_enclosure.cfg`: resignation off,
the tree kept from move to move), not the analysis module's settings. It takes GTP commands in the site's notation,
searches each move to a number of visits, and runs in the browser in two forms:

- **One search thread** (`enclosure-bot.wasm`): the network in the instance, in any browser.
- **Several search threads** (`enclosure-bot-batched.wasm`): KataGo's threads as coroutines in one instance, their
  positions evaluated together by the GPU (ONNX Runtime Web on WebGPU) or by CPU workers (`enclosure-eval.wasm`). It
  needs JSPI, as the GPU module does (design 15).

Its speed on the engine repository's desktop, seconds a move, at 64, 256 and 1,024 visits, with HedgeFund 0.1 Lite: one
thread 0.83, 2.8 and 9.8; 4 CPU workers 0.26, 1.0 and 3.5; WebGPU 0.18, 0.40 and 1.3 (requests/15-practice-bot.md).
How strong each setting plays against people is not measured yet.

## Decision

1. **A page, `/practice`, for a game against HedgeFund in the player's browser,** on the practice bot. No server and
   no clock: each bot move searches to its visits, so a setting plays at the same strength on every machine, and a
   slow machine only waits longer. This departs from Lichess, whose games against the computer run on its servers
   (request 15). The header names it first, and it is the home page's first call to action (design 22).
2. **The bot's settings,** chosen before the game and fixed for it, as Lichess fixes the computer's level: the network,
   the visits, the variety and the komi. Levels come later, from the engine repository's visit ladder and from games
   by setting.
   - **The network:** HedgeFund 0.2 Lite (the default) or HedgeFund 0.2. A game kept from an earlier visit goes on
     with its own network, also an earlier one that the list no longer offers (HedgeFund 0.1 Lite, HedgeFund 0.1): the
     site still ships them (design 09). A saved choice of an earlier network takes the default.
   - **The visits for each move:** any whole number from 1 to 8,192 (2^13). The default is 64. As in KataGo, the
     visits count the tree that the bot keeps from its last search (the engine repository's v2 design 22): every move
     ends with a tree of about the same size (item 14: a few visits more on the threaded bot, fewer when the bot is
     far ahead), and the second edge of the bot's turn needs fewer new visits. The levels count them so.
     - **A slider and a box:** the slider steps by doublings, 14 stops from 1 to 8,192, as the engine settings' depth
       does (design 09). The box beside it shows the visits and takes any whole number in the range. The slider sets a
       doubling. A typed number sets the visits when the player leaves the box or presses Enter, as in the engine
       settings. The slider then shows the doubling at or below it: 3,000 visits show at 2,048. The engine settings
       show the doubling nearest by ratio (4,096).
     - **A number that the bot does not take:** outside the range, or not whole. The box keeps it and says the range,
       and the visits stay as they were. No side starts a game until the number changes.
     - **The top, 8,192:** a move takes about 8 times as long as at 1,024 visits. The page shows the bot's time
       (item 6), so a player sees when the machine is too slow for the visits set.
   - **Variety,** the move temperature: how often the bot plays a move other than its best. KataGo's temperatures, by
     the move: a temperature at the game's start, halved every 19 edges, down to a floor.

     | Variety | At the start | The floor |
     |---|---|---|
     | Low (the default) | 0.5 | 0.10 |
     | Medium | 0.8 | 0.3 |
     | High | 1.0 | 0.6 |

     Low is KataGo's own default. Medium and High are the site's, to check against games once levels are measured.
   - **The komi,** a starting score that one side has before the first move. The engine counts it so (the
     engine repository's `games/enclosure/docs/design/09-komi-and-lead.md`): Red receiving a komi K starts K points
     ahead, and a negative K favours Blue. The default is 0, the game played online. One setting, with no handicap
     presets and no levels (below, "Why").
     - **From the player's side:** the card sets the score that the player starts with, and a number below 0 gives
       it to the bot, whatever colour each side plays. The help line under the setting says it so: "You start with a
       score of 300", "HedgeFund starts with a score of 300", and at 0 "Neither side starts ahead, as in a game
       online". The texts name no points, as the rules use the word for places on the board (design 06, "The win chance
       is a display setting").
       The side can be Random, so the card cannot name Blue or Red. When the game starts, its side turns the choice
       into the engine's komi: K = N when the player is Red, and K = −N when the player is Blue. The game, its record
       and the stored game keep K, with its sign.
     - **A slider and a box,** as the visits have: the slider steps by 50 points from −3,000 to 3,000 (121 stops, 0 in
       the middle), and the box takes any whole number in that range. The slider's ends name whose head start each is:
       "HedgeFund ahead" on the left, "You ahead" on the right. A typed number sets the komi when the player
       leaves the box or presses Enter. The slider then shows the stop nearest to it. A number outside the range, or
       not whole, stays in the box with the range, and no side starts a game until it changes, as for the visits.
       The help above the slider keeps the room of its longest text, so a new number moves neither the slider nor the
       side buttons: a press on a side button also ends the number, and the button must stay under the pointer.
     - **Whole points:** Enclosure's areas are exact rationals (the engine counts the faces of the edges, whose corners
       include the points where edges cross), so a margin can be any number, at any komi. A half point does not keep a
       game from ending level here, as it does in Go, where every score is whole. A game with a komi can end level, as
       a game at 0 can: its result is `0`.
     - **During the game,** each player's score includes the starting score, from the first position: the cards,
       the score bar, the result and the player's outcome count the komi. The side column's first line, with the
       bot's settings, says who started ahead and by how much.
     - **The bot** gets GTP's `komi K` before its first move, after its other settings. It keeps the komi through
       `clear_board` and a set-up start (`enclosure-set-position`): KataGo keeps its rules, the komi in them, across
       both. A game at komi 0 sends no `komi` and its record has no `Komi` tag, so it plays and records as before the
       setting.
     - **A game kept from an earlier visit** goes on with its komi. A game kept before the setting has none: 0. A
       stored game (design 25) keeps it.
     - **A record brought to Practice** (item 4) brings its moves and its start, not its komi: the card's komi
       applies, and the card shows it before the game starts.
     - **Cyanotype's Practice** (design 33) has the same setting, through the shared card, with the same range and
       step (below, "Why").
3. **Before the game, one card,** "Practice against bot", as Lichess's "Play with the computer": the bot's settings,
   the player's name, then the side, which starts the game. The heading does not name the bot: the network's choice
   does. The sides are Blue, Random and Red, each with its dot (Random half Blue, half
   Red), as Lichess offers black, random and white, with Random in the middle and larger. Blue plays first.
4. **The start:** the standard start or a set-up start, and a record's moves from it, brought in as other pages
   take them (`/practice#position=…&record=…`, design 22). The Analysis board's Play button, beside New, opens
   Practice at the position on screen, as Lichess's "Continue from here" plays the computer from a position: the
   board's set-up start when it has one, and the moves from the start to the position on screen. It is not in the New
   menu: New makes a new board.
   - **Practice refuses a record of other rules** (its `Rules` tag), in its own words (`variantProblem` in
     `src/lib/game/import.ts`): "Practice cannot start from this record: This game uses other rules (X). Practice
     plays games of the online rules only." The bot plays the online rules only. A set-up start is no refusal.
   - **The rules check a start brought before the page offers its game.** The page's own rules worker makes the check:
     of a record's start, moves and cut marks (`recordProblem` in `src/lib/game/check.ts`), or of a set-up start alone
     (`answeredStartProblem`). A refusal gives its reason in the words of the Analysis board's check: "Practice cannot
     start from this record: Edge 4 (A10-D9), in turn 3, is not legal in its position. Check the record from there.",
     or "Practice cannot start from this position: no game can reach it.", with the engine's reasons. The page then
     offers the standard start, or goes on with the game in progress. Hedge School shows the card's line and the
     question on a start brought before the check ends, so that a right link moves nothing on the page. A refusal
     takes them away. The other sites show them after the check. The question's answers wait for the check, and so
     does closing it: until then, Escape and a click outside leave the question open, with the keyboard's focus in it.
     After the check, they go on with the game in progress. An engine that fails in the check refuses nothing: it stops
     the page (item 14). The flow is the practice's (`mount` and `Bringing` in `packages/practice/src/page.svelte.ts`),
     and each site gives its check.
   - **A refusal while a game is in progress keeps its notice beside that game,** under the side column's heading,
     and the game goes on. The player keeps the reason. The notice goes when a new game starts or the page goes back to
     the settings card (`notice` in `packages/practice/src/page.svelte.ts`). Cyanotype's Practice does the same.
   - **The bot from a set-up start:** `enclosure-set-position` (the bot's interface 0.1.1, request 20), before the
     record's moves. The bot refuses a position that no game reaches, as the position check does.
   - **A kept game's set-up start is checked with the rules before the bot gets it** (`answeredStartProblem` in
     `src/lib/game/check.ts`, through the practice's `startProblem` hook). The page's check is of a start brought, not
     of a game kept in this browser. A start that the engine cannot read, or that no game reaches, stops the game as the
     bot's refusal: "HedgeFund cannot continue this game. Abort the game. Then start a new game." The bot gets no
     command. No error report goes, because the fault is in the game kept. An engine that fails in the check refuses
     nothing: the game stops with the page's line, and one report goes. The other sites' Practice does the same.
   - **The record's edges are the game's start:** a takeback stops at them, as they were not played against the bot.
     The kept game counts them, and the stored game will too (design 25).
   - **The record and the move list number the turns from the start's own** (the engine repository's design 04,
     "The turns after a set-up start"): `51...` when the start is at a turn's second edge.
5. **During the game, the review's layout and parts** (design 06): the review's row above the board, with the
   players' names, scores and areas and the bar centred on the board, the board as large as the window lets it be,
   with the player's notes on it (design 07, kept for each position while the page is open, as in the review), and a
   side column of Lichess's width (250 to 350 pixels). The side column has the bot's settings and where it runs, whose
   turn it is, the review's move list (its spacing, its columns of edges and its outlines), and the review's bar
   under it (`StepBar`): the steps through the positions on the left, and the game's actions (Take back, Abort, Resign)
   and the display settings' button on the right, which go under the steps as a group when the column is too narrow
   for one row, the steps then spanning the column (design 06). While the bot starts, a skeleton of the same layout:
   the cards with the players' names (the review's `PlayerCardSkeleton`), the empty board's points, bars for the
   moves of a kept game, and the bar with its actions off. Before the page's code runs, the page shows nothing: it
   cannot know whether the card or a game comes. The game's own state only: no evaluation, no engine lines and no
   labels, as on Lichess. The display settings are the review's where they apply: the regions, the invincible edges and
   the move sounds. The cards are the review's, two lines each. The bot's settings are in the side column's first line,
   and after them a komi from the player's side ("You start with a score of 300.").
   The row above the board gets its room as the review's does (design 06, item 5): from the window's size alone, two
   lines or three, and more only where its text needs it (`fitStrip`). So one window size has one layout, whether the
   game loads at that size or the window comes to it. A score that changes only its digits does not measure the row
   again. A text that breaks at another place during the game does, and the board can then move by a line (Tak's
   reserve, at the second capstone, in some widths).
6. **The bot's time, not its visits:** while the bot searches, the line says so, with the seconds so far, and then how
   long its last turn took. GTP's `genmove` answers only with the move, so the page cannot show the visits so far. The
   time tells the player whether the machine copes with the visits set.
7. **Take back, and looking back:**
   - **Take back,** on the player's turn, by turn: the bot's turn after the player's last turn, then that turn whole,
     as Lichess undoes the player's move and the reply. Halfway through the player's turn, the one edge played.
   - **Looking back:** the steps, the move list and the arrow keys show any earlier position, and the board takes
     moves only at the latest one.
8. **Take back, Abort and Resign,** with icons, each named in its tooltip ("Takeback", "Abort", "Resign"). Abort and
   Resign are red under the pointer and confirmed first, with a red button. No New game button during the game:
   - **Abort,** at any time: the game ends with no result, and goes into Your games as unfinished (`*`) when it has
     moves, so that it can still be reviewed. This departs from Lichess, which offers Abort only before the first
     move: a game here has no clock and no enemy who waits, and an aborted game can still teach in its review. A
     game whose start failed has the moves kept from an earlier visit too: the rules give them without the bot
     (item 14).
   - **Resign,** at any time, also while the bot searches: HedgeFund wins (`r+R` or `b+R`, as the meaf.us reader writes
     a resignation, with the tag `Termination "resignation"`).
   - **A move that the rules have not answered yet does not count** when Resign or Abort ends the game, the player's own
     move included. The board does not show that move yet, so the game in Your games and the stored game end at the
     move before it, as the board does. The same holds when the rules fail at the move and Abort then ends the game
     (item 14). Only the game in progress in the browser has the move, from the moment that the bot has it: a page
     that loads again during the answer goes on from it.
   - **At the end** (the rules', or a resignation): the result, Review the game, and New game, which returns to the
     card.
9. **The game in progress:** one in each browser, kept as the player leaves it, and resumed on the next visit, as the
   Analysis board keeps its one board. A game has no clock, so it can last days. A record brought in asks first, and
   the game in progress then goes into Your games as unfinished. The page shows nothing until it knows whether a game
   is in progress, so that the card does not show for a moment before the game. The page resumes a game only when it
   found the game as it opened. A game that another tab starts while the engine loads does not replace the card that
   the player sees. A game that another tab ends while the engine loads gives way to the card, and a record brought
   then asks nothing.
   - **Two tabs can play a game each.** The game played last is the game in progress, and the next visit resumes it.
     It is not the game started last: a player can try another game for some moves in a second tab, close that tab,
     and play on in the first. Each write of a game (a move, the end of the bot's turn, a takeback) looks first at the
     game in progress (`takePlace` in `packages/practice/src/practice.ts`). When that is another game with moves, the
     write first puts it into a **side copy**, in the browser's local storage beside the game in progress. The write
     then takes the place, and removes the side copies of its own game. A game with no moves gives way with no side
     copy. A game's end clears the place only when its own game is there, and removes its own side copies.
   - **One game open in two tabs** has a random id for each tab (`run`), which names the side copy. While the two tabs
     play the same moves, there is no side copy. When they go different ways, each tab's game has its own. A takeback of
     moves that both tabs have is no such way: the other tab's copy at those moves goes with them.
   - **A side copy that no tab plays goes into Your games,** unfinished, as a game set aside. The page looks when its
     rules have loaded, and before each new game. A tab holds a Web Lock for its game until the game's end is saved, and
     the browser frees the lock when the tab closes or loads again (`packages/practice/src/gameLock.ts`). The browser
     can free it a second or so after the close, so the page waits for a lock for up to 10 seconds. A tab that loads
     again opens the game in progress, as a new tab does. When that is another tab's game, the tab's own game goes from
     its side copy into Your games. In a browser with no Web Locks, the page cannot tell a live tab's game from one that
     a tab left. Your games then gets such a game too, once at each length. The page says nothing of a side copy, and no
     new game waits for it.
   - **A side copy that cannot go into Your games stays** for the next load: the browser refuses it, the page fails, or
     the rules cannot read it. The card's line on a game that the page cannot read does not show for it. That line says
     that a new game loses the game, and no new game replaces a side copy.
   - **A full browser can refuse the side copy.** The other tab's game then keeps the place, and the game that made the
     write goes on in its tab. The browser has that game again from its next write that succeeds.
   - **A new game does not silently replace a game with moves.** Each new game starts in one place (`newGame` in
     `packages/practice/src/page.svelte.ts`), which first sets the game in progress aside: it goes into Your games,
     unfinished. It can be a game that another tab started after this page showed its card. That tab can play it on, and
     its end then goes into Your games as another game. When the browser does not keep the game set aside in Your games,
     the card says so (item 10), and the side pressed again starts the new game. Each site's Practice does the same.
   - **Another tab's game that comes while the page sets a game aside** goes into Your games too. The page looks again
     after each wait. It sets aside the other tab's new game, or the same game when that tab played it on. Your games
     then has the game that was played on twice, once at each length. A game with no moves gives way. One press sets
     three games aside at most, so that a tab that goes on writing cannot hold this one. After them, the other tab's
     game stays in progress, and no new game starts until the player presses a side again.
   - **A game that the page cannot set aside** stays in progress. The card says so first, and that the player can lose
     the game. The side pressed again tries once more, and then the new game replaces it. The lines are
     `UNMADE_LINES` in the practice package, one for each case:
     - The page fails, in its rules engine or in the site's code. A page loaded again has a new rules engine and
       resumes the game, so the line offers that first: "The page has an error. Your last game is not in Your games.
       To try to open that game again, load the page again. If you start a new game, you can lose that game."
     - The rules or the site cannot read the game. A new load does not help: "The page cannot read your last game. That
       game is not in Your games. If you start a new game, you lose that game."
     - The browser does not keep the game in Your games, and this tab cannot hold it. The fault's line (item 10) says
       why, and then: "To open that game again, load the page again. If you start a new game, you can lose that game."
   - **A wait of over a second** while the page sets a game aside shows on the card: the side buttons go off (by
     `aria-disabled`, so that the side pressed keeps the keyboard's focus), and the
     line above them says "Saving your last game…". The wait has no limit, as the game must be in Your games before
     another takes its place. A shorter wait shows nothing (item 10 gives the reason for the second). The same holds
     after the answer to play from a start brought.
   - **The line that says why no game starts comes into view.** The side buttons are at the card's foot and its lines
     at the top, so on a phone the line can be out of view as the player presses a side. A player who misses it presses
     again, and that press replaces the game. When a side pressed, or the answer to play from a start brought, starts
     no game, the page scrolls to the card's lines on the last game (`showLines` in `page.svelte.ts`). Lines in full
     view do not move, and nothing scrolls as the page opens. The scroll is smooth, and instant for a player who asks
     for reduced motion. The focus stays where it is, as a screen reader says the lines by their roles (alert or
     status).
   - **A game with no moves** gives way to a new game with no message: it has nothing to review.
10. **A game that ends goes into Your games** in the Review tab, kept at once, and its review is one click away.
    Lichess keeps every game against the computer in the player's history. A game from a set-up start opens on the
    Analysis board ("Analyze the game"), from Practice and from Your games, as the review takes only games from
    the standard start. Its id in Your games covers its start with its moves. When the browser refuses to keep the
    game (blocked site data, a full store, or another tab that has the store), this tab holds it ([design
    04](04-product-shape.md), item 1). The game's end offers its review as for any game, and its review opens with no
    load of the page. The game's end, and the card until the next game (after Abort and after a game set aside too), say
    that the player can review the game until the tab closes or the page loads again, with the reason and how to keep
    games. A fault of the store (a
    write that fails for another reason than space) keeps the game in this tab too, and its review opens. The game's
    end and the card show, in this order: the buttons, the fault's error line with the line that helps (`keepHelp`),
    and then the line that says until when the player can review the game. After Abort, the card does not say that
    the game is in Your games, as it does after Abort without a fault: the fault's line says that it is not. The
    review of such a game shows the fault as an error, then until when the tab holds it.
    A side pressed on the card while the browser still saves the last game waits for that save. When the browser does
    not keep the game, the card says so first, and the side pressed again starts the next game, as after a game set
    aside (item 9). The wait is a second at most, because another tab can hold the browser's store for longer. The page
    shows nothing of it, as a wait of under a second needs no sign
    ([Nielsen, "Response Times: The 3 Important Limits"](https://www.nngroup.com/articles/response-times-3-important-limits/)).
    After the second, the next game starts, in the last game's place. A side copy (item 9) then has the last game until
    its save ends, so that a tab that closes meanwhile loses nothing. When the save fails later, only the last game's
    review says that this tab alone holds the game.
    When the site's own code fails in the save of an end, the game's end has New game alone. The browser still has the
    game as the game in progress, and the next game sets it aside first (item 9). The game's end and the card say so:
    "The page has an error. Your last game is not in Your games. When you start a new game, the page tries again to put
    your last game into Your games." When that code fails late, the browser can have another game in the last game's
    place: the next game, or another tab's. The page then puts the last game into Your games from its memory, as
    unfinished and without its result, and shows nothing of it. If that fails too, the game's side copy stays for the
    next load (item 9). A game with no side copy, which a full browser refused, is lost, with the error report alone. An
    end sends one error report at most: the stored game (design 25) and the game in Your games come from the same
    record, so one fault can fail both. An error in the sending of the stored game does not stop an Abort. Abort
    confirmed again during a slow save waits for that save.
11. **The record names both sides.** The player's side has the name that the player sets on the card, kept in this
    browser, and "You" without one. The bot's side is "HedgeFund 0.2 Lite, 64 visits, Low variety", for example. The
    record also gives the event (Practice), and the bot in full: the network's id, the visits, the variety, and the
    engine's build, from the bot's own report (`enclosure-bot-info`). A game with a komi has the tag `Komi`, the
    engine's K: `[Komi "300"]` when Red started 300 points ahead, `[Komi "-300"]` when Blue did. Its result counts
    the komi (`r+120` when Red won by 120 points with them). Every reader of records reads the tag (item 15, and the
    notation page, design 11).
12. **The score bar,** in Practice's display settings, as switches. The scores and the areas show as numbers in any
    case, as in the review. No chart: the bar is enough, and a chart under the board would change the board's size,
    and with it the side column's, each time it is turned on or off.
    - **The score bar** (on by default): each player's share of the two scores so far, drawn as the review's win chance.
      While it is on, two more settings: its direction, horizontal above the board (the default) or vertical beside
      it, and the area.
    - **The area** (off by default): a second, thinner lane, each player's area against their own score, under their
      own part of the bar. With a score of 300 and an area of 50, Blue's lane is a sixth of Blue's part. A player with
      an area and no score yet has a full lane. The share falls as the score grows, so the lane is long early and short
      late.
13. **A game across a release:** the kept game holds its moves and its settings, not the bot's state. A new build
    continues it from its moves alone (`clear_board`, then `play` for each edge), as the engine repository checked.
    Only the bot's tree is lost. The record notes the build that continued it.
14. **Where the bot runs:** in the page's own workers, with the engine settings' workers and GPU (design 09): on the
    GPU when the GPU setting allows it, else on the CPU workers, both through the threaded bot. A browser without JSPI
    plays the one-thread bot. The board's rules (the legal edges, the positions) come from the analysis module's
    rules worker, as on the Analysis board.
    - **A form that does not start** gives way to the next. When no form starts, the game stops as on a later
      failure: the error goes in one report, and Abort ends the game. The status line gives the site's own words, not
      the error's message: "HedgeFund did not start. Load the page again." ("StampDuty" on Cyanotype). The error's
      message is the code's, such as a module's address, and a player cannot act on it. A script that does not load
      is most often an old page after a new deploy, so a new load of the page is the likely cure. A bot's worker
      whose script does not load fails each request that the page sends to it, so the start does not wait for good.
    - **A game that stops later** stops for one of four faults, and the status line gives the site's own words for
      each, with the site's bot: what failed, then what the player can do (`stoppedLine` in the practice package).
      The error's message goes into the one report only. Kept moves that the rules refuse send none (design 17). A new
      game has a new bot's worker. A page loaded again has new workers, and resumes the game in progress from its
      moves kept.
      - The bot refuses a command: "HedgeFund cannot continue this game. Abort the game. Then start a new game."
      - The bot's worker throws as it runs a command, such as a WebAssembly trap: "HedgeFund has an error. Abort the
        game. Then start a new game."
      - The bot's worker fails as a whole (out of memory, or a script that did not load): "HedgeFund stopped. Load
        the page again."
      - The page fails: its rules engine, or the site's code. "The page has an error. Abort the game. Then load the
        page again."

      A fault of the bot at a command can come from the game's position, and a resumed game comes back to that
      position, so the way out is a new game. A worker that failed as a whole did not keep its move, so the page
      loaded again resumes the game. Each game of the page shares its rules engine, so a new game on the same page
      fails too. The move that failed can be in the moves kept, so Abort comes before the new load of the page.
    - **A bot that runs in no form** has no form in the game's data. The line under the heading gives only the bot's
      settings. The game sends no `practice_end`, as it sent no `practice_start` (design 17), and its stored game
      names no form (design 25).
    - **A start that fails** before the bot has the game's moves still shows the moves kept from an earlier visit:
      the rules give them without the bot. Abort then keeps them in Your games (item 8), and the stored game holds
      them (design 25).
    - **The page's rules engine that does not start,** or that fails in the check of a start brought (item 4), stops
      the whole page before a game: no game can start without it. The page shows only the site's line "The engine did
      not start. Load the page again." ("StampDuty did not start. Load the page again." on Cyanotype), and the error
      goes in one report. The rules engine is the same for each game of the page, so the way out is a new load of the
      page. Its causes are those of a bot's form that does not start: an old page after a new deploy, or a module that
      the network did not give. A site with no engine files shows the same line. The line comes from `engineLine` in
      the site package, which the Board editor, the review and the Analysis board use too.
    - **For a start that a link brought,** a new load of the page is no way out: the start has left the address, and
      the browser does not keep it. The line then says "The engine did not start. Open the link again.", and the link
      works in the same tab (`again` and `linked` of `PracticePage`,
      [design 29](29-shared-packages.md)). A page with a game in progress stays as it is when a link opens in its tab.
    - **A game that the page cannot make** goes back to the settings card, which says "The page has an error. Start a
      new game." (`UNMADE_LINES` in the practice package), and the error goes in one report. The game has no Abort:
      the page has no game to show. The cause is most often a kept game that the site's code cannot read. The page
      resumes the kept game at each load, so a new load fails again on it. A new game replaces the kept game.
      A kept game with moves goes into Your games first, when the site can still read it. When it cannot, the card
      says so before a new game replaces the game (item 9).
    - **The threads:** 16 search threads on the GPU, and two for each CPU worker. They are the most that a move
      uses. KataGo's play settings give each thread at least 8 of a move's new playouts (`minPlayoutsPerThread`,
      KataGo's default for GTP). So a move with N new playouts searches with T threads: N / 8, rounded down, at least
      one and at most the form's threads. A move with fewer than 16 new playouts searches with one thread. No config
      of ours sets the value. So each engine update checks it: `npm run engine` starts each practice module of the
      lock in Node, and stops when one gives another value (`packages/engine/src/practice-check.ts`).
    - **The CPU form is checked at each engine update:** the lock takes the threaded bot, the practice evaluator and
      the evaluator's two libraries as separate files, and the networks' sizes by hand. A bot and an evaluator that do
      not compute the same network trap, or play other moves with no message. So `npm run engine` plays the CPU form
      in Node, on the CPU only. The threaded bot has two search threads on one evaluator worker, with the manifest's
      sizes. It plays against the one-thread bot, which runs the network in its own module. Both bots play 6 moves at
      1 visit with the same seed, from the standard start and then from a set-up start (the position after those
      moves). The step stops when a move differs or is not legal (`checkThreadedBot` in `practice-check.ts`). From 4
      visits the two bots part at some moves with the right files, so the check plays 1 visit. With the other game's
      sizes, the check stops at the first move on both sites. At 1 visit the bot sends the evaluator one position at a
      time, so its moves miss a size that moves each later position of a batch, such as one policy channel too many.
      So the evaluator also evaluates the bot's first batch again with each position twice, and the step stops when
      the two copies give other outputs (`checkingRows`).
    - **The visits that a move completes:** a thread checks the completed playouts against the setting before it
      starts a playout, and the playouts in flight then finish. So from a new tree, a move at a setting of N
      completes at most N + T - 1 visits. Below 16 visits it completes at most N, as the one-thread bot does. From 16
      visits, it completes less than an eighth more: at most 71 at 64 visits. A move that keeps a tree from the last
      search has fewer new playouts, and so fewer threads. The setting is KataGo's `maxVisits`, and the record and the
      board name it so ("64 visits").
    - **Fewer visits when far ahead:** on every form, KataGo's play settings scale the setting down to as little as
      0.4 once the bot's last three searches each gave a win-loss value above 0.95 (`searchFactorWhenWinning`, the
      engine repository's v2 design 18).
15. **A game with a komi, after Practice:** the record's `Komi` tag is the game's komi wherever a record goes. A
    record with no tag has komi 0, so every record before the setting reads as it did.
    - **The readers:** the review, the import (a pasted record, a partner's link, a review file, a shared review), Your
      games and the Analysis board read the tag. A `Komi` tag that is not a number of whole or half points is an
      error in the record, as a wrong turn number is: no reader takes the game at a komi that it did not read.
    - **Each game's limit:** a komi beyond what the game's engine takes is an error in the record too, and its message
      names the limit. Enclosure's engine takes up to 5,052 points either way, its score target cap (the engine
      repository's `Rules::MAX_USER_KOMI`). Blueprints' engine takes up to 90,980 points (its board's area and KataGo's
      margin, at its score scale). The engine repository's design 04 gives the tag no limit. Without the site's check, a
      practice module refuses a larger komi with its own message. Each game's analysis module (Enclosure's and
      Blueprints') searches at it with no error, but its numbers there mean nothing. The card's range stays ±3,000 (item
      2). A board's link and an analysis file beyond the limit do not open either. Their message is the record's, and
      the file's results do not go to the store. A board kept in the browser beyond the limit (kept from a link before
      the link's check) does not open. A new board opens in its place, with the record's message as a notice. Cyanotype
      does the same for a kept board that it cannot open (design 33). A board brought (a link, an analysis file, New or
      the Import) takes the kept board's place at once. The notice then does not say that a new board is here: "The
      Analysis board cannot open your own analysis: its komi "6000" must be from -5,052 to 5,052." Each Notation
      page's Komi row states the limit.
    - **The number of digits:** a `Komi` tag's number can have any number of digits. Beyond the limit it gets the
      limit's message, however long it is, and zeros before it do not change it (`000005` is 5). No game takes a komi
      beyond 99,999.5 either way, also where the game gives no limit (Mistak, for a size that its network does not
      learn). An analysis file with a komi beyond 99,999.5 gets the message of a file that the site cannot read.
    - **Past the network's trained range,** a notice: each game's network learns komi only out to ±3,000 points ("The
      komi's range, ±3,000 points"), and the limit is past that range. A record's komi between the range and the limit
      opens as before, because the komi is a fact of the game. The review and the Analysis board then show a notice at
      the top of the side panel (in the review's three columns, the summary column, design 6): "This game has a komi of
      5,000. The engine learned komi only from -3,000 to 3,000. At this komi, the engine's numbers can be very
      incorrect." Cyanotype's text has "points" after its numbers, and so has its text of the limit above. A komi at the
      range's end (3,000 either way) has no notice. The card's range is the same, so no practice game has a notice. The
      notice's text and each game's range are in `packages/analysis/src/trainedKomi.ts` (design 29, item 11). Each
      site's view gives its game's range to the shared review (`trainedKomi`). Past the range, Blueprints' lead still
      follows the komi out to 10,000 points, but its search spreads its visits over many moves. At 30,000 the lead is
      2.8 times the komi (`docs/decisions/product.md`, "A komi past the network's trained range"). No measurement says
      where the numbers start to mislead a player, so the notice uses the range that the networks learned.
    - **The limit is a copy:** each site's record copies its engine's cap. A release that moves the cap would make
      the site refuse a komi that the engine takes, or pass one that it refuses. So each engine update checks it.
      `npm run engine` sends each practice module GTP's `komi` at the site's limit either way, and at half a point
      past it. KataGo's `komi` refuses a komi past the cap with "unacceptable komi". The step stops when the module
      refuses the limit, or does not give that refusal half a point past it.
    - **The game's id** in Your games covers its komi with its start and its moves: the same moves at another komi
      are another game, with its own review.
    - **The review searches at the record's komi,** as KataGo's analysis takes a query's komi: each search's query
      has the field `komi` (the engine repository's design 04), so the win chance, the lead and the quality labels
      are the engine's at that komi. The game's end counts the komi too: its value is the result with the komi, and
      the players' points include their starting points, as in Practice.
    - **The stored results' keys hold a nonzero komi** (`komi=300` before the moves, after a set-up start's mark), as
      the engine's own cache keeps evaluations at another komi apart. A review at a komi never reads a result stored
      at 0, nor the reverse. A game at komi 0 keeps the keys that it had.
    - **Nothing from the opening book at a komi but the Book tab.** The opening book (design 32) is the engine's search
      at komi 0: its values, its position symbols and its book moves are true at komi 0 only. At another komi the
      game is a different game from the first move. The fixture game kept with the player Blue 400 points ahead shows
      it: at the start the engine gives Blue 99.3% (50.4% at komi 0), and the book still said "Blue is slightly
      better" at its end. So the review of a game at a komi takes nothing from the book:
      - No book values. The review searches the book's positions as any other.
      - No Opening section in the Report. It does not say where the game left the book, nor give the book's verdict.
        It has no trap row.
      - No book marks in the move list. A book move is a move that the book's search at komi 0 lists.
      - No display setting "Book moves". The setting shows only where the game has a book opening, so that it never
        shows where no book mark can show: a site with no book, a book that did not load, the board, a komi.
      The Book tab stays, for the player who wants the book's moves. Under its title row, one line says that the book
      moves and their values are the engine's at komi 0. At komi 0 the review takes the book as before.
    - **The exports keep the tag,** and each one opens back at the komi (design 13). The review file holds the record
      and the results at its komi. A result at another komi does not belong in it: a start at a komi is no move from
      the start at komi 0. The shared review holds the record's tags, and the annotated record writes them. Both sites'
      game ids cover the komi. The Analysis board keeps a board's komi with the board, in its link (the `Komi` tag, as
      a record has it) and in its analysis file (the board's `komi`, whole or half points). Its Play button opens
      Practice with the moves, and the card's komi applies (item 2).
    - **Openings is the book at komi 0** (design 32). A record brought there with a komi opens its line, and one line
      says that the book is at komi 0 and that Openings does not use the record's komi. "Study in Openings" from a
      game at a komi brings its komi with its moves, so the same line shows. From the start it brings no record, and no
      komi. The book stays at komi 0 there.
    - **Cyanotype's Analysis board takes no komi yet** (design 33, a gap from Hedge School). Its analysis searches at
      komi 0, so it would search a board at a komi at komi 0. It refuses a record, a link or an analysis file with a
      komi, and says why. A record goes to the review instead, which searches at its komi.

## Why

- **The bot plays as HedgeFund plays:** the GTP engine with its play settings, not the analysis module's `chooseMove`,
  whose root noise and new tree for each query are not the bot's play (request 15).
- **8,192 visits at the most:** a search's time grows about in line with its visits. From the speeds above, a move at
  8,192 visits takes about 10 s on the GPU, 27 s on 4 CPU workers and 1.3 minutes on one thread. A game of 48 bot
  moves then takes about 8 minutes, 21 minutes and an hour. In a browser on a loaded machine, on 4 CPU workers, a move
  searched from no tree took 39 s with HedgeFund 0.1 Lite and 2.3 minutes with HedgeFund 0.1. The second edge of the
  bot's turn took less than a second (decisions/product.md, "Practice: up to 8,192 visits, and any number").
- **Any number of visits, and the doubling at or below it on the slider:** a player can set a number between two
  doublings. The slider never shows more visits than the bot searches. It shows the doubling by which the levels can
  group the game.
- **The threaded bot at every setting:** it keeps to its setting below 16 visits. From 16 visits it passes the
  setting by less than an eighth (item 14). By ratio, that is about a sixth of the slider's step, a doubling. The cap
  on its threads is KataGo's own (decisions/product.md, "Practice: the threaded bot's visits at each setting", with
  the measurement).
- **Settings named for what they are,** until levels rest on results. A level guessed now could be far off, and a
  player could not tell.
- **Fixed settings make a record that one line describes,** and games by setting that the levels can later count.
- **Kept games lose no work:** a game without a clock is easy to lose to a closed tab, and an unfinished game can
  still teach in its review.
- **Lichess's choices** for the card, the side, the takeback, the lack of evaluation and the game's place in the
  history, where nothing in Enclosure argues for another way. Abort at any time is the one departure (item 8).
- **The review's layout and parts** (the players' row, the display settings): one look across the site, and less to
  keep.
- **The komi as one setting:** the engine repository's handicap design (its `docs/design/05-handicap.md`) keeps komi as
  the finest step of a handicap, and the engine reads it now. Its extra edges and starting structures wait for its
  handicap lab, which measures what each is worth. Presets or levels now would be guesses of what a step is worth.
- **The komi's range, ±3,000 points,** from what the network reads and what games need (the engine repository's
  `games/enclosure/docs/decisions/komi.md`):
  - Self-play trains komi out to ±3,000 points: 10% of its games draw a komi with a spread of 1,000 points.
  - The lead is the even komi up to 500 points. Above 500 points the network reads a komi short before the game's last
    30 edges: with a lead of 1,000 to 5,000 points given as komi, the side ahead still wins 95% (the reading at row
    18.03M). Its expected margin reads 90 to 105% of a komi of ±500, 95 to 99% of ±1,000 and 96 to 101% of ±2,500.
  - Games against the bots need more than 500 points: on meaf.us, the margins of our bots against people had a median
    of 773 points and a 90th percentile of 2,546 ("Komi: our answers on the design").
  - So the range keeps the larger komis that a player can need, and the bot plays them with a short reading: when it
    gives a komi above 500 points, it takes itself to be further ahead than it is early in the game. The game's
    result always counts the komi in full: the rules add it.
- **Steps of 50 points on the slider,** the site's own: a unit square enclosed early is worth about 61 points over a
  game (the handicap design), so a step is about the smallest gain a player can picture. The box takes any whole
  number for a finer komi.
- **The komi from the player's side,** a departure from KaTrain and OGS: they set the komi for White, Go's second
  player, as Go's komi pays White for Black's first move. Enclosure's fair komi is about 0 (Blue's mean margin in
  self-play is +2.6 ± 8.2 points), so a komi here is a head start for one side, and a player chooses whom it favours.
  The record keeps the engine's form, Red's komi, as KataGo's GTP and analysis take it.
- **Whole points,** against Go's half points (its usual komi is 6.5 or 7.5): KataGo takes a whole or a half
  point (`Rules::komiIsIntOrHalfInt`, in its `komi` command and the rules it reads). A half point keeps Go's games from
  ending level because Go's scores are whole. Enclosure's are not, so a half point would add a digit and change
  nothing.
- **The same range and step for Blueprints** (Cyanotype, design 33), from the engine repository's
  `games/blueprints/README.md`, "Komi": StampDuty's run gives every self-play game a komi, out to ±3,000 points (5% of
  games at a spread of 1,000), and the sweep of bpj2's network (`games/blueprints/docs/decisions/port.md`, 2026-10-26)
  found its win chance rising with the komi in each of 178 positions from −3,000 to +3,000, its expected margin moving
  0.8 to 1.25 times the komi. People's margins in Blueprints are of the same size as Enclosure's: a median of 409
  points and a 90th percentile of 2,060. Blueprints' scores are whole points, so a half point there would rule out a
  draw, which the real game has (12 of the site's 737 finished games). Whole points keep draws as at komi 0. The
  network that Cyanotype ships has no komi sweep of its own yet (abscls-49tz, put off with Blueprints' engine work).

## Alternatives

- **Named levels now** (Beginner to Strong): easier for a newcomer, but guessed. They wait for the visit ladder.
- **One strength slider** (visits alone): simpler, with the network and the variety fixed. The three settings cost
  little more, and a player who knows the engine wants them.
- **Visits by doublings only** (1 to 1,024 at first): each game at one of a few settings, which the levels count with
  no grouping. But a player cannot set a number between two doublings, and the levels can group the typed numbers.
- **A higher top,** such as 131,072 (2^17): about 7 minutes a move on 4 CPU workers and 6 hours a game, from the
  speeds above. Too slow for a game in one sitting, and not measured in a browser.
- **The one-thread bot at every setting:** it never passes its setting. But it evaluates the network one position at
  a time, so it is slower (the speeds above).
- **A search that counts its playouts in flight against `maxVisits`:** no form would pass its setting. But it departs
  from KataGo, which lets its threads pass `maxVisits` so, and it is the engine repository's work.
- **The engine settings' box** (design 09): a number outside the range becomes the range's nearest end, with no
  message. But the bot then plays a whole game at visits that the player did not type.
- **Settings that change during the game:** more freedom, but a record that needs a note at each change, and games
  that the levels' data cannot use.
- **Several games in progress,** as Lichess's correspondence games: more to build, for a use nobody asked for.
- **The analysis module's `chooseMove`:** no new download, but not HedgeFund's play.
- **The komi in the engine's form on the card** (Red's points, as KataGo's and OGS's komi is White's): one number,
  the record's. But the side can be Random, and a player thinks of a head start for themselves or for the bot.
- **The komi apart from the points** ("+300" beside Red's points, the rules' points alone): the rules' own numbers.
  But the engine counts the komi as a starting score, and the bar and the lead then read differently from the result.
- **A range of ±500 points,** where the network reads a komi in full: too small a head start for most players against
  HedgeFund.

## Consequences

- **The download:** the practice bot's module, about 1.4 MB, and for the CPU workers the evaluator, about 0.6 MB.
  The networks and the GPU's graph are the review's own files, which the browser keeps.
- **The levels need data:** the engine repository's visit ladder on the module, then games by setting.
- **The levels group typed numbers:** a game can have any number of visits from 1 to 8,192. The visit ladder and the
  games by setting must group them, by the doubling at or below them for example.
- **A setting of 16 visits or more searches a little more on the threaded bot:** less than an eighth more visits a
  move than on the one-thread bot (item 14). The games by setting mix the two forms, unless the levels count them
  apart: the analytics give each game's form (`bot_form`, design 17).
- **The site's own temperatures** (Medium and High) are a guess until games show what they do.
- **A game with a komi is not an even game:** the levels must count its komi, or leave it out. The stored game holds
  it (design 25).
- **Results at a komi are their own:** a review at a komi searches every position again, though the same moves at 0
  were reviewed. It takes nothing from the opening book but the Book tab.

## Where it is

- **The page:** `src/routes/practice/+page.svelte`: the card, then the game: the players' row, the board, the move
  list, the steps, Abort, Resign and the display settings.
- **The review's parts it shares:** the players' row (`packages/review/src/PlayerRow.svelte`, `PlayerCard.svelte`),
  the win bar and gauge (`packages/review/src/ShareBar.svelte`), the move list's look
  (`packages/review/src/moveList.ts`, and Enclosure's width of a move, `MOVE_TEXT` in `src/lib/review/enclosure.ts`),
  the controls' icons (`packages/site/src/Icon.svelte`), and the settings' rows and the sound settings
  (`packages/site/src/SettingChoice.svelte`, `SettingToggle.svelte` and `SoundSettings.svelte`).
- **The game:** the flow that both sites share in `packages/practice/src/game.svelte.ts` (`PracticeGame`: the turns,
  the bot's time, the takeback, Abort and Resign, with its tests on a game of words), and Enclosure's game in
  `src/lib/practice/game.svelte.ts`, which extends it: the moves to the bot and to the rules worker, each move's time,
  the end and the save into Your games.
- **The page's flow:** `packages/practice/src/page.svelte.ts` (`PracticePage`), for both sites: the card or the game,
  the engine's start, the check of a start brought, a new game, the steps and their keys, the bot's thinking time, the
  question on a start brought, the player's notes, the game's events, and the order of what the status line tells
  (`line`: a game that stopped says why first, then the bot's start, the game's end and whose move it is. Each site
  gives the words). `PracticeActions.svelte` (Take back, Abort and Resign in the step bar) and `ConfirmEnd.svelte`
  (the question before Abort or Resign, with each site's words). The page gives the site's parts: its game, its
  storage (the choices and the kept game), its networks' names for the events, its engine settings, its analytics, and
  what a game's end sends (design 25). The page's event parameters are the package's (`practiceEvents.ts`).
- **The bot,** in `@abstractclass/practice` (design 29), for both sites: `packages/practice/src/botForms.ts` (the
  form to start, with a fall back to the next, and where each form runs for the line under the board) and
  `botFormsWorker.ts` (the threaded bot's evaluators in the bot's worker, with ONNX Runtime set up as the GPU worker
  sets it up, `packages/engine/src/ort.ts`, and the network's sizes of the manifest), `bot.ts` (the bot in one form,
  sent GTP commands one at a time), `botWorker.ts` (the bot in its worker, `serveBot`) and `botMessages.ts`. The page
  gives the game's name in the bot's commands (`enclosure`).
- **The pure parts:** the shared part in `packages/practice/src/practice.ts` (`@abstractclass/practice`, design 29): the
  visits and the variety, the choices and the kept game under each site's key, the GTP commands with each site's
  half-life, the takeback's reach, the results and the outcome, and the way in from a position (`practiceHref`, the
  card's line `broughtLine`, the new game `newPractice`, and its `practice_from`, `practiceFrom`). Hedge School's part
  in `src/lib/practice/hedgefund.ts`: its keys in the browser's local storage, its networks, the bot's half-life, the
  turns after a set-up start and the record. The keys are the kept game `hedge-school:practice-game:1`, a side copy of
  each other tab's game `hedge-school:practice-game:1:side:` and its id (item 9), and the choices
  `hedge-school:practice-choices:1`. Tests: `practice.test.ts` here, and the package's own on a game of words. The
  score's display settings are kept under `hedge-school:practice-display:2` (`scoreStore` in
  `packages/practice/src/practice.ts`, which Cyanotype's Practice shares).
- **The card and the frame:** `packages/practice/src/PracticeCard.svelte` (the settings card) and `PracticeFrame.svelte`
  (the game's layout: the row, the square board, the side column and the step bar), which Cyanotype's practice shares
  (design 33). The row's room: `stripRoom` (`packages/review/src/PlayerCard.svelte`), `fitStrip`
  (`packages/review/src/fitStrip.ts`), and their browser test `tests/practice-one-layout.spec.ts`. The points bar and
  its settings: `PointsBar.svelte` (the bar in the row, or upright beside the board), `ScoreSettings.svelte` (the group
  Score of the display settings) and `scoreDisplay.svelte.ts` (the settings as the page's state: kept at each change,
  and each change counted). The page gives their content. `PlayersSkeleton.svelte`: the row above the board while the
  bot starts. `PracticeMoves.svelte`: the move list's frame, which keeps the position shown in view, and its skeleton
  while the bot starts. The page gives the list's rows, and a game whose notation gives one number to two turns makes
  them with the review's helper (`numberedRows` in `packages/analysis/src/model.ts`). `PracticeNotice.svelte`: the lines
  on a start or a game, on the card or beside the game (the browser did not keep the last game, the page could not make
  the last game, set it aside or save its end, a start refused, a game aborted, the next game's start, a kept game whose
  network the site no longer has). The card says first that this tab alone holds the last game, when it does
  (`TabOnlyLine.svelte`, from `@abstractclass/review`). `PracticeSettings.svelte` and `moveSounds.svelte.ts`: the panel
  of the display settings, and the settings that Practice shares with the review, with the sound of a move.
  `GameEnd.svelte`: the buttons after a game's end, the line of a game that this tab alone holds, after a refusal or a
  fault, and the line of a save that failed in the site's own code. `NotKeptLine.svelte`: the error line of a fault,
  which both show above the tab's line. Each site's game keeps its end in Your games through the practice's game
  (`save`, with the site's `keepGame`), which tells the page the game's id (`onKept`: the page reads whether this
  tab alone holds it, `tabOnly`) or why the browser did not keep it (`NotKept`). The page keeps either until the next
  game (`tabOnly`, `notKept`), and a game set aside tells it too. Each goes earlier when the browser keeps its game
  after all: a side copy of another game with the same start, moves and komi is the same game in Your games. The links
  of the game's end load the next page in a browser that keeps the site's data. In a tab that holds games alone, the
  router opens them, so that the tab keeps them (`@abstractclass/site/tabPage.svelte.ts`). Practice's own end
  (`onDestroy`) ends its rules worker and its bot, as a load of the page did. The frame and the move list go to one
  column by the review's query (`ONE_COLUMN`, the `one-column-layout` variant in `packages/review/src/review.css`).
  `ReplaceGame.svelte`: the question when a start comes while a game is in progress, with each site's words.
- **What a game of another kind gives,** each an option whose default is Hedge School's behavior. A game with several
  board sizes or its own komi gives one object, `PracticeRules` (`practice.ts`): its sizes, and the komi's rule at a
  start (`KomiRule`: the largest komi, its grain and its step, whose points it is, and its words). The site gives it to
  the stores of the choices and of the kept game (`choicesStore`, `keptStore`). The page reads it from the kept game's
  store (`gameRules`), for the new game, the check of its start, the line on a start brought, the buttons after the end
  and the komi's rule that the site gives to the card (`komiRule`, at the next game's start). The start's address
  (`practiceHref`) and the komi's line (`komiLine`) take it as an argument. A size's empty board is then a standard
  start: the address names the size (`size=`), and the check of a set-up start does not run on it. A game's own result
  decides the player's outcome (`practiceOutcome`). The card takes the size's setting as a snippet, the komi's rule and
  the sides' names. When the size changes, the card drops the text typed in the komi's box, so that the box shows the
  komi that the game gets. The points bar takes its names, its unit and its numbers' form (`ScoreWords`). The events
  take the board's size (`board_size`). Cyanotype gives none of these. Hedge School gives words alone, which name no
  points: its komi's rule (`PRACTICE_RULES` in `src/lib/practice/hedgefund.ts`) and the bar's words. Mistak gives them
  all (design 34, "Practice against Takumi").
- **The files:** the release's practice files in `engine.lock.json`, which `npm run engine` (`scripts/engine.mjs`)
  puts in `static/engine/`: the libraries in the folder that the lock gives them (`dir`), and the bot's two modules
  and its evaluator each in a folder of its own.
- **The ways in:** the header, the sitemap, and the Analysis board's Play button (`src/routes/analysis/+page.svelte`).
- **The komi:** its range, the choice, the kept game's field, the turn between the player's side and Red's
  (`komiSide`), its words (`komiHelp`, `komiLine`) and the GTP command in `packages/practice/src/practice.ts`, its
  control in `PracticeCard.svelte`. The scores with it: `withKomi` (`packages/analysis/src/game.ts`), in the practice
  game and in `GameAnalysis`. The tag: `komiOf`, `startTags` and `withTags` (`packages/record/src/record.ts`). The
  reader checks the tag and gives the record's `komi`. The review: `GameAnalysis`'s option `komi`
  (`packages/analysis/src/analysis.svelte.ts`: the searches' queries, the keys, the positions, no book), and the keys'
  word `komi=K` (`keyMoves`, `lineKeyMoves`, `snapshotPositions` and `parentKeyMoves` in
  `packages/analysis/src/cache.ts`). The opening book at a komi: the review's view asks the book's parts for the
  game's opening only where the analysis takes the book (`packages/review/src/ReviewView.svelte`, `takesBook`). The
  game's `book.opening` is `reviewOpening` (`src/lib/book/game.ts`). The view gives the game's komi to `book.place`.
  `giveBook` (`src/lib/book/reviewBook.ts`) gives no values and opens no part of the book at a komi. The annotated
  record from Your games makes no book at a komi (`src/lib/review/exportText.ts`). The Book tab's line is in
  `src/lib/book/ReviewBookTable.svelte` (`BookPlace`'s `komi`). Openings' line on a record's komi is in
  `src/routes/openings/+page.svelte`, and "Study in Openings" gives
  the komi in `src/lib/book/place.svelte.ts` (`study`). Each game's limit is its record's `MAX_RECORD_KOMI`
  (`src/lib/game/record.ts`, Cyanotype's `apps/cyanotype/src/lib/game/record.ts`), the shared reader's `maxKomi`.
  A board's link and an analysis file take it too (`readBoardLink` in `packages/analysis/src/boardLink.ts`,
  `readAnalysisFile` in `files.ts`), and so does the Analysis board's kept board (`keptKomiProblem` in `kept.ts`,
  in `chooseBoard` of `src/routes/analysis/+page.svelte`). Their words are the record's (`komiLimitProblem` in
  `packages/record/src/record.ts`). Each of the three sites takes the kept board's notice from `openingNotice` in
  `kept.ts`. The Notation page's Komi row states the limit. The engine step checks the limit
  against each practice module's GTP `komi` (`checkKomiCap` in `packages/engine/src/practice-check.ts`). Each site
  gives the step its limit (its `scripts/engine.mjs`). A game whose bot refuses a komi in words of its own, or whose
  rules name the first player by another word than `b`, gives the step these words too (`GameWords`). The analysis
  modules share the practice modules' cap, because the step takes every engine module of the lock from one engine
  commit (design 03, "The engine's artifacts"). A site with no practice modules has no cap checked, and the step says
  so. The komi is in the game's id (`src/lib/game/store.ts`, `gameId`, and Cyanotype's
  `apps/cyanotype/src/lib/game/store.ts`, with `komiPrefix`), in the keys of the review file and of the removal of
  earlier results (`reviewFile.ts` and `earlierResults.ts`, with `positionKeys` in `packages/analysis/src/kept.ts`, and
  the results that belong in a file, `packages/analysis/src/files.ts`), and in the Analysis board's link and file
  (`packages/analysis/src/boardLink.ts`, `files.ts` and `kept.ts`). Whether an analysis takes the book is
  `GameAnalysis.takesBook`. Cyanotype's board refuses a komi in `apps/cyanotype/src/lib/game/board.ts` (`refuseKomi`),
  also for a kept board (its `apps/cyanotype/src/routes/analysis/+page.svelte`), and its practice game's result at a
  komi is `endResult` (`apps/cyanotype/src/lib/practice/stampduty.ts`). Tests: the packages' `record.test.ts`,
  `practice.test.ts`, `analysis.test.ts` ("a review at a komi …", "a komi game's end and labels follow the komi"),
  `share.test.ts` ("a board's link keeps its komi …") and `files.test.ts` ("a komi's start does not belong to a game at
  komi 0", the analysis file at a komi). Here: `practice.test.ts`, `stored.test.ts`, `store.test.ts`,
  `reviewFile.test.ts`, `analysisFile.test.ts`, `board.test.ts`, the book's `game.test.ts` ("the review of a game at a
  komi takes nothing from the book …") and `reviewBook.test.ts`. Cyanotype's: `store.test.ts`, `import.test.ts`,
  `board.test.ts`, `analysisFile.test.ts`, `stampduty.engine.test.ts` (the result at a game's end) and
  `stampduty.test.ts` (the result takes the rule for a draw at every komi). In the browser:
  `tests/practice-komi.spec.ts` (the card, a game at a komi, its review, the opening book at a komi, also in a reviewed
  game whose moves have their labels, and the Analysis board's record and analysis file out and back in),
  `tests/openings.spec.ts` (a record with a komi) and Cyanotype's in `tests/cyanotype-practice.spec.ts`.

## Log entries

- [decisions/product.md](../decisions/product.md): "Practice designed" (2026-10-14).
- [decisions/product.md](../decisions/product.md): "Practice built" (2026-10-14).
- [decisions/product.md](../decisions/product.md): "Practice: up to 8,192 visits, and any number" (2026-10-17).
- [decisions/product.md](../decisions/product.md): "Practice: the threaded bot's visits at each setting"
  (2026-11-07).
- [requests/15-practice-bot.md](../requests/15-practice-bot.md): the bot, as the engine repository delivered it.
- [requests/20-practice-set-up-start.md](../requests/20-practice-set-up-start.md): the bot from a set-up start.
- [decisions/product.md](../decisions/product.md): "Practice: the komi, a fourth setting" (2026-11-06).
- [requests/27-komi-tag.md](../requests/27-komi-tag.md): the record's `Komi` tag, for the engine repository's design
  04.
- [decisions/product.md](../decisions/product.md): "The komi's follow-ups: shared helpers, Study in Openings, each
  game's limit" (2026-11-07).
- [decisions/product.md](../decisions/product.md): "Practice's shared parts for a game with sizes, its own result and a
  half-unit komi" (2026-12-11).
