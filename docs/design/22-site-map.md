# The site's pages and their addresses

**Status:** in force. **Decided:** 2026-10-14. `/import` for every game from outside: 2026-10-19.

## Context

The review was first the site's only tool, so one page took every game that came in: `/import`, from the meaf.us
tools, from other sites' links, from shared reviews and from partners' pages. It also showed how to install the meaf.us
tools. The Analysis board (design 21) is a second place for a game to go, and Practice, the puzzles and the lessons
will add more. A page whose name says "import" cannot say where the game goes. Later, a game from the tools came to
ask where it goes (design 21): with that choice, "import" again names what the page does.

## Decision

1. **Each page takes its own way in,** after the `#` of its address, as Lichess's pages take theirs in the path
   (`/analysis/pgn/…`, `/analysis/<FEN>`, `/editor/<FEN>`, its routes file). The import page takes the games that
   come in from outside for the review (item 4):

   | Address | Opens |
   |---|---|
   | `/import#tool=…&v=…&site=…&at=…&record=<record>` | a game from the bookmarklet or the userscript on meaf.us or strategyjam.org (design 11): the player chooses the review (the game kept, then reviewed) or the Analysis board at `at` (design 21) |
   | `/import#record=<record>` | the game kept, then reviewed: from another site's link (design 18) |
   | `/import#<record>` | an older tool's bare record: the same choice as for a tool |
   | `/import` | the tools page |
   | `/review#game=<id>` | a game kept in this browser |
   | `/review#packed=<code>` | a shared review: its game, variations and engine settings (design 13) |
   | `/review#from=<origin>` | a review that a partner's page kept, sent back by window messages (design 18) |
   | `…&save=<url>` | with `record=` or `from=`: the partner's page that "Save to" opens (design 18) |
   | `/review#tool=…` | the import page's choice, for a tool from before the import page (item 4) |
   | `/analysis` | the Analysis board kept in this browser |
   | `/analysis#record=<record>` | the record's line on the board, not kept as a game |
   | `/analysis#position=<position>` | a set-up start, from the board editor or another site; with `record=`, the record's start |
   | `/analysis#packed=<code>` | a shared analysis, or an analysis file loaded |
   | `…&at=<n>` | the position the board opens at: n edges from the start |
   | `…&via=<source>` | the way in that this site's own page names: a pasted record, a tool's game, an analysis file, the board editor, Openings. The analytics count it (design 17). The board's failure line reads it too (`boardAgain`), to say whether the player opens the link again or loads the page again |
   | `/openings` | Openings, the opening book's page (design 32): its board kept in this browser, at its last position |
   | `/openings#record=<record>` | a line from the start in the book's tree, at its end: "Study in Openings" in the review and on the Analysis board |
   | `…&at=<n>` | Openings' position: n edges from the start |
   | `/editor` | the board editor, at the position it was left at |
   | `/editor#position=<position>` | the board editor at a position: the Analysis board's position on screen |
   | `/practice#record=<record>` | a game against the bot after the record's moves: the Analysis board's Play (design 24) |
   | `/practice#position=<position>` | a game from a set-up start; with `record=`, the record's start |

   Later pages take theirs the same way.
2. **A parameter is named by its payload's format,** not by how the link was made. Excalidraw's `#json=` and
   Lichess's `/analysis/pgn/` name theirs so.
   - `record`: the notation's text, readable, which anyone can write.
   - `packed`: Hedge School's compact form of a record and its lines (share.ts), which only Hedge School writes.
3. **The payload stays after the `#`:** a browser never sends that part of an address to a server, and Google Analytics
   does not record it. The analytics start only once a page has taken a game out of its address (`holdsGame` in
   `packages/site/src/addressHash.ts`): a kept game's id and a place on the board name no moves, and may stay. This
   departs from Lichess, whose paths carry the game: Hedge School keeps players' games out of its host and its analytics
   (designs 11 and 17).

   The address changes in the page's own entry of the history, and that entry keeps the router's state. By that state
   the router shows the page again at Back and Forward. Practice, the arrival step and the board editors call
   `takeHash` (`packages/site/src/takeHash.ts`), which has changed the address when it returns. Other pages, such as
   the Analysis board and the jam sites' import pages, wait for SvelteKit's own `replaceState`.
   `scripts/history-state.test.mjs` refuses a new call that drops the state.
