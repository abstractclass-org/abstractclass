# Early access: Hedge School's review on the web

**Status:** decided, being built. **Decided:** 2026-10-12.

## Context

The review works on the owner's machines: import a game, and the engine reviews it in the browser. The players of
Enclosure meet in a Discord, and the site can serve them before puzzles and lessons exist. The site is static files
([02-static-site.md](02-static-site.md)), so hosting serves files only, and the engine runs on the visitor's machine.

## Decision

1. **The name: Hedge School,** for the site and the project: the pages, the README and the package. The GitHub
   repository is `abstractclass-org/abstractclass`, the repository of the learning sites (design 26). The address:
   `hedgeschool.abstractclass.org`, on the owner's domain, so that it matches the name the visitor reads. The
   browser's storage keeps its first names (`learn-enclosure`), so that the games and settings a browser holds stay.
2. **The scope: the review and the Analysis board** (design 21).
   - **The home page:** what Hedge School is, and the way into each tab (design 22).
   - **The Review tab:** import a game, load a review file, continue the last review, and the player's games. No
     sample game: a review opens on a game the player brought. Each game has a Delete ([below](#deleting-a-game)).
   - **The ways to bring a game:** a pasted record in this site's notation, a pasted export of Constellation's
     Analysis board, and the bookmarklet for meaf.us and strategyjam.org ([import](#constellations-export) below).
     The pages name the record and the two sites' tools. Constellation's export is on the notation page only, as a
     notation whose columns have `I`.
   - **The header:** the name, which leads home, with "Early Access" beside it in the accent colour, which leads to the
     About page's section on the early access. That section says first that everything can change (the pages and their
     addresses, the labels, the engine, the files and links, what the browser keeps), then what the site does now. Then
     Practice, Review and Analysis, and on its right Tools (from a tablet's width, design 22), The notation, About,
     "Support Us" (Ko-fi's tip panel, design 22) and the theme
     menu: System (the default: the computer's light or dark), Light or Dark. Its button shows the choice: a half-filled
     circle, a sun or a moon. The choice is kept in this browser, and a script in the page's head applies it before the
     page draws, so that a page never shows the other theme first. On a phone the header's gaps narrow, so that its row
     fits in 360 pixels. Below 400 pixels the header's sides and gaps narrow again, on both sites (12 and 8 pixels in
     place of 16 and 12). The name is smaller there (18 pixels in place of 20), and its gap to "Early Access" is 4
     pixels in place of 8. Then the row fits in 360 pixels in Linux's font too (DejaVu Sans, as in the Tests workflow's
     runs), which is wider than Windows'. From 1,024 to 1,079 pixels the gaps between the links are 12 pixels in place
     of 18, so that the links fit in one row in DejaVu Sans (design 22). The name and "Early Access" never go onto a
     second line: the header keeps its height (`--site-header`), and its row makes the room for them. When the row does
     not fit with "Early Access" (in DejaVu Sans below 358 pixels here and 343 on Cyanotype), the label shows "EA": the
     same link, to the same place, whose accessible name stays "Early Access". "EA" has the full words as its title, and
     assistive technology does not read it. CSS chooses the form from the row's own widths, from the first paint and
     again at each change of the window's width, with no script: the link shrinks, and "Early Access" stays only while
     it fits whole. Where it fits, nothing changes. In a row too narrow for "EA" too (in DejaVu Sans below 291 pixels
     here), the label shows nothing, never a cut "EA", which keeps the theme button in the window down to 271 pixels.
     While the link has the keyboard's focus there, it takes the width of "EA" and shows it, so that the focus ring is
     never empty. The items on its right move by what "EA" lacked, until the focus leaves. At a text size of 16 pixels,
     they move by about 8 pixels at most, and the theme button stays in the window down to 279 pixels. A larger text
     size in the browser reaches these forms in wider windows: at 24 pixels in place of 16, the label here shows nothing
     from 320 to 390 pixels in DejaVu Sans. The site's menu has no item for it. Review opens the
     Review tab, where the last game reviewed in this browser is a click away. A review's address names its game, so a
     reload keeps it. **The footer,** on the pages that scroll (the home page and the pages about the site): the pages
     that the header lacks (How reviews work, For developers, Privacy, Notices, and Tools on a phone), the site's
     version (its commit), the site's copyright line, and "Enclosure by webgoatguy", so that the copyright does not read
     as the game's. The review has no footer: it fills the window. The About page credits webgoatguy as the game's
     designer, and says that the site is not an official site of the game: it is made independently of webgoatguy,
     strategyjam.org, meaf.us and Constellation. Cyanotype's header has the same "Early Access" link, and its About
     page the same section (design 33, "Decision", item 11).
   - **Not in the early access:** puzzles, lessons, free analysis and the engine lab. Their addresses lead home. Their
     code stays, for the full site.
3. **One build switch:** `VITE_EDITION=early` builds the early access, of Hedge School and of Cyanotype (design 33).
   Without it, the build is the full site, for development. The deploy gives each site's build its own repository
   variable as `VITE_EDITION`: `HEDGESCHOOL_EDITION` for Hedge School and `CYANOTYPE_EDITION` for Cyanotype. So each
   site leaves the early access on its own date.
4. **Listed** (design 23, which replaced the first rule, unlisted): search engines index the live address, and
   Cloudflare's preview addresses answer with `noindex`. The Discord is where players report problems.
5. **Hosting: Cloudflare Pages.** A GitHub Actions workflow builds the GitHub repository on every push, and
   uploads `main` to production (hosting.md, section 3, says why Pages does not build it itself):
   - **The build command,** `npm run build:cloudflare`: it downloads the engine from its GitHub Release (`npm run engine
     -- --deploy`, which refuses local engine files), runs the tests and the type check, then builds into `build/`.
     The workflow installs the dependencies first (`npm ci`, at the repository's root), and builds in the site's
     folder, `apps/hedgeschool` (design 26).
   - **Node 24** (`.node-version`): Node 22 cannot run the tests' TypeScript without a flag.
   -  **The build's variables:** `VITE_EDITION=early`, `VITE_POSTHOG_KEY` and `VITE_CF_ANALYTICS_TOKEN` (item 7), from
     the repository's variables (hosting.md, section 3). The footer shows the commit that the build runs from.
   - **The headers** (`static/_headers`): `noindex` on Cloudflare's preview addresses (design 23), and a year's cache,
     never checked again, for the build's hashed code (`/_app/immutable/`) and the engine's files
     (`/engine/<id>/<file>`): their paths name their content, so a file there never changes. `/engine/manifest.json`
     keeps the default check on each load. The meaf.us tools' files are checked at each use (`no-cache`), so that a
     deploy reaches the bookmark and Tampermonkey at once: Cloudflare's own rule kept a `.js` file for 4 hours.
   - **A 404 page** (`404.html`, adapter-static's fallback): without it, Pages serves the home page for any unknown
     address.
   - **The size:** 69 files, 29 MB. Each file is under Pages' limit of 25 MiB (the larger network is 20.6 MB).
   - A build from a clean clone, as Pages makes it, was run on the owner's machine: the engine downloaded, the tests
     and the type check passed, the site built.
6. **The engine:** a GitHub Release of `enclosure-engine`, a public repository that holds only the engine's
   releases, while the engine repository stays private
   ([requests/03-release-artifacts.md](../requests/03-release-artifacts.md)). The release has the module, both
   networks, as the engine settings offer both, and a notice of the licences of what is compiled into the module.
   The site ships that notice beside the module, and the notices page lists the works and links to it.
   - **A new engine:** the stored results' keys name the engine's search and the network's SHA-256 (design 05, item 3).
     A release that keeps both keeps every review as it is. A game reviewed before a release with a new search opens as
     a review snapshot of that review, with Review again (design 20). Where the browser lacks the earlier results, the
     game is searched again, and the player is told why (`reviewAgainWhy` in `src/lib/game/store.ts`): a dialog says
     that the engine was updated, once in a visit for each game and build, and a line under the review's progress says
     it while the review runs. In the Review tab, the game's Export, off until the review is done, says it too. A
     network or a depth that the player chose is not an update, and has no notice.
7. **Analytics: Cloudflare's and PostHog's.** Neither sets cookies or keeps data in the browser, so neither asks for
   consent. PostHog runs in its cookieless mode (`cookieless_mode: 'always'`): it counts visitors by a hash of the IP
   address, the browser and a salt of the day, on its servers. One PostHog project, in PostHog's US region, takes the
   events of all the sites, and each event names its site's host. The client is posthog-js from npm, in its slim bundle
   with no external loading: it sends only page views, page leaves and the site's own events, and loads no script from
   PostHog (`packages/site/src/posthog.ts` names each option and why). Its requests go to the site's own address, on the
   path `/relay/`. A Pages Function of each site passes them on to PostHog's US hosts, as PostHog's guide for Cloudflare
   gives it (`packages/site/src/posthogProxy.ts`), so a blocker whose list names PostHog's hosts does not stop them
   (design 27, item 6). The privacy page names what PostHog receives, that it stores the data in the US, and the
   transfer basis for visitors from the EU, the UK and Switzerland: PostHog's certification under the EU-U.S. Data
   Privacy Framework, its UK Extension and the Swiss-U.S. Data Privacy Framework. The banner asks only for the practice
   games' link (design 25). Neither service sees a game: the bookmarklet hands a game to the import page in the
   address's fragment (after `#`), and that page removes it before it starts them. Every other page starts them from the
   layout, and the review page names its game after the `#` too (`/review#game=ID`): PostHog receives each address
   without its `#` part (`disable_capture_url_hashes`). PostHog also takes events, in counts and ranges, for the
   decisions that wait on data (design 17). The build names the services (`VITE_POSTHOG_KEY`,
   `VITE_CF_ANALYTICS_TOKEN`). Without them, as in development and in the previews, nothing loads, and a build without
   PostHog's key holds none of its code.
8. **The notation page:** a full description of the position notation and the game record notation, written so that
   other developers can follow it, as PGN's standard describes PGN. The notations are decided in the engine
   repository's design (its `docs/design/04-notation-and-protocol.md`). That repository is private, so this page is
   their public description. A change is decided there first, then the page follows
   ([requests/11-notation-page.md](../requests/11-notation-page.md)). The `Komi` tag came the other way: Practice's
   komi (design 24) needed it first, the page gives it, and request 27 asks the engine repository to record it.
9. **The labels:** as built (design 10), with no note that they may change. They are computed again from the stored
   analyses whenever the page opens, so a later change reaches every stored game without a new search.
10. **The site's own terms:** its code, text and design are under copyright, all rights reserved (`SITE_COPYRIGHT` in
    `src/lib/edition.ts`: "© 2026 Yshan"). The repository is public and has no licence file, so these terms are its
    terms too. GitHub's own terms still let each of its users view the repository and fork it on GitHub. The
    notices page states these terms first, and then the licences of the works of others that the site ships: the MIT
    licence and the licence of the font Fira Code (the SIL Open Font License 1.1) there cover those works only. These
    licences cannot be removed. MIT, for example, requires its notice in every copy. The font's licence requires its
    copyright line and its text with each copy of the font. The site sends those libraries and that font to each
    visitor. An open licence such as MIT would let anyone serve the site for profit. For the repository, a licence
    for non-commercial use (PolyForm Noncommercial 1.0.0) is the nearest to these terms. It would not cover the
    sounds: the Pixabay Content License does not permit their passing on alone.
    **The engine and its networks** have the same holder and the same terms, set in the engine repository (its
    `games/enclosure/docs/design/21-release-terms.md`, requests 14 and 21): all rights reserved, with Hedge School and
    its visitors permitted to serve and run them. The terms also cover the engine's outputs: its analyses, and the
    review files that hold them. Anyone may keep, share and publish the outputs as analysis, such as a player's reviews
    and the review files that a partner site keeps (design 18). No one may use the outputs to train, distil or tune
    another model, network or engine without the holder's written permission. Each release carries the terms as
    `LICENSE.txt`, which the site ships beside the modules (`engine.lock.json`, kind `terms`). The notices page gives
    the terms in the engine repository's words, before KataGo's MIT licence and the other works in `NOTICES.txt`.

### Constellation's export

Constellation's Analysis board (`constellation.blueshrimp.uk/#analysis`) exports a game as one line: the start, then
one item for each turn, separated by spaces.

```
[B:A10-D10 R:P10-S10] D10-A7 P10-M10-J7 A7-A10,A7-D4 J7-L10-J13 …
```

- **The start:** `[B:… R:…]`, Blue's and Red's edges. The site imports games from the standard start only.
- **A turn:** one edge (`D10-A7`), two edges that meet, written as a path (`P10-M10-J7`: P10-M10, then M10-J7), or
  two edges apart, separated by a comma (`A7-A10,A7-D4`).
- **Points:** columns `A` to `S`, with `I`. Rows `1` to `19`. This site's columns are `A` to `T` without `I`, as GTP's,
  so a column keeps its place in the alphabet that skips `I`: `P` is `Q`, `M` is `N`, `J` is `K`. The rows count
  from the bottom on both sites (checked on Constellation's board).
- The import turns the export into this site's record (`[Site "Constellation"]`, then the turns), which the engine
  checks and the site keeps like any other record.
- **Where the site describes it:** the notation page, in "Columns with I": a notation with `I` among its columns,
  read only in a form that the site knows, since a list of edges looks the same in both letterings. The import
  boxes and the tools page do not name it: it is one more notation that a pasted record can be in.

### Deleting a game

- **Delete removes the game, its variations, and the Review link's pointer to it,** for good. The site's engine's
  analyses stay: they belong to positions, which other games can share, and an import of the same game then opens its
  review at once. An earlier engine's, which only the game's review snapshot read, go at a later start, unless another
  game needs them (design 20, item 8).
- **A question first.** Delete opens a dialog: "Delete this game?", with the game's name, and a line that says that
  the player cannot undo the delete. Its buttons are Cancel and Delete. Cancel has the focus when the dialog opens, so
  that Enter does not delete. Escape and a click outside the dialog cancel, as Cancel does. The privacy page's "Delete
  my practice games" asks in the same dialog (design 25).
- **A double click on Delete deletes no game.** For 500 ms after the question opens, its Delete is disabled, with the
  look of the site's disabled buttons, then it turns red. So the second click of a double click cannot confirm, on a
  phone too, where the question's Delete can be under the row's. A click outside, or on Cancel, within those 500 ms
  closes the question. It is that second click, not a decision, so the count of cancels does not include it (design
  17). 500 ms is Windows' default double-click time.
- **A confirmed delete deletes the game, and its row goes at once.**
- **A delete that the browser fails deletes nothing.** The game's record goes first. When the browser does not delete
  it, the variations and the Review link's pointer stay too, and the row stays. A red line in the game's row, under its
  Delete, says: "The site did not delete the game. Try again." So the line is where the player clicked, also in a list
  that is longer than the window. The page scrolls it into view, clear of the consent banner (design 25). The error
  goes to the site's error report only (design 17), and no delete counts. When only the variations stay behind, the
  game is gone, as the player asked, and the page says nothing.

### Storage that the browser keeps

- **The problem:** the games and their analyses are best-effort storage. A browser may delete them when its disk is
  almost full, and Safari deletes them after seven days of use without a visit.
- **The site asks for persistent storage** (`navigator.storage.persist()`, `packages/storage/src/persist.ts`), once a
  page: when a game is kept (an import or a load), when the board keeps its analysis, and in the Review tab when the
  browser holds games. Chrome and Edge answer without a question, from how the visitor uses the site. Firefox asks the
  visitor.
- **The Review tab says what the browser answered,** under the games: "Kept in this browser until you delete them", or,
  without persistent storage, that the browser may clear them, with the advice to export the games to keep.

### One tab for each game's review

- **The problem:** a review searches every position of its game. Two tabs on one game would each run the engine, with
  their own workers. Each stage of a review looks for its results in the browser's store as the stage starts, and not
  again after that. So the second tab would also search every position that the first tab had not finished by then, and
  the machine would do that work twice.
- **The variations need no lock.** Two tabs keep each other's changes ([design 07](07-lines-and-variations.md), item 7).
  But a tab reads the variations once, when it opens, so two open reviews of one game could show different ones. With
  the lock, one tab shows the review. A tab that takes it over loads the page again, and so has every change that the
  browser kept.
- **A tab holds the game's lock** (the Web Locks API, `navigator.locks`) while its review runs. Another tab for the same
  game starts no engine. It says "This game is open in another tab", with a **Review here** button. The button takes
  the lock (`steal`) and loads the page again. The tab that held the lock stops its engine at once, and says that the
  game is now open in another tab, with the same button. The browser frees the lock when its tab closes. Reviews of
  different games in two tabs run as before: they share only the machine. The Analysis board takes no lock. It searches
  only the position on the screen and the moves evaluated, so two tabs with the board would do little work twice.
- **A game deleted while its review is open** (in the Review tab, in another tab): the review stores no more variations
  for it, so a later import of the same game does not bring them back.

### The bookmarklet and the userscript (meaf.us, strategyjam.org)

The two tools work on the game pages of meaf.us and of strategyjam.org. strategyjam.org replaces meaf.us as the site
of the Enclosure strategy jam, the tournament (the engine repository's `docs/context.md`). On each site the tools
read the game from the player's own page. The frame of the tools is shared (`packages/import`): Cyanotype's tools read
Blueprints' pages on strategyjam.org (design 33), and Mistak's read playtak.com's pages (design 34, "The tools for
playtak's pages").

- **On meaf.us, it reads the game that the board holds:** React's `game` property of the board. It sends no request
  to meaf.us and uses nothing from the player's login. It opens the import page (`/import`) with the record after the
  `#` (design 22), and the page asks the player to review the game or to analyze it on the board (design 21).
- **The bookmark is a loader** (`packages/import/src/bookmarklet.ts`, with Hedge School's parts in
  `src/lib/game/tools.ts`): a short `javascript:` that adds this site's `/bookmarklet.js` to the game's page at each
  click. So the bookmark stays as it is when the code changes, and the player drags it to the bar once. The script takes
  the site's address from its own address, so a game goes back to the site that the bookmark came from. A click can open
  a tab only for a few seconds after it: after a slower load, the game's tab goes to the import page instead. When the
  script cannot load, the bookmark says so.
  - **It depends on the sites' headers:** a content security policy that blocks other sites' scripts would stop it.
    Neither meaf.us nor strategyjam.org sends one. A check of strategyjam.org on 2026-10-17 found none. If one comes,
    the bookmark needs the code in itself again, as before the loader.
  - **The request** carries no game. By default the browser names only the game site's origin as the page that made
    it. The privacy page does not describe this request. It names the IP address and the browser that Cloudflare
    receives with each request, but not the page that made a request.
- **The bookmarklet's messages show in the browser's own box,** from the `alert` of a new, hidden frame's window
  (`say` in `bookmarklet.ts`), not from the page's `alert`. This applies to the loader's message, each message of the
  page code and a reading's error.
  - **Why not the page's `alert`:** a game site's page can replace it with a function of its own, and then the message
    is lost. playtak.com's page declares `alert(type, msg)`, which shows a banner of the page. Given the message alone,
    it puts the message in the banner's class and shows the banner's old text. A new frame's window has its own
    `alert`, which no script of the page changed. The frame has no address, so it has the page's origin, and the
    browser lets it show the box. A frame from another origin cannot show one.
  - **A page in a sandbox** (the `sandbox` of its Content Security Policy, with no `allow-same-origin`) gives the frame
    an origin of its own, and the page's script cannot reach the frame's window. The message then goes to the page's
    `alert`, as before the frame. Measured in headless Chromium: with `sandbox allow-scripts allow-modals`, the frame's
    window refuses the page's script, and the page's `alert` shows the box. With `sandbox allow-scripts`, the browser
    shows no box from the page or from a frame. `frame-src 'none'` does not stop the frame, as the frame loads no
    address.
  - **Why not a note in the page,** as the userscript's (`userscript.ts`, in its own shadow root): the box stays until
    the player closes it, and the page reloads only after that (meaf.us). A note would go with the page. A note in the
    loader would also make the bookmark much longer. The box has the same form on the three sites.
  - **The loader changed, and `BOOKMARK_VERSION` did not.** An older bookmark loads the same script, which carries
    `say`. Only the older loader's own message comes from the page's `alert`. meaf.us and strategyjam.org keep the
    browser's `alert`, so an older Hedge School or Cyanotype bookmark loses no message. Mistak's bookmark was not public
    before the change.
    A new version would ask each player to drag the bookmarklet to the bar again, for no gain.
  - **The tests:** the unit tests' pages replace `alert` with a function that fails when it is called. The frames of
    their pages keep the messages (`packages/import/src/messageFrames.ts`). Mistak's browser test runs each message on
    a saved playtak page that declares its own `alert(kind, text)` (design 34, "The tools for playtak's pages").
- **Each tool says what it is,** with each game (`packages/import/src/importHash.ts`):
  `#tool=…&v=…&site=…&at=…&record=…` after the import page's address. The bookmarklet sends its loader's version
  (`BOOKMARK_VERSION`), and the userscript a hash of the files that make its code (the build's `__USERSCRIPT_CODE__`,
  `vite.config.ts`), so that a build that changes neither flags no one. `site` is the page's host: the import's source
  tells the two sites apart (design 17). A tool from before this sends the record alone, and one from before
  strategyjam.org sends no site.
- **The position on the page** (`at`): the game's moves before the position that the page shows, a pass one move, as the
  record counts them. Both sites have a replay slider whose value is that count. On meaf.us, it is
  `input[aria-label="Replay position"]`, in a watcher's view and in a finished game's view from the History page
  (`shownMove` in `meafPage.ts`). On strategyjam.org, it is `input.replay-slider` in the panel, live or in a replay, and
  the arrow keys and the move list move it too (`jamShownMove` in `strategyjamPage.ts`). The tools send the slider's
  value as it is, and the import page reads only a whole number (`readImportHash`). A page without a slider (a meaf.us
  game that the player plays) sends an empty `at`: it shows the game's last position. The Analysis board opens at `at`
  (design 21), and at the game's end without one. A tool from before this sends none.
- **An out-of-date tool:** the page says how to update the tool (drag the bookmarklet to the bar again, or open the
  userscript, both on the tools page), above the choice between the review and the board. A tool that sent no version
  counts as out of date. A tool from before the import page opens the review, which shows the same choice and notice
  (design 22, item 4).
- **No game on a page that shows one:** the tools' message says that the game's site may have changed its page, and
  names the tools page (`/tools`), which has the newest tools.
- **On meaf.us, a player's own game, just after it ends, has no moves in the page.** meaf.us asks its server for a
  game's moves only for a viewer who watches the game (`spectate=1` in the address, or a game of other players), or
  who opens it from the History page. The game's `historyLength` still counts the moves. On such a page, when the game
  is over, the bookmarklet opens the same game as a watcher's view, which loads the moves, and asks for a second click.
  During a game it only says to click again when the game is over: a watcher's view would take the board from the
  player.
- **On meaf.us, the winner is a name.** meaf.us gives the winner as the winning player's name, as the engine
  repository's archive tools read it (`tools/analyze_archive.py`). The record's result compares it with the two
  players' names.
- **On meaf.us, the Site tag is the game's address,** `https://meaf.us/sst1/?game=ID&spectate=1` (`meafRecord`), so the
  review links back to it, as it does for strategyjam.org. `/sst1/` is the path of the game page that the tools run on
  (the userscript's `@match` in `src/lib/game/tools.ts`). The id is `MeafGame.gameID`. `spectate=1` gives the watcher's
  view, which loads the moves (above). meaf.us adds it too when it opens a finished game from its History page.
  - **The address opens the game for a player who is logged in to meaf.us.** A visitor who is not logged in gets
    meaf.us's sign-in page at every address of meaf.us. The players who bring a game are logged in when they bring
    it, so the link opens the game for them. Another reader of the review gets the sign-in page. No check opened a
    game of other players by its address.
  - **A game with no id keeps `meaf.us` as its Site tag** and has no link. A record that an earlier version of the
    tools wrote keeps `meaf.us` too, also when the player brings the game again: the store keeps the record that it
    saved first (`saveGame`).
- **On strategyjam.org, it reads the game that the game's page holds** (`/enclosure/game/ID`, `strategyjamPage.ts`):
  the props of the React component that draws the stage (`.stage`, the board and the panel). `game.rules` is the
  site's rules module, and `state` the game as the site sends it: the seats, the first position, the moves
  (`history`) and the result. The engine repository's `docs/context.md`, "strategyjam.org internals", describes them.
  - **The scores come from the page's own rules module,** which plays the moves again from the first position. The
    site gives no scores with a finished game, and the record's margin needs them.
  - **A finished game needs the player's login.** Its page reads the game from `/api/games/ID/record`, which answers
    only a player who is logged in. For a visitor, the page holds no game (`status` "login"), and the tools say to
    log in. The tools send no request of their own, so they never use the login. A game in play shows to any
    visitor, with every move.
  - **The record** (`strategyjam.ts`): First is Blue, since First starts with a10-d10, Blue's A10-D10. The columns a
    to s become the notation's A to T, with no I. The site gives the moves one by one: the first turn has one edge,
    each later turn two, and a pass (a timeout) ends its turn, as on meaf.us. The Site tag is the game's page, as
    Lichess writes it, so the review links back to it. The record has no TimeControl: the site adds its increment
    for each edge, and the notation's TimeControl adds it for each turn.
  - **The result:** the site gives the winner by seat, and its reason in words. A game that the rules ended (120
    edges, the forfeited ones included) takes its margin from the scores. A game that ended before, with a winner,
    ended by a resignation (a reason with "resign"), else by a forfeit: a timeout is a pass, and the game goes on. An
    aborted game, and a game in play, give `*`.
  - **Checked** with synthetic games that the site's own rules module played (`scripts/strategyjam-games.mjs`), on
    the site's own page code in Chromium, with the API answered by a test (no request to the site). The reader took
    the game from the page, and the review found every move legal and the same scores as the site, in a game with
    timeout passes too. The check did not load a real finished game, because such a game needs a player's login.
- **A userscript, a second way, for Tampermonkey.** It runs the bookmarklet's code (`meafPage.ts`, `meaf.ts`,
  `strategyjamPage.ts`, `strategyjam.ts`) on the game pages of meaf.us (`https://meaf.us/sst1/*`) and
  strategyjam.org (`https://strategyjam.org/enclosure/*`), in the page's own context (`@sandbox raw`: neither
  site sends a content security policy). It shows a round button with the school's collie near the page's lower
  right corner while a game shows, and adds "Open this game in Hedge School" to Tampermonkey's menu. Its note
  shows above the button, and each side of it stays 8 pixels inside the window. So it covers a button that is near the
  window's top, until a click on the note or 10 seconds take it away. strategyjam.org's match also covers the site's
  other pages of Enclosure: the one with the lobby and the history list, and the sandbox. No round button shows there
  (`path` in `BUTTON_PLACES`), and none takes room there: the sandbox has the legend that holds the button on a game's
  page. The list has buttons of its own (the next section).
  - **The button's place** (`BUTTON_PLACES` in `src/lib/game/tools.ts`, one entry for each site). On meaf.us: fixed in
    the window's lower right corner. strategyjam.org's page fills the window, and its move list holds the lower right
    corner. In a narrow window the panel under the board scrolls, and in a wide one the board can fill the height
    between the menu and the panel. So no fixed spot there stays free. The button goes at the end of the move list's
    legend ("can be cut", "can't be cut yet", `.enc-legend`), in the page's own layout. It sits to the right, in a row
    of its own when the legend fills its row, and it scrolls with the panel. It is 36 pixels wide, as the page's icon
    buttons. A sweep at the layout test's sizes (widths 360 to 1,920 by 10, heights 700, 860 and 1,000) found it over
    nothing: no text, control, board or scroll bar. The same sweep with the button fixed in the corner found it over the
    move list's scroll bar, the gains and the legend.
  - **It updates itself.** The site serves it at `/hedge-school.user.js`, and its header alone at
    `/hedge-school.meta.js`, which Tampermonkey checks for a newer version (`@updateURL`, as Greasy Fork serves a
    `.meta.js`). Each build gives it a later version (the build's time). A change of a site's page then needs no new
    install.
  - **One click for a finished game on meaf.us.** It opens the import page through Tampermonkey (`GM_openInTab`),
    which no popup blocker stops. So after the reload as a watcher's view, the script runs again, waits for the moves,
    and opens the game in Hedge School itself. It sends no position then. The player did not move the slider. Also,
    meaf.us's slider goes to the game's end only just after the page draws the moves, so a read before that gives an
    earlier position.
  - **No request for its look.** The script draws the button and its collie itself and fetches no image, so no site
    learns of a visit from the button.
  - **The site's address is part of the file** (the build's `SITE_ORIGIN`, `vite.config.ts`): the live site for a build
    of `main`, the preview for another branch, the local preview server for a local build.
  - Chrome and Edge from version 138 run a userscript only after the player turns on "Allow User Scripts" for
    Tampermonkey (Tampermonkey's FAQ, Q209). The tools page says so.
  - **The tests:** `src/lib/game/userscript.test.ts` (the header and the code), and `tests/userscripts.spec.ts` in the
    browser, for Cyanotype's userscript too (design 33). The browser test runs each served script on stand-ins of the
    pages that its header matches. It checks the button's place, label and picture, the menu's entry, and the game that
    a click opens on the import page and on the board. The stand-ins (`tests/fixtures/strategyjam-enclosure.html`,
    `strategyjam-blueprints.html` and `meaf-game.html`) are written by hand from what the page code reads, with made-up
    players. So the test does not show that the sites' own pages still have these parts. Its browser resolves no
    address of the two sites. The test does not check the reload as a watcher's view on meaf.us.

### Buttons in the history lists

In the history lists of meaf.us and of strategyjam.org's Enclosure, Hedge School's two tools put a button beside each
game. Cyanotype's two tools do so in strategyjam.org's list of Blueprints. One click on it opens that game on the site's
import page (`/import`). Without it, a player opens a game from the list first, and clicks the tool on the game's page
second. The userscript draws the buttons by itself. The bookmarklet draws them after a click on the history page, and
they stay until the player leaves the page.

**What the lists are.** The facts on meaf.us come from a saved copy of the site's code, which the engine repository's
folder holds outside Git, and from the styles of its public page. No one looked at its live list, which needs a login.

- **meaf.us** (`games/enclosure/tools/.site_cache/index-SqsmQbu0.js`):
  - The history is a view of the one page, with no address of its own. Its button, "Game history", shows at once on the
    page of a player who is logged in, beside "Practice Online" and "Strategy Jam". A visitor who is not logged in gets
    "Sign in to play" and no button. Each row is a `<button>` in `.history-list`. It shows the two players, the winner,
    the number of moves and the date. The row does not show the game's id, other rules or an aborted game. Its number of
    moves tells a game with none.
  - The players stand at the row's left end, and the moves and the date at its right end, in a narrow window too. The
    names wrap when they have too little room. The page is dark alone. Nothing around the list scrolls by itself.
  - The search and the pages (20 games each) change the rows in place.
  - A click on a row changes the view in the same document, and the address becomes `?game=ID&spectate=1`. When the
    page has no moves for the game, it asks its server for them (`/sst1/api/game?id=ID`). Its own "History" button
    returns to the same page of the list.
  - So the code of both tools stays alive from the list to the game.
- **strategyjam.org** (`docs/context.md`, "strategyjam.org internals", and `runs/strategyjam/`):
  - Each game has its own list, at `/enclosure/#history` and `/blueprints/#history`. A game's page is
    `/enclosure/game/ID` or `/blueprints/game/ID`. The list and the game are two pages with a script each, so a step
    from one to the other in the same tab is a full load, which ends the bookmarklet's code.
  - A look at the live list, signed in with the site's test account, gave the rest. The address with `#history` opens
    the list at once. The site's own link to it, "History", is in the menu at the top left, which is closed at each
    load, in a wide window too. What the address shows to a player who is not logged in is not known. The list is in a
    box that scrolls by itself (`div.lobby`). Each row is an `<li>` (`li.game-row`), a flex box 77 pixels high, that
    holds one link to its game (`a.game-pick`), with the players, the time and a second line (`.game-how`: the ending,
    the number of moves, the minutes). The site cuts a name that is too long. "Show more" adds 50 rows. A filter changes
    the rows in place and goes into the address (`#history?result=draw&player=NAME`). The list holds the games of all
    players.
  - A game's page has no `Cross-Origin-Opener-Policy` header.

**The design:**

1. **The way with no request of ours.** The tools keep their promise ("It sends nothing to the game's site and reads
   nothing from your login"). The site's own page loads the game, as it does when the player opens it by hand.
   - **On meaf.us, our button presses the site's own row.** The game shows in the same tab. The tool takes the id from
     the address, and waits until the board holds that game with its moves. Then it opens the import page as the tool's
     button does on a game: the userscript through Tampermonkey, the bookmarklet with `window.open`. When the click is
     too old for a new tab, this tab goes to the import page. The page's own "History" button leads back to the list.
   - **On strategyjam.org, our button opens the game's page in a new tab,** and the list stays. A page can reach a tab
     that it opened on its own site. So the list's page waits until the game's page has loaded, and then starts our page
     code there, in the tab's own `eval`. That code waits for the game, and the same tab goes on to the import page. One
     click opens one tab. Two clicks on two games open two tabs, and each has its own wait.
   - One click is enough for both tools on both sites.
   - The import page opens the game at its end (an empty `at`), as after the reload on meaf.us. The player chose no
     position, so the page names none that the game's page showed.
2. **No mark tells the game's page to go on.** The code that got the click starts the wait itself. So no other page can
   make up such a mark, and one click brings one game. The same address opened by a link brings nothing.
   - The wait checks the id: only the game of the clicked row goes on. It ends after 30 seconds, as the wait after the
     reload on meaf.us does (`WAIT_MS` in `pageCode.ts`). In a new tab, the 30 seconds for the moves start when the
     game's page has loaded, and the list waits up to 30 seconds for that. On meaf.us, it also ends when the player
     goes back to the list or on to another game, and its note goes with it. A second press ends the wait of the first,
     and a press that opens a game ends the wait after a reload.
   - The page can show the game with no move, and with no word that the moves are to come. The tool then waits on, as a
     game with a button has moves. The wait after a reload does the same. When strategyjam.org's page says that the
     player is not logged in, no game will come, and the wait ends at once with the message.
   - When the player closes the list before the game's page has loaded, the new tab stays on the game's page. The tool's
     usual button is there. After the load, the wait no longer needs the list.
   - **If strategyjam.org sends a `Cross-Origin-Opener-Policy` header one day,** the list loses its hold on the new
     tab, and the tab stays on the game's page. A mark is then the second choice, for the userscript alone. It is the
     game's id and the time in the tab's `sessionStorage`, which the browser copies to a tab that the page opens. Only
     pages of strategyjam.org can write it. The game's page removes it when it reads it, and takes it only for its own
     id and for 30 seconds. A mark in the address is refused: any page can write a link.
3. **The button** is the tool's round picture (Hedge School's collie, Cyanotype's logo) at the row's right end.
   - **Its words** are the tool's name, "Review in Hedge School" or "Open in Cyanotype", as its title. A screen reader
     hears the players too: "Review in Hedge School: NAME vs NAME".
   - **Its size:** the picture is 36 pixels wide, as on strategyjam.org's game page. The area that takes the click is
     44 by 44 pixels, for a finger.
   - **In a narrow window,** the button keeps its size, and it covers no text of the row. Its place is the site's word,
     as the sites treat a long name in two ways:
     - **meaf.us wraps the names.** The button stands at the row's right end in each window. The names wrap a little
       earlier, and lose no letter. This is the place that makes the row grow least.
     - **strategyjam.org cuts the names.** In a look at its list, a button beside the names cut a short name to one
       letter at 390 pixels, and cut none at 600. So in a window under 600 pixels, the button stands under the names,
       and the line there gives it its room (`under`). The names keep their whole width. The picture needs 40 pixels of
       height there, with 2 free pixels above and below it. The row has them, so it keeps its height. The area
       that takes the click reaches 2 pixels farther up and down than these 40, so its edge can lie over the edge of a
       text's line. In a wider window, the link gives the room, and each of the two names gives up 22 pixels.
     - A name that is too long to wrap can still reach under the button, or make the row wider than the page. The button
       then stands under the texts at the right end, and the row grows by what is missing.
   - **The pointer and the focus** each show as a light ring and a dark one, so that they show on a light page and on a
     dark page.
   - **The keyboard:** the button is a stop of its own after its row, with a ring that shows the focus. Enter and Space
     press it. A press of our button does not press the row.
   - **Its place in the page:** meaf.us's row is a `<button>`, and strategyjam.org's a link. Neither can hold a button.
     So ours is a sibling after it, placed over a strip that a padding of the row keeps free. No row is moved or
     wrapped, as React would lose it.
     - **On meaf.us,** the button is out of the page's flow, at an offset in the box that holds the list. This rests on
       one thing: no box that scrolls by itself is between the row and that box.
     - **strategyjam.org's list scrolls in a box of its own,** so such a button would stay behind. There, the button
       stands in the row's own `<li>`, in the flow and with no size, at an offset from that place (`flow`). So the
       browser moves it with its row. A negative margin takes back the gap that the `<li>` puts between its parts.
     - **The page can show the list larger or smaller than it lays it out,** by a transform (a view that grows as it
       comes) or by a CSS zoom. The tool divides what it measures on the screen by that scale. Without this, the button
       moves on, or to and fro, at each look.

     The button has a shadow root, as the tool's button has, so the page's styles do not reach it. When
     the buttons go, the row's own style comes back as it was.
   - **The rows change:** the tool watches the list. It adds a button to a new row and removes the button of a row that
     is gone. The page can also give a row another game with no new element. A press looks at the row first, so it opens
     the game that the row shows. A row has one button for each site's tool: a second click of the bookmarklet, or the
     userscript and the bookmarklet together, add no second one. The buttons of two sites' tools stand side by side. The
     tool whose button is the first after the row keeps the room for both, and no tool insists on the place right after
     the row: two that do would move their buttons without end, and the page would stop.
   - The tool's usual round button, for a game's page, does not show on a list.
4. **Which rows get a button:**
   - **On strategyjam.org,** a row with a link to a game of the tool's own kind (`/enclosure/game/ID` for Hedge School,
     `/blueprints/game/ID` for Cyanotype), when its second line names one move or more. A game of another kind, a game
     with no moves, and a row whose parts are not the ones that the tool knows get none.
   - **On meaf.us,** each row of the list with one move or more. The site has one kind of game. A row whose parts are
     not the ones that the tool knows gets none.
   - A list does not say that a game has other rules or a set-up start. Such a game gets a button, and the message comes
     on the game's page.
5. **The messages.** They show on the game's page, as the tool's messages do on a game: the userscript's in its note,
   the bookmarklet's in the browser's own box. On strategyjam.org, the game's page is the new tab.

   | When | The message |
   |---|---|
   | The game's page has no moves yet | The userscript's note: the tool waits for the moves, and then opens the game. |
   | No moves after 30 seconds | The page did not get the moves. Click the tool to try again. |
   | The press opens no game | The message of a page with no game (`explain`). |
   | The player is not logged in | Log in (`explain`). On meaf.us, when the press opens no game. |
   | Other rules, or another version of the rules | The record's message (`meaf.ts`, `strategyjam.ts`). |
   | A finished game with no moves in meaf.us's page | "this page has no moves of this game now. Wait some seconds. Then click again. A game that ended before its first move has no moves to review." |
   | A set-up start | "this game starts from another position. Hedge School reviews only games from the standard start." Cyanotype's names Cyanotype. |
   | The browser blocks the new tab | "the browser blocked the new tab. Allow pop-ups for strategyjam.org. Then click the button again." |

   - **The bookmarklet says nothing while it waits.** Its message is the browser's own box, which stops the page until
     the player closes it, and the page has to load the moves.
   - The message of a finished game with no moves shows after a click of the tool on that game's own page. In the list,
     a game with no moves has no button. The page can also hold no moves in the moment before they load, and the tool
     cannot tell the two apart. So the words are true in both cases.
   - On meaf.us, a set-up start gets the message of another rule variant.
   - The message on the blocked tab shows on the list, because no other tab is open.
   - **An aborted game with moves** opens, with the result `*`, as from its own page today.
   - **A set-up start on strategyjam.org:** Cyanotype's reader is design 33's. Hedge School's reader
     compares the game's first position with the standard start of the site's rules, version 1 (`strategyjam.ts`): each
     player's one edge, the player to move and the one edge of the first turn. A game with another start, or with none
     that the tool can read, is refused.
   - **When the list has no hold on the new tab,** or when the game's page takes over 30 seconds to load, no message
     shows. The tab stays on the page that it shows, and a game's page has the tool's usual button.
6. **A changed page stays as it is.** The tool looks for the exact parts of the list. When it does not find them, it
   draws nothing, moves nothing and shows no error. An error in our code ends in our code, and takes away the buttons
   and their room. The userscript then does nothing on the list. A click of the bookmarklet gives the answer for a page
   with no game, because a click needs an answer.
7. **The userscript runs on more pages.** The part after `#` does not count in a `@match`, so the header takes
   `https://strategyjam.org/enclosure/*`, and Cyanotype's takes `https://strategyjam.org/blueprints/*`. The script shows
   nothing on the other tabs of that page, such as the lobby, but Tampermonkey's menu has its entry there. **Not
   known:** whether Tampermonkey asks each player to accept the wider match at the update.
   - A player can have both sites' userscripts. Each list then has one button beside each game, the one of the site for
     that game: each header names its own game's pages, and each page code takes its own game's rows alone.
8. **The code is shared** (design 29, items 10 and 11). `packages/import/src/historyButtons.ts` holds the watch of the
   list, the button, its place, the press and the wait. Both tools carry it as text, when the site's page code has the
   function that finds the rows (`rows`, `pageCode.ts`). A site gives its names, its picture and that function. For each
   row (`HistoryRow`) it gives the row's element, the players, the element under the names when the site cuts them, and
   one of three ways to the game:
   - `press`: it presses the site's own row and gives the game's id. The game shows in the same document.
   - `url` and `id`: the address of the game's own page, for a new tab, and the id that the page code's `read` gives
     there.
   - `fetch`: the import page's parameter for the game's id, and the id. The button opens the import page in a new tab,
     and that page gets the game. No page of the game's site loads, and nothing waits.

   The first two ways go on with one wait (`waitForGame`), which runs in the page that shows the game. A row can also be
   a table's cell (`inside`). The button is then the cell's last child, over room at the cell's right end, because a
   table's row holds cells alone and its box can scroll by itself. A click on the button does not reach the page there.
   `jamRows.ts` finds the rows of a strategyjam.org list. It takes the game's part of the path: `enclosure` for Hedge
   School, `blueprints` for Cyanotype. The id of a strategyjam.org game is its page's address, in the rows and in both
   sites' `read`.
9. **Mistak:** its two tools put a button beside each finished game that Mistak takes in playtak.com's list of past
   games, by the third way and inside a cell ([design 34](34-tak-site.md), "The tools for playtak's pages").

**The alternative: one request of ours.** The button asks the game's site for the record itself, with the player's
login (`/sst1/api/game?id=ID` on meaf.us, `/api/games/ID/record` on strategyjam.org), and opens the import page at once.

- **What it saves:** the player does not see the game's page on the way, and the list stays in place on meaf.us too.
  The game's page asks for the same record today, so the wait for the server stays.
- **What it costs:** strategyjam.org's record has no scores, so the tool must also load the site's rules module. Each
  change of a site's API breaks the button.
- **What becomes untrue:** on the Tools page of each site, "It sends nothing to the game's site and reads nothing from
  your login" (Cyanotype's names strategyjam.org), once for the bookmarklet and once for the userscript. In each
  userscript's description, the sentence that says the same. No sentence of the
  Privacy pages: they say only what a tool sends to our own site.
- A request with the player's login was refused before for this reason ([product.md](../decisions/product.md), "The
  bookmarklet on a game just over").

**The Tools pages** of both sites give the way through the history list as their steps, for the bookmarklet and for the
userscript. A paragraph after each list of steps gives the way from a game's own page. The two pages use the same
words, but for the names, the pictures, the places of the buttons and the sentences on meaf.us.

- The step that opens the list says to log in first. Its link for strategyjam.org goes to the list itself, and one
  sentence names the menu for a player who has the game open there. On meaf.us, the player clicks "Game history".
- Beside the promise stands one sentence: "A button in the history list opens the game on its own site first, as you do
  by hand, and then here." The userscripts' descriptions, which Tampermonkey shows, name the buttons and say this too.
- For a game from the list, the Analysis board shows the position after the last move. For a game from its own page, it
  shows the position that this page shows. The Tools pages say both.
- The pages do not describe the reload of a player's own game on meaf.us. The tool's message says what to do when it
  comes, and a game from the list needs no second click.

**What was measured,** in headless Chromium 153, on made-up pages and with no request to either site:

- The saved page code of meaf.us ran with a made-up API. A press of the row kept the document, set the address and made
  the page ask for the moves. `findGame` then read the right game. After 6 seconds the click no longer counted as fresh,
  so the wait can outlive the right to open a tab. Buttons beside the rows followed the next page, the previous page and
  the return from a game, and the page reported no error.
- A list's page opened a game's page of its own site, started code there and closed. The new tab still went on to
  another site's import page. With `Cross-Origin-Opener-Policy: same-origin` on the game's page alone, the list saw the
  tab as closed, and the tab stayed on the game's page.
- **On strategyjam.org's live list,** with the bookmarklet, in Chrome on Windows: two finished games opened, each with
  one click and in one new tab. Each of the 50 rows had its button inside it, and no row grew by a pixel, in a wide
  window and at 390 pixels.
- Not measured: Firefox, Safari, a popup blocker, meaf.us's live list, and the userscript in the real Tampermonkey.

**The tests.** The unit tests of the shared part are in `packages/import/src/historyButtons.test.ts`, and those of
strategyjam.org's rows in `jamRows.test.ts` there. Two browser tests run both tools on stand-ins of the lists, written
by hand, with made-up players: `tests/history-buttons.spec.ts` on meaf.us's (`tests/fixtures/meaf-history.html`), and
`tests/history-jam.spec.ts` on strategyjam.org's two (`strategyjam-history.html` for both, with
`strategyjam-enclosure.html` and `strategyjam-blueprints.html` for a game's page). They do not show that the live pages
have these parts.

- **For both sites on strategyjam.org:** one click, a game that the tool refuses, a player who is not logged in, a game
  whose moves come late, the button's place and picture, the lobby, the sandbox, and both sites' userscripts together.
  One case is of a game's own page: a click of the tool before that page draws its replay slider.
- **For Hedge School alone:** the cases of the shared code, such as a closed list, the filters and the sweep of widths.
- **The promise:** in each file, one case for each tool notes each request to the game's site, each socket, and each use
  of the cookies and of the browser's stores (`watchLogin` in `tests/userscript-page.ts`). Only the page's own code asks
  for a game.

Each change of the tools' code marks every installed userscript as out of date until it updates itself. So the parts of
one change go live in one release.

## Alternatives

- **A sample game,** to show the review before a player imports one: a bot game is not the player's own, and the
  early access is for players who bring their games.
- **An Undo, not a question** (before the question), as Gmail does: the site deleted the game at once, and its row
  showed "Deleted …" with an Undo until the page loaded again. A delete and a slip cost one click each. But an Undo
  could restore a game without the results that its review snapshot reads, once the site removes an earlier engine's
  results (design 20, item 8). The question costs a second click on each delete.
- **The free `pages.dev` address:** the owner's domain is the lasting one.
- **Listed in search engines:** after the first players' reports.
- **A note that the labels may change:** not needed, since a change reaches stored games by itself.
- **No Review link:** a bare link led to a review with no game. The Review tab gives the link a use: it imports a
  game, and the last review is a click away. Before design 22, the link opened the last game reviewed.
- **Google Analytics in Google's consent mode** (the site's analytics until 2026-11-09): its reports needed 43 custom
  dimensions, 3 custom metrics, 3 calculated metrics, 4 key events and 6 explorations, each set up by hand, and a
  consent banner for its cookies. PostHog's event properties need no setup, and its cookieless mode needs no banner.
- **PostHog's snippet** in place of posthog-js from npm: it loads PostHog's latest `array.js` from PostHog's address,
  which EasyPrivacy (one of uBlock Origin's default lists) blocks. The npm client's version is the lockfile's, and
  its events' address is not in uBlock Origin's default lists.
- **PostHog's cookieless mode `on_reject`,** with a consent for cookies: more exact counts of returning visitors, for
  a banner on every site. The daily hash answers the questions of design 17.
- **Cloudflare's automatic Web Analytics** (one click on a Pages project): it adds the beacon to every page as it is
  served, so the beacon would start before a page removes a game from its address (design 22).

## Consequences

- The steps are issues in beads (label `site`): in progress while they run, open when they wait.
- The site's name changes in the pages. The bookmarklet's link text says Hedge School.
- A game that Constellation exports from another start cannot be imported yet.

## Where it is

- The switch, the name and the version: `src/lib/edition.ts`, `vite.config.ts` (the commit). Both sites read the
  switch in `packages/site/src/edition.ts`, and show the name and its "Early Access" link with
  `packages/site/src/SiteName.svelte`.
  The last game reviewed: `src/lib/game/store.ts`, read by `packages/review/src/ReviewTab.svelte`. The hidden
  pages: `src/routes/{puzzles,learn,lab/engine}/+page.ts`. Search engines: design 23.
- The import of Constellation's export: `src/lib/game/constellation.ts`, with its tests.
- Deleting a game: `deleteGame` in `src/lib/game/store.ts` (the shared store's, `packages/analysis/src/games.ts`),
  the rows in `packages/review/src/GameList.svelte`, which `ReviewTab.svelte` beside it gives the games, the
  question in `packages/site/src/ConfirmDialog.svelte`.
- One tab for each game's review: `packages/analysis/src/reviewLock.ts`, used in `src/routes/review/+page.svelte`.
  The check for a deleted game: `keepBranches` in `packages/analysis/src/analysis.svelte.ts`.
- The pages: `src/routes/{about,notation,developers,privacy,notices}/+page.svelte`, `src/lib/SiteFooter.svelte`,
  `packages/site/src/prose.ts` (their text style). The notices page is `packages/site/src/NoticesPage.svelte`, which
  Cyanotype's page shows too. It holds the site's terms, the engine's terms, the works in the engine's modules and the
  icon of the quality label Excellent. `packages/site/src/LibraryNotices.svelte` gives its sections on the pages'
  libraries, ONNX Runtime Web and the font Fira Code. Hedge School's page gives it the sounds. A long URL in a
  library's copyright line breaks at any character (`wrap-anywhere`), so that the list fits a 320-pixel window.
- Analytics: `src/lib/analytics.svelte.ts` (on `packages/site/src/analytics.svelte.ts`, and PostHog's client in
  `packages/site/src/posthog.ts`), the banner `packages/site/src/ConsentBanner.svelte`, started in
  `src/routes/+layout.svelte`, or, when the address holds a game, by the page that removes it (design 22). The check
  in a browser: `tests/analytics.spec.ts`.
- Hosting: `package.json` (`build:cloudflare`), `.node-version` (at the root), `static/_headers`, `vite.config.ts`
  (the 404 page and the version). The setup, step by step, and how to deploy: [hosting.md](../hosting.md).

## Log entries

- [decisions/product.md](../decisions/product.md): "Early access: the review only, as Hedge School", "Early access:
  the second round", "Google Analytics in Google's consent mode, advanced", "Early access: the third round"
  (2026-10-12), "Deleting a game, and the browser's storage" (2026-10-12), "A question before a delete replaces the
  Undo" (2026-10-16), "strategyjam.org games through the bookmarklet and the userscript" (2026-10-18), "A meaf.us
  game's review links back to its game" (2026-10-21), "The Privacy page says what goes where, in less detail"
  (2026-10-22), "Cyanotype's early access, as Hedge School's" (2026-11-07), "PostHog in place of Google Analytics"
  (2026-11-09), "PostHog's requests through the sites' own address" (2026-11-19),
  "A proposal: buttons in the history lists" (2026-12-29), "Buttons in meaf.us's history list" (2026-12-29),
  "The words for the history lists' buttons" (2026-12-30).
- [decisions/architecture.md](../decisions/architecture.md): "The site's repository is public" (2026-10-17), "The
  repository's variables name their site" (2026-11-13).
