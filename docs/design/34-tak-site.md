# Mistak, the Tak site: a plan, on Hedge School's and Cyanotype's design

**Status:** proposed. Built: the site's shell (abscls-shfz.18.4), `apps/mistak`, unlaunched, PTN's moves and records
and TPS (abscls-shfz.18.5), the board drawn from a position (abscls-shfz.18.6), the import (abscls-shfz.18.7), the
tools for playtak's pages (abscls-shfz.18.21), and the engine's rules on the site (abscls-shfz.18.11).
**Planned:** 2026-11-23 (abscls-teoc). **Revised:** 2026-11-23 (abscls-shfz.18.1).
**Scope:** every feature of Hedge School and of Cyanotype, unless a fact blocks it ("The rules of this work").

## Context

The owner chose Tak as the next game for an engine (epic abscls-shfz). In the session
f22f4acf-a7b1-4268-99ff-c352f2d89dd7, in their message of 2026-11-23 at about 17:50 (UTC+8), the owner wrote:

> I'd like to build another site similar to Hedge School and Cyanotype. Hopefully most of the features can carry over
> to this game without much effort. Agreed for playtak bot. We need a way to play games against anchor bots, though.
> Do we have the code and weights for them? Also we don't need to invent notations and protocol because unlike
> Enclosure and Blueprints, Tak has established its own already.

The same message put the GPU's work after Blueprints' run: "I'd say we work on parts that won't use GPU first. I
would hope Blueprints run be prioritized for now." The coordinator's comment in abscls-shfz quotes the whole message.
The answers to the first version's questions are in a comment of abscls-shfz.18 (the same session, 2026-11-23,
18:57 CST) and in a comment of abscls-shfz (19:20 CST). The names are in a comment of abscls-shfz.18 (19:30 CST).

The engine repository's research and plan for Tak are in its `games/tak/docs/`:

- `research/README.md`: the community, the engines, and "What this means for our engine".
- `research/ptn-ninja.md`: PTN and TPS (section 5), ptn.ninja and its links (section 2.6), playtak's PTN (section
  4.1).
- `research/playtak.md`: the play site, its web client, its API and its database (section 6).
- `research/community.md`, section 1.0: Takana, the community's review bot in Discord.
- `design/02-rules.md` to `design/09-strength-play-and-analysis.md`: the engine's plan. Each one is proposed, not
  built.

### Tak, as the site needs it

- **The board:** a square grid, 3x3 to 8x8. A square is `a1` to `h8`, and `a1` is the first player's lower left
  corner (`research/ptn-ninja.md`, 5.2). Each player has stones and capstones: 21 and 1 on 5x5, 30 and 1 on 6x6
  (`research/rules-theory.md`, 1.2).
- **A move** places a piece on an empty square (a flat, a wall or a capstone), or moves a stack that the
  mover's piece tops. A stack move carries up to the board's side in pieces, in one direction, and drops at least one
  piece on each square of its path. Walls and capstones stop a stack. A capstone alone, at the end of its
  move, flattens a wall. There is no pass.
- **The first turn:** each player places one of the **opponent's** flats. This is the swap opening, the default of a
  record with no `Opening` tag (`research/ptn-ninja.md`, 5.3). playtak also has "no-swap" and "double black stack".
- **The end:** a road of flats and capstones that joins two opposite edges wins. When the board is full, or a player
  has no pieces left, the most flats on top win. The komi adds half flats to the second player's count, in a flat
  win only. A flat tie is a draw. playtak also draws a game after 50 plies with no placement and no flattening. The
  engine's rules propose the same draw rule, which waits for a decision (`design/02-rules.md`).
- **Where people play:** playtak.com. Of its 883,250 games, 73% are 5x5 and 23% are 6x6. In 2026, 6x6 games had komi
  0 (53%), 2 (40%) or 2.5 (7%), and 5x5 games komi 0 (`research/rules-theory.md`, 2.2).
- **Tak's own formats:** PTN for moves and games, TPS for a position (`research/ptn-ninja.md`, section 5).
  - A placement is `a1`, `Sd3` or `Cb4` (`F` for a flat may be left out).
  - A stack move is `4c3>` or `3b2+111`: the count, the square, the direction (`<`, `>`, `+`, `-`) and the drops.
  - The marks: `*` when a capstone flattens a wall, `'` for tak and `"` for Tinuë, and `?? ? ?! !? ! !!`.
  - The results: `R-0`, `0-R`, `F-0`, `0-F`, `1-0`, `0-1` and `1/2-1/2`. A game is `[Tag "value"]` lines, then
    `1. a1 f6` and so on, with comments in `{ }`.
  - TPS is `x6/x6/x6/x6/x6/x6 1 1`: the rows from the top, the player to move and the move number. It holds no
    komi, no opening and no result.
- **playtak's API:** `https://api.playtak.com/v1/games-history/ptn/{id}` gives a finished game's PTN, with its
  `Komi`, `Clock` and players' tags (`research/playtak.md`, section 6). The ids are integers from 1 to 883,250.
  The API refuses a request from another site's page (CORS): it answers an unlisted origin with status 500 and
  "Not allowed by CORS". "The check of CORS" gives the answers.
- **playtak's web client** is `playtak-ui`, in the US Tak Association's repositories (MIT). It shows a 3D board, and
  a 2D board that embeds ptn.ninja (`research/playtak.md`). A player watches a game in progress there too.
- **ptn.ninja** is the community's board and viewer (AGPL-3.0). A link is `https://ptn.ninja/<PTN>&ply=<n>`, with the
  PTN as text or compressed by lz-string (`research/ptn-ninja.md`, 2.6). Its own extensions add branches and notes
  to PTN (5.4), and engine notes such as `{name:"Tiltak" … pv> c3 d4}` (3.6).
- **Takana** reviews a game in Discord from a playtak id or PTN (`research/community.md`, 1.0), at three levels
  (Quick, Standard and Deep). It gives the game's statistics, a mark for each move (Spectakular, Brilliant, Great,
  Tactical, Good, Innacurate, Mistake, Blunder, Fatal) with a key on a move that every other move would make a
  Mistake, each player's accuracy from the loss of win chance, the flat count on its chart, "game snapshots", and a
  ptn.ninja link with two suggested moves for each position. Its thresholds and its weights are not public. "Takana's
  features" gives the site's part for each one.
- **The rights:** Crab Fragment Labs is the company of James Ernest, who designed Tak with Patrick Rothfuss (2016).
  It is the home of Cheapass Games, Tak's first publisher. Cheapass licensed its games to Greater Than Games in 2019,
  Flat River Group bought that company in 2021, and it stopped all publication of the games in 2025. Crab Fragment
  Labs then took Tak's rights back, and looks for a partner for a new print edition (`research/community.md`,
  "Summary" item 5 and section 6, and `research/rules-theory.md`). The research found no policy of theirs on fan
  software or AI. The site does not write to them, and it uses no art of Tak's.

### The rules of this work

- **Tak is another's game.** "We build AI and analysis for it, never our own copy of the game" (the engine
  repository's `games/tak/docs/design/02-rules.md`). The site runs no play between people. Practice is a game
  against the site's bot, as on Hedge School (design 24).
- **Every feature carries over, unless a blocker stops it.** A blocker is a fact: a part of the engine that does not
  exist yet, a licence, a platform's rule. Another rule of this plan is not a blocker. Each feature's row says "As it
  is", "With a change" or "Blocked by" a fact. A feature that waits for the engine names the part of the engine that
  it waits for. The two sites' features are in shared packages, so a feature costs Tak only its game's parts.
- **Unfinished games too,** as on Hedge School and Cyanotype (item 9). The engine's plan reads a game finished or not
  too (`games/tak/docs/design/09-strength-play-and-analysis.md`, "Decision: play and analysis", item 4).
- **Tak's formats, none invented:** PTN, TPS, playtak's ids and ptn.ninja's links.
- **The engine runs in the visitor's browser, on the CPU,** from the engine repository's browser pipeline
  (`core/wasm/`). Tak has no engine code and no network yet. Its training waits for the GPU (abscls-shfz.2).

## Decision

1. **Hedge School's design, with Tak's parts.** The site has Hedge School's and Cyanotype's pages, layout, review,
   Analysis board, import, tools, Practice and settings, as their design documents give them. Only the game's own
   parts change: the board and its stacks, the player's own moves, the notation (PTN) and the position (TPS), the
   import from playtak, the reader of playtak's page, the players' cards (the flats and the pieces left), the sounds
   and the texts that name a move. A design document of Hedge School holds for Mistak, unless this document
   names a departure. This is design 33's item 2.
2. **The names:** the site is **Mistak**, at `mistak.abstractclass.org`, and its engine is **Takumi**. Both hold
   "tak". A check on the day of the choice found neither name on a playtak player or bot, no Tak project on GitHub
   named Takumi, and no repository named like Mistak about Tak. The names go where the other
   sites put theirs: the folder `apps/mistak`, the storage keys and the window messages (`mistak:…`, as
   `cyanotype:engine:2` and `cyanotype:failed`), the review file's format (`mistak-review`) and the analysis file's
   (`mistak-analysis`), the files' names (`mistak-…`), and the D1 databases (`mistak-games` and
   `mistak-games-preview`).
3. **Move, do not copy** (design 29, item 11, and design 33, item 4). A part that a second site uses is in
   `packages/` already. A part that Mistak is the first to need, and that is not Tak's alone, goes into a
   package in its first commit ("What the sites share, and what a third site adds").
4. **The moves: PTN's strings.** The engine and the site name a move by one PTN spelling, so that the move tree and the
   stored results key on it (design 29, item 2). The written form is the short one, the form to which ptn.ninja
   normalizes a move (`research/ptn-ninja.md`, 5.6): no `F`, no count of 1, and no drops when all the pieces go to the
   next square (`a1`, `c3>`, `3b2+12`). PTN allows each of these omissions (5.2). The reader takes every spelling that
   ptn.ninja and playtak's export write, the explicit 1s too (`1e4<1`), and reads it as the short form. It refuses a
   move whose drops are not the pieces that it takes (`3c3>11`), which ptn.ninja changes silently. It also refuses the
   PTN page's arrows and the top piece's letter after a stack move (`a1>C`), which neither of the two writes, and its
   error names the arrow or the letter. The double black stack's first move is `a1`, as ptn.ninja and the engine name
   it. A record writes it `2a1`. The engine request settles the form with the engine repository.
5. **The marks.** The writer writes `*` on a flattening, as the PTN page "most strongly" recommends. The reader
   refuses a `*` that the move does not confirm, as Cyanotype's reader refuses a capture mark. It reads `'` and `"`,
   and keeps no meaning from them: a mark of tak or Tinuë is a claim that the site does not check. The quality marks
   are PTN's, as the review's labels write them (design 13).
6. **The record is a PTN file,** with ptn.ninja's extensions where PTN has no form of its own.
   - **The tags:** `Size`, `Komi`, `Opening`, `Player1`, `Player2`, `Rating1`, `Rating2`, `Date`, `Result`, `Site`,
     `PlayTakID`, and `TPS` for a set-up start, in the place of Hedge School's `Position` tag.
     The writer writes no `Result` tag for a game with no result, because ptn.ninja takes no `*` there. The `*` ends
     the moves. For a game with no result, the record of a shared link keeps a tag such as `?` as the sender's record
     has it. A `Komi` tag of `.5` reads as 0.5, as ptn.ninja takes it.
   - **The records that the reader refuses by their tags,** each with a plain sentence at the tag: no size, a size that
     is not a number from 3 to 8 or is not the `TPS` tag's, a `TPS` that is no position, an `Opening` that PTN does not
     name, a `Position` tag, a `Komi` that is not a number of flats, whole or half, or is beyond the size's limit, a
     `Result` that is no result or differs from the moves' end, and a tag of the reserve that is not the size's own
     count. The reserve's tags are `Flats` and `Caps`, and `Flats1`, `Caps1`, `Flats2` and `Caps2` for one player each
     (`research/ptn-ninja.md`, 5.3 and 5.6). ptn.ninja plays such a record with the counts that they name, so it is
     another game, and the engine would play it with the size's own. A tag that names the size's own count is taken:
     playtak's export writes both on every game.
   - **The turns** are PTN's: `1. a1 f6`, a number for each pair of plies, as PGN numbers chess. The review judges
     each ply: a game of one move a turn (design 29, item 2).
   - **The variations:** ptn.ninja's branches (`{3w1}`), so that ptn.ninja opens the annotated record.
   - **The evaluations:** ptn.ninja's engine note in a comment, in the place of Hedge School's `[%eval]`, so that
     ptn.ninja shows them.
   - **Three forms of the other sites' records are not in Mistak's,** because of how ptn.ninja reads them ("The
     annotated record"):
     - **No `N...`.** ptn.ninja reads the move after `3...` at a branch's start as White's. So a branch at Black's move
       starts with ptn.ninja's placeholder: `3. -- c2`. On the main line ptn.ninja writes no `N...` after a comment, and
       neither does Mistak.
     - **No `*` at the end of a game with no result.** ptn.ninja reads that `*` as Black's placeholder. In a record
       with a branch, it then stops with an error and shows no game. The plain record and the record that the Review tab
       takes keep their `*`.
     - **No `Annotator` tag.** ptn.ninja does not know the tag, and shows a warning each time the record opens. The
       note before the first move names the site.
7. **A position is TPS.** The board editor's field, the Analysis board's Import and a link's start hold it. TPS holds
   no komi and no opening, so the record's tags and a link's tags carry them, as a record's `Komi` tag does on Hedge
   School (design 21, item 9). The engine's position check (as request 16 and request 28 gave the two other games)
   checks that a game can reach it.
8. **The sizes, the opening and the komi.** The site reviews what the engine's network plays: 6x6 and 5x5, the swap
   opening, and the komi that the release names as trained. The engine's design 04 proposes 5x5 at 0 and 6x6 at 0 and
   2, each with a normal spread of one flat (`games/tak/docs/design/04-board-sizes-and-komi.md`). The owner's
   message in abscls-shfz adds "I'm thinking to add even more komi variants", so the site takes its range from the
   release. It refuses another size, another opening or a komi outside that range before the review, with its
   reason, as Hedge School refuses other rules (design 18, item 3). The reason is a fact: a network gives no true
   values for a size or an opening that it did not learn, so its labels there would mislead. Takana reviews the
   double black stack opening too, and the site refuses it until the engine trains it. Each site's
   `scripts/engine.mjs` gives its komi limit, its record's `MAX_RECORD_KOMI`, to the engine step (`fetchEngine`).
   Tak's limit depends on the size. One table holds each size's limit (`apps/mistak/src/lib/game/komi.ts`), behind the
   record's check by its tags and a board's check by its start. Its values are provisional until a release names its
   range: the farthest komi mean of the size and three standard deviations (3 flats on 5x5 and 5 on 6x6). So each check
   of a komi (the record's reader, a board's link, an analysis file, the board kept in the browser) takes a limit by the
   start (`KomiLimit`, `packages/record/src/record.ts`), and the record's reader checks the `Komi` tag once the tags
   end, so that the `Size` tag can come after it. The engine step needs no limit for each size: the engine's cap is one
   number for every size (`Rules::MAX_USER_KOMI`), and each size's trained range lies within it. Each new size or
   opening that the engine learns is a new release of the site.
9. **Unfinished games, as on Hedge School.**
   - **The import and the review** take a record whose result is `*`, and review it as any game (design 21, item 8).
   - **The Analysis board** starts from any position, as on Hedge School (design 21): a game, the standard start of
     each trained size, the board editor, a TPS, a list of moves and the free Import.
   - **The tools for playtak's pages** read a game in progress too, with the result `*`, and the page opens it in the
     review or on the board, as Hedge School's tools do ("The tools for playtak's pages").
10. **The ways in:**
    - **The Review tab** (`/review`) takes a game, as on the two other sites: one box and its button. The box takes a
      link to a playtak game, a PTN Ninja link, or a record in PTN, which needs no network.
    - **A link to a playtak game:** any address under `https://playtak.com/games/<number>`, such as a viewer's. Only
      the number counts. The box also takes the number alone, and its hint does not name it: a player knows the link.
      The API refuses a request from the site's page, so the site's own Pages Function fetches the PTN from playtak's
      API and gives it to the page ("The check of CORS"). The API's history holds finished games, so a game in
      progress comes in by the tools.
    - **A playtak link that holds its game:** `https://playtak.com/?load=<PTN>`, which playtak's board writes and
      opens, for a finished game or one in progress. The page reads the PTN from the link, with no request.
    - **A PTN Ninja link:** the site reads the PTN from a long link's path. A short link (`ptn.ninja/s/<id>`) holds no
      game, and the page asks PTN Ninja's shortener for it ("PTN Ninja's short link").
    - **The import page** (`/import`) is where a link from outside arrives, as on Hedge School: `#playtak=<number>` (a
      parameter named by its payload, design 22), `#record=` and a tool's game (`#tool=`). It has no form. A refusal
      shows why, with a link to the Review tab. The page alone goes to the tools page.
    - **The Import dialog** belongs to the Analysis board, as on the two other sites: a position and moves (ticket 19).
    - **A game from playtak's page,** finished or in progress, by the bookmarklet or the userscript ("The tools for
      playtak's pages").
    - **A link back:** the review shows "View this game on playtak" from the `PlayTakID` tag, as Hedge School's review
      does from `Site` (design 18, item 2). It also offers "Open in PTN Ninja" at the position on screen.
      playtak's games database holds no moves of a game until it ends, so the page of a game in progress shows an empty
      board. For a record with no result, a small line under the links says so: "The playtak.com link shows the moves
      only after the game ends." The line names the link, because playtak.com's own board shows a game in progress to
      its players and to those who watch it. The link stays, because it works for a player who comes back after the end.
11. **The engine:** the engine repository's browser pipeline builds Tak's module, as it builds HedgeFund and StampDuty.
    Before a network exists, the module runs the rules with a test network ("Before the network").
12. **Practice against Takumi,** the site's bot, as Hedge School's and Cyanotype's (designs 24 and 25, design
    33): its settings, its stored games, a start from a set-up position, "Play the bot from here" and the points
    bar. Practice's settings add the board's size ("Practice against Takumi", below).
