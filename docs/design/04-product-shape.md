# The product's shape: storage, explanations, devices and look

**Status:** in force. **Decided:** 2026-10-09.

## Context

The survey of chess and Go tools ([research/01-ux-survey.md](../research/01-ux-survey.md)) showed four choices that
shape the rest of the interface: where a player's data lives, whether the review explains in words, which devices
come first, and the look. The site is static, and the engine runs in the visitor's browser
([02-static-site.md](02-static-site.md)).

## Decision

1. **Static now, a server later.** A player's history (reviews, puzzle attempts, lesson progress) lives in the
   browser's storage. Its data is designed so that a small server (accounts, puzzle attempts from many solvers) can
   be added later without rework. Until then, puzzle difficulty is predicted, not rated from attempts. A browser can
   refuse to keep the site's data: its settings block site data, a private window has no store, or the store is full.
   Another tab of the site that holds an older version of the store open also stops a page from opening it. The help is
   then to close the site's other tabs and to load the page again. The help also says that this load removes the games
   that are in the tab only. The store can hold games then, so the review of a game's address says that the page cannot
   look for the game, and not that the browser has none, and it offers no import of the game. The Review tab gives the
   same reason and help in the place of the line under "Your games". In each case the tab holds the player's games and
   their reviews in its memory, and every page of the site works with them, until the tab closes or the page loads again
   (`@abstractclass/storage`, `db.ts`). The site says so where such a game shows, with how to keep games. A store that
   opens keeps all that it holds: the site deletes nothing in it and moves nothing out of it. No store holds the
   engine's network files for the tab. A write that fails for another reason (a fault of the store) keeps the game in
   the tab too, so that the player can still review it. The page says the fault as an error, with the line that helps
   (`keepHelp`), then until when the tab holds the game. A fault sends no `store_refused`: it is no refusal. A value
   that the browser cannot copy keeps nothing: the fault is in the code, and the console shows it.
   The same game brought again is one game: its id names its start, its komi and its moves, and not its result. The
   kept copy stays as it is, with one exception. A kept game whose record gives no result takes the record of the same
   game brought again, when that record gives one (`gameStore`'s `save`). A player can bring a game in progress, and
   bring it again after a resignation or a loss on time. The game keeps its id, the time it came, its review's mark
   and results, its variations, its settings and its partner site. A kept game with a result never changes. A
   record's result is an ending that the site's review can say: `*`, or a `Result` tag of `?`, is none.
   - **A page gives its store to a newer version of the site.** The browser cannot open a newer version of the store
     while a page holds the older one open. So a page closes its store as soon as a newer version asks for it
     (`versionchange`). The writes that it began go through first. It then works on from the tab's memory, with the
     games and the variations that the store held at that moment. The page does not load itself again, because that
     would take the player's place from them and lose what the tab alone holds. It says once, on every page of the site
     (`NewerTabNote.svelte` in `@abstractclass/site`): "A newer version of this site is open in another tab, so this tab
     no longer saves. To keep your next changes, load this page again. That load removes the changes that are in this
     tab only." A page whose store is already of a newer version when it opens says the same. When the site's data is
     deleted, the page closes its store too, and opens a new one at its next read or write. A browser can also close the
     store by itself and not tell the page, as Safari does to a page that it keeps for Back. The page then opens the
     store again at its next read or write.
   - **An open that gets no answer in 10 seconds counts as blocked by another tab.** The browser reports a blocked open
     to the first page that waits, and tells a later page nothing. An upgrade that has begun can take longer. The time
     is `OPEN_WAIT` in `db.ts`, with its reasons.
   - **A stored game changes in one transaction,** which reads the game and writes it (`db.ts`, `dbUpdate`). Two tabs
     can change one game at the same moment, and both changes stay. Variations that come with a game (a review file, a
     shared review) join the kept ones in the same way.
     While the tab alone holds the game, they wait in the tab beside it (`addBranches`), also when the store would take
     them. They follow the tab's next write of the game that the store keeps. When the tab finds that another tab
     deleted the game, they go with it. The player's own variations of such a game go to the store as soon as it takes
     them, because no file has them. They take the waiting ones along. When a full store refused them, and the tab then
     finds that another tab deleted the game, they go with the game too. An open review still shows them. Where the game
     is there again, the next change in that review takes them to the store ([design 07](07-lines-and-variations.md),
     item 7).
   - **A change that the browser refuses waits in the tab's memory as a change,** not as a whole old game. The tab's
     next write of that game makes the change again, on the game as the store has it then. So an old value never goes
     over a newer one of another tab: the settings, the partner site, and a review's mark of another engine or network
     give way to the newer ones. A game that another tab deleted meanwhile stays deleted.
   - **A refused result shows in the review.** When a full store refuses the new record of a kept game, the tab shows
     the game with its result. The line over the review says why the browser did not keep it and how to keep games
     (`heldOfGame`, `TabOnlyLine.svelte`). The line gives no time until which the player can review the game, because
     the game itself stays. When the tab loads again, the old record is back, and the player can bring the game again.
     The line shows for every change of a kept game that a full store refused, such as its review's mark. It goes from
     the open review when the store keeps the game, and so does the line of a game that the tab alone holds.
     After another failure of that write the review says nothing: the site's words for blocked storage are not true of
     a browser that keeps the game.
   - **A read that fails is not a missing record** (`db.ts`, `dbRead`). Nothing is written over kept variations, or
     over a kept board, that the browser did not read ([design 07](07-lines-and-variations.md), item 7).
2. **Explanations from templates over engine facts.** The guided review writes short sentences built only from
   checked facts: labels, points lost, the better edge, its line, and tags. No free-form text from a language model.
3. **Desktop first, phone usable.** The design aims at a wide screen. On a phone the columns stack, and reading a
   review and solving puzzles work. Fine analysis by touch is not a goal for the phone at first.
4. **Plain and clear, with a few rewards.** A study tool in the manner of Lichess, with small rewards (streaks,
   progress) in puzzles and lessons. No characters or celebrations.

## Why

1. **Storage:** a server costs money and needs operation, and nothing in the first milestone needs it. Designing for
   it now keeps the later step small. Lichess's dashboard and "from my games" work from stored history, and the
   browser can hold one player's history.
   A player who cannot keep data still gets a review of each game: the review needs the game only while the tab is
   open. Lichess's analysis board works the same way with no account.
   A game brought again with its result gives its whole record, not the result alone. The end of a game is more than
   its result. The way it ended (`Termination`), the scores and the last clocks come too, where the new record has
   them. The names, the date and the ending are then from one source. The cost: what only the first copy's record had
   goes. It can be a tag, such as a player's name, or the clocks, the comments and the variations in the record's
   text. A shared review's link carries the tags and the moves alone, so its copy has no clocks. The variations that
   the player added stay, because the store keeps them apart from the record.
   The review says a refused result, because the screen else shows something that the next load takes away. The line's
   two sentences are the ones that the site has for a game that the browser refused, and both are true here. The import
   does not fail: the game is kept, and its review works.
2. **Explanations:** a language model without tools gets about a fifth of its chess claims wrong (Hebbar et al., in
   [design 01](01-analysis-tool.md), principle 11). Text from facts is always correct. Lichess writes such text
   ("Inaccuracy. e6 was best.") in its move list.
3. **Devices:** an edge is chosen between lattice points, which needs precise input. Reviews are often done at a desk.
   A phone layout that stacks the columns, as Lichess's does, still serves reading and puzzles.
4. **Look:** the audience includes top players, who want information, not decoration. Small rewards keep learners
   coming back (Lichess's streaks and progress map in Learn).

## Alternatives

- **Static forever:** the cheapest, but puzzle ratings stay predicted and history stays on one device.
- **The result alone from a game brought again:** the first copy's names stay, but each notation needs a writer that
  puts a result into a record's text and keeps the rest of the text. The way the game ended and its last clocks stay
  out.
- **An import that fails when the browser refuses the result** (`NotKept`): it says "could not import the game" of a
  game that is kept and that opens.
- **No word on a refused result:** the player finds "Unfinished" again at the next load, with no reason.
- **A server from the start:** real puzzle ratings sooner, at a cost before the product has players.
- **No text at first:** less work, but the guided review loses its main help for learners.
- **A language model with the engine as a tool:** richer text, but a cost for each review, a server or an API, and
  errors to check.
- **Phone and desktop alike:** more reach, but much more design work for entering edges by touch.
- **Friendly and game-like (chess.com):** good for beginners and retention, but it can put off strong players.

## Consequences

- Stored data has a version and an export, so that a later server can import it.
- Puzzles need a predicted difficulty until a server collects attempts.
- The explanation templates need the tags and the label rules first. Text grows as tags are added.
- Layouts are designed at desktop width first, then checked at phone width.

## Log entries

- [decisions/product.md](../decisions/product.md), "The product's shape" (2026-10-09).
- [decisions/product.md](../decisions/product.md), "A kept game with no result takes the record that has one"
  (2026-12-24).
- [decisions/product.md](../decisions/product.md), "A stored game changes in one transaction" (2026-12-24).
- [decisions/product.md](../decisions/product.md), "A failed read of the kept variations is no empty tree" (2026-12-24).
