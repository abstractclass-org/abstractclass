# Architecture

The repositories and their organization, the stack, hosting and the deploy, how the engine's artifacts arrive, the
public repository and the history rewrites.

### The repository starts (2026-10-09)

- **What:** a new repository for a website that helps people learn Enclosure. The engine and the bots stay in the
  engine repository ([enclosure-ai](https://github.com/seankao31/enclosure-ai)), read-only from here.
- **Decided at the start** ([design/02-static-site.md](../design/02-static-site.md)):
  - The site is static files. All analysis runs on the visitor's CPU. Hosting must cost little.
  - The engine arrives as versioned artifacts (a tagged WebAssembly build and a model). No engine or rules code is
    copied here, because the rules engine must match the site and the engine repository's tests guard that.
  - Parallelism by Web Workers: one module instance per worker, different positions per worker, no threads in the
    module.
  - Heavy work (puzzle mining, deep searches) runs offline on the GPU with the native engine and ships as JSON.
  - Decisions live where the thing decided lives. Documents link across the repositories by URL and path.
  - The engine interface is designed for analysis, in the manner of UCI and GTP. Constellation's and meaf.us's
    interfaces are references only. The engine repository designs the protocol and the move notation, and works on
    them now. This repository states only what the product needs, to avoid duplicate work.
- **The first design document** moved here from the engine repository
  ([design/01-analysis-tool.md](../design/01-analysis-tool.md)). Its links now point into the engine repository. Its
  statements about the engine that changed since it was written (the V2 score outputs, the WebAssembly module)
  were updated. A pointer in the engine repository is requested
  ([requests/01-design-pointer.md](../requests/01-design-pointer.md)).

### The stack (2026-10-09)

- **Decided** ([design/03-stack.md](../design/03-stack.md)): TypeScript, Svelte with SvelteKit built to static
  files, Vite, hosting on Cloudflare.
- **The engine's artifacts** are pinned by SHA-256 in `engine.lock.json`. Deploys take them from GitHub Releases of
  the engine repository. Development takes them from local paths in `../enclosure`, because the networks still train
  and a release for every checkpoint is too much ceremony. A deploy refuses a local source.
- **Requested:** releases of the builds that the site deploys
  ([requests/03-release-artifacts.md](../requests/03-release-artifacts.md)).

### Styles in Tailwind (2026-10-10)

- **Decided** ([design/03-stack.md](../design/03-stack.md)): the site's styles move from Svelte's scoped CSS to
  Tailwind CSS 4 utility classes. The reason is the maintainer's method of choice. No player sees a difference.
- **The colours:** Tailwind's own palette is cleared. The tokens in `src/app.css` are the only colours, so dark mode
  still follows them. Label colours stay plain tokens, set from the label in the markup.
- **Plain CSS stays** for the board's SVG styles, the review page's layout grid (design 06), and the tokens and base
  element styles. About 210 lines of CSS remain, from about 700.
- **Checked against the build before the change**, page by page: in Edge in dark mode at 1,380, 1,000 and 390 pixels,
  with the display menu, the tabs, a retry, a lesson and a puzzle, and in headless Edge in light mode at 1,440, 1,000
  and 390 pixels. A comparison of computed styles, element by element, found the causes. Text sizes snap to Tailwind's
  scale: 0.78 to 0.85em becomes `text-xs` (12 px), and 0.88 to 0.92em becomes `text-sm` (14 px). Spacing rounds to
  0.25rem.
- **Tailwind's reset changed three things, and the site restores them.** Links lost their underline: the base style
  in `app.css` underlines links again, and links that are not in running text use `no-underline`. Boxes measure their
  padding inside their width (`border-box`): the pages' `main` elements use `box-content`, so a `max-w-*` limit is the
  width of the content, as before. Table columns sized in em grew with the larger text: the candidates table's columns
  are in rem, at their old widths in pixels.
- **One small change on purpose:** the accuracy table's number columns are 4rem wide, from 4.5rem, so that the larger
  text does not make more labels wrap. Replaced the same day: both review tables now fit their content
  ([product.md](product.md), "The review's tables fit their content").
- **Not adopted:** a styled component library. A headless one (Bits UI) is a candidate for the tabs and the display
  menu, whose keyboard and focus handling is incomplete.

### Bits UI for the tabs and the display menu (2026-10-10)

- **Decided** ([design/03-stack.md](../design/03-stack.md)): Bits UI 2, a headless component library for Svelte 5
  (the base of shadcn-svelte), for components with keyboard and focus behaviour. The styles stay Tailwind classes.
- **The version:** 2.19.3, from 22 September 2026. The newest, 2.19.5, was a week old. It needs Svelte 5.33 or later
  (the site has 5.57) and `@internationalized/date`, which npm installs with it.
- **The review's tabs** (Highlights and Analysis, below 1,260 pixels) are `Tabs`: the tab roles, `aria-selected`, one
  tab in the tab order, and the arrow keys between the tabs. The review's own arrow keys, which step through the game,
  leave the tabs and the menu alone. With three columns there are no tabs, and the Analysis shows directly.
- **The display menu** is `Popover`: it opens above the gear, moves the focus into the menu and back to the gear, and
  closes on Escape or a click outside it. Bits UI gives the menu no role, so the site gives it `role="dialog"`, as the
  gear's `aria-haspopup` says.
- **The move list's moves are out of the Tab order** (`tabindex="-1"`), as on Lichess: the arrow keys step through
  the game. Before, the 120 moves of the sample game were Tab stops before the step controls and the gear. The review
  page now has 17 Tab stops: the site's header, the biggest mistakes, the step controls and the gear. A click still
  goes to a move.
- **Checked in Edge:** the roles and `aria-selected`. ArrowRight and ArrowLeft between the tabs (they wrap) while the
  game's position stays. The menu opens and closes with the gear, with Escape and with a click outside. In a visible
  window, Enter on the gear opens the menu with the focus on its first control, Tab moves within the menu, and Escape
  closes it with the focus back on the gear. In a hidden window (behind another) the focus does not move and an
  outside click acts seconds late: a hidden page runs no animation frames and slows its timers, and Bits UI moves the
  focus in an animation frame and handles an outside click after a timer.

### The repositories move to the organization abstractclass-org (2026-10-15)

- **What:** the GitHub organization `abstractclass-org` owns the three repositories now, with their names unchanged:
  `hedgeschool` (this site, private), `enclosure-ai` (the engine's source, private) and `enclosure-engine` (the
  engine's releases, public). Future engine releases go to `abstractclass-org/enclosure-engine`.
- **Changed here:** the local checkout's remote (`git@github.com:abstractclass-org/hedgeschool.git`), the repository
  in `engine.lock.json`, and the links and names in the documents still in force. GitHub redirects the old addresses,
  but nothing here relies on that. The dated entries of the decision logs keep the old addresses as history.
- **Checked:** `npm run engine` with an empty download cache took all 15 files from the new repository's releases, and
  each SHA-256 matched the lock. The module reports protocol 0.6.1 and the search `fdfe5ad`, as the lock gives.
- **The deploy moves to GitHub Actions** (`.github/workflows/deploy.yml`, hosting.md section 3). The Pages project lost
  its Git connection with the move, and Cloudflare cannot add one to an existing Pages project. A new project would
  need a move of the domain. So a workflow builds each push as Cloudflare's build did (`npm run build:cloudflare`) and
  uploads it into the same project with Wrangler (`wrangler pages deploy`, pinned to 4.144.0): `main` to production,
  another branch to a preview. The project keeps its settings in Cloudflare (the D1 binding, the compatibility date,
  the domain), so the repository has no Wrangler file. The build's variables are repository variables, and the
  workflow gives the previews no Google Analytics and no Web Analytics, as Pages did. The Cloudflare token is a
  repository secret, with the one permission to edit Pages.
- **Checked:**
  - A test branch first (`deploy-test`): its run passed. Cloudflare took the upload into the existing project, with
    the Function. Its preview had the commit's version, `noindex`, no Google Analytics, the engine's files with their
    SHA-256, the Function's answer 400 to a request that is not JSON (503 would mean no database), and the userscript
    with the preview's own address. In Edge, the analysis board's engine searched (160 of 1,024 visits, five
    candidates).
  - Then `dev`: its preview deployed, and the workflow **Tests** passed.
  - Then `main`: the live site serves `07689da`, with no `noindex`, the Google Analytics ID and the Web Analytics
    token in its code, the engine's module as `application/wasm` with its SHA-256, the Function's 400, the userscript
    with the live address, and 404 for an unknown address.

### One repository for the learning sites (2026-10-16)

- **What:** one repository for all the learning sites: `apps/hub`, `apps/hedgeschool`, `apps/<the next game>`, and
  shared code in `packages/`.
- **Decided** ([design/26-one-repository.md](../design/26-one-repository.md)): Hedge School moves whole into
  `apps/hedgeschool`, and nothing goes into `packages/` until two sites need it. The hub is a page of links with no
  analytics. The addresses stay, and this repository becomes the shared one.
- **How:** a map of `src/lib` by its imports, then a second model's review of the map against the code (Codex). The
  review corrected the map: splitting `review/model.ts`'s types would not make the review general, because the review
  builds in Enclosure's turns, sides and scoring.
- **Next:** the move. Feature work waits until it is done.

### The repositories get new names (2026-10-16)

- **What:** this repository, `abstractclass-org/hedgeschool`, is now `abstractclass-org/abstractclass`, the
  repository of the learning sites (design 26). Its local checkout is the folder `abstractclass-org\abstractclass`. The
  engine's source, `abstractclass-org/enclosure-ai`, is now `abstractclass-org/engines`, checked out beside it at
  `../engines`. The release repository `enclosure-engine` keeps its name, because each game gets a release repository
  of its own.
- **Not changed:** the Pages project `hedgeschool`, the address hedgeschool.abstractclass.org, the D1 databases, and
  the browser's storage keys and IndexedDB name (`learn-enclosure`), which hold the players' data. The deploy names the
  Pages project, not the repository, and the secret and the variables moved with the repository. `engine.lock.json`
  does not change.
- **Changed here:** the links and names in the documents still in force, and the engine checkout's path in the
  documents and in the scripts' usage notes. The dated entries of the decision logs keep the old names as history.
  GitHub redirects the old names while no other repository takes them, so no new repository gets the name
  `hedgeschool`.
- **Left:** the About and Notation pages call the engine "the enclosure-ai project". Their text waits for a choice of
  the public name ([open-items.md](open-items.md)).

### The site's repository is public (2026-10-17)

- **What:** `abstractclass-org/abstractclass` is public on GitHub. Before that, its history was rewritten to take out
  the machine's Tailscale name (`docs/decisions/commit-map.txt` maps the old hashes to the new ones). The repository
  has no licence file, so the site's terms apply to it: all rights reserved (design 11, item 10). The engine
  repository, `abstractclass-org/engines`, stays private.
- **What it changes:** the workflows' runs on GitHub's standard runners cost no Actions minutes. So the workflow
  **Tests** has a job on Windows too ("The layout sweep on Windows, in CI", in product.md).
- **Changed here:** hosting.md (the code's row, section 2, and the Actions minutes) and design 11 (item 5, the site's
  terms in item 10, and the alternatives). The dated entries of the decision logs keep "private" as history.
- **Left:** design 18 says that the `dev` preview's address stays private, and the /developers page tells a partner to
  ask for the test address. The public documents and workflows now give the previews' addresses, and each run of the
  workflow **Deploy** shows its deployment's address in its public log.

### The commit messages in Git's usual form (2026-10-17)

- **What:** the history was rewritten again with git filter-repo (abscls-igm). Each commit message now has a subject
  of at most 72 characters, a blank line and a body wrapped at 72 characters, as the rule "Commit messages" in the
  organization folder's CLAUDE.md says. Before, most messages were one line of up to 1,106 characters. The trees did
  not change, but every commit has a new hash.
- **Checked:** on a fresh clone, each of the 121 commits kept its tree, its author, its committer and their dates.
  Each new message keeps the ids, hashes, numbers and paths of the old one.
- **The maps:** `docs/decisions/commit-map.txt` gives the current hash for each hash of both rewrites. The engine
  repository, KataGame and the planning repository were rewritten in the same way (abscls-q97), and the commit map
  names their maps. The documents here cite the new hashes of all four repositories.
- **Names keep their old hashes:** the engine builds that the release tags `wasm-v2-engine-*` name, the search's
  names (fdfe5ad, 06534ee, 632f2a0 and 85c2adb), and the module builds 8195171 and 319a5c4. A visitor's browser
  keeps each analysis under its search's name. A new name would make the site delete those analyses as an earlier
  engine's.

### The previews' addresses are public (2026-10-17)

- **What:** the previews stay public, with no sign-in. Their addresses are public too: hosting.md gives them, and the
  public log of each run of the workflow **Deploy** gives its deployment's address.
- **Why:** a preview carries `noindex` (design 23, item 2), its build gets no secret (hosting.md, section 3), and it
  keeps its practice games in a database of its own (design 25, item 7). The other choice was Pages' Preview access
  (Cloudflare Access): a partner, and each device that opens a preview, would then sign in first.
- **Changed here:** design 18, "A partner's test", no longer says that the `dev` preview's address stays private. A
  partner still gets the address of one `partner_test` deployment, because only that build takes a partner's local
  pages. The /developers page and design 23 stay as they are: neither calls the previews private.
- **It closes** the "Left" note of the entry "The site's repository is public".

### Hedge School moves into apps/hedgeschool (2026-10-17)

- **What:** design 26, items 1 and 2 (abscls-zng). Hedge School's files moved into `apps/hedgeschool` with `git mv`,
  in a commit of renames only (10325ec), so that Git follows each file's history: `src/`, `functions/`, `migrations/`,
  `scripts/`, `static/`, `tests/`, `engine.lock.json` and the site's configuration (`package.json`, `vite.config.ts`,
  `playwright.config.ts`, `tsconfig.json`). The documents, `.github/`, `.gitattributes` and `.gitignore` stay at the
  root.
- **One npm workspace:** the root's `package.json` (the package `abstractclass`, private) names the workspaces
  `apps/*`. npm made the root's `package-lock.json` from the earlier one (`npm install --package-lock-only`). Its 149
  entries of packages are the same as before, each with its version, address and integrity. Only the root's entry
  changed, and npm added the workspace's two entries (`apps/hedgeschool` and its link in `node_modules`).
- **The choices:**
  - `.npmrc` (`engine-strict`) and `.node-version` stay at the root. npm reads `.npmrc` at the workspace's root, also
    for a command in `apps/hedgeschool`. `actions/setup-node` reads `.node-version` by its path from the root.
  - The workflows **Deploy** and **Tests** run in `apps/hedgeschool` (each workflow's default working directory).
    Only `npm ci` runs at the root. The paths of the actions (the caches, the failures' screenshots, `hashFiles`)
    start at the root, so they name `apps/hedgeschool/`.
  - `scripts/fetch-engine.mjs` finds `onnxruntime-web` with `findPackageJSON` (from `node:module`), from the script's
    own address, as an import would find it. npm puts the package in the root's `node_modules`. The script's download
    cache stays beside the site, in `apps/hedgeschool/node_modules/.cache/engine/`, and the workflows' cache of the
    engine's files names that path.
  - The workflows start the preview with the site's own script (`npm run preview -- …`), which finds Vite wherever
    npm puts it. The working notes keep `node` for the local server, so that a stop reaches the server itself, with
    Vite's path from the site's folder (`../../node_modules/vite/bin/vite.js`). Vite exports no path to its command.
  - `.gitignore` stays at the root. Its patterns name the site's generated folders under `apps/hedgeschool/`, not
    `apps/*/`: a second app shows what the apps share.
  - A `local` source in `engine.lock.json` and a measurement script's input start at `apps/hedgeschool`. So the
    engine repository's checkout is `../../../engines` from there.
  - The documents: a path to the site's files starts at `apps/hedgeschool`. docs/README.md gives the rule. CLAUDE.md
    and hosting.md give it in one sentence, with a link to it. So the documents keep their short paths, such as
    `src/lib/review/model.ts`. The commands and paths that changed are in CLAUDE.md, README.md, hosting.md,
    working-notes.md, docs/agents/domain.md, designs 02, 03, 11 and 26, and request 02's link. The dated entries of
    the decision logs stay as they are, with their links.
- **Checked** on this machine (Windows), from a clean install, against dev at 2d54125 and its run of the workflow
  **Tests**:
  - `npm ci` at the root: npm added 104 packages and audited 106. Dev: 103 and 104. The difference is the workspace's
    link in `node_modules`, and the root and the site as two packages.
  - In `apps/hedgeschool`: `npm run engine -- --deploy` checked each file's SHA-256, the protocol (0.6.1) and the
    search (fdfe5ad), and took ONNX Runtime 1.30.0 from the root's `node_modules`, with the same files and sizes as
    dev's run. `npm run check`: 0 errors and 0 warnings, as on dev. `npm test`: 128 of 128 pass, as on dev. The build
    as CI builds it (`VITE_EDITION=early`, the practice games' storage on): its footer names its commit.
  - The browser tests in Chromium, against a preview of that build: 11 of 11 pass (the layout sweep's 10, and the
    practice games' consent across tabs). Dev's run: 11 on Linux, and the layout sweep's 10 on Windows.
  - Wrangler (4.144.0, the deploy's version), run in `apps/hedgeschool`, finds the Function in `functions/` and
    compiles it (`wrangler pages functions build`, with no upload).
  - Every storage key and the IndexedDB name: the 86 lines of code that hold `hedge-school` or `learn-enclosure` are
    the same before and after the move (36 strings, such as `hedge-school:consent:2` and `learn-enclosure`).
  - These checks ran twice, before and after a cleanup of the change, with the same results.
- **Left:** the preview deploy of design 26, item 2. After the push, the workflow **Deploy** puts the branch on
  `abscls-zng.hedgeschool.pages.dev`, with its Function. There, a practice game is sent and then deleted. A run of the
  workflow **Tests** on the branch, started by hand, passes.

### The site names the engine HedgeFund (2026-10-18)

- **What:** the site's text names the Enclosure engine HedgeFund (abscls-f5p). The About page links the engine's
  public release repository,
  [abstractclass-org/enclosure-engine](https://github.com/abstractclass-org/enclosure-engine), where its files and
  terms are. The Notation page says that the notations come from the design of HedgeFund, the Enclosure engine that
  reviews games here.
- **Why:** `engines` is the organization's repository for every game, not the name of the Enclosure engine. So the
  site names what a visitor meets: the engine and its release repository.
- **It closes** the "Left" note of the entry "The repositories get new names".

### Each site's live deploy waits for the owner's approval (2026-11-05)

- **Replaced** by the next entry, "A launch switch in code replaces the approvals". The section of `docs/hosting.md`
  that this entry names is gone with the approvals.
- **What:** on `main`, each job of the workflow **Deploy** runs in its own GitHub Environment: `hedgeschool` (the job
  `deploy`), `hub` and `cyanotype`. Each environment has the owner as its required reviewer, and `main` as its only
  deployment branch. GitHub holds each site's live deploy until the owner approves it in the run (**Review
  deployments**). GitHub deploys no site that the owner rejects or does not approve. A push to another branch names no
  environment, so its previews deploy with no approval (abscls-suuu). `docs/hosting.md`, "The live deploys wait for
  approval", gives the owner's steps and how to approve.
- **Why:** each job once had a repository variable that kept it off until its Pages project existed
  (`HUB_PAGES_PROJECT`, `CYANOTYPE_PAGES_PROJECT`). With the variable unset, a release did not deploy that site.
  That variable was the only gate on Cyanotype's live deploy. abscls-t0sv (the hub) and abscls-8tl1.24 (Cyanotype)
  removed the variables, because the projects exist. Since then, every push to `main` deploys all three sites live.
  So one release of Hedge School (`git push origin dev:main`) would also launch Cyanotype, before Cyanotype's own
  release. Nothing in the workflow could stop it. An approval for each site gives that gate back to the owner, for
  each site and each release, with no repository variable to set and unset.
- **How:** each job's `environment:` is an expression: the environment's name on `main`, an empty string elsewhere.
  GitHub's workflow syntax allows an expression in the environment's name
  ([`jobs.<job_id>.environment`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idenvironment)).
  Its documents do not say what an empty name does. GitHub gives the job no environment. The evidence:
  - **A public workflow's runs.** `getsentry/craft` (`.github/workflows/build.yml`, the job `Build`) has
    `environment: ${{ github.ref == 'refs/heads/master' && 'production' || '' }}`. Its environment `production`
    admits only the branches `master` and `release/*`. Its run of a pull request on 2026-11-03 (run 41725889372) ran
    the job `Build` to a pass and made no deployment. Each run of `master` made a deployment to `production`. With
    the name `production`, the pull request's job would have failed on the branch rule.
  - **The runner's parser.** The workflow parser in GitHub's runner turns an empty name into no environment
    ([`WorkflowTemplateConverter.cs`, line 705](https://github.com/actions/runner/blob/cab9d1c3901e45c7705889c4f88284fdd93f4ae5/src/Sdk/WorkflowParser/Conversion/WorkflowTemplateConverter.cs#L705)).
    This agrees, but it is not proof alone: GitHub's service, not the runner, gives a job its environment.
- **The risk before the owner's steps:** a workflow that names a missing environment makes it with no protection
  rules, and GitHub runs the job with no approval. So each job reads its environment from GitHub's API on each push,
  before its build. On `main`, it stops the job when the environment has no required reviewer, or when the API does
  not give the environment. On another branch, it only warns. The job's token (`contents: read`) should be enough.
  The API's page says that "Get an environment" needs no permission for a public repository's resources. A token of
  an account that is not an administrator of `pypa/pip` read the reviewers of its environment `PyPI` with the step's
  query: 1, a team. For an environment with no reviewer, the query gave 0. No run of this workflow has tested the
  job's own token. The first push to `dev` after the owner's steps tests it, before any release: each job's step must
  say that its environment has 1 required reviewer. A warning with `HTTP 403` means that the jobs need
  `actions: read`.
- **A held run:** a job that is not approved keeps its run open, for up to 30 days. The workflow's `concurrency` lets
  one run of each branch run at a time, so the next push to `main` waits behind the open run, and a push after that
  cancels the waiting run (GitHub keeps one waiting run for each group). A team saw the same with its own runs held at
  an approval gate ([AudiusProject/apps#14546](https://github.com/AudiusProject/apps/pull/14546)). So the owner
  approves or rejects every held job of a run.
- **Where it is available:** on the free plan, only a public repository has required reviewers. This repository is
  public.
- **Checked:** by reading `deploy.yml`, a push to another branch gives each job an empty environment name. PyYAML
  parses the file: each of the three jobs has its environment's expression, and the check as its second step, after
  the checkout and before any build or upload. The three check steps have the same script. The script ran in bash
  with a stand-in for `gh`, in each job and each case. On `main`, no reviewer, a count that is not a number, no
  count, 404 and 403 each stop the job, and 1 reviewer passes. On `dev`, the same cases warn and pass. The owner's
  check command in `docs/hosting.md` ran in PowerShell 7, Windows PowerShell 5.1 and Git Bash. actionlint is not on
  this computer. `npm run check:all` passed, all 14 steps. The first push to `dev` with this change will show the
  previews deploying with no approval, and the first push to `main` the held jobs.

### A launch switch in code replaces the approvals (2026-11-06)

- **What:** no job of the workflow **Deploy** names a GitHub Environment, and the step "The live deploy has a required
  reviewer" is gone (abscls-gczb). The jobs `deploy` (Hedge School) and `hub` deploy live on `main` again, with no
  approval, as before the previous entry. The job `cyanotype` deploys previews only: its `if: github.ref_name !=
  'main'` skips it on `main`. Cyanotype's launch is one commit that removes the `if:`, made when the owner says to
  launch Cyanotype. It reaches `main` with the next release. A new site's job starts with the same `if:`.
  `docs/hosting.md`, "The launch switch", gives the commit.
- **Why:** the need was only that a site that is not launched yet does not go live with another site's release. The
  approvals asked the owner for a click on each site on every release. That click repeats the owner's word to
  release, which comes before any push to `main`. Every session pushes with the owner's GitHub login, so neither the
  approvals nor the switch stop a session that pushes to `main` with no word to release. Both stop accidents. The
  switch stops the accident that matters, Cyanotype's live deploy before its launch, with no work for the owner.
- **The environments:** `hedgeschool`, `hub` and `cyanotype` are deleted from the repository's settings, before this
  change merges. Until it merges, a push to `main` would make them again with no rules, and the step "The live deploy
  has a required reviewer" would then stop each live deploy. So `main` gets no push before this change merges.
- **Checked:** by reading `deploy.yml`, a push to `main` runs `deploy` and `hub` and skips `cyanotype`. A push to
  another branch runs all three, as previews. No job names an environment. actionlint is not on this computer.

### A new feature starts in a package (2026-11-08)

- **What:** a feature that is not one game's alone goes into `packages/` from its first commit, and the same work
  puts it into each site (design 29, item 11). A site keeps only its game's own parts and the pages that connect the
  shared parts. Code that one site copied from another moves into a package too (abscls-8tl1.58, abscls-8tl1.15,
  both raised to P2). abscls-qcs1.
- **Why:** most of Hedge School's features were built inside `apps/hedgeschool`, tied to Enclosure. Each one that
  Cyanotype took first moved out of Hedge School into a package, with Hedge School changed and checked again. Then
  came Blueprints' part and the feature in Cyanotype's pages. So a feature that Hedge School had cost Cyanotype about
  as much as a new one. A feature that was in a package already cost a few lines.
- **Measured:** the lines that each ticket's commits on dev changed (added and removed), in Hedge School, in the
  packages and in Cyanotype:

  | Ticket | Feature | Hedge School | Packages | Cyanotype |
  |---|---|---:|---:|---:|
  | abscls-8tl1.46 | The engine pool | 192 | 14 | 32 |
  | abscls-8tl1.61 | Early Access | 115 | 39 | 38 |
  | abscls-8tl1.60 | The Notices page | 295 | 292 | 149 |
  | abscls-8tl1.41 | The Export menus and links | 587 | 737 | 875 |
  | abscls-8tl1.38 | The player's games | 1,058 | 1,170 | 1,566 |
  | abscls-8tl1.39 | The board editor | 389 | 163 | 1,551 |

  On dev e672801, the eight packages' `src` folders hold about 17,200 lines, and Cyanotype's `src` 9,300, of which
  2,700 are tests and 2,100 Blueprints' board. 46 of Cyanotype's 104 files in `src` have a path that Hedge School has
  too, and about 30% of their lines are the same as Hedge School's.

### The repository's variables name their site (2026-11-13)

- **What:** the workflow Deploy reads the repository's variables under names that say whose they are (abscls-5llg).
  A variable that one site reads has the site's name: `HEDGESCHOOL_EDITION`, `HEDGESCHOOL_STORE_PRACTICE_GAMES`,
  `CYANOTYPE_EDITION` and `CYANOTYPE_STORE_PRACTICE_GAMES`. A shared one has no site's name and no `VITE_`:
  `POSTHOG_KEY`, `CF_ANALYTICS_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The prefix `VITE_` names only a build's variable
  inside the workflow, so the code does not change. docs/hosting.md, section 3, has the table.
- **Why:** `VITE_EDITION` was one edition for both sites, so Cyanotype could not leave the early access apart from
  Hedge School. And a name with `VITE_` did not say which site's build reads it: Hedge School's practice games' switch
  was `VITE_STORE_PRACTICE_GAMES`, beside Cyanotype's `CYANOTYPE_STORE_PRACTICE_GAMES`.
- **The change over:** the new variables came first, with the old ones' values (`early`, `on` and the same Web
  Analytics token). `main` reads the old names until its next release. After that release, the owner deletes
  `VITE_EDITION`, `VITE_STORE_PRACTICE_GAMES`, `VITE_CF_ANALYTICS_TOKEN`, and the unused `VITE_GA_ID` and
  `CYANOTYPE_GA_ID` (docs/hosting.md, section 3, "The old names").
- **Checked:** by reading `deploy.yml` against dev, each job's `env` block gives the same build's variables as before,
  and only the repository variables' names changed. `tests.yml` sets its build's variables itself, with no repository
  variable, so it does not change. `gh variable list` shows the new variables with the old ones' values.

### The packages depend on each other in one order (2026-11-17)

- **What:** no two packages depend on each other (abscls-wc2y). The site's package depended on the import's for
  `holdsGame` (its error reports' scrubber, abscls-3c8h), and the import's on the site's for `DISCORD` (the sections
  for developers, abscls-8tl1.108). `holdsGame` and `hashParams` moved down into the site's `addressHash.ts`. The
  import's `importHash.ts` gives them on, so no caller changed. A step of `npm run check:all`
  (`scripts/package-deps.mjs`) refuses a cycle among the `@abstractclass` dependencies of `packages/` and `apps/`,
  and an import of an `@abstractclass` package that the importer's package.json does not list (design 29, item 1,
  "The packages' order").
- **Why this way:** the site's package is the frame that the review, the practice, the measure and the import build
  on, and the analytics that need `holdsGame` are in it. The other way, `DISCORD` in the import's package or a
  parameter of each section for developers, puts the tools' frame below the site's frame. Then the import's pages
  could not use the site's controls without a cycle again, and both sites' pages for developers would change.
- **Checked:** the check fails on dev before the move (`import -> site -> import`) and on a cycle made on purpose
  (`@abstractclass/site` in the storage's dependencies: `analysis -> storage -> site -> analysis`). It passes after
  the move. No package or site imports an `@abstractclass` package that its package.json does not list.

### The callers take holdsGame from the site's package (2026-11-17)

- **What:** each caller of `holdsGame` and `hashParams` imports them from `@abstractclass/site/addressHash.ts`, and
  the import's `importHash.ts` gives them on no more (abscls-1vvu). The callers were both sites' layouts, Analysis
  boards and import pages, Hedge School's `Arrival.svelte` (`hashParams`), and the tests of Hedge School's
  `importHash.test.ts` and Cyanotype's `tools.test.ts`. `packages/import/src/importHash.test.ts` loses its check of
  the pass-on. `packages/site/src/addressHash.test.ts` keeps every case of both functions.
- **One walker for the checks:** `scripts/package-imports.mjs` exports its walker (`codeFiles`), with its one list
  of code files' names, and `scripts/package-deps.mjs` uses it. The list stays inside the module, because no other
  code reads it. Before, package-imports skipped only `node_modules`, and package-deps also skipped `build`,
  `static` and the dot folders. The walker keeps the longer list. `build` and the dot folders (`.svelte-kit`) hold
  generated code, which repeats or resolves the source's imports. `static` holds files that a site serves as they are
  (its engine's libraries), and no build reads their imports. No folder in `packages/` has one of those names, so
  package-imports reads the same files as before.
- **Checked:** a search of `apps/*/src` and `packages/*/src` finds no import of `holdsGame` or `hashParams` from
  `importHash.ts`. Both checks pass on the repository. A new test gives the walker the files that it reads and the
  folders that it skips. An import of `@abstractclass/review` planted in the site's package still fails package-deps.

### The shared packages take a game of several board sizes (2026-11-23)

- **What:** the shared packages take a game with more than one board, for Mistak's 5x5 and 6x6 (design 34, "What
  the sites share", items 1 and 8, abscls-shfz.18.8). The game interface gives each size's name and empty board
  (`sizes`, `BoardSize`, in `packages/analysis/src/game.ts`).
- **The key:** a Tak game's start is always a TPS, the empty board's for a game from the start. `keyMoves` keys a
  start as a word of its own, so `a1` on 5x5 and `a1` on 6x6 key apart with no change to the key.
- **The review's parts:** the stored review, the removal of earlier results, the review files, and the keys of a
  game's line and of its snapshot took the standard start for every game. They now take the game's start where they
  take its komi, as an optional field. A game of one board gives none, so Hedge School's and Cyanotype's keys stay as
  they were.
- **The komi limit of each size:** each check of a komi takes one number or a limit by the start (`KomiLimit`,
  `limitAt`, in `packages/record/src/record.ts`): the record's reader (by its tags), a board's link, an analysis file
  and the board kept in the browser. The record's reader checks a limit by the tags once the tags end, so the `Size`
  tag can come after the `Komi` tag. A number limit is checked at the `Komi` tag, as before. The engine step keeps one
  cap: the engine's `Rules::MAX_USER_KOMI` is one number for every size.
- **Left for Practice's settings:** `practiceFrom`, `broughtLine` and `practiceHref`
  (`packages/practice/src/practice.ts`), the practice game's start (`game.svelte.ts`) and `startTags`
  (`packages/record/src/record.ts`) take any start as a set-up start. A size's empty board is its size's standard
  start, so the work that puts the size into Practice's settings changes them.
- **Left for Mistak's review page:** each site's review page keys its line and builds its analysis with the komi
  alone (`lineKeyMoves`, `GameAnalysis`). Mistak's page passes the game's start to both. Both sites read a start
  with one function (`setUpStart`), which gives none for the standard start. Mistak keeps each size's empty board as the
  start and still takes it as no set-up start, so that a board from it keeps its size's keys and komi limit.
- **Checked:** new tests of the key of each size, of a reviewed game's line, snapshot and variations, of the removal
  of earlier results, and of each size's komi limit in the record's reader, a board's link, an analysis file and the
  kept board. The packages' other tests pass with no change.

### The draw chance and the game's own result (2026-11-24)

- **What:** the shared packages take a game with draws and with results that the scores do not give, for Mistak
  (design 34, "Draws", abscls-shfz.18.9). An analysis and a candidate keep the reply's draw chance (`draw`), and a
  position keeps the game's own result (`PositionInfo.result`). The record's reader can give its own result
  (`GameEnding.own`). Design 34 gives what each end of a Tak game does on the page, and design 29, item 9, the shared
  code's part.
- **What stays:** a reply with no draw field has no `draw` field in its result, so the stored results, the review
  files and the keys are as they were. The result by the scores is the kind of Enclosure and Blueprints. The win
  chance and the labels are computed as before.
- **Where it shows:** the win-chance bar's and gauge's tooltip, a "Draw" column in the table where the results have
  one, and the words of a result. Neither site has such a reply or such an end.
- **The Draw column's room:** beside the moves, the columns with the Draw column take 284 pixels, and at 360 pixels the
  table's box has 264. So the Move column was 0 pixels wide there, with no name and no header to open it. With the Draw
  column, the table is now 324 pixels wide at least, and a narrower box scrolls sideways. The Move column keeps the 40
  pixels that it has at 360 without the Draw column. Measured on Hedge School's layout-test game, the Move column
  without and with the Draw column was 101 and 41 pixels at 1,376 by 952 (a box of 325), and 175 and 115 at 1,920 by
  1,080 (a box of 411).
- **The Draw column in Linux's font:** that column was 60 pixels. In DejaVu Sans, "100.0%" in the first row's semibold
  needs 66.4 with the cell's padding, and 52.1 in Segoe UI. The suite on Windows passed, and the Tests workflow failed
  on Linux at 13223585. The column is now 6.75ch and its padding, so its width follows the page's font: 58.9 pixels in
  Segoe UI and 68.1 in DejaVu Sans. The table's least width follows it, 323 and 332 pixels. So the narrowest box of a
  desktop window (325) has room in Segoe UI, and scrolls 7 pixels sideways in DejaVu Sans. In DejaVu Sans the two widest
  names (H12-K15 and H12-K11) are cut at every width of the window. They are cut with no draw chance too, and before
  this change: their slot is 57 pixels, and they need 60.4. So the spec compares the names with the page without a draw
  chance.
- **Checked:** new tests of a reply with a draw chance, of each kind of result (a road, a draw by a rule, a flat win, a
  flat tie, a record's own result, none), and of the page with and without a draw chance (`draw-chance.spec.ts`, on
  Hedge School's layout-test game with the chance written into its stored results, at 1,376 and 360 pixels). On 4,000
  random games, `review` before and after the change gave the same win chances, losses and labels (235,690 labels), and
  a draw chance in the results changed none of them.

### Two plies a row in the move list (2026-11-24)

- **What:** the shared packages take a game whose notation numbers two moves a number, as Tak's and chess's do, and
  whose review judges each move (design 34, "What the sites share", item 3, abscls-shfz.18.10). The game interface has
  an optional `numbers`. The review's model makes the move list's rows (`moveRows`) and a move's number
  (`moveNumber`). The review's view and the annotated record write by them.
- **What stays:** a game without `numbers` has one row a turn, the turn's number. Enclosure and Blueprints have none.
  The judgement and the stored results do not read `numbers`.
- **"Review by"** does not show for such a game, as by turn and by move judge the same. Its view judges by move.
- **Checked:** new tests of a made-up game of two moves a number: its rows, a start with the second player to move,
  each move's label, and the annotated record's numbers. Hedge School's and Cyanotype's move lists are compared on a
  page in the report of abscls-shfz.18.10.

### One footer in the site's package (2026-12-16)

- **What:** `@abstractclass/site` holds the footer (`SiteFooter.svelte`, abscls-8tl1.140). Each site's
  `src/lib/SiteFooter.svelte` passes its own links, its name, version and copyright, and its credit. No page changed.
- **The credit is a string and an optional link, not a snippet.** A snippet split the footer's line into two text
  nodes. Chromium then drew two glyphs a subpixel apart, on 8 of 116 page shots (Cyanotype at 1,400 pixels). With a
  string, the text before the link stays one text node, as before. A space before the link stays outside its
  `{#if}` block for the same reason.
- **Checked:** every page with a footer on the three sites, light and dark, at 1,400 and 390 pixels, against the
  footers before the change, built at one commit: the footer's pixels are equal on all 116 pairs. Two pairs differed
  only on the home page's replay board, which differs between two shots of one build too.

### A tab holds what the browser refuses to keep (2026-12-16)

- **What:** when the browser refuses its store (blocked site data, a private window) or a write to it (a full store),
  `@abstractclass/storage` keeps the value in the tab's memory, and the reads join the memory and the store. A game that
  the tab holds opens its review on the three sites, from Practice's Review the game, a paste, a review file and a
  shared link. A line above the review says that the tab alone holds it, and how to keep games (design 04, item 1).
  Before, each of these ended at an error, and Practice offered a review that did not open.
- **Only a refusal:** the store's open that fails, `QuotaExceededError` or `NS_ERROR_DOM_QUOTA_REACHED`. Any other
  failed write stays the error that it was. A browser whose store opens keeps its path: nothing in the store is deleted,
  cleared or moved. No store holds the network files, so the tab's memory never holds them.
- **No reload in a tab that holds games:** a reload would lose them. Each `location.reload` and `location.assign` that
  loads the site's own page goes through `@abstractclass/site/tabPage.svelte.ts`. In a tab that holds nothing, each one
  is the browser's reload or load as before. In a tab that holds games, the router opens the address, and the page
  mounts again (`pageMount` in SiteFrame). The page's components end as on a reload, with their engine workers, and the
  new page starts fresh. The replaced loads, each with the reason that it keeps:
  - The review page's load of another game in the address, and of a game that arrives again: the review starts fresh.
  - The review page's "Review here": the review starts again with the game's lock held.
  - The import page's review of a game (`openReview`) and Mistak's import page with a game in its link: a change of the
    `#` alone loads nothing.
  - The analysis page's import of a position or of an analysis file, the editor's and the analysis page's links to
    another page, and Mistak's import of a game to the Analysis board: the page reads its address at its start.
  - A click on a link that the router leaves to the browser (`data-sveltekit-reload`), in a tab that holds games:
    Practice's engine workers end when the review opens. A link to the same page with no `#` (the Review tab's link on
    a missing game's line) mounts the page again, as its load did.
- **What a mount keeps that a reload clears:** the module state of the page. The analysis cache's results in memory
  (`memory`, `absent`, `movesIds`) are keyed by the search, the network, the position and the visits, and the engine is
  reproducible, so a kept result equals a fresh one. The engine client's compiled modules and checked networks
  (`compiled`, `checkedFiles`) are keyed by their address. The GPU adapter's name, the sound's audio context, the
  theme's key and the scrub bar's text widths hold nothing of a game. So nothing of the game before reaches the next
  review. The browser test `tab-remount.spec.ts` reviews a game, opens another one by its address, and checks on each
  site that the first review's workers end and the next review's start.
- **Measured:** the tab's heap with the largest review file (`hedgefund-review.json`, 1.4 MB) on Hedge School, after a
  garbage collection, median of 3. Dev, the store open: 3.39 MB before the import and 12.89 MB with its review. Dev,
  the store blocked: 3.35 MB before, and 3.61 MB after, with no review. The branch, the store open: 3.39 MB before
  and 12.86 MB with its review. The branch, the store blocked: 3.36 MB before and 15.53 MB with its review. The tab
  holds the review's games and results in memory, about 2.7 MB more than a store that opens.
- **Checked:** unit tests of the refusal at the open, at a write (a full store), of a read that joins the memory and
  the store, and of a fault that is no refusal. The touched browser specs on dev's build: the 35 cases of a browser
  that refuses fail, and the 35 cases of a fault (`corner-card.spec.ts`) pass. On the branch, all of them pass.
- **Measurement:** the event `store_refused` (design 17), with `store_failure` (blocked or full), counts the browsers
  that cannot keep data.

### A fault of the store keeps the game in its tab too (2026-12-17)

- **What:** a write that fails for another reason than a refusal (`UnknownError`, a constraint, any other) keeps the
  value in the tab's memory too, so the game's review opens. Before, the game ended at its error, with no review, on
  every path: Practice's end, an import, a shared link, a review file and a partner's review.
- **The fault stays reported as before.** Each path keeps its error line (`NotKept`, with `keepHelp`) and its event:
  `import_failed` or `load_failed` with `rejected` or `file`, once. Then the held game's review opens (`heldGame`).
  Practice sends no event for a fault, as before. A fault sends no `store_refused`: it is no refusal. The site sends no
  error report to PostHog for a storage fault, before or now (`capture_console_errors` is off).
- **What the player sees:** at Practice's end and on the card, in this order: the buttons, the fault's error line
  ("Your last game is not in Your games." with the reason) and its help line, and then the line that says until when
  the player can review the game. After Abort, the card has no line that says that the game is in Your games, which
  would contradict the fault's line (`PracticeNotice.svelte`). Without a fault, that line shows as it did. On the
  review of such a game: the reason as an error, then until when the tab holds the game, with how to keep games.
- **An import keeps its event and its line.** `keepGame` throws `NotKept` with the held game's id, and each failure
  path reads it. The success event in place of the failure's would hide the fault from the funnel.
- **`keepThen`:** an import's later writes (the variations, the settings, the review's results) run for the held game
  before the fault goes on, so its review opens whole. A partner's save page (`setGamePartner`) came after the import,
  and a fault skipped it. The next entry fixes that.
- **A value that the browser cannot copy keeps nothing:** a `DataCloneError` is a fault in the code. The memory cannot
  copy the value either, so the page keeps the error and the console shows it once.
- **The Analysis board's way in keeps the tab's games:** the arrival step and Cyanotype's import page open the board
  with `openPage`, which takes the import page's place in the history as `location.replace` did. In a tab that holds
  games, the router opens it, and Back shows the tab's game.
- **Back to a game's review through the router:** the review's `#game=` comes from `location.assign`, which makes an
  entry of the history with no state. SvelteKit reads Back to such an entry as a change of the `#` alone: the address
  changed, and the Analysis board stayed. While the tab holds a record, each such entry now gets the router's state
  as its `hashchange` comes (`keepEntries`, `packages/site/src/tabPage.svelte.ts`), so Back opens the review. Back
  between two games of the review stays the review's own `hashchange`.

### A partner's game keeps its save page after a fault (2026-12-21)

- **What:** after a fault of the store, a partner's game kept no save page, so its review had no "Save to …" in its
  Export menu while the tab lived. The save page (`setGamePartner`) now goes through `keepThen` too, on the two ways in
  that name one, both in `packages/import/src/partners.ts`: a partner's link to the import page (`keepWithPartner`,
  which Hedge School's `reviewImport` in `Arrival.svelte` and `keepAndReview` on Cyanotype's and Mistak's import pages
  call), and a review that a partner kept (`receiveKeptReview`). The game that the tab's memory holds keeps the save
  page there, then the fault goes on to the page, which says it and counts it as before.
- **A refusal did not need it:** after the browser's refusal, `keepGame` answers the id of the game that the tab's
  memory holds, so the save page was kept there already. A case of each way checks that it stays so.
- **One helper opens the held game's review:** `openHeld(e, open)` in `packages/import/src/openReview.ts` replaces the
  12 pairs of `heldGame(e)` and an open on the three sites. Each path keeps its event and its line, before the call.
  The Review tab's paste passes its own open (`location.assign` of `#game=`): the review page loads it on its
  `hashchange`. `packages/analysis/src/files.ts` keeps its own pair: the analysis package cannot depend on the import
  package, which depends on it.
- **Checked:** a unit case of `receiveKeptReview` with a fault (fails on dev's code), and
  `tests/partner-keep-failure.spec.ts`. Hedge School's cases run in the suite. Cyanotype and Mistak have no partner
  site, so their cases are in the file only on their partners' test builds (`VITE_PARTNER_TEST=1`).

### One step opens the game that the tab holds (2026-12-23)

- **What:** `heldThen(e, open)` in `packages/analysis/src/games.ts`, beside `heldGame`, opens the review of the game
  that the tab's memory holds after a fault. It has no default for `open`. `packages/analysis/src/files.ts` (a review
  file loaded in the Review tab) uses it in place of its own pair, and `openHeld` in `packages/import/src/openReview.ts`
  is now a wrapper of it that keeps its name and its default, `openReview`. No page changes.
- **Tests:** the specs of a game that the browser does not keep share one partner page (`tests/partner-page.ts`), and
  `keepBefore` and `keepAll` share one init script (`tests/keep-before.ts`).

### The Tests workflow works out each cache's key once (2026-12-24)

- **The fault** (run 51405359596, `test-windows (other)`): the 851 cases passed. Five seconds later the post step of
  "Cache Playwright's browsers" failed with "hashFiles('package-lock.json') failed", and the job was red. The runner
  evaluates an action's inputs again for its post step, and `hashFiles` starts a Node process (`ActionRunner.cs` and
  `HashFilesFunction.cs` in github.com/actions/runner).
- **What:** the first step after the checkout in each job of `tests.yml` works out the job's four keys, and the caches
  take them from its output. The key texts are the same, so the caches on GitHub stay in use. Each cache has
  `continue-on-error`: the runner applies it to the post step too, and a cache only saves a download.
- **The checkout and `actions/setup-node` too:** the checkout's post step, also a Node process, failed in the same
  second with no message, and that failure alone turns a job red. The post step of `actions/setup-node` saves npm's
  cache, and runs only while the job is green. In that run it was skipped, because the cache's post step had failed. Now
  it runs, as one more Node process. So both actions have
  `continue-on-error: ${{ steps.browser.outcome == 'success' }}`. The runner evaluates it after each of an action's two
  steps, with the `steps` context of that moment (`RunStepAsync` in `StepsRunner.cs`, `ApplyContinueOnError` in
  `ExecutionContext.cs`). At the action itself the browser step has no outcome, and the value is false.
- **What it does not cover:** the cause, since the log does not show why the two processes failed. A runner that breaks
  before the browser tests end still turns the job red. So does a failed upload of the artifacts after a pass on the
  rerun (`test-windows`).
- **How often:** of 1,230 jobs from 2026-12-20 to 2026-12-24 (684 of Tests), this is the one red job in which no test,
  check or upload failed. The Windows runners' socket fault (`ERR_NO_BUFFER_SPACE`) is in the logs of 29 of the 318
  Windows jobs that ended green or red, and not in this one.
- **Not taken:** `actions/cache/restore` and `actions/cache/save` in place of `actions/cache`. The save would be a step
  of its own for each of the 12 caches.
- **`deploy.yml` and `docs.yml`** have no such key. `deploy.yml` uses only the npm cache of `actions/setup-node`, whose
  post step reads the key that its first step kept. `docs.yml` uses no cache.

### The browser tests on Linux run in three parts (2026-12-24)

- **What:** the job `test` of `tests.yml` has the parts `layout`, `long` and `other`, as `test-windows` has
  (abscls-ojx87). One list, `LONG_SPECS`, serves both systems: the ten spec files that take the most time after the
  layout test, and `mistak-live-review`.
- **Why:** each merge adds cases. In 12 green runs of 2026-12-23, `test (other)` took 46.5 to 66.9 minutes, and no other
  job over 48.0. A job that reaches its limit ends as cancelled, with no failed case, and the merge waits for another
  run.
- **The files' times,** from the logs of five of these runs. The minutes of browser tests in `long` and `other`, with
  the new list:

  | Run | 51425671334 | 51422823061 | 51422280010 | 51414604057 | 51412480036 |
  | --- | --- | --- | --- | --- | --- |
  | Linux | 31.4, 30.4 | 29.9, 31.7 | 20.7, 24.9 | 29.2, 29.8 | 24.1, 25.7 |
  | Windows | 25.2, 35.8 | 27.1, 28.8 | 32.8, 33.2 | 32.5, 32.7 | 29.2, 32.9 |

  In the first Windows run, `other` holds a case of 10 minutes that a socket fault failed.
- **A file's time moves with the runner.** On Linux the same file took up to 2.1 times as long in one run as in another
  (`network-failure`, 1.2 and 2.6 minutes), because a slow runner slows most files together. As a share of its run's
  time, a file moved by a factor of 1.14 to 1.38, and `network-failure` by 1.62.
- **The seventh job:** GitHub runs 20 jobs at a time for the whole organization. A simulation drew the job times of the
  12 runs, without the jobs of Deploy and Documents. The minutes from a run's start to its last job's end, as the
  median:

  | Runs at the same time | Six jobs: mean, slowest run | Seven jobs: mean, slowest run |
  | --- | --- | --- |
  | 1 | 54, 54 | 40, 40 |
  | 3 | 55, 63 | 40, 41 |
  | 4, each 10 minutes after the last | 55, 66 | 41, 43 |
  | 4, in the same minute | 56, 66 | 47, 68 |

  So the seventh job makes a run about 14 minutes shorter. When four runs start together, eight of their 28 jobs wait,
  some for up to about 30 minutes. The mean run is then 9 minutes shorter, and the last of the four 2 minutes longer.
- **The limits:** 75 minutes for each part on Linux and on Windows. The longest part is now `layout`, with up to 42.7
  minutes on Linux and 41.0 on Windows. The comments in `tests.yml` give the reasons.

### An engine test fails without the engine's files (2026-12-24)

- **What:** `engineTests` in `packages/engine/src/testing/engineTests.ts` gives every engine test of the three sites its
  `test` (abscls-x2dd.75). Where the site's engine files are missing, the test fails, and its message gives the command
  that fetches them. `SKIP_ENGINE_TESTS=1` allows the skip. Each file had its own skip before, and a run with no engine
  files was green with 60 tests skipped: 14 of Hedge School's, 27 of Cyanotype's and 19 of Mistak's. No test of
  `packages/` skipped. The label snapshots' own rule for CI (the variable `CI`) is gone.
- **A failed engine step of check:all skips only the steps that need its files** (abscls-shfz.18.38): the site's unit
  tests, its builds and the checks of those builds. Before, it stopped every step after it. A build needs the files
  because its Notices page links the engine's `LICENSE.txt` and `NOTICES.txt`: a build of Hedge School and one of Mistak
  with no `static/engine` failed on those links (`prerender_http_error`). The type checks, the packages' steps, the
  hub's checks and the other sites' steps still run, so one run shows their results too.
- **One rule for the engine on the GPU:** `shipsGpu` and its type `Lock` are in `packages/engine/src/engineLock.ts`. The
  engine step stores ONNX Runtime's files by it, and the Notices page names ONNX Runtime by it.
- **Mistak's `squareOf`** is in `apps/mistak/src/lib/board/squares.ts`, beside `squareName`.

### A branch's first Tests run finds no cache (2026-12-24)

- **The question** (abscls-6wfss): a run finds the caches of its own branch and of `main` alone, and Tests never runs on
  `main`. So the first run of each branch downloads the engines' files and the browsers, and saves a set of its own.
- **Decided:** no workflow on `main` that fills the caches. A run with no cache costs a job 10 to 19 seconds more, and
  the jobs run at the same time. For `test (long)` the difference is not known, but all these steps took it 45 seconds.
  A cost under one minute a job does not justify a workflow of its own.
- **Measured** from the steps' times and the logs of 67 runs. They ended from 2026-12-23 07:51 to 2026-12-24 07:05, and
  26 of them had no cache of the engines and the browsers. The steps are the caches with their post steps,
  `setup-node`, `npm ci`, the engine steps of `check:all` and the install of the browsers. In seconds, as the median,
  the range and the number of jobs:

  | Job | With the caches | With no cache | More, by the medians |
  | --- | --- | --- | --- |
  | `test (layout)` | 43 (20 to 340), 37 jobs | 53 (36 to 157), 24 jobs | 10 |
  | `test (long)` | no run yet | 45, 1 job | not known |
  | `test (other)` | 44 (26 to 354), 37 jobs | 54 (35 to 336), 24 jobs | 10 |
  | `test-webkit` | 59 (43 to 840), 41 jobs | 74 (52 to 458), 26 jobs | 15 |
  | `test-windows (layout)` | 54 (37 to 72), 37 jobs | 65 (51 to 77), 25 jobs | 11 |
  | `test-windows (long)` | 55 (38 to 66), 39 jobs | 74 (63 to 96), 26 jobs | 19 |
  | `test-windows (other)` | 54 (37 to 77), 37 jobs | 66 (51 to 81), 24 jobs | 12 |

  The long times on Linux are the system packages that the browser install gets with apt. No cache holds them. One run
  had a slow download of the engines: 133 and 134 seconds in its two Linux Chromium jobs, against a median of 22.
- **By cache,** the median seconds of its steps, with the cache and without:

  | Cache | Linux, Chromium | WebKit | Windows |
  | --- | --- | --- | --- |
  | The engines (restore, engine steps, save) | 4 + 15 + 0, 1 + 22 + 1 | 4 + 15 + 1, 1 + 24 + 5 | 4 + 18 + 1, 2 + 26 + 3 |
  | The browser (restore, download, save) | 2 + 0 + 0, 0 + 3 + 3 | 2 + 0 + 0, 0 + 3 + 3 | 4 + 0 + 0, 1 + 6 + 4 |
  | npm (`setup-node`, `npm ci`, save) | 4 + 6 + 0, 1 + 6 + 0 | 4 + 6 + 0, 1 + 6 + 0 | 8 + 16 + 0, 5 + 18 + 2 |

  On Linux, npm's cache saves no time: its restore (212 MB) takes longer than the downloads that it replaces. In 7 of
  the 24 runs that count for `test (layout)` with no cache, the job still found npm's.
- **The caches on GitHub** at about 06:55 on 2026-12-24: 139 entries, 10.16 GiB, against the default limit of 10 GB.
  They belong to `dev` and 12 branches, and none to `main`. A branch's set was 944 MB, from the runs with two Linux
  parts: the engines 112 MB on each system, npm 212 MB (Linux) and 79 MB (Windows), and the browsers 108 MB for each
  Linux part, 95 MB (WebKit) and 119 MB (Windows).
- **No set was removed before its branch used it again** in these runs. All 25 runs of `dev` found their caches. The
  other branches' later runs came up to 6.4 hours after the one before, and found each cache that a job had saved. Two
  missed a browser cache that no job had saved, because the job that would save it was red. Most branches have one run
  (19 of 28), so most sets are never read. One branch had one entry left 5.5 hours after its last use.
- **One browser cache for the three Linux parts:** they install the same browser and had a cache each. Now they share
  the key `playwright-chromium-…`, as the parts on Windows share theirs. That saves 215 MB for each branch, of 1,052 MB
  with the three parts. The first part that passes saves it. In the others the save stops with the line "Failed to
  save: Unable to reserve cache" in the log, as it does on Windows, and the job stays green.
- **`check:all` runs whole in one Linux part.** Each part ran it, for 178 seconds as the median (131 to 295, 122 jobs).
  The browser tests need only its engine and build steps (42 seconds). `test-windows` shows it: its three parts run
  every spec file after these steps alone. So `long` runs the whole `check:all`, and `layout` and `other` run the engine
  and build steps, which makes each of them about 2 minutes shorter.
  - **Why `long`:** `layout` is the longest part, and `other` gets each new spec file.
  - **No check is lost:** a release needs a green run, and `test (long)` is red when a check fails.
    `scripts/test-parts.test.mjs` fails when `long` does not run the whole `check:all`, when another job does not run
    the engine and build steps, or when a new site's two steps are not in `BUILD_STEPS`.
  - **What a failure looks like now:** a failed type check or unit test turns `test (long)` red before its browser
    tests, and the other six jobs still give their results. Before, it stopped all three Linux parts. A failed engine or
    build step still turns every job red.
- **Not taken:**
  - A workflow on `main` that fills the caches, with saves by `main` and `dev` only. It would save the 10 to 19 seconds,
    and most of the 10 GB. It costs one more workflow and a release to `main`.
  - No npm cache on Linux. It would save 212 MB for each branch and lose no time. The cache also spares the npm
    registry's downloads, so a fault of the registry stops fewer runs. How often that happens is not measured.

### The result cache keeps each move of a line once (2026-12-24)

- **What:** `packages/analysis/src/cache.ts` keeps what a visit knows of the store by the position's number
  (abscls-shfz.18.39). `PositionNumbers` (`positionNumbers.ts`) gives the numbers: a position is its parent's number and
  one move, so a line of N plies keeps N moves. Before, each position kept all its moves, about N²/2 for the line. The
  stored keys are the same, so a player's stored results are found as before.
- **The peak had another cause:** the texts of the keys. A review reads each position again after `warmCache`
  (`fromStore`), all of them at the same time, and each read made its 24 keys again only to find them noted as not
  stored. The heap profile at 3,212 plies gave 4.9 of 6.4 GB of allocations to that code. A read now makes a key's text
  only for a key that it must ask the store for.
- **Measured** on Mistak, before (790cbae0) and after, in headless Chromium on the CPU with the engine off. A link
  opens the first plies of a legal 6x6 game, and the load ends when all its moves are listed. The peak is the highest
  JSHeapUsedSize of the DevTools protocol, asked for every 100 ms. A busy page answered late, up to 8 seconds after
  the answer before, so a short higher peak can be missed, before and after alike. The CPU time is that of the page's
  thread. Other jobs ran on the machine, so the same load took up to five times longer on the clock. The CPU time
  varied by at most 20% at 1,600 plies and more.

  | Plies | Loads of each | Peak heap | Live heap after a collection | CPU time (loads) |
  | --- | --- | --- | --- | --- |
  | 100 | 29 | 11 to 18 MB, then 10 to 13 | 8 to 11 MB, then 8 to 10 | median 0.26 s, then 0.23 (12) |
  | 1,600 | 5 | 227 to 270 MB, then 79 to 97 | 47 MB, then 38 | 1.8 and 2.1 s, then 1.4 and 1.4 (2) |
  | 3,212 | 5 | 889 to 915 MB, then 201 to 343 | 113 MB, then 82 | 5.2 and 5.6 s, then 3.6 and 3.8 (2) |
  | 5,598 | 7 | 2,469 to 2,658 MB, then 574 to 731 | 265 MB, then 176 | 13.6 and 13.9 s, then 8.9 and 9.3 (2) |

  The two loads at 5,598 plies whose CPU time was read took 29 and 32 s on the clock before, and 24 and 26 s after.
- **What stays, with its reason.** The rest of the peak and of the live heap still grows with the square of the length:
  - `analysis.svelte.ts` makes the largest part: a path key, a stored result's key and a copy of the moves for each
    position that it searches (`pathKey`, `analysisKey`, `keyMovesOf`). They come from the analysis, not from the cache,
    and are a later step if the peak must fall further.
  - `keyMoves` and `lineKeyMoves` copy each position's moves. One copy in place of two or three left the peak as it was
    (653 to 704 MB), so they stay as they were.
  - `warmCache` makes each key's text once, in parts, because the store is asked by it.
  - `depthKinds` makes a position's 24 prefixes for each read. This grows with the length, not with its square.

### A kept change of the board walks each node of its tree once (2026-12-24)

- **The fault** (abscls-tj2zs): each kept change of the Analysis board made every path key before each node of its tree
  (`wholeLines` in `packages/analysis/src/kept.ts`). The main line's moves are nodes there, so the work grew with the
  cube of the line's length. The page stood still for that time.
- **The change:** a walk goes up from each node, and stops where an earlier walk passed. The nodes, their orders and
  their places in the array are the same as before.
- **Measured:** `boardAfter` alone, for one move added at the end of a made-up main line. One run in Node 26 timed the
  old code and the new, on a Windows machine with other work. It had no browser and no IndexedDB.

  | Moves in the line | Before | After |
  | --- | --- | --- |
  | 200 | 5.0 to 9.9 ms (7 times) | 0.5 to 1.3 ms (7 times) |
  | 800 | 107 to 174 ms (5 times) | 2.0 to 3.8 ms (5 times) |
  | 5,598 | 36.9 s (once) | 82 to 199 ms, and 796 ms once (5 times) |

- **Not taken:** a walk that stops at each kept node too. In a version 1 tree whose later line ends on an earlier line's
  way, it gives the nodes before that end the later line's order, so another variation can come first.

### An engine test fails on an engine that is not the lock's (2026-12-24)

- **The fault** (abscls-18hhm): `engineTests` took `static/engine` as it was. After a rebase onto a new
  `engine.lock.json` the folder holds the earlier engine until `npm run engine` runs, and the tests ran on it with no
  word. With Cyanotype's lock of engine-91ab0b7d and the files of engine-887be290, an engine test passed.
- **The rule:** an engine test fails when the manifest of `static/engine` is not the lock's. Its message names the first
  file that differs, then the command that fetches the right files. The rule compares each file's id, SHA-256 and other
  entries in the lock's order, then the protocol and the sizes. It does not see a file that someone changed by hand.
  `SKIP_ENGINE_TESTS=1` skips, as for missing files.
- **A local engine** counts as the lock's while the lock names it: the lock then has the local file's SHA-256, and the
  tests run on it. When the lock names the release again, they fail until the next fetch, unless the local file has the
  release's bytes. The manifest marks such a file (`released: false`), and the message says that it is a file on this
  machine. For a lock that names a local file, the command is `npm run engine`, because `--deploy` refuses the file.
- **The time:** the rule reads the lock and the manifest, and hashes no engine file.

### CI runs the partner cases of Cyanotype and Mistak (2026-12-25)

- **The fault** (abscls-x2dd.62): `partner-keep-failure.spec.ts` and `load-failure.spec.ts` defined 20 cases of the two
  sites only with `VITE_PARTNER_TEST=1`, which CI never set. A case that is not defined is not counted and not
  skipped, so a green run did not show that they were missing.
- **The cases are always defined.** Each needs the address of a build that takes a partner's pages
  (`CYANOTYPE_PARTNER_BASE_URL`, `MISTAK_PARTNER_BASE_URL`: `tests/partner-build.ts`). Without it, the case is skipped
  with the reason and the commands. In CI it fails.
- **CI:** `test (long)` on Linux makes the two builds in a copy of the checkout and runs the cases in its one Playwright
  run. SvelteKit builds and previews a site in one fixed folder, so a build in the checkout would replace the suite's.
  Windows leaves the cases out by their tag, `@partner-build`. `scripts/test-parts.test.mjs` checks both: a pattern on
  Linux that left the tag out would drop the cases from every job, and each run would stay green.
- **One Playwright run, not two:** the coordinators' merge script (`core/scripts/merge-site` in the repository hearth)
  takes the number of cases asked from the log's first run only, and would refuse a log with a second run as cut.
- **The check:** `scripts/env-cases.test.mjs` compares Playwright's list of cases with none of the tests' variables set
  and with all of them. A spec that defines a case under a variable makes the two lists differ. It cannot see a case
  that depends on the system, on a file, or on another value of a variable than the one it sets.
- **The time:** the copy and the two builds took 14 s in CI. The 20 cases took 302 and 312 s in two runs on a Windows
  machine with other work. Two cases of Cyanotype, which wait for a whole review, took 1.5 to 1.9 minutes each of that,
  on a game of three moves. They now review a game of one move, and took 54 and 56 s there. A build that drops the
  link's partner still fails both.

### The result cache forgets what it holds when a file is loaded (2026-12-25)

- **The fault:** the result cache (`packages/analysis/src/cache.ts`) notes a position that the store does not have, and
  asks the store for it again only after a put of its own. The two loads of a file (`keepAnalyses` in `files.ts` and
  `keepReview` in `reviewFile.ts`) wrote to the store past the cache. So the board said "Not analyzed yet." at a
  position whose result the file had just brought, until the page loaded again (abscls-o9esk).
- **Where a player met it:** an analysis file loaded in the Review tab, chosen or dropped. The tab opens the board with
  no new load of the page. The other ways load the page again, so they read the store anew: the board's own Load, and a
  review file in the Review tab. Those two keep the tab only while its memory holds records that the browser refused.
- **The other direction had the same fault:** the board showed the result that the cache held (256 visits) where the
  file brought a deeper one (1,024 visits). It showed the deeper one after a new load of the page.
- **The fix:** both loads write through `cachePutFile`, which then empties the cache's memory. The next reads ask the
  store, as after a new load of the page. A read that began before the load fills the emptied memory's old maps, so it
  cannot hide the file's results.
- **The cost:** the board that opens reads its line from the store, as at each load of the page. For a line of 300 moves
  (7,200 keys, none of them stored) such a read took 117 to 191 ms in headless Chromium. To forget the file's own keys
  alone took 2 ms for a file of 300 positions, and 0.4 s for one of 6,000 (Node 26). The whole memory goes all the same:
  the rule is simpler, and it loses nothing.
- **A browser that keeps nothing, and a full store:** no result is lost. The tab's memory (`packages/storage/src/db.ts`)
  holds each result that the browser refused, a file's too, and the next read finds it there. A store that fills up in
  the middle of a file keeps none of its results, and the tab's memory holds them all. One result could get lost: a
  search that ended while the file loaded, in a full store. A read before the refusal's end noted it as missing. So
  `cachePut` puts a refused result in the cache's memory again.
- **Checked** on Hedge School in headless Chromium with the engine off, before and after:
  `tests/board-stored-result.spec.ts`, "a file loaded in the Review tab". Cyanotype and Mistak share the Review tab
  and the cache. One run by hand on each showed the file's result in the same tab, so they have no case of their own.

### An address pasted over an arrival step: what each case does (2026-12-25)

The arrival steps load the page again for an address that opens a game (`openArrived`, abscls-6w2qz). Measured on the
three sites in headless Chromium 153.0.8010.12, over the working step of a shared review, with the address opened as the
address bar opens it:

- **A kept game's address, or another shared review's:** the page loads once, and the address opens as on a fresh load.
- **The same link again:** the page loads once, and the step shows again. The step had taken the link out of the
  address, so the same link is a change of the address too.
- **Back after a second link:** nothing loads, and the second step stays. Both entries of the history hold the bare
  `/review`. Back after a kept game's address loads the page once, and gives the Review tab.
- **An older tool's step** (`#tool=`, on Hedge School alone): a kept game pasted over it opens with one load.
- **A partner's step** that waits for the review: the game pasted over it opens with one load. This ran on Hedge School
  alone, as the other two sites have no partner.
  The partner's page gets the `ready` message and nothing more, as when the player closes the tab. The protocol has no
  message to the partner after `ready` when a review opens (`packages/import/src/partners.ts`), so the partner loses no
  answer.
- **The check:** `tests/arrival-address.spec.ts` pastes a second shared review, the same one again and a kept game, on
  the three sites.

### Six copies on the three sites move into packages (2026-12-26)

Each site's own copy of the same lines moved into a package ([design 29](../design/29-shared-packages.md), item 11), in
one commit each (abscls-shfz.18.25). `apps/` and `packages/` have 58 lines fewer.

- **To the site package:** the footer's links (`SiteFooter.svelte`), the header of Cyanotype and Mistak
  (`JamHeader.svelte`), the build's commit and address (`buildSite.ts`), and the card's text (`svgText` in `brand.ts`).
  The PostHog comment in `analytics.svelte.ts` names both jam sites' checks.
- **To the import package:** the userscript's two versions (`userscriptVersions.ts`).
- **The rule for a move:** it saves more lines than it adds, or a copy has drifted into a fault. So these stay in each
  site: the three routes of the tools' files, the notice of an out-of-date tool, the tools page, and the test's list of
  hosts that it may not reach.
- **What waits:** the four functions at the end of each site's `tools.ts`, and the userscript's author. An edit there
  changes `__USERSCRIPT_CODE__`, and each player with an installed userscript is told that it is out of date. They go
  with the next change of the page code.
- **Measured:** the three sites built before and after with the same settings, and compared file by file. Each HTML
  file and each CSS file is the same but for the hashes in file names and SvelteKit's build version. Each
  `bookmarklet.js` is the same to the byte. The `.user.js` and `.meta.js` files differ in `@version` alone, the build's
  time. In the scripts, the code differs in the footer's chunk and in the jam sites' layout. Each other changed chunk
  holds the same declarations, with other chunk numbers, another order of imports and other minified names.
- **The started pages,** which a comparison of the files cannot see: the two builds in headless Chromium at four
  widths have the same header, footer, accessibility tree, menus, consent banner and Support Us dialog, in 254 states.
- **The browser tests:** 74 cases passed in headless Chromium 153.0.8010.12, on the tools, Support Us, and the layout of
  each site's pages, menu and "Early Access" link.

### One rule for when a site's layout starts the analytics (2026-12-26)

- **The fault:** Mistak's layout started the analytics on `/import` with no game in the address. That page goes on to
  the tools and must count nothing ([design 22](../design/22-site-map.md)). The layouts of Hedge School and Cyanotype
  left the page out (abscls-5kvv2).
- **The cause:** each layout wrote the rule itself, and Mistak's copy had only one of its two conditions.
- **The change:** `layoutStartsAnalytics` in `packages/site/src/addressHash.ts` takes the page's route and the part of
  the address after its `#`. The three layouts call it. Hedge School and Cyanotype start the analytics where they did.
- **What went to PostHog,** in headless Chromium 153.0.8010.12, with a test that answers in PostHog's place: when the
  tools page takes 3 seconds to come, a page view and a page leave of `/import`. With no delay, on a local server,
  neither went (5 runs on Mistak's development server and 1 on its production build). So Mistak's count of `/import`
  before this change can hold visits with no game, from slow networks.
- **The check:** a case in `tests/analytics.spec.ts` on each site. The tools page waits there until the import page has
  had no request open for a second. With the import page's condition taken out of the rule, the case fails on each
  site's production build. It also fails where PostHog's client takes 6 seconds to come, which a fixed wait of 3
  seconds let pass.

### A flips table runs on GitHub's runner (2026-12-26)

A flips table is the proof that a new browser case fails when its cure is taken back (`scripts/flips.mjs`). It runs
in a workflow of its own, **Flips** (`.github/workflows/flips.yml`), started by `scripts/flips-github.mjs`
(abscls-jxc5.107). [working-notes.md](../working-notes.md), "The proof that a browser case can fail", has the call.

- **Why:** six reviewed tickets waited for their tables in one machine's queue, which a GPU job and the training run
  held most of, while GitHub's 20 places were free.
- **Why not a job of tests.yml behind an input:** GitHub lists a job that an `if` leaves out as skipped. Each run of
  Tests would then show an eighth job, and the coordinators' merge script refuses a run with a skipped job.
- **The table goes as an input's text.** GitHub takes 65,535 characters for all inputs, and the six tables have 1,491 to
  3,520 bytes. The start script turns an `.mjs` table into JSON first. The run and its log are public, so it checks the
  table's texts for private words before it sends them. It also looks for each run's spec file and each edit's text in
  the commit, with `flips.mjs`'s own function: a table with a wrong path took a run on GitHub to say so.
- **The run's number** comes with GitHub's answer to the start, only when the call sends `return_run_details`. Without
  it the answer was empty, and the first run had to be found by hand.
- **A result counts** only when the run ended as a success and its log shows this table, commit and variables. GitHub
  prints them in the log, as the environment of the step that runs the table. The number of runs and the commit alone
  were not enough: with `--run`, a table of nine runs got the PASS of another table of nine runs at the same commit. A
  run that was cut, or whose log has no result line, is a FAIL.
- **The variables** are only those that a build needs beside `check:all`'s own, such as `VITE_PARTNER_TEST=1`.
  `flips.mjs` gives each build the environment of its step in `check:all`, which wins over the shell's.
- **The start from a branch:** GitHub's documents say that a run by hand needs the workflow's file on the default
  branch. One push of a branch whose file had a `push` trigger registered the workflow, and a run by hand then worked
  from that branch, with the trigger taken out again. GitHub does not promise this. A release puts the file on `main`,
  and the question ends there.
- **Measured:** six tables passed at their tickets' commits, and one with a wrong `must` was red. The times are minutes.
  "GitHub" is from the run's start by hand to its end, and the wait for a runner was 0.1 in each run. The local waits
  are of the job of the same table in the machine's queue on the same day.

  | Table | Runs | GitHub | This machine |
  |---|---|---|---|
  | abscls-1z6s8 | 19 | 3.4 | 19 of work for an earlier commit. The next commit's job waited about 45 and never started |
  | abscls-5lhd4 | 15 | 3.9 | 121 of waiting, then 17 of work for 5 of the 15 runs |
  | abscls-k1zat | 9 | 6.2 | 127 of waiting |

  The coordinator stopped the three waiting or running jobs when their tables had passed on GitHub. An hour later,
  with three runs of Tests on GitHub's 20 places, five small tables waited there for 1 to 16 minutes.

- **What stays on this machine:** a case whose fault shows on Windows or in Segoe UI alone. The runner is Linux.

### A script names the specs that a branch can touch (2026-12-26)

abscls-jxc5.106. `node scripts/specs-for.mjs BASE` reads the commits from BASE to the head and the texts of the browser
specs. It names each spec that the diff changes, that imports a changed helper module, or that holds a text or a
`data-` attribute at a changed line, with the reason. In markup, the 3 lines on each side count too. A single word
counts only when it goes away from a changed line of markup.

- **What it was made from:** 12 branches with a failure of their own, with 14 specs that failed. 11 of the failures are
  from a branch's first red Tests run since 2026-11-18. A reviewer found the other one, abscls-vckbo's. In 9 of the 12,
  the branch had changed each spec that failed. Only 3 hold a spec that the branch did not change, so the rules for
  texts rest on few examples.
- **It names all 14,** one of them by chance: the layout case of abscls-8tl1.149 failed by a change of behaviour, and
  the script names `layout.spec.ts` for a text beside another change of that branch.
- **The length of the list** over the last 30 merges to `dev`: a median of 5 specs and at most 50, of 116. The next
  longest is 22. In 16 of the 30, a file that every page or every spec uses also gives "all of them", in words.
- **Files that no import leads to:** SvelteKit, Vite and Cloudflare Pages take `app.html`, the hooks, `_headers`,
  `_routes.json`, `vite.config.ts` and `package.json` by their place. Each gives "all of them" for its site, and the
  root's `package.json` and `package-lock.json` for every site. A moved page or component, and a changed file that the
  script does not read, have a note, so that "0 specs named" never stands alone for them.
- **A single word:** the first form of the script named no spec for one, and a new name for the button "Resign" gave "0
  specs". The rule for a word that goes away names 7 specs there. Over the 30 merges it adds 5 names, and 18 notes of a
  word that more than 10 specs hold. The same rule for the words in code too adds 41 names, such as for "and".
- **Capitals count.** Playwright finds a text without them, but a comparison without them adds 56 names over the 30
  merges, most of them for "The engine" and "The game".
- **The limit:** a text that more than 10 specs hold names none of them. A limit of 8 loses abscls-vckbo's case, whose
  text stands in 9 specs. A limit of 15 gives the same median and the same longest list.
- **Left out:** a rule by routes. No case needs it.

### A check stops without the worktree's own npm install (2026-12-26)

- **The fault:** Node and tsc look for a package in the folders above. In a worktree under `worktrees/` with no
  install, the type checks of `packages/record` and `packages/measure` and the unit tests of `packages/record` passed
  on the main checkout's packages, with exit code 0.
- **The guard** (`scripts/installed.mjs`): `npm run check:all`, `npm run engine`, the social card's script and the
  hub's board script stop at their start with exit code 2 and one line that gives the `npm ci` command. The two root
  tests that read a package fail with that line, and with no install at all they skip, as the Documents workflow needs.
- **The guard comes before the packages:** these scripts load them after it, with `await import()`.
  Node finds the file of each static import before it runs a line. With static imports, a clone that has no install in
  a folder above ended with Node's `Cannot find package` in place of the guard's line.
- **A finished install** has `node_modules/.package-lock.json`, which npm writes last. A run that was cut leaves
  packages without it.
- **An old install** has other packages in that file than `package-lock.json`. The guard compares each package's
  version, integrity, address and link, and lets an optional package be missing: npm leaves out those for other
  systems. Real installs of the lockfile for Windows, Linux and macOS pass. The guard takes about 3 ms.
- **Not the files' times:** Git writes `package-lock.json` anew at a checkout. Of its 44 changes so far, 26 changed no
  installed package, and a rule on the times refuses a right install after each.
- **Left out:** `npm run check` and `npm test` in a workspace, which would each need a line in every `package.json`.
  `svelte.config.js` is no place for the guard, because editors load it too. A site's `release-check.mjs` runs after
  each merge, also in a checkout with an old install.

### A push to a ci/ branch deploys no preview (2026-12-26)

abscls-63rj. A branch `ci/<issue id>` is pushed only to run a changed workflow by hand. **Deploy** ran on every push, so
abscls-hrrc's three pushes of such a branch made public previews on three Pages projects. `deploy.yml` now has
`branches-ignore: ["ci/**"]` on its push. [hosting.md](../hosting.md), "Test a change of a workflow", has the steps.

- **Tags:** with a filter for branches alone, GitHub starts no run for a push of a tag
  ([workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onpushbranchestagsbranches-ignoretags-ignore)).
  Before, a tag would have deployed too. The repository has no tags, and no deploy needs one, so no filter for tags
  brings that back.
- **The pushed commit's file decides,** not the one on `main` or `dev`. A `ci/` branch from a commit without the line
  still deploys.
- **A run by hand has no filter.** Deploy started by hand on a `ci/` branch deploys its previews, which a test of
  `deploy.yml` needs.
- **A workflow that is not on `main`:** GitHub's documentation of `workflow_dispatch` says that a workflow that has run
  once can start on any branch from the API or `gh`. That is what registered **Flips** ("A flips table runs on GitHub's
  runner", above): its first run came from a push, and the runs by hand followed with no file on `main`.

### Back to a page that took a link out of its address shows that page (2026-12-26)

Practice on the three sites and Hedge School's arrival step took the part after the `#` out of the address with
`history.replaceState(null, …)`. The null dropped the state that SvelteKit's router keeps in the history's entry. Back
to that entry then changed the address and left the other page on the screen (abscls-xkmk3).

- **Measured before the change,** on development servers in headless Chromium: open the page by a link, open About
  from the header, go Back, go Forward.

  | The page and its link | Hedge School | Cyanotype | Mistak |
  |---|---|---|---|
  | Practice, from a made-up link or the Analysis board's button | About stays | About stays | About stays |
  | The import page, a tool's game | About stays | goes to `/tools` | goes to `/tools` |
  | A game that opens on the board or the review (`openPage`) | right | right | right |

  Forward showed About each time, and no event to PostHog held a `#`.
- **The cure:** `takeHash` in the site package gives the entry its own state back (`history.state`) in the same call
  that changes the address. The router writes that state before it mounts a page, so it is there on each path: a load,
  a link inside the site, and a page that the tab's memory holds.
- **Why not SvelteKit's `replaceState`:** it is async, so the address changes only later, and the analytics' start
  would have to wait for it. It also keeps the old address, with the game, in the entry's state (`pageUrl`).
- **One tab has that `pageUrl` with `takeHash` too:** a tab whose memory holds its games, after a link is pasted over
  the page. `keepEntries` (`tabPage.svelte.ts`) gives the pasted entry its state by SvelteKit's `replaceState`, and
  `takeHash` keeps it. The state stays in the tab's own history. Only the router reads that address there: PostHog's
  client reads the page's address alone.
- **`openPage` keeps its null** (`packages/site/src/tabPage.svelte.ts`): it loads the page right after, and the router
  then starts anew on the entry.
- **What Back shows:** what a reload of the bare address shows. Practice shows its card without the link's start, and
  the import page goes to `/tools`, as on the jam sites before.
- **The checks:** `tests/back-address.spec.ts` goes Back and Forward over each page. It also notes the address at the
  analytics' start, in the page, at the start's own read of the internal traffic's flag. So it needs no timing: with the
  address changed one microtask late, the cases failed. `scripts/history-state.test.mjs` refuses a new call that gives
  the entry another state than its own. It names the two known places, `openPage` and the board editors (abscls-czrte).

### A run of a flips table can repeat its case (2026-12-26)

The key `times` in a run of a flips table runs the case that often on one build (abscls-4mw8g).
[working-notes.md](../working-notes.md), "The proof that a browser case can fail", says when to use it.

- **Why:** the case of abscls-0yol taps a button right after the page opens, and it raced with the page's start. It
  caught the old rule in its first table (Flips 51920350517) and missed it once in the second (51922447970). In a third
  table the tap missed the button in one of 20 runs (51923914407). Two tables of 12 runs did not show how often that
  came, and the repeats were copies of a run, written by hand.
- **One start of Playwright for each repeat,** and not its `--repeat-each`. Playwright writes the report at its end, so
  a repeat that hangs until the limit would lose the results of all. Its repeats also share a browser until one fails,
  and a race with the page's start can come out another way in a browser that is warm. This is from Playwright's source
  and was not measured. The cost is the start: a repeat took 2 to 3 seconds in abscls-0yol's table.
- **`minutes` stays the limit of one repeat,** and a repeat with no result ends the repeats of its run. If not, 20
  repeats of a case that hangs would take 100 minutes at the usual limit of 5, and GitHub's job ends at 75. A case that
  passes its own limit (`test.setTimeout`, 4 minutes in many specs) has no result either: 20 of those would take 80
  minutes. The cost: such a run does not say how often the case hangs.

### A push's Tests start after its Deploy (2026-12-26)

abscls-jxc5.114. A push to `dev` starts Tests (seven jobs), Deploy (four) and Documents (one) in the same second, and
GitHub runs 20 jobs at once for the organization. With two other runs open, the Deploy waited while its own push's Tests
took the places, and the next merge waited for the Deploy.

- **Measured** on the ten newest pushes to `dev` of 2026-12-26, from GitHub's API. "Held" is the jobs of all other runs
  that ran at the push. The replay takes the push's own Tests away, puts one waiting job in their place, keeps every
  other job's real times and allows 20 jobs at once. Times are in seconds after the push.

  | Push | Held | The Deploy's jobs start | The Deploy ends | Replay: start | Replay: end |
  |---|---|---|---|---|---|
  | `2418c09f` | 4 | 6 to 8 | 173 | 4 | 169 |
  | `ff4634cf` | 6 | 6 to 8 | 157 | 4 | 154 |
  | `495c484c` | 8 | 6 to 8 | 170 | 4 | 167 |
  | `289aad72` | 11 | 6 to 24 | 147 | 4 | 127 |
  | `cf4d3994` | 12 | 5 to 152 | 278 | 4 | 142 |
  | `d843f950` | 17 | 506 to 610 | 752 | 4 to 86 | 228 |
  | `df5d31be` | 17 | 7 to 166 | 320 | 4 to 35 | 189 |
  | `fd06a27d` | 18 | 145 to 448 | 550 | 4 to 60 | 162 |
  | `8fbdbd73` | 19 | 69 to 304 | 427 | 62 to 242 | 327 |
  | `155d998e` | 20 | 55 to 167 | 308 | 150 to 153 | 301 |

- **The change:** the job `after-deploy` in `tests.yml` waits for the Deploy of the same commit and branch
  (`scripts/after-deploy.mjs`), and the seven test jobs need it. A job that waits for another by `needs` holds no place,
  so the wait costs one place. It ends when the Deploy ends, green or not, after 3 minutes with no Deploy in GitHub's
  list, or after 15 minutes. The slowest of the ten Deploys took 12.5.
- **What it does not cure:** 19 or 20 places held by other runs before the push (two of the ten). Only free places
  before the push help there: a refusal in merge-site, which is in the repository hearth.
- **The replay is a model.** GitHub's times show up to 25 jobs at once, so its limit is not a sharp 20. Its
  documentation, as read for this change, does not give the order in which waiting jobs get places.
- **A run by hand** waits for no Deploy: the job leaves its steps out and ends. The seven test jobs still get their
  places after it, and not with it. The job runs there too, because GitHub lists a job that an `if` leaves out as
  skipped, and merge-site refuses a run with a skipped job.
- **merge-site must know the job first.** Its `judge` wants the browser tests' counts in the log of each green job.
  Called on a real run with a green job that has none, it refused the run: "the counts of after-deploy were not read".
- **Left out: `workflow_run`.** Its run is of the last commit of the default branch
  ([GitHub's documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run)),
  which is `main` here. A merge and a release look for the run of `dev`'s commit.
- **Left out: a workflow that waits and then starts `tests.yml` by hand.** The run would keep exactly seven jobs. But it
  starts on `dev`'s newest commit and not on the pushed one, and when the waiting job is lost, no Tests run at all.

### Back to a board editor that took a link's position shows the editor (2026-12-26)

abscls-czrte. The board editors were the last pages that dropped the router's state from the history's entry (the entry
above). Their shell took the position out of the address with `history.replaceState(null, …)`.

- **Measured before the change,** on development servers in headless Chromium 153: open `/editor#position=…`, open About
  from the header, go Back, go Forward. On Hedge School, Cyanotype and Mistak alike, Back gave the address `/editor` and
  left About on the screen. After the change, Back shows the editor, and Forward shows About.
- **The cure:** `takeHash`, in the one call of the shell (`BoardEditor.open` in `packages/review/src/editor.svelte.ts`).
  The address changes before the call returns, so the position is out of it when the analytics start on the next line.
- **What Back shows:** the position that the browser kept: the link's, with the player's changes to it.
- **The checks:** three cases of `tests/back-address.spec.ts`, one for each site. `scripts/history-state.test.mjs` now
  names one known place, `openPage`.
- **No test covers** a second link that the player pastes over an open editor.

### Back opens a page at its scroll place after a link's game left the address (2026-12-26)

abscls-jatcd. On a screen with a mouse the page scrolls in the frame's own area, and the frame kept the area's scroll in
`sessionStorage` under the router's address. That address still held the game that the page had taken out of the address
bar.

- **Measured before the change,** on development servers in headless Chromium 153, on the three sites: open Practice or
  the board editor by a link, scroll to 120 pixels, open About, go Back. The page opened at its top, and the tab's
  storage held the link's whole `#` part, for Practice, the editor, the Analysis board and the review. On Cyanotype and
  Mistak the import page's was there too (on Hedge School it was not read). Back was right to a page opened with
  no `#` part.
- **The cure:** the router's own `snapshot` (`$app/navigation`) keeps the place for each entry of the history
  (`packages/site/src/SiteFrame.svelte`).
- **What the frame keeps:** the entry's number and a place in pixels, in `sessionStorage`, until the tab closes. It
  keeps no address, game, position or name. The router keeps numbers of the same kind there for the window's scroll,
  as it did before. So the Privacy pages stay as they are.
- **Why the entry, and not the address with no `#` part:** two entries of one page can have two places, and an address
  gives them one. No address is kept, so no later page can put a game there. When the browser refuses `sessionStorage`,
  the router keeps the places in memory, so Back works in that tab. The earlier frame opened the page at its top there.
- **A tab that holds the earlier build's places** loses them at its first load of the new build: the frame removes the
  key, as its addresses can hold a game. Back then opens those older pages at their tops, once. A case on each site
  puts its earlier key in the tab and checks that the key goes.
- **A page opened at a place in it** (`/privacy#practice-games`) now opens there. The earlier frame set the area back to
  the top as the page loaded.
- **Back over a link to a place in the page** (`#`): the router takes no snapshot as such a link leaves an entry. On a
  screen with a mouse, Back then brought an older place of the entry, or left the area at the link's place, as the
  earlier frame always did. So the frame keeps the place that the link leaves, by the browser's key of the entry (the
  Navigation API), in the page's memory. Measured on Mistak's development server: a page left at 200 pixels, and then at
  500, opened at 340 and at 100 without this, and at 200 and 500 with it. After a reload between the link and Back, and
  in a browser with no Navigation API, the older place can still come.
- **What stayed right:** a reload, Back and Forward between pages, Back from another site, and a page opened anew at its
  top.
- **What is lost:** a player can add a `#` part by hand to the address of an open page. The router gives that entry no
  number, so a reload of it opens the page at its top. The earlier frame brought its place back.
- **Left as it was:** Hedge School's board editor is one line high until the engine's first answer. A place restored
  before it is cut to the top, with and without a link. On a touch screen, where the router keeps the window's scroll,
  the same happens. A review whose page is short while its game loads opens at its top too.
- **The checks:** `tests/back-address.spec.ts` opens each page by its link, goes Back, and reads the place with a mouse
  and on a touch screen. It goes Back over a link to a place in the Privacy page. It also reads the tab's whole storage
  after a reload. No test covers a browser that refuses `sessionStorage`: a script measured it.

### Copies on the Analysis boards and in the network specs become shared parts (2026-12-27)

- **What:** a clean-up (abscls-u50c9, and point 2 of abscls-7yqie), with no change of what a player sees or of a count:
  - `packages/site/src/BoardLines.svelte` holds the line for the network put back and the board's notice. The Analysis
    pages of the three sites and Openings each wrote both out. The review keeps `LinesOver.svelte`, which has other
    lines around the network's.
  - `packages/analysis/src/broughtCheck.ts` (`broughtProblem`) says why a board brought cannot open, for Cyanotype's and
    Mistak's Analysis pages. Each page gives its checks of a record and of a start, and its line for an engine that
    failed. It is in the analysis package because the error that it marks as a refusal (`refusedGame`) is there, and the
    site's package does not depend on the analysis.
  - `EngineSession` reads the pool that its GPU control is for from the control (`GpuControl.pool`).
  - `apps/hedgeschool/tests/network-choice.ts` holds the networks, the game and the hold of a network's file, for
    `network-failure.spec.ts` and `network-race.spec.ts`.
- **The GPU control's pool:** the session's own field and the control's pool were the same at every moment. One function
  set both, in one step, and an ended control stays in place until the next one. They could differ only with no
  manifest, and no pool starts without it.
- **The checks:** unit cases for `broughtProblem` (a record refused, a start refused, an engine that failed, and nothing
  to refuse). The four pages' old markup and the component, rendered in Node, gave the same HTML with no line, with
  each line alone and with both.
  The old and the new check, taken from the two pages' source, gave the same notice, count, report and next step in each
  combination of what is brought, the check's answer and the kept board. In Chromium 153 the old markup and the
  component make the same changes to the page, and a change of one line leaves the other line's element in place.
  `tests/network-failure.spec.ts` has a case on Openings with both lines.

### The last copies of the practice games' parts move to the packages (2026-12-27)

- **What moved:** the consent banner's check of whether it shows, a practice game's save and its stored game, the check
  of the Function in `release-check.mjs`, and the tests of the Function and of the stored game's shared fields
  ([design 29](../design/29-shared-packages.md)).
- **The Function's cases still run three times,** once for each site. A package reads no site's file, and a copy of a
  schema in the package could differ from the sites' migrations with no failure.
- **What stays in each site:** `saveUnfinished`, as each site's rules refuse other starts, and Mistak's check of its
  Function, which accepts a deployment before its database.
- **The layout tests:** the cases of the site's menu and of the Early Access link declined the consent on Hedge School
  alone, and measured Cyanotype and Mistak with the banner up. They now decline it on each site.

### A flips table that cannot come out right is refused before any run (2026-12-27)

abscls-x2dd.97. `flips.mjs` looked at `case` and `must` only after a run. Tables whose `must` stood in a helper, or
whose `case` was in two titles, took minutes on GitHub and then failed, with the change under test right. Both scripts
now look at the spec's text first (`lookAhead` in `scripts/flips.mjs`).

- **A right table is not refused.** A run whose title is known is refused when `must` is not in one line of the case,
  or when two plain titles that hold the `case` text both run. A run whose title is not known is refused only when
  `must` stands in helpers alone. Every other run goes on, and a line of the output names it when it was not checked.
  One limit is known: a case with a plain title counts as running after its describe has returned early. No spec has
  this.
- **An edit that leaves a syntax error is named, and not refused** (abscls-jxc5.133). Three runs of a table of 36 ended
  with "build failed" after 17.7 minutes, as their edit left an `if` with nothing after it. The look now parses the
  edited files with the parsers of the builds (rolldown's and Svelte's). It names a run only when the file parses
  without the edit. A run can want a build that fails, so this is a line of the output. The parsers are in
  node_modules, so `flips-github.mjs` finds the error before it starts GitHub's run, and the runner says that it did
  not check.
- **A `must` like `"keep-board.ts:44:"` inside a statement that fails at another line is refused with that line**
  (abscls-jxc5.146). Playwright 1.63 gives a failure the place of the innermost call in the tests' own files, and a
  call is at its name: `.toEqual(` at line 51 for the `expect.poll(` at line 44. A small run of 26 forms showed it. A
  throw in a poll's callback keeps its own line. `toPass` takes what its callback throws, but not a soft `expect`, nor
  what the callback does not wait for. So a line that can fail itself is left open, in a `toPass` too, and the "not
  checked" line names the matcher's. In the logs of 134 tables on GitHub, the look refuses none of the 981 lines where
  a case really failed, and it refuses the 3 runs that named line 44.
- **The first rule for a title that is not known was left out.** It refused the run when no line with `test(` opened a
  case that holds `must`. Small specs, run in Playwright, showed 11 forms of a right run that it refused, such as a case
  opened by another name than `test`, or made in another file. A failure counts only with its case's first line around
  it, by the indents. So the look goes from the line of `must` outwards, and a line that it does not know leaves the run
  open.
- **The look reads the spec by its lines and needs no package.** The Documents workflow runs the scripts' tests with no
  `npm ci`, and GitHub's runner starts `flips.mjs` before its own. A title is known when it is one plain string. Its
  case is sure to run when, by the indents, it stands in nothing but describes with such titles.
- **TypeScript's parser was built first and left out.** It also read the known parts of a title that is built when the
  spec runs, and which branch or loop holds a case. It settled about twice as many runs (below), and its tests failed
  where no package is installed.
- **`flips.mjs` now also refuses an edit whose text is not there once.** Before, that run failed and the others went on.
  So one refusal names every fault of the table.
- **Measured** on the browser specs at `31a58d9d`, whose 796 cases in the source are 1,471 when they run (Playwright's
  `--list`). 22,904 runs that name one case and a line that it holds once, or "passes": none was refused, 9,706 were
  settled and 13,198 went on with a line. Those are in a loop over the sites, for the most part. Of 1,171 runs that name
  an `expect` line outside the case, 612 were refused. In an earlier measure of 12,541 right runs the parser settled
  12,013, and the look by the lines 5,876.

### No unit or script test skips by the system (2026-12-27)

- **The fault** (abscls-x2dd.89): a case of `scripts/flips.test.mjs` skipped on each system but Windows. CI runs the
  script tests on Linux alone, so the case ran nowhere in CI. The coordinators' merge script then refused a green run of
  49 minutes for its one skipped test. No local check named it.
- **The check:** `scripts/system-skip.test.mjs` reads the unit and script tests of `scripts/`, `packages/` and the
  sites. It fails for a skip whose condition is the system: `process.platform`, `os.platform()`, `os.type()`, or a
  name in the same file that is made of one. A skip is the option `skip`, a call of `.skip`, or a `return` with no
  value at a case's start.
- **What stays right:** a skip for another reason. A skip for a program that is not there is right too, when the
  program's name differs by system (`skip: !existsSync(BASH)`).
- **Not in it:** the browser specs, which CI runs on Linux and on Windows.
- **A rule that reads text, not a parser:** the workflow Documents runs the script tests with no npm install, so the
  check takes no package. The test's header gives what it misses.

### The last copies of the partner and arrival code move to the packages (2026-12-27)

- **What moved:** the delivery of the review's Export menu, with "Save to …" (`reviewDelivery`), and Cyanotype's and
  Mistak's arrival steps of a shared review and of a partner's review ([design 29](../design/29-shared-packages.md)).
  The words for a link with no `record=` and the check of a link that loads a review (`reviewLoads`) are in one place.
- **The whole delivery is shared, not its partner case alone.** The three functions differed only in the site's
  store, link, file and partners, so one object of those parts replaces them.
- **Hedge School's arrival step stays its own.** It also takes a game from a tool older than the import page, and its
  first line and its line for a game that is not kept differ. One component would branch on the site or change words
  that a player reads.
- **The checks of a partner stay in `packages/import/src/partners.ts`** (design 18). The arrival step gets the site's
  receiving function whole, so no parameter turns a check off.
- **An empty `from=` with no record has one answer:** the link names a site that is not one of the partners. The
  import pages, and Hedge School's review, said that the link has no `record=`. An empty `from=` beside a record
  changes nothing: the record is imported.

### One switch turns on the partners' test of the three sites (2026-12-27)

- **Mistak had no partners' test on a preview.** Its `vite.config.ts` did not read the branch `partner_test`, so only a
  local build took a partner's local pages. No reason for that was recorded. Now it does (abscls-ha9od).
- **The decision is one function,** `setPartnerTest` in `packages/site/src/buildSite.ts`, which each site's
  `vite.config.ts` calls. A copy of the line in a third file would be a third place to get the branch wrong.
- **A unit test for each site loads that site's own `vite.config.ts`,** with no build: the setting is on for
  `partner_test`, and off for `main`, `dev`, other branches and no branch. A test of the function alone would not see a
  site that does not call it, or that sets the variable itself. A live site that has the setting on takes a page of
  the player's own computer as a partner.

### A refusal names the player's own word first, in quotes (2026-12-27)

- **The sentence starts with the word:** `"a9?" is not a move, a number or a result.` Before, it ended with the word,
  and a "?" of the player's looked like the site's own question (abscls-1vv8t). `refusedWord` and `quotedTag` in
  `packages/record/src/record.ts` write it for the three sites.
- **A tag, a link's komi and a file's komi keep their name first,** with the value in quotes after it: `the Komi tag
  "6000" must be from -5,052 to 5,052`. The sentence is about the tag, and "6000" alone does not say which value it is.
- **A text over 100 characters is cut there,** with "…" inside the quotes. At the end of the sentence a long text did no
  harm. At its start it would push the reason out of view.
- **A Unicode mark that turns the text's direction shows as U+FFFD,** the replacement character. At the end of the
  sentence it turned only the player's own text and the place after it. At its start it would turn the site's words too.
- **The rule for a "…" after 10 digits is gone** from `errorSentence` (the entry below). No refusal ends with Mistak's
  cut number now.

### A failure line ends once, and a review file has no size limit (2026-12-27)

- **`errorSentence` adds a period only to a text that does not end its sentence itself:** with ".", "?", "!" or "…",
  and any closing quotes or brackets after it (abscls-5papt). The texts that can end so are a partner's own words in
  its `failed` message, and a refusal that ends with the player's own text, such as a move with the mark `?` or `!`.
  A "…" right after 10 digits still gets a period: it marks a long number that Mistak cuts, and on the Analysis board
  another sentence follows it. A space or a line break at the text's end goes. Mistak's import page had the old rule
  in a line of its own (`ways.ts`), and calls `errorSentence` now.
- **A review file has no size limit, because no real file comes near a harm.** Measured in Node 26, not in a browser:

  | The file | Size | `JSON.stringify` | `readSiteFile` |
  | --- | --- | --- | --- |
  | The largest fixture (`hedgefund-review.json`, a whole game) | 1.4 MB | 55 ms | 34 ms |
  | 10 times its results | 14.3 MB | 0.1 s | 0.1 s |
  | 100 times its results | 142.7 MB | 1.3 s | 1.3 s |

  A partner's review takes both steps. A file that the player loads is parsed once more, to tell its kind: 1.8 s for
  the largest.
- **Real sizes, estimated from the fixtures' real results:** a game of 120 to 300 plies has 1.5 to 6.5 MB, and with
  1,000 more positions in its variations 14 MB (Hedge School), 38 MB (Cyanotype) and 28 MB (Mistak). The longest of the
  836,181 playtak games that Mistak reviews has 300 plies.
- **A limit would stand between two sizes that no player meets.** Mistak's review of a made game of 4,029 plies wrote a
  legal file of 159.5 MB, and it worked. The code's own words, "Invalid string length", come past about 537 million
  characters.

### A push does not repeat the green run of its commit (2026-12-27)

abscls-x2dd.73. A branch merges into `dev` by a fast-forward to a commit that has a green run of the Tests. The push
then ran the same seven jobs on the same commit again.

- **Measured** on the newest 60 runs of the Tests, from GitHub's list (`gh run list`), read on 2026-12-27: 23 of `dev`'s
  25 runs repeated a commit that had its run on a branch. A green run of `dev` took about 51 minutes (the median). One
  repeat differed from its branch's run: 52017863872 at `58823f04`, `test-windows (other)`, `site-leave.spec.ts`,
  "browserContext.close: Failed to find context". By its log that is a race of the case, and no fault of the merged
  code. The repeats took places of the 20 that the Deploys and the runs before a merge wait for.
- **No run of `dev` does more than a branch's:** `tests.yml` has no secret and keeps no artifact but a failure's. It
  starts by a push to `dev` or by hand, never for a pull request, so a run at the same commit ran the same workflow on
  the same files.
- **The change:** the job `after-deploy` first asks GitHub for a run that covers the push (`coveringRun` in
  `scripts/after-deploy.mjs`). It names that run in its log, its summary and its output `covered`, and the test jobs
  stay out. An empty output runs them: a failed call, a step past its limit or a lost runner.
- **The newest result decides.** A red or cancelled run that is newer than a green one at the commit is a doubt, so the
  Tests run. This costs nothing: of the 155 pushes to `dev` in the newest 400 runs (from 2026-12-08), 154 had a green
  run at their commit, and it was the newest result each time.
- **A run that is started again runs every job.** `58823f04` has a green run of its branch beside `dev`'s red one. A
  cover would turn that red run green with no test.
- **A covered run covers nothing.** It ends green with its test jobs skipped, so its conclusion alone would pass a
  commit that no job tested. So the script reads each job. It has a list of their names, and
  `scripts/test-parts.test.mjs` compares the list with `tests.yml`.
- **What is lost:** the second sample, which finds the cases that fail by chance. So the commit of a release gets one
  run by hand on `dev` before the question to the owner, and that run counts for the release.

### The Git hooks' tests run before a merge, with a stand-in for private-check (2026-12-29)

abscls-jxc5.142 and abscls-xsxxv. Only the workflow Documents ran the tests of the three Git hooks
(`scripts/commit-msg.test.sh`, `pre-commit.test.sh` and `pre-push.test.sh`). It starts at a push to `dev`, which is
after the merge. It also left out the cases of private words, because GitHub's runner has no planning folder.

- **The place:** a step of `test (long)` in `tests.yml`, before `npm run check:all`. A red case stops that job before
  the builds, and the run is red, so the branch does not merge. It is no new job, because `scripts/after-deploy.mjs` and
  the texts know seven test jobs. `scripts/test-parts.test.mjs` fails when the step or one of the files goes missing.
- **Documents no longer runs them.** A push to `dev` gets them from its own Tests, or from the green run of the same
  commit that covers it.
- **The stand-in:** with no planning folder, the tests put `scripts/private-check.stand-in.py` in the place of
  `private-check`. It answers as the real one does for the arguments that the two hooks give. So the cases see the lines
  and the paths that a hook hands over, and that a refusal or a failure of the check stops the commit. With a planning
  folder, the cases use the real one, which shows a change of its arguments or its output.
- **What needs the real one:** how it matches a whole word, and where it finds its list. A line `REAL ONLY` names each
  of these two cases in each file. The merge check of hearth (`merge_site.py`) does not count such a line as a skipped
  test: it counts lines such as `2 skipped`.
- **Checked** on Windows, not on GitHub's Linux. With the planning folder, 51, 120 and 33 checks passed. In a clone with
  none, 49, 117 and 33 passed. With the call of private-check taken out of the hooks in such a clone, 11 checks of
  commit-msg and 23 of pre-commit failed.

### The pre-push hook refuses a commit with a conflict marker (2026-12-29)

abscls-k8h0s. `git rebase` and `git am` run no pre-commit, so a conflict marker that came in by them passed the check of
`.githooks/pre-commit`. The hooks of hearth, the planning repository and the engine repository have the check at the
push since abscls-3yt3.96.

- **One walk.** `.githooks/pre-commit --pushed` looks for the markers in the diff of a git command, as hearth's does.
  The text from `export LC_ALL=C` to the message of the exec bit is hearth's, byte for byte, and
  `scripts/pre-commit.test.sh` compares it with planning's. The width check and the private words stay the sites' own.
- **`dev` and `main` commit by commit.** Their commits stay as they are, so a marker that a later commit takes out is
  refused too. A commit that origin's `dev` or `main` holds is not read again. A commit that only another branch of
  origin's holds is read, because that branch was read as one change.
- **Any other branch as one change** from its merge base with origin's `dev` (hearth takes origin's `main`).
- **A check that did not run refuses the push.** A failure of `gh` still refuses none.
- **The time** on the Windows machine, while other jobs held its threads. Each number is the median of ten pushes
  through Git to a bare repository on the disk, with a fake `gh`, the old hooks and the new ones in turn. A push of one
  commit to `dev` took 484 ms before and 664 ms after. A release of 21 commits took 310 ms and 304 ms. The first form
  started more programs and added 517 ms and 844 ms. So the hook leaves the refs that a clone lacks to
  `--ignore-missing`, and one `git rev-list` ends the look at a release.
- **Checked** on Windows, not on GitHub's Linux: 51, 129 and 102 checks of the three test files passed. With the walk
  taken out of pre-push, 51 of the 102 failed.

### A unit test's position is a whole one (2026-12-30)

abscls-l05f.51. On 2026-12-24 a rule of Cyanotype began to read the mover's hand. Three cases of `annotate.test.ts`
stood on `{ over: true } as Position`, with no hand. The type checks passed, the cases threw, and merge run 51385007582
failed.

- **One helper for each site.** `positionAt` in `src/lib/review/testing/position.ts` gives the site's own start position
  with the fields that a case sets. A field that `Position` gains is an error of the type check in that file.
- **The check.** `scripts/position-casts.test.mjs` refuses a cast to `Position` or `ReviewData` in a test file. Its list
  names the two casts that are meant. It does not see a cast to another type, such as `as never`.
- **Played over the history,** the rule finds 53 added casts in 25 commits, and none in the commits of the last 20
  issues.
- **The trial:** with a rule that reads the mover's hand, the cases on the helper passed. Three cases of
  `annotate.test.ts` from before the repair threw, as on 2026-12-24.

### The install of a browser has a time limit and a second try (2026-12-30)

abscls-l05f.57. In run 51588475067 (2026-12-24), the install of WebKit in `test-webkit` ran for 43 minutes, until the
job's limit cancelled it. No WebKit case ran.

- **It was slow, and it did not hang.** apt still fetched packages, at the 78th request after 43 minutes. The install
  steps of the ten newest green runs (2026-12-28 to 2026-12-30), in seconds:

  | Job | Browser's cache | Jobs | Median | Longest |
  | --- | --- | --- | --- | --- |
  | `test (layout)` | miss | 10 | 16 | 256, then 34 |
  | `test (long)` | miss | 10 | 21.5 | 32 |
  | `test (other)` | miss | 10 | 16.5 | 150, then 31 |
  | `test-webkit` | miss | 7 | 31 | 39 |
  | `test-webkit` | hit | 3 | 31 | 940, then 31 |
  | `test-windows`, each part | miss | 10 | 8 | 14, 9 and 10 |

- **The cause is one runner's way to one mirror.** In the three slow jobs, apt got 110 to 290 kB/s from the image's
  first mirror (`azure.archive.ubuntu.com`), in `apt-get update` and again in `apt-get install`. The other jobs of the
  same runs started in the same seconds and got over 10 MB/s from the same mirror. The slow jobs' other downloads (npm,
  the caches, Playwright's browser) were fast. The image's list of mirrors (`/etc/apt/apt-mirrors.txt`) changes to the
  next one after an error or a stall of 15 seconds, and a slow mirror is neither.
- **Decided: two steps in each job.** The first has `continue-on-error` and a limit of 4 minutes on Linux and 2 on
  Windows. The second runs when the first failed or reached its limit. It has 10 minutes for Chromium, 25 for WebKit
  and 5 on Windows, and its failure fails the job.
- **On Linux, the second step first ends what is left of the first.** At a step's limit, the runner ends only the
  step's shell on Linux (`NixKillProcessTree` in its `ProcessInvoker.cs`). npx lives on, and so does the root `apt-get`
  with its lock. The step then runs `dpkg --configure -a`, takes the first mirror out of the image's list and installs
  again. apt keeps the packages that it has.
- **The cache cannot replace the system packages.** The image lacks 9 packages (22 MB) for Chromium and 187 (140 MB)
  for WebKit. After a hit, the step's whole time is theirs. So `--with-deps` stays in each run.
- **Checked** in WSL, on the image's Ubuntu 26.04, with the two WebKit steps' own commands, real apt, dpkg and sudo, and
  a stand-in for the slow mirror. The first try was ended as the runner's source does it, but sooner. The second try
  passed after a cut in `apt-get update`, in the fetch, while dpkg unpacked (48 packages were half done) and while it
  set packages up (176). With no cleanup, it failed at once on apt's lock. With no mirror that answers, it failed with
  apt's errors.
- **Checked on GitHub** in one trial (run 52700515463, commit f2828151, in no branch): a slowed first try with a limit
  of 1 minute, then the second try as it stands. The limit cut each first try in its download, and all three jobs then
  installed and started their browser. On Linux, the first try ended 12 to 13 seconds after its limit and left apt at
  work. The second try ended it, and took 19 seconds for Chromium and 55 for WebKit, with 5.5 and 3.5 MB/s from
  `archive.ubuntu.com`. On Windows it took 9 seconds. Not run on GitHub: a cut in dpkg's work, and the limits of 4 and
  2 minutes.
- **`flips.yml` stays as it is.** Its install is one step with no limit of its own. No merge waits for that workflow.

### The pre-push hook refuses a made-up branch name and a private word (2026-12-30)

abscls-l05f.109. A branch went to origin under a made-up name that nobody needed (`abscls-gpaeg-packages`). Its push
started a Deploy, only the owner can delete the branch, and nobody had looked for private words before it.

- **The name.** A new branch is an issue's id alone, `ci/<name>`, `dev`, `main` or `partner_test`. `NEW_BRANCH_OK=1`
  lets another name through. The refusal does not print the name, which can hold a private word.
- **The names so far.** Of the branches in the runs of Deploy and Tests that GitHub lists, on origin and in the merges,
  the rule would have refused six. Five were trials or proofs of a workflow (`abscls-ch8v.1-fakefault`,
  `abscls-jxc5.35-skip`, two `probe/...` and `deploy-test`), and `ci/<name>` is their form now. A test of Deploy itself
  needs the switch, as `ci/` starts no Deploy. The sixth is `abscls-gpaeg-packages`.
- **The private words, commit by commit.** A word that a later commit takes out stays public. A commit is new when
  neither the remote's refs of the push nor a branch of that remote's that the clone knows holds it. This differs from
  the conflict markers' range on `dev`, which reads again what only another branch of origin's holds: such a word is
  public already. The remote is the one of the push, not always origin: the origin of a clone of a clone is a folder on
  the same disk, which holds commits that nobody pushed.
- **No `--diff-filter` in that `git log`.** With it, Git leaves out a commit that only deletes a file or changes none,
  and its message was not read. The paths come from `--raw`, as a merge's own pure rename has no diff.
- **One call of private-check for a push.** Its rule for the sites' copyright line takes exactly `path:number`, so the
  commit cannot go in there. The number counts the lines of the whole push, and the hook turns it back into the commit
  and the line for a refusal.
- **A ref line is read from its end.** Git gives the hook the pushed commit as it was typed, and
  `git push origin 'HEAD@{0 seconds ago}:refs/heads/dev'` has blanks in it. The hook read its fields from the start, so
  no part of it saw the commit. The conflict markers' part had this fault before too.
- **No word in an error either.** The text of an error can hold a path with a login. private-check reads that text
  first, and the hook leaves it out when private-check itself failed.
- **A new branch at a URL** is read from its first commit on, as Git knows no branch of a URL's. On the Windows machine
  that took 22 seconds, and it was refused for 19 old lines with the copyright holder's name. So push to `origin` by its
  name.
- **The time** on the Windows machine: the median of ten runs of the hook alone, the old and the new in turn, with a
  fake `gh` and the real private-check.

  | Push | Before | After |
  | --- | --- | --- |
  | 1 commit to `dev` | 239 ms | 547 ms |
  | 20 commits to `dev` | 364 ms | 971 ms |
  | 1 commit on an issue's branch | 198 ms | 503 ms |
  | 20 commits on an issue's branch | 297 ms | 1138 ms |
  | A release, with no new commit | 123 ms | 566 ms |

- **Checked** on Windows, not on GitHub's Linux: `scripts/pre-push.test.sh` passed its 200 checks with the real
  private-check and 199 with the stand-in. With the old hook, each refusal's cases failed. Over the last 200 commits of
  `dev`, the check refused none.

### A partner's exchange runs in the Tests workflow, and its script is gone (2026-12-30)

abscls-l05f.82. A script checked a partner's whole exchange with Cyanotype by hand, on a build with the partners' test
on. It ran only when somebody thought of it, and never for Mistak.

- **Its checks are browser cases** in `apps/hedgeschool/tests/partner-exchange.spec.ts`, for both sites, from one
  description of each site (`partner-sites.ts`). They have the tag `@partner-build`, so "test (long)" runs them on the
  builds that it makes for that tag. Two of the 13 checks had a whole case before, and two a part of one.
- **The partner that does not answer** takes no minute now: Playwright's clock moves on by twice 30 seconds, and the
  case checks that no message shows after the first.
- **The two halves of the exchange are two cases,** so a failure names its half. The case of the kept review sends the
  stored one. The case of the link checks the save page's message by its type, its protocol, its file's name and its
  file's format. Then it sends that file back in a browser context with no game, as the script did: the review opens
  with the file's results and no search.
- **A full store has its own case** for a kept review on the two sites (`partner-keep-failure.spec.ts`). With blocked
  site data the store does not open. With a full store it opens and refuses each write, the save page's own too.

### A local Playwright call that names no test stops (2026-12-30)

abscls-dgazn. A script passed an empty file filter to Playwright, and Playwright ran the whole suite: 1,685 cases, for
54 minutes before anybody looked. Outside CI, a call with no spec file, no `-g`, no `--last-failed` and no `--list`
now stops in half a second, with exit code 1 and one line. `HS_WHOLE_SUITE=1` asks for the whole suite.

- **The guard stands in `playwright.config.ts`** (`apps/hedgeschool/scripts/whole-suite.mjs`). Each caller loads the
  config, whatever its command, and the check on the sites' addresses in CI is there already. A global setup would do
  the same later, from one more file. A worker process loads the config too, but its command line is not Playwright's
  `test` command, so it judges nothing.
- **A project alone names no test.** Workers give `--project=chromium` by habit, with a file or without, so it does not
  tell a run on purpose from a mistake. `scripts/site-suite` of the planning repository runs the whole suite in this
  form, so it needs the variable.
- **Two more forms ran the whole suite unseen,** and stop now: an empty filter beside a real file (an empty pattern
  matches every file), and a file after a `--` that reaches Playwright (it takes no filter from there).
- **`--last-failed` with no earlier run** in `test-results/` still runs the whole suite: Playwright then applies no
  filter.

### The browser specs have one copy of their shared helpers (2026-12-31)

abscls-exgr. Specs of the three sites held copies of the same helpers. Only test files changed, and the list of cases
is the same as before: 1,734 in Chromium and 45 in WebKit.

- **`apps/hedgeschool/tests/exports.ts`** holds the Export menu's `choose` and `savedExport`, the clipboard's text,
  `literal`, and a shared review's intro with its texts.
- **A file that a test makes** comes from `asFile` in `review-file.ts`. It takes the file's text, not an object: one
  case loads an exported file again, and its text must stay as it was saved.
- **Mistak's address has a file of its own,** `mistak-address.ts`, and seven specs no longer read it from the
  environment. Three of them load nothing else of Mistak's review. With the address from `mistak-review.ts`, each of
  the three took 34 to 65 ms more to load (medians of 11 loads).
- **The case of a board kept at its komi** writes the board with `keepBoard`, from a static file of the site. Its own
  copy wrote it from the About page.

### A script that writes a kept file refuses an engine that is not the lock's (2027-01-01)

abscls-0yysk. The engine tests had this rule since 2026-12-24, and the scripts took `static/engine` as it was.

- **One function gives a lock's entry as the manifest has it** (`manifestEntry`, `engineLock.ts`). It copies every field
  but where the bytes come from and lie (`source`, `dir` and `file`). The engine step writes it and the comparison reads
  it, so a new field of the lock is in both with no second list. For the three locks the manifest's entries are the
  same as before, apart from the order of their fields.
- **The comparison is in `node-engine.mjs`** (`lockFault`, and `assertLockEngine`, which throws). These call it:
  Hedge School's `test-fixture.mjs` and `home-replay.mjs`, Cyanotype's `board-fixtures.mjs`, `selfplay.mjs` and
  `home-replay.mjs`, Mistak's `archive-check.mjs`, and the set-up of Mistak's threat in the browser tests
  (`mistak-review.ts`).
- **The measuring scripts do not call it:** those in Hedge School's `scripts/measure/`, and Cyanotype's
  `practice-forms.mjs`. They have no option for the engine, so `static/engine` is the way to give them another one.
- **The lock has one type** (`Lock`, `engineLock.ts`). The lock's checks (`CheckedLock`) and the Notices page
  (`PageLock`) each take the part that they read.

### The browser specs' other shared helpers have one copy too (2027-01-01)

abscls-revd. This is the rest of the work of abscls-exgr, above. The cases and what they check are the same,
and so are the lists: 1,775 cases in Chromium and 45 in WebKit.

- **`site-store.ts`** reads and fills the browser's store of a site: `stored`, `keptResults` and `putResults`. The last
  two came from `cyanotype-review.ts`, which specs of all three sites imported for them alone. A store that does not
  open now fails the read at once, where the copies of `stored` waited until the case's limit.
- **An analysis file** comes from `analysisFile` in `keep-board.ts`, beside `boardShows` and the two `WIDTHS`.
  `networks.ts` has `GONE`, the network file that no lock ships.
- **The room of the last review's link** is `lastRoom` in `script-hold.ts`.
- **What a page asks of its workers** (abscls-og5k) comes from `recordRequests` and `sentRequests` in
  `engine-fault.ts`, for the two specs that only recorded it: `network-race.spec.ts` and `practice-start.spec.ts`. The
  case of a kept start that no game reaches expected no command to the bot, and passed with a record that recorded
  nothing. It now also expects the rules' check of that start in the same record.
- **The patches that do more than record stay apart.** `check-failure.spec.ts` holds a request with `answerRequests`.
  `deleted-start.spec.ts`, `cyanotype-notes.spec.ts` and `review-again-moves.spec.ts` need the worker itself: its
  reply, its late replies, or whether it is a new one. `failFirst` in `keep-board.ts` also patches a page on screen
  and a whole browser context. `cyanotype-import.spec.ts` counts workers across a load, which no other spec does.
- **A review with an older mark** (abscls-tihq): `earlierReview` with `named: false` now removes the file's own search
  too, so Mistak's spec uses it as it is. The files that it makes are the same as before, byte for byte.

### The early specs read the room's box, and the last copied helpers have one copy (2027-01-01)

abscls-k8a20. Test files alone. The cases are the same: 1,775 in Chromium and 45 in WebKit.

- **No room for a last review** was checked with `toBeHidden()`, in `cyanotype-review-early.spec.ts` and
  `mistak-review-early.spec.ts`. The row of the room is `invisible` where the room is kept too, and Playwright takes
  that for hidden, so the check passed on a page that keeps the room for nobody. It now reads the row's box, which is
  null with no room. The row itself is in every prerendered Review tab, so a count of it would say nothing. The case
  of a kept last review reads the box after the check that nothing shows, as that check also passes with no room.
- **The removal of earlier results in another tab** is `removeInAnotherTab` in `site-store.ts`, for the three specs that
  had it. Mistak's review-file spec had a copy that did not read the store after the removal. The line "Reading the
  game with the engine's rules…" is `reading` in `script-hold.ts`.
- **The raw reads of the games** in `check-failure.spec.ts`, `cyanotype-games.spec.ts` and `practice-komi.spec.ts` are
  `stored`. It answers no keys for a store that is not there, where the copies waited until the case's limit. Each of
  these cases has made the store before it reads it.

### The width check names the code's wide comments (2027-01-01)

abscls-jxc5.171. `scripts/doc-widths.mjs` refuses an added line over 120 characters in a `.ts`, `.mjs`, `.js`,
`.svelte` or `.css` file when the line holds a comment alone. Before, no check read the code, and a branch came back
from its review for four such lines.

- **The rule is read from the line's start,** with no parser. Against TypeScript's parser, over the 133,151 lines of
  script in the repository, it misses no comment line, and takes 5 lines for comments that are text in a template
  string. None of the 5 is over the width.
- **Measured on the 300 commits of `dev` before it:** it names 369 added lines, in 97 commits, and each is a comment.
  336 of them are 1 to 5 characters over.
- **A comment after code does not count.** The same commits added 19 such lines over the width, by 1 to 22 characters,
  and no comment of theirs is over it by itself. Four more lines hold a comment's mark in a string or a regular
  expression, and only a parser can tell these from the 19.
- **Where it refuses:** the pre-commit hook, and the light checks of a branch (planning's `scripts/sites-checks`), which
  ran this script on the branch's range before. The workflow Documents names the lines and stays green, because its
  range is on `dev` already and can hold a branch from before the rule.

### The width check refuses a log's entry of another heading level (2027-01-02)

abscls-x2dd.137. `scripts/doc-widths.mjs` refuses an added heading in `docs/decisions/*.md` that has another level than
the log's entries, and prints the line to write. Three commits gave an entry of `product.md` the heading `##` in place
of `###`, two on 2026-12-29 and one on 2027-01-01. Later commits mended them.

- **An entry is a heading with a date in it.** Each of the 667 entries has one, two of them not at the end. The log's
  level is the one that most of its entries not in the commit have.
- **A part of an entry** may have a deeper heading, with no date in it. No log has one today. A heading above the
  entries' level is refused with a date or without, because it ends the entry before it. The log's title may change, and
  a log with no entry yet refuses nothing.
- **It refuses on GitHub too,** where a comment's wide line is only named. The fault stays in the log until a commit
  mends it, and nobody reads the lines of a run that passes. The mend is one line, and a red run of Documents stops no
  merge. No branch on GitHub had such a heading when the rule came.
- **What another level costs:** nothing stops. `rebase-dev` looks for an entry that is there twice, and for one with no
  text, in `###` headings alone, so it is silent about a `##` entry. `decision-log-merge` compares whole heading lines,
  so it joins an entry with `##` and its mended copy with `###` as two entries.
- **Measured on the 200 commits of `dev` before it that touch a log:** it refuses the three entries above and nothing
  else. On a commit that adds an entry to `product.md` (1.6 MB), the check takes 137 ms, and 95 ms before (the medians
  of 20 runs each, in turn).

### The browser tests run in four parts (2027-01-02)

abscls-g25jy. The jobs `test` and `test-windows` of `tests.yml` have a fourth part, `recovery`, which comes out of
`other`. In the 14 full green runs of 2027-01-01 and 01-02, `other` took 50 to 70 minutes, and no other part over 48.

- **What it holds:** 38 spec files about what goes wrong (the engine, the store, the network or the site fails,
  something is refused or cannot be read, a page is left while it loads) and about what the browser keeps. The list is
  `RECOVERY_SPECS`, beside `LONG_SPECS`. `other` still takes every file that no list names.
- **The list is one YAML value over several lines,** in double quotes with a `\` at each line's end. The reader in
  Playwright's bundle (yaml 2.9.0) and PyYAML 6.0.5 both give the list with no blank in it. A name that a reader took
  otherwise would lose no case: the patterns of `recovery` and of `other` take the same variable, so the name's file
  only moves to `other`. `scripts/test-parts.test.mjs` ran on 41 other written forms of the list. It fails each form
  that one of the two readers reads as another list.
- **The files' times** come from the logs of eight of these runs, by the end time of each case. The minutes of browser
  tests, as the mean and the range:

  | System | `recovery` | `other` after the split | `other` before |
  | --- | --- | --- | --- |
  | Linux | 28.8 (27.4 to 30.2) | 30.4 (27.1 to 33.6) | 59.3 (54.6 to 63.7) |
  | Windows | 29.7 (27.6 to 31.2) | 31.5 (27.3 to 34.8) | 61.2 (55.0 to 66.0) |

  The first two columns are worked out from the files' times. No run has had the four parts yet.
- **Two more jobs for each run:** nine, of the 20 that GitHub runs at a time for the organization. A simulation took
  its runs at random from the eight runs, with their jobs' times, and left out the jobs of Deploy and Documents. The
  minutes from a run's start to its last job's end, as the median:

  | Runs at the same time | Seven jobs: mean, slowest run | Nine jobs: mean, slowest run |
  | --- | --- | --- |
  | 1 | 64, 64 | 45, 45 |
  | 2 | 66, 68 | 46, 46 |
  | 3, in the same minute | 65, 68 | 55, 74 |
  | 3, each 10 minutes after the last | 65, 68 | 49, 56 |
  | 4, in the same minute | 74, 100 | 62, 82 |

  So a run alone is expected to be about 19 minutes shorter, with `layout` as its longest part. Only when three runs
  start in the same minute does the last one end later, by about 6 minutes: seven of their 27 jobs wait.
- **The limit stays at 90 minutes** until runs have shown the new parts' times.

### The scroll place holds in four more cases (2027-01-02)

abscls-fv2yf, after abscls-jatcd. Six small cases were open. Headless Chromium 153 showed each fault in 5 of 5 tries on
a development server of Hedge School, with a mouse and by touch unless the list says otherwise. The cures are in
`packages/site/src/SiteFrame.svelte`, so the three sites have them.

- **A link to a place in the page, a reload, then Back,** with a mouse: the page opened at an older place, 60 pixels in
  place of 700. The browser's own entry of the history (the Navigation API) now keeps the place, where a map in the
  page's memory did. The entry loses it when the page is hidden or goes, as the router then takes a newer one. After
  another load, Back over both entries finds the place too, where the page opened at its top.
- **A jump between two games that the tab's memory holds:** the other game's place stayed. These entries share one
  number of the router, which then does nothing. The frame brings the place from the browser's entry at `hashchange`.
  Each navigation keeps the place in the entry that it leaves, so a game that another page left has its own place too.
- **A reload at the end of a page below 640 pixels, with the consent notice open:** 2,444 pixels in place of 2,746. The
  notice's room comes a frame after the page. A cut place now comes again with that room, and nothing moves it later.
- **A reload of Practice while its engine loads:** the top in place of 120 pixels. The reload stops the engine's load,
  Practice shows one line, and the router then takes the places again. The page now keeps its height from `pagehide`.
  WebKit stops a load before `pagehide` (`packages/site/src/leaving.ts`), so this cure should not reach Safari. No
  case ran there.
- **Left open: a `#` typed by hand, then a reload,** which opens the page at its top. The router gives a typed entry no
  number, and drops what the browser's entry holds as it starts.
- **Left open: the first two cases in a browser with no Navigation API.** They need a store of the frame's own.
- **The checks:** cases of `tests/back-address.spec.ts`. Each failed on the earlier frame.