13. **The features that wait for the engine** each get an issue that depends on the engine's issue, as Cyanotype's
    did: the GPU (design 15, abscls-shfz.18.28), the area map (design 30, abscls-shfz.18.29), the threat (design 31,
    abscls-shfz.18.30), the opening book with the Openings page (design 32, abscls-shfz.18.31), the networks' choice
    (design 09, abscls-shfz.18.32) and Practice (abscls-shfz.18.22). Each one needs a part of the engine that its
    first release does not have. The check `engine-kinds` holds the engine lock to the same list.
14. **No playtak game in the public repository.** playtak asks people not to scrape it, and its database has no
    licence (`research/playtak.md`, "Open questions", 7). The repository is public, and CLAUDE.md asks before any
    public use of other people's games. So the tests, the home page's replay and the examples use records written by
    hand and the engine's own games. A check against playtak's games runs locally and commits nothing. The import
    fetches a game only when a player asks for it.
15. **Left out:**
    - **The parts that only Enclosure has** ("The parts that only Enclosure has"). Tak has none of them.
    - **The prototypes** (Puzzles, Learn and the engine lab), while Hedge School keeps them as prototypes, as
      Cyanotype does. Tak's puzzles would be Tinuë puzzles, after a solver.
    - **Takana's own marks and its snapshots** (the rare top moves, Fatal and the game snapshots), for now. Their
      rules and thresholds are not public, and the site's labels follow the published methods of chess.com and
      Lichess, as both sites do. Takana's idea of a "rare" move can be explored after the site ships with its own
      labels (abscls-shfz.18.2).
16. **The site stays unlaunched** until the owner says to launch it ("How the site stays unlaunched").

## Each feature, and what carries over

Each row is a feature of Hedge School or of Cyanotype, with the design that holds it. "As it is": the shared code and
the site's settings serve Tak with no change beyond Tak's words. "With a change": Tak needs work, which the row names.
"Blocked by": a fact stops the work now. For a part of the engine, the row names the part, and the work starts when
the engine has it. "Left out": a part that Tak does not have, or a prototype (item 15). Cyanotype has every feature of
Hedge School but those that design 33 ("The gaps from Hedge School") names.

### The pages

| Page | Carries over | Why, and the work |
|---|---|---|
| Home (`/`) and its replay | With a change | A replay of a Tak game on Tak's board. The game is one of the engine's own games, not a playtak game (item 14). |
| About, Privacy, Notices | With a change | Tak's texts. Privacy names the request to api.playtak.com, which the site's Function makes for the player, the request to url.ptn.ninja for a short link, and Practice's stored games (design 25). Notices lists the engine's terms and the libraries (lz-string, MIT, for ptn.ninja's links). |
| How reviews work | With a change | Tak's words and examples. The shared sections are in `packages/review/src/howReviews`. |
| Notation (`/notation`) | With a change | PTN and TPS, with links to the ustak pages, and the site's short form (item 4), its marks (item 5) and the parts of its annotated record. No notation of our own. |
| The review (`/review`) | With a change | "The review". The Review tab takes a game (item 10). |
| The Analysis board (`/analysis`) | With a change | "The Analysis board and its starts". |
| The board editor (`/editor`) | With a change | A position in TPS, with stacks, for each trained size ("The board"). The engine's position check checks it (the request, item 5). |
| Import (`/import`) | With a change | The arrival of a link alone: a playtak game's number, a record and a tool's game (item 10). An unfinished game is reviewed too (item 9). |
| Tools (`/tools`), bookmarklet, userscript | With a change | "The tools for playtak's pages". |
| Practice (`/practice`) | With a change | "Practice". |
| Developers (`/developers`) | With a change | The shared sections (`packages/import/src/developers/`), with Tak's refusals and an empty partner list, as Cyanotype's. |
| The engine measure (`/lab/measure`) | With a change | `packages/measure` with Tak's default settings and positions. Its numbers wait for a network. |
| The board lab (`/lab/board`, Cyanotype's) | With a change | Tak's board drawn from fixed positions, for the board's work before the engine. |
| Openings (`/openings`), `/lab/book-table` | Blocked by the engine's opening book for Tak | The page needs a Tak book from the engine (request 22's method). Cyanotype waits for its book too. |
| Puzzles, Learn, `/lab/engine` | Left out while prototypes (item 15) | Hedge School shows them only in the full edition. Cyanotype takes each one when Hedge School makes it public. Tak's puzzles are Tinuë puzzles, which the community already uses. |
| The site map, robots and headers | As it is | Designs 22 and 23, with the site's address. |

### The review

| Feature | Design | Carries over | Why, and the work |
|---|---|---|---|
| The review's analysis: the sweep, then the depth per move | 05, 16 | As it is | The game interface serves a game of one move a turn. The budgets are Hedge School's until Tak's games are measured (design 33, "Consequences"). |
| An unfinished game (result `*`) | 21, item 8 | As it is | Reviewed as any game (item 9). |
| The layout: the board, the charts, the columns, the tabs | 06 | With a change | The board is square. A stack needs room for its height ("The board"). |
| The engine's lines and the player's variations | 07 | With a change | A line on hover draws each move: a placement's piece, and a stack move's path with its drops. |
| The image of a line, and its GIF | 07, item 17 | With a change | Tak's board in the image. The shared code is `packages/review/src/lineImage.ts` and `gif.ts`. |
| The quality labels | 10 | With a change | Chess.com's bands on the win chance, as on both sites. A draw counts as half a win in the win chance ("Draws"). Takana's own classes (Spectakular, Fatal) are left out for now (item 15). |
| The review's settings: "Review by" (a turn or a move) and "Review for" (Both, or one player) | 10 | With a change | "Review for" with White and Black. A Tak turn is one ply, so by turn and by move judge the same: "Review by" does not show ("What the sites share", item 3). |
| Hard positions, the accuracy's weights, the Difficulty chart | 14 | As it is | KaTrain's complexity on the win chance. |
| The Advantage chart | 06, 14 | With a change | A second line for the flat count, with the komi, as Takana's chart shows it and as Hedge School's chart has its area line. The engine gives the flat count in the position ("The engine request", item 4). |
| The players' cards | 06 | With a change | Each player's name and rating (`Player1`, `Rating1`), the flats on top, the stones and the capstones left. Black's card names a komi that is not 0 after its flats ("2 flats +1½", `komiCard.ts`), as PTN Ninja's turn indicator shows it after Black's flat count, with a title in the glossary's words: flats added to Black's flat count, which count only in a flat win. It sits beside the count that it adds to, and Black's name keeps its room at 390 pixels (a tag on the name's line, as PlayTak shows a rule's tag, cut the name there). |
| The lead | 06, 09 | With a change | Tak's network has no lead. Its score head gives the flat margin if the game ends by the flat count (`games/tak/docs/design/06-heads-and-results.md`). The reply keeps KataGo's `scoreLead`, but no loss trains its output (the engines' `games/tak/docs/design/12-browser-module.md`), so the page shows no lead anywhere: Tak's view says that its engine gives none (`noLead` in `takView.ts`; design 29, item 9). The engine header's rows give the margin alone ("Expected final margin White +1 ± 2 flats", and the threat's "If Black skips a move: margin …"). The candidates' table has no Lead column, and a candidate's note on the board gives the win chance alone. The review's losses beside the win chance are in the margin: the move list's numbers, the tooltips' and the chart's "Margin: White +1.0 flats", the Report's "Avg margin loss", and a variation's moves. The quality labels go by the win chance, as on every site. |
| A review by an earlier engine opens as a snapshot | 20 | As it is | `packages/analysis/src/storedReview.ts`. The word "snapshot" is the glossary's: Takana's "game snapshots" are a game's highlights, another thing. |
| The area map | 30 | Blocked by the engine's maps (heads C0 and C4) | Tak's network has a map of a flat ending (head C0) and a map of road threats (head C4), "Analysis later" in the engine's design 06. The area map's styles fit the flat map. |
| The weak walls | 30 | Left out | Enclosure's edges alone. Tak's walls are another thing. |
| The threat | 31 | With a change | Tak has no pass. The engine searches the position with the other player to move (its move `pass`). In Tak that is the road threat. The site calls the pass a skipped move. The threat's size is in win chance alone, because the network has no lead. In the first two plies and at the end of a game there is no threat, and the switch says why ("Where it is"). |
| The opening book in the review | 32 | Blocked by the engine's opening book for Tak | With the Openings page. |
| The move sounds | 08 | With a change | "The sounds". |
| The player's notes | 33 | With a change | `packages/review/src/notes.ts`, with Tak's move names. The right button on every board, and Lichess's shapes ("The board"). |
| The review lock, the kept tree, the removal of earlier results | 11, 20, 29 | As it is | The analysis package. |
| The archive check: an archive's records read through the site's code path | 33 | With a change | playtak's games through the import, the reader and the engine's check. It runs locally and commits no game (item 14). |

### Takana's features

Takana is the community's review bot (`research/community.md`, 1.0). Each of its features, and the site's part:

| Takana's feature | The site's part |
|---|---|
| A review from a playtak id or PTN | The import (item 10). |
| Three levels: Quick, Standard and Deep | The engine's settings: the visits, the time and the depth (designs 09 and 16). |
| The game's statistics | The review's Report: the result and the counts of each label (design 06). |
| A mark for each move | The labels, on chess.com's bands (design 10). |
| The key: every other move would be a Mistake | Great, the only good move (design 10, item 6). |
| Spectakular, Brilliant and Tactical: rare top moves | Left out for now (item 15, abscls-shfz.18.2). Their rarity score and thresholds are not public. |
| Fatal: a move that hangs a road, a tinuë or a gaelet | A Blunder by its loss of win chance (design 10). The mark of its own is left out for now (item 15). |
| Each player's accuracy from the loss of win chance | The accuracy (design 14). |
| The flat count on the chart | The flat line on the Advantage chart ("The review"). |
| "Game snapshots": rare moves, the start of the middle game, big Fatals and Blunders | Left out for now (item 15). Hedge School has no list of a game's highlights. A list of a game's key moments would be a new feature for every site, in `packages/review`, with a plan of its own. |
| A ptn.ninja link with two suggested moves in each position | The annotated record's engine notes, opened in ptn.ninja, and "Open in PTN Ninja" (items 6 and 10). |

### The Analysis board and its starts

| Feature | Design | Carries over | Why, and the work |
|---|---|---|---|
| The board from a game: the review's "Analyze", a record, a shared link, an analysis file | 21 | With a change | Tak's board and record. An unfinished game opens too (item 9). |
| The board from the standard start, the board editor, a TPS or a list of moves | 21 | With a change | As on Hedge School. The standard start is the empty board of each trained size. The board editor makes a TPS with stacks ("The board"). The free Import takes a TPS or PTN's moves. |
| Evaluate quality on request, the main line, Make main line | 21 | As it is | The shared view. |
| One board kept in each browser | 21 | As it is | |
| The komi on the board | 33 | With a change | The `Komi` tag, in half flats, in the trained range (item 8). |
| A position's check | 21, 33 | With a change | The engine's check of a TPS (the request, item 5). |
| Play the bot from here | 33 | With a change | The bot starts from the board's TPS, as Cyanotype's bot starts from its position, or from the record's moves. |

### The engine and its settings

| Feature | Design | Carries over | Why, and the work |
|---|---|---|---|
| The engine in the browser, its workers, its pool | 02, 03, 09 | As it is | `packages/engine` knows no game. Tak's module speaks the same protocol (the request). |
| The engine's settings: the switch, the visits, the time, the depth, the workers | 09, 16 | As it is | |
| The networks' choice | 09 | Blocked by a second network for Tak | Hedge School offers two networks. Tak's first release has one, as Cyanotype's has. |
| The GPU | 15 | Blocked by the engine's GPU module for Tak | The pipeline can build a GPU module from an ONNX graph. The first build runs on the CPU. |
| The engine lock and its kinds | 29 | With a change | The check `engine-kinds` refuses a kind of Hedge School's that Mistak lacks, unless its exceptions file names the issue. Each kind that waits for the engine (the GPU, the practice bot) gets its line there (item 13). |
| The terms of the engine's release | requests 14, 29 | As it is | The release's terms file, on the Notices page. |

### Import, export and the partners

| Feature | Design | Carries over | Why, and the work |
|---|---|---|---|
| The Review tab's box and the import page | 22 | With a change | Item 10. |
| The Import dialog | 11 | With a change | The Analysis board's: a position and moves (ticket 19). |
| The review file and the analysis file | 13, 21 | As it is | The site's own formats (`packages/analysis/src/reviewFile.ts`), with the site's format name. |
| The annotated record | 13 | With a change | PTN with ptn.ninja's branches and engine notes (item 6). |
| The shared link (`#packed=`) | 13, 22 | As it is | |
| Partner sites | 18 | With a change | The frame in `packages/import`, an empty list, as Cyanotype's. The partners' test too (below). |
| The player's games, kept in this browser | 11, 22 | As it is | The shared store and `GameList.svelte`. |
| The tools for a game site's pages: the bookmarklet, the userscript and the tools page | 11 | With a change | "The tools for playtak's pages". The loader and the tools page are `packages/import`'s. |

**The partners' test** (Hedge School's design 18, "Consequences") is as on Cyanotype ([design 33](33-cyanotype.md),
"Partner sites"). The build of the branch `partner_test`, and a local build with `VITE_PARTNER_TEST=1`, count
`127.0.0.1` and `localhost` as "the local test site". The live site and the `dev` preview never do. `docs/hosting.md`
gives the steps for the three projects.

