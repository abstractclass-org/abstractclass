# Working notes

How to work and test on this machine. Each note is a lesson that holds from session to session. Add a note when you
learn one, and remove a note when it stops being true. The work itself is in beads (label `site`).

- **Where the commands run:** `npm ci` at the repository's root, and the site's commands (the npm scripts, the
  scripts in `apps/hedgeschool/scripts/`, Playwright) in `apps/hedgeschool`. The scripts in the root's `scripts/`
  (the repository's own checks, README.md) run at the root. The shared packages' type checks and tests run in each
  package's folder, or all from the root: `npm run check --workspace=packages` and `npm test --workspace=packages`
  (design 29).
- **A site's unit tests need its engine files.** Run `npm run engine -- --deploy` in the site's folder first, and again
  after a rebase that brings a new `engine.lock.json`. Without the files, or with files that are not the lock's, each
  engine test fails, and its message gives the command to run. To test a local engine, put its file (`local` or
  `engines`, `packages/engine/src/fetch-engine.mjs`) and its SHA-256 in the lock. Then run `npm run engine` without
  `--deploy`, which refuses such a file. To run the other tests alone, set `SKIP_ENGINE_TESTS=1`: the engine tests then
  skip. A new engine test takes its `test` from `@abstractclass/engine/testing/engineTests.ts`. The packages' tests
  need no engine files. The scripts that write a file which the repository keeps (`test-fixture.mjs`,
  `board-fixtures.mjs`, `selfplay.mjs` and each `home-replay.mjs`) and Mistak's `archive-check.mjs` refuse such files
  with the same words. The measuring scripts run on the engine that is there.
- **A check needs the worktree's own npm install.** Without it, the check stops or fails with one of two messages:
  `no finished npm install here` or `the npm install here is not package-lock.json's`. Stop this checkout's previews,
  run the `npm ci` command that the message gives, then run the check again. (On Windows, `npm ci` fails on a folder
  that a running program holds, and leaves a half install.) The reason: Node and tsc look for a package in the folders
  above too. For a worktree in `worktrees/`, those are the main checkout's. So with no install, a half one or an old
  one, a check can pass or fail for that tree. `scripts/installed.mjs` guards `npm run check:all`, `npm run engine`, the
  social card's script and the hub's board script. It also guards the root scripts' tests that read a package, but with
  no install at all those tests skip. Nothing guards `npm run check` and `npm test` in a workspace, a site's build and
  the browser tests. Run `npm ci` at the root before them, and again after a rebase or a merge that changes an installed
  package in `package-lock.json`.
- **Before a commit, run `npm run check:all` at the root.** It runs the Tests workflow's checks before its browser
  tests, with the workflow's settings (the list is in `scripts/check-all.mjs`), and its last line gives each step's
  result. It takes minutes and builds the site: start it through `scripts/machine run` in the planning folder. Its
  engine step refuses a local engine file, as the deploy does. When a site's engine step fails, only the steps that need
  that site's files are skipped: its unit tests, its builds and the checks of those builds.
  Its step `site-test` includes the label snapshot of Hedge School's stored reviews
  (`src/lib/review/labels.snapshot.test.ts`). A change of the shared analysis or review that moves a quality label
  fails it. To update the label snapshot on purpose, see the test's header, and give the reason in the commit message.
- **The Git settings of this repository's checkouts.** The worktrees share the main checkout's settings, so these run
  once, in the main checkout, and a worker does not run them:
  - `git config core.hooksPath .githooks` turns on the three hooks. The commit-msg hook refuses a subject or a body line
    over 72 characters (CLAUDE.md in the planning folder, "Commit messages"). A body line of one word, such as a URL,
    may be longer. It also refuses a message with no blank line after its subject. Both hooks refuse a private word: a
    login, a host name or an address of the owner's machines. The commit-msg hook checks the message. The pre-commit
    hook checks each line that the commit adds and each path that it adds, renames or changes. Each hook shows the word
    as `<private>` in its message. The planning folder's `scripts/private-check` finds the words. Its list is
    `.machine/private-words` in the planning folder's main checkout, out of Git, so each machine keeps its own list. A
    clone with no planning folder around it, a machine with no list and a shell with no python skip this check. On a
    machine with no list or no python, each hook says that the check is off. The pre-commit hook refuses a staged
    Markdown line or comment line over 120 characters (below). It also refuses a staged file that starts with `#!` at
    mode 100644, and gives the command that sets the mode to 100755: `git update-index --chmod=+x -- <file>`. Git for
    Windows stages each new file at mode 100644, so the hook refuses the first commit of each new script. It also
    refuses an added line that is a conflict marker: seven `<`, `|` or `>` at the first column and then a blank, or
    seven `<` or `>` alone. A text that shows a marker indents or quotes it. A refused commit is not made: correct the
    message, the lines or the mode, and commit again.
  - `git rebase` and `git am` run no pre-commit, so the pre-push hook looks for the conflict markers again. It refuses
    the push, and names the commit, the file and the line. It reads each new commit of a push to `dev` or `main` by
    itself, so a marker that a later commit takes out is refused too. Take the marker out in the commit that added it,
    with `git commit --amend` or a rebase. Any other branch is read as one change from its merge base with origin's
    `dev`, so there a later commit can take the marker out. A commit that origin's `dev` or `main` holds is not read
    again. The hook also refuses a push when this check did not run.
  - The pre-push hook refuses a new branch on origin with a made-up name, because the push of a branch starts a Deploy
    and only the owner deletes a branch there. The name is the issue's id and nothing after it (`abscls-l05f.109`), or
    `ci/<name>` for a test of a workflow. `dev`, `main` and `partner_test` pass too. `NEW_BRANCH_OK=1` before the
    command lets another name through. A branch that origin has, a tag and a deletion pass.
  - The pre-push hook also refuses a private word, because the repository is public and a pushed word stays public. It
    reads the message, the added lines and the paths of each commit that is new to the remote, so a word that a later
    commit takes out is refused too. It names the commit, the file and the line. Take the word out in that commit, with
    `git commit --amend` or a rebase. It skips the check where the two other hooks do, and refuses the push when the
    check did not run. It does not read the content of a binary file, a commit's author, the name of a branch or a tag,
    or a tag's message. Push to `origin` by its name: for a new branch at a URL the hook reads the whole history, and
    refuses the words that are public there since before the list.
  - The pre-push hook's last part never refuses a push. For a push to `dev` while a run of the workflow Tests on `dev`
    is not completed, it names each such run (its id, its commit and its start) and the command that watches it. A push
    to `dev` cancels no run, because Tests has a group for each commit, so each commit keeps its result. When `gh`
    fails, the hook warns that the check did not run, and the push goes ahead.
  - `git config merge.decision-log.driver "git merge-file --union --diff3 %A %O %B"` turns on the union merge of
    the decision logs (`.gitattributes`, docs/decisions/README.md). A rebase over another branch's new entry then
    keeps both entries, with no conflict. So add each entry at the end of its file. Two edits of the same lines give
    no conflict either: after a rebase, read each earlier entry that both branches changed.
- **The documents wrap at 120 characters.** The workflow Documents refuses an added Markdown line over 120 characters
  in a push to `dev`. A table row, a line in a code block and the length of a URL do not count. The pre-commit hook
  runs the same check on each commit. To check a branch: `node scripts/doc-widths.mjs origin/dev` at the root.
- **The code's comments wrap at 120 characters too.** The same hook and the same command refuse an added line over 120
  in a `.ts`, `.mjs`, `.js`, `.svelte` or `.css` file when it holds a comment alone. Code, markup, strings and a
  comment after code on its line do not count, and the workflow Documents names such a line but does not refuse it.
- **Each entry of a decision log has the log's heading level.** The same hook, command and workflow refuse an added
  heading in `docs/decisions/*.md` that has another level than the log's entries, and print the line to write. An
  entry is a heading with a date. A part of an entry may have a deeper heading, with no date in it, and never a higher
  one.
- **Each block of the owner's steps is complete.** Start each block of steps that the owner follows with its marker:
  a paragraph in bold that starts with the words "The owner's steps" (as in docs/hosting.md, section 5), or a heading
  that holds "owner's steps". Each step names its URL, its clicks (the menu words in bold, as the page shows them) and
  its values in the step itself. A step does not send the owner to another section, design or site for what to do. A
  link for information may stay beside it. `npm run check:all` runs `scripts/owner-steps.mjs`. In a block, it refuses
  the phrases that send the reader elsewhere, such as "as section 5 does", "repeat the" and "the same as". It does
  not read steps outside a block, so the marker is the writer's work.
- **After a deploy, check the site:** `node scripts/release-check.mjs <base URL>` in the site's folder,
  `apps/hedgeschool` or `apps/cyanotype` (docs/hosting.md, "Deploy, check and roll back"). In a worktree, run
  `npm ci` at its root first. Node looks for `node_modules` in the script's folder and in each folder above it. So a
  worktree in `worktrees/` with no `node_modules` of its own takes `@abstractclass/site` and `@abstractclass/engine`
  from the main checkout. The check then runs the main checkout's shared code, and each line that comes from the
  checkout says `(from this checkout)`.
- **The owner plays in this browser** (Edge, the local build): practice games and reviews of their own. Before a
  test that plays, save the keys that it changes (`hedge-school:practice-*`, the review's display settings) and the
  games' ids, and put them back after. Read the state again before each test: the owner plays between them.
- **Edge starts only with `HS_EDGE=1`,** and only the owner sets it: an Edge that a worker starts signs a new profile
  in to the owner's Windows account and syncs the owner's extensions. Every script that can start a browser goes
  through one gate, `scripts/edge.mjs`. The layout test does too. Only the gate gives Edge's program. Without the
  variable, a script refuses Edge with a message that names the variable, and a browser list is Chromium alone by
  default. A new script that starts a browser uses the gate.
- **The layout test** (`npm run test:layout` in `apps/hedgeschool`) is every spec file of `tests/`. With
  `--project=chromium` it runs in Chromium alone. Without it, `load-notice.spec.ts`, `engine-leave.spec.ts` and
  `site-leave.spec.ts` run in WebKit too, which needs `npx playwright install webkit` once. A branch runs only the
  specs that it touches: `npm run test:layout -- --project=chromium tests/narrow.spec.ts tests/layout.spec.ts:415`.
  Give `tests/layout.spec.ts` the line of a case. Keep the `tests/`: `layout.spec.ts` alone would also match a file
  such as `review-layout.spec.ts`. CI's Tests runs every spec on the commit that merges, on Linux and on Windows, and
  that run decides the merge.
- **The whole suite runs here only with `HS_WHOLE_SUITE=1`.** Outside CI, a call with no spec file, no `-g`, no
  `--last-failed` and no `--list` stops at once (`scripts/whole-suite.mjs`). An empty file filter counts as none, also
  beside a real one. A `--project`, a `--shard` or a `--grep-invert` alone names no test.
- **The specs that a branch touches:** commit, then run `node scripts/specs-for.mjs origin/dev` at the worktree's root.
  - It names each spec that the commits can touch, with a line and the reason. A spec can read a text beside the line
    that you changed. Do not give the line to Playwright: it runs a case only by the line where the case starts.
  - Read the notes below the names too. A file that every page uses gives "all of them". For a text that more than 10
    specs hold, a moved file and a file that the script does not read, find the specs yourself.
  - It does not see a change of behaviour, a changed class, or a text that a spec writes with other capitals. Add the
    specs that you know.
- **The address of the layout test** is by default the owner's preview on port 4173. A worker sets `BASE_URL` to its own
  preview (another port, or a Cloudflare preview). Set it in the job's environment. From Git Bash:
  `BASE_URL=http://127.0.0.1:5216 MSYS_NO_PATHCONV=1 scripts/machine run … --windows -- cmd /c "npx playwright test …"`.
  Do not write `set "BASE_URL=…"` in the text after `cmd /c`: from Git Bash, its quotes reach cmd with backslashes, cmd
  does not set the variable, and the tests go to port 4173 with no error. The project `edge` comes only with
  `HS_EDGE=1` (the note "Edge starts only with `HS_EDGE=1`"). `npx playwright test --list` shows the tests with no
  browser, and shows the project `edge` only with the variable.
- **The tests on Cyanotype:** the tests that open a Cyanotype page run only when `CYANOTYPE_BASE_URL` gives the address
  of a running Cyanotype preview. They are the specs `cyanotype-*.spec.ts`, and the Cyanotype cases of other specs,
  such as `analysis-file-network.spec.ts`, `analysis-own-via.spec.ts`, `analytics.spec.ts`,
  `corner-card.spec.ts`, `editor-typed-early.spec.ts`, `engine-measure.spec.ts`, `exports.spec.ts`,
  `kept-games.spec.ts`, `kept-lines-failure.spec.ts`, `komi-limit.spec.ts`, `last-move-result.spec.ts`,
  `layout.spec.ts`, `narrow.spec.ts`, `not-kept-note.spec.ts`, `notices.spec.ts`, `review-walk.spec.ts` and
  `unread-line.spec.ts`. A spec
  that has such cases reads the variable, or takes `CYANOTYPE` or `noReview` from `tests/cyanotype-review.ts`. Outside
  CI, without the variable, Playwright skips them with no error: their lines in the output show `-`, not `ok` or `✓`.
  In CI, a run with no variable stops before any test (`apps/hedgeschool/playwright.config.ts` gives the reason). The
  Tests workflow builds Cyanotype in each run, starts its preview on port 4174 and sets the variable. To run the tests
  here, build Cyanotype: `npm run engine`, then `npm run build`, in `apps/cyanotype`. Without the engine's files, the
  tests that need them skip with a message. Start Cyanotype's preview as in the note "The local server", in
  `apps/cyanotype` and on a port other than Hedge School's. Then set `CYANOTYPE_BASE_URL` to the address of that
  preview, in the same way as `BASE_URL` (the note above on its address). The tests do not serve a build themselves,
  because a stale build would pass with no message.

  The cases with the tag `@partner-build` need a second build of Cyanotype or of Mistak, which takes the pages of a
  partner's test site. `CYANOTYPE_PARTNER_BASE_URL` and `MISTAK_PARTNER_BASE_URL` give the addresses of the previews of
  these builds. Without its variable, such a case is skipped outside CI and fails in CI. `noPartnerBuild` in
  `tests/partner-build.ts` gives the commands that make the build and start its preview.
- **The proof that a browser case can fail:** a case that passes on the right code has shown nothing until it fails on
  wrong code. `scripts/flips.mjs` shows that for the runs of a table. Each run changes a text of the site, builds the
  site in a worktree of the runner's own, and names the line of the spec where the case must fail. A run whose `must`
  is `"passes"` is a control. Keep the table out of the repository. This one takes away the storage of a game:

  ```json
  [{ "name": "not-kept", "sites": "mistak", "spec": "mistak-practice.spec.ts",
     "case": "a start brought while a game is in progress", "must": "storedRecords(page)).toEqual([setAside])",
     "edits": [{ "file": "apps/mistak/src/lib/practice/game.svelte.ts", "after": "export async function saveUnfinished",
                 "text": "return keepGame(text, parseRecord(text));",
                 "to": "return parseRecord(text) && \"no-such-game\";" }] }]
  ```

  When a check of several lines gets a wrong value, it fails at the line of its matcher's name: the line of `.toEqual(`
  at the end of an `expect.poll(`, and not the line of `expect.poll(`. Name that line in `must`. The scripts look at
  this only for a `must` with a file and a line number, not for a text.

  Commit the case first, and push its branch. Then run the table on GitHub, out of this machine's queue. TABLE is the
  table's file, and REV is the commit that holds the case:

  ```sh
  node scripts/flips-github.mjs TABLE --commit REV
  ```

  The script starts the workflow **Flips** (`.github/workflows/flips.yml`), waits for its end, and prints the result as
  its last line, with the number of the GitHub run. Start the script as a background shell: a table takes longer than a
  call of the Bash tool may. When the script is stopped, the GitHub run goes on, and the same call with `--run ID` waits
  for it. The ID is the number at the end of the address that the script prints first.

  For some runs of a larger table, add `--only NAME,...` with their names. GitHub gets these runs alone, and the last
  line of a PASS says how many runs were left out. `--run ID` then needs the same `--only`. A control counts only when
  it is one of the names.

  The last line says one of these:
  - **PASS:** each run of the table, or each one that `--only` names, did what it must.
  - **FAIL with names:** these runs of the table did not. The line of each run, above the last one, says why: a failed
    `npm ci`, build or preview is no result of the case. A red GitHub run keeps its logs for a week
    (`gh run download ID -n flips`).
  - **FAIL with another reason** says nothing about the case. When the GitHub run was cut, make the call again. When
    GitHub did not give the run or its log, make it with `--run ID`.
  - **refused:** this table was not tested, and the line says why. For example, the table names a spec file or a text
    that is not in the commit, or `--run ID` is a run of another table. A private word is refused too, as the table and
    its log are public on GitHub.

  Both scripts look at the table before any run, in the files at REV with each run's edits. They refuse a table with a
  run that cannot come out right, and name each such run:
  - **`case`:** two titles of the spec hold its text. `--grep` reads the names of the file and of the describes too, and
    does not see capitals. When a case's title begins another case's title, no text finds it alone: change its title
    in the spec.
  - **`must`:** no line of the case holds it, or more than one does. A check in a helper is not in the case. Name its
    line as `"FILE:LINE:"`, which the refusal gives.
  - **`"FILE:LINE:"`:** the file or the line is not there, or the line is in a statement that fails at another line. The
    refusal names that line.
  - **`edits`:** a file is not there, or it does not hold the text exactly once.

  These refusals need no package, so they are the same on GitHub's runner, but for the statement that fails at another
  line. For that one, and for each edited `.ts`, `.mjs`, `.js` and `.svelte` file, the look uses the parsers in this
  machine's node_modules. An edit that leaves a syntax error is not refused, and a line "a syntax error by the edit"
  names its run, file and line. Correct the edit, unless the build has to fail.

  The look knows a case whose title is one plain string, in
  no loop and under no condition, in a spec with no `test.only`. What the spec's text leaves open is not refused, for
  example a title that is built in a loop over the sites. The look then refuses a text in `must` only when helpers alone
  hold it. Else the run goes on, and a line "not checked before the start" names it. That line also names a
  `"FILE:LINE:"` in a statement of several lines that can fail there and at its matcher, such as a call in a poll's
  callback. It gives the matcher's place: write that one in `must`, unless you mean the call. No look at the text shows
  that another check, before the line that `must` names, now stops the case: only the run shows that.

  A case whose fault shows on Windows or in Segoe UI alone stays on this machine: `node scripts/flips.mjs TABLE` in one
  job of `scripts/machine run` (2 threads). There too, `--only NAME` does one run of the table again. The headers of the
  two scripts give the other keys and options.

  PASS says where each case failed. It does not say why, so read these in the table and in the last line:
  - **Each edit** changes only the behaviour that the line checks. An edit that breaks the whole page also makes the
    case fail at the first line that looks at the page.
  - **"no control"** in the last line names the runs whose case did not pass on the right code in this call. Such a case
    could fail with no edit too. Add a control for it, or find the case in a run of the suite on the same commit.
  - **A `must` with a file and a line number** (`"mistak-practice.spec.ts:325:"`) can name a line outside the case, such
    as a helper's. Read that line. For a `must` with no line number, the runner takes only a line of the case itself,
    and only when no other line of the case holds the text.

  One run shows that a case can fail, not that it always does. A case that acts right after a page opens, or that reads
  two things one after the other, can race with the page. Give its control and its fault repeats: `"times": 20` in a run
  runs the case 20 times on the run's build. The run is as it must only when each repeat is. Its line then says
  `20 of 20: ` and where the case failed or that it passed, or for example `19 of 20 did; repeat 7: passed`. A repeat
  took 2 to 3 seconds in one table (abscls-0yol). `minutes` is the limit of one repeat. A repeat that passes it, or the
  case's own limit (`test.setTimeout`), ends the repeats of its run, and the line says how many were not run. GitHub's
  job ends at 75 minutes, and a table that is cut there has no result. So give a slow case fewer repeats.
- **A layout in Linux's font (DejaVu Sans):** the Tests workflow runs on Linux, where `system-ui` is DejaVu Sans. It is
  much wider than Windows' Segoe UI: a row that fits here can wrap in CI (abscls-s36t, "The header keeps its height,
  in Linux's font too" in `docs/decisions/product.md`). To measure a page in DejaVu Sans on this machine:
  1. Copy WSL's Ubuntu fonts `/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf` and `DejaVuSans-Bold.ttf` into a
     temporary folder outside the repository:

     ```sh
     wsl -e sh -c 'cd /usr/share/fonts/truetype/dejavu && cp DejaVuSans.ttf DejaVuSans-Bold.ttf /mnt/c/…/'
     ```

  2. Launch Chromium in a Playwright script with the `chromium` project's `launchOptions` from
     `apps/hedgeschool/playwright.config.ts`, as `apps/hedgeschool/scripts/gpu-check.mjs` takes them. Before the
     page's first load, give it two `@font-face` rules through `page.addInitScript`: the family `DejaVu Sans`, each
     font as a data URI (`data:font/ttf;base64,…`), at weight 400 and at weight 700. Add the rule
     `html, body { font-family: "DejaVu Sans" !important; }`. When the init script runs, the page has no element
     yet: `document.documentElement` is null, and an append then fails inside the page with no error in the script.
     So the init script waits for `DOMContentLoaded`, then appends a `<style>` element with the three rules (`css`):

     ```js
     await page.addInitScript(css => document.addEventListener("DOMContentLoaded", () => {
       const style = document.createElement("style");
       style.textContent = css;
       document.documentElement.appendChild(style);
     }), css);
     ```

     The script runs again at each load, so the style also reaches the pages that a navigation opens.
  3. Before each measurement, wait for `document.fonts.ready`: until the fonts load, the page draws in Segoe UI. The
     layout test's `settle()` does not wait for the fonts: to measure through the test's `sweep()`, add that wait to
     `settle()` for that run.
  4. Check that the fonts took effect: Chrome draws the header's site name (`header a[href='/']`) in DejaVu Sans.
     Chrome's DevTools protocol names the font that draws an element: in a CDP session of the page, after
     `DOM.enable` and `CSS.enable`, `CSS.getPlatformFontsForNode` gives the family `DejaVu Sans` for the name's node.
     A data URI that the browser refuses leaves Segoe UI with no error, and the measurement is then Windows' again. On
     Hedge School's About page, the name is 166.2 pixels wide in Segoe UI and 190.3 pixels in DejaVu Sans.

  This changes only the measurement. To draw a spec's pages in DejaVu Sans, the layout test's too, set
  `HS_TEST_FONTS` to the folder of the first step instead: `apps/hedgeschool/tests/page-log.ts` then loads the two
  fonts in each page of a case's own context. Without the variable, `npm run test:layout` and `scripts/site-suite` use
  this machine's fonts.
- **A page's boxes in two builds:** `apps/hedgeschool/scripts/compare-boxes.mjs` opens one page in two builds of a site
  and compares the box of each element at each window width from 320 to 1,280 pixels, in the system's font and in
  DejaVu Sans. Run it for a change of a shared width, a font size or a container query, and before the cure of a layout
  shift. Pictures at a few widths do not show the same: a fault of Mistak's review stood only in windows of 321 to 332
  pixels, between two pictures (abscls-241j5). A report that says "the same at the usual size" names its run: the site,
  the page, the two builds and the widths.

  ```sh
  cd apps/hedgeschool
  export HS_TEST_FONTS=<the folder with the two DejaVu Sans fonts>
  node scripts/compare-boxes.mjs mistak review https://dev.mistak.pages.dev ../mistak/build
  ```

  - **The command:** the site (`hedgeschool`, `cyanotype`, `mistak`), the page, then the build before and the build
    after. A build is an address or a build's folder, which the script serves itself. The page is `review` (the stored
    review at its last move), `practice` (a game in progress), `analysis` (the board at the start) or the path of
    another page with no slash before it (`about`). The engine is off. It takes about a minute. For a quick look,
    `--widths 320-420` gives a range and `--step 4` a step, and the output then says that it left widths out.
  - **In a browser place:** the script starts its own browser, so a worker runs it through `site-browser` (in the
    planning repository's `scripts/`), here with the worker's port 4200:

    ```sh
    site-browser --port 4200 --site mistak --coord site-coord -- \
      node scripts/compare-boxes.mjs mistak review BEFORE AFTER --port 4200
    ```

    `site-browser` has no place without a server: it also starts a development server, which the comparison does not
    use. Keep its `--site mistak` for a page of each site: that server is then on port 4240, and the folders of the two
    builds take 4200 and 4201.
  - **How to read it:** each element where a change begins has two lines (the 20 with the largest differences, then a
    count of the rest): its text, what is another between its two boxes at the widest difference (sizes and places in
    pixels), then its runs of widths and its name. One count gives the other elements of both builds that differ: what a
    wider box holds, what a higher text pushes down, and the boxes that grow around it. An element that stands in one
    build alone is `only in` that one. One cause can name a few elements, such as a bar and the two cards beside it. A
    second change inside an element that is named is only in the count: mend the first and run it again. Each difference
    of 0.01 pixel or more is one: a build against itself has none.
  - **The exit code:** 0 is no difference, 1 a difference, and 2 a page that could not be compared. After a 2 nothing is
    known, also when a line above it names no difference. The last line says what was compared, or after a 2 why it was
    not.
  - **The waiting:** a width is read when two frames in a row have the same boxes, with the transitions ended. At 15
    widths over the range the script looks again 300 ms later, and a box that changed in that time ends it with 2. A
    change that comes later, or only between those widths, is not seen. `--again 300` looks again at each width. It adds
    5 minutes, so give it a range.
  - **The way back:** the page is loaded at the first width, and the window then grows. At the end it gets narrower
    again, over about 20 of the widths: those 15, and the ends of the runs of differences (at most 30, the largest
    differences first). The two builds are compared there too, with the same second look. A `NOTE` names a build that
    has two layouts at one width, by the way that the window came there. Cyanotype's review has them on purpose: the
    hands' panel keeps its corner where no other one gives a larger board.
  - **One load for all the widths:** a layout that is chosen only at the load is not seen. Mistak's review has the same
    boxes when it is loaded afresh (12 widths from 320 to 1,280 pixels, both fonts).
  - **What it does not see:** colours and opacity, what covers or cuts a box (`z-index`, `overflow`), a text that
    changes, is cut or moves inside its box, a part that the styles draw with no element (`::before`), what an SVG
    drawing holds (the board's pieces: the drawing is one box), another text size of the browser, another window height
    (`--height`), and each state that it was not given, such as an open menu or another move.
- **A larger text size in a test:** start Chromium with `--blink-settings=defaultFontSize=20`, which is Chrome's setting
  "Large" (24 is "Very large"). `apps/hedgeschool/tests/text-size.spec.ts` shows how. A style `html { font-size: 20px }`
  on the page is not the same: a media query in rem does not read it, so the page keeps the breakpoints of 16 pixels.
- **A spec in Linux's Chromium:** a font swap does not give all of Linux's text. Linux's Chromium draws some fonts
  at whole-pixel advances: Fira Code (the sites' `font-mono`, the same web font on every system) is 8 pixels a
  character at 14 pixels, and still 8 at 0.9 of that size, where Windows draws 8.4 and 7.56. So a text's width on
  Linux is not proportional to its size (abscls-vgrk: Cyanotype's table names, which `fitNames` makes smaller, were
  cut in CI). No setting of Windows' Chromium gives whole-pixel advances: `text-rendering` and the switches
  `--disable-font-subpixel-positioning` and `--font-render-hinting=full` change nothing. To run a spec in the real
  Linux Chromium, in WSL's Ubuntu, with no `sudo`:
  1. Put a Linux Node in WSL: the `linux-x64` archive from `https://nodejs.org/dist/`, unpacked in a folder of the
     WSL home (for example `~/vgrk/node`).
  2. Install Playwright's Linux shell with the repository's own Playwright, from WSL:
     `~/vgrk/node/bin/node node_modules/playwright-core/cli.js install chromium-headless-shell` at the repository's
     root. It goes to `~/.cache/ms-playwright`.
  3. The shell needs three libraries that WSL's Ubuntu does not have. Download them without installing them, and
     unpack them: `apt-get download libnss3 libnspr4 libasound2t64`, then `dpkg -x <file>.deb libs` for each. Set
     `LD_LIBRARY_PATH` to `libs/usr/lib/x86_64-linux-gnu` for each run. `ldd` on the shell's `chrome-headless-shell`
     then finds every library.
  4. Serve the site's build from WSL: the Windows `node_modules` has no Linux `vite`, so `vite preview` does not
     start there. A static server of a few lines in Node does: the file, else the path with `.html`, else the path's
     `index.html`, else `404.html` (the sites' `adapter-static` fallback), on the worker's own port. WSL's network is
     apart from Windows' unless `.wslconfig` mirrors it, so the server and the browser both run in WSL.
  5. Run the spec with the Linux Node from WSL, in `apps/hedgeschool`:
     `node ../../node_modules/@playwright/test/cli.js test <spec> --project=chromium` with `BASE_URL` (or
     `CYANOTYPE_BASE_URL`) at the WSL server. The run takes the `chromium` project's launch options as on Windows.
     Start it through `scripts/machine run --wsl`.
- **A page's code runs after `page.goto` returns.** `page.goto` returns at the load event, and the sites' prerendered
  pages start their code after it. So when a test writes the browser's storage after `page.goto`, then reloads, the
  first load's code can still read that storage before the reload replaces the page. A slow answer to the reload, as
  under the machine's load, keeps the old page running. Write the storage with `page.addInitScript` before the first
  load (`keepBefore` in `tests/keep-before.ts`). An init script runs again on each later load: where that
  does harm, wait for something that only the page's code shows, such as Practice's settings card, before the write
  (`keepGame` in `tests/practice-komi.spec.ts`). A test that types into a prerendered field waits the same way
  (abscls-6i5k).
- **A failing case's page log:** each spec imports `test` from `tests/page-log.ts`, and the step `spec-page-log` of
  `npm run check:all` refuses a test file that does not. For each case that fails, the log keeps the pages' errors,
  console errors, failed requests, HTTP errors and crashes: `page-log.txt`, beside the screenshot in the case's folder
  of `test-results`. It reads each browser context of the worker: the case's own, a `beforeAll`'s, and one that the
  case opens itself. The first case of a file also has what its `beforeAll`'s pages did, at times before 0 s. A case
  whose `beforeAll` failed gets the file and its attachment too. A script of the site that does not load leaves a
  page with only the header: the log then names the request. A case that ran without the page log (a spec that took
  Playwright's own `test` by `import()`, or from a helper) fails the run at its end, with its name and the import to
  use (`tests/page-log-reporter.ts`). A command line's `--reporter` replaces the config's reporters, and then this
  check and the skip check do not run. For a JSON report, set `PLAYWRIGHT_JSON_OUTPUT_FILE` to its file instead: the
  config adds the JSON reporter to its list.
- **A promise that fails with no catch** is a page error on every page that the page log reads. PostHog's client
  cancels the browser's report of it, so `tests/page-log.ts` runs a script in each page that keeps the report
  (`reportRejections`). A browser that a case launches itself has neither the page log nor the script.
  A page error fails no case by itself: a case that allows none listens to `pageerror`, and expects no error. The
  run's end lists each case that passed with a page error (`tests/page-log-reporter.ts`). Some are intended, such as
  those of the load notice's cases, which block the page's code.
- **A case that skips itself** fails a run with `CI` set, and only such a run: [hosting.md](hosting.md), "A run that is
  red by a skip". For a case that a site lacks, write `if (site.name !== "Mistak") test("...", ...)`, as
  `scripts/site-skip.test.mjs` refuses a `test.skip` or a `test.fixme` by the site alone and names its line.
- **A unit or script test never skips by the system.** CI runs these tests on Linux alone, so
  `scripts/system-skip.test.mjs` refuses such a skip and names its line.
- **The local server and a build:** stop the server before `npm run build`, then start it again. A build under a
  running server can stop it (a page asks for `_app/version.json` while the build replaces it).
- **The local server:** `node ../../node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort`
  in `apps/hedgeschool` (npm puts Vite in the workspace's `node_modules` at the root), again after each build. It
  stops with the session. The owner opens it from other devices through Tailscale: Vite then takes the machine's
  Tailscale name from the user environment variable `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS`. The name stays out of
  the repository.
- **Local builds leave `VITE_POSTHOG_KEY` unset** (`VITE_EDITION=early npm run build`), so that test visits do not
  reach PostHog ([hosting.md](hosting.md), section 4). The browser cases that read PostHog's events need a server with
  a key. On a server without one, such a case fails at its first look at the events and names the variable
  (`tests/posthog.ts`, `answerPostHog`).
- **A development server for the browser cases** needs the variables of `scripts/check-all.mjs`'s builds, with the
  made-up key (`TEST_POSTHOG_KEY` there). These are the whole commands, each from the root of the repository, in Git
  Bash, after `npm ci` and after `npm run engine` in the site's folder. Hedge School:

  ```sh
  cd apps/hedgeschool && VITE_EDITION=early VITE_STORE_PRACTICE_GAMES=on \
    VITE_POSTHOG_KEY=phc_TEST0000000000000000000000000000000000000000 \
    node ../../node_modules/vite/bin/vite.js dev --host 127.0.0.1 --port 4180 --strictPort
  ```

  Cyanotype:

  ```sh
  cd apps/cyanotype && VITE_EDITION=early VITE_STORE_PRACTICE_GAMES=on \
    VITE_POSTHOG_KEY=phc_TEST0000000000000000000000000000000000000000 \
    node ../../node_modules/vite/bin/vite.js dev --host 127.0.0.1 --port 4181 --strictPort
  ```

  Mistak:

  ```sh
  cd apps/mistak && VITE_EDITION=early VITE_STORE_PRACTICE_GAMES=on \
    VITE_POSTHOG_KEY=phc_TEST0000000000000000000000000000000000000000 \
    node ../../node_modules/vite/bin/vite.js dev --host 127.0.0.1 --port 4220 --strictPort
  ```

  Give the tests the addresses in `BASE_URL`, `CYANOTYPE_BASE_URL` and `MISTAK_BASE_URL`. A worker takes its own ports.
  Open the pages once before the first run: two of Cyanotype's cases failed on the first visits to a new server, and
  passed on the next run. After an edit of a site's or a package's file, the server makes the first pages that open
  load a second time. A case can then fail for that reason alone, also after an edit that changes nothing. Open the
  pages once after each edit, and run the case with such an edit as a control. `error-page.spec.ts` and
  `load-notice.spec.ts` need a build: they stop the files under `/_app/immutable/`, which a development server does not
  have.
- **This machine is often loaded** by the engine repository's training: its speed numbers are no baseline then.
  Compare two builds in pairs: each pair is one build's set of runs, then the other's, back to back, and the build
  that runs first takes turns. Before each set, read the machine's state (`scripts/machine status` in the planning
  folder, `abstractclass-org`). A change counts only where every pair agrees, and where the gain is at least the
  spread between sets of one build. Chrome's trace gives each task's thread time, which the wait for a processor does
  not change.
- **Measuring speed in a browser:** a measuring script takes its tools from `scripts/measure/speed.mjs`. Do not
  write them again. Its tests are in `speed.test.mjs`. `review-first-frame.mjs`, `review-start.mjs`,
  `review-sweep.mjs` (a sweep's tasks, two builds in pairs), `review-hidden.mjs` (a review in a tab in front and in a
  hidden tab, in Chromium, and in Edge with `HS_EDGE=1`), `worker-yield.mjs` (a worker's yield between two slices of
  a search), `review-ownership.mjs` (a whole review's time and store, two builds in pairs), `learn-wait.mjs` (the wait
  for a verdict in "learning from mistakes", on Hedge School or Cyanotype), `layout-shift.mjs` and the area map's
  scripts (`candidate-map-delay.mjs`, `line-map-lag.mjs`, `map-pass.mjs`, `map-wait-check.mjs`) use
  it.
  - `watchSweep(settings)` is an init script that marks a review's sweep (`sweep:start`, `sweep:end`) and notes each
    search that the page sends to a worker, and each worker made and ended. `sweepGaps` gives the gaps between one
    engine's searches from those notes. `launchHideable` gives a browser whose tab can be hidden (see "A hidden tab in
    Playwright").
  - `preview(dir, port)` serves a build folder on a port of its own, as Cloudflare Pages serves it, with the headers
    of the folder's own `_headers`. To compare two builds, copy `build` to a folder in `runs/` (Git ignores it) after
    each build, and serve each copy on its own port. It does not serve the test book at `/test-book/` (only Vite's
    servers do), so a layout test against it skips every case of the book and of Openings, 81 cases. Run the layout
    test against Vite's preview. `buildFiles(dir)` is its lookup of a path's file and headers. A script that serves a
    build through Playwright's `route`, with no port, uses it too (`wall-rings.mjs`).
  - `launch()` starts Playwright's Chromium with its scroll bars. `trace(browser, page, act)` records Chrome's trace
    while `act` runs.
  - `storeReview(page, url)` keeps the review of the test fixture (`FIXTURE`) in the page's browser, and waits until
    the review is done. `reloadReview(page)` reloads it, and waits for the review's first frame (`review:shown`) and
    3 seconds more. `importFile(page, url, file)` imports a review file or an analysis file.
  - `tasksBetween(trace, from, to, { paint })` gives the main thread's tasks between two marks, each with its wall
    time and its thread time. `eventTime(trace, name)` gives a named event's count and times on every thread.
    `longTasks(times)` gives the tasks over 50 ms (`LONG_TASK`): how many, their time beyond 50 ms, and the longest.
  - `layoutShift(page, since)` gives the page's Cumulative Layout Shift and each element that moved. It reads a
    buffered `PerformanceObserver`: `performance.getEntriesByType("layout-shift")` gives no entries.
    `layout-shift.mjs` compares two builds' layout shift with it, on the review, on the Analysis board and on the
    Review tab, in pairs.
  - `inPairs(builds, count, run)` runs two builds in alternating pairs, and reads the machine's load
    (`machineLoad()`) before each run. `verdict(pairs)` gives each pair's difference, each build's median and spread,
    and whether the pairs show a change: every pair agrees, and the median difference is at least the larger of the
    two builds' spreads. The sign of the difference tells a gain from a loss. `verdictText(v, f)` writes a verdict
    as one line.

  ```js
  import { inPairs, launch, preview, verdict } from "./speed.mjs";
  const builds = [await preview("runs/before", 4191), await preview("runs/after", 4192)];
  const browser = await launch();
  const pairs = await inPairs(builds, 5, async ({ url }) => { /* one set of runs at url: give its median */ });
  console.log(verdict(pairs.map(pair => pair.map(run => run.result))), pairs.map(pair => pair.map(run => run.load)));
  ```
- **Checks that compare colours:** a test takes the colour tokens of each theme from
  `packages/site/src/themeTokens.ts` (a script in a browser reads them from the page). Hedge School's checks take the
  arithmetic from `apps/hedgeschool/src/lib/colour.ts`: OKLab, the distance in OKLab, a mix in OKLab as `color-mix`
  gives it (also from a `color-mix` text of two tokens), and WCAG's luminance and contrast. Do not write them again.
  A check of another site's colours first moves `colour.ts` into `packages/site`, beside `themeTokens.ts`.
- **A hidden tab in Playwright:** a browser that Playwright launches never hides a page. Its switches
  (`--disable-background-timer-throttling`, `--disable-renderer-backgrounding`,
  `--disable-backgrounding-occluded-windows`) stop the throttling, and its focus emulation
  (`Emulation.setFocusEmulationEnabled`) keeps `document.visibilityState` "visible", also behind another tab and in a
  minimized window. `launchHideable` in `scripts/measure/speed.mjs` starts Chromium (or Edge, with `HS_EDGE=1`)
  itself, headless, with a temporary profile, and connects with `connectOverCDP` and `noDefaults`. A new tab in front
  then hides the page, as a visitor's browser does:
  - **A browser started by hand needs Playwright's switches that keep its profile apart** (`APART` in `speed.mjs`).
    Without them, Edge signs a new profile in to the Windows account and syncs that account's extensions into it.
    They then install and open pages of their own, which hide the page and take the processor. Playwright's own
    contexts are off the record, but Playwright turns on its focus emulation in them, so the page stays in the
    profile's own context. `close()` throws when the profile signed in all the same.
  - The page's timers run once a second. After 5 minutes hidden and 30 seconds of silence, its chained timers (a
    timer set by a timer, 5 deep or more) run once a minute. A worker's timers are not throttled in Chromium. In
    Edge they run about 64 times a second (the system's timer resolution, 15.6 ms).
  - The hidden tab's renderer process gets the Idle priority class and Windows' power throttling (EcoQoS). Under
    `scripts/machine run`, the job object holds every process at BelowNormal, so the Idle class does not apply there.
  - Playwright's waits (`waitForFunction`, the checks before a click) use the page's animation frames or its timers,
    which a hidden page runs late or not at all. Ask from Node instead, with `page.evaluate` in a loop.
  - Each run reads `document.visibilityState` and the interval of a chained timer, to check the set-up
    (`scripts/measure/review-hidden.mjs`).
- **A size that the first frame needs** comes from CSS or from a read as the element mounts, not from a
  `ResizeObserver` (or Svelte's `bind:offsetHeight`, which uses one). The observer's first call comes after the
  frame's layout, and Chromium counts a change that it makes as a layout shift. A read at mount forces a layout, which
  costs time in the first frame: prefer CSS.
- **The browser tool's keys:** "PageDown", not "Page_Down": a key name that the tool does not know sends nothing, and
  the test then means nothing. Check that the key arrived (a `keydown` listener) before reading its effect.
- **Timing the review's start:** `src/routes/review/+page.svelte` sets the performance marks `review:rules` (the rules
  answered) and `review:shown` (the review shows), and `packages/review/src/ReviewView.svelte` sets `review:moves` (the
  move list's rows, a frame later). Read them with `performance.getEntriesByType("mark")`, beside the page's paint
  entries. `node scripts/measure/review-first-frame.mjs` reloads a stored review and reads the first draw's tasks, by
  wall time and thread time, and the page's layout shift. `node scripts/measure/review-start.mjs <before> <after>`
  times the steps before the review shows (the game's read, the lock, the manifest, the rules worker's start, the
  marks) in two builds, in pairs. The first engine result has no mark. To time it, wrap `Worker` in a Playwright init
  script (`addInitScript`), and note the first message whose reply has `rootInfo`. A fresh browser context gives a
  review with no stored results.
- **The CPU time of a SHA-256 check:** Chrome's trace event `DoDigest` (category
  `disabled-by-default-devtools.timeline`) gives the thread time (`tdur`) of each `crypto.subtle.digest` call. It
  shows on the thread that calls it: the page's main thread or a worker's. `eventTime(trace, "DoDigest")` in
  `scripts/measure/speed.mjs` adds them up. A worker's console messages and requests reach Playwright's
  `page.on("console")` and `page.on("request")`.
- **The GPU in Playwright's Chromium:** by default, a run uses the four flags of "Off the GPU" below, which
  `playwright.config.ts` gives Chromium on Windows. They are in one module, `packages/site/src/chromium.ts`
  (`OFF_THE_GPU`), which Cyanotype's `scripts/brand.mjs` also takes. The engine is then off, or on the CPU only. A run
  with any WebGPU flag is a check of the site's GPU path, with the software adapter's flags too. Such a run starts only
  after jam-coord and eng-coord have both said yes. A worker asks its own coordinator, never the others (abscls-gwi0,
  2026-11-04). The run then goes through `scripts/machine run --gpu` in the planning folder (`abstractclass-org`): that
  job pauses the engines' training on the GPU and guards it.
  - **A run on the real GPU uses Playwright's full Chromium:** launch it with `channel: "chromium"` (the new headless
    mode, `ms-playwright/chromium-1243/chrome-win64/chrome.exe`). A headless launch without a channel runs
    `chrome-headless-shell`, which makes no WebGPU device on this machine (the note "Faults with the WebGPU flags").
    The sites' GPU checks (`scripts/hedgeschool-gpu-check.mjs` and `scripts/cyanotype-gpu-check.mjs`, through
    `scripts/gpu-check.mjs`) and `scripts/measure/review-sweep.mjs` launch the full Chromium for their GPU runs. A
    check's run off the GPU (`--cpu`) keeps the layout test's launch options.
  - **The WebGPU flags:** the full Chromium gets the real GPU's adapter and device with `--enable-unsafe-webgpu
    --use-angle=d3d11 --enable-features=Vulkan`. The engine repository's flags, `--enable-unsafe-webgpu
    --use-webgpu-power-preference=force-high-performance`, also work there. With `--use-webgpu-adapter=swiftshader
    --enable-unsafe-swiftshader` added, WebGPU gets Chrome's software adapter. The software adapter runs the GPU worker
    and the practice bot's GPU form, slowly: it checks that a path works, not its speed. These flags do not keep
    Chromium off the GPU. With `--use-angle=d3d11`, Chromium asks for the default adapter. A measurement of 2026-11-05
    read Windows' GPU counters each 5 seconds during four runs with the software adapter's flags and the engine on.
    `chrome-headless-shell` held dedicated GPU memory in 201 samples, up to 248 MB, and used a 3D engine in 2 samples
    (0.9% at most). It showed in no sample outside the runs. So Chromium ran on a hardware adapter with dedicated
    memory, most likely the RTX 5080 (the default adapter: the logger does not split the counters by adapter). The runs
    did no harm that the measurement saw: no driver reset. Windows' `nvidia-smi.exe`, called each second, answered in a
    median of 42 ms and at most 120 ms over 1056 calls inside the runs, against a median of 46 ms and at most 955 ms
    over 13912 calls outside them.
  - **Faults with the WebGPU flags:** a GPU timeout of Windows (a TDR) on 2026-10-20 came from a client of the GPU on
    Windows while no training ran. Check that the GPU worker started before a measurement relies on it.
    - **"Off: the GPU did not start", with the number 9943656 in the error report: the headless shell refuses the
      device.** Playwright's
      `chrome-headless-shell` (Chromium 153.0.8010.12) ships no `dxil.dll` or `dxcompiler.dll`, the DirectX shader
      compiler. With the WebGPU flags, its WebGPU gives the RTX 5080's adapter ("nvidia blackwell"), but
      `GPUAdapter.requestDevice` rejects with "OperationError: Failed to execute 'requestDevice' on 'GPUAdapter':
      DynamicLib.Open: dxil.dll Windows Error: 87" (Dawn's D3D12 backend, at `EnsureDXCLibraries`). The full Chromium
      ships both files and makes the device. So the missing files fit as the cause, but no run has put them beside the
      shell, and Windows' error 87 is "the parameter is incorrect", not "the module was not found" (126). ONNX Runtime
      Web then logs "WebGPU device lost (4): Device creation failed." and throws a C++ exception. Its build uses
      Emscripten's JavaScript exceptions, so the exception reaches the GPU worker as a number, its pointer, and the
      engine settings show that number. Hedge School's review sweep got the same number on 2026-10-18, in the same
      headless shell (Chromium 153) with the same flags. That fits the same cause. No run has checked it in the full
      Chromium. With `--use-webgpu-power-preference=force-high-performance` added, the shell fails in the same way.
      With the engine repository's flags alone, the shell gives no adapter ("Failed to query ID3D11Device from
      ANGLE").
    - **The evidence** (abscls-8tl1.64, 2026-11-07): the start of the GPU worker passes in Node, on ONNX Runtime
      Web's CPU backend, with the files that the site serves. So the engine's release and the site's code are not
      the cause. Two diagnostic jobs of `scripts/cyanotype-gpu-diagnose.mjs` ran on the GPU
      (`abscls-8tl1.64-gpu-diagnose` and `abscls-8tl1.64-gpu-diagnose2`). In the second, the shell refused the device
      as above. The full Chromium (channel `chromium`, the same 153.0.8010.12) with either set of flags, and the
      installed Chrome 156 with the engine repository's flags, made the device. In each of the three, the GPU
      worker's start passed every step: 16 searches of 64 visits took 4.9 to 6.5 s. In the full Chromium with the
      note's flags, the review's line then said "In use, nvidia blackwell." The check of the GPU paths then passed
      in the full Chromium (`abscls-8tl1.64-gpu3`): the review, the Analysis board and Practice, with the GPU On and
      with Auto.
    - **The diagnostic script stays for a later fault:** `scripts/cyanotype-gpu-diagnose.mjs` logs each adapter's
      info, features and limits. It logs the device that ONNX Runtime asks for and how the request ends. It logs
      each step of the GPU worker's start, and the page's, the workers' and the browser's own messages. It is a
      GPU-path run: it starts only after both coordinators' yes, through `scripts/machine run --gpu`. Beside the full
      Chromium, it launches the headless shell as a control. It uses only Playwright's browsers, through the
      repository's browser gate (`scripts/edge.mjs`). With `--cpu` it checks itself off the GPU.
  - **Off the GPU, for a run that needs no WebGPU** (the layout test, Cyanotype's practice games): with
    `--disable-gpu` alone, Chromium's GPU process (`--type=gpu-process --use-angle=swiftshader-webgl`) still opens the
    RTX 5080's adapter. Windows' GPU Engine counters list it there, with 0 KB of GPU memory and 0% on every engine,
    and `nvidia-smi` does not list it. `--disable-d3d11` and `--disable-gpu-process-for-dx12-info-collection` added
    do not change that. With `--disable-software-rasterizer` added to the three, no process of the browser shows in
    the counters, the GPU process too, and the pages still play (2026-10-30, on Cyanotype's Practice).
    `playwright.config.ts` gives the four to Chromium on Windows. To check a run, read the counters
    `\GPU Engine(*)\Utilization Percentage` and `\GPU Process Memory(*)\Dedicated Usage` for each process under the
    job's.
- **A unit test of a module with runes** (`*.svelte.ts`): import `@abstractclass/analysis/testing/svelteModules.ts`
  first, then the module by a dynamic import, as `packages/analysis/src/analysis.test.ts` does. In Node the browser's
  store finds no IndexedDB, and every read of it answers as if the store were empty. The cache's memory (`cache.ts`)
  still keeps each result put in it, for the rest of the test file. A test that renders a component (`*.svelte`) to
  text imports `@abstractclass/analysis/testing/svelteComponents.ts` first, as `packages/review/src/LinesOver.test.ts`
  does.
- **Request 18's check, again** (on a new release): `node scripts/measure/describe-game-check.mjs
  ../../../engines/runs/archive/games.jsonl [games]`, after `npm run engine`. All 6,246 games take about 6 minutes. It
  prints counts only.
- **Testing in Edge:** put the real pointer on an element with the browser tool's hover for checks that last. A hover
  made with synthetic events is lost when the board redraws. Convert page coordinates to the screenshot's own size
  before a real click: the screenshot's frame changes with the window's size.
- **A tab behind other windows** reports `document.visibilityState` "hidden". It runs no animation frame, so a Bits UI
  menu does not open on a click there, and a closed dialog stays in the page. Open a menu from the keyboard: focus its
  trigger, then send Enter, also on its entries. Its timers run about once a second, so keep a script's waits under
  the tool's 45 seconds. Keep the Edge window in front for checks of focus, animation and layout shift.
- **A script the browser tool runs** waits for a promise only with an `await` at the script's top. An awaited promise
  that never settles, such as an IndexedDB request on a store that does not exist, holds the tool for 45 seconds and
  reads as a frozen page. The site's database is `learn-enclosure` (`packages/storage/src/db.ts`). Check its store
  names before reading them. A stored game's `record` is text, not an object. Save what a test changes (a game's
  variations, the board under the key `board`, the engine settings) and put it back after.
- **Claude in Chrome runs in Edge only.** With the extension on in Chrome too, the two browsers took turns as one
  device and every action failed.
- **A tool on the real site:** the test of a bookmarklet on strategyjam.org itself. It sees what the site's real page
  gives to the tool and what the import page then says, and the stand-in page of the tests gives only what its writer
  expected. The one fault that a player would have seen came from this test. Only a coordinator does it, in the
  browser tool:
  1. **The account.** The tab is signed in to strategyjam.org as the test account. The code checks this first. For
     another account, it stops and does nothing more.
  2. **The page.** Open the list at its own address: `https://strategyjam.org/enclosure/#history` for Hedge School,
     `https://strategyjam.org/blueprints/#history` for Cyanotype. The menu that has "History" is closed at each load.
  3. **The code.** Print it in `apps/hedgeschool`, and paste all of it into one call of the JavaScript tool. `--site`
     is `hedge-school` or `cyanotype`, and `--preview` is that site's preview. `--clicks 2` lets two clicks open a
     game.

     ```sh
     node scripts/jam-live-test.mjs --preview <the preview's address> --site hedge-school --account <the test account>
     ```

     It answers with one JSON line: the counts at the start (`first`), after a scroll (`scrolled`) and after "Show
     more" (`more`). An answer `{}` means that the text lacks its `await` at the start. In a good answer:
     - `twice`, `outside`, `wrongNames`, `said` and `errors` are empty. They hold the rows with two buttons, the rows
       whose button is outside them, the labels without the row's names, the bookmarklet's messages and the page's
       errors.
     - `off` (the farthest that a button is from its row's middle, in pixels) and `grown` (the most that a row grew)
       are 1 or less.
     - each row in `without` (the rows with no button) has 0 moves. A row with `moves: -1` shows no number of moves.
  4. **A screenshot, before the first click.** Without one, the tool takes a click's place in the page's own pixels,
     and such a click opened the site's own link. Look at the buttons too.
  5. **The click.** `press` names the row, the button's middle (`at`) and the line that the import page must show
     (`says`). `at` is in the page's pixels: multiply it by the screenshot's width, and divide it by the first number
     of `window`. The code stops each later click, and each click beside our button. `toolTest()` in the page lists
     the clicks (`clicks`) and counts again (`now`).
  6. **The new tab.** It goes from the game's page to the import page of the preview. Its heading is "A game from
     strategyjam.org", and `says` is under it. The Analysis board's text says "the position after the last move of the
     game". No sentence starts with "The game's page".
  7. **The end.** Close each tab by a call of its own.

  **A game's own page:** open the page of a finished game, and move its slider to a move in the middle. Run the same
  code there. It answers with the slider's place and its end (`slider`), and then runs the bookmarklet as a click of
  the bookmark does. The import page opens in a new tab, or in the same tab when the browser blocks the new one. Hedge
  School's says "the position that you saw on strategyjam.org". Cyanotype's also says "The game's page showed the
  position after move N.", with the slider's place as N.

  **A game that is not finished** is another case, and this test does not show it: run the code on such a game's own
  page.

  The code writes nothing on the site. `history-jam.spec.ts` runs it on the stand-in pages.
- **Google Analytics in the browser tool:** after a save, find the table's filter field again before typing: the old
  reference can send the keys to GA's top search. Rename an exploration's tab by a double-click on the active tab's
  label, after a screenshot: the tab strip moves when a tab opens.
- **The icon at `/favicon.ico`** is drawn from `src/lib/assets/favicon.svg` by `node scripts/favicon.mjs`, with
  headless Edge. Run it again when the logo changes. It needs `HS_EDGE=1`, so only the owner runs it.