4. **`/import` takes every game that comes in from outside for the review,** in the review's arrival step
   (`src/lib/review/Arrival.svelte`):
   - **A tool's game** (`tool=`, from the bookmarklet or the userscript, or an older tool's bare record): the page asks
     the player where the game goes, the review or the Analysis board (design 21).
   - **Another site's link** (`record=`, with a partner's `save=` or not, design 18): the page keeps the game and
     opens its review at once, with no choice. Partners' links were `/import#record=…` first, and partners were not
     told of a move to `/review`, so the link stays here.
   - **A partner's older link to `/import#from=…`** still opens its review: the arrival step takes the review's own
     ways in here too. `/import` with no game goes to `/tools`, and so
     does Back to an import whose game has left the address.
   - **The analytics:** the layout starts none on `/import` (`layoutStartsAnalytics` in
     `packages/site/src/addressHash.ts`, the one rule of every site's layout). The arrival step starts them once the
     game has left the address, and counts the import there (`import_game`, design 17). With no game, the page counts
     nothing: the tools page counts the visit. The page carries `noindex` (design 23).
   - **`/review` takes only its own ways in** (`reviewArrives` in `packages/import/src/importHash.ts`): `game=`,
     `packed=`, `from=`, and `tool=` for a tool from before the import page, a userscript that Tampermonkey has not yet
     updated. That game shows the choice and the notice to update the tool, and counts `tool_out_of_date` (design 17) on
     `/review`: there, every tool's game is from a tool older than the import page. The review's choice can go when that
     count on `/review` stops (exploration 6, the tab **Old tools**, by page). A record on `/review` (`record=`, or a
     bare one) gets the Review tab, and the analytics wait while it stays in the address. An address pasted over the
     open page (a change of the `#` alone, with no load) opens as on a fresh load: another game, or a way in that the
     review takes first, loads the page again (`otherGame` in `src/routes/review/+page.svelte`).
5. **The pages:**
   - **The header:** Practice, Review, Analysis, Openings (later Puzzles, Learn), then Tools, The notation, About and
     "Support Us". Openings, the opening book's page (design 32), shows only in a build that serves the test book
     (`OPENINGS` in `src/lib/edition.ts`), until the engine's book comes. With it, the links and "Support Us" still
     fit one row from 1,024 pixels, which the layout test checks. Practice
     comes first, as play comes first on Lichess: a game against the bot is the quickest way to begin. Tools is
     in the header because a player of meaf.us or strategyjam.org comes back to it for the bookmarklet or the
     userscript. It shows from a tablet's width: the tools are for a computer's browser. On a phone, the footer and
     the Review tab lead to it.
   - **The site's menu below 1,024 pixels,** as on Lichess's phone pages: a ☰ at the header's left holds its links
     (the tabs, then the pages about the site, Tools again from a tablet's width), and the header keeps the site's
     name, "Support Us" and the theme menu, in one row. With Openings and the gaps that the header has from 1,080
     pixels, its row needs 912 pixels in Windows' font (Segoe UI), and 1,014 in Linux's (DejaVu Sans, as in the Tests
     workflow's runs), which is wider. So from 1,024 to 1,079 pixels the gaps between the links are 12 pixels in place
     of 18, and the gap before the theme menu 16 in place of 24: the row then needs 976 pixels in DejaVu Sans, in a box
     of 992 at 1,024. The links stay in the header at those widths, where Segoe UI fits them with 80 pixels to spare,
     in place of going into the menu below 1,080 pixels. Narrower than 1,024 pixels, the links took a second row, and
     Tools a third (`packages/site/src/SiteMenu.svelte`). Below 640 pixels,
     "Support Us" goes into the menu too, after the pages about the site: the name and the theme menu fill a phone's
     header.
   - **"Support Us," for tips through Ko-fi,** in the accent's colour of each theme, as the site's other main buttons,
     with a heart. It opens Ko-fi's tip panel (Ko-fi's donation panel widget, a frame of its page) in the site's own
     dialog, so that a tip needs no other tab (`SupportDialog.svelte` of `packages/site`, which Cyanotype shares:
     its design 33, "Support Us"). The frame is made only when the dialog
     opens: until then, nothing goes to Ko-fi, and no script of Ko-fi's runs in the site's pages. The privacy page says
     what goes to Ko-fi, and when. Ko-fi's floating widget was the other way: a script on every page, which draws its
     own button at a fixed place, with its text and its two colours to set, and Ko-fi's colours inside. The frame's
     inside is Ko-fi's in this way too: it keeps Ko-fi's colours in both themes. The dialog also links Ko-fi's page in
     a new tab, for a browser that blocks the frame.
   - **The header stays in view on a screen with a mouse,** and the page scrolls in its own area under it
     (`packages/site/src/SiteFrame.svelte`). That area keeps the scroll bar's room (`scrollbar-gutter: stable`), so
     that a page whose height changes while it loads does not move sideways, and the header, outside it, reaches the
     window's edge. A page sized to the window (the review, the Analysis board, Practice) takes its width from the
     area, a CSS container (`100cqw`), which leaves out the scroll bar's room: `100vw` counts that room in, and the
     review's move list then lost 7 pixels and ran under its scroll bar near 1,280 pixels. The browser draws nothing
     of a page in the room that the document itself keeps (the CSS working group's issue 5232), so the header stopped
     short there on every page that did not scroll. The frame keeps the area's scroll as the browser keeps a page's:
     a place for each entry of the tab's history, for Back, Forward and a reload, and the top of a page opened anew. The
     tab's storage holds the entry's number with the place, and no address, which could hold a game. The router
     takes no place of the area as a link to a place in the page (`#`) leaves an entry. So the browser's own entry of
     the history holds the place too (the Navigation API), also over a reload. While the tab's memory holds the games,
     a jump between two of them brings each game's place from there, with a mouse and on a touch screen. A browser with
     no Navigation API has neither. The area takes the focus after each navigation, in the body's place, so that Page
     Down and Space scroll it. A touch screen keeps the usual page: its scroll bars take no room, and the header scrolls
     away, so that its browser's bars hide as the page scrolls. There the router keeps the window's place. At a reload
     it puts the window there before the page's code draws the page, and a prerendered page that is lower until then
     (Practice) cuts the place. So the frame puts the window at its place once the code has drawn the page, when the
     window stood at the page's end.
     - **The room for the consent notice:** below 640 pixels the page's end has this room, which comes a frame after
       the page. A place in the room comes with it, with a mouse and on a touch screen, and nothing moves the page
       later.
     - **A page that goes while it loads:** the browser stops what still loads, and Practice then shows one line in
       place of its page. So the page keeps its height as it goes, and the kept place is not cut. Safari stops the
       load earlier, before the frame hears that the page goes, so there the place can still be cut.
   - **A page whose code does not load says so.** Each page is prerendered, and its code then starts it. When a part
     of that code does not load (a bad connection, or a busy computer), the page stays as it was prerendered: Practice
     shows only its header. A box under the header then says "Part of this page did not load.", with the button "Load
     the page again", which reloads the page. Every page of both sites has it, the 404 page too
     (`packages/site/src/loadNotice.ts`, Cyanotype's too).
     - **Only the page's own code shows it:** the modules that the page's HTML preloads. These are SvelteKit's start
       and the route's nodes, with their chunks. The 404 page preloads only the root layout's node, so a route's node
       that fails with no handler shows it too. A part that the page loads later and that fails leaves the page
       working, and shows no notice. Examples are PostHog's client, the home page's replay and a route that a hover
       preloads. The code of that part handles its failure. A link to a route whose code does not load shows the
       site's error page, with no notice: the script cannot tell that failure from the failure of a hover's preload.
     - **How the script knows:** a script at the end of each page's head reads the preloads. It then watches for
       Vite's `vite:preloadError` (Vite's guide, "Load Error Handling") and for a rejection that nothing handles.
       SvelteKit's start script imports `start.js` and `app.js` with no catch, so their failure comes only as such a
       rejection. The script reads the module from the error's message. Chrome and Firefox name it.
     - **On Safari:** Safari's message ("Importing a module script failed.") names no module. Safari fires an `error`
       event on each `modulepreload` link whose module did not load, so the failed links name it. A second script,
       before the head's links, marks each failed link: a link's event can come before the script at the head's end
       runs. On Safari's message, the notice shows when a link that the page's HTML preloads failed, or, for a
       rejection that nothing handles, a link of a route's node. The link's event and the message come in either
       order, so each one checks the other. A module of the page's code that SvelteKit's preloads leave out (the root
       layout's `addressHash.ts`) has no link in the HTML. Chrome names the module that imports it, so Chrome shows
       the notice, but Safari does not.
     - **It stands down for the error page,** which has the same line and button. On a full load of a page whose route's
       code fails, the notice comes first, on most computers with its box still empty. It goes when the error page
       shows, and none comes while that page shows. What failed until the player leaves that page counts no more on the
       page that a link opens next. The error page tells the script once its own code runs. So on an error page that is
       only in the HTML the notice stays: it is then the player's one way out.

     The script stops no error: the site's error page still shows, and the error reports still go. It styles the
     box itself, so the box shows when the site's style did not load either. The build puts the two scripts in each
     page (SvelteKit's `transformPageChunk`, in the `handle` that each site's `src/hooks.server.ts` takes) where
     `src/app.html` marks their places, so both sites take them from one source. A site whose `app.html` lacks a mark
     does not build. The browser tests run the notice's cases in Chromium and in WebKit, Safari's engine.
   - **A page that failed shows the site's error page.** SvelteKit shows it in the place of the page, in the site's
     frame. Each site has one, from one source (`packages/site/src/ErrorPage.svelte` and `pageError.ts`). SvelteKit's
     own page, in a site with none, is "500" with no way out.
     - **A module of the page's code that did not load:** the load notice's words, "Part of this page did not load.",
       and its button "Load the page again". The usual case is a link to a page whose code does not load. On a full
       load of such a page, the load notice stands down (above), so the page shows it once.
     - **For a screen reader,** each page that fails is announced. By a link, SvelteKit's announcer tells the page's
       title. Where the announcer does not tell the failure, an alert of the error page, hidden from sight, says the
       line:
       - at a full load, also of an address that the site does not have. Cloudflare sends an empty page there
         (`404.html`), and the scripts put the line in it. So a screen reader that starts to read at once can find
         nothing.
       - at the first link after a full load that failed.
       - where the announcer's text does not change (the same failure twice).
       - where an error stops a page as it renders, or later. After a link, the announcer has then told the title of
         the page before.

       The alert, and the notice's box, are in the page empty first and get their text 100 milliseconds later, because
       an alert is for a change of its content (MDN's page on the alert role). When the load notice had the time to say
       the words, as on a very slow computer, the error page's alert stays empty.
     - **An address that the site does not have:** "There is no page at this address.", with a link to the home page.
     - **Each other error:** "An error stopped this page.", with the button "Load the page again".

     Each line is strict Simplified Technical English, and the page never shows the code's message: the player
     cannot act on it. SvelteKit gives each error that it caught to the site's `handleError` (each site's
     `src/hooks.client.ts`). `handleError` knows a module that did not load by the browsers' words, as the load notice
     does. It sends the error to the error report, with the `error_kind` "page". SvelteKit also gives it the failure
     of a hover's preload. SvelteKit keeps no preload that failed, so a link that the player points at and then
     clicks can send two reports. SvelteKit's own errors, such as an address that the site does not have, go to no
     report. The page stays out of search results.
   - **Home:** what Hedge School is, and Practice as its first call to action ("Practice against bot"), beside a
     board that plays scenes from reviewed games as the review shows them judged by edge: the engine's first three
     candidates before each edge, and each edge's label on it (`src/lib/home/HomeReplay.svelte`, on the shared replay
     `packages/site/src/Replay.svelte`, which holds the timing below). The board alone: no
     caption, and no row of players, scores or win chance above it, which were more than the home page needs. An edge
     every 1 to 2 seconds, at random, as players take their time. Each scene is the 9 turns
     before a game's latest edge with a bad label, and that edge. It holds before that edge and on its label. The
     games are the owner's bot's against another bot on meaf.us, with no names shown (`scripts/home-replay.mjs`, from
     the games' review files). Then the ways in for a game played elsewhere: the Review tab, the Analysis board and
     the board editor.
     - **Not like enclosuregame.com's board,** which plays a game out with its scores: this one shows the review's
       judgement, which is what Hedge School does.
     - **It stops** while the pointer is on it, so that a visitor can look, and while the page is hidden. With reduced
       motion, it shows a scene's labelled edge, still. The first frame is in the page, and the scenes (about 4 KB
       compressed) load after it shows.
   - **The Review tab** (`/review` without a game): import a game to review it (paste its record), load a review
     file, continue the last review, and the player's games, with their Export and Delete. A review is
     `/review#game=…`.
     - **Its first paint:** `/review` prerenders as the Review tab (design 23), with its fixed parts: the heading,
       the text, the import, "Load a review file" and the footer. They show before the page's code runs, and with no
       script at all. With a script, the footer waits for the games (below). The prerendered page cannot know whether
       the address names a game, since the game stays after the `#`. So a script in the page's head marks the address
       before the first paint, on the model of the theme's script (`src/app.html`). It marks an address that names a
       game (a way in that the review takes, `reviewArrives`, or a kept game's id), and a last review that this browser
       keeps. CSS then hides the Review tab for an address that names a game, and shows the line "Reading the game
       with the engine's rules…" in its place (design 06, item 10). Where the browser keeps a last review, CSS keeps
       the room of "Continue your last review".
     - **Its games come together** once the page's code has read them: "Continue your last review", the list and the
       line on storage. The link takes two lines on a phone and one from 640 pixels, and an ellipsis cuts its game to
       fit. So the page knows the link's height before the read. With a script, the footer under the list stays
       invisible from the first paint until the read. So nothing moves when the games come (a layout shift).
   - **The Analysis tab** (`/analysis`): the board, with its New menu (the standard start, the board editor, Import:
     a position or moves pasted, Load: an analysis file) and its Export.
   - **The board editor** (`/editor`): sets up a position for the board (design 21).
   - **Openings** (`/openings`): the opening book on a board of its own, with the Analysis board's layout and controls
     (design 32). Its "Open in Analysis" sends the line on screen to the Analysis board (`via=openings`).
   - **Two words for bringing a game in, one for each act, on every page:**
     - **Import:** a game from outside Hedge School, its moves alone: a pasted record, Constellation's export, another
       site's record link, the tools for meaf.us and strategyjam.org. Hedge School then does the work. An import goes
       to the review (the game is kept, then reviewed) or to the Analysis board.
     - **Load:** Hedge School's own saved work, a review or an analysis: from a file, a share link, or a partner site
       that kept it. It brings the lines, and the engine's results when it has them. Desktop programs make the same
       cut: Open for their own documents, Import for other formats. "Open" already names other acts here (a game opens
       from the list, a link opens a page), so the site says Load.

     The events follow the words (design 17): `import_game` and `load_saved`.
   - **Tools (`/tools`):** the bookmarklet and the userscript, for meaf.us and strategyjam.org.
   - **How a review works (`/how-reviews-work`):** the review's rules and their numbers, for a player who wants to know
     where a label comes from (designs 10, 14 and 16), with the sources they follow. The review's report, the About page
     and the footer link it.
   - **The footer** of the pages that scroll: the pages that the header lacks, How reviews work, For developers,
     Privacy and Notices, and Tools on a phone, where the header leaves it out.

## Why

- **The address says where the game goes,** so a link reads as what it does, and a new page needs no new import page.
  A game from outside is the exception: it comes to the import page, where the player chooses, or where the link that
  partners know brings it.
- **One way to write a link** for each page: a site that links a review learns to link the board at once.
- **Format names keep links stable:** a page that one day takes the same payload from another source keeps its name.

## Alternatives

- **`/import` for every page,** with a parameter for the page: one more step in every link, and the page's name still
  says nothing.
- **The payload in the path,** as Lichess's: the host and the analytics would record every game.
- **`s` for a shared review** (the first name): it names how the link was made, and a shared analysis would read the
  same and mean another thing. The early access's few `s=` links are not read.
- **Partners' links on `/review#record=…`,** as first decided, with `/import#record=…` forwarded there: two addresses
  for one link. Partners were not told of the move, so the first address stays the only one.
- **`/review#record=…` forwarded to `/import`:** its links would keep working, at the cost of a third form of the
  link to keep. It gets the Review tab instead.
- **The tools' games on `/review`,** as before: a page named "review" that asks whether to review the game or to
  analyze it on the board says the wrong thing, and the import page was free for them.

## Consequences

- **Analytics** (design 17): every import, to either page, is `import_game` with `import_to` and `import_source`.
  Every load is `load_saved` with `load_source`, which also says where it went. The funnel starts at the Review tab,
  and follows the imports and loads to the review. A game from outside counts on `/import`, where it arrives, so the
  funnel's second step takes that page too. `/analysis` and `/tools` are new pages.
- **The meaf.us tools** open `/import`, which asks where the game goes (design 21). A userscript installed before this
  change is out of date: it opens `/review`, which asks too, and says how to update it. The bookmarklet loads its code
  from the site at each click, so it changes with it.
- **Partners** (design 18) link to `/import#record=…`, as at first. `/review#record=…` no longer opens a game: the
  page for developers says so in its changes.

## Where it is

- `src/routes/review/+page.svelte` and `src/lib/review/Arrival.svelte` (the review's ways in),
  `packages/review/src/ReviewTab.svelte` (the Review tab without a game, which every site shares) and
  `src/lib/review/ReviewHome.svelte` (Hedge School's words, box and calls for it), `packages/review/src/pageMarks.ts`
  (the script in the review page's head, which every site shares, with Hedge School's key and older addresses in
  `src/lib/review/pageMarks.ts`, and the variants `review-game` and `review-last` in
  `packages/review/src/review.css`), `src/routes/analysis/+page.svelte` (the board's),
  `src/routes/import/+page.svelte` (the games from outside), `src/routes/tools/+page.svelte`,
  `src/routes/+layout.svelte` (the header, the analytics' start), `packages/import/src/importHash.ts` (the parameters,
  `reviewArrives`), `packages/site/src/addressHash.ts` (`holdsGame`, `layoutStartsAnalytics`),
  `src/lib/game/board.ts` and `src/lib/game/share.ts` (`packed`), `src/routes/developers/+page.svelte`.
- `packages/site/src/loadNotice.ts` (the notice when a page's code does not load) and `loadNoticeWords.ts` (what the
  pages' code shares with it), each site's `src/hooks.server.ts` and the marks in its `src/app.html`,
  `tests/load-notice.spec.ts`.
- `packages/site/src/ErrorPage.svelte` and `pageError.ts` (the error page), each site's `src/routes/+error.svelte`
  and `src/hooks.client.ts` (`handleError`), `tests/error-page.spec.ts`.

## Log entries

- [decisions/product.md](../decisions/product.md): "The site's pages and their addresses" (2026-10-14).
- [decisions/product.md](../decisions/product.md): "The Review tab before the page's code runs" (2026-10-19).
- [decisions/product.md](../decisions/product.md): "Review or Analyze for a game from the tools" (2026-10-19).
- [decisions/product.md](../decisions/product.md): "A page whose code does not load says to load it again"
  (2026-11-18).
- [decisions/product.md](../decisions/product.md): "Safari's notice when the page's code does not load" (2026-11-19).
