# What the site measures, and the decisions it serves

**Status:** in force, and built. **Decided:** 2026-10-13. **Changed:** 2026-11-09 (PostHog in place of Google
Analytics), 2026-11-16 (the error reports).

## Context

The early access has two analytics services (design 11). Cloudflare Web Analytics counts visits, pages, referrers,
countries, browsers and devices, and the pages' speed (Core Web Vitals). It takes no events of the site's own. The
second service, Google Analytics 4 then (PostHog since 2026-11-09), counted page views only. Neither said whether a
visitor imports a game, finishes a review, or waits too long for it, and the backlog has decisions that wait on those
numbers: the engine's defaults from the speed of visitors' machines, and the GPU on other machines.

## Decision

1. **Events to PostHog, one for each decision** (`track` in `src/lib/analytics.svelte.ts`), with their parameters
   as event properties. Cloudflare's service stays as it is: it takes no events.
2. **Counts and ranges only** (`packages/site/src/measure.ts`): never a game, a move, a player's name, or a game's id. A
   count that could set a visitor apart, or would scatter a report, goes as a range: a game's edges (1-29, 30-59, 60-89,
   90-119, 120+), the machine's cores (1-2, 3-4, 5-8, 9-16, 17+), a review's minutes (0, 1-2, 3-9, 10-29, 30-59,
   60-119, 120-239, 240+: a review at the deepest custom depth, 16,384 visits, takes hours), a share link's
   characters (0-499, 500-999, 1000-1999, 2000-3999, 4000+), the games kept (0, 1, 2-4, 5-9, 10-24, 25+), a practice
   game's takebacks (0, 1, 2-4, 5+), and the practice bot's average seconds a turn (0, 1-2, 3-9, 10-29, 30+: 0 is
   under a second).
3. **The game's id leaves the review's address for the `#`:** `/review#game=ID`. PostHog records a page's query
   (`?game=`). It records what follows the `#` too, unless the site turns that off, as it does
   (`disable_capture_url_hashes` in `packages/site/src/posthog.ts`). Cloudflare's service records neither, so no page
   view carries a game's id. An older address's `?game=ID` moves
   after the `#` before the analytics start. Another game named after the `#` while the page shows one reloads the
   page.
4. **A feature counts once in each review** (`trackOnce`): its first use, not each use, so that a player who draws 40
   notes counts as one player who drew notes. In Practice, once in each game.
5. **The privacy page names the kinds of events,** not each event, as counts and ranges (item 2). A visitor needs
   to know what goes to PostHog, not how each event works. PostHog links the events of one browser for one day only,
   by a hash on its servers (design 11).
6. **The owner's own visits are internal traffic** (`src/lib/internalTraffic.ts`). Any page opened with `?internal=on`
   keeps a flag in the browser, and `?internal=off` removes it. The page then takes the parameter out of its address.
   While the flag is set, every event of that browser carries the property `internal` = `true`, from the first page
   view on. The project's filter of internal and test users drops these events ("The setup in PostHog", below).
7. **The site's errors go to PostHog's error tracking** as error reports, without a game, a record, a file's content
   or a name in them ("Error reports", below).

### The words

The events use the site's words (design 22), each for one thing:

- **Import:** a game from outside Hedge School, its moves alone, by a paste, another site's link or a tool on meaf.us
  or strategyjam.org (the bookmarklet, the userscript), to the review or to the Analysis board. One event,
  `import_game`, counts every import, with where it went (`import_to`) and how it came (`import_source`).
- **Load:** Hedge School's own saved work, a review or an analysis, from a file, a share link or a partner site. One
  event, `load_saved`, counts every load, with how it came (`load_source`). The source also says where it went: a
  review file, a review's share link and a partner's review go to the review, the others to the Analysis board.
- **Source:** one way in, named whole: `pasted_record`, not `record` (a pasted record and another site's record link
  both carry a record). A tool on each site is a way in of its own: `bookmarklet` and `userscript` on meaf.us, as
  before strategyjam.org, and `strategyjam_bookmarklet` and `strategyjam_userscript` on strategyjam.org. The tool
  names its site with each game (design 11), and one that names none ran on meaf.us. So the reports tell when the
  players leave meaf.us.
- **Export kind:** what an export made, named by its product: `review_file` and `analysis_file`, not `file`.

### The events