### Practice

"Practice against Takumi", below, gives the page.

| Feature | Design | Carries over | Why, and the work |
|---|---|---|---|
| Practice against the bot, its forms and its worker | 24 | With a change | `packages/practice` holds the shared part. The bot has one search thread or several threads, and the GPU waits for its module (abscls-shfz.18.28). The settings add the board's size, and the komi is in half flats in each size's range (item 8). |
| Practice's games stored on the site's server (D1) | 25 | As it is, in a build with `MISTAK_STORE_PRACTICE_GAMES` | The site's own Pages Function (`functions/api/practice-games.ts`, the shared `storedFunction.ts` with Tak's check in `src/lib/practice/stored.ts`) and its two D1 databases, production and previews, as Cyanotype's (`docs/hosting.md`, "Mistak's practice games"). The side is `white` or `black`. The databases, their bindings and the variable are the owner's steps. |
| Practice from a set-up start | 24, 33 | With a change | The bot starts from a TPS. The rules check the position first, as on Cyanotype's page. |
| Practice's points bar | 24 | With a change | One lane with the flat counts, with the komi. Tak has no area, so there is no second lane. |

### The site's frame

| Feature | Design | Carries over | Why, and the work |
|---|---|---|---|
| The product's shape: the store in this browser, the explanations, the devices, the look | 04 | As it is | The shared packages, with Tak's texts. |
| The header, the footer, the menu, the theme | 29 | As it is | `packages/site`, with the site's name and logo, and the links of Cyanotype's header (`JamHeader.svelte`). The header's breakpoints need the layout test with Tak's links. |
| The early access and its build switch | 11 | As it is | `edition.ts` and `SiteName.svelte`, with the site's own repository variable. |
| Search engines and link previews | 23 | With a change | A preview image of Tak's board. |
| The logo and the colour | 12 | With a change | A logo of the site's own: a stack of flat stones under a capstone, each stone moved sideways and the lowest one drifting off into a mist, in cream on a dark pine tile (`#24443d`, `#efe8d8`). The flat stones of a drawing have one size. No art of Tak's, which belongs to its rights holder ("The rights"). The About page does not show or explain the logo, as Cyanotype's does not (design 33, "The logo", item 3). |
| The analytics, with PostHog, and the consent of the practice games' link | 17, 25 | As it is: a build that stores practice games asks with the shared card, "Help Mistak get better", and one that stores none asks nothing | The shared analytics. The account's one Web Analytics site, `abstractclass.org`, takes every subdomain's beacon, so the site uses the shared `CF_ANALYTICS_TOKEN` and needs no Cloudflare step of its own (`docs/hosting.md`, sections 5 and 9). |
| Support Us | 22 | As it is | `packages/site`, as on both sites, with the site's name. |
| The error page, the notices of a page that does not load | | As it is | `packages/site`. |
| The check of a deployed site | | As it is | `@abstractclass/site/release-check.mjs`, with the site's addresses, its menu and the check of Practice's Function (`docs/hosting.md`, "Deploy, check and roll back"). |

### The parts that only Enclosure has

These are not in Cyanotype either, and Tak has none of them, so each one stays out (item 15): enclosuregame.com as a
partner, the tools for meaf.us and Constellation's export, the board's layers of Enclosure (its regions and its
invincible edges), the weak walls, and Practice's area lane.

## The board

Tak's board is the site's own part, as Blueprints' hexes are Cyanotype's.

- **A square for each cell, with the files and the ranks** on its edges, `a1` at the lower left, as ptn.ninja and
  playtak show it. The board turns, so that the second player can see it from their side.
- **A stack:** as ptn.ninja draws it, whose board is playtak's 2D board too. The pieces that one move can carry (the
  top ones, as many as the board's width) stand as a pile at full size, each a step higher than the one below it, so
  that each shows its front edge. The top ten of the pieces under those are bars beside the pile, one column from the
  pile's foot up, so that the highest bar is the next piece under the pile. Pieces below those ten are not drawn: the
  line of text has the whole stack. The stack's height is a number on the top piece, only while the square is pointed
  at or has the keyboard's focus, for a stack of two or more. It stands at the pile's foot when the top piece is a
  wall, which has no room for it. The preview card has no number.
- **The whole stack in text:** a line under the board gives the stack of the square under the mouse, with the
  keyboard's focus or tapped, piece by piece from the top, with a mark after the last piece that a move can carry and
  PTN's letter on a top wall (S) or capstone (C). It is empty for an empty square. Its room is kept: two lines, which
  hold any stack of 25 pieces at 360 pixels, and any stack of 26 with a flat on top. It takes no click. Nothing opens
  over the board, as a player moves on it.
- **The measures:** a full pile never touches the piece in the square behind it: the board's width less one, times the
  step, plus a flat's side, is less than the square's side. A flat is 50% of the square and the step 6.5%, which
  leaves 4.5% on 8x8, more than the pieces' lines on the smallest squares. A test holds it for each width from 3 to 8.
  A lone piece stands at the square's middle, and a pile grows up from it. So no piece moves when another piece lands
  on it or leaves it, and the lowest pieces of all squares stay on one line. The board keeps a room over its top row
  for the tallest pile of that row: 1% of a square on 5x5, and 20.5% on 8x8.
  The site takes the way to show a stack from the sources of PTN-Ninja (`src/components/board/Piece.vue`,
  `src/i18n/en-us/usage.md`) and of playtak-ui (`src/js/board.js`, `src/index.html`), and no code, theme or image:
  PTN-Ninja is AGPL-3.0. The sizes that are PTN-Ninja's, taken as facts, are the flat's 50%, the bar's width of 15%
  and the ten bars. The shapes, the colours and the other measures are the site's own.
- **The kinds:** a flat is a square, a wall a bar turned to the diagonal, White's leaning to the left and Black's to
  the right, as on ptn.ninja, and a capstone the logo's form, a round top on a flat base, not wider than a flat. A
  wall on a stack stands one step lower. A wall or a capstone on top has a stronger line, because on a flat of its own
  colour this line alone shows it.
- **The colours:** the first player's pieces are light and the second's dark, as Tak's white and black. The shared
  code calls the first player "blue" (design 29, item 2), and the site's texts say "White" and "Black". The review's
  parts (the win bar, the dots, the chart's areas and the line's badges) draw the two sides in Tak's colours: the site
  sets the shared tokens of the first and the second player to White and Black (`app.css`). As on chess and Go sites,
  the side of the page's own lightness has a rim: White on the light theme, Black on the dark theme. The moves' text
  is in the ink colour.
- **The candidates' table:** a mid-tone background, between White's and Black's lightness, so that a row whose move
  favours White is lighter and one that favours Black darker. Each side has four steps, as Hedge School's table has,
  at 1.10, 1.20, 1.32 and 1.46:1 against the background. Each side mixes toward its own colour by its own amounts,
  because equal amounts give one side almost nothing. The table's muted text is darker than the page's on the light
  theme, and the text's own colour on the dark theme, so that it is at least 4.5:1 on every step. The site sets these
  tokens (`app.css`). Hedge School and Cyanotype keep the panel and their sides' colours (`site.css`).
- **The marks on the board:** the candidates' ranks are a small badge at the top right corner of the square where the
  move ends. Its number, and the numbers of the pieces that a stack move drops, are in the theme's text colour. While a
  candidate's line shows, its rank stays under the pointer, so that the pointer can leave it and the line goes. A stack
  move of a line is an arrow from its square to its last square, in its player's colour: one path, the shaft and the
  head, with one outline round it in the piece's line colour, so that no line crosses the arrow between its head and its
  shaft (`arrowPath` in `packages/review/src/arrow.ts`, with the line's measures `LINE_ARROW` in
  `lib/board/lines.ts`). A move shown faintly (a candidate pointed at, or the move that → plays at a fork) is drawn the
  same, in its mover's colour. Each move of a line has its number in a small disc at the square's top left corner, as
  large as a rank's badge. The threat's line has its numbers in warning triangles in the discs' places (design 31).
  The player's notes are drawn as Lichess draws its shapes: an arrow from one square's centre to another's, with a
  thick shaft and a large head, one path too, and a ring inside a square, both translucent. The arrow's path and its
  measures (`arrowPath` and `NOTE_ARROW`) are in `packages/review/src/arrow.ts`, because Cyanotype draws its note
  arrows with them too, scaled to its hexes (design 33, "The player's notes").
- **The moves' shapes in the move list:** in the variations and in the engine's line under the table, a placement is
  its piece and a stack move an arrow with a head 4 shafts wide (`MoveShape.svelte`, `SYMBOL_ARROW`). Each shape has
  one outline, outside its fill, so that no line cuts into the shape. The outline shows only where the fill alone is
  under 3:1 against the row, in the colour that stands out: White's shapes on the light theme and Black's on the dark
  theme have one, and the others have none. A shape with no border draws its edge in its own fill colour, so that it
  is as large as a shape with a border. A hollow shape (a move in the tree already) is its outline alone, in the
  colour that stands out.
- **The player's own move,** from the engine's list of legal moves, as Cyanotype's board takes a move. The site has no
  rules: the input matches the clicks against the list (`lib/board/input.ts`). The engine's `describe` reply gives the
  list for the position on the board, as it does for Cyanotype (`packages/engine/src/client.ts`). The analysis replies
  do not carry it. 6x6 has 4,572 move slots (`games/tak/docs/design/03-moves-and-policy.md`), so the list is short
  enough for that reply. The clicks are PTN Ninja's, the board that Tak's players know. Mistak reads PTN Ninja's code
  (AGPL-3.0: `BoardIX.selectSquare` and `dropSelection` in `src/Game/Board/ix.js`, and its `usage.md`) for the method
  only, and copies no code.
  - **A placement:** a click on an empty square places a flat at once. A click on the piece just placed changes it,
    in the order flat, wall, capstone, and then the flat again, among the pieces legal there. The changed move takes
    the place of the move just made. A
    piece chosen first, from the buttons Flat, Wall and Capstone under the board, goes on the next empty square
    clicked. These buttons are PTN Ninja's unplayed pieces.
  - **A stack move:** a click on a stack with the mover's piece on top picks up as many pieces as a move can carry.
    The board draws the carried pieces lifted over their square, by PTN Ninja's gap of three steps. A click on the
    stack again carries one fewer piece. A click on a square next to the stack moves the carried pieces there and
    drops the lowest one, and the board draws it there at once. A click on the same square drops one more, and a
    click on the next square goes on. When the pieces can go no farther, the rest drop at once. A capstone carried
    with other pieces flattens a wall: a click on the wall drops the others on the square before it. After a drop, a
    click on the stack's square stops the move. Escape stops it too. A dot marks each square that the next click can
    go to.
  - **The keys:** 1 to 8 pick up or drop that many pieces on the square under the pointer or with the focus. F, S (or
    W) and C choose the piece, as the buttons do. Enter and Space click the square with the focus.
  - **Where Mistak departs from PTN Ninja, and why:** a separate Wall button, where PTN Ninja makes the selected flat
    a wall with a second click on it: a button that keeps one meaning is clearer, also to a screen reader. Enter and
    Space click the square with the focus, for play with no mouse: PTN Ninja's Enter picks up or drops as many pieces
    as possible, and the count keys do that here. PTN Ninja's backtick key (pick up or drop so that the mover's piece
    stays on top) is not taken. The keys F, S, W and C are Mistak's own. No board takes a move by a right click, as
    PTN Ninja's does (a capstone, a piece changed the other way, the fewest pieces picked up, one more carried, all
    the pieces dropped, or one picked up again). The right button draws the player's notes on every board that takes
    a move: the review's, the Analysis board's and Practice's. The notes take it on Hedge School's and Cyanotype's
    boards, and on Lichess's and chess.com's. Every move stays possible without it: a click on the piece just placed,
    the piece buttons, a click on the stack again, the clicks that drop one piece at a time, and the keys enter each
    legal move (`lib/board/input.engine.test.ts`).
