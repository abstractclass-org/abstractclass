# The threat

**Status:** in force, built. **Decided:** 2026-10-21, from Lichess's "Show threat". **Changed:** 2026-10-21: its
numbers in warning triangles, and its size from two searches with the same settings.

## Context

A player who does not see the enemy's next close or cut loses the most. A quality label says what a move cost, and
the engine's line shows a better move. Neither shows what the enemy threatens now.

Lichess's engine box has a switch, "Show threat", with the key x (`ui/analyse/src/keyboard.ts`, `ui/lib/src/ceval`).
With the switch on, the engine searches the position as if the side to move passed, and the box shows that position's
evaluation and the enemy's best line, drawn in red on the board.

Enclosure has a pass: a timeout pass forfeits the rest of a turn (the engine repository's
[docs/design/04-notation-and-protocol.md](https://github.com/abstractclass-org/engines/blob/main/docs/design/04-notation-and-protocol.md),
"The moves list"). So the engine can search the position after a pass, and the protocol needs nothing new. A pass
ends the turn as usual: the edges placed earlier in the turn stay invincible during the enemy's next turn
(`end_turn` in KataGame's `cpp/game/enclosure/engine.h`), and the passer still scores its regions at the turn's end. At
a turn's start the pass places nothing, so nothing of the passer's is invincible. That is what "do nothing more" means.

## Decision

1. **A switch in the engine header** (design 09), before the gear, and the key x, as on Lichess. It holds for the
   visit only, as Lichess's does. The display menu's Keyboard section and the list of keys ("?") name the key. x was
   one of the keys for the line beside this one (design 07): that line keeps Shift+↑ and Shift+↓, comma and period,
   and c goes with x.
2. **The search:** the position after a pass by the side to move (`askThreat` in
   `packages/analysis/src/analysis.svelte.ts`). At a turn's start the pass forfeits the whole turn, and the threat is
   the enemy's whole next turn, two edges. In a turn's middle the pass forfeits the turn's second edge.
   - It is searched as the position on screen is: to the Depth's visits, within the time limit (design 09), in slices
     whose results show as they come. A change of the Depth or the limit searches it again, unless its result is
     already that deep.
   - Its priority is below the position on screen's and the area map's short searches, and above the player's
     evaluations and the review's stages. In slices, so the pool stops it for the search of the player's own position
     when no worker is free, and runs it again later.
   - It follows the rules of the review's other searches. A stored result as deep is read and not searched again. The
     store keeps it as it keeps a result one move from the game (design 20, item 8): the site's own results always,
     and an earlier engine's while a review snapshot reads the position before the pass. A review file takes it with the
     results one move from the game's positions (design 13).
   - Where the pass ends the game (the game's last edges), there is no threat. The rules say so before any search.
   - A game with no pass gives the positions where its engine refuses the position after one (`Game.noPass`): there is
     no threat, and the site asks neither the rules nor a search. The switch's title and the header's note say why.
     Tak's are the first two plies and the end of a game (design 34, "Where it is").
   - The engine off stops the search, and its result so far stays. The engine on searches it again. The same position,
     asked for again, keeps the searches that run.
   - **A review snapshot** (design 20) searches nothing. It reads the threat from the store, with the search and the
     network file of its results, at the depths that a review snapshot reads. The rules give the position after the
     pass, as they give a review snapshot's other positions: the threat's line shows, and where the pass ends the game,
     there is no threat. Where the store has no threat, the header says "No threat saved: review snapshots do no
     searches", and the switch's note says that a review snapshot shows only a threat that was saved.
3. **The header, with the switch on,** shows the threat's search, as Lichess's engine box shows its threat's:
   - The first line's bar and visits are the threat's search.
   - The second line gives the values after the pass: "If Blue passes: margin Red +363 ± 182 · lead Red +349".
   - The third line, in the place of the position's difficulty (design 14), gives the threat's size: "Threat to Blue:
     −6.6% · −168.7". Its note names the enemy edges. While there is no size, the line says why: the search
     waits for the engine or runs, the size's searches run ("Threat size: searching"), the engine is off, the game
     ends, or a review snapshot has no threat saved.
4. **The threat's size is the engine's own estimate:** what passing costs by the engine's evaluation. The position's
   value less the value after the pass, from the player's side, in the units of a move's loss (design 10): win chance
   and the lead, written as a note writes a loss (`costText`). It is not the area that the threat's first
   turn closes. A turn's close or cut is never the real gain or loss: the rest of the game decides (design 30, "Why").
   So there is no caption about the regions that it closes.
   - **Two searches with the same settings** (`sizeResultAt` and `threatCost`): the threat's value and the position's
     value both come from a search to the Depth's visits within its time limit. For each of the two positions, that is
     its own result where its visits are the Depth's. Else it is the result of the search with these settings: the
     position on screen's (focus), the threat's own, or a search that the size asks for. The tree keeps a position's
     deepest result, so the results of these searches are kept apart for the size (`sizeResults`): a search that the
     time limit stops short of a deeper result still gives the size its own result.
   - A position's own result can be deeper than the Depth: a review deeper than the Depth, an older review's results
     at twice its depth (design 16), or an earlier, deeper Depth. Then the store's result at the Depth's visits
     serves. Else that position is searched with the threat's settings too, as a part of the threat's work
     (`askSizeResult`): in slices, just below the threat's priority, so that the threat's line shows first, and its
     result is stored at its visits. It starts only once the rules have said that the pass does not end the game. Each
     position keeps its deeper result for everything else: the position's labels, its candidates and the header's
     values with the threat off, and the threat's line and its values after the pass.
   - A part of a search counts only while the search runs. With the engine off, no size shows from a part of a search,
     and the line says that the engine is off.
   - **A review snapshot** compares the stored threat with the position's stored result of the same visits. The removal
     of an earlier engine's results keeps that result with the threat (design 20, item 8). Where the store has none, the
     header says "No threat size saved: review snapshots do no searches".
   - The second line (the values after the pass) and the board do not change: they are the threat's search alone.
5. **The threat is a line on the board,** drawn as the engine's lines are (design 07, item 1): numbered edges, the edges
   that they cut, the regions that they close, Animated or Static. It is the first choice's line after the pass, as
   far as the search trusts it (25 visits through each edge), and only the enemy's turn, so all of it is in the
   enemy's colour. While it shows, the other candidates leave the board. A candidate pointed at or pinned shows
   its own line in its place, with its circles, and a preview shows over both. The players' tags show the areas after
   its last drawn edge.
   - **Its numbers are in warning triangles,** in the enemy's colour, with the board's border round them, as a
     line's circles have (`lineShape` in `src/lib/board/Board.svelte`). The edges stay a line's edges (dashed, in the
     enemy's colour), and the cuts and the regions stay as they are. The triangle points up, its corners rounded,
     and its number stands at its centre (the centre of its inscribed circle). The inscribed circle's radius is 0.27
     of the lattice's step, near a line's circle of 0.3, and the number has a circle's size, so that it reads as well
     at every width. No other mark of the board is a triangle. Two numbers whose midpoints are 0.5 apart or less move
     apart along their edges, as two circles on one midpoint do (design 07, item 1): the lower triangle's corner would
     reach the middle of the number above it. The image of a line (design 07, item 17) and every other line keep their
     circles.
6. **The area map follows it** as it follows any line (design 30, item 5): the map of the position after its last
   drawn edge, and "Maps of the threat: 1 of 2" while they come. Its step 0 is the position after the pass, whose map
   is the threat's search's. In After vs before, the map compares the position before the pass with the step shown,
   for the player who passes: it shows where the forecast falls if the player passes. The legend names the two: "After
   edge 2 of the threat vs before the pass".
7. **The review and the Analysis board** both have it: the view is the same (design 21).

## Why

- **Lichess's way.** The question "what does my enemy threaten?" is the threat's, and Lichess answers it with one
  search of a pass. KaTrain and Lizzie have no threat. A threat comes from a full search, and the engine needs nothing
  new.
- **The engine's own estimate for its size.** The area map's captions of a turn's close or cut were left out: a turn's
  immediate gain is exact and misleading (design 30, "Why"). The difference of two searches measures what the
  pass costs over the rest of the game, as a move's loss does.
- **A line, not a caption.** The board already draws a line's cuts and regions, and the area map already follows a
  line. The threat reads as the engine's lines read.
- **A warning triangle, not Lichess's colour.** Lichess draws its threat as a red arrow, a colour that no other arrow
  of its board has, so the threat reads as a threat. Red is a player's colour here, and a third colour would hide
  whose edges they are. A line drawn in the enemy's colour with circles reads as any engine line. So the colour
  still says whose edges they are, and the shape, the warning sign's, says "threat".
- **The enemy's turn only.** The threat is what the enemy does if the player does nothing. The edges after it
  are the player's answer, which the candidates already show.
- **Below the position's own search.** The player's own position comes first: its candidates are the player's choice.
  The threat waits for a free worker, or gives way in slices.
- **The Depth's visits, for both values.** A move's loss compares two searches of one budget (design 10), and so does
  the threat's size. A difference of two searches of different depths measures the depth too. In a reviewed game the
  position's deepest result can be 128 times the Depth's visits (32,768 against 256), and in a close game the two can
  differ by 40% of win chance: one position read 38.9% at 32,768 visits and 78.7% at 256, so a pass there cost 37.6%
  by the deeper result and 77.4% at equal depth ([decisions/product.md](../decisions/product.md), "The threat's size
  at equal depths").
- **A search of the position, not a shallower read of the deeper one.** A search keeps no tree between queries
  (design 09, "Alternatives"), and a deeper result does not hold its value at fewer visits. So the value at the
  threat's settings needs its own search, which then stays in the store.
- **Departures from Lichess.** Lichess's engine box gives the evaluation after the pass, and its best line goes on
  past the enemy's move. Three parts are the site's own:
  - The threat's size, what the pass costs (item 4). A player reads it as a move's loss.
  - The line cut to the enemy's turn (item 5). An Enclosure turn has two edges, and the edges after it are the
    player's answer.
  - The warning triangles in the place of Lichess's red arrow (item 5). Red is a player's colour here.

## Alternatives

- **The network's opponent-reply head** (taken out of abscls-jk1c): it guesses the reply after the player's own move,
  with no search. The threat is a full search.
- **A caption of the regions that the threat closes:** exact and misleading (Why).
- **The threat's line in the enemy's colour beyond the enemy's turn:** the line's later edges are the player's,
  in the player's colour, and they answer a different question.
- **The threat's candidates in the table** (Lichess lists its threat's lines): the table then lists the enemy's
  moves in the player's position, and the player must read which side each row is for. The table keeps the
  position's own candidates.
- **The label budget for the threat's search:** cheaper, but the threat's value would be shallower than the position
  on screen's, and the difference would measure the depth too.
- **The position's deepest result against the threat:** the size then mixes depths, and in a reviewed game it
  compares a search of 16,384 or 32,768 visits with one of the Depth's.
- **The threat searched as deep as the position's deepest result:** equal depths, but a search of 32,768 visits takes
  minutes for each position that the player looks at with the switch on.
- **The threat in a third colour** (Lichess's red arrow): the colour would no longer say whose edges they are, and
  red is a player's colour here.
- **The threat drawn as any line:** it reads as an engine line, not as a threat.
- **The switch kept between visits:** Lichess's is not kept. A threat costs a deep search at every position that the
  player looks at.

## Consequences

- With the switch on, each position that the player looks at costs a second search to the Depth, after its own. On a
  machine of one worker, the threat comes after the position's own search. Where the position's own result or the
  threat's is deeper than the Depth, as in a reviewed game or after the player lowers the Depth, it costs a search of
  that position at the Depth too. A search that reaches its visits is stored, so it runs the first time only. One that
  the time limit stops is kept for the visit alone, as the focus is.
- The threat's results are stored, as every result is. The store grows by one result for each position looked at with
  the switch on, and by one more where the size needs a search of its own.
- Self-play has no timeouts, so the network has seldom seen a position after a pass. The check on real games
  ([decisions/product.md](../decisions/product.md), "The threat on real games") measures whether it reads one well.

## Where it is

- `packages/analysis/src/analysis.svelte.ts`: `askThreat`, `threatAt`, `passedAt`, `describePass`, `threatState`,
  `readThreat` (a review snapshot's), `dropThreat`, `PRIORITY.threat`, the size at equal depths (`sizeResultAt`,
  `sizeResults` and the searches' `record`, `threatCost`, `askSizeResult`, `PRIORITY.size`, and `keep`, which asks
  for it when a deeper result comes later), and the map of the threat's position waiting for its search
  (`ownSearchComes`). `packages/analysis/src/cache.ts`: `cacheGetAt`, a position's result at exactly a depth.
  `src/lib/game/earlierResults.ts`: a review snapshot's threat keeps the result that its size compares. Tests:
  `analysis.test.ts`, "the threat: …", "a position with a deeper stored result than the threat's …", "with the Depth
  lowered, …", "a size's search runs on …", "the size compares the focus's own search …", "where the pass ends the
  game, a position deeper …", "a review snapshot gets the position after the pass …" and "a review snapshot's threat
  size …", and `earlierResults.test.ts`, "a review snapshot's threat keeps …".
- `packages/review/src/ReviewView.svelte`: `threatOn`, `toggleThreat` and the key x, `threat`, `threatEdges`,
  `threatCost`, `threatShown`, `threatNote`, the board's line (`boardEdges`, `line`) and the threat's steps
  (`threatStepsKept`), the map's `threat` line (`mapLine`, `diffBase`, `stepName`, `diffName`), and the switch in the
  engine header. `packages/analysis/src/model.ts`: `threatTurn`, the enemy's turn of the first choice's line, with
  the turn's moves left that the game gives (`movesLeft`). `src/lib/review/enclosure.ts` gives it with an Enclosure
  position.
  `src/lib/board/Board.svelte`: the warning triangles (`lineShape`, `triangle`, `TRIANGLE_R`), with the triangle's
  shape from `packages/review/src/warningTriangle.ts`, which Mistak's board uses too. A game's own words for the pass
  (`GameWords.pass`), the size in win chance alone (`ViewGame.noLead`, a game whose engine gives no lead) and the
  positions with no pass (`Game.noPass`) are optional: Hedge School and Cyanotype give none, and keep the texts above.
- `scripts/measure/threat-check.mjs`: the check on real games.

## Log entries

- [decisions/product.md](../decisions/product.md), "The threat on real games", "The threat's warning triangles",
  "The threat's size at equal depths" and "The threat's review: one rule for the size, a review snapshot's line"
  (2026-10-21).
