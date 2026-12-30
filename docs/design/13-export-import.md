# Export and import of reviewed games

**Status:** in force, built. **Decided:** 2026-10-12.

## Context

A review lives in one browser: its game, the player's variations and the engine's results are in that browser's store
(IndexedDB). A player wants to take a reviewed game to another browser or device, or share it, without the engine
searching it again, and to share it as text that others can read.

## Decision

1. **Two exports** (Lichess offers both a study's PGN and its own analysis. KaTrain can keep its analysis in its SGF
   files):
   - **The review file** (`.json`): the game's record, the player's variations, and the engine's results for every
     position of the game and its variations (`src/lib/game/reviewFile.ts`). Loading it opens the review at once. A
     review made with the opening book searched none of the book's positions, so the file holds no result there
     except one that a search of the position on screen or an earlier review stored. The review takes the book's
     values there again when it opens (design 32, "A book position's values"). A game at a komi keeps its `Komi` tag
     in the record, and the file holds the results at its komi only (design 24).
   - **The annotated record** (text, copied or as a `.txt` file): the game in the site's notation, with the engine's
     view after each edge (`[%eval W L S]`), each Inaccuracy, Mistake, Blunder and Great as a comment ("Mistake. D10-G9
     G9-H10 was best.", Lichess's words), "A hard position." where the review marks one (design 14), the record's
     clocks, its tags (a practice game's `Komi` tag among them, design 24), a note of the network (its name and id)
     and the depth, and the player's own lines as variations
     (`src/lib/review/annotate.ts`). The note's depth is the least visits among the game's searches, read from the
     results: the review depth set in the browser may differ from the depth of the stored results' searches.
     Its labels follow the page's "Review by" (turns or edges). Lines are at most 80 characters, as PGN's export format
     asks, and never break inside a command.
2. **Where:**
   - **The review page:** an Export menu beside the display settings' ☰: the review file, the annotated record copied,
     or the annotated record as a file. A short note beside it says what it did, or why it failed.
   - **An export that fails** shows the site's line, in strict Simplified Technical English: "The site did not
     complete the export. Try again." (`EXPORT_FAILED`, `packages/review/src/exports.ts`). Its causes pass on a second
     try: a clipboard that refuses the text while the page does not have the focus, the browser's storage that does
     not give the game, or a partner's page that does not answer. The error's message is the code's, and a player
     cannot act on it: it goes into the error report only (design 17, "Error reports", `export`). A failure that the
     player can mend gives its own line in its place, and sends no report: a browser that blocks the partner's tab
     (design 18).
   - **An engine that fails** at the game or at a kept variation gives no annotated record. A record without the
     variation that the engine did not read would not say so. The Review tab reads the game as it builds the record. An
     open review and the Analysis board write the record from the lines on the screen, so they read each kept line as
     they open. All of them take one check, on the three sites (`readFailure`,
     `packages/analysis/src/analysis.svelte.ts`). The menu shows the site's line for an engine that failed
     ("The engine has an error. Load the page again.") or that did not start ("The engine did not start. Load the page
     again."), with each site's name for its engine. For a link's board that the browser did not keep, the line ends
     with "Open the link again.", as the panel's line does (design 07, item 11). The error report goes as for any
     failed export. The browser keeps the game and all its variations. The review file and the link take the variations
     from the browser's store, so they have all of them. Some cases leave no gap, and the record comes:
     - A variation that the rules refuse is not a failure. The record comes without it.
     - A search that fails takes no line away. The panel shows the engine's line, and the record has every variation.
     - A line that the player plays again on the screen is there again.
   - **A browser that does not give the kept variations** gives no annotated record either, by the same check. It is no
     failure of the engine, so the menu shows "The site did not complete the export. Try again." The Review tab reads
     the variations again at each try. An open page brings them back at a new load. Until then the page does not show
     them, also when a change has read them since ([design 07](07-lines-and-variations.md), item 7).
   - **The Review tab** (design 22): the same menu beside each game, and "Load a review file", which takes a file
     chosen or dropped anywhere on the page. A file is loaded, not imported: it is Hedge School's own saved work
     (design 22, the words). The tab builds its annotated record from the stored results, with no
     search: the engine reads the rules only.
3. **Only a finished review exports,** every kind of export. A review is finished when every step of its bar is done:
   the sweep, the label stage and the Greats' confirmations. When the browser's
   store holds the results of every step, the review is finished, and exports, before the engine's network loads
   (design 06). Until the review is finished, the Export button is off, and its tooltip says why: "Export once the
   review is done." on the review page, and "Open the game to review it, then export." (or "to finish its review") in
   the Review tab.
   - **Without the engine's manifest** the Review tab cannot tell whether a review is finished, so Export is off for
     each game. When the manifest did not load, the tooltip of a reviewed game says the site's line for an engine that
     did not start ("The engine did not start. Load the page again.", with each site's name for its engine). While the
     manifest loads, that tooltip is empty. A game with no review and a game from a set-up start keep their own texts
     in each case. The three sites share the rule (`exportReady` in `packages/review/src/exportReady.ts`).
   - **The mark of a finished review:** when a review ends, the browser keeps it with the game
     (`StoredGame.reviewed` in `src/lib/game/store.ts`): the CPU module's and the network's SHA-256 (from the site's
     manifest), the module's search, the network's id, the review's depth, and the time. The mark names the CPU module
     also when the GPU module searched. The store keeps each result under its search, and the page takes the GPU
     module only when its search is the CPU workers' (`packages/analysis/src/gpu.svelte.ts`). A review snapshot reads
     the results of the mark's search by their keys (design 20). An older mark, kept before marks held their search,
     has none.
     The home page reads the marks, so it needs no engine to know which games can export. A game exports when its
     mark names a CPU module of the site's search and the network set now, at the review depth set now or deeper.
     The CPU modules of the site's search are the site's own and the earlier ones that search as it does
     (design 20, item 7). A deeper mark for the same engine and network stays.
   - **A safety net:** the home page's annotated record also refuses a game whose positions lack a stored result
     ("open the game to review it first", or "to finish its review first"). Every game shares the start, so the start
     does not count. A position that the opening book holds counts as having a result: the record takes the book's
     values there (design 32, "A book position's values").
4. **The review file's contents:**
   - `format` (`hedge-school-review`), `version` (1), `exported`, `site` (the site's version), `review` (the finished
     review: the game's mark, with the network's name, as "HedgeFund 0.1 Lite"), `record`, `branches` (as the browser
     keeps them), and `analyses`: each result with its key in the browser's store (the store's shape, the engine's
     build, the network's SHA-256, the visits, and the position's moves).
   - The game's results only: the positions of its line (the record's own moves) and of its variations (their path
     keys), and the positions one move from them, which confirm the Greats (`confirmGreats` in
     `packages/analysis/src/analysis.svelte.ts`: the position after the engine's second choice, searched to the review's
     depth). Without them, an import with the same settings searched the Greats' confirmations again: on the owner's
     game at 4,096 visits with the larger network, 5 such searches ran after the import.
   - Only the networks the site ships: a result of an older network is of no use to any copy of the site. A reviewed
     game of 120 edges at 32 and 1,024 visits: 240 results, 876 KB.
   - **Its version:** one number. A new field keeps the version, and a reader ignores the fields it does not know. A
     field that changes its meaning, or goes, takes the next version. A reader refuses a newer version ("a newer Hedge
     School wrote it") and says which older ones it no longer reads. Each result carries the store's shape in its key,
     so a change of the results' shape needs no new version of the file: a reader keeps the results of the shapes that
     it reads (its own, and the ones before it that it still reads, design 05) and searches the rest again. One
     number suffices, unlike the engine protocol's `MAJOR.MINOR`: one program writes and reads the file, and a visitor
     always has the newest copy of it, so only older files reach a reader.
5. **A load:** the site reads and checks the file: its format, version, record and variations. It drops an entry that
   is not a result. It keeps the game as it keeps a pasted record. The file's variations join the browser's own for that
   game: the browser's first, in their order, then the file's new ones. It keeps the results of the networks that this
   site ships, and leaves out the others. When the file's review ran with a CPU module of this site's search and a
   network it ships, the game keeps its mark too, so that it exports at once. The game keeps the file's review when that
   review ran with a network that the site ships, but a review by this site's engine that the browser keeps stays over
   a file's review by an earlier engine (item 6). When the game keeps the file's review, **it also keeps the file's
   network and review depth** (`StoredGame.settings`, `setGameSettings` in `src/lib/game/store.ts`), as a shared link's
   game does (item 8), so that its review opens as it was made. Otherwise **the game keeps the network and depth that it
   had before the load.** The review that the browser keeps then opens at once when the game's settings are that
   review's, and the file's settings do not start a new review that replaces it. A network or a depth that the player
   chose for the game stays too. Then the review opens.
   - **Only that game:** its review uses its own network and depth, and the settings kept in the browser serve every
     other game. The rest of the engine settings (on or off, the position on screen, the workers, the GPU) serve it too.
   - **Its engine settings** say that the game keeps the settings it came with, and show its own network and depth.
     A change of them there changes the game's only.
   - **No "my settings":** the settings kept in the browser are a convenience, the last ones chosen, not a player's
     settings that the site keeps as an account would. So the page offers no "Use my settings": a game that came with
     settings keeps them, and the player changes them in that game like any other setting.
   - The Review tab's Export of the game asks for a review with the game's own settings.
   - **A game that the engine's rules refuse is not kept,** from a file as from the Review tab's paste, the import page
     and the Analysis board's Import. The page names the edge as the record writes it, with the edge's number from 1
     and its turn (`checkMoves` in `src/lib/game/check.ts`, with `illegalMoveProblem` and `moveName` in
     `packages/record/src/check.ts`, which Cyanotype uses too): "Edge 4 (A10-D9), in turn 3, is not legal in its
     position. Check the record from there." A cut mark on an edge that cuts nothing: "Edge 4 (D10-G10x), in turn 3,
     has the cut mark, but it cuts nothing." The turn is the record's (`moveTurn` in `src/lib/game/record.ts`): from
     the start's turn, one edge in turns 1 and 61, two in each other turn, and a pass ends its turn. A player finds the
     edge in the record by its turn's number. The commas set the turn apart, so that "Edge 4 in turn 3" cannot read as
     the fourth edge of turn 3. Only the engine's answer refuses a game (`answered` in
     `packages/engine/src/startCheck.ts`). An engine that fails in the check (a worker that does not start, fails or
     ends, a trap of its module) refuses nothing: the page gives the line "The engine has an error. Load the page
     again." (`engineLine`), and the analytics count the import as `engine` (design 17).
   - **A shared analysis or an analysis file** whose main line has a refused move does not open on the Analysis board.
     The notice names the edge in the same words, without "Check the record from there." A refused move in a variation
     leaves out that move and the moves after it, and a notice says so (design 21, item 5).
6. **Another engine:** the browser's store keys the results by the engine's search and the network's SHA-256 (design 05,
   item 3). An import keeps the file's mark when the site ships its network file, whatever the engine, and a mark of the
   site's engine stays over an earlier engine's. A file from an earlier engine therefore opens as a review snapshot of
   its review (design 20), and Review again searches with the site's engine. The mark keeps the search that the file's
   review names. An older file's review names none: its review snapshot reads every key of the store (design 20). An
   import into a site that ships another network keeps the game and the variations, and the review searches again.
7. **A deeper result answers a shallower question:** a review asks for each position at its own budget (32 visits, the
   label stage, the review's depth), and takes the deepest result the store has at that budget or deeper
   (`cacheGetAtLeast` in `packages/analysis/src/cache.ts`), as the review already takes a deeper result it holds in
   memory. So the file's deeper results, from the position on screen where the sender looked (design 09), count
   everywhere in the importer's review. Design 16 has every depth, and what a file and a link carry, with examples.
   So a file searched to 1,024 visits opens at once in a browser whose review depth is 512.
8. **A link that shares a review** (the Export menu's first entry but for item 9's, "Copy a link to share the review",
   `src/lib/game/share.ts`): the game's record, the player's variations, and what the review ran with (the CPU
   module's and the network's SHA-256, their first 4 bytes, and the review's visits), after the review's `#`
   (`/review#packed=…`, design 22). The browser never sends that part of an address to a server.
   - **The game's result** is in the link's `Result` tag, as the record's reader gives it. A record can give its result
     only after its moves, and the link holds no text after them. A record with no result keeps its tags as they are.
     A `Result` tag can hold a value that the site's reader does not know as a result, such as PGN's `?`. The
     recipient's record then has no result, and its tag keeps that value.
     On Hedge School and Cyanotype, a record can have a win in its tag and `*` after its moves. The sender's review
     then shows no result, and the recipient's shows the win. No importer or export of the sites writes such a record.
   - **It holds no engine results:** the recipient's browser reviews the game again. So it does not carry the sender's
     deeper looks at positions (design 16, example 9): a review file does. The engine gives the same results for
     the same build, network and visits, so the review is the sender's. On a GPU the network's arithmetic differs a
     little (design 15), so a close call can rarely come out otherwise.
   - **The recipient's page** says so before anything runs: the game, its variations, and the sender's network and
     depth. "Review it" keeps the game and the variations (beside the recipient's own), and the sender's network and
     depth for that game alone, as an imported file's game keeps them (item 5), and opens the review. The page says that
     the recipient's settings for other games stay, when the site no longer has the sender's network (the review then
     uses the recipient's), and when the site's engine changed after the sender made the link.
   - **Its format:** bits, in base64url: each move as two points of 9 bits, the variations as a tree (a node's edge, 1
     bit for "evaluated", its number of children in 1 or 2 bits for none or one), the tags as UTF-8 text. A game's
     move costs 18 bits, and a variation's edge 20 where the variation goes on in one line. A version byte leads.
   - **The menu says what each export gives.** Under the link: "Short. The recipient's browser reviews the game
     again." Under the review file: "With the engine's results: the review opens at once."
   - **Its length:** a whole game of 120 edges with meaf.us's tags is a link of 653 characters (the tags 227 of them).
     A variation's edge adds 3.36 characters, and each new line of variations from another position about 22. The note
     after the copy gives the link's length, and warns past 2,000 characters, a Discord message's limit.
9. **The review file saved to a partner site** ([design 18](18-partner-links.md)): a game that came by a partner
   site's link offers "Save to" that site first in the Export menu. The review file goes to the site's save page, in
   the player's browser, when the player chooses it.
10. **An image of a line** (design 07, item 17): the move menu's submenu "Generate image" gives a PNG of the board,
    with the line of the move numbered and a caption, or an animated GIF that plays the line. It is not in the Export
    menu: it shares a line, not the game.

## Why

- **The full results in a file, not in the record:** the engine repository's design keeps the full analysis out of the
  record, as Lichess keeps it out of its PGN. The record is for reading and for other programs. The file is for this
  site.
- **Search again with another engine:** a review's labels and its chart then come from one engine. Lichess keeps an old
  analysis as it was and lets the player ask for a new one, because its analysis costs a server's time. Here the engine
  runs in the player's browser, so a new review costs nothing but the wait.

## Alternatives

- **Export a review in part:** simpler for the player who stops early, but the record's note would name a depth that
  some positions lack, and a reader could not tell. Its file could still be imported to finish the review elsewhere.
  Kept simple for now: only a finished review exports.

- **Only one of the two exports:** the file alone cannot be read by a person or another program. The record alone
  cannot open a review without searching again.
- **Keep the results of another engine, labelled with it** (Lichess's old analyses): more to build and to explain, for
  a case that comes only after an engine's update.
- **A compressed file** (gzip: about a third of the size): a plain JSON file can be read and checked by hand.

## Consequences

- A result's key holds the store's shape. When the shape changes (to 5 for the priors, design 14), a file exported
  before imports without its results, and the review searches again. The ownership of the area map is a field
  added to shape 5, not a new shape (design 30): a file of the site before the map imports with its results, and the
  site before the map reads a file of this site whole. A file holds every result as shape 5 (`atShape`).
- **The notation's rules for the record** (the engine repository's design 04, after
  [requests/13-branch-placement.md](../requests/13-branch-placement.md)):
  - A variation follows the turn it changes, after the turn's last edge, its mark and its comments. `N.` replaces the
    whole turn: `3. D10-G9 G9-H10 (3. D10-F13 F13-G10)`. `N...` keeps the turn's first edge:
    `4. N9-Q10 L10-N9 (4... M12-N9)`. The turn's variations from its start come first, then those from its second
    edge.
  - By turn, a turn's label is also its quality mark, after its last edge and any cut mark: Great `!`, Inaccuracy
    `?!`, Mistake `?`, Blunder `??`. Best, Excellent and Good have no mark, as PGN and Lichess have none for them. By
    edge, the labels stay in comments: a mark judges a turn.
  - The note comes before the first turn, after the tags, and the `Annotator` tag names Hedge School.
  - The site's own reader skips variations and comments, and drops a quality mark after any edge.

## Where it is

- `packages/review/src/exports.ts` (the menu's entries `reviewExports`, and `reviewDelivery`, which delivers each of
  them), with Hedge School's parts in `src/lib/review/reviewExports.ts` (`deliverExport`),
  `src/lib/game/reviewFile.ts` (the file in Hedge School's format), on `packages/analysis/src/reviewFile.ts` (the
  file's build, reader, import and export from the store, which Cyanotype shares, with each site's part as a
  parameter), `src/lib/review/annotate.ts` (the annotated record, Enclosure's part),
  `packages/analysis/src/annotate.ts` (the annotated record's frame, which Cyanotype shares, on the annotated game,
  which Mistak writes as PTN: design 34), `packages/analysis/src/files.ts` (how a site reads its files, the results
  that belong in a file), `packages/analysis/src/cache.ts` (`cacheGetAtLeast`, `readAnalysisKey`),
  `packages/storage/src/db.ts` (`dbEntriesWhere`, `dbPutMany`), `src/lib/game/record.ts` (`writeTags`).
- `packages/review/src/ExportMenu.svelte` (the menu, which Cyanotype shares, with each page's entries in
  `packages/review/src/exports.ts`'s form), `src/lib/review/exportText.ts` (`annotatedText`,
  on `packages/analysis/src/annotate.ts`, and `annotatedFromStore`, on `packages/analysis/src/storedReview.ts`),
  `packages/analysis/src/analysis.svelte.ts` (`fromStore`: a review from the stored results only).
- `src/routes/review/+page.svelte` (`exportAs`), `packages/review/src/ReviewView.svelte` (the menu's place),
  `packages/review/src/ReviewTab.svelte` (the menu beside each game, Load a review file, the drop).
- The share link: `packages/analysis/src/share.ts` (the format, with each site's moves as a parameter),
  `src/lib/game/share.ts` (Enclosure's moves), `reviewDelivery` in `packages/review/src/exports.ts` (the link from the
  stored game), `importShare` in `src/lib/game/reviewFile.ts` (the sites' shared keep of a shared review is `keepShare`
  in `packages/analysis/src/games.ts`),
  the recipient's page in `src/lib/review/Arrival.svelte` (its intro is `packages/review/src/SharedIntro.svelte`,
  which Cyanotype shares), `withOwn` in `src/lib/analysis/engineSettings.ts`.
- The tests: `src/lib/game/reviewFile.test.ts`, `src/lib/review/annotate.test.ts`, `src/lib/game/share.test.ts`.
  In a browser: `tests/review-file.spec.ts` (a review file, its cut marks, an illegal move, and a browser that cannot
  keep games: blocked site data and a full store) and `tests/keep-failure.spec.ts` (a game that the browser does not
  keep, from the paste, the import page, a shared review and a partner's review), with `tests/not-kept.ts` (the two
  failures' setups and the pages' words).

## Log entries

- [decisions/product.md](../decisions/product.md): "Export and import of reviewed games" (2026-10-12), "A review
  shared by link, and the Greats in the review file" (2026-10-13), "The review snapshot reads its results by their keys"
  (2026-10-18), "An image of a line" (2026-10-20).