- **The board editor** (`/editor`) chooses the size, then builds each stack piece by piece: a click puts the chosen
  piece (a flat, a wall or a capstone, of either colour) on top of the square's stack, and a second action takes the
  top piece off. Only the top piece of a stack can be a wall or a capstone, as TPS writes it. The editor sets the
  player to move and the number of the move, and writes a TPS. The engine's position check refuses a position that
  no game reaches, with its reasons, as on both sites. As built:
  - **The size:** one button for each trained size (5 × 5 and 6 × 6). A change of size clears the board. The editor
    sets up no other size: a TPS of another size in its field gets the line that says which sizes the engine learned.
  - **The pieces:** a player (White pieces or Black pieces) and a tool (Flat, Wall, Capstone, or Take off). A click
    on a square puts the tool's piece on top of its stack, or with Take off removes the top piece. A right-click
    removes the top piece, as a drawing program's second button does. A finger's long press does nothing: on a touch
    screen, Take off removes. A piece put on a wall or a capstone is refused, with the line that says why. The keys:
    X changes the player, F, S (or W) and C choose the flat, the wall and the capstone, and Delete or Backspace
    removes the top piece of the square under the pointer. A line under the board names the stack of that square.
  - **The position:** "To play" (White or Black) and the move number. The TPS field shows the position at each
    change, takes a TPS pasted there, and copies it. The browser keeps the position (`mistak:editor:1`), so a reload
    keeps it. The field starts at no width and fills its row beside the Copy button, as Hedge School's does (design
    21, item 10), so that the panel fits a 320-pixel window.
  - **The check:** the engine reads the position at each change in a worker of its own, as the Analysis board
    reads a start (`startChecked`). Its refusal (more pieces than the reserves) shows as its words. A position that
    no game reaches lists the engine's reasons (`PositionCheckStatus`, its places "squares"). The squares that they
    name glow on the board (the board's `named`): a soft fill of the accent colour inside the square's lines, under
    the pieces, as Hedge School's board makes the reasons' edges glow and Cyanotype's their hexes. It is not the move
    input's mark of the next squares (an outline and a dot).
  - **Analyze** opens the Analysis board from the position (`#position=…&via=editor`) when a game can reach it and
    the game is not over there. "Standard start" gives the empty board of the size, and "Remove all pieces" empties
    the board and keeps the player to move and the move number.
  - **The komi:** a TPS holds none, so the editor sets none. A record's `Komi` tag gives the board its komi through
    the Import, in the size's trained range (item 8), as Cyanotype's board takes a record's komi.
  - **The way in:** `#position=`, from the Analysis board's New menu (the position on screen) and its Import. The
    position leaves the address at once. The page counts its open and Analyze (`editor_open`, `editor_analyze`,
    Hedge School's design 17).

## Practice against Takumi

`/practice` is a game against the site's bot, as design 24 gives it. This section gives what Tak changes.

### The card and the bot

- **The size comes first on the card:** 6x6 or 5x5, and 6x6 at first. A start that the player brings sets the size, and
  the card then shows the size in place of the choice.
- **A start that the player brings** goes by the engine's answer, as on the Analysis board: a record's start and
  moves, or a position alone. Mistak's own refusals stop the start with their words. An engine that fails in the check
  refuses nothing: the page stops with Takumi's line, as for any failure of its engine.
- **The komi** is in half flats, from -3 to 3 on 5x5 and from -5 to 5 on 6x6, and 0 at first on both. Below 0, it takes
  flats from Black's count. The komi stays through a change of the size when the new size takes it. Otherwise it goes
  back to 0. The card keeps one komi, not one for each size.
- **White moves first,** so the buttons are White, Random and Black.
- **The visits are a budget,** not a promise. They count the visits at the root of the search tree, those of the kept
  tree too, and the moves already in flight on several threads can pass the number.
- **The release engine-9b52e8d6e also has a budget of ten seconds for a search.** With many visits, the time ends the
  search first. On one thread, the test network got 836 visits of 8,192 in that time. The engine repository took the
  budget away after that release (abscls-shfz.53), and the trained network's release brings the change. A move at 8,192
  visits then took 85 seconds on one thread and 49 on two, with the test network on a busy machine. Abort ends such a
  search, because it ends the bot's worker.
- **Takumi searches as much when it is far ahead,** so the page does not say that the bot eases off, as Hedge School's
  can. The bot never resigns.
- **A test network:** until the lock has a trained network, the card says that the bot's moves mean nothing yet.

### The player's input

On the Analysis board, a move can be tried and changed. In a game, a move is final. So Practice takes playtak's way of
placing, which Tak's players know, and the rest of the input is the Analysis board's ("The board"). Mistak takes the
method only, and copies no code.

- **The reserve under the board** shows the player's flat, wall and capstone, each drawn as on the board with the
  number left. The flat and the wall are the same stones and have one number. All three pieces show, so the way to
  place a wall is clear. A click chooses the piece for the next placement.
- **The flat shows as chosen** at the start of each of the player's turns, because a click on an empty square with no
  piece chosen places a flat. With no flat stone left, the capstone shows as chosen. No piece shows as chosen while a
  stack is in hand, on the bot's turn, at the game's end, or on a position looked back at. The keys and a screen reader
  get the same state: the piece shown as chosen is the pressed button.
- **A click on the chosen flat** stands it up as a wall. One more click lays it down.
- **A placed piece is final.** A click on it never changes it. On the player's next turn, the click begins a stack move.
- **Escape, or a click outside the board,** puts back the piece chosen or the stack in hand.
- **The right button** draws the player's notes and makes no move, as on every board of the site.
- **The first two plies** each place one of the opponent's flats. The reserve shows that flat in the opponent's colour,
  the wall and the capstone are off, and the status line names the opponent's flats.
- **The reserve's place** is one row directly under the board at each width, at least 44 pixels high for a finger. The
  row keeps its height while the bot moves.

### The end and the record

- **The rules give the end:** a road, the flat count with the komi, equal flats, or 50 plies with no placement. The
  page has no rules of its own.
- **The record is PTN,** with the result's own form: `R-0`, `F-0`, `1-0` for a resignation, `1/2-1/2` for a draw, and
  `*` for a game that the player aborts. The `Komi` tag is there when the komi is not 0, and the `TPS` tag when the
  game has a set-up start.
- **After the game,** "Review the game" opens the review in one click. A game from a set-up start opens on the Analysis
  board instead ("Analyze the game"), and so does its row in Your games, because the review takes a game from the empty
  board.
- **When the browser does not keep the game,** the page says that the game is not in Your games, with the reason and
  what helps. It then offers no review of a game that is not there.
- **A takeback** takes back the bot's ply and the player's.

### What the page leaves out

The area lane and the board's layers are not there, because Tak has no area. The bot does not run on the GPU until the
engine has Tak's GPU module (abscls-shfz.18.28). The page offers no size, opening or komi that the network does not
learn.

### The stored games

A game that ends goes to the site's store, as on the two other sites (design 25), in a build that stores practice games
(`VITE_STORE_PRACTICE_GAMES`, from the repository variable `MISTAK_STORE_PRACTICE_GAMES`). It goes in every case: with
the browser's random number after the card's Accept, and without it after Decline or before an answer. A game set
aside by a start brought goes too, as `set_aside`. The stored record has no name that the player typed. The side is
`white` or `black` (PTN's Player1 is White). The Function keeps a game only with PTN's moves, and with a komi in half
flats within the limit of the record's size, the same table as the card's (`src/lib/game/komi.ts`, `KOMI_LIMIT`).

- **The card** is the sites' shared one (`ConsentBanner`), with the title "Help Mistak get better". Its words, its
  place on a phone and its buttons are the package's.
- **The Privacy page,** in such a build, says that the games against Takumi go to the site's store when they end. It
  has the shared notice of the stored games (`StoredGamesNotice`) and the shared choices (`GamesChoices`), with "Delete
  my practice games". In every build, the page names the practice games in progress among what the browser keeps.
- **Before the databases:** without the variable, Practice works whole and the games stay in the browser. With the
  variable and no binding, the Function answers 503, and the games wait in the browser's queue, 50 at most, until a
  later visit. No player sees an error in either case. `release-check.mjs` writes the 503 as WAIT while the deployed
  build stores no games, and as FAIL once it does.
- **The network** of the preview, `takumi-test-b4c256h4-s0-d0`, is random and untrained. The games stored with it
  measure nothing of the bot's strength.

## The sounds

Two sounds, as on both sites (design 08): the move's sound, and the removal's sound for the move that changes the board
most. In Tak, that is a move that covers an opponent's top piece, a flattening too. A placement and a stack move that
covers only the mover's pieces play the move's sound. The settings and the clips are the shared ones. Practice, the
review and the Analysis board play them, by one choice in the display settings. Design 08 says when the review and the
Analysis board play a sound (item 5), in a variation too.

## The tools for playtak's pages

The bookmarklet and the userscript work as Hedge School's tools for meaf.us and strategyjam.org (design 11, "The
bookmarklet and the userscript"). The loader, the import page's `tool=` hash, the versions and the tools page are the
shared ones (`packages/import`). The site's own part is the reader of playtak's page.

- **The page:** playtak.com's web client, `playtak-ui`. Its code is public (MIT), so the work first reads it, to find
  where the page keeps the game's moves, its size, its komi, its opening, its players and its id. The page shows one
  game at a time: one that the player plays, watches or loaded by a link, or one that ended there.
- **What the tool reads:** the game that the player's page shows, from the client's own state, as Hedge School's tools
  read meaf.us's board. It sends no request to playtak, and uses nothing from the player's login. A game in progress
  gives the result `*`, as any unfinished game (item 9). The record carries the `PlayTakID` tag when the page gives
  the id. The reader is `apps/mistak/src/lib/import/playtakPage.ts`:
  - **The game's facts** come from the client's `gameData`, a `let` of its scripts that a script reads by its name:
    the id (0 for a game that a link loaded, which then gets no `PlayTakID`), the size, the komi (in half flats, as
    playtak's server sends it, so the reader halves it), the reserves, the opening, the result and the position on
    the screen. The record writes them as playtak's own export does, with no `Opening` tag for the swap opening.
  - **The moves** come from the move list, `#moveslist`, the one place where the page keeps them, as PTN text. The
    reader skips the result's row and a result's word in a move's cell (an aborted game's `0-0`).
  - **The players** are the names in the page's first `.player1-name` and `.player2-name`.
  - **The record has no date.** The page knows only the day of the click, as its own export writes it.
- **What the tool refuses,** with a message that tells the player what to do: a page with no game, a game with no move
  yet, and a game from a set-up start (the page keeps no TPS, only the word "load" in its move list: the player pastes
  the PTN or the link that loaded the game in the Review tab).
- **The list of past games** (`https://playtak.com/games`) is another client, `playtak-games`. Its code is public and
  states no licence, so the work read it for the page's shape only. The tools put a button beside each finished game
  that Mistak takes (design 11, "Buttons in the history lists"). The userscript does so by itself, and the bookmarklet
  after a click on the list.
  - **What a click does:** it opens Mistak's import page in a new tab with the number of the game that the row shows
    at the click. The page's Function gets the game from playtak's API, as for a link ("The check of CORS"). The tool
    sends no request to playtak, opens no page of playtak and waits for no moves. The page does not hear the click, so
    it does not mark the row.
  - **The address** is `#tool=<tool>&v=<version>&site=playtak.com&playtak=<number>`. So the import counts as the
    tool's and not as a link's, an out-of-date userscript gets its notice, and the player chooses the review or the
    board. The page says nothing of a shown position, because the player chose none.
  - **The place** is the right end of the ID cell. That column stays at the left end of the table's box when the table
    scrolls sideways, so the button shows at each width. When the player hides the ID, the button stands in the Review
    cell, which also gives the number, in its links. With both hidden, there is no button. The cell grows by 34 pixels
    for the button, and the row keeps its height.
  - **No button** on a row that shows a size other than 5x5 and 6x6, the name of an opening, another number of pieces
    ("Pieces:"), or a result that is not one of the seven of a finished game. When the player hides such a column, the
    row does not tell, and the import page then says why it does not take the game.
  - **A game with 0-0 gets no button.** The list held 1,576 such games in the look at it. Three of them were read, and
    none had a move. A game in progress was not seen in the list.
  - **When playtak changes the shape of the list,** the tools draw nothing. They know the list by the texts of its
    11 column heads. A head with another text can be a renamed column, which would look hidden, and a game that
    Mistak refuses would get a button. At `/games`, a click of the bookmarklet then gives the message of a page with no
    game. It gives the same message there on a list that has not loaded its rows, and on one where no game gets a
    button.
- **A past game's own address** shows the same list, in two forms. `/games/<number>/view` lays a dialog with the game's
  PTN over the list, and `/games/<number>` downloads the PTN. (`/playtakviewer` and `/ninjaviewer` after the number
  leave at once for the viewer.) On these two:
  - **The list has its buttons,** as at `/games`. The dialog covers them until the player closes it.
  - **A click of the bookmarklet also opens the address's game,** in a new tab, by its number, as a button of the list
    does. The entry in Tampermonkey's menu opens it too. The userscript has no button of its own for it: the page has no
    board, and its list already has the buttons.
  - **The buttons come first,** then the tab. The new tab takes the player away from the list, and when the browser
    blocks it, the list's own tab goes to the import page. The game opens also when no row of the list gets a button.
  - **The address keeps its number** when the player filters the list or goes to another page of it. A click of the
    bookmarklet then still opens the address's game.
  - **A number that is none of playtak's** (0, more than 10 digits, or letters) is no game: the tools draw no button,
    and a click gives the message of a page with no game.
- **The bookmarklet's messages** show in the browser's own box, from a new frame's `alert`. playtak's page declares
  its own global `alert(type, msg)`, which takes the place of the browser's and shows a banner of the page: a message
  given to it is lost (design 11, "The bookmarklet's messages show in the browser's own box"). The userscript shows its
  messages above its button, in its own shadow root.
- **The button** is on a line of its own, at the middle, under the row of buttons under the move list, which step
  through the moves. That row fills the panel, so a button at its end goes to the next line at some widths: a line of
  its own puts the button in one place at every width. It shows only while the move list has a row. The tools page is
  `/tools`, with the header's link from 640 pixels and the footer's below, as on Cyanotype.
- **The import page** shows the game as it shows any game until the review exists ("Before the network"), with the
  position that the page showed, and the notice of an out-of-date tool.
- **playtak's rules:** the research found no rule of playtak's on tools that read its pages. Its one rule on its data
  asks people not to scrape the site ("Please don't scrape this site", `research/playtak.md`). A tool reads one game,
  the one on the player's screen, at the player's click. In the list, it reads the rows that the page shows, to place
  its buttons, and it sends nothing on. At a click, Mistak's Function asks the API for that one game.
- **The tests** read saved pages that hold games written by hand, never a playtak game (item 14). The saved pages are
  written by hand in the client's state shape (`apps/hedgeschool/tests/fixtures/playtak-*.html`), not saved from the
  client: a saved copy of the client's page carries its code, and keeps none of its state (`gameData` lives only in
  the running page). Like the client's page, they declare a global `alert(kind, text)` of their own, which shows a
  banner and loses a message given to it alone. The browser test serves them at playtak.com's address through
  Playwright's routes, and the browser resolves no address of playtak. It checks each message of the bookmarklet
  there. A check that is not in the repository ran the tools on `playtak-ui`'s own client, from a clone, with no
  request out of the browser. It loaded the same two games through the client's Load box, on its 2D board (the 3D
  board needs WebGL). The client's move list, names and row of buttons were as the saved pages hold them, and it
  showed that the button does not fit at the end of the row.
- **The tests of the list** (`mistak-list.spec.ts`) read a stand-in, `playtak-history.html`, written by hand with
  made-up players and numbers in the shape that the real list showed. At `/games/<number>/view`, it lays a dialog with
  a made-up PTN over the list. At `/games/<number>`, it downloads nothing. **What no test covers:** a change of the real
  list, its dark colours, its other page sizes, the real Function's answer to a button's game (the tests answer in its
  place), Tampermonkey itself, and the tools of two sites in one cell. No other tool of ours runs on playtak.

## Draws

The shared result is a result by the scores: the winner and the margin, and a draw when the margin is 0
(`packages/analysis/src/result.ts`). In Tak, only a flat win and a flat tie are results by the scores. A road wins
with no margin, a game can end by resignation or time (`1-0`), and playtak draws a game after 50 plies with no
placement and no flattening. The engine's network gives a win, a draw and a loss
(`games/tak/docs/design/06-heads-and-results.md`). The shared code reads a win chance.

- **The win chance counts a draw as half,** as KataGo's no-result does. The engine's reply gives it so (the request,
  item 6), and the labels' bands, the move list's losses and the charts work as they are.
- **The meter shows three parts** where the reply has a draw field: White's win, the draw and Black's win. The meter
  is the win-chance bar and its gauge. A bar with a draw counted as half hides the draw, so its numbers do not add up
  to what the players see. A side's own win is its win chance less half the draw chance (`winParts` in
  `packages/review/src/game.ts`). Each part is as large as its chance, and its text shows only where the part has
  room for it, so that a text never changes a part's size. A text keeps 3 pixels from the next part, so that two
  parts' texts never touch. Where a part's text has no room (a phone's narrow bar), the three texts show on one line
  under the bar. That line keeps its height at every move, shown or not, so that a step through the moves does not
  move the page. Where the bar is narrower than the three texts, the line gives them in whole percents, which add up
  to 100% by the same rule as below, with "<1%" and ">99%". Where these have no room too, the line does not show. A
  touch screen shows no tooltip, so the line keeps the numbers as long as it can. The players' row leaves the bar 96
  pixels in many windows, wide ones too. The texts with one decimal fit there in Segoe UI (94 pixels, but 104 with
  "<0.1%" and ">99.9%"), and not in DejaVu Sans (116 pixels). The whole percents fit there in both fonts: in DejaVu
  Sans, the wider one, they take 83 pixels, and 94 with "<1%" and ">99%". The bar's text before the first result,
  "not analyzed yet", shows where it fits. Where it has no room, "not analyzed" shows, and the bar's name and tooltip
  give the longer text. The three texts have one
  decimal in the bar's parts, in the tooltip and in the gauge's note, and add up to 100.0%, by the largest remainder.
  The rule of every chance holds over that: a part above 0 that the remainders round to 0.0% reads "<0.1%", and one
  below 1 that they round to 100.0% reads ">99.9%" (`chancePct`). The bar's name for a screen reader and its tooltip
  give the three chances ("White wins 31.0% · Draw 42.0% · Black wins 27.0%"), whichever texts show. At the game's
  end, the meter shows the result: the whole bar to the winner, or to the draw. At an opening book's values, the meter
  has two parts.
- **The table gives the mover's own win** in its win column, and the draw chance beside it in a column "Draw", so that a
  row adds up with the meter. The win column's heading is "Wins", and its title names the side ("White wins"), so that
  the heading fits its column. The Draw column is as wide as its widest text, ">99.9%" in the first row's weight,
  measured in the table's own font: a width in `ch` follows the font's digit, and Linux's DejaVu Sans made it wider than
  the text needs. The Move column keeps its header's width beside it, as beside every column (design 06, item 12):
  where the box is narrower than that, the table scrolls sideways, as it does with the Move column open.
- **A reply with no draw field** leaves the results, the bar, the gauge and the table as they were: two parts, and no
  Draw column. The field's name is the engine's choice. Until its build gives one, the shared code reads `drawChance`
  (`packages/engine/src/protocol.ts`), in `reply.ts` alone.
- **The result takes the game's kind:** a road, the flats, a resignation or time, or a draw (`R-0`, `F-0`, `1-0`,
  `1/2-1/2`). The review's value at the end and the records' result read it. The result by the scores
  (`result.ts`) stays the kind of Enclosure and Blueprints. The game interface gives each game's result: its winner
  or a draw, and its words. So Tak's kinds stay in Tak's reader, and the shared code reads only the winner and the
  words.
  - **Where the rules end the game and the scores do not decide it** (a road, the draw after 50 plies), the position
    that the game interface gives has its own result (`PositionInfo.result`, a `GameResult`: the winner or null, and
    the words). The review's last value is then 1, 0 or 0.5 by the winner, and the same on the Analysis board and in a
    variation. It has no margin: the last move's loss is in the win chance alone, as the page shows no lead ("The
    lead"). The page shows the words in the place of the margin. The Report gives the scores after them as those "on the
    board", as after a resignation (design 10, item 7). The chart's note shows the score there too, as the result does
    not repeat it. A komi does not change such a result.
  - **A flat win and a flat tie** are results by the scores, with the komi, as Enclosure's. Their position has no
    result of its own.
  - **A resignation or time** ends the record, not the game by the rules. The review's last value is then the
    engine's search, as on Hedge School. The record's reader gives the result to the page (`GameEnding.own`), and
    `endingWords` shows its words. If the rules ended the game too, the position's result counts, not the record's.
  - **Practice's shared part** (`packages/practice`) takes the position's own result too: it decides the player's
    outcome (`practiceOutcome`), and the scores decide it where the position has none.

