# The review's analysis: schedule and cache

**Status:** in force. **Decided:** 2026-10-09. The budgets come from the measurement of label agreement
([decisions/engine.md](../decisions/engine.md), "Label agreement against search budget"). The labels that read these
searches are in design 10.

## Context

A review analyses every position of a game on the visitor's CPU ([02-static-site.md](02-static-site.md)), with the
CPU module in a pool of Web Workers. The engine reports, for each position, the win chance and two scores from
Blue's side: `scoreSelfplay` (the expected final margin) and `scoreLead` (the starting score that would make the game
even), and every candidate with the same values. It is reproducible: the same request and build give the same reply.
Design 01 asks for losses in points, labels with sourced thresholds, and labels only where they clear the search's
noise.

## Decision

1. **The schedule is KaTrain's** (`core/game.py`: `analyze_all_nodes`, `analyze_extra`):
   - **The rules first:** every position from the engine's `describe`, before any network, so the board works at once.
     The page reads the game, the tab's lock on it (design 11) and the engine's manifest at the same time. The rules
     worker starts when all three are there, so three games start no engine: one open in another tab, one that this
     browser lacks and, on Hedge School and Cyanotype, one from a set-up start, which the review refuses (design 21,
     item 5). The page then frees the lock. When the game is read, the page chooses the pool that takes the worker:
     the review's, or a review snapshot's (design 20). A page that closes meanwhile ends the worker and frees the
     lock. Once the session has ended, it starts no pool. Mistak's page starts the worker with the manifest and the
     lock alone, as its review refuses no start, and ends it for a game that this browser lacks.
   - **A sweep:** every position at 32 visits (KaTrain's `fast_visits`, 25), for the game's shape: the Advantage chart
     and the win bar. Its labels are mostly wrong, so it shows none. "Every position" is each position before a move,
     and the last one when the game is not over (an unfinished game, `*`): there the end has a search, not a result,
     so that the last move gets its label (`passCount` in `packages/analysis/src/analysis.svelte.ts`).
   - **A label stage:** every position at 512 visits, the Lite review. Standard runs it at 1,024 visits, and
     Custom at another depth (design 09). Under protocol 0.3, after the opening, 512 visits finds 64% of the bad turns
     of a 1,024-visit search, with 82% of its flags right, and 256 visits finds 54%, with 88% right (by edge: 67% and
     80%, 42% and 79%). A turn gets a label only when its first position and the position after it have at least 256
     visits, the first budget whose mistake flags are mostly right. A label search shows its result at 256 visits and
     then at its budget (it runs in slices of 256, which do not give way), so a label shows as early at every depth
     and can change when the search ends.
   - **Deeper where the player looks:** the position on screen to 1,024 visits, in slices, with the results shown as
     they come (KaTrain's `max_visits`). The engine settings change its visits and give it a time limit (design 09).
     The search's worker keeps the limit from the search's start: it ends the search at the end of the slice in which
     the limit passes. The protocol gives a search in slices no time limit (`maxTime` is for a whole search), and a
     timer of the page would stop it late in a hidden tab. Every depth together, and which result a position uses,
     with examples: design 16.
   - **One progress bar for all of it** (design 06): the sweep, the label stage and the Greats' confirmations. Every
     label has the review's depth: a player who wants surer labels sets a deeper review (design 09).
   - **Another network** (design 09): the run of the stages ends with the old network, and the old pool's results
     that still arrive are dropped. No search starts until the next pool has loaded its network: the stages then run
     again from the sweep. A search on the old pool would keep the old network's result under the new one, and the
     new sweep would skip that position. A network chosen before the review's analysis shows waits for that analysis,
     and then applies to it at once: on a review snapshot's Review again (design 20), or while the rules load. Until
     then, the session names the network of the results that the analysis holds, so the game's mark names it too. The
     GPU joins only the pool of the network chosen. Whichever network loads first, the page does its start work once
     (the open's event, the reason for a review again), and only the pool of the network chosen sweeps. When the
     next pool cannot load the network chosen, the analysis goes back to the old pool, its network and its GPU. It
     sweeps again, and the cache gives back the old network's results. The settings name that network again, and a
     line above the analysis says that the network did not load. When the player chooses another network while the
     failed one loads, that choice applies, and the failure changes nothing. With no old network that loaded, the
     engine's failure line shows in place of the analysis, as before.
   - A pool of workers runs the most urgent work first: the position on screen, then the moves that the player asked
     to evaluate (design 07), then the label stage and the Greats' confirmations, then the sweep. A search in slices
     gives way: when the position on screen finds no free worker, the pool stops a search of the map stage (design 30),
     which runs again later. A Great's confirmation gives way only while the player looks for a better turn (design 35,
     item 4). When the player leaves a focus, its search does not start.
   - **The results show in batches:** the page applies the searches' results together, at most every 100 ms
     (`BATCH_MS`): their results so far and their final results, the deepest result of each position. A search's end
     shows in the same batch as its result: the progress bar, the "time limit" note, and the end of the marks of a
     search that runs (the gleam on a line, the moving bar of the position on screen). A result from the browser's store
     shows at once. A search writes its final result to the browser's store first, and the result shows in the first
     batch after the write. So the game's mark of a review done (design 20) comes after every result that it covers is
     stored. The engine does not wait for the write: it takes its next search when its search ends. The next step waits
     for the batch: the progress bar's last step for the label stage's last result, and Review done for the last result
     of all. When no search waits in the pool's queue, an engine can be free for that step, though the position on
     screen or another search still runs. Then the batch comes once the results are stored, without its timer. While a
     search waits, every engine is busy, and the batch keeps its timer. The batch with the label stage's last result
     comes without its timer all the same, though the Greats' confirmations wait in the queue: the progress bar's last
     step, or Review done, starts from it. A hidden tab runs the batch's timer about once a second, and later still when
     the page's timers have used up their share of the processor (Chromium gives a hidden page's timers 1% of it). No
     search waits for a timer of the page.
   - **A search's budget is met only by a result in the store:** a result that the page read from the browser's store,
     or a search's final result, which the page writes before it shows it. Then no search of the position to that budget
     starts, and each step of the review's progress counts the position: the sweep, the label stage and the Greats'
     confirmations. A position whose result the page no longer holds, such as a variation that the player
     deleted and played again, reads it from the store. Another search's results so far do not meet a budget, though the
     page shows them and the labels follow them (design 16). The position on screen can pass the label budget, and then
     stop before its end: the player moves on, its time limit passes, or the engine goes off. The store never gets such
     a result. So the review's own search of that position runs, at the same time as the search of the position on
     screen while that one runs. "Review done" and the game's mark (design 20) come only when the store holds every
     result that the steps count, and the next visit opens done.
   - **A search in slices yields by a message:** between two slices, the worker sends itself a message, so that a stop
     can arrive first. A timer would wait longer: from the sixth yield on, 4 ms at least, and 15.6 ms in a hidden tab
     of Edge.
   - **In a hidden tab,** the browser gives the tab's renderer process, and with it the search workers, the lowest
     priority (on Windows, the Idle class and power throttling). Where every process had the same priority, the
     review ran as fast as in front. Where other programs keep the processor busy, the lowest priority can give the
     review less processor time. The review's progress says so (design 06).
2. **The labels** read these searches: [10-labels.md](10-labels.md) gives every rule, by turn and by edge.
3. **Results stay in the browser** (IndexedDB), keyed by the stored shape's version, the engine's search (request 17:
   the first build that searched as this one does), the network's SHA-256, the moves and the visits. A stored result
   equals a fresh one, because the engine is reproducible, and a release that keeps the search keeps the results.
   A new shape is only for a change of what a result's fields mean: it makes the results of the older shapes useless,
   and no reader reads them. A field that is only added takes no new shape: the reader checks whether the field is
   there, as it must for the results stored before it. So a result of shape 5 can have the ownership, or not
   (design 30). Development builds of the area map wrote such results as shape 6, before this rule: the site reads
   them as shape 5 (`READ_SHAPES`), and a file holds them as shape 5. The site removes the results that no reader
   reads when it starts for the first time after a change of shape, and a mark in the browser's local storage keeps
   the shape that it removed them for. The results of an earlier search or of an earlier network file stay while the
   review snapshot of a stored game reads them, and go at a later start when no game needs them (design 20, item 8).

## Why

- **The schedule:** KaTrain is the most used analysis tool in Go, and its schedule fits a slow engine. The sweep gives
  the whole game's shape in seconds. The search goes deepest where the player is reading.
- **The cache:** a review opened again costs nothing, and the key makes a stale result impossible.

## Alternatives

- **One fixed budget for every position** (Lichess's server analysis): simple, but the player waits for all of it, or
  reads a shallow result where it matters most.

## Consequences

- Labels change while the review runs: a turn has no label until both its ends are analysed, and a label can change
  when a deeper search replaces a shallow one.
- The budgets are measured against a 1,024-visit reference, which is not the truth either: a deeper reference may move
  them.
- The removal of older shapes costs one read of local storage at a start with the same shape. The first start after
  a change reads the store's keys and removes the older ones, in one transaction. Until it ends, the review's reads of
  the store wait.

## Where it is

- `packages/engine/src/pool.ts` (the pool and its priorities), `packages/engine/src/channel.ts` (a search in slices,
  and its time limit),
  `packages/analysis/src/session.svelte.ts` (the rules worker started before its pool: `startRules`, `takeRules`),
  `packages/analysis/src/analysis.svelte.ts` (the schedule, and the searches that confirm Great by edge and by turn),
  `packages/analysis/src/cache.ts` (the browser's store, and the removal of older shapes, which
  `src/routes/+layout.svelte` starts),
  `packages/analysis/src/labels.ts` and `packages/analysis/src/model.ts` (losses and labels, by edge and by turn),
  `src/lib/review/display.ts` (the "Review by" setting), `packages/review/src/ReviewView.svelte`,
  `src/lib/board/Board.svelte` (a turn's badges) and `src/routes/review/+page.svelte` (the page).
- The measurement: `scripts/measure/budget-collect.mjs` and `scripts/measure/budget-summary.mjs`. The review's start:
  `scripts/measure/review-start.mjs`. A review in a hidden tab: `scripts/measure/review-hidden.mjs` and
  `scripts/measure/worker-yield.mjs`.

## Log entries

- [decisions/engine.md](../decisions/engine.md), "The review on the engine" and "Label agreement against search
  budget" (2026-10-09), "The position on screen first: searches that give way" (2026-10-10).
- [decisions/product.md](../decisions/product.md), "The engine's settings" (2026-10-11).
- [decisions/product.md](../decisions/product.md), "Labels by turn", and [decisions/engine.md](../decisions/engine.md),
  "Label agreement by turn" (2026-10-11).
- [decisions/product.md](../decisions/product.md), "The candidates: which ones the board shows, and the engine's
  order" (2026-10-10): a candidate's visits are KataGo's `edgeVisits`.
- [decisions/product.md](../decisions/product.md), "The site removes the analyses of older shapes" (2026-10-16).
- [decisions/product.md](../decisions/product.md), "A search's final results in the batch" (2026-10-18).
- [decisions/product.md](../decisions/product.md), "The engine's next search does not wait for a result's write"
  (2026-10-19).
- [decisions/product.md](../decisions/product.md), "The rules worker starts with the manifest" (2026-10-19).
- [decisions/product.md](../decisions/product.md), "A review in a hidden tab" (2026-10-19).
- [decisions/product.md](../decisions/product.md), "The passes end with the old network" (2026-10-20).
- [decisions/product.md](../decisions/product.md), "A network chosen while the review starts its pool" (2026-10-20).
- [decisions/product.md](../decisions/product.md), "A network that loads before the first network: the page's start
  work runs once" (2026-12-15).
- [decisions/product.md](../decisions/product.md), "A hidden tab's review: the key moments and the time limit without
  timers of the page" (2026-10-20).
- [decisions/product.md](../decisions/product.md), "A search's budget is met only by a result in the store"
  (2026-10-20).
