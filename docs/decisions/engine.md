# The engine in the browser

Loading the engine, its speed, memory and the GPU, the engine interface and the requests for it, the engine's releases,
and the measurements that the labels rest on (label agreement, the human win curve, a turn's loss, complexity).

### The current module in a Web Worker, and the time a position (2026-10-09)

- **What:** the engine lab (`/lab/engine`) loads the engine repository's b10c128 module
  (`v2-b10c128-s46923648-d9407005`, Meridian ABI 1) in Web Workers behind the WASI imports, sends Constellation's
  analysis request, and shows the candidates and Blue's win chance. It reviews a whole game: every one of its 120
  positions, at a fixed budget, spread over a pool of workers.
- **The workload:** one game of 120 edges from the engine repository's visit ladder (b10c128 at 256 visits as Blue
  against 512 visits as Red, 3,405 to 3,465). Bots played it, so it holds no person's moves.
- **The machine:** AMD Ryzen 7 9800X3D (8 cores, 16 threads), Chrome (V8), the production build served on localhost.
  The engine repository's self-play used the CPU at the same time (load average about 32 in WSL), and the load
  varied. So these numbers are lower bounds for this machine, not a visitor's speed.
- **Loading** (b10c128): compile 40 ms, instantiate 1 ms, first request 225 ms (the engine's set-up and the network
  read). The first search ran at 47 visits a second, because V8 starts the module with its baseline compiler and
  optimizes it while it runs. Later searches ran at about twice that speed.
- **One worker, the whole game at 128 visits, in Chrome:** 168 s. A position: mean 1.40 s, median 1.27 s, slowest
  2.85 s. 92 visits a second. Node gave 89 visits a second on the same requests, so Chrome adds no cost.
- **A pool of workers** (Node worker threads with the same requests, because the Chrome tab was hidden, see below):

  | Workers | Whole game at 128 visits | Visits a second, each worker | Visits a second, in all |
  |---|---|---|---|
  | 1 | 213 s | 72 | 72 |
  | 4 | 81 s | 48 | 189 |
  | 8 | 51 s | 39 | 303 |

  More workers share 8 busy cores, so each worker slows down. The machine's load was heavier during these runs than
  during the run in Chrome.
- **b15c192** against b10c128, one instance, the same 20 positions at 128 visits (Node): 23.1 against 68.6 visits a
  second (3.0 times slower). Memory: 244 MiB against 95 MiB of linear memory an instance. First request: 584 ms.
- **The cost of the legal-move list:** the module needs the site's legal moves in each request, and the site has no
  rules engine, so it sends all 17,328 move IDs. At 1 visit a request took 38 ms with the full list and 34 ms with one
  ID. So the list costs about 4 ms a request, small next to 1.4 s at 128 visits.
- **A hidden tab is slow:** with the tab hidden, 4 workers reviewed about 20 positions in 2 minutes, slower than 1
  worker in a visible tab. Chrome lowers the priority of a hidden tab's process, and the busy machine then starves
  its workers. A visitor who switches tabs during a review can see the same.
- **Reading:**
  - At 128 visits a whole-game review takes about 1 to 3.5 minutes on this machine, by the number of workers.
    Each doubling of visits doubles the time. So a deep review in the browser (512 visits and more) takes many
    minutes, and the budget is a product decision.
  - The engine itself costs nearly all of the time. The browser, the interface and the request add little.
  - Memory limits the pool on small machines: 8 instances of b10c128 use about 760 MiB, and of b15c192 about 2 GiB.
- **Next:** measure on an idle machine and on a typical laptop, and decide the review's budget and the pool size from
  that (the backlog).

### The engine repository answers the requests (2026-10-09)