## What the sites share, and what a third site adds

**Shared already** (design 29): the engine in the browser (`packages/engine`), the browser's store
(`packages/storage`), the game interface, the review's model, its labels and the move tree (`packages/analysis`), the
record's frame (`packages/record`), the site's frame, its analytics and Support Us (`packages/site`), the review's and
the Analysis board's view (`packages/review`), the import's frame, the tools and the partners (`packages/import`),
Practice (`packages/practice`) and the engine measure (`packages/measure`). The engine repository shares the browser
pipeline (`core/wasm/`): one WebAssembly module for each game, the network loaded at run time, the practice bot's
modules and an optional GPU module. Its JavaScript stays in `games/enclosure/wasm/` (`core/wasm/README.md`):
`createCpuEngine` in `gpu_engine.mjs` runs any game's module, beside `practice_bot.mjs` and `cpu_evaluator.mjs`.

**What Mistak is the first to need,** each in the package where it serves every game:

1. **Board sizes:** a game with more than one board. The stored results' keys and the engine's query must name the
   size: `a1` on 5x5 and on 6x6 are two moves. The simplest form holds: a Tak game's start is always a TPS, the empty
   board's for a game from the start. `keyMoves` (`packages/analysis/src/cache.ts`) keys a start as a word of its
   own, so the key needs no change. The game interface gives the name and the empty board of each size (`sizes`,
   design 29, item 2). The Analysis board's New, the board editor and Practice's settings choose the size.
   - **The review's parts took the standard start for every game:** the stored review, the removal of earlier
     results, the review files, and the keys of a game's line and of its snapshot. They now take the game's start
     where they take its komi, so a reviewed game of a size keys its results from its size's empty board. A game of
     one board gives none, and its keys stay as they were.
   - **An empty board is no set-up start:** by the shared glossary, the standard start written in the position
     notation is no set-up start, and each size's empty board is its size's standard start. Practice's shared part
     takes the game's `sizes` (`PracticeRules`, design 24, "Where it is") in the event's `practice_from`
     (`practiceFrom`), in the card's line (`broughtLine`), in the practice game's start (`game.svelte.ts`, which sends
     only a set-up start to the site's `startProblem`) and in the start's address (`practiceHref`, which names the
     size). A record's tags (`startTags`, a `Position` tag) still name an empty board as a set-up start, which works.
   - **A site's own parts stay its own:** its game's id puts the start before the moves, as both sites' ids do. Its
     review page passes the game's start to `lineKeyMoves` and to `GameAnalysis`, where both sites pass the komi
     alone, and refuses a set-up start only (`setUpRefusal`). Both sites read a start with one function (`setUpStart`:
     a board's link, a record's board, the game's id, the review's refusal), which gives none for the standard start.
     Mistak keeps each size's empty board as the start and still takes it as no set-up start: with none, a board from
     5x5's empty board takes the keys and the komi limit of no size.
2. **Draws and results of several kinds** ("Draws"): the draw chance in the meter and the table, and a result that
   the game interface gives, beside the result by the scores.
3. **Two plies a row in the move list,** with PTN's numbers, as Lichess shows chess. The game interface's `turn`
   gives the notation's numbers, and the review judges a move by the same turns (`judgeTurn` in
   `packages/analysis/src/model.ts`): Enclosure's turn of two edges is one row and one judgement. Tak numbers two
   plies a turn and judges each ply. The shared change keeps the notation's numbers and the rows apart from the unit
   that the review judges. A game gives `numbers` for this: the notation's number of the next move, and whether that
   move is the first with it. `turn` stays each move's own turn. A game without `numbers` (Enclosure, Blueprints) has
   one row a turn, as before.
   - **The rows** (`moveRows`): the turns of one number, the first player's ply on the left. A line that starts with
     the second player to move shows "…" in the first place of its first row, as a continued turn does.
   - **The names of moves:** "12. e4" and "12... e5", in the charts, the variations, the engine's lines and the move
     preview. The images' captions give the number. The annotated record has ptn.ninja's numbers ("The annotated
     record").
   - **The judgement:** each ply is judged alone, and each ply's label is on its own move in the row. By turn and by
     move judge the same, so the view judges by move and "Review by" does not show (on the board, "Quality labels
     by"). Practice's move list takes its rows from its site. The helper that makes the review's rows
     (`numberedRows` in `packages/analysis/src/model.ts`) makes Practice's too.
4. **A record in a format that the game's community owns.** The record package's frame is Hedge School's form, with
   each game's moves as a parameter. PTN is close to it (tags, numbered moves, comments, results). Its branches and
   its notes are ptn.ninja's. The package takes PTN in two parts (abscls-shfz.18.5):
   - **What each game gives already:** the moves, the game's mark, the start and the komi's limit.
   - **PTN's form, as one parameter** (`Notation`'s `ptn`, and `komiWords` for the komi's unit): the results, the tags'
     form (no escapes, names in any case, no roster), two moves a number, the branches, the placeholder `--`, and a
     game with no pass. The reader is the shared one, as it notes each text for the error reports, and one reader must
     read every record (`texts.test.ts`). A game without `ptn` reads as Hedge School's form does.
   - **The writer is Mistak's own** (`apps/mistak/src/lib/game/record.ts`): the package's writer writes Hedge School's
     tags and its turns on one line.
5. **A game fetched by its id** from a play site's API. It stays the site's own part, as each page reader is. The
   import's frame takes it as a new way in: `readImportHash` takes the name of the site's parameter (Mistak's
   `playtak`) and gives its value as `id`. Without the name, it reads as before, so the sites without such a way
   change nothing. A tool can send the id too, beside its own parts (`tool`, `v`, `site`): a row of the third way
   (`fetch`) in a history list does (design 11, "Buttons in the history lists", item 8). The import's events take it
   with the review (ticket 10).

**The site's own parts:** the board, its input and its editor, PTN's moves and marks, TPS, the reader of playtak's
PTN, of playtak's page and of ptn.ninja's links, the players' cards, and the texts.

## The check of CORS

The check ran on 2026-11-23, with `curl` and an `Origin` header, in 14 requests. The id was 883258, the newest
finished game then (`games-history?limit=1` gives it). No browser ran it. The API's check reads the `Origin` header
alone (`api/src/main.ts` in `USTakAssociation/playtak-api`), so a browser that sends the same header gets the same
answer. A request of the first row, to repeat it:
`curl -s -D - -o /dev/null -H "Origin: https://dev.mistak.pages.dev" https://api.playtak.com/v1/games-history/ptn/883258`.

| Request | Origin | Answer |
|---|---|---|
| GET `/v1/games-history/ptn/883258` | `https://dev.mistak.pages.dev` | 500, `{"statusCode":500,"message":"Not allowed by CORS"}`, no `Access-Control-*` header |
| GET `/v1/games-history?id=883258` | `https://dev.mistak.pages.dev` | The same 500 |
| OPTIONS `/v1/games-history/ptn/883258`, with `Access-Control-Request-Method: GET` | `https://dev.mistak.pages.dev` | 500, "Not allowed by CORS" |
| OPTIONS, the same | `https://playtak.com` | 204, `Access-Control-Allow-Origin: https://playtak.com`, `Access-Control-Allow-Methods: GET,HEAD,POST` |
| GET `/v1/games-history?limit=1` | `https://playtak.com` | 200, `Access-Control-Allow-Origin: https://playtak.com` |
| GET `/v1/games-history/ptn/883258` | `https://ptn.ninja` | 200, `Access-Control-Allow-Origin: https://ptn.ninja` |
| The same GET | `https://www.playtak.com`, `http://localhost:5173`, `http://localhost:4173`, `https://hedgeschool.pages.dev` | 500, "Not allowed by CORS" |
| Both GETs and `?limit=1` | None | 200: PTN as `text/plain`, and the history as JSON |

What the answers and the API's source show:

- **The API has a list of allowed origins:** the environment variable `CORS_DOMAIN`, which holds exact origins, or `*`
  for every origin (`api/src/main.ts`). The check found `https://playtak.com` and `https://ptn.ninja` on it, and the
  API echoes an allowed origin back with `Vary: Origin`. It refuses every other origin, `https://www.playtak.com` and
  `localhost` included. The refusal is a status 500 with no CORS header, so a browser blocks the page's read of it. A
  request with no `Origin` header, as a server sends, passes the check and gets the data.
- **No other limit showed.** The responses carry `x-ratelimit-limit: 30` with a reset of 1 second, and no
  `Cache-Control`. The PTN has the tags that the plan expects (`[Site "PlayTak.com"]`, `[Event "Online Play"]`). An id
  with no game gets status 404.
- **The list takes no pattern.** The previews' addresses change with each branch (`<branch>.mistak.pages.dev`), so
  only `*` could cover them, and `*` opens the API to every site. Nothing here says what else the list holds.

**The answer:** the page cannot read playtak's API from the browser, from a preview or from the site's own address.
The import by id goes through the smallest proxy that the sites' hosting already allows.

- **The proxy is a Pages Function** of the site, `functions/api/playtak/[[path]].ts` or a path like it, on the model of
  the PostHog proxy (`packages/site/src/posthogProxy.ts`, `functions/relay/[[path]].ts` on the two other sites): its
  handler takes its fetch and its cache as parameters, so that tests give their own. It is the site's own part, as the
  fetch of a game by its id is ("What the sites share, and what a third site adds", item 5). The include `/api/*` in
  `static/_routes.json` routes it, as on the two other sites.
- **It is not an open proxy.** It takes `GET /api/playtak/ptn/<digits>` only, and refuses every other path and method
  with status 404 or 405. It sends a new request to `https://api.playtak.com/v1/games-history/ptn/<digits>`. The
  request has none of the browser's headers, so no cookie and no `Origin`, and its `User-Agent` names Mistak. The
  Function passes the status and the body back, as text or as JSON. It answers a status 5xx or a timeout of the API
  with its own status 502, and also an answer over 1 MiB and a 200 that is not `text/plain`, which is no game. Its
  answers have no CORS header, so another site's page cannot read them. A script outside a browser can call it, but it
  gets one game's PTN for each request.
- **It caches a finished game.** A finished game never changes, so the Function sets `Cache-Control: public,
  max-age=86400` on a 200 answer. It keeps that answer in Cloudflare's Cache API (`caches.default`, which the PostHog
  proxy uses for PostHog's assets). It caches no other answer. The Cache API keeps a copy in each data center apart
  from the others (`https://developers.cloudflare.com/workers/runtime-apis/cache/`). So an import of one game costs
  playtak at most one request a day in each data center that serves it, and the cache answers the rest. playtak's games
  page asks people not to scrape its API (`research/playtak.md`). The Function sends one request for each game that a
  player asks for, and never asks for a list.
- **The cost:** each import runs the Function once, from the cache or not. Each run counts against the Workers Free
  plan's daily requests, which the account's Functions share (`docs/hosting.md`, "The proxy uses the account's
  Functions quota"). A player imports a game now and then, so these runs are few beside the PostHog proxy's batches.
  The Function needs no setting in Cloudflare and no paid plan.
- **The limits:**
  - **playtak's rate limit** is 30 requests a second, and its headers do not say what it counts. If it counts by
    address, the Function's requests leave from Cloudflare's addresses, which many sites share, so a burst from
    another site could use the limit up. The Function retries a status 429 once after one second, then answers 502,
    and the page offers pasted PTN.
  - **The Function's own protection:** a limit on one address's requests belongs to Cloudflare's rate-limiting rules
    (a setting that the owner makes), and the plan does not rely on it. The path check and the digits-only id keep the
    Function from reaching any other part of playtak's API. A script that calls the Function many times uses up the
    account's Functions quota, as it can with the two other Functions.
  - **A change of playtak's API** breaks the Function as it breaks the browser's fetch, and pasted PTN still works.
  - **A game in progress** is not in the history, so the Function cannot give it. The tools give it.
- **The privacy text:** a player's import by id sends the id to the site's Function, and the Function sends it to
  playtak. The Function keeps no log of its own beyond what Cloudflare keeps for any request. Privacy names this
  request ("The pages").
- **Not done in this check:** the Function, its tests, and the check of a game fetched by its id from a preview in a
  real browser. Those belong to ticket 5, which waited for this one. The Function and its tests are built ("Where it
  is"). The check from a preview is not done.

## PTN Ninja's short link

PTN Ninja's shortener keeps a game under an id, and a short link holds the id alone. The reader is
`apps/mistak/src/lib/import/shortLink.ts`.

- **The page asks the shortener itself:** `GET https://url.ptn.ninja/short?id=<id>`. The source
  (`functions/index.js` in `gruppler/PTN-Ninja`, commit 557628d308) sets `Access-Control-Allow-Origin: *` on each
  answer. Two requests with the `Origin` of the site's preview and an id that does not exist got that header, status
  400 and `{"message":"URL alias not found"}`, one from each of the two addresses in the source. So no Function is
  necessary.
- **The address** is the one that PTN Ninja's README gives, on its own domain. The address of the app's own code
  (`us-central1-ptn-ninja.cloudfunctions.net/short`) gives the same answer, but it holds the name of the project
  at the host.
- **The answer** is JSON, and its `ptn` is the game: PTN, or PTN packed as in a long link. The site reads no other
  field. The limit on the answer is 1 MiB, which is the limit of a Firestore document, and on the time, 20 seconds. The
  request sends no cookie and no page address, follows no redirect and keeps no copy: the shortener removes a link that
  no one opens for 30 days.
- **A packed game has two limits,** in a short link and in a long one: the packed text has at most 32,768 characters,
  and its record at most 1,048,576. A short packed text can hold a record that is thousands of times longer, and the
  page would stop while it reads that.
- **A read counts as a visit** in the shortener (`accessed` and `visits`), as it does when PTN Ninja opens the link.
- **The site sends no game to the shortener:** "Open in PTN Ninja" is a long link.
- **Not checked:** a short link that exists. The tests use the form that the source shows.

## The annotated record

The Export menu copies the annotated record or saves it as a file, in the review, beside each game in the Review tab and
on the Analysis board, as on the two other sites (design 13 and design 21). It is PTN in ptn.ninja's form (item 6). Each
form below comes from ptn.ninja's published source and from made-up records that ptn.ninja opened.

- **The note before the first move** names the site, the network and the least visits of the review:
  `{*Reviewed by Mistak with <network's name> (the network <id>), at least 512 visits a position.}`. It says
  nothing about how good the network is.
- **The review's words** are a user note, which starts with `*`, so that ptn.ninja looks for no numbers in it:
  `c3?? {*Blunder. b2 was best.}`. The quality mark is on the move, after the mark of a flattening.
- **The engine's view after a move** is ptn.ninja's engine note: the engine's name, White's advantage from -1 to +1 (the
  win chance less the loss chance), the visits and the engine's line, as in
  `{name:"Takumi" +0.100 32 visits pv> c2 b3}`. A game that the rules ended has none after its last move.
- **A variation is a branch,** after the main line: a blank line, the branch's name, and its moves. The name is the
  number, the player and the place among the others there (`{3w1}`), after the name of the branch that it leaves
  (`{3w1/4b1}`).
- **A line after the game's last move** is a note at that move: `{*After the game: 4. e1 e2}`. ptn.ninja attaches a
  branch only to a move that its parent line has, and drops another one when it writes the record.
- **The komi** is a number with at most `.5` after it. ptn.ninja refuses `2.0`.
- **Each number has a line of its own,** as ptn.ninja writes it. So a line can be longer than the 80 characters of the
  other sites' records (design 13).
- **It has no clocks.** The site's reader takes none from a PTN record, so the review has none to write.

The Notation page explains the comments, the variations and the engine's note with examples. They are in
`apps/mistak/src/lib/game/notationExamples.ts`, and a unit test gives each one to the site's reader.

"Open in PTN Ninja" is a long link beside "View this game on playtak.com" on the review. It shows when the review is
done, as the Export menu does. It does not show when the engine failed to read a kept variation, or when the browser did
not give the kept variations, because it holds the annotated record (design 13, item 2). For an engine that failed, the
panel shows the engine's line. A new load of the page brings the link back.

- **It holds the annotated record,** and it opens the position on screen: the branch in `targetBranch` and the move in
  `ply`. The game leaves the browser only when the player opens the link.
- **A position after the game's last move** can only be on the main line there. For such a position, the link's main
  line goes on to it, with the note `{*The game ends here.}` at the game's last move and with no result.
- **A link over 8,000 characters leaves out the engine's notes.** The review's words, the marks and the branches stay.
  A small line under the links says so then: "This game is long, so the PTN Ninja link leaves out the engine's
  evaluations. The annotated record in Export has them."
  ptn.ninja's server took an address of 8,100 characters and refused one of 12,000 ("414 URI Too Long"). A made-up game
  of 120 plies, with a line of 12 moves in each engine note, needs about 4,500.
- **No test opens ptn.ninja.** The tests check the link's text. The load on ptn.ninja is a check by hand, with a made-up
  game.

## The archive check of playtak's games

The check reads playtak's games through the site's own path, on the owner's machine only.
`apps/mistak/scripts/archive-rows.py` opens a local copy of playtak's anonymized database, read only. It reads each
game's number, size, moves, result, komi, reserve and opening, and no player's name.
`apps/mistak/scripts/archive-check.mjs` writes each game as playtak's PTN. Then it runs the import's reader
(`bringRecord`), the engine's check of the record (`recordChecked`, with the engine's CPU module in Node), the review's
positions and the end that the page shows (`endOf`). The scripts take the database's path as an argument, send no
request to playtak.com and print counts only. No game is in the repository.

The run with engine-9b52e8d6e:

- **The games:** 883,190. 648,111 on 5x5, 206,196 on 6x6, and 28,883 of the sizes that the network does not learn
  (4x4, 3x3, 7x7 and 8x8). So the Analysis board starts on 5x5.
- **Reviewed:** 836,181 (636,421 on 5x5 and 199,760 on 6x6), with 28,722,252 positions. The longest has 218 plies on
  5x5 and 300 on 6x6.
- **Refused by the import's reader:** a size that the network does not learn 28,883, no moves 14,821, the opening
  "double black stack" 2,753, a komi above the limit of 5x5 164, and 1 move that the script's converter does not read.
- **Refused by the engine's check:** a reserve tag that is not the size's reserve 251, a move after the rules' end 85,
  and a flat placed when the player has no stone left 51. The last two (136 games, 0.015%) are where Takumi's rules
  and playtak's differ.
- **The end that the review shows:** the rules end 753,096 games as the record says. 83,012 records end before the
  rules' end (time, resignation, a draw by agreement, or `*`). In 73 games the rules end the game and the record gives
  another result: the page shows the rules' result, as on Hedge School.

## Before the network

Tak has no engine code and no network. The engine's rules come first (abscls-shfz.3), and the network's training waits
for the GPU (abscls-shfz.2). The pipeline's module runs the rules before a network exists, with a test network, as
request 23 asked for Blueprints. So the work goes in three stages.

1. **With no engine:**
   - The app and its shell, its deploy job with the launch switch, and its pages' texts.
   - PTN's reader and writer of moves and records, TPS's reader and writer, with tests on records written by hand and
     on ptn.ninja's examples in its own documents.
   - The board drawn from a TPS, on `/lab/board`, in the shape of the engine's position fields (the request, item 4).
     The next stage then changes only where the fields come from.
   - The fetch of a game by its id, through the site's Function ("The check of CORS" has the check's result).
   - The Review tab's box and the import page, which read records and refuse them by their tags (the size, the opening
     and the komi), and PTN Ninja's short links.
   - The reader of playtak's page, the bookmarklet and the userscript, with tests on saved pages.
   - The shared work on board sizes, draws and the move list (items 1 to 3 above), with Hedge School's and Cyanotype's
     tests unchanged.
2. **With the engine's rules and a test network** (the engine request):
   - The player's own moves on the board, from the legal moves.
   - The rules' check of each record's moves and marks, and the position check of a TPS.
   - The review and the Analysis board, end to end, with all the board's starts and the board editor, and the test
     network's values. The labels have no meaning yet, but every part runs: the sweep, the variations, the exports,
     the review file, the snapshot.
   - The sounds, the image of a line, the engine measure's run.
   - Practice, its stored games, its set-up starts and "Play the bot from here", once the engine's practice bot
     exists.
3. **With a trained network:**
   - The labels and the accuracy on real games, the search budgets, the engine measure's numbers.
   - The flat margin in the table and the chart.
   - The site's first release to the previews with a network, and the owner's test.

## The engine request

[Request 31](../requests/31-tak-browser-build.md), with two issues with the label `engines` (abscls-shfz.24 for
items 1 to 8, abscls-shfz.25 for item 9), as request 23 was for Blueprints:

1. **Early, with any network:** the rules first, in the module of the browser pipeline.
2. **PTN's moves, whole,** in one spelling (item 4), in every reply and every query.
3. **The protocol that `packages/engine` speaks** (0.6.x for Hedge School, 0.8.0 for Cyanotype). The package then
   changes only by the reply's new fields (items 6 and 7). A query carries the size (as the position's TPS, or the
   start of a size) and the komi in half flats.