| Event | When | Parameters | The decision it serves |
|---|---|---|---|
| `import_game` | a game imported from outside Hedge School, to the review (kept, then reviewed) or to the Analysis board | `import_to` (review, analysis), `import_source` (pasted_record, pasted_constellation, pasted_position, site_link, bookmarklet, userscript, strategyjam_bookmarklet, strategyjam_userscript, older_tool), `edges` | which ways in to keep and improve, and the funnel's second step |
| `import_failed` | an import refused | `import_to`, `import_source`, `import_failure` (record: not read, rejected: the rules refused it, or the storage did not keep it, and then the tab holds it and its review opens, link: broken, engine: the engine failed in its check, or its manifest did not load) | what breaks imports |
| `load_saved` | saved work loaded: a review or an analysis, from a file, a share link or a partner site | `load_source` (review_file, analysis_file, review_share_link, analysis_share_link, partner_review), `edges` (its game's), `with_results` (a review file, a partner's review), `with_branches` (a review's share link) | which saved work comes back, and the funnel's second step |
| `load_failed` | a load refused | `load_source`, `load_failure` (file, link: not read, or a partner's page that did not send its review (link), rejected: the rules refused its game, or the storage did not keep it, and then the tab holds it and its review opens, engine: the engine failed in its check, or its manifest did not load) | what breaks loads |
| `tool_out_of_date` | the import page or the review asks to update a tool (Arrival) | `stale_tool` (bookmarklet, userscript, older) | how many players still need the new tools, and, on the review, when `/review#tool=` can go (design 22) |
| `review_share_open` | a review's share link opened, before its load | `network_found`, `same_engine` | whether shared reviews arrive whole |
| `game_missing` | a review's address in a browser without the game. While another tab has the store, the page cannot know, and sends nothing | none | whether players send review addresses, which do not work in another browser |
| `store_refused` | the browser refuses to keep the site's data, once in each load of a page, with the first reason: the store does not open, also when another tab of the site blocks it, or it is full, or a newer version of the site in another tab takes it (design 04, item 1). The tab then holds the games, so their imports and loads count as kept. Where the site asks for consent, it goes after the visitor's answer | `store_failure` (blocked, full, otherTab, newerTab) | how many browsers cannot keep a player's games, and whether the site needs another place for them |
| `review_open` | the review starts, with the engine loaded, or a review snapshot opens (design 20) | `network`, `depth`, `depth_on_screen`, `time_limit`, `workers`, `gpu_mode`, `cores`, `edges`, `own_settings`, `done_before`, `practice_game` (a game against the practice bot) | the funnel's second step, and the settings in use |
| `analysis_open` | the Analysis board opens, with the engine's rules (design 21). A line brought with it is an `import_game` or a `load_saved` too | `edges` (the main line's) | how many players use the board |
| `openings_open` | Openings opens (design 32), with the engine's rules | `openings_from` (page: its own address, from the header's tab or a bookmark; review, analysis: "Study in Openings" in the book's table there; link: another link with a record) | how many players study the book, and from where: whether the table's way in is used, and the first view is worth its work |
| `openings_positions` | in a visit to Openings, the positions looked at reach 5, 10, 25 or 50: one event at each | `positions` (5-9, 10-24, 25-49, 50+) | whether players study past the first view, and so which part of Openings to improve first: the first view, or the tree |
| `editor_open` | the board editor opens (design 21) | none | whether players set up positions |
| `editor_analyze` | the board editor's Analyze: a position that a game can reach goes to the Analysis board | none | whether an editor's position reaches the board |
| `review_done` | the review ends, in this visit (a review that opened done, `done_before`, sends none) | as `review_open`, and `review_seconds` (a number), `minutes`, `worker_speed` (a CPU worker's visits a second, by 5), `gpu_used` | the engine's defaults: how long a review takes on real machines, by settings and cores |
| `gpu_test` | Auto's first test of a GPU | `gpu_outcome` (faster, slower), `gpu_ratio` (the GPU's speed over a worker's), `gpu` (maker and kind, as WebGPU gives them), `network` | the GPU's default, and whether it pays off on laptops and phones |
| `engine_error` | the engine fails | `error_kind` (load: the engine or a network of a page did not load, the Board editor's too, or the engine failed in the check of a record, a position, a file or a link that the player brought, or of the kept board's start, or as it read the Board editor's position, or a line brought to Openings, or a game or a kept line as a review or a board opened, rules: the rules refused a review's game, gpu: the GPU did not start, or it left the pool, practice: Practice's rules engine or its bot did not start, the bot stopped, the page could not make the game, or its code failed in the save of a game that ended, worker: a search worker failed for good), and `rerun` for a worker that failed after it loaded (succeeded, failed, cancelled: how the task that ran on it ended) | reliability |
| `setting_change` | an engine setting changes | `setting`, `setting_value`, `setting_scope` (browser, or game: the network or the depth of a game that keeps its own, and the network of an Analysis board that keeps its own, from an analysis file, design 21) | whether the defaults fit |
| `feature` | a feature's first use in a review, or on the Analysis board or in Openings in a visit | `feature_name` (the feature, below) | what to keep, to improve, or to explain |
| `export` | an export, from the review or the Analysis board (the page's address tells which) | `export_kind` (share_link, review_file, analysis_file, record_copy, record_file, partner_save: the review file saved to a partner site, design 18), `link_length`, `link_too_long` | whether players share, and whether links fit a Discord message |
| `game_delete`, `game_delete_cancel` | a game deleted after its question (design 11), or the question answered with Cancel, Escape or a click outside it. A click outside or on Cancel within 500 ms of the question's opening, the second click of a double click, counts as neither | none | how often players delete games, and how often the question stops a delete |
| `practice_start` | a practice game starts (design 24), once the bot has the game: a new one, one from the Analysis board's Play, or one kept from an earlier visit | `practice_from` (new, analysis_board, set_up_start: the Analysis board's Play from a set-up start, resumed), `network`, `bot_visits`, `bot_variety` (low, medium, high), `practice_side` (blue, red: on each site, blue is the player who moves first, so blue is White on Mistak), `bot_form` (gpu, cpu, single), `cores` | which settings players choose: the defaults, then the levels; and whether the bot starts on their machines, in which form |
| `learn_end` | learning from mistakes ends, after one try or more (design 35, item 6): the mode closes or reaches its end, or the page goes. It goes once for each time that the mode was open. A try is a whole turn, or an edge with Review by at Edge, also one that has no verdict yet | `learn_side` (blue, red: on each site, blue is the player who moves first), `learn_unit` (turn, edge), as ranges `learn_moments` (the mistakes to find), `learn_solved`, `learn_shown` (the solution shown), `learn_skipped`, `learn_tries` (the tries with a verdict) and `learn_hints`, and `verdict_seconds` (the average wait for the verdicts that needed a search, as a range; none where none did) | whether players finish, whether the margin for a good turn is too strict, whether the hints help, and whether the wait for a verdict is bearable |
| `practice_end` | a practice game ends: by the rules, by Resign, or by Abort. Not a game whose bot started in no form (design 24, item 14): it sent no `practice_start`, and its error report (`engine_error`) tells of it | as `practice_start` but `practice_from`, and `practice_outcome` (won, lost, draw, resigned, aborted: the player's), `edges`, `practice_takebacks`, `bot_seconds` (the bot's average seconds a turn, as a range; none before its first turn) | the levels: which settings players beat, lose to, or give up on (design 24's games by setting); and whether a number of visits is bearable on a machine |
| `support_open` | the Support Us dialog opens: Ko-fi's tip panel (design 22) | none | whether visitors open it. The tips are counted on Ko-fi: its panel is Ko-fi's page, which the site cannot see into |

The features, by their `feature_name` (`ReviewView.svelte`, `used`). Each counts once in a review, at its first use:

| `feature_name` | The use |
|---|---|
| `candidate played` | a candidate of the engine played, from the Analysis table or by a double click on the board |
| `listed line played` | an edge of the listed line under the Analysis table played. Not "Show the solution" of learning from mistakes, which `learn_end` counts |
| `engine line played` | an edge of the engine's line played |
| `own edge played` | an edge drawn on the board by the player. Not an edge of a try in learning from mistakes, which `learn_end` counts |
| `learning started` | learning from mistakes opened, on a side's mistakes (design 35) |
| `note drawn` | a note drawn on the board |
| `quality evaluated` | "Evaluate quality" chosen in a move's menu (a variation's, or any on the Analysis board) |
| `main line made` | "Make main line" chosen on the Analysis board (design 21) |
| `branch promoted` | a variation promoted in its menu |
| `branch deleted` | a variation deleted |
| `image copied`, `image saved` | "Copy static" or "Save static" chosen in a move's menu ("Generate image"), or the note's "Save image" (design 07, item 17) |
| `animated image saved` | "Save animated" chosen in a move's menu ("Generate image", design 07, item 17) |
| `keys list` | the list of keys opened (`?`) |
| `threat shown` | the threat shown, by its switch in the engine header or the key x (design 31) |
| `chart jump` | a click on the Advantage or the Difficulty chart, to go to a position |
| `chart advantage`, `chart difficulty` | the chart's tab chosen |
| `book opening row`, `book trap row` | a click on the Report's opening row or on a trap's row, which goes to the position and turns the book on (design 32, item 4) |
| `book shown` | the book's table turned on by its switch or the key o, in the review or on the Analysis board: where the book opens (design 32, item 3) |
| `book move played`, `book refutation played` | a row of the book's table played, or a trap with its refutation ("Play the refutation"): in the review, on the Analysis board and in Openings |
| `fold opened`, `back to main line` | in Openings, a fold of the move list's book tree opened, or "Back to the main line" (design 32, item 5) |
| `snapshot opened` | a review by an earlier engine opened as it was (design 20) |
| `review again` | Review again chosen on a review snapshot |
| `display` and a setting | a display setting changed, by its name in `src/lib/review/display.ts`: `display judge`, `display reviewFor`, `display win`, `display layers`, `display scoreLine`, `display areaLine`, `display lineSteps`, `display branchForm`, `display marks`, `display bookMoves`, `display notes`, `display previewMoves`, `display previewBranches`, `display sound`, `display moveSound`, `display volume` |

In Practice (design 24), each once in a game: `practice komi` (a game that starts with a komi), `practice takeback`
(a takeback), `practice look back` (a step back to an earlier position), `note drawn`, `practice bar`, `practice area`
and `practice direction` (the points bar's display settings), and `display` and a setting for the review's display
settings that Practice shares (`display layers`, `display sound`, `display moveSound`, `display volume`). The page's
address tells Practice's from the review's.

A property of the visitor, `games_stored`, comes with every later event of the page after the Review tab sets it: how
many games the browser keeps, as a range. It is a PostHog super property (`register`), which cookieless mode keeps in
the page's memory. It is not a person property: the site makes no person profiles (`person_profiles: 'never'`), as
PostHog advises for cookieless mode.

### Error reports

Both sites send their errors to PostHog's error tracking, as error reports (the event `$exception`). The reports
follow the events' rules: no cookie, nothing in the browser, and so no consent.

1. **The page's uncaught errors** and its unhandled promise rejections go by PostHog's exception autocapture
   (`capture_exceptions` in `packages/site/src/posthog.ts`). The console's errors do not go. The init option wins over
   the project's setting, so the reports need no setting in PostHog. An error before the analytics start does not go:
   until then, the page's address can hold a game (design 22). The report of an unhandled rejection follows the rule
   for a page that goes (item 8). An uncaught error's report goes at once.
2. **The engine's caught failures** go by `engineError`, which sends the event `engine_error` and the error report
   (PostHog's `captureException`) with the same `error_kind`: `load`, `gpu`, `practice` and `worker`. The event stays
   beside the report. The reliability report counts it, and PostHog can suppress the reports. Its limit on the reports
   of one error type is only on those that it takes by itself (item 1), of which 9 go in a burst. `captureException`
   does not ask that limit (posthog-js 1.447.4). It asks only the client's limit on all events together.
   - A search worker that fails for good after it loaded (it ran out of memory, or its module broke) sends one
     `worker` report. The analysis pool starts another worker in its place and runs the task once more. So the panel
     shows no error when the second run succeeds. The report goes when the task ends, and its `rerun` tells how the
     task ended: `succeeded`, `failed`, or `cancelled`. A task is cancelled when the player leaves the position or the
     page before it runs again.
   - The pool also starts workers after its own start: in place of one that failed, for more workers, or again after
     an idle release. Such a worker that fails while it loads sends one `worker` report with no `rerun`, because no
     task ran on it. A worker that fails in the pool's start makes the start fail, and the page sends the `load`
     report.
   - A Board editor whose engine does not start sends one `load` report. So does an engine that starts there and then
     fails as it reads a position: one report for each load of the page, however often the position changes after it. A
     page that the player has left sends no report. One `load` report also goes for an engine that fails as it reads a
     line brought to Openings, as it reads the game, the board's start or a kept line while a review, the Analysis
     board or Openings opens (`GameAnalysis.openFailure`), or in the check of what the player brings (`reportCheck`,
     `packages/site/src/checkReport.ts`):
     - on the Analysis board, a record, a position, a shared analysis or an analysis file, and the Import dialog's
       position and moves. The dialog counts no `import_failed`, but it sends the report.
     - on the import page, a record. In the Review tab, a record or a review file, and an analysis file when the
       engine's manifest does not load.
     - a shared review, and a review that a partner's page sends.

     The page shows the site's line, and the engine's own words go in the report only. A refusal by the rules sends no
     report. When the engine fails in Practice's check of a kept start, Practice sends its `practice` report.

     One failure sends one report. Hedge School's board checks a link's record or position in a rules worker of its own.
     An engine that does not start fails that check and the board's start, and only the start sends the report. An
     engine that starts, and then fails both that check and the board's start, sends the check's report only. The
     other sites do the same. Several kept lines that the engine fails to read in one opening are one failure, and the
     first one goes in the report. A failure at the start or in the check stands for the kept lines too. In Openings
     the report of the start or of a kept line stands for the book's main line and the line brought too.

     The Analysis board also checks the set-up start of the board kept in this browser (design 21, item 9), and the main
     line of a shared analysis or of an analysis file (design 21, item 5). An engine that fails in one of these two
     checks refuses nothing: the board opens, and the page shows no line. The failure sends a `load` report once the
     board's lines have loaded (`boardOpens`, `packages/site/src/checkReport.ts`). Another failure of the engine in the
     same opening sends its report in place of this one: in another check of what the player brings, at the board's
     start, or at a line of the board. A limit: when the page asks if a board brought may replace the kept one, the
     report waits for the player's answer. A player who leaves at that question sends none.
   - The GPU sends one `gpu` report when it does not start, when a search on it fails (not by the engine's reply) and
     it leaves the pool, and when its module is of another search than the workers' (their results would mix in the
     store). The workers then do all the searches.
   - A review whose game the rules refuse (`rules`) sends only the event: the fault is in the game, not in the site.
     A review whose engine fails as it reads the game sends the `load` report, and no `rules` event (`reviewOpens`,
     `packages/site/src/checkReport.ts`). An engine that fails at a kept line of a game whose record the site refuses
     is a second fault, and sends its report too. The event and the report do not wait for the network, because the
     page already says why the game does not open, and the player can leave.
   - Practice's rules engine that does not start, or that fails in the check of a start brought, sends one `practice`
     report. No game can start then (design 24, item 14).
   - A game that the page cannot make sends one `practice` report, and the settings card says so (design 24,
     item 14).
   - A practice game reports its first error, from the game itself. A kept start or kept moves that the rules refuse
     stop the game with no report and no event.
   - A failure that comes because the page goes sends no event and no report (item 8). When a visitor leaves a page
     while its engine's files download, the browser stops the download, and the page sees a failed fetch. That is not
     the engine's failure, and the reliability report must not count a visitor who left early. A page also ends its
     engine as it goes, and a check that still waits for an answer then sends no report (`reportCheck`, and Practice's
     `mount` in `packages/practice/src/page.svelte.ts`).
3. **The site's other caught failures** go by `siteError`, which sends the error report only, with its `error_kind`:
   `page` (a page that failed, which the site's error page shows in its place: SvelteKit gives the error to each
   site's `handleError`, which gives it to `pageError`), `image` (an image of a line that the site did not make, in
   the review, on the Analysis board or in Openings), `export` (an export of the Export menu that did not complete)
   and `delete` (the practice games that the Privacy page did not delete, or a game of the Review tab's list that the
   browser did not delete). They are not the engine's, so no `engine_error` goes: the reliability report counts the
   engine. The page shows the site's own line, in strict Simplified Technical English (design 22, item 5; design 07,
   item 17; design 13, item 2; design 25), and the error's message goes into the report only. A failure that the
   player can mend, and that is no fault of the site's, sends no report: its error carries its own line (`LineError`,
   `packages/site/src/lineError.ts`), such as a browser that blocks a partner's tab (design 18). An engine that fails
   during an export is an `export` too: the menu shows the engine's line, and the report's cause holds the text of the
   engine's own error.
4. **Every event loses a game before it goes** (`packages/site/src/scrub.ts`, PostHog's `before_send`). A report
   holds text that the site does not write: the error's message, the stack's addresses and the page's address. So the
   rules apply to each string of each event, the properties that PostHog's client adds too:
   - the text of each record that the page read, with no quotes too, and as an address spells it: each tag's value
     (the players' names, the event's name) and each comment's text. The record's one reader notes them as it reads
     (`readRecord`, `packages/record/src/texts.ts`), so each page that reads a record notes its texts with no call of
     its own. The packed link of a shared review or board (`decodeShare`) notes its tags too. A text goes as a whole
     word. A value of one character (PGN's "?" and "-" for none too) and a plain number stay: they would remove
     letters and digits from every report. This rule goes first, so that a tag's address goes whole.
   - the part of an address after its `#`, unless it names only a kept game's id and a place (`#game=`, `at`): a
     record, a packed review or analysis, or a tool's game is there (design 22). The part goes to the address's end,
     to the first space or character that a browser encodes there: a record's `'`, `(` and `)` can stand in it as
     they are. A stack's line and column stay, and so does the bracket or quote that closes the address.
   - quoted text, in each kind of quotes: a record's tags hold the players' names in quotes, and a browser quotes the
     text that it cannot read (JSON.parse's message holds a file's content).
   - a record's moves: a turn's number and a dot, then the moves, each a word with a digit in it.

   Each goes as "…", so that a report shows where text was. The message's other words stay, so the report still says
   what failed.
5. **What the rules miss:** a value of one character or a plain number, and a typed text of a record that the page
   did not read, in an error's message with no quotes. The sites' own messages put no such text there, but a
   library's message or a partner site's message can hold any text.
6. **The check:** `packages/record/src/texts.test.ts` fails when other code in the sites or the packages reads a
   tag's value from a record's text, with a regex that captures it. Such code would skip the reader's note. A reader
   that works without a regex, such as the packed link's, notes its tags itself, and its own test checks that.
7. **The privacy pages** of both sites say what a report holds and what the site removes from it.
8. **A page that goes.** When a visitor leaves a page while something loads, the browser stops the request, and the
   page can see a failure. That is not a failure of the engine or of the site. `engineError`, `siteError` and the
   report of an unhandled rejection (`holdRejections` in `packages/site/src/posthog.ts`) read the page's events
   (`packages/site/src/leaving.ts`), so the rule is the same on each page of each site:
   - After `pagehide`, the page has gone: the report does not go. Chromium stops a fetch just after `pagehide`. It
     gives the page no error for a module (a page's code) that the leave stops.
   - After `beforeunload`, the visitor started to leave: the report waits up to 10 seconds. If `pagehide` comes in
     that time, the report does not go. Otherwise the visitor stayed, and the report goes. WebKit stops a fetch and a
     module just after `beforeunload`, before the next page starts. It also stops them for a link that opens no page
     (a download, or an answer with no content). Then the page stays with an engine that did not start, or with a
     request that failed, and that real failure goes after the wait. The 10 seconds give the next page time to
     answer: web.dev calls a time to first byte over 1.8 seconds poor.
   - A page that comes back from the back/forward cache (`pageshow`) reports again at once.

   PostHog's own report of an unhandled rejection waits before PostHog's client makes it, not in `before_send`.
   `before_send` must answer at once, and its event does not say that the error was a rejection.

   A report that goes after the wait holds the same error. PostHog's client adds the time and the page's address when
   the report goes. If the visitor opens another page of the site during the wait, the report names that page.

   The rule has known limits, so the reports can count a few failures wrongly:
   - A real failure in the 10 seconds after a `beforeunload` that did not lead away waits. If the visitor then leaves
     before the 10 seconds end, the report does not go.
   - A real failure that comes between the start of a leave and the next page does not go: the page cannot tell it
     from a stopped request.
   - In WebKit, a next page that takes more than 10 seconds to answer lets the report of the stopped request go.
   - Safari on iOS sends no `beforeunload` (MDN's browser compatibility data), and the browsers on iOS use WebKit. If
     WebKit on iOS stops the request at the start of the leave, as on a computer, the report goes there. This is not
     measured.
   - Firefox is not measured. The rule covers it if it stops the request as Chromium or WebKit does.

## Using it

### The setup in PostHog

PostHog keeps every property of every event, and its insights can filter and break down by any of them with no step
to register them. So the site's events need no setup in PostHog. The project's settings, once
(`https://us.posthog.com/settings/project`):

- **Cookieless tracking:** Settings → Project → Web analytics → **Enable cookieless tracking**, on. Without it,
  PostHog drops the events of the sites' cookieless mode.
- **Internal traffic:** Settings → Project → **Filter out internal and test users**: the entry "event property
  `internal` **is not set**" (item 6). Each entry keeps the events that match it, so the events that carry `internal`
  drop out ([posthog.com/docs/data/test-accounts.md](https://posthog.com/docs/data/test-accounts.md)). An insight
  then takes the filter with its switch of the same name, which **Enable this filter on all new insights** turns on.
  [docs/hosting.md](../hosting.md), section 4, gives the steps.
- **Error tracking:** the reports show in **Error tracking**. The project's setting "Exception autocapture"
  (Settings → Project → Error tracking) can stay as it is: the sites' init option wins over it. A suppression rule
  there drops the reports of one error.
- **The data's time:** PostHog's free plan keeps a year of data (posthog.com/pricing). A year compares a release with
  the months before it.

PostHog shows the events in **Activity** at once.

### The reports

Six reports answer the questions of the events table. Each report below gives what it shows. Each row of a report's
table is one insight: its kind (a **Trends** insight counts events or visitors, a **Funnel** follows visitors through
steps), its events, its breakdown and its filter. **Visitors** counts PostHog's daily hash: one visitor for each
browser and day (design 11).

The insights are on PostHog's dashboard "Site reports: Hedge School and Cyanotype", one group of tiles for each
report. Each insight's name and description say what it shows ("Worker speed by number of cores"), with no report's
number. Each one has the filter of internal and test users on, and shows the last 30 days. A Trends insight with a
breakdown is a table, which gives each value over the whole range. [docs/posthog/README.md](../posthog/README.md)
gives the dashboard's address and how to change an insight, and [docs/posthog/reports.json](../posthog/reports.json)
records each insight's definition as PostHog holds it, with its report and its row here. A change to a table here goes
there too.

Two rows are not in PostHog as the tables write them:

- **The funnel's step "Game in":** a funnel's step takes one event, not two. The step takes all events, with the
  filter `event in ('import_game', 'load_saved')` (a HogQL expression) and the filter on `$pathname`. It counts the
  same events.
- **The breakdown by `setting_value` (report 5, "Changes"):** PostHog gives each property one type, from its first
  values. `setting_value`'s first values were `true` and `false`, so its type is Boolean, and PostHog reads each other
  value (`512`, a network's name) as none. The insight breaks down by the HogQL expression
  `JSONExtractString(properties, 'setting_value')`, which reads the value as the event sent it. The property's type
  in PostHog's data management stays as it is.

#### 1. Funnel: where do players drop off?

The funnel shows where players stop, from the Review tab to the review's export. It follows the review only: its
second step takes the imports and the loads to the review, and its export step the exports there. A game imported or
loaded to the review counts on the review's page (`/review`), and one to the board on the board's. A game from
outside, a tool's or another site's link, counts on the import page (`/import`), where it arrives. A visit of that
page with no game goes to the tools, and sends no page view of `/import` (design 22).

| Step | Name | Condition |
|---|---|---|
| 1 | Review tab | `$pageview` with `$pathname` = `/review` |
| 2 | Game in | `import_game` or `load_saved`, with `$pathname` = `/review` or `/import` |
| 3 | Review open | `review_open` |
| 4 | Review done | `review_done` |
| 5 | Export | `export`, with `$pathname` = `/review` |

| Insight | Kind | Steps | Breakdown |
|---|---|---|---|
| From the visit | Funnel | 1 to 5 | none |
| By way in | Funnel | 2 to 5 | `import_source` |
| By load | Funnel | 2 to 5 | `load_source` |

"By way in" and "By load" start at the same step, which takes the imports and the loads. Each one takes its
breakdown's value from the event of that step (PostHog's attribution to a step). PostHog's default, the first touch,
takes the first value of any of the visitor's events, so it can give one way in the review of another. So a load
shows under "By way in" with no `import_source`, and an import under "By load" with no `load_source`. A visitor who
brings in games in two ways counts under each of them.

A player who opens a game kept from an earlier visit has no import, so the funnel shows players' first reviews best.
The daily hash ends a visitor's funnel when the day changes, so a review that runs past it counts as a drop.

#### 2. Engine defaults: are they right?

How long reviews take, by their settings and by the visitors' machines.

| Insight | Kind | Events | Value | Breakdown |
|---|---|---|---|---|
| Time by settings | Trends | `review_done` | the average of `review_seconds` | `depth`, `network`, `cores` |
| Minutes | Trends | `review_done` | count | `minutes`, `depth` |
| Machines | Trends | `review_done` | the average of `worker_speed`, and the count | `cores` |
| Started and ended | Trends | `review_open`, `review_done` | count | `depth` |

At a depth with many starts and few ends, players do not wait for the review. That depth is too deep for a default.
The machines' speeds size the pool of workers.

#### 3. GPU: does it pay off?

Whether the GPU is faster than a worker, for each kind of GPU.

| Insight | Kind | Events | Value | Breakdown |
|---|---|---|---|---|
| GPU tests | Trends | `gpu_test` | count, and the average of `gpu_ratio` | `gpu`, `gpu_outcome` |

#### 4. Features: which earn their place?

How many players use each feature, against how many players open a review. `$pathname` tells the review's features
(`/review`) from the Analysis board's (`/analysis`).

| Insight | Kind | Events | Value | Breakdown |
|---|---|---|---|---|
| Feature users | Trends | `feature` | visitors | `feature_name`, `$pathname` |
| Review users | Trends | `review_open` | visitors | none |
| Board users | Trends | `analysis_open` | visitors | none |
| Editor users | Trends | `editor_open`, `editor_analyze` | visitors | none |
| Mistakes solved | Trends | `learn_end` | count, and visitors | `learn_moments`, `learn_solved`, `learn_shown` |
| Tries and waits | Trends | `learn_end` | count, and visitors | `learn_tries`, `learn_hints`, `verdict_seconds` |

"Mistakes solved" shows whether players finish: far fewer mistakes solved or shown than there were to find says that
they stop early or skip. "Tries and waits" shows what it costs them. Many tries say that the margin for a good
turn may be too strict. `learn_tries` at 0 is a time with no verdict: the player left in the first wait, or the engine
was off. How many players start is in "Feature users" (`learning started`).

#### 5. Settings: do the defaults fit?

Which engine settings players change, and to what, on the review's page and on the Analysis board. A setting that most
players change away from its default asks for another default.

| Insight | Kind | Events | Value | Breakdown |
|---|---|---|---|---|
| Changes | Trends | `setting_change` | count, and visitors | `setting`, `setting_value`, `$pathname` |

#### 6. Imports and exports: do they work?

How games come in, to the review and to the Analysis board, what fails, and what goes out.

| Insight | Kind | Events | Value | Breakdown |
|---|---|---|---|---|
| Ways in | Trends | `import_game` | count, and visitors | `import_source`, `import_to` |
| Failed imports | Trends | `import_failed` | count | `import_source`, `import_failure`, `import_to` |
| Loads | Trends | `load_saved` | count, and visitors | `load_source` |
| Failed loads | Trends | `load_failed` | count | `load_source`, `load_failure` |
| Share links | Trends | `review_share_open` | count | `network_found`, `same_engine` |
| Old tools | Trends | `tool_out_of_date` | count | `stale_tool`, `$pathname` |
| Missing games | Trends | `game_missing` | count | none |
| Browsers that keep nothing | Trends | `store_refused` | count, and visitors | `store_failure`, `$host` |
| Exports | Trends | `export` | count, and visitors | `export_kind`, `$pathname` |

Each site's events carry its host (`$host`): a breakdown or a filter on it parts Hedge School's events from
Cyanotype's.

### Reading it

- **Few players, so signals, not proof.** The early access is a Discord's worth of players. A difference between two
  groups of ten says little. Read the numbers beside what players say in the Discord.
- **Releases in order:** the footer names each release's commit. Compare a report's weeks before and after a release.
- **Visitors by the day:** PostHog's hash changes each day, so a visitor who comes back on another day counts again,
  and returns cannot be told from new visitors (design 11).
- **Blockers:** the sites send PostHog's requests to their own address, and a Pages Function passes them on to
  PostHog (design 11, item 7). So a blocker whose list names PostHog's hosts does not stop them: AdGuard's tracking
  protection list and Firefox's strict tracking protection did, and those visitors were in no count. uBlock Origin's
  default lists did not. The reason is design 27, item 6. A blocker that lists the site's own path for PostHog still
  stops them. The site does not ask those visitors to allow it (design 27, withdrawn).
- **Most worth having:** `review_done`'s minutes and speed by machine, which no feedback gives.

## Why

- **One event for each decision,** so that the data answers a question asked before it came, and the site collects
  nothing for its own sake.
- **Ranges,** so that a rare count (a machine of 64 cores, a game of 7 edges) does not set a visitor apart, and the
  reports group well.
- **The game's id after the `#`:** the site's promise is that neither service sees a game. An id made from the moves
  does not show the game, but it ties each page view to one game, and the reports gain nothing from it.
- **A feature once in each review:** the question is how many players use it, not how often.
- **A flag in the browser for internal traffic:** PostHog's
  [filter of internal and test users](https://posthog.com/docs/data/test-accounts.md) takes any event property, Google's
  [internal traffic article](https://support.google.com/analytics/answer/10104470) let a site add `traffic_type` to its
  events itself, and Plausible (`plausible_ignore`) and Matomo (a cookie that ignores the visits) use a flag in the
  browser too. The flag changes only its own browser's events, so it needs no secret.

## Alternatives

- **The page views alone:** they cannot answer whether a review finishes, or how long it takes.
- **Cloudflare's service for the events:** it takes none.
- **The game's id kept in the query, removed from each page view by hand:** a later change of the client's options
  could send it again, and Cloudflare's service and the server's logs would still see it.
- **Exact numbers for every count:** a scatter of values that groups badly and could set a visitor apart.
- **An IP rule for internal traffic,** Google Analytics' own way: the owner's machine goes through Cloudflare WARP.
  WARP changes its addresses and shares them among its users. So a rule misses the owner's visits, and it can catch
  other people's visits.

## Consequences

- A review's address is `/review#game=ID`. Older addresses keep working.
- A new event or parameter goes into this document, and into the reports that need it. It goes into the
  privacy page only when it is a new kind of event, or when it holds something that the page does not name.
- The owner sets the flag of internal traffic once in each browser, and the project's filter of internal and test
  users once ("The setup in PostHog"). A browser without the flag counts as before.

## Where it is

- `src/lib/analytics.svelte.ts` (`track`, `trackOnce`, `setVisitor`), Hedge School's analytics of
  `packages/site/src/analytics.svelte.ts`. The ranges: `packages/site/src/measure.ts`, tested in `measure.test.ts`
  beside it. PostHog's client: `packages/site/src/posthog.ts`. Cyanotype has the same, with its own keys (design 33,
  "Analytics"). The check in a browser: `tests/analytics.spec.ts`.
- The flag of internal traffic: `src/lib/internalTraffic.ts`, Hedge School's key of
  `packages/site/src/internalTraffic.ts`, tested in `src/lib/internalTraffic.test.ts`. The site reads the address's
  parameter as it starts, in `src/hooks.client.ts`.
- The events: `packages/import/src/importEvents.ts` (the imports and loads), with Hedge School's sources in
  `src/lib/game/sources.ts`, `packages/review/src/ReviewTab.svelte` (the Review tab's imports and loads, deletes,
  `games_stored`), `src/lib/review/Arrival.svelte` (the tools' imports, the share links' and partners' loads),
  `src/routes/analysis/+page.svelte` (the board's imports and loads, `analysis_open`),
  `src/routes/openings/+page.svelte` (`openings_open`, `openings_positions`, Openings' features),
  `src/lib/book/place.svelte.ts` (`book shown`), `src/routes/review/+page.svelte`
  (the review's events, settings, features, `game_missing`, the address), `packages/review/src/ReviewView.svelte`
  (`onfeature`, `onlearnend`), `packages/review/src/learn.svelte.ts` (when `learn_end` goes) with its parameters in
  `packages/review/src/learnEvents.ts`, tested in `learn.test.ts` beside them,
  `trackExport` in `src/lib/game/sources.ts` (`export`, from the Export menu, on
  `packages/review/src/exportEvents.ts`), the settings' changes in `src/lib/analysis/settingChanges.ts` (on
  `packages/analysis/src/settingChanges.ts`),
  `packages/analysis/src/gpu.svelte.ts` (`gpu_test`, the GPU's failure), `workerSpeed` in
  `packages/engine/src/pool.ts`, `packages/practice/src/page.svelte.ts` and `src/routes/practice/+page.svelte`
  (Practice's events and features), with their parameters in `packages/practice/src/practiceEvents.ts`
  (`practiceParams`, `practiceEndParams`, with the networks' names that each site gives, tested with Hedge School's
  in `src/lib/practice/practice.test.ts`).
- The error reports: `engineError` in `packages/site/src/analytics.svelte.ts`, the scrubbing in
  `packages/site/src/scrub.ts`, tested in `scrub.test.ts` beside it. The texts of the records that the page read:
  `packages/record/src/texts.ts`, with the check that the reader is the one code that reads a tag's value in
  `texts.test.ts`. The check in a browser, on both sites: `tests/error-reports.spec.ts`. The rule for a page that
  goes: `packages/site/src/leaving.ts`, tested in `leaving.test.ts` beside it, and in Chromium and WebKit on each
  site: the Analysis board's engine in `tests/engine-leave.spec.ts`, and the site's other requests in
  `tests/site-leave.spec.ts`.
- The privacy page: `src/routes/privacy/+page.svelte`.
- The reports in PostHog: [docs/posthog/](../posthog/README.md), the record of the dashboard and its insights.

## Log entries

- [decisions/product.md](../decisions/product.md): "Events for the decisions that wait on data" (2026-10-13).
- [decisions/product.md](../decisions/product.md): "Links from another site, and reviews saved back" (2026-10-13): the
  import's parameter renamed `import_source`.
- [decisions/product.md](../decisions/product.md): "The explorations in Google Analytics" (2026-10-13).
- [decisions/product.md](../decisions/product.md): "Analytics parameters named by their subject, and the data collection
  settings" (2026-10-14).
- [decisions/product.md](../decisions/product.md): "A question before the practice games' delete, and the cancelled
  deletes counted" (2026-10-17).
- [decisions/product.md](../decisions/product.md): "The owner's visits marked as internal traffic" (2026-10-17).
- [decisions/product.md](../decisions/product.md): "Openings, the book's own page, on the test book" (2026-11-04): the
  book's counts.
- [decisions/product.md](../decisions/product.md): "The review's custom depth up to 16,384 visits" (2026-10-18): the
  review's minutes past 60 in three ranges.
- [decisions/product.md](../decisions/product.md): "The Privacy page says what goes where, in less detail"
  (2026-10-22): the page names the kinds of events, not each event.
- [decisions/product.md](../decisions/product.md): "PostHog in place of Google Analytics" (2026-11-09): the events go
  to PostHog, and the explorations become PostHog insights.
- [decisions/product.md](../decisions/product.md): "Error reports to PostHog, without the games" (2026-11-16).
- [decisions/product.md](../decisions/product.md): "The six reports as PostHog insights" (2026-11-19).
- [decisions/product.md](../decisions/product.md): "A page left while its engine downloads sends no engine failure"
  (2026-12-12).
- [decisions/product.md](../decisions/product.md): "A page left while something loads sends no error report"
  (2026-12-27).
- [decisions/product.md](../decisions/product.md): "The counts of learning from mistakes" (2026-12-24): `learn_end` and
  the feature `learning started`.