- **The design pointer:** done in its commit `169fcdd`. Its `docs/analysis-tool-design.md` now points here.
- **The protocol's needs:** accepted. Its draft design,
  [`docs/design/04-notation-and-protocol.md`](https://github.com/seankao31/enclosure-ai/blob/main/docs/design/04-notation-and-protocol.md),
  covers the notation (points as GTP, edges sorted, a one-line position, a game record) and the protocol.
- **Releases:** accepted, for later. Development uses local builds until then.

### The engine protocol in the browser (2026-10-09)

- **What arrived:** the engine repository built the protocol that request 02 asked for
  ([`docs/design/04-notation-and-protocol.md`](https://github.com/seankao31/enclosure-ai/blob/main/docs/design/04-notation-and-protocol.md)
  there): KataGo's analysis protocol as JSON lines, with the rules as actions (`describe`, `play`), the network loaded
  at run time, search in slices with `continue` and `terminate`, reproducible replies, and the engine tag (protocol,
  build, the network's SHA-256) on every analysis. The module is `enclosure-engine.wasm` (build `8195171`, 1.3 MB). Its
  notation: points as GTP, edges sorted, a position in one line.
- **A correction from the engine repository:** the lead head is trained (since 2026-10-05, on 5% of self-play moves).
  Request 02 said it was untrained. Whether points-lost labels use `scoreLead` or `scoreSelfplay` is still to
  be measured.
- **Done here:**
  - `engine.lock.json` pins the module and two networks apart: b10c128 (6.5 MB) and b15c192 (20.5 MB). Both load
    into the same module. The Meridian builds (the network inside the module) are gone from the site.
  - `src/lib/engine/`: `module.ts` loads the module behind its few WASI imports, after the engine repository's
    reference driver (`tools/engine_run.mjs`). `worker.ts` runs one instance a worker, requests one at a time, and a
    search in slices: after each slice it posts the results so far and yields, so that a stop can arrive.
    `client.ts` gives the page a promise a request, and refuses a protocol whose major version it does not know.
    `protocol.ts` types the fields the site uses. `notation.ts` converts edges between the notation and the board's
    numbers.
  - The Meridian adapter and the site's move-ID converter are deleted.
  - The engine lab draws the board from `describe` (no network needed), analyses a position in slices with a stop,
    and reviews a whole game over a pool of workers.
- **Checked in Node** (the engine repository's driver): `describe` at the start and after moves, `play` (legal and
  illegal), an analysis refused before `load_model`, slices with `continue`, the policy (109 legal edges in one
  position), the ownership (361 values), an analysis from a position line, and both networks.
- **Checked in Chrome** (the lab, the production build): the board from `describe` in 7 ms with no network, the
  module started in 170 ms, an analysis of 256 visits in slices with live results, and a stop that ended a long
  search at 352 visits. Memory: 87 MiB an instance with b10c128 (the engine repository's figure: about 160 MiB at
  most, with a full cache). b15c192 used 242 MiB in Node. A whole-game review over 4 workers at 64 visits finished
  all 120 positions, at most 95 MiB an instance. Its times (22 visits a second a worker) do not count: the tab was
  hidden on a loaded machine.
- **Found:** an analysis without slices was sent with no `id`, which the engine refuses. Fixed in `client.ts`.

### Label agreement against search budget (2026-10-09)

- **Why not "the same position searched twice":** design 01 sets the labels' noise floor that way. The engine is now
  reproducible (the same request gives the same reply), so two searches always agree. The noise that remains is the
  budget's: how far labels at a small budget stand from labels at a deep search.
- **Method** (`scripts/measure/budget-collect.mjs`, `budget-summary.mjs`): 4 bot games from the engine repository's
  visit ladder (bots at 512 to 2,048 visits, 480 positions, no person's games), b10c128. One search of 1,024 visits a
  position, read after each slice: the result after a slice equals a fresh search of that many visits, so one search
  gives every budget. Each edge's loss and label as the review computes them (`labels.ts`, losses across positions),
  at 32, 64, 128 and 256 visits, compared with 1,024. Great counts as Best (the collector keeps no second candidate).
  The last edge of each game is left out. 476 edges, 48 of them Inaccuracy or worse at 1,024 visits (24 after the
  first 16 edges).
- **Result,** points from the lead, edges after the first 16:

  | Visits | Same label | Mistakes found (of the reference's) | Mistakes flagged that are right | Points lost, mean error |
  |---|---|---|---|---|
  | 32 | 56% | 29% | 27% | 11.5 |
  | 64 | 62% | 29% | 35% | 9.6 |
  | 128 | 64% | 38% | 43% | 8.0 |
  | 256 | 71% | 58% | 67% | 6.7 |

  Over every edge the same order holds (at 256 visits: 70% the same label, 67% of mistakes found, 80% right). Points
  from the margin (`scoreSelfplay`) do about as well, a little worse at 256 visits (65% found, 78% right over every
  edge).
- **Reading:**
  - A 32-visit sweep (KaTrain's budget, 25 visits, is for a much stronger network per visit) cannot label: it finds
    under a third of the mistakes, and most of what it flags is not one. It still gives the game's shape.
  - 256 visits is the first budget whose flags are mostly right, and it still misses a third. The reference itself
    (1,024 visits) is not the truth: a deeper reference (the native engine on the GPU, when it speaks the protocol)
    would tell how far 1,024 stands from it.
  - The lead and the margin measure points lost about equally well. The lead stays (KaTrain's choice).
- **Decided for the review** ([design/05-review-analysis.md](../design/05-review-analysis.md)):
  - The sweep at 32 visits, for the graph only.
  - A label pass of every position at 256 visits. A label shows only when both positions of an edge have it.
  - The position on screen and the key moments deeper, to 1,024 visits.
- **To do:** a deeper reference, more games, and b15c192 (stronger per visit, slower).

### The position on screen first: searches that give way (2026-10-10)

- **Found:** after the label pass, the key moments' deep searches (1,024 visits each) filled the workers, and the
  pool does not stop a running task. On a loaded machine the position on screen waited minutes for its own deep
  search.
- **Found too:** a fast step through the game queued a deep search for every position passed. `focus` dropped the
  waiting focus searches, but each search read the cache first and reached the queue only after the next step's
  drop. After 50 steps, about 50 deep searches waited before the position on screen.
- **Now:** a task that can stop (a search in slices) gives way. When a more urgent task finds no free worker, the pool
  stops the least urgent such task, and that task waits in the queue again (`src/lib/analysis/pool.ts`). The key
  moments' searches run in slices for this. Slices change no result (the engine's search in slices). A stopped
  search starts again from nothing: its tree is not kept.
- **Now:** each focus has a generation. A search for an earlier focus does not start when its turn comes.
- **Now:** a task dropped from the queue rejects with `Cancelled`, which the callers ignore. Before, its promise never
  settled.
- **Checked** in Chrome, on a machine kept busy by the engine repository's visit-ladder match, with the tab hidden:
  with the key moments' searches running, a step through 50 positions, then the position on screen went from 256 to
  1,024 visits in 27 seconds. The key moments went on after it (4, then 9 positions done at 1,024 visits 30 seconds
  later). No engine error.

### The engine module compiled once (2026-10-10)

- **Now:** the page compiles `enclosure-engine.wasm` once (`WebAssembly.compileStreaming`, one promise for each URL in
  `src/lib/engine/client.ts`) and posts the compiled `WebAssembly.Module` to each worker, which only instantiates it.
  Before, each worker downloaded and compiled the module itself: four compiles at once for the review's pool, and one
  more for the import's rules check.
- **Measured** in Edge on the engine lab, four workers, five page loads each, from creating the workers until all of
  them answered `query_version` (the lab's new "until all workers started"): before 227, 127, 137, 155 and 209 ms
  (median 155), after 140, 161, 139, 288 and 94 ms (median 140). Inside the slowest worker the start fell from 54 to
  109 ms to 34 to 71 ms. The difference on the page is within the noise: on this machine the workers' own start
  takes most of the time, and the 1.3 MB module compiles fast.
- **Kept** for what this machine cannot show: one compile in place of four at once on a machine with few cores, and
  one copy of the compiled code for all the workers. Measure again on a typical laptop with the speed measurement
  (decisions/open-items.md).

### Protocol 0.3 (2026-10-10)

- **Now:** the site pins the module build `319a5c4` (protocol 0.3, `engine.lock.json`) and accepts only 0.3
  (`PROTOCOL` in `src/lib/engine/protocol.ts`). The network b10c128 is the same file. The engine repository's commit
  `319a5c4` and its design 04 give the changes. 0.2 added `chooseMove`, `seed`, the chosen move's settings in
  `overrideSettings`, a position's turn number from its edge count, and the cut mark `x` read in moves. 0.3 seeds the
  search from `seed`, and makes KataGo's analysis defaults the engine's search settings.
- **Decided: the review keeps KataGo's analysis defaults,** and sends no settings. Root noise is on
  (`wideRootNoise = 0.04`, before 0.0), so more candidates get visits and values: from the start at 400 visits, the
  engine repository measured 251 to 308 visits for the top move (before 377) and 70 to 129 for the second (before
  14). The Great label compares the first choice with the second, and the board's candidates need 15% of the most
  visited move's visits, so both rested on moves with a handful of visits. The moves before the position no
  longer reach the network (`ignorePreRootHistory = true`), so a position gets the same analysis however it was
  reached: the variations to come need that. The play values stay in the engine repository's play config.
- **The cost:** every value changes, so the label budget (256 visits, "Label agreement against search budget") must
  be measured again under these settings (decisions/open-items.md).
- **Unchanged for the site:** it sends bare moves (the cut mark is optional), no `seed`, and no `history`.
- **Found while checking:** Edge served its kept copy of `/engine/manifest.json`, which named the old build, and the
  site refused the old module ("engine protocol 1.0: this site speaks 0.3"). The preview server sends no cache headers,
  so the browser may keep a copy, and a host can do the same after a deploy. `loadManifest` now downloads the manifest
  with `cache: "no-cache"`, so the browser asks the server each time. The artifacts are in folders named by build and
  network, so they can stay cached.
- **Checked in Edge:** the lab reports protocol 0.3 and build `319a5c4`. Two analyses of the position after edge 40 at
  256 visits, without a seed, gave the same reply, row for row. At that position number 1 had 109 visits and the next
  candidates 54, 32, 29 and 17. The review starts afresh (the cache key holds the build), with two candidates on the
  board at the first position. The puzzles' rules work.

### Label agreement against search budget, under protocol 0.3 (2026-10-11)

- **Why:** protocol 0.3 made KataGo's analysis defaults the engine's search settings (root noise on, no moves from
  before the root), so every value changed ("Protocol 0.3").
- **Method:** as in "Label agreement against search budget": the same 4 bot games (480 positions, no person's games),
  b10c128, one search of 1,024 visits a position read after each slice of 32, and the same summary
  (`scripts/measure/budget-summary.mjs`). 512 visits added to the budgets. The data is in
  `runs/measure/budget-b10c128-p03.jsonl` (not in Git). **Checked first:** under protocol 0.3 a search read after a
  slice still equals a fresh search of that many visits (32 and 256 visits, positions 0, 30, 60 and 90 of a ladder
  game, every candidate's visits and values the same).
- **Result,** points from the lead, edges after the first 16 (412 edges, 36 Inaccuracies or worse at 1,024 visits,
  against 24 under protocol 0.2). Protocol 0.2's values in brackets:

  | Visits | Same label | Mistakes found (of the reference's) | Mistake flags that are right | Points lost, mean error |
  |---|---|---|---|---|
  | 32 | 52% (56%) | 25% (29%) | 36% (27%) | 12.7 (11.5) |
  | 64 | 53% (62%) | 14% (29%) | 25% (35%) | 11.9 (9.6) |
  | 128 | 60% (64%) | 28% (38%) | 59% (43%) | 9.7 (8.0) |
  | 256 | 67% (71%) | 42% (58%) | 79% (67%) | 7.8 (6.7) |
  | 512 | 75% | 67% | 80% | 4.9 |

  Over every edge: at 256 visits 67% the same label, 58% of mistakes found, 85% of flags right. At 512 visits 74%,
  75% and 87%. Points from the margin give about the same (after the first 16 edges, at 256 visits: 38% found, 87%
  right).
- **Reading:**
  - At 256 visits a flag is right more often than under protocol 0.2 (79% against 67%), but the flags find fewer of
    the reference's mistakes (42% against 58%). 256 visits still gives flags that are mostly right, and it misses more
    than half of the mistakes after the opening.
  - 512 visits finds two thirds of them with flags right as often (80%), and its points' error is 4.9 against 7.8.
  - The samples are small. After the opening, one reference mistake is about 3% of "found": 42% against 58% is about
    5 mistakes. The reference changed too: 1,024 visits under protocol 0.3 is not the reference of protocol 0.2.
  - A possible cause, not tested: root noise sends more visits to weaker moves, and the root's value averages them,
    so a value at a small budget stands further from the deep one.
- **Decided:** the review's Lite depth searches 512 visits, Standard stays at 1,024, and an edge still gets its label
  from 256 visits on (design 05, design 09). A review exists to show the player's mistakes, and 512 finds most of them
  with flags as often right. KaTrain's analysis of a move uses 500 visits (`max_visits`).
- **To do:** a deeper reference (4,096 visits) and more games (decisions/open-items.md).

### The engine repository's notes: interfaces, tree reuse, play settings, models, WebGPU (2026-10-11)

- **The protocol stays the base.** KataGo has two interfaces: GTP (one stateful session for play and a GUI's
  analysis, streamed and stopped by a command) and the JSON analysis engine (stateless queries, "primarily intended
  for people writing tools", KaTrain's backend). The engine protocol is the analysis engine's JSON with search in
  slices. GTP's streaming needs a second thread, which a WebAssembly worker does not have, and its analysis has Go's
  shape (points, a policy of 361). The engine repository's advice: keep one protocol, and add to it what the site
  wants from GTP.
- **Tree reuse is not built.** The engine's design 04 said it was a query option. Every query clears the tree
  (`Search::setPosition`), as research/02-search-tree-reuse.md says. Design 04 now says so (engine repository commit
  `444aae6`). Measured on the engine's GTP bot (b15c192, one thread, about 30 visits a second): the second edge of a
  turn, searched from the first edge's subtree, reaches 1.7 to 2 times the first edge's root visits. Across the
  opponent's turn, with pondering, 5 of 31 first edges kept 400 to 1,100 visits. A request would be a query that
  continues the worker's tree by playing moves, off by default, for the position on screen only, so that the labels
  stay on fresh, reproducible searches. In a review the played move is the player's, so its share of the visits needs
  measuring first (research/02).
- **`chooseMove` is not the bot's move.** It applies GTP's move rule to a search with the analysis settings (root
  noise on, no moves before the root). The GTP bot plays with root noise off and the history on. The site shows no
  engine move today. If it shows "the bot's move" or lets visitors play the engine, it needs play settings (a
  request).
- **Continuous analysis** (a GUI's search until the player moves on) is possible in slices. The site declined it for
  the worker's memory: its tree grows with its visits, and the memory of a WebAssembly worker does not shrink
  (design 09, "No limit on visits").
- **A finished position:** the protocol refuses it (`{"error": "the game is over", "field": "position"}`), since a
  search of it fails an assert in the engine. Checked in this repository: the site never asks for it. The label pass
  searches the positions before each edge, `searchable` leaves out the game's end and a branch's finished position,
  and the key moments leave out the position after the last edge (`src/routes/review/+page.svelte`).
- **Newer models need a new module.** The models exported since data row 12.44M have 4 RGSC heads, which a module
  built before that change refuses. The engine's gauntlet (128 visits a move): the site's b10c128-s46923648-d9407005
  at 3,134 (3,033 to 3,346), the newest b10c128 models 3,286 to 3,374, b15c192 at row 12.84M 3,694 (3,606 to 3,934).
  The rise since row 12.44M has not settled. A stronger model is a request: the engine repository chooses the model
  and builds the module.
- **WebGPU, step 1 of request 06:** the first numbers, on an RTX 5080 with the machine busy, are in
  [requests/06-webgpu.md](../requests/06-webgpu.md). One position at a time gains nothing for b10c128, and batches
  gain 6 to 27 times.

### Speed on a laptop: the engine lab's sweep (2026-10-11)

- **The machine:** an Apple Silicon Mac (WebGPU "apple metal-3". Chrome names every Mac "Intel Mac OS X 10_15_7"),
  12 logical cores, at least 32 GB of memory, Chrome 154, on battery.
- **Method:** the engine lab's speed sweep: every sixth position of the sample game (20 positions) at 256 visits, for
  each network and 1, 2, 4 and 8 workers, after one short search in each worker. "A Lite review": 120 positions at 32
  and 512 visits, at the speed of all the workers.

  | Network | Workers | Visits a second, all workers | Each worker | A Lite review of the game |
  |---|---|---|---|---|
  | 3.2M | 1 | 66 | 66 | 16.5 min |
  | 3.2M | 2 | 121 | 61 | 9.0 min |
  | 3.2M | 4 | 242 | 62 | 4.5 min |
  | 3.2M | 8 | 386 | 57 | 2.8 min |
  | 10.3M | 1 | 22 | 22 | 48.9 min |
  | 10.3M | 2 | 40 | 20 | 27.4 min |
  | 10.3M | 4 | 76 | 20 | 14.3 min |
  | 10.3M | 8 | 129 | 19 | 8.5 min |

- **Reading:**
  - Each worker keeps 86% to 94% of one worker's speed up to 8 workers, so the speed grows almost in proportion to
    the workers on this machine. An idle desktop (Ryzen 7 9800X3D) gave 72 visits a second for one worker of 3.2M.
  - The default pool (half the cores, at most 4: design 02) gives 4 workers here: a Lite review in 4.5 minutes, 2.8
    with 8 workers. The 10.3M network takes 14 minutes with 4.
  - One fast laptop. A typical laptop has fewer and slower cores.
- **This desktop's sweep at the same time** was loaded by the engine repository's training: 3.2M at 48, 86, 172 and
  264 visits a second with 1, 2, 4 and 8 workers. It is no baseline.

### Label agreement by turn (2026-10-11)

- **Why:** the label moves from the edge to the turn (decisions/product.md, "Labels by turn"). A turn's loss is the
  mover's value at the turn's start less the mover's value after its last edge. The value between its edges cancels,
  and so does the error of that search. This measures whether turn labels agree with a deeper search better than edge
  labels do.
- **Method:** the data of "Label agreement against search budget, under protocol 0.3" (4 bot games, 480 positions,
  b10c128, a reference of 1,024 visits), with no new search. `scripts/measure/budget-summary.mjs --unit turn` gives
  each turn's loss and label with the site's placeholder bands, the same bands as for an edge. A turn is Best when
  each of its edges is the first choice: the collector keeps no line, so the best turn in its other order counts as
  not Best. The game's last turn is left out, as its last edge is. With `--unit edge` the script gives the edges'
  numbers above again (412 edges, 36 flags).
- **Result,** points from the lead, after the first 16 edges: 204 turns, 28 of them Inaccuracy or worse at 1,024
  visits. The edges' numbers in brackets:

  | Visits | Same label | Mistakes found (of the reference's) | Mistake flags that are right | Points lost, mean error |
  |---|---|---|---|---|
  | 256 | 66% (67%) | 54% (42%) | 88% (79%) | 9.6 (7.8) |
  | 512 | 73% (75%) | 64% (67%) | 82% (80%) | 5.8 (4.9) |

  Over every turn: at 256 visits 65% the same label, 63% of mistakes found, 91% of flags right. At 512 visits 72%,
  74% and 89%. Points from the margin give about the same (after the first 16 edges, at 512 visits: 65% found, 85%
  right).
- **The size of a loss:** after the first 16 edges, at 1,024 visits, a turn loses 16.1 points on average and an edge
  10.7. The mean error divided by the mean loss is 0.59 for a turn and 0.73 for an edge at 256 visits, 0.36 and 0.45 at
  512 visits.
- **The bad turns' edges:** of the 28 bad turns after the opening, at 1,024 visits, 5 have both edges bad alone (each
  edge's own loss reaches the Inaccuracy band), 19 have one, and 4 have neither: their loss is spread over the two
  edges. Over every turn: 12, 29 and 5 of 46.
- **Reading:**
  - At 256 visits the turn labels do better: they find more of the reference's mistakes (54% against 42%), and more of
    their flags are right (88% against 79%). At 512 visits the two are about equal.
  - For its size, a turn's loss is more exact than an edge's at both budgets. The cancelled middle search explains
    this.
  - The samples are small. One bad turn is about 4% of "found", so 54% against 42% is about 3 turns. These are bot
    games: people may share a turn's loss between its edges in another way. Request 07 gives both on the archive.
  - The placeholder bands were made for one decision, and a turn is one decision. The archive's fit (request 07) gives
    the turns their own bands.
- **Decided:** the budgets stay. Labels by turn keep 512 visits for Lite, and a label from 256 visits on.

### The search in a turn's middle: turn 9 of the sample game (2026-10-11)

- **Found:** turn 9 of the sample game (edges 16 and 17, J11-M13 then J11-M14, Blue) is Great by turn, but its note
  gave the first edge −27 points and the second 0. At 1,024 visits, Blue's lead is −22 at the turn's start, −49 in its
  middle and −23 at its end: the two ends agree, and the search of the middle alone puts Blue 27 points lower. A turn's
  loss leaves that search out. Each edge's loss uses it. The engine is reproducible, so the sample game keeps this case:
  the same build and network give the same values.
- **Measured** on the budget data (4 bot games, two-edge turns after the first 16 edges), the mover's lead in the
  middle less the mean of the two ends:

  | Visits | The engine's own turns (both edges its first choice, 60 turns) | Every turn (204) |
  |---|---|---|
  | 512 | +4.7, sd 17.3 | +4.7, sd 23.0 |
  | 1,024 | +2.5, sd 15.2 (3 turns at 25 points or more from it) | +3.8, sd 24.6 |

- **Reading:** the middle is not valued lower than its ends: its mean stands within about 2 standard errors of 0, on
  the side of the mover. Its spread, about 15 points at 1,024 visits, is the error of one search. Turn 9's 27 points is
  one such error, near 2 standard deviations, at one position. One position does not show a fault of the network's
  training, and these are bot games: request 07 gives people's games.
- **Also seen, not yet understood:** over the engine's own turns the mover's lead rose from the turn's start to its end
  by 9.6 points on average at 1,024 visits (sd 28.8, standard error 3.7), and 13.4 at 512. Request 07's data will show
  whether turns gain points on average, which would shift every turn's loss.

### Label agreement on the archive's games (2026-10-12)

The first look at request 07's data ([requests/07-archive-analysis.md](../requests/07-archive-analysis.md),
"Delivered"): part 2, 100 archive games of human players, 8,533 positions read at 256, 512, 1,024, 2,048 and 4,096
visits. `scripts/measure/budget-summary.mjs` read the file unchanged, against 4,096 visits as the reference, with the
placeholder bands (design 10). Points from the lead:

| Visits | By edge: same label | Mistake flag found | Mistake flag right | By turn: same label | Mistake flag found | Mistake flag right |
|---|---|---|---|---|---|---|
| 256 | 60% | 85% | 89% | 67% | 90% | 94% |
| 512 | 66% | 88% | 90% | 73% | 93% | 95% |
| 1,024 | 73% | 91% | 94% | 78% | 94% | 96% |
| 2,048 | 81% | 94% | 95% | 85% | 97% | 97% |

- **By turn agrees more than by edge** at every budget, as on the bot games ("Label agreement by turn"): a turn's loss
  is larger, so it stands further from the error of its two searches.
- **The margin (`scoreSelfplay`) in place of the lead** gives about the same agreement (within 1 point of %), and a
  larger mean error of points lost: 17.7 against 16.4 by edge at 512 visits.
- **The placeholder bands flag most human moves:** at 4,096 visits, 4,240 of 8,433 edges (50%) and 3,025 of 4,337
  turns (70%) are Inaccuracy or worse. Of those bad turns, 1,246 have both edges bad alone, 1,607 one, and 172
  neither. The bands are chess's and Go's (design 01, principle 3), and these numbers show that they do not fit
  Enclosure's human play. The fit (decisions/open-items.md, "Label thresholds") sets new ones.
- **Not tested:** the agreement with the fitted bands, which will differ, since fewer moves will be near a band's
  edge or fewer will be flagged. The reference is a deeper search, not the truth.

### The engine's win chance against human results, and what flags the archive's turns (2026-10-12)

Part 1 of request 07 (1,000 archive games), at 512 visits, by turn, points from the lead.

**The engine's win chance overstates how often human players win.** At each turn's start of the 981 games with a
winner (resignations and timeouts included), the mover's engine win chance against the share of those positions whose
mover won the game:

| Engine's win chance | Players below 1600 | 1600 to 1800 | 1800 and above |
|---|---|---|---|
| 0 to 5% (mean 1%) | 6% won | 5% | 7% |
| 5 to 20% (mean 11 to 12%) | 24% | 27% | 20% |
| 20 to 40% (30%) | 33% | 35% | 31% |
| 40 to 60% (51 to 52%) | 45% | 46% | 48% |
| 60 to 80% (69%) | 49% | 53% | 57% |
| 80 to 95% (88 to 89%) | 62% | 61% | 71% |
| 95 to 100% (99%) | 88% | 89% | 91% |

The engine's value assumes that both sides play as the engine does. Human players convert an advantage less often:
where the engine says 89%, they won 61 to 71% of the time. So a loss of 0.20 of the engine's win chance is often a
smaller loss of a human's real chance. Lichess (one curve) and chess.com (from the player's rating and the evaluation)
both turn the engine's value into the win chance of human games before they apply their bands (design 01, principle
2). Each position counts once, so a long decided game weighs more than a short one.

**What flags the archive's turns** with the placeholder bands:

| Mean rating | Turns | Inaccuracy or worse | Flagged by points only | of them, in a game decided (engine under 5% or over 95%) | Win chance lost 0.10 or more | 0.20 or more |
|---|---|---|---|---|---|---|
| All | 42,693 | 72% | 43% of the bad | 41% of the bad | 34% | 23% |
| Below 1200 | 377 | 84% | 36% | 34% | 49% | 41% |
| 1200 | 9,383 | 84% | 42% | 41% | 42% | 32% |
| 1400 | 10,046 | 80% | 40% | 39% | 41% | 29% |
| 1600 | 10,243 | 74% | 41% | 39% | 36% | 25% |
| 1800 | 9,624 | 57% | 49% | 46% | 21% | 12% |
| 2000 and above | 3,020 | 47% | 52% | 50% | 14% | 7% |

- Almost every turn that only the point bands flag is in a game the engine already calls decided. chess.com and
  Lichess judge by win chance so that moves in a decided game are not flagged. The point bands (KaTrain's Go points
  times 12) bring that problem back.
- Losses fall as the rating rises, by both measures: the check that design 01's first milestone asks for.
- Not tested: how many turns a human win chance would flag. The win band alone flags 34% of turns at 0.10 of the
  engine's win chance, and the table above suggests that a human curve gives smaller losses.

### Guid and Bratko's complexity on the archive (2026-10-12)

Guid and Bratko ("Computer analysis of world chess champions", ICGA Journal 2006) score a position's complexity so:
search it at depths 2 to 12, and each time the best move differs from the previous depth's, add the gap between the
best and the second-best moves' values. They found that players found the best move more often where the gap was
large. Here the depths are the archive's readings: 256, 512 and 1,024 visits (part 1), and up to 4,096 (part 2). The
human's error: the mover's engine win chance lost by the played edge, at the deepest reading. Edges where the mover's
win chance is between 5% and 95% only (34,204 of part 1's 80,901), since in a decided game every loss is near 0.

| Complexity (part 1) | Edges | Loss 0.10 or more | Played the engine's first choice | Mean gap, first to second |
|---|---|---|---|---|
| 0 (the first choice never changed) | 19,907 | 44% | 17% | 0.080 |
| up to 0.02 | 5,996 | 32% | 10% | 0.012 |
| 0.02 to 0.05 | 4,411 | 36% | 9% | 0.029 |
| 0.05 to 0.10 | 2,578 | 45% | 6% | 0.057 |
| over 0.10 | 1,312 | 59% | 9% | 0.136 |

The positions with no change have the most errors but also a large gap. So the errors split by the gap at 1,024 visits
(the stake) and by whether the first choice changed:

| Gap, first to second | Stable: edges | loss 0.10+ | played first | Changed: edges | loss 0.10+ | played first |
|---|---|---|---|---|---|---|
| 0 to 0.02 | 6,442 | 35% | 12% | 7,066 | 31% | 10% |
| 0.02 to 0.05 | 4,106 | 35% | 15% | 3,992 | 38% | 9% |
| 0.05 to 0.10 | 3,995 | 48% | 18% | 2,101 | 49% | 7% |
| 0.10 to 0.20 | 3,488 | 60% | 22% | 913 | 59% | 10% |
| 0.20 to 1 | 1,874 | 61% | 32% | 225 | 76% | 8% |

- **At one stake, a change of the first choice halves how often players find the engine's first choice** (22% against
  10% at a gap of 0.10 to 0.20): Guid and Bratko's effect holds. **It barely changes how often they lose 0.10 or more**
  (60% against 59%). Only at a gap of 0.20 or more do the changed positions show more errors (76% against 61%), on 225
  edges.
- **The errors rise with the gap,** but partly by construction: where the second choice is 0.10 worse, almost every
  other edge loses 0.10. The gap measures the stake, not how hard the good edge is to see.
- The same holds by rating band (players below 1600, 1600 to 1800, 1800 and above): the stronger make fewer errors at
  every complexity, in the same pattern. Part 2, with readings up to 4,096, gives the same pattern.
- **Not tested, and the measure's limits here:** the first reading is 256 visits, already deep. Guid and Bratko start
  at depth 2, and the shallow readings, nearest a player's first look, are not in the archive's data: the network's
  prior and a search of 32 visits (the review's sweep). Complexity and loss come from the same search. The loss is the
  engine's win chance, not a human one.

**The games' lengths** (part 1): a full game has 120 edges. Of the 387 games that ended on the score, 322 ran all 120.
The 524 resigned games had a median of 63 edges, and the 89 abandoned ones 55.

### The human win curve fitted on the archive (2026-10-12)

`scripts/measure/fit-win-curve.mjs` on part 1 of request 07: every position of the 892 games with a winner that were
not abandoned (Lichess's fit also leaves out abandoned games: lila pull request 11148), from the side of the player to
move. Each game counts once: a position weighs 1 / its game's positions. The games split by id into 730 to fit and 162
to test. P(win) = σ(z), the logistic curve.

| Formula | z | Fitted at 1,024 visits | Test log loss | Test Brier |
|---|---|---|---|---|
| The engine's win chance, as it is | | | 0.454 | 0.129 |
| The engine's win chance, refitted | a · logit(W) + b | a 0.352, b −0.132 | 0.388 | 0.127 |
| The lead | k · L | k 0.0039 | 0.423 | 0.137 |
| The lead and the edges left (Stern) | k · L / √(E + c) | k 0.033, c 10 | 0.416 | 0.135 |
| The lead by stage, a k for each 10 edges | k_stage · L | 12 values | 0.417 | 0.136 |
| **The lead and the spread** | k · L / scoreStdev | **k 1.04** | 0.389 | 0.126 |
| The same, with a power on the ratio | k · sign(u) · \|u\|^p | k 1.19, p 0.8 | 0.389 | 0.126 |
| The same, with the normal curve | Φ(k · L / scoreStdev) | k 0.58 | 0.391 | 0.128 |

- **The edges left do not give the lead's weight:** the k fitted for each block of 10 edges is U-shaped (0.0053 with
  1 to 10 left, 0.0031 with 61 to 70, 0.0052 with 111 to 120), not falling with √E as Stern's model has it. The
  engine's own spread for each position (`scoreStdev`) gives it better.
- **The engine's win chance as it is** fits worst: where it says 99%, players won 92%. Refitted, it matches the lead
  and the spread.
- **Calibration** of the lead and the spread on the test games, as the chance given and the share of games won:

  | Given | 4% | 15% | 25% | 35% | 46% | 54% | 65% | 75% | 85% | 96% |
  |---|---|---|---|---|---|---|---|---|---|---|
  | Won | 2% | 11% | 14% | 22% | 43% | 50% | 68% | 81% | 87% | 98% |

  The curve is too flat between 20% and 80%. The power and
  the normal curve do not mend it. The cause is not known.
- **By rating band**, k fitted on each band alone: 0.98 below 1600, 1.06 from 1600 to 1800, 1.12 at 1800 and above.
  Stronger players hold a lead more often, as Lichess's author found for chess (the constant from −0.002 for weak
  players to −0.0038 for strong ones). Fitted on the 233 games at 1800 and above only, k is 1.12, and the test log loss
  on every rating's test games is 0.386: no worse than the fit on every rating.
- **At 512 visits** (the review's Lite depth) k is 1.05, and 1.12 on 1800 and above: the curve does not depend on the
  budget.
- **The labels by turn,** the share of turns that lose 0.05, 0.10 and 0.20 or more of each chance (Inaccuracy or
  worse, Mistake or worse, Blunder), by loss only, without the rule for Best:

  | Rating band | Turns | The engine's win chance | The lead and the spread, fitted on every rating |
  |---|---|---|---|
  | Every rating | 38,914 | 38% / 31% / 20% | 42% / 27% / 11% |
  | Below 1600 | 16,701 | 44% / 37% / 26% | 50% / 34% / 14% |
  | 1600 to 1800 | 9,655 | 42% / 35% / 23% | 47% / 30% / 11% |
  | 1800 and above | 12,558 | 27% / 19% / 11% | 27% / 15% / 5% |

  Blunders fall by half. Inaccuracies rise a little: where the engine is saturated, at 99% or more, a human chance of
  96% can still fall to 91%, as principle 1 of design 01 asks.

### The win curve's flat middle: the side to move, and the stronger player (2026-10-12)

The curve σ(k · lead / scoreStdev), fitted on every archive game ("The human win curve fitted on the archive"), was
too flat between 20% and 80%. Part 1 at 1,024 visits, the same games and the same split. Scripts in the session's
scratch space, not committed: the method that is chosen goes into `scripts/measure/fit-win-curve.mjs`.

- **Not a floor of upsets:** a curve ε + (1 − 2ε) σ(k x) fits ε = 0.01. It gains nothing: the test log loss is 0.3890
  against 0.3892.
- **The data's own curve is lopsided**. By bins of x = lead / spread for the player to move: at x near +1.1 the mover
  won 74% (the curve 75%). At x near −1.1 the mover won only 16% (the curve 24%), and at x near 0, 47.5%. A curve that
  treats both sides alike cannot follow it.
- **The side to move, at a turn's start, wins less than its lead says**. In σ(k x + b), b is −0.27 at a turn's start
  (two edges to play). It is −0.02 in a turn's middle (one edge). By colour: −0.21 for Blue to move, −0.07 for Red.
  - **Not a bias of the engine:** in the 1,568 two-edge turns played as the engine plays (both edges its first choice),
    the mover's win chance changes by +0.32% from the start to the middle and −0.14% from the middle to the end. At
    4,096 visits (part 2, 170 turns) the same.
  - **A human effect:** a human turn loses about 11% of the engine's win chance on average (5.3% for its first edge,
    5.8% for its second). At a turn's start the mover is the next to err, so on average the mover stands about half a
    turn's error behind (b = −0.27 is about 7% at an even lead). In a turn's middle, the rest of the mover's turn and
    the opponent's next turn cancel (b near 0).
  - **For the labels:** the term belongs in the fit, so that it does not bend k. It stays out of a label's loss: with
    it, a turn played as the engine plays would gain about 11%, and the label would measure against an average human
    turn, not against the engine's best.
- **The stronger player's lead.** With the turn-start term, k fitted for each 10 edges is U-shaped: about 2.0 in the
  first 10 edges, 0.8 in the middle, 1.1 in the last 10. In the archive, an early lead also shows who is the stronger
  player, who then keeps playing better, so it predicts the result more than the position does.
  - With the players' rating difference in the fit, k in the first 10 edges falls from 1.99 to 0.57. But the rating
    term comes out at 1.34 (2.33 below 1600) on Elo's scale of 1: the archive's ratings were fitted on these same
    games, so they hold the results. As a term in the fit they take too much.
  - **Fitted only on games between near-equal players** (ratings within 150: 301 games to fit, 78 to test), with the
    turn-start term: k by stage is 0.79 to 1.19 (1.17 in the first 10 edges), and one k, 0.96, predicts the test games
    nearly as well (log loss 0.4142 against 0.4134). Calibration on those test games: 15% → 13% won, 25% → 21%, 35% →
    34%, 45% → 53%, 54% → 49%, 65% → 67%, 75% → 76%, 85% → 87%. The curve fitted on every game, on the same test
    games: 25% → 22%, 75% → 71%, 0.4152.
- **The labels by turn** with the near-equal games' curve (its turn-start term left out), by loss only: Inaccuracy or
  worse / Mistake or worse / Blunder:

  | Rating band | Turns | The engine's win chance | Every game's curve, one k | Near-equal games' curve |
  |---|---|---|---|---|
  | Every rating | 38,914 | 38% / 31% / 20% | 42% / 27% / 11% | 43% / 29% / 12% |
  | Below 1600 | 16,701 | 44% / 37% / 26% | 50% / 34% / 14% | 51% / 36% / 17% |
  | 1600 to 1800 | 9,655 | 42% / 35% / 23% | 47% / 30% / 11% | 49% / 32% / 13% |
  | 1800 and above | 12,558 | 27% / 19% / 11% | 27% / 15% / 5% | 28% / 16% / 6% |

- **Not tested:** whether k differs by rating band among near-equal players (too few games in each band). The ratings
  that choose the near-equal games were fitted on the same games, a weaker leak than a rating term. Request 09's bot
  games, between players of known strength, can check both.

### Three measures of a turn's loss on the archive: the practical chance, KaTrain's points, the lead in spreads (2026-10-12)

Part 1 of request 07 at 1,024 visits, every turn of the games that were not abandoned (40,054 turns), by the rating
of the player who made the turn. The practical chance: σ(0.99 · lead / spread) lost, with chess.com's bands. KaTrain's
points: the lead lost, with KaTrain's Go bands times 12 (36, 72, 144 points from Inaccuracy). The lead in spreads: lead
/ spread lost, the practical chance's input before its curve, with the bands that equal chess.com's in an even game
(0.2, 0.4, 0.8). Scratch scripts, not committed.

| Measure, its own bands | Inaccuracy or worse / Mistake or worse / Blunder, every turn | Mistake or worse, 1800 and above |
|---|---|---|
| Practical chance | 43% / 28% / 12% | 15% |
| KaTrain's points | 68% / 53% / 32% | 37% |
| Lead in spreads | 59% / 41% / 20% | 25% |

With KaTrain's bands, 64% of the turns in edges 1 to 40 are Mistake or worse: the lead swings most early, where the
engine's lead is least sure. At equal shares (each measure's bands set where it flags 43%, 28% and 12% of turns):

| Measure | Its bands | Mistake or worse: below 1600 / 1600 to 1800 / 1800 and above | Weakest to strongest | Mistakes in decided games | Mistake or worse by stage: edges 1 to 40 / 41 to 80 / 81 to 120 |
|---|---|---|---|---|---|
| Practical chance | 0.051, 0.101, 0.205 | 37% / 28% / 15% | 2.49 | 24% | 39% / 23% / 12% |
| KaTrain's points | 101, 161, 286 points | 38% / 25% / 17% | 2.26 | 48% | 36% / 24% / 16% |
| Lead in spreads | 0.38, 0.61, 1.12 | 38% / 27% / 15% | 2.46 | 44% | 30% / 27% / 26% |

- Decided games (the engine under 5% or over 95% at the turn's start) are 57% of all turns.
- Each measure flags 1% of the turns played as the engine plays, before the rule for Best.
- The player with the smaller mean loss won 94% to 96% of the games by every measure: the loser loses more by
  definition, so this does not tell the measures apart.
- **Reading:** the lead in spreads separates weak from strong players as well as the practical chance, and keeps
  counting in decided games, as points do. Raw points separate them least: a point weighs differently at each stage and
  spread. Which share of flags belongs to decided games is a choice, not a measurement.

### The lead fitted to human games: the practical lead (2026-10-12)

The final margin that people reach from the engine's lead, by stage, on part 1's 387 games that ended on the score
(their final scores are the game's end). At the game's last searched position the engine's lead and the final margin
agree: median difference −0.2 points, 80% of games within −15 to +4. Between near-equal players (ratings within 150),
with a scatter that outliers do not move (1.4826 × the median absolute
  residual):

| Edges left | Final margin per point of the engine's lead | Intercept | People's scatter | The engine's spread |
|---|---|---|---|---|
| 111 to 120 | 2.12 | −101 | 505 | 314 |
| 81 to 90 | 1.52 | −88 | 440 | 234 |
| 61 to 70 | 1.39 | −51 | 362 | 191 |
| 41 to 50 | 1.15 | −41 | 236 | 194 |
| 21 to 30 | 1.02 | −32 | 151 | 179 |
| 1 to 10 | 0.98 | −24 | 51 | 112 |

- **Early leads grow in people's games:** a point of the engine's lead in the first 10 edges ends as about 2 points of
  margin between near-equal players (about 4 over every game, where the stronger player also gets ahead early). From
  40 edges left the engine's lead is what people reach.
- **The side to move falls short** by 24 to 101 points: the turn-start effect of "The win curve's flat middle".
- **People's margins scatter about twice the engine's spread** in the middle game, and less than it near the end.

**As a label** (scratch script, not committed): the final points people lose in a turn (slope × the lead lost),
against people's scatter at the turn's start, beside the three measures of "Three measures of a turn's loss". With
bands that equal chess.com's in an even game (0.125, 0.25, 0.5 of a scatter): 73% / 59% / 38% of turns at Inaccuracy
or worse, Mistake or worse, Blunder. At equal shares (bands 0.425, 0.665, 1.184): weakest to strongest players 2.15
(the practical chance 2.49), 53% of its Mistakes in decided games (24%), by stage 31% / 23% / 30% (39% / 23% / 12%).
Late in the game people's scatter is small, so a small loss of points is many scatters, though it cannot change who
wins. The practical chance asks of the same fitted lead whether the turn changes who wins: in a game won by any margin,
that is the question a label answers.

### Weaker versions of the engine in the archive's positions: four measures tested (2026-10-12)

Request 08's first look ([requests/08-archive-first-look.md](../requests/08-archive-first-look.md)): at each of the
79,200 positions of part 1's games that were not abandoned, the edge each mover chose, judged against the 512-visit
search's first choice. The movers: the raw network (the top prior, no search), the 32-visit search's first choice, and
the people who played, by the mover's own rating. Every edge but a pass. An engine's edge is valued within the 512
search, from that edge's candidate (left out where the search did not visit it: 493 of the raw network's). A person's
edge too, where the search visited it, else from the next position as labels do: 23% of the edges of people at 1800
and above, 37% from 1600 to 1800, 52% below 1600. Edges, not turns. Each measure has its own bands: chess.com's in win
chance (0.05, 0.10, 0.20 from Inaccuracy), KaTrain's Go bands times 12 in points (36, 72, 144), and the even-game
equivalents in spreads (0.2, 0.4, 0.8). The practical chance takes the position's spread for every candidate: the
first look has no candidate's own. Scratch script, not committed.

| Measure | Mover | Inaccuracy or worse | Mistake or worse | Blunder | Of its Mistakes: in decided positions / in edges 1 to 40 |
|---|---|---|---|---|---|
| The engine's win chance | 32-visit search | 8.1% | 3.1% | 0.6% | 3% / 64% |
| | Raw network | 14.6% | 8.1% | 2.7% | 5% / 70% |
| | People, 1800 and above | 19.7% | 12.3% | 5.5% | 9% / 70% |
| | People, below 1600 | 33.5% | 24.6% | 12.1% | 8% / 76% |
| Practical chance | 32-visit search | 4.6% | 0.9% | 0.1% | 29% / 37% |
| | Raw network | 11.4% | 3.4% | 0.6% | 25% / 51% |
| | People, 1800 and above | 17.6% | 7.5% | 2.0% | 28% / 51% |
| | People, below 1600 | 33.8% | 15.0% | 3.8% | 23% / 60% |
| KaTrain's points | 32-visit search | 16.3% | 6.2% | 1.5% | 66% / 42% |
| | Raw network | 26.2% | 12.8% | 3.9% | 54% / 52% |
| | People, 1800 and above | 39.9% | 22.9% | 8.8% | 57% / 49% |
| | People, below 1600 | 60.6% | 39.8% | 16.5% | 51% / 57% |
| Lead in spreads | 32-visit search | 11.8% | 3.0% | 0.5% | 73% / 20% |
| | Raw network | 21.5% | 7.5% | 1.7% | 59% / 33% |
| | People, 1800 and above | 31.4% | 14.9% | 4.7% | 58% / 34% |
| | People, below 1600 | 51.7% | 26.4% | 8.2% | 50% / 45% |

(People from 1600 to 1800 lie between the two bands shown, in every measure.)

- **Every measure orders the movers the same way:** the 32-visit search, the raw network, people from strong to weak.
- **Where they flag differs.** The engine's win chance puts two thirds or more of its Mistakes in the first 40 edges,
  and almost none in decided positions (the engine under 5% or over 95%), where it saturates. KaTrain's points and
  the lead in spreads put half or more in decided positions, and so does the 32-visit search's own: 66% and 73% of
  its Mistakes. There, the search of 32 visits gives away points that the search of 512 keeps, in positions whose
  result does not change. The practical chance flags the 32-visit search least (0.9% of its edges at Mistake or
  worse), and spreads every mover's Mistakes between the opening and later play, a quarter of them in decided
  positions.
- Decided positions are more than half of the archive's positions (57% of its turns).

### The released engine: module 85c2adb and newer networks (2026-10-12)

- **Request 03 done:** the engine's builds are released in `enclosure-engine`, a public repository that holds only
  the releases. The site pins `wasm-v2-engine-85c2adb`: the module (protocol 0.3), `b10c128-s66625408-d13350730`,
  `b15c192-s66999040-d13350730`, and the module's notices.
- **Stronger than the snapshots the site used,** at 512 visits over 64 games each (the engine repository's
  measurement): +220 Elo for the small network, +270 for the large one. The new small network beats the old large one
  by about 80 Elo, at a third of the cost per visit.
- **The old module refuses the new networks.** The new module loads both the new and the old ones.
- **Not measured here yet:** the speed and the memory of a worker on the new networks. Their sizes are the same, so
  they should not change.
- **What can move:** every measurement in this log used `b10c128-s46923648`: the human win curve (k about 0.99), the
  label agreement, and requests 07 to 10. The new network is more certain (46 of 48 opening visits on one edge, where
  the old one spread them over four). The engine repository can analyse the archive again on it (its part 1: about
  2.4 hours).

### The label rules on games of known strength (2026-10-12)

`scripts/measure/label-bench.mjs` on requests 09 and 10 and on part 1 of request 07 (the archive's human games, without
the abandoned ones). Each rule judges a turn as the site does: the mover's chance at the turn's start against the
chance after its last edge, from the root of a search of 512 visits, by the network these files were read with
(`b10c128-s46923648`). A turn played as the engine's first line is Best. The bot games' first four edges were drawn at
random, so their turns 1 to 3 are left out. The rules, all with chess.com's bands (0.02, 0.05, 0.10, 0.20):

- **Engine:** the engine's own win chance.
- **Engine and points:** the same, and the worse with KaTrain's point bands times 12 (18, 36, 72, 144): the labels
  before 2026-10-12.
- **Practical:** σ(0.99 · lead / scoreStdev), the labels since 2026-10-12.

Mistake or worse, per 100 of a player's turns:

| Players | Engine | Engine and points | Practical |
|---|---|---|---|
| The site's network at 16 visits (ladder, rated 744) | 9.8 | 15.4 | 4.7 |
| At 128 visits (1,243) | 6.1 | 7.5 | 1.9 |
| At 1,024 visits (1,547) | 2.9 | 3.6 | 1.1 |
| The gauntlet's weakest, about 2,050 (three players) | 17.5 to 23.0 | 30.0 to 39.0 | 12.3 to 15.9 |
| The gauntlet's strongest, about 2,970 (three players) | 6.4 to 8.5 | 7.0 to 10.4 | 2.0 to 3.0 |
| People under 1600 | 40.6 | 70.2 | 37.2 |
| People 1600 to 1800 | 34.5 | 57.4 | 27.9 |
| People 1800 and above | 19.4 | 38.5 | 14.7 |

Blunders, people under 1600 / 1600 to 1800 / 1800 and above: engine 30.2 / 23.0 / 11.2, practical 17.6 / 11.4 / 5.3.

- **Every rule flags stronger play less.** The correlation of a player's rate of Mistake or worse with the rating:
  ladder −0.98 (engine), −0.99 (engine and points), −0.98 (practical). Gauntlet −0.91, −0.93, −0.96. People −0.97,
  −0.99, −1.00.
- **Where the Mistakes and Blunders fall** (the turns' own shares: ladder and gauntlet 32% in edges to 39 and 48% in
  decided positions, the engine's chance at the turn's start over 0.95 or under 0.05. People 47% and 56%):

  | Rule | Edges to 39: ladder / gauntlet / people | Decided: ladder / gauntlet / people |
  |---|---|---|
  | Engine | 54% / 62% / 73% | 0.8% / 2.4% / 13% |
  | Engine and points | 51% / 54% / 55% | 16% / 20% / 46% |
  | Practical | 34% / 48% / 64% | 20% / 16% / 23% |

- **The engine's own chance** flags early play and almost nothing once the engine holds the game decided: a turn's
  loss is what it costs the result, and the engine's chance saturates. The point bands add the decided positions back,
  and fall hard on some bots' play (the two gauntlet bots of other lines, `gnn:net1` and `iv:v1`, at 30 to 39 Mistakes
  per 100 turns). The practical chance spreads the flags over the game.
- The player with the higher mean accuracy won 93% to 100% of the games by every rule, and the accuracy gap follows the
  rating gap at r = 0.39 to 0.42 (bots) and 0.64 to 0.68 (people): the loser loses more by definition, so neither
  tells the rules apart.
- These files were read with the network that the site shipped before 2026-10-12. The released network is more certain
  (decisions/engine.md, "The released engine"), which steepens the engine's own chance.

### KaTrain's complexity on the archive (2026-10-12)

`scripts/measure/complexity-check.mjs` on request 08's first look at part 1 of the archive: 911 games without the
abandoned ones, 76,615 played edges, each position searched to 512 visits by the network `b10c128-s46923648`.
KaTrain's complexity (`katrain/core/ai.py`, `game_report`): the mean loss of the searched candidates, each weighed by
the network's prior, from the root's value, for the mover. Measured in Enclosure's points (the lead) and in the
engine's win chance. A played edge's loss: the mover's win chance before it less after it, each at 512 visits.

- **In points, KaTrain's cap saturates.** Percentiles 10, 25, 50, 75, 90 and 99: 5.5, 10, 21, 42, 80 and 261 points.
  KaTrain caps the complexity at 1 Go point. Times 12, the scale of KaTrain's bands used here before, 70% of the
  positions reach the cap.
- **In win chance:** 0.000, 0.000, 0.006, 0.041, 0.094 and 0.266. Near 0 in a decided game, where no edge changes the
  result.

Played edges that lost 0.10 or more (Mistake or worse), by tenth of the positions ordered by complexity in win chance:

| Tenth | Complexity up to | All | Under 1600 | 1600 to 1800 | 1800 and above |
|---|---|---|---|---|---|
| 1 to 4 | 0.001 | 0% | 0% | 0% | 0% |
| 5 | 0.006 | 2% | 3% | 2% | 1% |
| 6 | 0.016 | 12% | 17% | 12% | 7% |
| 7 | 0.033 | 23% | 30% | 24% | 12% |
| 8 | 0.054 | 36% | 49% | 35% | 19% |
| 9 | 0.094 | 48% | 60% | 48% | 32% |
| 10 | 0.910 | 62% | 74% | 64% | 44% |

- By complexity in points, the same rate rises less: from 9% in the first tenth to 32% in the last.
- In every tenth, the players chose the engine's first choice 11% to 16% of the time: the complexity does not tell when
  they find it. Guid and Bratko's changes of choice do ("Guid and Bratko's complexity on the archive").

A player's accuracy in a game: Lichess's accuracy of each edge (`AccuracyPercent.scala`, on the edge's loss in win%),
averaged. Its correlation with the player's rating, over 1,774 players' games of 10 edges or more. KaTrain's weight
for a move is max(0.05, min(1, max(complexity, points lost / 4))), with the complexity in Go points. Carried to win
chance here: max(0.05, min(1, max(complexity / F, loss / 0.20))), so a move weighs in full at a complexity F or at a
Blunder's loss.

| Weights | Correlation with the rating | Mean accuracy: under 1600 / 1600 to 1800 / 1800 and above |
|---|---|---|
| None (a plain mean) | 0.43 | 79.7 / 84.0 / 90.1 |
| KaTrain's, F = 0.02 | 0.63 | 66.1 / 73.1 / 82.3 |
| KaTrain's, F = 0.05 | 0.63 | 62.5 / 69.9 / 80.1 |
| KaTrain's, F = 0.10 | 0.63 | 59.2 / 66.6 / 77.9 |
| KaTrain's, F = 0.20 | 0.60 | 56.1 / 63.0 / 74.8 |
| The complexity alone, F = 0.10 | 0.58 | 63.2 / 70.0 / 80.3 |
| The loss alone | 0.50 | 52.9 / 58.0 / 68.7 |

- **The weights make a game's accuracy follow the player's strength better:** 0.63 against 0.43. Most of the gain
  comes from the complexity. F barely matters from 0.02 to 0.10.
- **Not tested:** turns (these are edges, and the site judges turns by default), the network the site ships now, and a
  second sample. The complexity and the loss come from the same search. The players are mostly beginners of a young
  game.

### The GPU in the review (2026-10-12)

- **What:** the review with the GPU module of release `wasm-v2-engine-06534ee` (request 06, design 15). One GPU
  worker with 16 searches joins the CPU workers. The first-use test compares the GPU worker's visits a second with one
  CPU worker's, on the review's own work, once each searched for 20 seconds.
- **The machine:** AMD Ryzen 7 9800X3D (8 cores, 16 threads), RTX 5080, Edge 154, the production build on localhost,
  4 CPU workers. WSL used about 7 of the 16 threads for other work during every run, and the CPU was about 95% busy.
  So these numbers are lower bounds for this machine, not a visitor's speed.
- **The first-use test:**

  | Network | GPU worker, 16 searches | One CPU worker | Ratio |
  |---|---|---|---|
  | HedgeFund 0.1 Lite (b10c128) | 147 visits a second | 38 | 3.9 |
  | HedgeFund 0.1 (b15c192) | 92 | 12 | 7.7 |

  The engine repository measured 571 and 83 for Lite on the same GPU, with its training using the GPU and the CPU.
- **A review, with and without the GPU:** one game of 120 edges, Lite, the label pass alone (the sweep and the key
  moments came from the browser's store). At 700 visits with the GPU, 230 s. At 701 visits without it, 472 s. The GPU
  made the label pass 2.05 times as fast. The test predicts the same: 4 × 38 = 152 visits a second against
  152 + 147 = 299.
- **The order of the engines:** the first build sent the tasks that are not urgent to a GPU engine first. The key
  moments (9 searches of 1,024 visits) then ran in small batches on the GPU while the 4 CPU workers were idle. Each
  search on the GPU runs slower than on a CPU worker: 147 / 16 = 9 visits a second against 38. The GPU gains by the
  number of its searches. So every task now takes a free CPU worker first.
- **The download:** the GPU's first use downloads 16.5 MB with Lite and 34.3 MB with the larger network. The deploy
  stores the graphs and ONNX Runtime's WebAssembly compressed. The larger graph is in two parts, and the page joined
  them and checked the SHA-256.
- **Checked in Edge:** Auto's test and its stored result, the GPU kept on a reload, Off during a review (the GPU
  worker ends, and its searches run again on the CPU workers), and another network with its own test.
- **The GPU that Edge gives:** WebGPU in Edge gives the RTX 5080 for every power preference, "low-power" too, though
  Windows also lists the CPU's integrated AMD Radeon. So a page cannot choose the integrated GPU here. Windows'
  graphics setting for Edge can. The test's result is now kept for each GPU, by the vendor and architecture that
  WebGPU gives, so a change of GPU tests again.
- **A busy GPU:** the RTX 5080 was at 87% use for other work (263 W, 11.5 of 16 GB). The test gave 111 visits a
  second for the GPU worker and 29 for a CPU worker. Auto kept the GPU.
- **Auto turning the GPU off,** checked with a stored result made up to say the GPU is slower (20 against 29): Auto
  loaded no GPU files, and the line named the GPU and both speeds. With On, the GPU started. Back on Auto, it ended at
  once, and the review went on with the CPU workers. The decision at the end of a real test, where the GPU is slower,
  is not checked: no GPU here is slower than a worker.
- **A wrong count of the GPU, and its fix:** with the engine repository's training paused, Windows'
  graphics setting put Edge on the CPU's integrated AMD Radeon (WebGPU: "amd rdna-2"). Auto tested it and turned it
  off, but its line gave 2 visits a second. The meter counted the GPU's visits only from searches that ended, and a
  search of 707 visits took about three minutes on the Radeon. The meter now samples the GPU library's count of
  evaluations once a second, from its first batch on. The Radeon then gave 38 evaluations a second against 59 visits a
  second for a CPU worker (0.64 times), and the test ended about 35 seconds after the page opened. The RTX 5080's
  numbers above came from the first meter, so they are too low. A search there took 20 to 80 seconds.
- **The idle RTX 5080, with the first meter:** 138 against 54 for a CPU worker, with the CPU quiet.
- **The idle RTX 5080, with the fixed meter** (the training paused, the GPU at 0% and WSL idle before the run): 404
  evaluations a second against 62 visits a second for a CPU worker, 6.5 times. The engine repository measured 571
  visits a second with 16 searches. The label pass of the same game at 709 visits, with 4 CPU workers and the GPU,
  took about 110 seconds. That time is an estimate from the progress at 49 and 104 seconds: the page's timer slowed
  while the window was behind others, and it missed the end. Without the GPU, the test's speeds predict about 340
  seconds.
- **Not measured:** a laptop's integrated GPU and a phone.

### The release 632f2a0: graphs half as large (2026-10-12)

- **What:** the engine repository's release `wasm-v2-engine-632f2a0`: both modules at build 632f2a0 (protocol 0.3, no
  change to the protocol), graphs of 6.4 MB and 20.5 MB in place of 12.8 MB and 40.9 MB, with the same outputs, and
  the same network files. Its notes give a GPU module 10% to 20% faster (693 visits a second with 16 searches on an RTX
  5080, HedgeFund 0.1 Lite), and a CPU module that frees the network's bytes after it loads them.
- **Checked:** the two network files have the SHA-256s of the earlier release. The graphs have new folders, named by
  the build (`b10c128-...-graph-632f2a0`): browsers keep a file under `/engine/` for a year, so new bytes need a new
  path.
  No file of the build exceeds 24 MiB, so no file needs parts now.
- **The GPU's first download:** 13.7 MB with Lite and 26.5 MB with the larger network, from 16.5 MB and 34.3 MB. gzip
  now saves 9% of a graph (it saved a third of the FP32 graphs). The graphs stay compressed: 1.8 MB less for the
  larger network.
- **The first-use test, in Edge on the RTX 5080** while the training used it (78%, 278 W): with Lite, 324 evaluations
  a second against 38 visits a second for a CPU worker (8.5 times). With the larger network, 252 against 12 (21
  times). Auto kept the GPU for both.
- **The test's result is now kept for each build of the GPU module too,** so a new release tests again. A GPU that
  Auto turned off can be faster with a new build.
- **The stored reviews search again once,** as after every build: the results' keys name the CPU module's build.
- **The CPU workers now run the module through the release's library** (`createCpuEngine` in `gpu_engine.mjs`, which
  the engine repository's checks and its Node driver use). The site's own driver, `src/lib/engine/module.ts`, was a
  port of the engine's reference driver, and is gone. The library comes with the modules it drives, so a module that
  needs another import brings its driver with it. Each worker loads the library (15.7 KB). Checked in Edge: the
  review's rules, its search workers and the GPU worker start, and the review runs.

### The release fdfe5ad: protocol 0.4, the symmetric twins (2026-10-13)

- **What:** the engine repository's release `wasm-v2-engine-fdfe5ad`: both modules at build fdfe5ad, protocol 0.4.
  The networks, their graphs and `gpu_engine.mjs` are the same bytes as in `wasm-v2-engine-632f2a0`, so the site
  keeps their folders, which browsers keep for a year. `NOTICES.txt` now names both modules, and `LICENSE.txt` gives
  the engine's own terms (request 14), which the site now ships too (kind `terms`).
- **The change** (the engine repository's design 04, "Symmetric twins"): in a position that is its own image, as the
  start is under the mirror of row r to row 20 - r, KataGo searches one edge of each mirror pair and lists the other
  right after it, with the same values, its line and ownership mirrored, and `isSymmetryOf` naming the searched edge.
  Until 0.3 the protocol left the twins out: the site saw a twin as an edge with no search, and a search of the
  position after it used other symmetries of the network, which gave other values (the engine repository measured
  0.018 to 0.025 of win chance between twins' searches at 256 visits, against 0.001 between seeds).
- **What the site does with a twin** (`src/lib/review/model.ts`):
  - **Shows it,** with its edge's numbers, on the board with its edge's rank, and in the table in its edge's row,
    with a mirror mark (design 07, item 8). A candidate keeps `twinOf`, the searched edge. The ranks count distinct
    moves (`rankOf`). KaTrain shows KataGo's twins as candidates of their own, so this is a departure: at the start
    they spent half the table.
  - **Takes it for the same move:** the second choice that confirms a Great (`secondChoice`, `onlyEdge`) and the other
    candidate of a turn (`otherCandidate`) skip twins (`distinctCandidates`). A played edge that is the first
    choice's twin is Best, and can be Great, as the first choice (`sameMove`), and its note does not name the first
    choice as "best".
  - **Counts it as its own edge** in the meter and in the complexity: a twin is a legal edge of its own, with the
    searched edge's prior (KataGo's), near its own. The site counts the search's visits from `rootInfo`, never as a
    sum over the candidates, so no count repeats a twin's visits.
- **The labels' measurements stand:** positions that are their own image are the start and a few others along row
  10. The measurements under protocol 0.3 (the label budgets, the agreement) rest on the rest.
- **Checked:** every new file has the SHA-256 and the size that the engine repository gave, and the networks', graphs'
  and library's equal the pinned ones. `npm test` passes (63 checks, three new for twins), `npm run check` has no
  errors, the build succeeds. In Edge, on the local build: the review started on build fdfe5ad, with no protocol error.
  At the start, the candidates were A10-D9 and its twin A10-D11 with the same values (53.6%, Blue +13, 407 visits, in
  a search not yet done), then D10-G9 and D10-G11, and so on in pairs. The sample game's report gave the same counts
  as on build 632f2a0 (Great 2 and 2, Best 4 and 3, Excellent 3 and 4, Inaccuracy 1 and 1, Mistake 2 and 1, Blunder 1
  and 1), with its Greats confirmed. The GPU module ran: Auto's first-use test on the new build stored 295 evaluations
  a second against 35 visits a second for a CPU worker (283 on build 632f2a0).
- **The stored reviews search again once,** as after every build: the results' keys name the CPU module's build. The
  GPU's first-use test runs again for the new GPU module's build.

### A review's memory, and its engines released when idle (2026-10-13)

- **The report** (the engine repository's memory watcher): through an afternoon of reviews in Edge, Edge's commit
  charge rose from 14.9 GB to 20.1 GB, and fell to 7.0 GB after the reviews. At 16:28 Windows reached its commit
  limit (141.7 GB), and its WSL machine stopped the engine's training for 54 minutes.
- **Measured** in Edge on the owner's machine (16 logical cores, so 8 workers by default), with the GPU on Auto: each
  Edge process's commit charge every 15 seconds (Task Manager's "Commit size"), and, in a local build only, each
  worker's WebAssembly memory from its replies (`memoryBytes()`). A review of a 120-edge game:

  | Part | HedgeFund 0.1 Lite | HedgeFund 0.1 |
  |---|---|---|
  | A CPU worker | 87 MB loaded, 90 to 93 MB after the review | 243 MB, flat |
  | The rules worker | 14 MB | 14 MB |
  | The GPU worker's 16 engines | 12 to 19 MB each, about 0.3 GB | 12 to 15 MB each |
  | The page's JavaScript | 31 to 37 MB | |
  | The tab's renderer process | 1.29 to 1.36 GB | 2.6 to 2.75 GB |
  | The GPU process | 70 to 250 MB more | up to about 500 MB more |

- **No leak:** the renderer was flat from the review's start to its end (about 1.3 GB within 10 seconds of the start,
  then no trend). A change of network ended the old workers and GPU worker (2.64 GB to 0.88 GB on the way back to
  Lite), 8 workers to 4 freed 366 MB, and a closed tab freed its renderer whole (1.34 GB) and about 130 MB of the GPU
  process. No engine instance grew without limit, so the engine repository needs no request.
- **The cause:** a review tab kept its whole pool for as long as it stayed open, finished and idle too: 1.3 GB with
  Lite, 2.7 GB with HedgeFund 0.1, and the GPU process's share. Several review tabs left open through the afternoon
  come to the 10 GB above Edge's usual level, checks of the site in the browser among them. One tab open at the start
  of these measurements held 2.1 GB.
- **Decided:** a review ends its search workers and its GPU worker after a minute with no search (15 seconds in a
  hidden tab), and keeps the rules worker (`releaseWhenIdle`, `IDLE_RELEASE_MS`). The next search starts them again,
  at the size the settings ask, and the GPU's control starts the GPU again at the next backlog, with its stored test.
  The engine lab keeps its workers: it drives them itself.
- **Checked in Edge** (the tab was in the background, so the 15 seconds applied): the reloaded review released its
  engines within 22 seconds, its renderer from 874 MB to 165 MB. A step to a position that needed a deeper search
  started the 8 workers and the GPU worker again within about a second, and that search reached 1,024 visits about 5
  seconds later. Two cycles of start and release each came back to 140 to 165 MB. Not checked: the minute's delay in a
  tab in view, and a tab hidden for over 5 minutes, where Edge runs a page's timers once a minute, so a release can
  come up to a minute late.
- **What a budget can still take, not done:** fewer default workers or a smaller cache would lower a searching tab's
  1.3 GB (Lite) or 2.7 GB (HedgeFund 0.1). The help lines of the workers' setting and of the GPU's say that each uses
  more memory, and ask the player to mind it.
- **The GPU's share, measured alone** (the same review at Standard's depth, 8 workers, with the GPU Off, then On, a
  minute each, 2 to 3 samples in each state): with Lite, the tab's renderer 884 MiB against 1,316 (+432) and the GPU
  process +50 to 115 MiB; with HedgeFund 0.1, 2,189 against 2,729 (+540) and +200. So the GPU takes about 0.53 GiB
  with Lite and 0.74 GiB with HedgeFund 0.1, on this machine only.
- **The help lines give no number:** a worker's memory depends on the browser, and the GPU's share of the GPU process on
  the graphics card, its driver and the system (on a laptop's integrated GPU, the graphics memory is the system's). The
  workers' line gave "about 100 MB" (Lite) and "about 255 MB" (HedgeFund 0.1). Both lines now say that more memory is
  used, and ask the player to mind it.

### The release 27a7414: protocol 0.5, the position check, results kept by search (2026-10-14)

- **What:** the engine repository's release `wasm-v2-engine-27a7414`: both modules at build 27a7414, protocol 0.5
  (request 16). The networks, their graphs, `gpu_engine.mjs`, `NOTICES.txt` and `LICENSE.txt` are the same bytes as in
  `wasm-v2-engine-fdfe5ad`.
- **The change:** `describe` gives `check` for its position, and an analysis of a position that no game reaches gets
  an error with the reasons. The board editor uses them (design 21).
- **The same search** (request 17): `27a7414` searches as `fdfe5ad`. The site now keys stored results by the search,
  not by the build (`searchOf` in `src/lib/engine/client.ts`): the module reports it from protocol 0.6, and
  `engine.lock.json` gives it for the modules that do not (`search`). A review's mark, a review file and a share link
  name the CPU module by its SHA-256, so the lock also lists the earlier CPU modules of the same search
  (`sameSearchAs`). A review made with one of them counts as the site's engine's (`searchModules`, `sameSearch`).
- **What a player sees:** nothing. The results kept under `fdfe5ad` already have the search's name in their key, so a
  game reviewed before opens as a review done, not as a snapshot (design 20). Before request 17, every build searched
  the stored reviews again once.
- **Checks:** `npm run engine` fetched both modules, and their SHA-256 match the release's. `npm test` passes (87),
  `npm run check` has no errors. In Edge, on the local build: a game reviewed with `fdfe5ad` opened with
  `engine-27a7414`, with its labels and report from the stored results, and the position on screen searched. The GPU's
  first-use test runs again once: it is kept for each GPU module (design 15).

### The GPU after an idle release (2026-10-14)

- **The problem,** found by a code review, then checked in Edge on the local build: after the idle release, the next
  search starts the search workers again. While they load, no engine is free, so the pool reported a backlog, and the
  GPU worker started for that one search, with the memory that the release frees. The steps: a stored review,
  released in a hidden tab, then a position that needed a deeper search. The 4 workers and the GPU worker started
  again ("Loading the GPU's files…", then "In use").
- **The change** (design 15, decision 1): a backlog is more waiting tasks than the engines can take. None is free, and
  each search worker that still loads takes one (`backlogged` in `analysis/pool.ts`).
- **Checked in Edge** on the local build: the same steps started the 4 workers alone. The GPU stayed "Waiting", and
  the search reached 1,024 visits on the CPU workers. A change of network, with a label pass of 120 positions, still
  started the GPU ("Loading the GPU's files…", then "In use").

### The release 54486cd: protocol 0.6.1, a game's positions in one request (2026-10-14)

- **What:** the engine repository's release `wasm-v2-engine-54486cd`: both analysis modules at build 54486cd, protocol
  0.6.1. It brings `search` in the engine tag and in `query_version` (protocol 0.6, request 17), `describe_game`
  (0.6.1, request 18), and the practice bot's modules (request 15), which the site does not use yet. The networks,
  their graphs, `gpu_engine.mjs` and `LICENSE.txt` are the same bytes as before. `NOTICES.txt` is new.
- **The search is still `fdfe5ad`:** the stored results stay valid. `engine.lock.json` lists 27a7414's CPU module in
  `sameSearchAs`, so a review made with it counts as the site's engine's. The lock keeps `search` too, though the
  module now reports it: the review reads its stored results before the module answers (`warmCache`). So
  `scripts/fetch-engine.mjs` runs the CPU module in Node (`scripts/node-engine.mjs`) and refuses a lock whose
  `interface` or `search` is not the module's, for the CPU and the GPU module. A deploy then fails on a wrong lock.
  The GPU worker reports its module's version too: the site refuses a protocol it does not speak, and a GPU module of
  another search than the workers', whose results would mix two searches in the store.
- **The protocol's versions** (the engine repository's design 04, "Versioning"): before 1.0, a breaking change takes the
  next minor version, and a compatible one the next patch. The site takes 0.6.1 and every later 0.6.x
  (`speaksProtocol` in `src/lib/engine/protocol.ts`), not 0.6.0, which has no `describe_game`.
- **The change:** `EngineWorker.describeGame` (`src/lib/engine/client.ts`) asks for a game's positions in one
  `describe_game`, and each position carries the cut of the move into it. Before, `describeGame` asked one `describe`
  for each position, and found each cut by comparing the edges. The review's start, a branch's new moves, a line's
  steps and an import's check all use it. An import's check played the moves twice before: once for an illegal move's
  error, once for the cuts. `describe_game` gives the same error.
- **Checked:** request 18's checks (requests/18-describe-game.md): the fields equal `describe`'s on the archive's
  6,246 games, and the start is faster in Edge (30 to 46 ms against 112 to 127 ms for a game of 120 edges). `npm run
  engine` fetched the three new files, their SHA-256 equal to the release's. `npm test` passes (99), `npm run check`
  has no errors. In Edge on the local build: a stored review opened as done, and the Analysis board played two moves.

### The release 85f1792: the practice bot from a set-up start (2026-10-15)

- **What:** the engine repository's release `wasm-v2-engine-85f1792`, for requests 19 and 20: the practice bot's
  interface 0.1.1 (`enclosure-set-position`, and only its design's commands), in both practice modules, and the
  engine's simplify pass. Both analysis modules keep protocol 0.6.1 and the search `fdfe5ad`, with new bytes. The
  networks, the graphs, `NOTICES.txt` and `LICENSE.txt` are the same bytes, and the lock keeps their entries.
- **The search is still `fdfe5ad`:** the lock lists 54486cd's CPU module in `sameSearchAs`, so the stored reviews stay
  the site's engine's. `npm run engine` fetched every changed file with the lock's size and SHA-256, and the CPU module
  answered protocol 0.6.1 and search `fdfe5ad`, as the lock gives.
- **The practice bot's interface** in the lock is `practice-0.1.1`. Practice sends only the commands of the bot's
  design, which the module now enforces.
- **Checked:** requests/20, "Checked here". `npm test` passes (111), `npm run check` has no errors or warnings, and
  `npm run build` succeeds.

### The budget measurement's collector on the CPU module in Node (2026-10-16)

- **The problem:** `scripts/measure/budget-collect.mjs` did not run. It loaded the module through
  `src/lib/engine/module.ts`, which no longer exists. It also read a b10c128 network that the lock no longer pins
  (`b10c128-s46923648-d9407005`).
- **Kept, not removed:** the measurement is made again when the engine's search changes. Protocol 0.3 changed every
  value, and the collector ran again ("Label agreement against search budget, under protocol 0.3"). Design 05 names
  the script as its measurement, and request 07's lines have the shape of its output.
- **The change:** each worker gets its engine from `scripts/node-engine.mjs`, as the other scripts that run the
  engine in Node do. The network is the manifest's b10c128 (`b10c128-s66625408-d13350730` now), or the one that
  `--network` names. A new run measures that network, so its values can differ from the entries above.
- **Checked** (engine 85f1792): one ladder game, 120 positions, one search of 256 visits a position, read at 32, 64
  and 128 visits, 4 workers. Every position has a result and no error. `scripts/measure/budget-summary.mjs` read the
  output by edge and by turn. One game is too few for a result: the check shows only that the collector runs.

### The release 85f1792-terms2: the engine's outputs are not training data (2026-10-17)

- **What:** the engine repository's release `wasm-v2-engine-85f1792-terms2`, for request 21: the files of
  `wasm-v2-engine-85f1792` byte for byte, with a new `LICENSE.txt` (2,032 bytes) and a new manifest. The terms gain
  the section "The engine's outputs" and name the repository at its current address (the engine repository's commit
  `ef6e24e`, its design 21).
- **The change:** the lock's terms entry takes the new tag, and the new file's SHA-256 and size. Its id is now
  `engine-85f1792-terms2`, so the terms have a new path. The site serves `/engine/<id>/<file>` with a year's
  immutable cache (`static/_headers`), so under the old path a browser could keep the old terms. Nothing else in the
  lock changes. The notices page states the outputs section word for word, after the engine's paragraph.
- **Checked:** requests/21, "Checked here". `npm test` passes (128), `npm run check` has no errors or warnings, and
  `npm run build` succeeds.

### The network checked once for a page (2026-10-17)

- **Now:** the page fetches a network and checks its SHA-256 once (`checked` in `src/lib/engine/client.ts`, one
  promise for each URL, as `compile` keeps one for the module). It keeps the checked bytes as a Blob and posts the
  Blob to each worker that loads the network: the CPU workers, the GPU worker and the practice bot's worker. A worker
  only reads the bytes. A file whose SHA-256 is not the manifest's reaches no worker: the start fails, and the next
  start fetches the file again (`client.test.ts`). Before, each CPU worker and the GPU worker fetched the network and
  checked it, at each start, each change of network and each start after an idle release.
- **The paths, counted** in Playwright's Chromium 153 (headless), on two builds with a temporary log line in
  `fetchArtifact`: a review of the test fixture's game with 4 workers and the GPU on, through Chrome's software
  adapter (another job held the GPU), then the practice bot in each of its three forms. The network's fetches and
  checks:

  | Step | Before | After |
  |---|---|---|
  | The review's start (HedgeFund 0.1 Lite) | 5: the 4 CPU workers and the GPU worker | 1: the page |
  | A change to HedgeFund 0.1 | 5 | 1 |
  | The start after the idle release, the GPU off | 4: the 4 new CPU workers | 0 |
  | The practice bot's start, in each form | 1: the bot's worker | 1: the page |

  The GPU worker started and searched in both builds ("In use"). The bot's three forms each started and answered in
  both builds, and played their move. The start after the idle release was counted with the GPU off. With the GPU on,
  the software adapter searched too slowly for the release to come within 2 minutes. The GPU worker's start takes the
  same kept Blob (`checked`). After a change of network with the GPU on, a scripted start after the release started
  no worker, in both builds (beads `abscls-36u`).
- **The start, measured in pairs** on the same machine and browser: one fresh browser context a run, so a review
  with no stored results, 4 workers, the GPU off. Five pairs for each network, with the HTTP cache empty (cold) and
  with the engine's files fetched first (warm). The two runs of a pair follow each other, and their order alternates
  from pair to pair. The machine was loaded and its load changed: before each run, WSL's load average was 3.6 to 7.2
  and Windows' CPU 40% to 93%. Other sessions' jobs ran beside these runs, at 2 to 4 threads each. The mean load was
  the same for both builds (4.7, and 65% against 69%).
- **What load does not change** (every pair agrees, and each gain is larger than the spread inside a build):

  | Network, cache | Bytes checked a start | Fetches | Hashing's CPU time a start | Gain in each pair |
  |---|---|---|---|---|
  | Lite, cold | 26.0 MB, then 6.5 MB | 4, then 1 | 10.6 to 11.6 ms, then 2.6 ms | 8.0 to 9.0 ms |
  | Lite, warm | 26.0 MB, then 6.5 MB | 4, then 1 | 10.6 to 11.2 ms, then 2.6 to 2.7 ms | 8.0 to 8.6 ms |
  | HedgeFund 0.1, cold | 82.4 MB, then 20.6 MB | 4, then 1 | 33.9 to 35.3 ms, then 8.1 to 8.9 ms | 25.7 to 26.8 ms |
  | HedgeFund 0.1, warm | 82.4 MB, then 20.6 MB | 4, then 1 | 33.5 to 35.0 ms, then 8.1 to 8.3 ms | 25.3 to 26.8 ms |

  The CPU time is the thread time of Chrome's `DoDigest` trace events. With n workers the start checks the network n
  times before, and once after.
- **The start's time: no gain shown.** The time to the rules' answer (`review:rules`), to the network loaded in every
  worker, and to the first engine result changed in both directions from pair to pair, in all four cases. The first
  result's differences (after less before): Lite cold -460 to +303 ms, Lite warm -492 to +292 ms, HedgeFund 0.1
  cold -697 to +191 ms, warm -667 to +315 ms. Inside one build, the first result's range was 0.34 to 1.6 s. Before,
  the 4 workers checked the network at the same time, each for 2.6 to 3.0 ms (Lite) or 8.1 to 9.1 ms (HedgeFund
  0.1). So the start waited for about one check before as it does now, and its time can gain little where cores are
  free.
- **The HTTP cache:** the server counted the network's requests. HedgeFund 0.1 Lite came from the server once a cold
  start and not at all a warm one, in both builds. HedgeFund 0.1 (20.6 MB) came from the server for each fetch, warm
  too: 4 requests a start before, 1 after. These fresh browser contexts did not keep it in their cache.
- **What it costs:** the check now runs on the page's main thread, because Chrome runs a digest on the thread that
  asks for it: 2.6 ms for HedgeFund 0.1 Lite and 8.1 to 8.9 ms for HedgeFund 0.1, once for each network a page loads.
  Before, the main thread hashed nothing. The page keeps the checked file of each network that it loaded for as long
  as it is open: 6.5 MB and 20.6 MB (design 09).
- **Not changed:** the GPU worker still fetches, decompresses and checks ONNX Runtime's WebAssembly and the network's
  graph at each start, and so does the practice bot's GPU form. In the page, their decompression (about 47 MB) would
  run on the main thread. That is a separate decision (beads `abscls-6ab`). The network's download still starts
  after the first worker's module start, as before: an earlier start would share a first visit's bandwidth with the
  module, which the rules need first.
- **Not measured:** the GPU's start on a real GPU (another job held it), the GPU's start after an idle release, a
  typical laptop, and a browser with a normal profile and its disk cache.
- **Checked:** `npm test` passes (132), `npm run check` has no errors or warnings, `npm run build` succeeds, and the
  layout sweep passes in Chromium.

### The release d6786eba: HedgeFund 0.2 (2026-10-18)

- **What:** the engine repository's release `engine-d6786eba` (its tags now have the form `engine-COMMIT`): two new
  networks, HedgeFund 0.2 Lite (`b10c128-s89066368-d17827487`, data row 17.83M) and HedgeFund 0.2
  (`b15c192-s90436608-d18027147`, data row 18.03M), the highest gauntlet ratings of each size (the engine
  repository's `strength.md`, d6786eba). The engine repository played no release match for 0.x. The CPU module, the
  GPU module and `gpu_engine.mjs`, the practice modules, the evaluator and their JavaScript are at build d6786eba,
  protocol 0.6.1, with new bytes.
- **The search is still `fdfe5ad`:** the engine repository found the new modules' replies equal to 85f1792's on both
  0.1 networks (66 of 66 on the CPU, 20 of 20 on the GPU), and the new modules load 0.1 and 0.1 Lite and pass the
  graph check on their released graphs. The lock lists 85f1792's CPU module in `sameSearchAs`, so a mark, a review
  file or a share link of it is the site's engine's (design 20, item 7). The results stored with 0.1 stay valid.
- **The lock:** the modules, the libraries and the two 0.2 networks with their graphs
  (`<network>-graph-d6786eba`), each with the tag, asset, SHA-256 and size of the release's manifest. The 0.1
  networks and graphs keep their entries from `wasm-v2-engine-632f2a0`: the new release carries the same bytes.
  `NOTICES.txt` and `LICENSE.txt` have the lock's SHA-256, so their entries stay as they are.
- **The menus:** the engine settings and Practice offer HedgeFund 0.2 Lite, the default, and HedgeFund 0.2
  (`NETWORKS`). The site still ships the 0.1 networks, off the menus (`shipsNetwork`), so that a review file exported
  before, and a review that a partner site kept, open with their results. A game that keeps its own settings, a share
  link and a Practice game kept from an earlier visit load the network that they name. The settings kept in the
  browser and Practice's saved choice take the default in place of a 0.1 network. The review's settings panel names
  a game's own network when the Network setting does not offer it.
- **Google Analytics:** the events' `network` (`review_open`, `review_done`, `gpu_test`, `practice_start`,
  `practice_end`) and `setting_change`'s `setting_value` give the network's name ("HedgeFund 0.2 Lite"), as design
  17 says. Before, they gave the network's size alone (b10c128, b15c192), which cannot tell 0.1 Lite from 0.2 Lite.
  So b10c128 and b15c192 in earlier data are HedgeFund 0.1 Lite and HedgeFund 0.1.
- **A review stored with 0.1,** after the release:
  - **A game that keeps its own settings** (a review file, a share link, a partner site's kept review, design 13):
    it opens as it was left, with its own results and the site's engine. It is no snapshot, because the search did
    not change. The workers load its network, HedgeFund 0.1 Lite or 0.1, for the position on screen, and the game
    exports.
  - **A game reviewed with the browser's settings,** most games: the browser's settings take HedgeFund 0.2 Lite, but the
    game keeps the network and depth per move of its last review as its own, as a game from a review file does, because
    that review's network left the menus (`ownSettings`, design 09). It opens at once with its results, its branches and
    Evaluate quality, and it exports. Its review mark holds the two, so the game stores no settings. The panel's note
    names the earlier network. A network chosen in the Network setting gives the game the browser's settings and reviews
    it again. A first build reviewed such a game again with HedgeFund 0.2 Lite, from the start, and left the 0.1 results
    unread in the store: designs 09 and 20 did not cover a network that left the menus. The store keeps those results,
    because they are of the site's search and a network that it ships (design 20, item 8).
- **beads `abscls-36u`** (no start after an idle release that followed a change of network, the GPU on) stays open:
  this release does not change how the page changes the network, releases its idle engines or starts the GPU
  (`src/lib/analysis/session.svelte.ts`, `pool.ts`, `gpu.svelte.ts`). A browser whose settings named a 0.1 network
  starts on HedgeFund 0.2 Lite at the page's start, with no change of network in the page. But a game reviewed with
  0.1 now opens on it, and the player leaves it by a change of network in the page. That change becomes common, so
  the issue's check by hand (Edge, a real GPU) matters more.
- **Checked:** `npm run engine -- --deploy` fetched every file with the lock's size and SHA-256, and the CPU module
  answered protocol 0.6.1 and the search `fdfe5ad`. `npm test` passes (156), `npm run check` has no errors or
  warnings, `npm run build` succeeds, and the layout sweep passes in Chromium. In Playwright's Chromium (headless, no
  GPU, 2 workers) on that build:
  - a new game's review, with the defaults, loaded HedgeFund 0.2 Lite alone and showed its first results 1.5 s
    after the page opened.
  - Practice offered HedgeFund 0.2 Lite, chosen, and HedgeFund 0.2, and the bot played its first move with 0.2 Lite,
    build d6786eba.
  - the test fixture's review file (HedgeFund 0.1 Lite, 85f1792's module) opened with its results, 0.7 s after the
    page, at the step of the key moments: no snapshot and no dialog, the game kept its network and depth, and the
    workers loaded HedgeFund 0.1 Lite. The file holds results at 512 visits only, so the page then searched the key
    moments' 6 positions at 1,024 visits, in 38 s. Export was on. The panel's note named HedgeFund 0.1 Lite, with no
    network chosen in the Network setting.
  - the same game with its own settings removed, and the browser's settings on HedgeFund 0.1 Lite, as a game reviewed
    with the browser's settings: the browser's settings took HedgeFund 0.2 Lite, and the game kept HedgeFund 0.1 Lite
    and 512 visits from its mark. Its review showed 0.6 s after the page opened, with no progress line and no search
    of the review, as the same game showed with its file's settings. There was no snapshot, and the workers loaded
    HedgeFund 0.1 Lite. The panel's note named HedgeFund 0.1 Lite, with no network chosen in the Network setting. A
    branch from the engine's first candidate got its label from Evaluate quality ("Excellent") in 3 s.
  - HedgeFund 0.2 Lite chosen for that game: its review started again with HedgeFund 0.2 Lite, the browser's settings
    kept 0.2 Lite, and the game stored no settings. Opened again before that review ended, the game opened on
    HedgeFund 0.1 Lite with its results and the note, and searched no review.
  - a new game of 15 turns: its review loaded HedgeFund 0.2 Lite alone, and its mark named HedgeFund 0.2 Lite at 512
    visits when the review ended, 130 s after it started.

### The cost of the ownership in a whole review (2026-10-21)

The area maps (design 30) need the root's ownership from every search of the review (`includeOwnership`: 361 values,
kept in whole hundredths). Measured with `scripts/measure/review-ownership.mjs`: two builds of the same code, one
whose searches ask for no ownership (and keep the stored shape 5) and one that asks for it (shape 6), in 3 alternating
pairs. Each run reviews the test fixture's game (120 edges) from no stored result, in Playwright's Chromium, headless,
at 1,366 × 657, in a fresh context, with 2 search workers, the GPU off and the site's defaults (the Lite review,
HedgeFund 0.2 Lite). The job ran in `scripts/machine run` with 2 threads, while another job of 8 threads and the
archive's measurement of the maps (2 threads) ran.

| | Without ownership | With ownership |
|---|---|---|
| The review's time, to "Review done" | 358, 426, 350 s (median 358) | 368, 345, 349 s (median 349) |
| The browser's store, the analysis store as JSON | 746 kB, 249 results | 1,017 kB, 249 results |

- **Time:** no change that the pairs can show. The differences are +10, −81 and −2 s (median −2 s), with spreads of
  76 s and 23 s. In the engine, the ownership is the network's head that it computes anyway: the search keeps it in
  each node and averages it over the tree once for each reply.
- **Space:** 271 kB more for the game, 36% more: about 1.1 kB for each result (361 numbers from −100 to 100 as
  JSON). The share is the same in a review file, which holds the same results.
- **The candidates' ownership** (`includeMovesOwnership`) was not measured in a review: at the start, one reply of 100
  visits is 262 kB of JSON with it and 24 kB without it, in Node. The review does not ask for it (design 30).
- Not measured: the GPU (another job held it), and the engine's memory at the position on screen's deepest searches:
  each node keeps 361 more numbers.

### Cyanotype's engine pool at Hedge School's size (2026-11-07)

Cyanotype started 2 workers and kept them while the page was open. A worker of Stamp Duty's early build took about 7
seconds and 331 MB to start (the engine repository's abscls-qyms). The fix of that issue is in the release
engine-91ab0b7d, Cyanotype's lock.

`scripts/measure/pool-start.mjs` serves a site's build and opens its Analysis board in Playwright's Chromium,
headless, with the layout test's launch options (on the CPU). The window is 1,366 × 657 pixels, and each run has a
fresh context. Before the page's scripts, the script stores the engine's settings with the workers asked and the GPU
off. So the page starts its pool by its own code. The script notes each worker's replies. For the table, it waited
until the last search worker was ready and the position's search had given its first answer, then 3 seconds more.
Then it read the commit charge of its own browser's renderer processes. The script in the repository waits for the
search's second answer before the 3 seconds, and it also gives each answer's visits. The table's job ran in
`scripts/machine run` with 4 threads, while the engine repository's training (6 threads and the GPU) ran. The machine
has 16 logical cores. Three runs of each, the median and the range:

| | Cyanotype, 1 worker | Cyanotype, 8 workers | Hedge School, 1 worker | Hedge School, 8 workers |
|---|---|---|---|---|
| A search worker's module started | 109 ms (106 to 156) | 463 ms (44 to 585) | 133 ms (102 to 165) | 50 ms (48 to 53) |
| A search worker ready (its network loaded) | 238 ms (212 to 239) | 528 ms (170 to 654) | 295 ms (265 to 317) | 251 ms (241 to 256) |
| The last search worker ready | | 553 ms (173 to 695) | | 269 ms (249 to 363) |
| A search worker's memory | 56 MB | 56 MB | 87 MB | 87 MB |
| The rules worker's memory | 14 MB | 14 MB | 14 MB | 14 MB |
| The renderer processes | 178 MB (178 to 180) | 619 MB (615 to 623) | 265 MB (258 to 266) | 948 MB (932 to 954) |
| The position's search: its first answer | 2.10 s (1.98 to 2.30) | 2.14 s (2.05 to 2.18) | 0.46 s (0.43 to 0.50) | 0.44 s (0.44 to 0.58) |
| The position's search: its next answer | 2.06 s (2.05 to 2.12) | 2.04 s (1.94 to 2.11) | 0.41 s (0.38 to 0.45) | 0.40 s (0.36 to 0.49) |

- **The start:** a Cyanotype worker is ready in under 0.7 seconds and holds 56 MB, less than Hedge School's 87 MB. The
  start of 7 seconds and 331 MB is gone.
- **Decided:** Cyanotype's pool is Hedge School's. It starts half the processor's threads as workers, at most 8
  (`defaultPoolSize`), and the session ends its idle workers after a minute, or 15 seconds in a hidden tab
  (`releaseWhenIdle`). The review and the Analysis board no longer keep their workers.
- **A second job,** with the script in the repository and 2 threads. A job of 2 threads ran beside it, and the engine
  repository's training was paused until its last 12 seconds. Three runs of each again. With 1 worker, a search worker
  was ready after 216 ms on Cyanotype and 314 ms on Hedge School. The memory was the same: 56 MB and 87 MB a search
  worker, and renderers of 183 MB and 625 MB on Cyanotype, 242 MB and 934 MB on Hedge School. With 8 workers on 2
  threads, the start was slower: a search worker was ready after 2,214 ms on Cyanotype (177 to 2,300) and 1,185 ms on
  Hedge School (919 to 2,373). In the three slowest runs, the modules' start took 1.7 to 1.8 seconds of it: 8 modules
  start on 2 threads.
- **The position's search on the Analysis board:** its first answer comes about 2 seconds after the page asks, and
  each next answer about 2 seconds later. On Hedge School, each takes about 0.4 seconds. Eight workers do not change
  it, so it is the speed of the search, not a cost of the start. Each answer is a slice of 32 visits (`SLICE_VISITS`
  in `packages/analysis/src/analysis.svelte.ts`). In the second job, each answer had 32 visits, so a visit took 56 to
  69 ms on Cyanotype (the median 68 ms with 1 worker, 60 ms with 8) and 13 to 17 ms on Hedge School. This is the
  expected cost of Blueprints' network on the CPU. The network reads a board of 67 × 67 = 4,489 points, 12.4 times
  Enclosure's 19 × 19 = 361. The engine repository measured about 80 ms a visit for Blueprints' CPU module in headless
  Chromium 153: 8 visits in 642 ms with Stamp Duty 0.1, and 8 visits in 729 ms in the start check of engine-91ab0b7d
  ([`games/blueprints/docs/decisions/port.md`](https://github.com/abstractclass-org/engines/blob/main/games/blueprints/docs/decisions/port.md),
  "2026-10-26: the browser build with a test network, Stamp Duty 0.1 (abscls-r1k9)" and "2026-11-07: Stamp Duty 0.2
  is published with the GPU module and the threaded bot (abscls-wqdl.4)"). Runs of 1 worker outside
  `scripts/machine run`, while the machine was busy, gave answers about 3 seconds apart with the release
  engine-3ac5c2fc, and 2.6, 3.1 and 3.2 seconds apart with engine-91ab0b7d. Not measured: what the player sees of it.

### The GPU's first-use test when the GPU leaves the pool (2026-11-07)

- **The problem,** found on the CPU during Cyanotype's GPU-path checks (abscls-8tl1.64): `measureGpu`
  (`packages/engine/src/pool.ts`) said that its wait never resolves when the GPU leaves the pool first, but `dropGpu`
  kept the wait. The idle release drops the GPU during a first-use test ("The GPU in the review", design 15, item 4).
  The next backlog then starts the GPU and a second test (`packages/analysis/src/gpu.svelte.ts`, `start`). When the
  counts reach 20 s, both waits end: `start` goes on twice, keeps the test twice and sends the event `gpu_test` twice.
  A wait that Off or a lost GPU left behind can also end later, on the CPU workers' searches alone, when the GPU's
  20 s were counted before the drop. `start` then keeps the test, sends `gpu_test`, and shows "In use" with the
  setting Off.
- **The change:** `dropGpu` calls `SpeedMeter.abandon()`, which drops the waits: the test that waited never ends. The
  counts stay, so the next GPU's test goes on from them, as before. The dropped wait's memory is freed too.
- **Both sites:** Hedge School's pools released their idle workers before. Cyanotype's do too since "Cyanotype's
  engine pool at Hedge School's size", so the idle release during a test reaches both sites.
- **Checked:** `packages/engine/src/pool.test.ts`, "the GPU's first-use test: a GPU that left the pool ends no test,
  and the next GPU's test goes on from the counts". It drives the pool's `addGpu`, `measureGpu` and `dropGpu` with a
  fake clock. Without the call, both tests end (`["first", "second"]`). With it, only the second ends, on the two
  GPUs' 10 s together. The engine package's 19 tests pass.

### The engine step checks the lock's sizes and maxThreads against the release (2026-11-08)

- **The problem** (abscls-8tl1.62, from the review of abscls-8tl1.29): Cyanotype's `engine.lock.json` copies by hand
  the networks' sizes (`sizes`: board 67, policyChannels 6) and the CPU evaluator's `maxThreads` (128) from the
  manifest of release `engine-91ab0b7d`. The step checked each file's SHA-256 but not these. The GPU forms of the
  library compare the graph's outputs with the sizes, and give a message. The CPU form cannot
  (`cpu_evaluator.mjs`): a wrong size traps (`unreachable`) or plays another move with no message.
- **The change:** for a lock that gives `sizes` or a `maxThreads`, `packages/engine/src/fetch-engine.mjs` reads the
  `manifest.json` of each release that a network (kind `model` or `graph`) or a file with a `maxThreads` comes from.
  `checkLockAgainstRelease` (`packages/engine/src/lock-check.ts`) compares the numbers. It stops when a number
  differs, or when only one of the lock and the release gives it. Without its `sizes`, the CPU evaluator would take
  Enclosure's. The message names the field, the lock's value and the release's.
- **The release's fields,** in the real manifest of `engine-91ab0b7d` (4,708 bytes): `engine.sizes.board` (67) and
  `engine.sizes.policyChannels` (6) give the `sizes`. The entry of `assets` whose `file` is the evaluator's release
  asset (`blueprints-eval.wasm`, kind `practice-evaluator`) gives its `maxThreads` (128).
- **The lock does not pin the manifest.** A pinned manifest would be one more entry to copy by hand at each release.
  An entry left at the old release would check the new numbers against the old release's numbers. That is the error
  that the check is for. So the manifest must give the release's `tag`, and list each file that the lock takes from
  the release with the lock's SHA-256 and size. The step checks this before it reads the numbers. It keeps the
  manifest in the download cache by its tag (`releases/<tag>/manifest.json`), and uses the kept file only when it
  meets the same condition.
- **A file from this machine** (a source that is not a release) has no release's manifest. The step names it and does
  not check it. A deploy refuses such a file.
- **Hedge School:** its lock gives neither number, so its step reads no manifest. Its output and its `static/engine`
  are the same as before the change, byte for byte (22 files, their SHA-256 compared).
- **Checked:** `packages/engine/src/lock-check.test.ts` uses a fake manifest in the real manifest's shape, with no
  network. A match passes. A size or a `maxThreads` that differs stops the step with its message. A number that only
  the lock or only the release gives stops it too. A manifest with another tag stops the step before its numbers. So
  does a manifest that lists a file of the lock with another SHA-256 or size, or does not list it. The step does not
  look for a file from another release in the manifest. Cyanotype's step ran on four wrong copies of its lock: a
  board of 19, a `maxThreads` of 256, the evaluator's SHA-256 with one character changed, and no `sizes`. Each
  stopped with its message, before the step wrote `static/engine`.

### The release d6786eba-terms2: the terms name all nine files of the engine's own code (2026-11-08)

- **What:** the release `engine-d6786eba-terms2` of `enclosure-engine`, for request 29: the files of
  `engine-d6786eba` byte for byte, with a new `LICENSE.txt` (2,172 bytes) and a new manifest. The new file is the
  terms file of the engine repository's commit `35b75fb1`, byte for byte. Its list of the engine's own code names
  all nine files that the site takes from the release (requests/29, "The answer"). The rights are the same as before.
- **The change:** the lock's terms entry takes the new tag, and the new file's SHA-256 (`01cdf550...`) and size. Its
  id is now `engine-d6786eba-terms2`. So the terms have a new path, and a browser does not keep the old file under
  the year's immutable cache (`static/_headers`). Nothing else in the lock changes.
- **Checked:** requests/29, "Checked here".

### The engine measure on a visitor's device (2026-11-08)

- **What** (abscls-oi93, for abscls-eon and abscls-59x): one page in each site, `/lab/measure`, from
  `packages/measure`. It measures the review's speed for each pool size and the GPU against a CPU worker, on the
  visitor's own device, and gives the results as one plain-text block. Hedge School's page uses Enclosure's engine
  and Cyanotype's page uses Blueprints' engine. No page links to it, and it is noindex.
- **The positions:** a game's positions, each the moves up to it. Hedge School uses its sample game (v256 against
  v512, 120 positions). Cyanotype uses the review's test game (`apps/cyanotype/src/lib/review/fixtures/stamp-duty.txt`,
  Stamp Duty against itself, 120 positions). The workers take the positions in an order that spreads each first
  part over the whole game (the van der Corput order: 60, 30, 90, 15, …). A short measure then has early, middle and
  late positions. This matters most for Blueprints, where a late position has more legal placements.
- **The pool sizes:** each from 1 to 4 workers, then 6, 8, 12, 16, 24 and so on (each a half or a third more than the
  one before), up to the device's logical cores. The logical cores are always in, because the settings let a visitor
  choose any number up to them (`maxWorkers`), and so is the site's default pool on the device. A device of 16 logical
  cores measures 8 sizes. One size for each core would make the page's estimate on such a device 15 minutes for Hedge
  School and 26 for Cyanotype.
- **Each pool size:** new workers, so that no worker keeps the network's evaluations of a position from an earlier
  pool size. The page fetches and checks the module and the network once, before the first pool's start. Each worker
  starts the engine, loads the network and searches the first position at the sweep's 32 visits. The time to here is
  the pool's start. Then each worker searches the same positions in the same order, with the review's query for the
  label stage: the review's visits, the PV's visits, the ownership and the early slice at 256 visits. A worker starts
  a new search until 30 seconds pass, and each search goes to its end. The measure counts only whole searches,
  because Blueprints' check searches come at the end of a search.
- **The units:**
  - visits a second: each worker's visits over its time in its searches, and the sum of the workers
  - searches: the whole searches that the pool made
  - a review of the game, in minutes: positions × (32 + the review's visits) / the pool's visits a second
  - the pool's start, in seconds
  - the workers' memory, in MB: the sum of each worker's largest WebAssembly memory
  - the GPU part, as in "The GPU in the review": the GPU worker's evaluations a second (16 searches), one CPU
    worker's visits a second beside it, and their ratio
- **The GPU part** runs only where the browser can run the GPU module and WebGPU gives an adapter. It is design 15's
  first-use test (`EnginePool.measureGpu`, 20 seconds of each kind) with the site's default pool. It stops 150
  seconds after its start.
- **The estimate before Start:** 10 s + the pool sizes × (3 s + the warm-up + 30 s + one search) + 90 s for the GPU
  part. The site gives one search's time on a slow device: 20 s for Enclosure and 60 s for Blueprints.
- **The time left:** once a pool size has measured, the progress line gives the time left. It counts the steps not
  done in the same way, with one search as long as the last pool's workers took for it. The estimate before Start
  stays a guess: on the development machine, a worker searched Blueprints' 512 visits in 30 to 50 s, and Cyanotype's
  run took 2.9 minutes against its estimate of 7.
- **A hidden tab:** the page asks for the screen's wake lock. When the tab is hidden, the page stops the measure in
  progress, ends its workers and says so. "Run it again" runs the measures that did not end. The block names each
  stop with its time.
- **The block:**
  - the build: the site's commit, the engine module and its build, protocol and search, the GPU module and the network
  - the device: the logical cores, the memory and the power where the browser gives them, the browser and its version,
    the system, the user agent, the WebGPU adapter's information, and JSPI present or not
  - each measure with its unit, the tab's memory and the downloads
  - the run's time and the stops
- **The defaults that each page reads,** with no change to them: `defaultEngine()` of the site's
  `engineSettings.ts`. The network is the first of `NETWORKS`: HedgeFund 0.2 Lite (`b10c128-s89066368-d17827487`) on
  Hedge School, and the lock's network, Stamp Duty 0.2, on Cyanotype. The review's visits are `reviewVisits` of Lite:
  512. The default pool is `defaultPoolSize()`, half the logical cores, from 1 to 8. The GPU part's CPU pool has
  that size. The page does not read Auto's GPU setting or `DEEP_VISITS` (1,024), because it does not search the key
  moments. Cyanotype's page uses release `engine-91ab0b7d` (protocol 0.7.1), and Hedge School's page uses
  `engine-d6786eba`.
- **The tab's memory:** `performance.measureUserAgentSpecificMemory()` gives the whole page's memory, but only in a
  cross-origin isolated page, and the sites are not. So the block gives the page's JavaScript heap where the browser
  gives it (Chromium's `performance.memory`), and the workers' WebAssembly memory.
- **The download:** the manifest's sizes for the CPU workers' files and for the GPU's. Resource Timing gives the bytes
  that the page itself transferred for the engine's files. A worker's own fetches are not in the page's timeline.
- **Headless Chromium on the development machine** (`apps/hedgeschool/scripts/measure/engine-measure.mjs`, with the
  layout test's launch options, off the GPU, a device of 4 logical cores, 30 seconds for each pool size). Other jobs
  ran on the machine at the same time.

  | Workers | Hedge School: visits a second, all workers | A review | Cyanotype: visits a second, all workers | A review |
  |---|---|---|---|---|
  | 1 | 76.2 | 14.3 min | 16.0 | 67.9 min |
  | 2 | 117 | 9.3 min | 23.9 | 45.5 min |
  | 3 | 184 | 5.9 min | 37.4 | 29.1 min |
  | 4 | 189 | 5.7 min | 41.9 | 26.0 min |

  - From Start to the end: 2.3 minutes for Hedge School (the page's estimate: 4) and 2.9 for Cyanotype (the
    estimate: 7). The page's load and its estimate took a few seconds more.
  - Each pool's start: 0.8 to 0.9 s for Hedge School, 1.9 to 3.1 s for Cyanotype. The workers' memory: about 94 MB a
    worker for Hedge School and 100 MB for Cyanotype.
  - The page's JavaScript heap: 13 MB and 10 MB. The download: 7.9 MB and 3.8 MB for the CPU workers, and 13.7 MB and
    10.0 MB more for the GPU.
  - A search of Blueprints at 512 visits took 30 to 50 seconds on one worker. So in 30 seconds each worker searched
    one or two positions, and Cyanotype's numbers come from the middle of the game (after 60 moves) only.
  - Two earlier runs met a reset of the GPU's driver, and its restart (`wsl --shutdown` and the GPU device restarted).
    Their times from Start to the end differed by 0.4 minutes at most. One worker of Hedge School gave 65.3 visits
    a second in the run whose first minute met the restart, against 76.2 here and 75.4 in a short run. The larger
    pools varied from run to run by up to a third (4 workers: 182, 252 and 189), with the other jobs' load.
- **On a phone or a laptop** (not measured): the page's estimate takes a slow device's search of 512 visits to take
  20 s for Enclosure and 60 s for Blueprints: 26 and 8.5 visits a second, from a third to two thirds of a worker's
  speed here. Each pool size adds 30 seconds and up to one search. The estimates, in minutes:

  | Logical cores | Pool sizes | Hedge School | With the GPU part | Cyanotype | With the GPU part |
  |---|---|---|---|---|---|
  | 4 | 1, 2, 3, 4 | 3.8 | 5.3 | 6.6 | 8.1 |
  | 8 | 1, 2, 3, 4, 6, 8 | 5.6 | 7.1 | 9.8 | 11.3 |
  | 16 | 1, 2, 3, 4, 6, 8, 12, 16 | 7.4 | 8.9 | 13.1 | 14.6 |

  The page rounds them up to whole minutes.
- **Checked:** the package's unit test of the block (`packages/measure/src/measure.test.ts`). The browser test
  `apps/hedgeschool/tests/engine-measure.spec.ts` runs each site's page from Start to its end at 2 logical cores and
  4 seconds for each pool size. It checks the pool sizes that the page gives before Start (1 and 2 workers), and that
  the copied block holds each measure. It also hides the tab during the measure of 2 workers, and "Run it again" ends
  the run. On a device of 16 logical cores, it checks the plan before Start: 1, 2, 3, 4, 6, 8, 12 and 16 workers. The
  GPU part did not run on the development machine: the test's Chromium runs off the GPU.

### The release c43233eb: protocol 0.6.2 and the weak walls (2026-11-09)

- **What:** the engine repository's release `engine-c43233eb` of `enclosure-engine`, for request 30 (beads
  abscls-0rls). Its modules answer protocol 0.6.2, so the CPU module gives the weak walls (`includeWeakWalls`, design
  30, "The weak walls"). The build is c43233eb, and the search stays `fdfe5ad`. The engine repository's record of the
  release, with its files' SHA-256 and its checks, is its games/enclosure/docs/decisions/build.md, "Release
  engine-c43233eb" (engines `a4f60627`).
- **The search is still `fdfe5ad`:** the engine repository found the new modules' replies equal to those of
  `engine-d6786eba` with each of the four networks (66 of 66 on the CPU, 20 of 20 on the GPU). The lock lists
  d6786eba's CPU module in `sameSearchAs`, so a mark, a review file or a share link of it is the site's engine's
  (design 20, item 7). A visitor's reviews and analyses stored with it stay valid, and the removal of earlier results
  keeps them: they are of the site's search, with networks that it ships.
- **The lock:** the five modules, `gpu_engine.mjs`, `practice_bot.mjs`, `cpu_evaluator.mjs` and
  `cpu_eval_worker.mjs` take the release, each with the tag, asset, SHA-256 and size of its manifest. The libraries'
  folder is now `engine-c43233eb-lib`. The CPU and GPU modules name `engine-protocol-0.6.2`, and the practice modules
  keep `practice-0.1.1`. The release carries the four networks, their graphs and `NOTICES.txt` with the bytes of the
  lock's entries, and its `LICENSE.txt` has the bytes of `engine-d6786eba-terms2`. So those entries stay as they are,
  and a browser keeps their cached files. The release's `settings.cfg` needs no entry: the module embeds the settings.
- **The GPU module refuses `includeWeakWalls`** with an error that names the field (the engine repository's
  games/enclosure/docs/design/19-webgpu-module.md, "No training-only outputs"). The page asks a CPU worker for the
  walls (the pool's `cpu` task), so the GPU module gets no such request.
- **Checked,** on the CPU only (Chromium off the GPU, no WebGPU flag). The GPU module did not run here.
  - `npm run engine` fetched every file with the lock's size and SHA-256. The CPU module answered protocol 0.6.2 and
    the search `fdfe5ad`. Every engine entry from `engine-c43233eb` matched the release's manifest, and the manifest
    lists each other entry of the lock with the same SHA-256.
  - `npm run check:all` passed every step: the site's 313 tests, with a new test of `earlierResults.test.ts`. The
    test takes the lock itself and a review of `engine-d6786eba`'s module with HedgeFund 0.2 Lite. The review's
    results, its variations' results, its added maps and a deeper result all stay. The results of another search
    go. The review's mark covers the site's review, with no review again. A review file or a share link of that
    module is of the site's search.
  - In Playwright's Chromium (headless, the layout test's launch options), the review fixture
    (`tests/fixtures/hedgefund-review.json`, a review by `engine-d6786eba`'s module) opened with its results in
    under 1 s: "Review done", no review snapshot. Opened again from its address, it opened the same way. After 40 edges,
    the weak walls showed four rings and the legend "Weak walls: bolder means weaker" (design 30, "Positions that
    show them").
  - The layout test's case "layout of the weak walls" now needs the rings, on the review and on the Analysis board,
    at the fixture's position after 40 edges. With the earlier engine it took the note "Weak walls: not in this
    engine" too.
- **The margin at 360 pixels:** the first run of the whole layout test with the new engine failed in that case. On
  the Analysis board the walls came before the area map, so "Map: waiting for the engine" (158 pixels) and the walls'
  legend (53 pixels, cut) showed side by side at 360 × 700. No earlier engine gave the walls, so no test saw the
  legend. Now the walls' legend shows only while no margin note shows. Under the pointer, the reading of a point on
  an edge takes the note's place, as the map's reading does. Design 30 says so in "The weak walls", item 4, and
  `marginNote` in `packages/review/src/ReviewView.svelte` does it. The layout case now also reports a note beside
  the walls' legend or reading, at every width.
- **The whole layout test** in Chromium, after that change: 216 passed and 5 skipped (the 5 cases of
  `analytics-ask.spec.ts`, which need a build with `VITE_GA_ID`). "Layout of the weak walls" passed in 1.2 minutes.

### The engine step retries a download that fails for a moment (2026-11-17)

The engine step downloaded each release file once. In one review, two of three runs of `npm run check:all` stopped
at Hedge School's engine step on a GitHub HTTP 504 for a release file. On 2026-11-17 a run stopped because the
download of a network ended before its end: Node's fetch gave `UND_ERR_RES_CONTENT_LENGTH_MISMATCH`. Since CI
downloads from two releases (Enclosure's and Blueprints' engines), such a failure stops a run more often. The Deploy
jobs of both sites run the step too, and a failed step deploys nothing.

- **The rule** (`packages/engine/src/download.ts`, design 03): a download tries again after 2, 5 and 15 seconds, so
  a file that never comes stops the step after 22 seconds of waits. Each retry prints a line with the file's id,
  its URL, the try ("try 1 of 4") and the cause. It retries when the server gives no answer (fetch throws: a reset,
  a timeout), an HTTP 5xx, 408 or 429, and a body that stops before its end. A 404 or any other status stops the
  step at once. A whole file whose SHA-256 is not the lock's stops it at once too.
- **A cut body and a wrong file:** Node's fetch counts a body's bytes against its `Content-Length`. A connection
  that closes before the last byte makes the read throw (`TypeError: terminated`, with the cause
  `UND_ERR_RES_CONTENT_LENGTH_MISMATCH`), and a reset during the body throws with the cause `UND_ERR_SOCKET`. Both
  are measured with a stub server in Node 26.13. So a body that reaches the SHA-256 check is whole, and a wrong
  SHA-256 means a wrong file: another try would give the same bytes.
- **Who runs the step,** and so takes the retry: `npm run check:all` (its `engine` and `cyanotype-engine` steps),
  the Tests workflow (check:all and its two `npm run engine -- --deploy` steps), the Deploy workflow (Hedge School's
  `npm run build:cloudflare` and Cyanotype's `npm run engine -- --deploy`), and the planning repository's
  `scripts/site-suite`, which runs check:all.
- **The test** (`packages/engine/src/download.test.ts`): a stub server that writes raw HTTP answers gives a 504, a
  cut body or a reset before the file, and the download gets the file on its second try after one wait of 2 s.
  Four failures stop it after the waits 2, 5 and 15 s. A 404 stops it after one request, with no wait. A whole body
  comes back after one request: the step checks its SHA-256 after the download, as before, and stops at once on a
  wrong one.
- **Node 24, which CI runs** (`.node-version`), behaves as Node 26.13 does. The test passes on Node 24.21.0 too. A
  chunked body that stops before its last chunk throws too (`Invalid EOF state` after `Connection: close`,
  `UND_ERR_SOCKET` without it). Only a body with neither a `Content-Length` nor chunks can stop early and look whole,
  and then the SHA-256 check stops the step. GitHub answers a release file with a 302 to
  `release-assets.githubusercontent.com`, which gives a `Content-Length`. Each try asks GitHub again, so it follows
  a new redirect.
- **No try waits for good:** Node's fetch (undici) stops a try that has no head after 300 s, or no byte of the body
  for 300 s (`headersTimeout` and `bodyTimeout`, read in the undici source that Node 24.21 and 26.13 hold). Both
  get another try. A server that holds a connection open with no answer stops the step after about 20 minutes:
  four tries of 300 s and 22 s of waits.

### A search worker that fails for good (2026-11-17)

- **The problem** (abscls-3q8i): since abscls-y27l, a worker's channel (`packages/engine/src/channel.ts`) keeps the
  worker's failure, such as a worker out of memory, and each later request on it fails at once. The pool
  (`packages/engine/src/pool.ts`) put the worker back with the free engines after its task failed. So each later task
  that the pool gave it failed too, and the review's searches failed one after another (the panel's "Engine error").
- **How the pool tells a dead worker:** by the channel's kept failure (`EngineWorker.failed`), not by the task's error.
  A search that fails on a live worker (an error reply, or an error that the worker caught) leaves the worker in the
  pool, and its task fails as before. A worker that ended by `terminate` has no failure.
- **The change:** when a task ends on a CPU worker that failed, the pool ends the worker and starts another in its
  place. The new worker loads the module and the network, which the page compiled and checked once (`compile` and
  `checked` in `client.ts`), so the start fetches nothing. The task that failed on the dead worker goes back in the
  queue at its priority, once. The next free engine takes it: the new worker, or another worker that comes free first.
  The promise of `run` settles with the last run, as for a stopped task. The review marks a search's failure only when
  the promise rejects, and each search clears its earlier mark when it starts. So a task that succeeds on its second
  run shows no "Engine error".
- **The limit:** a worker that the pool started in place of a failed one, and on which no task has ended yet, is not
  replaced when it fails in its turn. The pool drops it and goes on with fewer workers. A worker that fails as it
  loads is dropped too, as `resize` did before. So a worker that dies at each start makes one replacement and stops.
  A task that fails on its second run fails with the worker's failure, and the panel shows "Engine error".
- **No search worker left:** each task that no engine can take fails at once with the last worker's failure: a task
  for the CPU alone, or every task when the GPU is not in the pool. Before, such a task waited for good. The panel
  shows "Engine error" for each search that the player asks for. After the idle release (`IDLE_RELEASE_MS`), the next
  task starts the workers again, as new workers: each can get one replacement again. So a worker that dies at each
  start starts again at most once in each idle period, and only for a task.
- **The weak walls** asked for their search again at once when its task failed and their work had not run: the walls
  took such a task as one of the engine off. A task that fails because no search worker is left also fails before its
  work runs. So with no worker left, the walls asked again and failed again with no end, in microtasks, and the page
  froze. The walls now take each failure as a try, as the maps do (`packages/analysis/src/analysis.svelte.ts`,
  `askWalls`).
- **The GPU's own path** does not change: a GPU search that fails without an error reply drops the GPU from the pool,
  and its task runs again on the CPU workers (`gpuLost`). No CPU worker starts in place of a GPU slot.
- **Both sites** use this pool (`@abstractclass/engine`): Hedge School's review and Cyanotype's.
- **Checked:** `packages/engine/src/pool.test.ts`, with a fake worker that fails for good on a chosen message. A
  worker that fails at its first search after it loaded: the pool starts one new worker, the task runs once more on
  it, and the next two tasks go to it. A worker that fails at each start after it loaded: one new worker, the task
  fails with "the engine worker failed: Out of memory", and a later task fails at once and starts no worker. A new
  worker that fails as it loads: the pool drops it, and the waiting task fails. A search error on a live worker: no
  new worker, and the next task runs on the same worker. A GPU worker that fails: the GPU leaves the pool, the task
  runs again on a CPU worker, and no worker starts. The first three tests fail on the earlier pool. The GPU's path
  was checked with the fake worker only, not on a GPU.
- **Checked in the review** (`packages/analysis/src/analysis.test.ts`, with a test pool that runs a task again as
  this pool does): a search whose first run fails on a dead worker and whose second run ends leaves no failure in the
  panel. A search whose two runs fail shows the worker's failure. Neither leaves a promise that rejects with no
  handler, which the error reports would send as a report of its own (`capture_unhandled_rejections`): the end of a
  search's marks (`markRunning`) handles the rejection of its result's promise. The weak walls whose task fails before
  its work runs are asked for once. On the earlier walls code, the test counted 21 asks, and stopped them there.

### A search worker whose module a trap broke (2026-11-18)

- **The problem** (abscls-exbk): the pool replaces a CPU worker whose channel keeps a failure ("A search worker that
  fails for good"). A trap of the engine's module (a `WebAssembly.RuntimeError`, an abort) is not such a failure. The
  worker (`packages/engine/src/worker.ts`) catches the request's error and posts an error reply, and the pool keeps
  the worker. If the trap broke the module, each later task on that worker fails.
- **What the module does after a trap:** a later call on the same instance works. It does not fail, and it does not
  hang. Measured in Node (V8, the CPU only) with the CPU module of engine-d6786eba and the network
  b10c128-s89066368-d17827487, through `createCpuEngine`'s code with one hook in the clock import: a chosen clock read
  throws a `WebAssembly.RuntimeError`, which unwinds the module's frames as a trap does. Three traps: a real one (a
  buffer of 2 GB that the module cannot allocate aborts with "unreachable"), one in a search of 64 visits, and one in
  a search in slices, which then stays open in the module. After each one, `query_version`, three searches of 64
  visits and a search in slices of 400 visits gave the same replies as before the trap, in the same times. The
  measurement could not read the module's stack pointer, which the module does not export. The memory grew from
  91.5 MB to 100 MB after the trap in the search in slices.
- **The choice:** a trap does not break the module as a rule, and a trap that breaks it cannot be told from one that
  does not. So the pool does not end a worker at its first trap. A search worker fails for good when it threw on two
  requests in a row (`failsAfterErrors` of `WorkerChannel`, which the pool's `searchWorker` sets to 2). The channel
  then keeps a `WorkerFailed`, and the replace path of "A search worker that fails for good" takes the worker: the
  task that failed second runs once more on the new worker. The first task fails, as a search error does.
- **What does not count:** the engine's error reply (`EngineError`, such as a position that cannot occur) shows that
  the module answers. It starts the count again, as each reply does. So a search error on a live worker leaves the
  worker in the pool, also many in a row.
- **Only the pool's search workers** take the option. The CPU workers of the measure page's GPU test take it too, as
  that test runs its searches on a pool (`packages/measure/src/run.svelte.ts`, `measureGpu`). The test drops each
  search's error, so a replaced worker changes only its CPU speed for about a second. The rules worker, the practice
  bot (its fault "threw") and the other workers of the sites do not change.
- **The cost:** a position that makes the module trap each time fails its task. The first such task fails on its
  worker. Each later one ends its worker and runs once more on a new worker, which loads the module and the network
  again (about a second). It fails there too, and the new worker then holds one error. So each such task after the
  first starts one new worker. A task runs again once at most, and no worker starts once the tasks end.
- **Both sites** use this pool: Hedge School's review and Cyanotype's.
- **Checked:** `packages/engine/src/channel.test.ts`: a worker that threw on two requests in a row fails for good,
  and a reply between two errors starts the count again. A channel without the option never fails for its errors.
  `packages/engine/src/pool.test.ts`: a worker that traps once, then fails each call: its first task fails, the pool
  starts one new worker, and the second task runs again on it. The engine's error replies three times in a row, then
  errors that alternate with replies: no new worker. A position that traps on each worker: four tasks fail, each runs
  again once at most, and three workers start, one for each task after the first. On the earlier code, the first of
  these tests in each file fails, and so does the test of the position that traps on each worker.

### The engine step checks that the terms name each code file (2026-12-26)

- **Why:** the terms (`LICENSE.txt` of an engine release) keep a list of the files of the engine's own code. Hedge
  School's named 3 of the 9 that the site ships until the release `engine-d6786eba-terms2` (above), and no check
  compared the list with the lock. The engine repository keeps the list by hand, so a release can bring a new file that
  its list lacks (abscls-zma6).
- **The check:** `checkTermsNameCode` in `packages/engine/src/lock-check.ts` (design 03, "The engine's artifacts"). Each
  site's engine step runs it, so `check:all` and each site's deploy do too. It has no step of its own: the engine step
  has the lock and the terms' text at hand, and a new worktree has no terms file before that step.
- **A name counts only whole:** `enclosure-bot.wasm.gz` does not name `enclosure-bot.wasm`. A name that the terms break
  over two lines, or give by a pattern (`enclosure-*.wasm`), does not count either. The terms of the three games in the
  engine repository do neither, and its release script takes each asset's name from the game's metadata.
- **The locks on this day pass:** the terms name all 9 code files of Hedge School's lock, all 9 of Cyanotype's and all 8
  of Mistak's.
- **The earlier locks:** the check ran on the 15 versions of the three locks in Git's history under `apps/`. It passes
  11 and stops at 3, each with an incomplete list: two of Hedge School's (3 of 9 files named) and one of Cyanotype's (2
  of 4). The text of the terms of one version, Hedge School's first, was not at hand.
- **Not checked:** an engine release's own build. A release with an incomplete list still goes out, and the site's
  engine step stops when a lock takes it.
- **Checked:** `packages/engine/src/lock-check.test.ts`: terms that omit two files, a name inside a longer name, a lock
  with no terms, and a code file from this machine. Six deliberate breaks of the check each fail one of these tests or
  more. The engine step ran for each site with `--deploy`, from a full download cache. It also ran on copies of Mistak's
  lock: with terms that omit `tak-bot.wasm`, with no terms and with a terms file that is not there. It stopped at each.

### The engine measure takes the review's parts from their sources (2026-12-31)

- **What** (abscls-4zw0): the engine measure had its own copy of four things of the review. Each now has one source in
  `packages/analysis`, and a player sees no change.
- **The query of a search:** `searchQuery` in `query.ts` gives the visits, the lines' visits, the ownership and the
  slice. The review and the measure call it with the position and its komi. `earlySlice` gives the slice of the label
  stage, whose searches show a result at 256 visits too. `query.ts` is a module of its own, so that the measure's page
  loads nothing of the review for it. The fields are the same as before.
- **The GPU worker's start:** `startGpu` in `gpu.svelte.ts` starts the worker and compares its module's search with the
  pool's. It returns the error of another search and does not throw it. The review can then look at its setting first: a
  GPU that the setting turned off while it loaded ends with no error report. The caller makes the worker and ends it,
  because the measure must be able to end it during the load, when the tab is hidden.
- **The ratio:** `gpuRatio`, which the measure's results block had as a copy.
- **The adapter:** `adapterFacts` asks WebGPU for the adapter, and `gpuAdapterName` makes its name from those facts. The
  names are the same as before, because the key of a visitor's stored GPU test holds them.
- **The engine lab asks with the default options now.** It asked for "high-performance", and no document gave a reason.
  The lab, the review and the measure now name the same adapter.
- **ONNX Runtime does not ask with the default options.** Its WebGPU part asks for the high-performance adapter when the
  session names no preference (`webgpu_context.h` of its release 1.30.0), and the GPU worker's session names none. So
  on a computer with two GPUs the name on the page, which is also in the key of a stored test, can be another GPU's
  than the one that searches. This comes from reading the source. No computer with two such GPUs was measured, and the
  request for the name stays as it was, because another one can change the keys.
- **Checked:** `query.test.ts` and `gpu.test.ts`, with made-up adapters and workers. Each of 19 deliberate breaks of the
  shared parts fails one of these tests or more. No real GPU ran.

### The page asks WebGPU for the high-performance GPU (2026-12-31)

- **What** (abscls-kpndv): `adapterFacts` asks WebGPU for the adapter with `powerPreference: "high-performance"`, for
  the review, Practice's bots, the engine measure and the engine lab. ONNX Runtime 1.30.0 asks with the same preference
  in the GPU worker (the entry above). So on a computer with two GPUs, the page and the key of a stored test name the
  GPU that searches.
- **What browsers do with the preference,** from Chromium's and Dawn's source on this day and the WebGPU specification:
  - The specification calls it a hint. It can change which adapter the page gets, but not whether the page gets one.
  - Chrome on Windows ignores it: it gives the GPU that Chrome itself uses. It writes a warning in the page's console at
    each such request (`gpu.cc`, crbug.com/369219127).
  - Chrome on other systems: with no preference, a computer on battery gets the low-power GPU, and one on mains power
    the high-performance GPU (`webgpu_decoder_impl.cc`). So the two names could differ on battery only.
  - Chrome on Android has no exception in this source. A phone has one GPU, so its name stays.
- **The stored tests stay.** Where the name changes, the old test keeps its key, and the page takes a new test under the
  new name with the next searches. Nothing is deleted or moved. The setting (Auto, On or Off) is stored apart from the
  tests, so On and Off stay as they were.
- **A limit:** an old test under the low-power GPU's name can hold the other GPU's speed. It counts again only if the
  browser later gives the low-power GPU for this request too, for example when the other GPU is off, and only for the
  same build of the GPU module.
- **Checked:** `gpu.test.ts`, with made-up adapters. One case has two GPUs. No real GPU ran, and no computer with two
  GPUs was measured.