4. **The position's fields** that the site draws: each stack's pieces, the stones and capstones left, the flats on
   top for each player, whether the game ends there, and how (a road, the flats, a draw, the 50-ply rule).
5. **A position's check** from a TPS, with its reasons, as protocols 0.5 and 0.8.0 give it for the two other games.
6. **The draw chance** in each reply, beside the win chance with a draw as half.
7. **The flat margin** as the reply's score, and the lead off.
8. **The engine's name, Takumi, and the release,** in a public release repository with its manifest and terms, as for
   HedgeFund and StampDuty.
9. **The practice bot,** as request 25 gave Blueprints' and request 15 Enclosure's: its forms (one search thread and
   several threads), its play settings, the komi, the size, and a start from a TPS. It can come after the rules, and
   it runs with the test network first.
10. **Later:** the GPU module, the maps of heads C0 and C4 for the area map, the search with the other player to move
    for the threat, an opening book and a second network.
11. **The engine's design 09: done, nothing to ask.** Since the engine repository's commit 2d9c3e60b, its
    `games/tak/docs/design/09-strength-play-and-analysis.md` ("Decision: play and analysis") reads a game finished or
    not, as the site does (item 4). It also publishes a public TEI engine of its own for other Tak tools, once the
    engine is strong enough (item 5). That is the engine repository's work, not the site's.

## How the site stays unlaunched

- **The deploy job starts with the launch switch** (`docs/hosting.md`, "The launch switch"): `if: github.ref_name !=
  'main'`. A push to `main` skips it, and only previews deploy. Their addresses answer with `noindex` (design 23).
- **No address and no DNS name** until the owner launches the site. The Pages project is a step for the owner of the
  account, as Cyanotype's was (abscls-8tl1.3).
- **No link from the hub** (`abstractclass.org`) and none from the other sites until the launch.
- **No PostHog key on the previews,** as for both sites (`docs/hosting.md`, section 4). The D1 databases for
  Practice's games come with Practice, as a step for the owner of the account.
- **The early access build** (`VITE_EDITION=early`) from the first deploy.
- **The launch is one commit,** made when the owner says to launch it.

## Why

- **Hedge School's design is built and checked twice.** Cyanotype took it to a second game with the shared packages.
  Tak's turns have one move, which the game interface serves (design 29, item 2).
- **Every feature, unless a fact stops it.** Each feature of the two sites is in a shared package, so Mistak
  pays only for its game's parts. A feature cut for another reason leaves a gap that the player cannot explain.
- **Tak's formats are established.** PTN, TPS and ptn.ninja's links are what every Tak player, tool and bot reads. The
  owner asked for no new notation.
- **The engine's design 09 already names the review's parts:** the win chance, the accuracy, the flat count, the flat
  margin and the suggested moves. The shared review gives all of these, and more.
- **The rules stay in the engine.** The site reads the legal moves and the positions from the engine, as Cyanotype
  does. So the engine's rules checks (perft and playtak's games) also check the site.

## Alternatives

- **A copy of Cyanotype:** the fastest start, but three copies of the review drift apart. Design 29 refused a copy.
- **Embed ptn.ninja as the board:** playtak's client does so. ptn.ninja is AGPL-3.0, and its embed runs no engine. The
  review's board draws the candidates, the lines and the labels, which an embed cannot take. The site links to
  ptn.ninja instead (item 10).
- **Practice left to playtak's bots:** playtak has graded bots, and the engine's own playtak bot is planned
  (abscls-shfz.16). But Practice is Hedge School's: a game against the site's bot at settings that the player
  chooses, then its review in one click. A bot on playtak does not give that.
- **Takana's classes:** the community knows them, but their thresholds are not public. The site's labels follow
  chess.com and Lichess, as both sites do.
- **A server that fetches playtak's games:** it avoids CORS, but it adds a server where the static site has none
  (design 02). playtak does refuse CORS, so the plan takes its smallest form: a Pages Function that passes one
  game's request on ("The check of CORS"). It is no server of its own: it runs only when a player imports a game.

## Consequences

- **The site depends on playtak's API** for its main way in. A change there breaks the import by id, and pasted PTN
  still works. The import by id runs the site's Pages Function, which counts against the account's Functions quota
  ("The check of CORS").
- **The tools depend on playtak's page,** as Hedge School's depend on meaf.us's. A change of `playtak-ui` can break
  them, and the tools page then has a newer tool.
- **Each new size or opening** is a release of the engine, then of the site.
- **Practice adds the site's own Pages Function and D1 databases,** as on both sites.
- **Three games in the shared packages:** a change of the review is checked on three boards. The layout test and each
  site's tests run in `npm run check:all`.

## The tickets proposed

The coordinator files them. Each one has the labels `site` and `tak` (the request's issues have `engines`, and ticket
15 has `org`), under abscls-shfz.18. Each one names its work, its check, and the tickets that it waits for ("After").
A ticket with no "After" can start at once. Takana's own marks and snapshots have their issue already
(abscls-shfz.18.2).

1. **Mistak: the engine request, Tak in the browser before the trained network:** `docs/requests/31-…`, with the
   items of "The engine request". Two `engines` issues hold it: the rules and the analysis module (items 1 to 8),
   and the practice bot (item 9), which waits for the first. Check: the request's row in `docs/requests/README.md`,
   and the request and its issues linked both ways. Tickets 9 and 13 wait for the first `engines` issue, which
   waits for the engine's rules (abscls-shfz.3). Ticket 21 waits for the second.
2. **Mistak: the app, its shell and its deploy job with the launch switch:** `apps/mistak` with its pages' frame,
   the texts of About, Privacy, Notices, How reviews work, Notation and Developers, Support Us as on the other
   sites, the site's logo and colour, and its check of a deployed site. Previews only. Check: `npm run check:all`
   with the third site, the layout test with the site's links, a push to `main` that skips the deploy, a preview that
   answers `noindex`, and the check of a deployed site on that preview. After: 15.
3. **Mistak: PTN's moves and records, and TPS:** first the check whether `packages/record` takes PTN's parts as
   parameters ("What the sites share", item 4), then the reader and the writer: the short form, the marks, the tags
   and the results, `*` among them. Check: tests on hand-written records and on the examples of ptn.ninja's
   documents, each spelling read as the short form, and a record written and read back unchanged. After: 2.
4. **Mistak: the board and its stacks, drawn from a position:** `/lab/board`, in the shape of the engine's position
   fields, and the link previews' image of Tak's board (design 23). Check: the board lab in both themes, at every
   width down to 360 pixels, the layout test, and the preview image in the built site. After: 2, 3.
5. **Mistak: a playtak game by its id, pasted PTN and a ptn.ninja link:** the Review tab's box and the import page,
   the fetch by id through the site's Pages Function ("The check of CORS"), the short link ("PTN Ninja's short link"),
   and the refusals by the tags (the size, the opening, the komi). Check: a test of each refusal and of each way in, a
   test of the Function's path and method checks, a record with the result `*` taken, and a game fetched by its id
   from a preview in a real browser. After: 2, 3, 16. Built, but for the fetch from a preview ("Where it is").
6. **Shared: a game with several board sizes:** the empty board of each size, the size in the stored results' keys
   (first the simplest form, "What the sites share", item 1, with what the shared code does otherwise at a set-up
   start), and the komi limit of each size (item 8). Check: a test that `a1` on 5x5 and `a1` on 6x6 key apart, a
   test of each size's komi limit, and Hedge School's and Cyanotype's tests unchanged.
7. **Shared: draws and the game's own result:** the draw chance in the meter and the table, a result that the game
   interface gives, and a road win with no margin. Check: tests of a reply with a draw chance and of each kind of
   result, with Hedge School's and Cyanotype's tests unchanged.
8. **Shared: two plies a row in the move list:** the notation's numbers and the rows apart from the unit that the
   review judges. Check: a test of a game that numbers two plies a turn and judges each ply, the layout test, and
   Hedge School's and Cyanotype's move lists unchanged.
9. **Mistak: the engine's rules on the site:** the player's own moves from the engine's legal moves (placements
    with their piece, stack moves with their drops), the rules' check of a record's moves and marks, and the position
    check of a TPS. Check: each legal move of the test positions entered by clicks, a click that matches no move
    refused, and a record with a false `*` refused. After: ticket 1's first `engines` issue, 4, 5. Built ("Where it
    is").
10. **Mistak: the review and the Analysis board on Tak's board:** the view's Tak part, the lines drawn on Tak's board
    and their image and GIF, the review's settings, the players' cards, the flat line on the chart and the flat
    margin, the review of an unfinished game, and the archive check of playtak's games, run locally. Check: a review
    end to end in a real browser with the test network (the sweep, the variations, the exports, the review file, the
    snapshot), a review of a record with the result `*`, and the archive check with no game committed.
    After: 6, 7, 8, 9. Built ("Where it is").
11. **Mistak: the annotated record in PTN, and links to ptn.ninja:** ptn.ninja's branches and engine notes, and
    "Open in PTN Ninja". Check: an exported record that ptn.ninja opens with its branches and notes, and that the
    site's reader reads back. After: 3, 10. Built ("Where it is").
12. **Mistak: the move sounds:** the removal's sound for a move that covers an opponent's piece. Check: a test of
    which move plays which sound. After: 10.
13. **Mistak: the engine measure with Tak's positions:** `/lab/measure`, its numbers after a network. Check: a run
    of the measure with the test network. After: ticket 1's first `engines` issue, 2.
14. **Mistak: an issue for each feature that waits for the engine:** the GPU, the area map, the threat, the opening
    book with the Openings page, and the networks' choice (item 13), each one with its dependency on the engine's
    issue for its part, and each such kind of the engine lock in its exceptions file. Practice has ticket 21, and its
    kinds' lines stay in the exceptions file until it is done. Check: `engine-kinds` passes, and each such feature
    has its issue. After: 2. The issues: the GPU abscls-shfz.18.28 (after abscls-shfz.28), the area map
    abscls-shfz.18.29 (after abscls-shfz.29), the threat abscls-shfz.18.30 (after abscls-shfz.30), the opening book
    with the Openings page abscls-shfz.18.31 (after abscls-shfz.31) and the networks' choice abscls-shfz.18.32 (after
    abscls-shfz.32).
15. **Planning repository: `glossary/tak.md`:** Tak's official words (flat, wall, capstone, road, tak,
    Tinuë, komi, PTN, TPS), and the site's words (Mistak, Takumi), in the shared glossary's "Contexts". Check: the
    file, linked from `GLOSSARY.md`.
16. **Mistak: the CORS check of playtak's API:** a request to `api.playtak.com` from another site's page. Check: the
    answer recorded in ticket 5 and in this document. Done: the API refuses, and the import by id goes through a Pages
    Function ("The check of CORS").
17. **Mistak: the trained network:** the labels and the accuracy on real games, the search budgets, the engine
    measure's numbers, the home page's replay of one of the engine's own games, and the first preview with the
    network. Check: the review's constants measured on Tak's games and recorded in the decision log, and the owner's
    test on a preview. After: 10, 13, and the engine's release with a trained network.
18. **Mistak: the launch:** one commit, when the owner says to launch it ("How the site stays unlaunched"). Check:
    the site's address answers, with no `noindex`. After: 11, 12, 14, 17, 19, 20, 21.
19. **Mistak: the Analysis board's starts and the board editor:** the standard start of each trained size, the
    board editor with its stacks ("The board"), a TPS, a list of moves and the free Import, as on Hedge School, and
    the komi on the board in the trained range.
    Check: each start opens on the board and searches, the engine's check refuses an edited position that no game
    reaches, the editor at every width down to 360 pixels, and the layout test. After: 9, 10.
20. **Mistak: the tools for playtak's pages:** first a reading of `playtak-ui`'s code, then the reader of its page,
    the bookmarklet, the userscript and the tools page ("The tools for playtak's pages"). Check: tests on saved pages
    with hand-written games (a finished game and one in progress), and each tool on playtak.com in a real browser,
    with the game opened on the import page. After: 3, 5.
21. **Mistak: Practice against Takumi:** `/practice` on `packages/practice`, with the size in its settings, the bot's
    forms, the start from a TPS, "Play the bot from here", the points bar with the flat counts, and the stored games in
    the site's own D1 databases (`mistak-games` and `mistak-games-preview`). The databases are the owner's step
    (`docs/hosting.md`, as for Cyanotype). Check: a game against the bot with the test network, a game from a set-up
    start, its review in one click, and a stored game on a preview. After: ticket 1's second `engines` issue, 10, 19.

## Where it is

This document is the plan. The engine's plan is in the engine repository's `games/tak/docs/design/`.

- **The shell** (ticket 2, abscls-shfz.18.4): `apps/mistak` with the sites' frame, the pages Home, About, Notation,
  How a review works, For developers, Privacy and Notices, the logo (a stack under a capstone, on a pine tile, the
  lowest stone in a mist), the check of a deployed site, and the deploy job `mistak` with the launch switch
  (`docs/hosting.md`, section 10). The engine's files came with ticket 9 (below). The Pages project is
  the owner's step.
- **PTN's moves and records, and TPS** (ticket 3, abscls-shfz.18.5): `apps/mistak/src/lib/game`. `notation.ts` reads a
  move, `record.ts` reads and writes a record and gives its start and its opening, `tps.ts` reads and writes a position,
  and `komi.ts` holds each size's komi limit. The reader is the shared one, in PTN's form. It reads the main line, and
  does not read the branches, the engine notes or the clocks. Writing branches and notes is ticket 11. The refusals of
  a size, an opening and a komi before the review are the import's (ticket 5, below). The rules' check of the moves,
  the marks and the reserve tags is ticket 9's.
- **The board and its stacks** (ticket 4, abscls-shfz.18.6): `apps/mistak/src/lib/board`, on `/lab/board`.
  `position.ts` makes the engine's position fields from a TPS, without the ones that need the rules (the reserves, the
  end and the legal moves). `pieces.ts` draws a stack, for the page's board and for the link previews' image.
  `squares.ts` gives the squares' places, their words, the line of text with a whole stack and the walk with the keys.
  `Board.svelte` draws the board. The lab's positions are from games of the engine repository's alpha-beta bot
  (`scripts/board-games.py`) and from hand-made TPS. The board editor (ticket 19) sets up a position on it. Ticket 9
  gives it the player's moves.
- **The import** (ticket 5, abscls-shfz.18.7): `apps/mistak/src/lib/import`, `src/lib/review/ReviewHome.svelte`,
  `src/routes/review` and `src/routes/import`. The Review tab's box takes a link to a playtak game, a PTN Ninja link
  or PTN (`ways.ts`), and `shortLink.ts` reads a short link.
  `takeRecord` (`src/lib/game/record.ts`) refuses, in this order: a record that does not read, a size, an opening and
  a komi. The rules' check (ticket 9) then refuses a reserve tag, a move and a mark. The Function is
  `functions/api/playtak/[[path]].ts`, with its handler in `playtakProxy.ts`.
  A link's game opens in the review at once. A tool's game shows the choice of the review or the Analysis board, which
  opens at the position that the page showed. The import's events count each import by its source
  (`src/lib/game/sources.ts`) and each failure by its step, and `tool_out_of_date` counts an out-of-date tool. Not
  checked: a game fetched by its id from a preview in a real browser, and a short link that exists.
- **The shared specs on Mistak** (abscls-shfz.18.24): `error-page`, `load-notice`, `notices`, `analytics` and
  `error-reports` in `apps/hedgeschool/tests` open Mistak too, for what its pages have. check:all also builds Mistak
  once without PostHog's key, and its step `mistak-no-posthog` checks that build. With ticket 10, `error-reports` has
  Mistak's engine that fails to load and its search worker that fails, `site-failure` its image that the browser does
  not make and its export that the clipboard refuses, and `analytics` its import events. With abscls-shfz.18.49,
  `analytics` checks Mistak's consent card as Cyanotype's (the games' link only, the Privacy page's choice, no cookie),
  and `site-failure` its removal of the practice games that the site's store refuses. With abscls-shfz.18.40,
  `engine-failure` has the engine notices of Mistak's review and Analysis board (with abscls-shfz.18.20, its board
  editor's too), and
  `engine-line-image` the image of the engine's line in Mistak's review, after move 4: after move 9, the other sites'
  position, the test game's first candidate has too few visits for a line. Not on Mistak yet: the home page's replay
  (ticket 17, the trained network). The shared specs of Practice came with ticket 21.
- **The tools for playtak's pages** (ticket 20, abscls-shfz.18.21): `apps/mistak/src/lib/import/playtakPage.ts` reads
  the page, `tools.ts` makes the bookmarklet and the userscript on `packages/import`, the site serves them at
  `/bookmarklet.js`, `/mistak.user.js` and `/mistak.meta.js`, and `src/routes/tools` is the tools page. The import
  page takes a tool's game, and reads `#playtak=` through `readImportHash` (item 5). The tests are
  `src/lib/import/tools.test.ts`, and `mistak-tools.spec.ts` and `mistak-list.spec.ts` in `apps/hedgeschool/tests`.
  The userscript's buttons were looked at on the real list of past games. Not checked: each tool on the board of
  playtak.com in a real browser, with a game that the server sends (an id above 0, a result from the server, and the
  game of a player who plays it).
- **The engine's rules** (ticket 9, abscls-shfz.18.11): Mistak ships Takumi's release engine-9b52e8d6e, with the CPU
  module, the test network, the GPU's library, the terms and the notices (`apps/mistak/engine.lock.json`, from
  `npm run engine`). `engine.lock.exceptions.json` names the issue that brings the GPU module. The site
  speaks protocol 0.8.1, and the release's 0.8.2 adds only the move `pass`. `src/lib/board/described.ts` gives
  describe's fields. `input.ts` turns clicks, right clicks and the count keys into one of describe's legal moves, in
  PTN Ninja's flow ("The player's own move", above), and refuses a click that matches none with its reason.
  `takInput.svelte.ts` is the board's part of the view's move input, and `/lab/board` alone takes moves.
  `src/lib/review/recordCheck.ts` checks a record by the rules: the start's position check for a `TPS` tag, the
  reserve tags against the engine's reserve, each move against the legal moves, and each `*` against what its move
  did. The marks `'` and `"` are read and not checked. The Analysis board checks a link's, a file's and the kept
  board's set-up start by the engine's answer only (`answeredStartProblem`, as on the other sites): an engine that
  fails in the check gives no answer, so the kept board opens, and a link or a file does not, with the failure in its
  notice. A record and a position alone go by the engine's answer too (`answered`, as on the other sites), on the
  Analysis board, the import page and the Review tab's form. An engine that fails in their check refuses nothing:
  the page gives Takumi's line for the failure (`engineLine`), and the analytics count the import as `engine`.
  Mistak's own refusals stay: a start that no game reaches, a reserve tag, a move that the engine refuses and a mark
  `*` on a move that flattens no wall. The last two name the move as the other sites do (`moveName`, design 29), and a
  refused move has the engine's reason after a colon: "Move 4 (b1), in turn 2, is not legal in its position: b1 is not
  empty. Check the record from there."
  When the rules end the game, their result counts, and the page names the record's result beside it. The
  import page and the Review tab's form run the check (`checkRecord`) before they keep a game
  (`src/lib/game/import.ts`, keepChecked). The tests are `input.test.ts`, `input.engine.test.ts` (each legal move of
  the test positions entered by clicks and by the keys) and `recordCheck.engine.test.ts`, with Mistak's case in
  `apps/hedgeschool/tests/notices.spec.ts`. Not built: the GPU module.
- **The review and the Analysis board** (ticket 10, abscls-shfz.18.12): the shared review (`packages/review`) on
  Tak's board.
  - `src/lib/review/tak.ts` is Tak's game for the shared code: one move a turn, and the score as the flat margin, in
    flats. `takView.ts` is the view's Tak part: the players' cards with the flat counts and the reserves, the flat
    count line on the chart, and the image and its GIF (`takImage.ts`).
  - `src/lib/board/lines.ts` and `ReviewBoard.svelte` draw the engine's line on Tak's board. The drawing is the
    site's own: PTN Ninja and PlayTak were read for their method only. An arrow's path, the notes' and the line's,
    comes from `packages/review/src/arrow.ts`.
  - `src/routes/review` and the Review tab (`ReviewHome.svelte`, on `packages/review/src/ReviewTab.svelte`) review a
    game, with the review file (`reviewFile.ts`), a shared review (`share.ts`) and the stored games (`store.ts`). A
    record with the result `*` is reviewed to its last move. The rules' check sends the komi in flats, as the engine
    takes it.
  - `src/routes/analysis` is the Analysis board, from a record, a shared link or an analysis file
    (`src/lib/game/board.ts` and `analysisFile.ts`). Each board keeps its start in TPS, so its size names its moves
    and its results' keys. A link or a file with no start, or of a size that the network does not learn, is refused.
    With nothing kept, the board is an empty 5x5 board. New holds the standard start of each trained size, the board
    editor (from the position on screen), the Import (a TPS, a list of moves, or a record with its tags) and "Load an
    analysis file" (abscls-shfz.18.20). An analysis file loaded in the Review tab opens on the Analysis board, as on
    Hedge School.
  - The shared parts that Mistak needed: the players' names are optional (Blue and Red by default), a card's score
    is in the game's unit, the refusals of the shared board link, kept board and analysis file name the komi in the
    site's unit (flats on Mistak, points by default, none on Hedge School), and the move input replaces only the move
    that the player has just entered, when its piece changes just after its placement (`ownMoves.ts`).
  - **A long game:** the review takes any legal game. The rule of 50 plies allows about 6,100 plies on 6x6. This is
    an estimate: on 6x6 each player has 30 stones and a capstone, so a game has at most 62 placements and 60
    flattenings, and each one allows at most 50 plies after it (4,300 on 5x5 in the same way). The result cache
    (`packages/analysis/src/cache.ts`) keeps each move of a line once: a position is its parent's number and one move
    (`positionNumbers.ts`). It makes a key's text only to read the store or to name a result found. Before, it kept a
    position's moves in each of its 24 keys, and the review of a game of 3,212 plies did not open. In headless
    Chromium with the engine off, a legal 6x6 game of 5,598 plies, the longest game made, lists all its moves in about
    25 seconds. The heap has a peak of about 0.7 GB, and 176 MB after a collection. The rest of the peak still grows
    with the square of the length: the analysis's own keys and paths (`docs/decisions/architecture.md`). With the
    engine on (the CPU module and the test network), the review of a game of 4,029 plies ran to its end in 51 minutes
    with 8 search workers. Then the Export menu, the review file, the link, a reload and the Analysis board at the
    last position worked. The review file had 160 MB.
  - The archive check: "The archive check of playtak's games", above.
  - The browser tests (abscls-shfz.18.40) use the stored review of the test game
    (`apps/hedgeschool/tests/fixtures/mistak-review.json`, with `tests/mistak-review.ts`), with the engine off.
    `mistak-review-file.spec.ts` checks the review file written and loaded again, a variation played and kept, the
    review snapshot, the link of the review and of the Analysis board, the analysis file, and that the stored review's
    record is `src/lib/review/fixtures/test-game.ptn`. `mistak-line-image.spec.ts` checks the images of a line in
    each theme, in the review and on the Analysis board.
  - The cases of the other sites' review specs on Mistak (abscls-shfz.18.42), in Mistak's own spec files:
    - `mistak-analysis-file.spec.ts`: an analysis file of Mistak's network, from the Review tab, shows its results on
      the Analysis board with no search, on a wide screen and on a phone. A file of a network that Mistak does not
      have asks first, from the Review tab and on the Analysis board, and Cancel keeps the tab or the board. A removal
      of earlier results in another tab takes nothing of the board's or of the file's. Mistak ships one network, so a
      file of two networks, which asks for a choice, cannot be made on Mistak, as on Cyanotype.
    - `mistak-review-file.spec.ts` also checks a file with an illegal move and a browser that cannot keep games (blocked
      site data and a full store, in the paste's words), the review snapshot with an older mark, which names no search,
      and the shared review's intro: a game of one move and of three with a sender's engine that Mistak does not have,
      and Mistak's own engine and network with one variation.
    - `mistak-review-early.spec.ts`: the review page before its code runs, with the marks of a game's address and
      the room of the last review, and a review file chosen before the code runs. An address with an empty game id
      (`#game=`) gets the Review tab.
    - `mistak-review-address.spec.ts`: a shared review, a kept game and a record pasted over the open page. Mistak
      takes no older tool's address.
    - `mistak-keep-failure.spec.ts`: a game that the browser does not keep (blocked site data and a full store), from
      the paste of a PTN record, from the import page and from a shared review. A partner's review cannot reach the
      keep: Mistak has no partner site.
    - `mistak-live-review.spec.ts`: the engine reviews the test game on the CPU with 2 workers, and the store keeps
      the stored review's results at the review's two depths (32 and 512 visits), byte for byte.
  - The Analysis board's stored result (abscls-8tl1.128): Mistak's two cases in `board-stored-result.spec.ts`, beside
    Hedge School's and Cyanotype's (design 21, item 4). The board opens at the test game's end, a position where the
    game goes on, with the stored review's results in the store. With the engine off and with it on, the board shows
    the stored result once (its candidates and its visits) and asks the engine for no search. It never says "Not
    analyzed yet." while its reads of the store come late. The cases fail when Mistak's position gives `over` only
    where the game ends (`src/lib/review/tak.ts`, positionOf).
  - The removal of earlier results reads each stored game with its start (`src/lib/game/store.ts`, readGames), as
    the results' keys name it. Before, it read no start, so no result matched a game's line: the removal took the
    results that a review snapshot reads. The site's start runs the removal when the page is idle, so the bug showed
    in two forms. When the removal ran as the snapshot opened, the game's first and last moves showed "Not analyzed
    yet". When it ran before a new load, the snapshot did not open: the review started again. This bug was on main.
    The review snapshot's case in `mistak-review-file.spec.ts` checks both forms: it compares the move list as the
    file opens it, then it runs the removal and loads the snapshot again.
  - Not built here, each with its ticket: the GPU (abscls-shfz.18.28) and the move sounds (ticket 12).
- **The annotated record** (ticket 11, abscls-shfz.18.13): "The annotated record", above. The shared
  `packages/analysis/src/annotate.ts` gives the game with its words, marks and results (`annotatedGame`), and
  `src/lib/review/ptn.ts` writes it as PTN. `annotate.ts` and `exportText.ts` beside it connect the two, and
  `ptnNinja.ts` makes the link. The unit tests are beside each file. The browser tests are in `apps/hedgeschool/tests`:
  - `mistak-review-file.spec.ts`: the record from the review, copied and as a file, and from the Review tab is one text,
    which Mistak reads back. The link to ptn.ninja holds that text and the position on screen. For a made-up
    game of 260 moves (`longMistakReview`), the link holds the text without the engine's notes, and the line under it
    says so. The link to playtak has its line for a game in progress, and none for a game that ended. The Analysis
    board copies and saves the annotated record of its lines.
  - `mistak-events.spec.ts`: the event `export` for the review file and the annotated record, from the review and from
    the Review tab, with a review file that loads or fails and the review snapshot (Cyanotype's
    `cyanotype-events.spec.ts`).
  - `layout.spec.ts`: the links to playtak and to ptn.ninja, on one line at 700 pixels, and on two at 360 pixels and
    in the side panel at 1400.
- **The threat** (abscls-shfz.18.30, design 31, after the engine's `pass`, abscls-shfz.30): the switch in the
  engine header and the key x, in the review and on the Analysis board, as on the two other sites. The engine
  searches the position after the move `pass`: the other player to move, with the draw clock kept. The site's words
  for the pass are a skipped move (`WORDS.pass` in `apps/mistak/src/lib/review/tak.ts`): "Show threat: the
  opponent's best move if you skip your move", and the second row "If Black skips a move:".
  - **The line on the board:** each number of the threat's line is in a warning triangle in its disc's place
    (`trianglePlace` and `NUMBER_TRIANGLE` in `lib/board/lines.ts`). Its corners are rounded, with an outline in the
    piece's line colour, as the disc's. The triangle's shape is `packages/review/src/warningTriangle.ts`, which Hedge
    School's board uses too.
  - **The size** is in win chance alone, with a draw as half a win (`noLead` in `takView.ts`): "Threat to
    Black: −50.7%". The network's lead is not trained ("The lead").
  - **Where there is no threat:** the engine refuses the position after a pass in the first two plies, because each
    of them places the opponent's flat, and at the end of a game. The site does not ask then (`noPass` in `tak.ts`,
    the shared `Game.noPass`). The switch's title says "Show threat: none here." and the reason, and with the switch
    on the third row says "No threat: each of the first two plies places the opponent's flat" or "No threat: the game
    is over".
  - **The checks:** `src/lib/review/threat.engine.test.ts` searches a position made by hand where White's road is one
    move away, and checks the engine's refusals against `noPass`. `mistak-threat.spec.ts` checks the switch, the key
    x, the triangles and the size on the Analysis board with the engine on the CPU, the refused positions, and a
    review snapshot's stored threat. The layout test sweeps the threat on a review snapshot and on the Analysis board.
    The test network's policy is near flat: its search after the pass finds the road at 2048 visits, and not at 256,
    where it visits 22 of the 69 moves. So the checks search the road's position, and the position after the pass,
    to 2048 visits.
- **The board's starts and the board editor** (ticket 19, abscls-shfz.18.20): "The board editor" above gives what the
  page does.
  - `src/routes/editor` is the editor, and `src/lib/editor/position.ts` its changes to a position (a piece put on top,
    the top piece taken off, the player and the move number), each without the page. The board takes a right-click
    as a removal (`Board.svelte`'s `onremove`). The engine checks a start in a worker of its own (`checkStart` in
    `lib/review/recordCheck.ts`, as `checkRecord` checks a record).
  - The Analysis board's New menu gives each trained size's standard start (the shared `NewMenu`'s `starts`, which
    Hedge School and Cyanotype do not pass) and the board editor, and the board takes a position alone from the
    address (`#position=…`), as the two other sites do.
  - The Import (the shared `ImportDialog`, unchanged) takes a TPS alone, a list of moves after a TPS, or moves and
    tags alone. `src/lib/game/paste.ts` (`readPasted`) makes one record of them: a set-up start in a `TPS` tag, and
    the board's size in a `Size` tag when the text names none. The record's reader then checks the tags as for a
    file, with the komi in the size's trained range. The shared paste writes a `Position` tag, which Mistak's reader
    refuses, so Mistak has its own. A position given apart, in the Import or the address, is read as the editor reads
    its field (`givenStart`): a text that is no TPS gets the line that says what a TPS looks like. A comma with no
    square beside it gets a line of its own: "a comma must have a square on each side. Write x for an empty square."
    In a `TPS` tag of a pasted record, the place follows the fault, and what to do comes last: "a comma must have a
    square on each side (line 1, column 1). Write x for an empty square."
  - The shared `PositionCheckStatus` names Tak's places "squares". The page stands on the shared shell of the three
    editors (`packages/review/src/editor.svelte.ts`, design 29, item 11).
  - **The checks:** `src/lib/editor/position.test.ts` and `src/lib/game/paste.test.ts`. `mistak-editor.spec.ts`
    opens each standard start and searches it on the CPU, builds stacks of each kind on both sizes with the reasons
    of a position that no game reaches and their marked squares, imports a TPS, moves and a record with its komi,
    refuses an unreached start, a komi beyond the range and a position that is not TPS, and checks the editor at 320
    pixels.
    `layout.spec.ts` sweeps the editor with an unreached position and its reasons, and checks its field's font.
    `engine-failure.spec.ts` checks the editor's engine that does not start.
- **Practice** (ticket 21, abscls-shfz.18.22): `apps/mistak/src/routes/practice` on `packages/practice`, with the
  practice files of the release engine-9b52e8d6e in the lock.
  - `src/lib/practice/takumi.ts` gives the bot's commands, the record, the results and the komi's rule.
    `game.svelte.ts` is the game, `status.ts` the status line's words, `address.ts` a start that the address brings,
    and `Reserve.svelte` and `PracticeBoard.svelte` the reserve and the board. `src/lib/sound.ts` chooses a move's
    sound. The input's rule for a final piece is a field of `src/lib/board/input.ts` (`final`), so the Analysis board
    stays as it was.
  - The ways in: the header's first link, the home page's first button, "Play the bot from here" on the Analysis board,
    and the address (`#size=`, `#position=` in TPS, `#record=` in PTN).
  - The tests: unit and engine tests beside each file (whole games on both sizes and each kind of end), and
    `apps/hedgeschool/tests/mistak-practice.spec.ts`. The shared specs `engine-failure`, `load-notice`,
    `practice-stop`, `practice-points-bar`, `practice-komi-row` and `layout` open Mistak's Practice too.
  - The stored games (abscls-shfz.18.49), with their Function, consent and Privacy text ("The stored games", above).
    `mistak-practice.spec.ts` checks a game sent with the number after Accept and without it after Decline, the
    delete on the Privacy page, and a game that waits while the site answers 503. The specs that open Mistak's pages
    decline the games' link first (`tests/mistak-consent.ts`), as Cyanotype's do.
- **The rest** of "The tickets proposed" is not built.

## Log

[decisions/product.md](../decisions/product.md), "The Tak site: the plan" and "The Tak site: the plan revised"
(2026-11-23).
