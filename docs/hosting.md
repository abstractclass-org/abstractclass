# Hosting: how the site is set up and deployed

This document tells how Hedge School is served, how each part was set up, and how to deploy, check and roll back.
Section 8 tells the same of the hub at `abstractclass.org`, section 9 of Cyanotype, and section 10 of Mistak.
The decisions and their reasons are in [design/11-early-access.md](design/11-early-access.md) (item 5 and item 7). The
log of the setup is in [decisions/product.md](decisions/product.md) ("Cloudflare Pages: the repository's side" and the
entries before it).

## The parts

| Part | Where | What it does |
|---|---|---|
| The domain | `abstractclass.org`, registered at Porkbun | The site's address is `hedgeschool.abstractclass.org`. |
| DNS | Cloudflare (the zone `abstractclass.org`, free plan), with DNSSEC | Answers for the domain. Porkbun keeps only the registration. |
| The code | The public GitHub repository `abstractclass-org/abstractclass`: `dev` for the work, `main` for the live site | A push to `main` deploys the live site. A push to another branch deploys a preview, but a push to a branch `ci/…` deploys nothing ("Test a change of a workflow"). |
| The deploy | GitHub Actions (`.github/workflows/deploy.yml`) | On each push to a branch, except a branch `ci/…`: builds the site and uploads it to Pages with Wrangler. `main` goes to production, another branch to a preview (section 3). A site that is not launched yet deploys previews only ("The launch switch"). |
| The host | Cloudflare Pages, the project `hedgeschool`, with no Git connection | Serves the files that the deploy uploads, and runs the two Functions. Also at `hedgeschool.pages.dev`. |
| The engine | GitHub Releases of the public repository `abstractclass-org/enclosure-engine` | The module and the networks, pinned by SHA-256 in `engine.lock.json`. The build downloads them. |
| Visit counts | PostHog (one project for all the sites, section 4) and Cloudflare Web Analytics, both with no cookies | Counted in the browser (`src/lib/analytics.svelte.ts`). Cyanotype uses the same two (section 9). |
| Tests | GitHub Actions (`.github/workflows/tests.yml`) | On a push to `dev` that no green run of its commit covers, and in each run by hand: the Git hooks' tests, the check, the unit tests, the browser tests in Chromium on Linux and on Windows, and the load notice's cases in WebKit ("Deploy, check and roll back"). |
| Documents | GitHub Actions (`.github/workflows/docs.yml`) | On each push to `dev`: refuses an added line over 120 characters in a Markdown file of the pushed range. |
| Flips | GitHub Actions (`.github/workflows/flips.yml`) | By hand alone, with `scripts/flips-github.mjs`: the proof that a browser case fails when its cure is taken back ([working-notes.md](working-notes.md), "The proof that a browser case can fail"). |
| Practice games | Cloudflare D1: `hedgeschool-games` for production, `hedgeschool-games-preview` for the previews. Cyanotype has `cyanotype-games` and `cyanotype-games-preview` | A Pages Function (`functions/api/practice-games.ts`) keeps each game against HedgeFund when it ends (design 25). Cyanotype's own Function keeps its games against StampDuty (section 9). |
| The hub | `apps/hub/public`, deployed by the job `hub` of **Deploy** to the Pages project `abstractclass` | The organization's front page at `abstractclass.org`: static files, with no build, script or storage (section 8). |
| Cyanotype | `apps/cyanotype`, deployed by the job `cyanotype` of **Deploy** to the Pages project `cyanotype` | Blueprints' site at `cyanotype.abstractclass.org`: prerendered pages, with its own Function for its practice games, and the same analytics as Hedge School's (section 9). |
| Mistak | `apps/mistak`, deployed by the job `mistak` of **Deploy** to the Pages project `mistak`, previews only until its launch | Tak's site, to be at `mistak.abstractclass.org`: prerendered pages, with the engine's release files that `apps/mistak/engine.lock.json` pins (section 10) |

The site is static files: every page is prerendered, and the engine runs in the visitor's browser. Two Pages
Functions run at Cloudflare, on their paths only (`static/_routes.json`): `/api/practice-games` keeps the practice
games (section 7), and `/relay/` passes PostHog's requests on to PostHog (section 4).

## 1. The domain on Cloudflare

**The owner's steps, once.**

1. **Add the domain to Cloudflare:** in the Cloudflare dashboard, add `abstractclass.org` on the free plan. Cloudflare
   copies the DNS records it finds, and names two nameservers.
2. **Turn off DNSSEC at Porkbun first,** if it is on. A DS record at the registry that does not match Cloudflare's keys
   makes the domain fail to resolve.
3. **Change the nameservers at Porkbun:** the domain's "Authoritative Nameservers", to Cloudflare's two
   (`aria.ns.cloudflare.com` and `watson.ns.cloudflare.com`).
4. **Wait** until Cloudflare marks the domain Active (minutes to hours).
5. **Turn on DNSSEC:**
   1. In Cloudflare, **DNS → Settings → Enable DNSSEC**. Cloudflare shows a DS record: Key Tag, Algorithm (13),
      Digest Type (2) and Digest.
   2. At Porkbun, on the domain, edit **Registry DNSSEC** and create a record with these four values (the DS data
      only: leave the key data empty). The Key Tag is also the first number after `DS` in Cloudflare's DS line.
   3. Cloudflare shows Pending until it sees the record (up to a day or two), then Success.

   **The rule:** before the DNS moves away from Cloudflare, remove the DS record at Porkbun first.

Cloudflare's onboarding also suggests:

- **"Allow Cloudflare IP addresses":** not done. It is for a site with its own server behind Cloudflare, whose firewall
  must let Cloudflare's addresses in. Pages has no server of the site's own.
- **Bot Fight Mode:** off. On the free plan it cannot be tuned or skipped by rules, and it can challenge real visitors.
  Bots cost the site nothing: Pages serves static files free and without a limit on requests.
- **Client-side security:** free in its monitoring form, which only lists the scripts the pages run (the site's own,
  and Cloudflare's beacon). It blocks nothing. Optional.

## 2. The repository

The site's repository is public on GitHub: `abstractclass-org/abstractclass`. So its workflows' runs on GitHub's
standard runners cost no Actions minutes. [Design 11](design/11-early-access.md), item 10, gives its terms. Its
remote in the local checkout is `origin` (SSH). The repository is one npm workspace, with the site in
`apps/hedgeschool` ([design 26](design/26-one-repository.md)): `npm ci` runs at the root, and the site's commands run
in `apps/hedgeschool`. A path here to the site's files starts there ([README.md](README.md)). Two branches:

- **`dev`:** the work. Each commit is pushed to it, so that GitHub holds the local work. The deploy (section 3) puts
  each push to `dev` on Pages as a preview deployment, at `dev.hedgeschool.pages.dev` (and at an address for each
  deployment), with the previews' variables.
- **`main`:** the live site. A release brings `main` to `dev`'s commit: `git push origin dev:main` (a fast-forward).
  The deploy then builds it and publishes it at `hedgeschool.abstractclass.org`.

What the repository holds for the deploy and for Pages:

- **The build command,** `npm run build:cloudflare` (`package.json`): it downloads the engine's release and checks each
  file's SHA-256 (`npm run engine -- --deploy`, which refuses a local engine file), runs the tests and the type check,
  then builds into `build/`. A failed test or type error fails the deploy, and the live site stays as it was.
- **No file over 25 MiB:** Pages refuses a larger file. The engine's step stores each network's graph and ONNX
  Runtime's WebAssembly compressed with gzip, and splits a compressed file over 24 MiB into parts. The page joins and
  decompresses them ([design 15](design/15-gpu.md)). The build bundles ONNX Runtime Web in its form that takes its
  WebAssembly from the page (the resolve condition `onnxruntime-web-use-extern-wasm`, `vite.config.ts`). In its usual
  form, the build copies that file (25.5 MiB) into the site.
- **The check of Pages' limits:** `scripts/build-sizes.mjs` holds a build against the limits of
  [Cloudflare's page](https://developers.cloudflare.com/pages/platform/limits/) that an upload can break:

  | What | Limit | Over it |
  | --- | --- | --- |
  | The files of one site | 20,000 on the free plan, which is ours | Wrangler refuses the upload |
  | One file | 25 MiB | Wrangler refuses the upload |
  | The rules of `_headers` | 100 | Wrangler uploads the file with no error and no warning |
  | A line of `_headers` | 2,000 characters | The same |
  | The redirects of `_redirects` | 2,000 static and 100 dynamic | The same |
  | A line of `_redirects` | 1,000 characters | The same |

  A dynamic redirect has a `*` or a `:placeholder` in its source. A static redirect after a dynamic one counts as
  dynamic, as in Wrangler's own parser, so put the static ones first. The check names each limit that the build
  breaks, the number that it found and the page. When the build breaks none, it prints each number beside its limit.
  `npm run check:all` runs it after each site's build and on the hub's folder. So the Tests workflow fails on a build
  over a limit, and a release does not take it. The deploy does not wait for the Tests workflow, so each of its jobs,
  the hub's too, runs the same check just before its upload. On a push with such a build, the job fails there, before
  Wrangler, and the last deployment stays up.
- **Node 24** (`.node-version`, at the root): the deploy and the tests take their Node from this file. Node 22 cannot
  run the tests' TypeScript without a flag.
- **The response headers** (`static/_headers`, copied into `build/`): `X-Robots-Tag: noindex` on Cloudflare's own
  addresses (`hedgeschool.pages.dev` and the previews, design 23), and a
  year's cache, never checked again, for the build's hashed code (`/_app/immutable/*`) and the engine's files
  (`/engine/:id/:file`). Their paths name their content, so a file there never changes. `/engine/manifest.json` keeps
  the default: the browser checks it on each load. The meaf.us tools' files (`/bookmarklet.js`,
  `/hedge-school.user.js`, `/hedge-school.meta.js`) have `no-cache`, so the browser checks them at each use: without
  it, Cloudflare lets a browser keep a `.js` file for 4 hours (`max-age=14400`), and a bookmark or Tampermonkey would
  take a deploy's change up to 4 hours late. The zone's Browser Cache TTL (4 hours by default) replaces `no-cache` in
  the reply to the browser. So the zone has a cache rule, "Hedge School: the tools' files follow the site's
  Cache-Control" (the zone's **Caching → Cache Rules**):
  - **When:** the hostname equals `hedgeschool.abstractclass.org`, and the URI path is one of the three files.
  - **Then:** "Eligible for cache", and Browser TTL "Respect origin TTL".

  A cache rule must set the cache eligibility. "Eligible" changes nothing for these files, because Cloudflare caches a
  `.js` file by its extension anyway. The rule names only the three files, so the other files keep the zone's
  defaults. Before the rule, the three files reached the browser with `max-age=14400`. With it, they reach the browser
  with `no-cache`, and Cloudflare's edge checks them at Pages each time (`REVALIDATED`).
- **A 404 page** (`404.html`, adapter-static's fallback, in `vite.config.ts`). Without a `404.html`, Pages serves the
  home page for any address (its rule for single-page applications).
- **The site's version** in the footer: the commit that the build runs from, by Git (`vite.config.ts`).
- **The site's address in the userscript** (`/hedge-school.user.js`, design 11): it updates from there and opens the
  review there. A build of `main` (`CF_PAGES_BRANCH`) names `https://hedgeschool.abstractclass.org`, a build of
  another branch its preview's address (`CF_PAGES_URL`), and a local build the local preview server. The deploy sets
  these two variables, with the names that Cloudflare's own build gave them. Its `CF_PAGES_URL` is the branch's
  preview address, `https://<branch>.hedgeschool.pages.dev`. The variable `SITE_ORIGIN` sets another address, for a
  test.
- **A partner's test pages** (design 18, Cyanotype's [design 33](design/33-cyanotype.md), "Partner sites", and Mistak's
  [design 34](design/34-tak-site.md), "Import, export and the partners"): the build of the branch `partner_test` also
  takes a partner's save page and `from` on the developer's own computer (`localhost`, `127.0.0.1`), so that a partner
  can test before its own site is live. Each site's `vite.config.ts` sets `VITE_PARTNER_TEST` for that branch
  (`setPartnerTest` in `packages/site/src/buildSite.ts`). The live sites and the `dev` previews take only the partners'
  own https hosts.

  **The owner's steps, to give a partner a test site.**

  1. Open a terminal in a checkout of `dev` that holds the commit to test. Run `git push origin dev:partner_test`.
     The workflow **Deploy** then puts each site on Pages as a preview, in its own project.
  2. Open the Cloudflare dashboard's **Workers & Pages** page,
     <https://dash.cloudflare.com/?to=/:account/workers-and-pages>. If the dashboard asks for an account, select the
     account that holds the projects `hedgeschool`, `cyanotype` and `mistak`.
  3. Select the Pages project of the partner's site: **hedgeschool** for a partner of Hedge School, **cyanotype** for
     a partner of Cyanotype, **mistak** for a partner of Mistak.
  4. Go to **Deployments**. In the **All deployments** list, find the deployment of the branch `partner_test`. Copy
     the deployment's own address. It starts with a hash: `https://<hash>.hedgeschool.pages.dev` in **hedgeschool**,
     `https://<hash>.cyanotype-ztp.pages.dev` in **cyanotype**. In **mistak**, the project's own pages.dev address
     comes after `https://<hash>.`. Do not copy the branch's address, which starts with `https://partner-test.`.
  5. Give the partner that address. It shows that deployment only, and a later push gives a new address.
  6. To withdraw the address, select the deployment's **⋯** menu, then **Delete deployment**.

To try the build as the deploy runs it: `VITE_EDITION=early npm run build:cloudflare`, in `apps/hedgeschool`. From a
clean clone, run `npm ci` at the root first.

## 3. The Pages project and the deploy

The Pages project `hedgeschool` has no Git connection. A GitHub Actions workflow, **Deploy**
(`.github/workflows/deploy.yml`), builds each push to a branch and uploads it to the project with Wrangler, Cloudflare's
command line tool. A push to a branch `ci/…` is the exception ("Preview deployments", below).

**Why GitHub Actions, not Cloudflare's own build:** the project first built the repository itself, through Cloudflare's
GitHub app. When the repository moved to the organization `abstractclass-org`, that connection was removed. Cloudflare
cannot add a Git connection to an existing Pages project: only a new project can have one. A new project would need a
move of the domain. So the deploy uploads into the same project, which keeps its domain, its bindings and its
deployments.

**The project's settings stay in Cloudflare:**

- the production branch, `main`;
- the D1 binding `GAMES`, in Production and in Preview (section 7);
- the compatibility date, 2026-10-12, for the Function;
- the custom domain, `hedgeschool.abstractclass.org` (**Custom domains → Set up a custom domain**). The zone is on
  Cloudflare, so Pages adds the DNS record (a CNAME to `hedgeschool.pages.dev`) by itself.

The repository has no Wrangler file. With a Wrangler file that names `pages_build_output_dir`, Pages takes the bindings
from that file, not from the project's settings.

**What the deploy does in each run:**

1. It installs the dependencies (`npm ci`, at the root), with the Node of `.node-version`.
2. It sets `CF_PAGES_BRANCH` and `CF_PAGES_URL` for the build (section 2, the site's address in the userscript).
3. It runs `npm run build:cloudflare` in `apps/hedgeschool`, with the variables of the branch (below). A failed test or
   type error stops the deploy, and the site stays as it was.
4. It uploads `build/` and the Function in `functions/` with Wrangler, pinned to one version: `wrangler pages deploy
   build --project-name=hedgeschool --branch=<the branch>`. Wrangler runs in `apps/hedgeschool`, because it takes
   the Function from the `functions/` folder where it runs: from another folder, the deployment has no Function. The
   branch `main` goes to production. Another branch goes to a preview at `<branch>.hedgeschool.pages.dev`: Pages
   lowercases the branch's name, and puts a hyphen for each character that is not a letter or a digit.

**What the deploy needs,** in the repository's **Settings → Secrets and variables → Actions**:

| Name | Kind | Value |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | A Cloudflare API token with one permission: Account, Cloudflare Pages, Edit |
| `CLOUDFLARE_ACCOUNT_ID` | variable | The Cloudflare account's ID |
| `HEDGESCHOOL_EDITION` | variable | `early` |
| `HEDGESCHOOL_STORE_PRACTICE_GAMES` | variable | `on` (section 7) |
| `CYANOTYPE_EDITION` | variable | `early` (section 9) |
| `CYANOTYPE_STORE_PRACTICE_GAMES` | variable | `on` (section 9, "Cyanotype's practice games") |
| `MISTAK_EDITION` | variable | `early` (section 10) |
| `MISTAK_STORE_PRACTICE_GAMES` | variable | `on` (section 10, "Mistak's practice games") |
| `POSTHOG_KEY` | variable | PostHog's project token (section 4) |
| `CF_ANALYTICS_TOKEN` | variable | Cloudflare Web Analytics' token (section 5) |

**The variables' names** say whose they are. A variable that one site reads has the site's name, such as
`HEDGESCHOOL_EDITION`. A variable that more than one site reads has no site's name and no `VITE_`, such as
`POSTHOG_KEY`. The prefix `VITE_` names only a build's variable inside the workflow, the name that the code reads.
Each site has its own edition, so that each site leaves the early access on its own date.

To make the token: in the Cloudflare dashboard, **Account API tokens → Create Token → Custom token**. Give it a name,
the permission **Account → Cloudflare Pages → Edit**, then **Continue to summary → Create Token**
([Cloudflare's guide](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/)).
Paste its value into the repository's secret only. A token that was shown anywhere else (a terminal, a chat) is rolled
(**Roll** on the token), and the new value goes into the secret.

**The build's variables** are read when the site is built, so a change needs a new deploy: a push, or **Actions →
Deploy → Run workflow** on the branch. The site's job gives its build these repository variables, for production and
for the previews:

| Build's variable | Production (`main`) | Preview (another branch) |
|---|---|---|
| `VITE_EDITION` | `HEDGESCHOOL_EDITION` | the same |
| `VITE_POSTHOG_KEY` | `POSTHOG_KEY` | none, so that previews are not counted |
| `VITE_CF_ANALYTICS_TOKEN` | `CF_ANALYTICS_TOKEN` | none |
| `VITE_STORE_PRACTICE_GAMES` | `HEDGESCHOOL_STORE_PRACTICE_GAMES` | the same, so that the previews store games too, in their own database (section 7) |

**The build checks the analytics' tokens** (`packages/site/src/analyticsTokens.ts`), for Hedge School, Cyanotype and
Mistak: a `VITE_POSTHOG_KEY` that is not `phc_` and then letters and digits only, or a `VITE_CF_ANALYTICS_TOKEN` that is
not 32 hexadecimal digits, stops the build with a message that names the variable. An empty value passes.

**Why adapter-static, not Cloudflare's SvelteKit adapter:** Cloudflare's adapter renders pages on a server in a Worker.
This site uses adapter-static, which writes plain files to `build/`, because the site is static by design
([design/02-static-site.md](design/02-static-site.md)). The Cloudflare adapter would also put each request through a
Worker: the free plan's daily request limit would apply, and `_headers` does not apply to a Worker's responses.

**The npm cache:** `actions/setup-node` keeps npm's cache between runs, so `npm ci` downloads less.

**The caches of the Tests workflow:** each job keeps npm's cache, the engines' files and Playwright's browsers. The jobs
of one system share them, but WebKit has a browser cache of its own. A run finds the caches of its own branch and of
`main` alone, and Tests never runs on `main`. So a branch's first run downloads these files and saves a set of its own,
which costs about 10 to 20 seconds a job ([decisions/architecture.md](decisions/architecture.md), "A branch's first Tests run
finds no cache"). GitHub removes the caches that were used longest ago when the repository's caches pass 10 GB. That
needs no work.

**Preview deployments:** each push to a branch other than `main` deploys a preview. A branch whose name starts with
`ci/` is the exception: its push starts no run of **Deploy**, for any of the sites ("Test a change of a workflow",
below). Preview addresses are public, and unlisted (`noindex`, design 23), while the live address is indexed.
**Preview access** in the project's settings can put them behind a sign-in (Cloudflare Access).

**The repository's variables** are these eight: `CF_ANALYTICS_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CYANOTYPE_EDITION`,
`CYANOTYPE_STORE_PRACTICE_GAMES`, `HEDGESCHOOL_EDITION`, `HEDGESCHOOL_STORE_PRACTICE_GAMES`, `MISTAK_EDITION` and
`POSTHOG_KEY` (`https://github.com/abstractclass-org/abstractclass/settings/variables/actions`, or
`gh variable list`). Mistak's `MISTAK_STORE_PRACTICE_GAMES` is the ninth, once the owner sets it (section 10,
"Mistak's practice games", step 4).

## 4. PostHog

- **One project for all the sites,** in PostHog's US region: the app at `https://us.posthog.com`, the events to
  `https://us.i.posthog.com`, through each site's own address (below). Each event names its site's host (`$host`), so a
  report splits the sites. The project's token, which PostHog shows under Settings → Project
  (`https://us.posthog.com/settings/project`), is the repository variable `POSTHOG_KEY`. The deploy gives it to each
  site's build as `VITE_POSTHOG_KEY`, on `main` only. A project token is public: it goes into the pages' code, and it
  can only send events.
- **The project's settings** (Settings → Project, `https://us.posthog.com/settings/project`):
  - **Web analytics → Enable cookieless tracking:** on. The sites run PostHog in its cookieless mode, and without this
    setting PostHog drops their events. Done on 2026-11-09.
  - **Filter out internal and test users:** an entry that drops the owner's events (the owner's steps, below). Done
    on 2026-11-19: the filter holds "`internal` is not set", beside an entry that drops the cohort "Internal / Test
    users", and "Enable this filter on all new insights" is on.
- **The reports:** design 17's six reports are insights on the dashboard "Site reports: Hedge School and Cyanotype".
  [docs/posthog/README.md](posthog/README.md) gives its address and how to change an insight.
- **Builds on a developer's machine leave `VITE_POSTHOG_KEY` unset,** so that test visits are not counted, and the
  build holds none of PostHog's code. check:all gives the sites' builds a made-up key, for the browser tests, and
  the tests' browser resolves none of PostHog's addresses. It also builds Cyanotype and Mistak once each without the
  key, and its steps `cyanotype-no-posthog` and `mistak-no-posthog` refuse a script of such a build that holds
  PostHog's code.
- **The site loads PostHog itself:** posthog-js from npm, in its slim bundle with no external loading
  (`packages/site/src/posthog.ts`, which names each option and why). PostHog's snippet is not pasted anywhere.
- **A reverse proxy on the site's own address:** the client sends PostHog's requests to `/relay/` on the site's own
  address (its `api_host`), and a Pages Function (`functions/relay/[[path]].ts`) passes them on to PostHog's US
  hosts: `/static/` and `/array/` to `https://us-assets.i.posthog.com`, every other path to `https://us.i.posthog.com`.
  It is PostHog's Worker for Cloudflare (`https://posthog.com/docs/advanced/proxy/cloudflare`), shared by the sites
  in `packages/site/src/posthogProxy.ts`, which says what it forwards: the browser's request without its cookies, and
  the browser's IP address (Cloudflare's `CF-Connecting-IP`) as `X-Forwarded-For`, so that PostHog places the visit.
  A blocker whose list names PostHog's hosts does not stop the requests (design 27, item 6). The path names no
  analytics, as PostHog's guide asks. The client's `ui_host` stays `https://us.posthog.com`. The proxy needs no setting
  in Cloudflare or in PostHog.
- **The proxy uses the account's Functions quota.** Each request to `/relay/` runs the Function, and Cloudflare counts
  it against the Workers Free plan's 100,000 requests a day, which the account's Workers and Pages Functions share
  and which resets at midnight UTC (`https://developers.cloudflare.com/pages/functions/pricing/`). posthog-js sends a
  page's events in batches. Requests to the site's files run no Function, and Cloudflare does not count them. Past
  the limit, the Function's requests fail, and their events are lost. The site's files are "free and unlimited", so
  the pages still load.
- **The previews run the Function too,** with no harm: a preview's build has no PostHog key, so its pages send
  nothing. The Function only passes on a request that someone sends to it, to PostHog's own hosts, as PostHog's
  address would take it directly.
- **Google Analytics, before PostHog:** Hedge School's property (`G-C5RY6DWGWN`) counted the site until the release
  of 2026-11-09's change. No build sends to it after that release, and no build reads a Google Analytics ID.

**The owner's steps.**

- **Filter out internal and test users,** once, after the release that sends the event property `internal`. Open
  `https://us.posthog.com/settings/project`, and go to its section **Filter out internal and test users**. Click
  **+ Add filter**, choose the event property `internal`, and choose the operator **is not set**. Each entry keeps the
  events that match it, so the owner's events, which have the property, drop out. Then turn on **Enable this filter on
  all new insights**.
- **The owner's own visits** (design 17): a browser with the site's flag of internal traffic gives every event the
  property `internal: true`. Set the flag once in each browser that visits a site: each browser and each browser
  profile, on each device. Open `https://hedgeschool.abstractclass.org/?internal=on`, and, once Cyanotype is live,
  `https://cyanotype.abstractclass.org/?internal=on`: each site keeps its own flag. The address loses `?internal=on` at
  once. The flag holds for all pages of that site in that browser, and not for a preview's address. It stays until
  someone clears the browser's data for the site. A private window forgets it when it closes. To remove the flag, open
  a page of the site with `?internal=off`. To check it, keep the site open, and open PostHog's Activity
  (`https://us.posthog.com/activity/explore`): the browser's events show the property `internal`.

## 5. Cloudflare Web Analytics

**The owner's steps, once.**

1. In the Cloudflare dashboard, **Web Analytics → Add a site**, and choose the domain, `abstractclass.org`. One site
   covers all its subdomains: Cloudflare accepts a site's beacon from any hostname that ends with the site's name
   (`hedgeschool.abstractclass.org` ends with `abstractclass.org`), and its dashboard separates them by the **Host**
   dimension. A site for each subdomain is needed only for separate dashboards.
2. Cloudflare turns on its **automatic setup** for a domain it proxies: it adds its beacon to each page of every
   subdomain as the page is served. Change it: **Manage site → "Enable with JS Snippet installation" → Update**. The
   beacon must start only after a page removes a game from its address (design 22), and the site's own code
   makes sure of that.
3. The snippet that Cloudflare then shows holds the site's token (`data-cf-beacon='{"token": "…"}'`). Set the token
   alone, the 32 hexadecimal digits, as the repository variable `CF_ANALYTICS_TOKEN`: in GitHub, the
   repository's **Settings → Secrets and variables → Actions → Variables → New repository variable**. Then deploy
   again: in GitHub, **Actions → Deploy → Run workflow** on `main`. The site adds the beacon itself
   (`src/lib/analytics.svelte.ts`): the snippet is not pasted anywhere. The beacon finds its token by its own script
   element, or else by the element with `data-cf-beacon`, so the site's plain script works as well as the snippet's
   `type='module'`.
4. Do not turn on the Pages project's own Web Analytics (**Metrics → Web Analytics**): it also adds the beacon to every
   page, so visits would count twice.

## 6. Alerts

Cloudflare sends these alerts by email to the account's address (**Observability → Alerts**):

| Alert | Type and settings | What it tells |
|---|---|---|
| Hedge School: deployment failed | Pages, "Project updates": the project `hedgeschool`, Production and Preview, the event "Deployment failed" | A deployment failed at Pages. A failed build fails earlier, in GitHub Actions, before any upload: GitHub's notifications tell of a failed run of **Deploy**. Either way the previous deployment stays live, so the site itself shows no sign. |
| abstractclass.org: Universal SSL certificate | SSL/TLS, "Universal SSL Alert" | The zone's certificate failed its validation, issuance or renewal, or it expired. Without it, browsers refuse the site. |
| Hedge School: 5xx from Pages | Custom alert (beta), detection method Threshold: the query below, 3 or more in an evaluation window of 5 minutes. It runs each minute. While the condition holds, it sends the email again each hour. | Pages answered requests to the live site with a server error. The site is static, so Pages should give none. |

The 5xx alert's query, in the alert's **Custom SQL**:

```sql
SELECT count() AS "value"
FROM "events"."httpRequests"
WHERE "accountTag" = '<the account ID>' AND "originResponseStatus" >= 500
  AND "clientRequestHttpHost" = 'hedgeschool.abstractclass.org'
```

The query counts the status that Pages gave (`originResponseStatus`), not the status at the edge. The table
`events.httpRequests` has rows with the edge status 504 for the custom domain, and Logs and the dashboards do not show
them. Logs shows 404 for the same requests, for example `/favicon.ico`, and no visitor got a 504. Over 3 hours, these
rows reached 7 in one interval of 5 minutes, so an alert on the edge status would send false alarms. None of them has
an origin status of 500 or more.

A deployment that succeeds sends no email: each push to `dev` deploys a preview, and those emails would be noise. The
weekly Web Analytics summary stays off: Cloudflare's Web Analytics shows the visits, pages and speed, and PostHog the
same visits and pages ([design 17](design/17-measurement.md)), so the email would only repeat them.

**The dashboard "Error monitoring"** (**Observability → Dashboards**, from Cloudflare's template): the 4xx and 5xx
answers over time, the origin's errors, the status codes, and the top paths of 4xx and 5xx answers. It reads
Cloudflare's analytics of the whole account, so its counts include the previews and the `pages.dev` addresses.

## 7. Practice games (D1)

The games against HedgeFund go to a D1 database when they end (design 25). Production and the previews each have
their own, so that test games never mix with the players' games. The schema is the files in `migrations/`. The
databases and their bindings are set up once, in the Cloudflare dashboard.

**The owner's steps, once.**

1. **Create the two databases.** Go to **D1 SQL database** ([the page](https://dash.cloudflare.com/?to=/:account/workers/d1)),
   select **Create Database**, and give the name `hedgeschool-games`. Leave the location as Cloudflare chooses it.
   Then create a second one, `hedgeschool-games-preview`.
2. **Make the tables in each.** Open `hedgeschool-games` and select **Console**. Paste the whole of
   `migrations/0001_practice_games.sql`, and run it. Then paste the whole of `migrations/0002_deleted_browsers.sql`,
   and run it. Do the same in `hedgeschool-games-preview`. Each database then lists the tables `practice_games` and
   `deleted_browsers`. If a database has `practice_games` already, run only the second file.
3. **Bind them to the project.** Go to **Workers & Pages**, select `hedgeschool`, then **Settings → Bindings**. With
   the environment selector at the top right on **Production**: **Add → D1 database**, the variable name `GAMES`, the
   database `hedgeschool-games`, and **Save**. Then with the selector on **Preview**: **Add → D1 database**, the
   variable name `GAMES`, the database `hedgeschool-games-preview`, and **Save**. The name `GAMES` is the one that the
   Function reads, in both environments.
4. **Turn the sending on:** in GitHub, the repository's **Settings → Secrets and variables → Actions → Variables →
   New repository variable**, with the name `HEDGESCHOOL_STORE_PRACTICE_GAMES` and the value `on`. The deploy gives it
   to Hedge School's build as `VITE_STORE_PRACTICE_GAMES`, for production and for the previews.
5. **Deploy again:** push to `dev`, or run the workflow **Deploy** on `dev` (**Actions → Deploy → Run workflow**). A
   binding and a variable take effect from the next deployment.
6. **Check on the preview:** play a game against HedgeFund on `dev.hedgeschool.pages.dev` to its end, or abort it
   after a move. Then, in `hedgeschool-games-preview`'s **Console**, run
   `SELECT id, browser, outcome, edges, received FROM practice_games;`. The game is there.

A later change to the schema is a new file in `migrations/`, run the same way in both databases, preview first. Its
comments are block comments (`/* … */`) only: the Console joins a pasted file into one line, where a line comment
(`--`) hides the rest of the file.
Without its binding, the Function answers 503, and the games wait in the players' browsers (the site sends them on
the next visit).

## 8. The hub (abstractclass.org)

The hub is the organization's front page at `abstractclass.org` ([design 26](design/26-one-repository.md), item 3).
It is the folder `apps/hub/public`: static files, with no build, no script, no cookie and nothing kept in the browser.
Its own Pages project, `abstractclass`, serves it, apart from Hedge School's. The job `hub` of the workflow **Deploy**
uploads the folder to that project with Wrangler in each run: `main` to production, another branch to a preview at
`<branch>.abstractclass.pages.dev`. So a push to `dev` deploys a preview at `dev.abstractclass.pages.dev`, and a
release (`git push origin dev:main`) deploys the live hub. The job uses the site's secret `CLOUDFLARE_API_TOKEN` and
variable `CLOUDFLARE_ACCOUNT_ID` (section 3). The token's permission covers every Pages project of the account.

- **Its headers** (`apps/hub/public/_headers`): a Content Security Policy that lets the page load only its own style
  sheets and images (no script, no frame, no form), `nosniff`, no framing by other sites, only the origin as the
  referrer to other sites, HSTS for a year, and `noindex` on Cloudflare's own addresses for the project, as for
  Hedge School (design 23).
- **Its 404 page,** `404.html`: Pages answers each path that the folder does not have with it, and with status 404.
  Without a `404.html`, Pages answers every path with the home page.
- **Its board:** `apps/hub/scripts/enclosure-board.mjs` writes Enclosure's animated board into `index.html` and
  `enclosure-board.css`, from Hedge School's home board (`src/lib/home/replay.json`). Run it again at the root after
  that board's scenes change: `node apps/hub/scripts/enclosure-board.mjs`. The step `hub-board` of `npm run check:all`
  fails when the two files are not what the script writes, and when a colour token of `style.css` is not Hedge
  School's: the script reads `packages/site/src/site.css`, `packages/review/src/review.css` and
  `apps/hedgeschool/src/app.css`.

**The owner's steps, once.** Steps 1 to 3 are done: `https://abstractclass.org` serves the hub.

1. **Make the Pages project, with `main` as its production branch.** Use Wrangler, not the dashboard. A project made
   by drag and drop in the dashboard has no setting for its production branch
   ([Cloudflare's Direct Upload guide](https://developers.cloudflare.com/pages/get-started/direct-upload/#production-branch-configuration)).
   In a terminal, in the folder `apps/hub` of a checkout of `dev`:
   1. `npx wrangler@4.144.0 login`. A browser tab opens on Cloudflare. Sign in, then select **Allow**.
   2. `npx wrangler@4.144.0 pages project create abstractclass --production-branch=main --force`. If Wrangler asks
      for an account, select the account that holds the project `hedgeschool`. Without `--force`, Wrangler 4.144
      tries to make the project in Cloudflare Workers in place of Pages. That attempt reads the folder's apps, and at
      the repository's root it stops with an error about a workspace. `--force` makes a Pages project, as
      `hedgeschool` is. Only the creation needs it: the commands for a project that exists go to Pages.

   The project's name is `abstractclass`. Its address is `abstractclass.pages.dev`. If that address is taken, Pages
   adds a few characters to the address, not to the name, and Wrangler shows the address. The steps below write the
   address as `abstractclass.pages.dev`. If Wrangler shows another address, use that address in its place.
2. **Deploy its first files.** In a terminal, in the folder `apps/hub` of a checkout of `dev`, run
   `npx wrangler@4.144.0 pages deploy public --project-name=abstractclass --branch=main`. The job `hub` of the
   workflow **Deploy** makes the same upload in each run, with the run's branch. The branch `main` is the
   production branch, so this deployment is the live hub. It stays live until a release puts the hub on `main`.
3. **Give it the domain.** In the Cloudflare dashboard, go to **Workers & Pages**, select the project
   `abstractclass`, then **Custom domains → Set up a domain**. Enter `abstractclass.org`, then select **Continue**
   and **Activate domain**. The zone is on Cloudflare, so Pages adds the DNS record for the bare domain itself (a
   CNAME to the project's `pages.dev` address, which Cloudflare flattens at the bare domain). The bare domain has no
   other record ("Not part of the site", below). The domain shows **Active** when its certificate is ready, in
   minutes.
4. **Check:**
   - `https://abstractclass.org` shows the hub.
   - In the project's **Deployments**, the first deployment is under **Production**, not under **Preview**.
   - The page's response has the header `Content-Security-Policy`, and `https://abstractclass.pages.dev` answers with
     `X-Robots-Tag: noindex` (the browser's developer tools, **Network**, the page's first request).
   - After the next push to `dev`, in GitHub's **Actions → Deploy**, the run's job `hub` passed, and
     `https://dev.abstractclass.pages.dev` shows the hub.
5. **End Wrangler's login** on the computer, if you do not use Wrangler there: `npx wrangler@4.144.0 logout`.

`www.abstractclass.org` has no record and is not part of the hub.

## 9. Cyanotype (cyanotype.abstractclass.org)

Cyanotype is Blueprints' site ([design 33](design/33-cyanotype.md)), in `apps/cyanotype`. Its own Pages project,
`cyanotype`, serves it, apart from Hedge School's and the hub's. The job `cyanotype` of the workflow **Deploy** checks
and builds it in each run, as the site's job does: the packages' checks and tests, then the engine's release files
(`npm run engine -- --deploy`), the site's type check, unit tests and build. Then it uploads `build/` with Wrangler:
`main` to production, another branch to a preview at `<branch>.cyanotype-ztp.pages.dev`. A failed step deploys
nothing. Until Cyanotype's launch (step 3 below), the job deploys previews only: a push to `main` does not run it
("The launch switch", below). The job uses the site's secret `CLOUDFLARE_API_TOKEN` and the repository variables of
section 3. The shared ones are `CLOUDFLARE_ACCOUNT_ID`, and `POSTHOG_KEY` and `CF_ANALYTICS_TOKEN` for the analytics
("Cyanotype's analytics", below). Cyanotype's own are its edition, `CYANOTYPE_EDITION` (below), and its switch of the
practice games' storage, `CYANOTYPE_STORE_PRACTICE_GAMES` ("Cyanotype's practice games", below).

- **The early access:** the build takes Cyanotype's own repository variable, `CYANOTYPE_EDITION`, as its
  `VITE_EDITION` (section 3). With `early`, it is Cyanotype's early access: the header shows "Early Access" beside the
  name, and it leads to the About page's section on the early access ([design 33](design/33-cyanotype.md), "Decision",
  item 11).

- **The engine's files** come from Blueprints' release that `engine.lock.json` pins, in the public repository
  `abstractclass-org/blueprints-engine`. The step checks each file's SHA-256, and `--deploy` refuses a file from the
  engine repository's checkout on this machine. The build copies the files from `static/engine`.
- **ONNX Runtime's files,** as for Hedge School (section 2): the build bundles the GPU worker and the practice bot's
  worker with ONNX Runtime Web, in its form that takes its WebAssembly from the page. The lock has a GPU module, so the
  engine's step stores ONNX Runtime's two files in `static/engine`, the WebAssembly compressed with gzip. The engine
  runs on the visitor's GPU as Hedge School's does: the review, the Analysis board and the practice bot.
- **The build's address** goes into the build: the userscript updates from it and opens its games there. For `main`,
  it is the live address. For another branch, it is the preview's address. The project's pages.dev address is not
  `cyanotype.pages.dev`, which belongs to another site. So, before the build, the job reads the address from the
  project in Cloudflare's API (its `subdomain`). When the API gives no address, the job fails with a message and
  deploys nothing.
- **Its pages** are prerendered. Each names its live address as canonical (`src/lib/site.ts`), wherever it is served.
  The build still needs the branch's variables (`CF_PAGES_BRANCH`, `CF_PAGES_URL`) for its userscript's address. A
  build without them gives a userscript that loads from the local preview server (`vite.config.ts`).
- **Its headers** (`static/_headers`): `noindex` on Cloudflare's own addresses for the project, a year's cache for
  the build's hashed files and for the engine's files under `/engine/<id>/`, and `no-cache` on the tools' files, whose
  paths stay when their content changes (`bookmarklet.js`, `cyanotype.user.js` and `cyanotype.meta.js`), as for Hedge
  School (design 23). Each engine folder's name comes from `engine.lock.json` (a file's `dir`, else its id), and names
  the engine's release (`engine-<commit>`) or the network. ONNX Runtime's folder, which comes with a GPU module, names
  its version (`ort-<version>`). So a new release or a new network gets a new path, and `/engine/manifest.json` stays
  out of the rule.
  `static/robots.txt` names its sitemap.
- **A partner's test pages,** as Hedge School's (section 2, "A partner's test pages"): the build of the branch
  `partner_test` also takes a partner's pages on the developer's own computer (`vite.config.ts` sets
  `VITE_PARTNER_TEST`). Cyanotype has no partner yet, so this build is the only one that saves a review to a partner
  or opens a review that a partner kept.
- **Its 404 page,** `404.html`, from the build (`vite.config.ts`): Pages answers each path that the site does not
  have with it, and with status 404.
- **Its two Functions,** on their paths only (`static/_routes.json`): `/api/practice-games` keeps the practice games
  against StampDuty in Cyanotype's own D1 databases ("Cyanotype's practice games", below), and `/relay/` passes
  PostHog's requests on to PostHog, as Hedge School's does (section 4). The job runs Wrangler in `apps/cyanotype`, so
  the deployment takes Cyanotype's `functions/` folder, not Hedge School's. The browser keeps the visitor's games,
  settings and choices (its Privacy page).

**The owner's steps, once** (abscls-8tl1.3). Do not set a repository variable for the project: the workflow names it.
Each push to `dev` deploys a preview at `dev.cyanotype-ztp.pages.dev`.

1. **Make the Pages project, with `main` as its production branch.** Done (2026-11-04), with Wrangler 4.144.0:
   `npx wrangler@4.144.0 pages project create cyanotype --production-branch=main --force`. The project's name is
   `cyanotype`. Its address is `https://cyanotype-ztp.pages.dev/`, because `cyanotype.pages.dev` belongs to another
   site.
2. **Give it the domain.** Done (2026-11-05), before the first deployment: in the Cloudflare dashboard,
   **Workers & Pages**, the project `cyanotype`, **Custom domains → Set up a domain**, `cyanotype.abstractclass.org`.
   The zone is on Cloudflare, so Pages added the DNS record itself: a CNAME from `cyanotype` to
   `cyanotype-ztp.pages.dev`.
   Cloudflare's guide
   ([Custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/#add-a-custom-domain)) asks
   for no deployment before the domain. The domain serves the production deployment. Until the first one exists, it
   answers with status 522.
3. **Deploy the live site from a release, when the owner says to launch it.** Done (2026-11-18): the launch commit went
   to `main` with the release of `356c0131`, and its run of **Deploy** put Cyanotype live. Do not deploy from a local
   build. A local build has no branch variables, so its userscript loads from `http://127.0.0.1:4173`. The job also runs
   the checks and the tests before it uploads. Just before this release, commit Cyanotype's launch on `dev`: in
   `.github/workflows/deploy.yml`, remove the line `if: github.ref_name != 'main'` of the job `cyanotype` and the
   comment above it. Push `dev`. Then release `dev`: `git push origin dev:main`. A release also releases Hedge School
   and the hub: the push sends all of `dev` to `main`. In GitHub, go to **Actions → Deploy**, and open the run of this
   push. Its job `cyanotype` uploads the build to the production branch. When the job shows a pass, do the checks of
   step 4.
4. **Check:** Done (2026-11-18), after that release. `release-check: PASS` on the live address (13 of 13 checks) and
   on the project's address (12 of 12), and `/practice` showed **Play as Blue**. The live address serves the
   production deployment only (step 2), so its pass also shows the first production deployment. The check of the dev
   preview passed after later pushes to `dev`.
   - Run the check of a deployed site ("Deploy, check and roll back", below) in `apps/cyanotype`, against the live
     address and against the project's address: `git fetch`, then
     `node scripts/release-check.mjs https://cyanotype.abstractclass.org` and
     `node scripts/release-check.mjs https://cyanotype-ztp.pages.dev`. Make sure that the last line of each run says
     `release-check: PASS`.
   - Open `https://cyanotype.abstractclass.org/practice`. Make sure that it shows the button **Play as Blue**, and not
     the message "StampDuty did not start. Load the page again." The script cannot do this check: it reads the
     site's files, but it does not run the page's code, which starts the engine.
   - In the project's **Deployments**, the first production deployment is under **Production**, not under
     **Preview**. The script cannot do this check: it reads the site's public addresses only, not Cloudflare's
     dashboard.
   - After the next push to `dev`, when the run's job `cyanotype` in GitHub's **Actions → Deploy** has finished, run
     `git fetch` and `node scripts/release-check.mjs https://dev.cyanotype-ztp.pages.dev` in `apps/cyanotype`. Make
     sure that the last line says `release-check: PASS`. The footer's version shows that the job deployed the push.
5. **End Wrangler's login** on the computer of step 1, if you do not use Wrangler there:
   `npx wrangler@4.144.0 logout`.

### Cyanotype's analytics

Cyanotype counts its visits and events as Hedge School does ([design 33](design/33-cyanotype.md), "Analytics"):
PostHog and Cloudflare Web Analytics, both without cookies, so it asks for no consent to them. Its consent banner
asks only about the random number that links the practice games ("Cyanotype's practice games", below). The job
`cyanotype` gives the build two repository variables under the names that the code reads. Only a push to `main` gives
them, so previews are not counted. Until Cyanotype's launch, the job deploys previews only, so no build has them. A
build without them measures nothing. A malformed one stops the build, as in Hedge School's (section 3).

| Name in the build | Repository variable | Value |
|---|---|---|
| `VITE_POSTHOG_KEY` | `POSTHOG_KEY` | The token of the one PostHog project of all the sites (section 4), as for Hedge School |
| `VITE_CF_ANALYTICS_TOKEN` | `CF_ANALYTICS_TOKEN` | The token of the domain's Web Analytics site (section 5), as for Hedge School |

- **Neither service needs a step of Cyanotype's own.** The account's one Web Analytics site, `abstractclass.org`
  (section 5), takes the beacon of every subdomain, and its dashboard splits the visits by host. The PostHog project
  takes the events of every site, and each event names its host. The flag of internal traffic is Cyanotype's own:
  once Cyanotype is live, open `https://cyanotype.abstractclass.org/?internal=on` once in each browser and each browser
  profile that visits it, on each device. The address loses `?internal=on` at once, and the flag stays until someone
  clears the browser's data for the site.

### Cyanotype's practice games

The games against StampDuty go to a D1 database when they end, as Hedge School's games against HedgeFund do (section 7
and design 25, and [design 33](design/33-cyanotype.md), "Practice against StampDuty"). Production and the previews each
have their own, apart from Hedge School's: Blueprints' games never mix with Enclosure's. The schema is the file
`apps/cyanotype/migrations/0001_practice_games.sql`: Hedge School's two tables, with the column `moves` in the place of
`edges`. The Function (`apps/cyanotype/functions/api/practice-games.ts`) is Hedge School's
(`@abstractclass/practice/storedFunction.ts`), with Blueprints' check. Without its binding, it answers 503, and the
games wait in the players' browsers. A build sends games only with `CYANOTYPE_STORE_PRACTICE_GAMES` set to `on`. Without
it, Cyanotype keeps each game in the player's games only, and asks for no consent.

**The owner's steps, once.**

1. **Create the two databases.** Go to **D1 SQL database** ([the page](https://dash.cloudflare.com/?to=/:account/workers/d1)),
   select **Create Database**, and give the name `cyanotype-games`. Leave the location as Cloudflare chooses it. Then
   create a second one, `cyanotype-games-preview`.
2. **Make the tables in each.** On **D1 SQL database** ([the page](https://dash.cloudflare.com/?to=/:account/workers/d1)),
   open `cyanotype-games` and select **Console**. Paste the whole of the file
   `apps/cyanotype/migrations/0001_practice_games.sql`
   ([its text](https://github.com/abstractclass-org/abstractclass/raw/dev/apps/cyanotype/migrations/0001_practice_games.sql)),
   and run it. Do the same in `cyanotype-games-preview`. Each
   database then lists the tables `practice_games` and `deleted_browsers`.
3. **Bind them to the project.** Go to **Workers & Pages**
   ([the page](https://dash.cloudflare.com/?to=/:account/workers-and-pages)), select `cyanotype`, then
   **Settings → Bindings**. With the
   environment selector at the top right on **Production**: **Add → D1 database**, the variable name `GAMES`, the
   database `cyanotype-games`, and **Save**. Then with the selector on **Preview**: **Add → D1 database**, the variable
   name `GAMES`, the database `cyanotype-games-preview`, and **Save**. The name `GAMES` is the one that the Function
   reads, in both environments. Until Cyanotype's launch, only the previews use their binding.
4. **Turn the sending on:** in GitHub, the repository's **Settings → Secrets and variables → Actions → Variables →
   New repository variable**
   ([the page](https://github.com/abstractclass-org/abstractclass/settings/variables/actions/new)), with the name
   `CYANOTYPE_STORE_PRACTICE_GAMES` and the value `on`, then **Add variable**. The job `cyanotype`
   gives it to the build as `VITE_STORE_PRACTICE_GAMES`, for production and for the previews. Hedge School's variable
   `HEDGESCHOOL_STORE_PRACTICE_GAMES` does not change Cyanotype's build.
5. **Deploy again:** push to `dev`, or run the workflow **Deploy** on `dev`
   ([the page](https://github.com/abstractclass-org/abstractclass/actions/workflows/deploy.yml): **Run workflow**, the
   branch `dev`, then **Run workflow**). A binding and a variable take effect from the next deployment.
6. **Check on the preview:** in `apps/cyanotype`, run `git fetch`, then
   `node scripts/release-check.mjs https://dev.cyanotype-ztp.pages.dev`. Make sure that the line of the Function says
   PASS (`/api/practice-games` answers 400 to a request that is not JSON). Then on
   `https://dev.cyanotype-ztp.pages.dev/practice`, play a game against StampDuty. If the banner "Help Cyanotype get
   better" shows, select **Accept** or **Decline**. Choose **Play as Red**, wait for
   StampDuty's first move, then select **Resign** and confirm with **Resign**. In `cyanotype-games-preview`'s
   **Console**, run `SELECT id, browser, outcome, moves, received FROM practice_games;`. The game is there, with the
   outcome `resigned`.

A later change to the schema is a new file in `apps/cyanotype/migrations/`, run the same way in both databases,
preview first. Its comments are block comments (`/* … */`) only: the Console joins a pasted file into one line, where a
line comment (`--`) hides the rest of the file.

## 10. Mistak (mistak.abstractclass.org)

Mistak is Tak's site ([design 34](design/34-tak-site.md)), in `apps/mistak`. Its own Pages project, `mistak`, serves
it, apart from the other sites'. It is not launched: the job `mistak` of the workflow **Deploy** deploys previews only,
and a push to `main` does not run it ("The launch switch", below). Until the owner's setup below, the job also waits
for the repository variable `MISTAK_EDITION`: without it, GitHub skips the job, so a push deploys no preview of Mistak
and fails no run. Once the variable is set, in each run for another branch, the job checks and
builds the site, as Cyanotype's job does: the packages' checks and tests, the engine's release files that
`apps/mistak/engine.lock.json` pins, each checked by its SHA-256 (`npm run engine -- --deploy`, which refuses a local
engine file), then the site's type check, unit tests and build. Then it uploads `build/` with Wrangler, to a preview
at `<branch>.<the project's pages.dev address>`. A failed step deploys nothing. The job uses the site's secret
`CLOUDFLARE_API_TOKEN` and the repository variables of section 3: the shared `CLOUDFLARE_ACCOUNT_ID`, `POSTHOG_KEY`
and `CF_ANALYTICS_TOKEN`, Mistak's own edition, `MISTAK_EDITION`, and its practice games' storage,
`MISTAK_STORE_PRACTICE_GAMES` ("Mistak's practice games", below).

- **The early access:** the build takes `MISTAK_EDITION` as its `VITE_EDITION`, from the first deploy. With `early`,
  the header shows "Early Access" beside the name, and it leads to the About page's section on the early access.
- **The build's address** goes into the build, as Cyanotype's does: the tools for playtak's pages will update from it.
  Before the build, the job reads the project's pages.dev address from Cloudflare's API (its `subdomain`). When the
  API gives no address, the job fails with a message and deploys nothing. The same answer gives the project's production
  branch (its `production_branch`): when it is not `main`, the job fails in the same way and deploys nothing.
- **Its pages** are prerendered. Each names its live address as canonical (`src/lib/site.ts`).
- **Its headers** (`static/_headers`): `noindex` on Cloudflare's own addresses for the project, and a year's cache
  for the build's hashed files. `static/robots.txt` names its sitemap.
- **Its 404 page,** `404.html`, from the build (`vite.config.ts`).
- **Its Functions,** on their paths only (`static/_routes.json`):
  - `/api/practice-games` keeps the practice games against Takumi in Mistak's own D1 databases ("Mistak's practice
    games", below).
  - `/relay/` passes PostHog's requests on to PostHog, as Hedge School's does (section 4). Previews have no PostHog
    key, so their pages send nothing to it.
  - `/api/playtak/ptn/<number>` (`functions/api/playtak/[[path]].ts`) gives the PTN of a finished playtak game, because
    playtak's API refuses a request from the site's pages
    ([design 34](design/34-tak-site.md), "The check of CORS"). The handler is `src/lib/import/playtakProxy.ts`. It takes
    that path and the method GET only, sends playtak the number and none of the browser's headers, and keeps a 200
    answer for a day in Cloudflare's cache, which does nothing on a pages.dev address. It needs no setting, no secret
    and no binding. Each import of a playtak game runs it once, and counts against the account's Functions quota,
    as the proxy's requests do (section 4).
- **No analytics on the previews, no address and no link:** until the launch, the site has no PostHog key and no
  Web Analytics token (the job gives them to `main` only), no domain, and no link from the hub or from the other
  sites ([design 34](design/34-tak-site.md), "How the site stays unlaunched").

**The owner's steps, once,** before the previews can deploy. Until step 2 is done, GitHub skips the job `mistak`
on each push. Do step 1 before step 2: with the variable and no project, the job fails at its step "The branch and its
address" on each push to a branch other than `main`, and deploys nothing.

1. **Make the Pages project, with `main` as its production branch.** On a computer with Node.js, in a terminal, run
   `npx wrangler@4.144.0 login`. A browser tab opens on Cloudflare: sign in, then select **Allow**. Then run
   `npx wrangler@4.144.0 pages project create mistak --production-branch=main --force`. If Wrangler asks for an
   account, select the account that holds the project `hedgeschool`. Keep `--force`: without it, Wrangler 4.144 tries to
   make the project in Cloudflare Workers in place of Pages. The project's name is `mistak`. The command prints the
   project's address. If it is not `https://mistak.pages.dev/`, Pages gave another address because that one is taken:
   tell the coordinator the address that the command printed, because `apps/mistak/scripts/release-check.mjs` names the
   address.
2. **Set the edition.** In GitHub, open
   `https://github.com/abstractclass-org/abstractclass/settings/variables/actions` and click **New repository
   variable**. Name: `MISTAK_EDITION`. Value: `early`. Click **Add variable**. The variable is the repository's, for
   every branch. From the next push, the job `mistak` runs.
3. **Deploy a preview.** In GitHub, open
   `https://github.com/abstractclass-org/abstractclass/actions/workflows/deploy.yml`, click **Run workflow**, choose
   the branch `dev`, and click **Run workflow**. Wait until the run's job `mistak` shows a pass.
4. **Check the preview.** In a terminal, in the folder `apps/mistak` of a checkout of `dev`, run `git fetch`, then
   `node scripts/release-check.mjs https://dev.mistak.pages.dev`, with the project's address of step 1 after `dev.`.
   Make sure that the last line says `release-check: PASS`. Its lines include `X-Robots-Tag: noindex`, and the
   footer's version, which shows that the job deployed the latest commit of `dev`.
5. **End Wrangler's login** on the computer of step 1, if you do not use Wrangler there:
   `npx wrangler@4.144.0 logout`.

The launch comes later, when the owner says to launch the site (abscls-shfz.18.19): the domain
`mistak.abstractclass.org`, then the launch commit, which removes the job's `if:` ("The launch switch", below).

### Mistak's practice games

The games against Takumi go to a D1 database when they end, as the two other sites' games do (section 7, Hedge
School's design 25, and [design 34](design/34-tak-site.md), "Practice against Takumi"). Production and the previews
each have their own, apart from the other sites': Tak's games never mix with Enclosure's or Blueprints'. The schema is
the file `apps/mistak/migrations/0001_practice_games.sql`: Cyanotype's two tables, with the player's side as `white` or
`black`. The Function (`apps/mistak/functions/api/practice-games.ts`) is the sites' shared one
(`@abstractclass/practice/storedFunction.ts`), with Tak's check (`src/lib/practice/stored.ts`): PTN's moves, and a komi
in half flats within the limit of the record's size, the same limit as the Practice card's.

- **Without `MISTAK_STORE_PRACTICE_GAMES`** (or with a value other than `on`), the build sends no game: Mistak keeps
  each game in the player's games only, asks for no consent, and its Privacy page says nothing of stored games.
- **With the variable and no binding,** the Function answers 503, and each game waits in the player's browser (50 at
  most) and goes on a later visit. The player sees no error. `release-check.mjs` writes its line of the Function as
  WAIT, which does not fail the run, while the deployed build has the variable off, and as FAIL once it has it on.

**The owner's steps, once.** They start after the merge of abscls-shfz.18.49 into `dev`, which adds the migration and
the Function, and once the Pages project `mistak` exists and the variable `MISTAK_EDITION` is set.

1. **Create the two databases.** Go to **D1 SQL database** ([the page](https://dash.cloudflare.com/?to=/:account/workers/d1)),
   select **Create Database**, and give the name `mistak-games`. Leave the location as Cloudflare chooses it. Then
   create a second one, `mistak-games-preview`.
2. **Make the tables in each.** On **D1 SQL database** ([the page](https://dash.cloudflare.com/?to=/:account/workers/d1)),
   open `mistak-games` and select **Console**. Paste the whole of the file
   `apps/mistak/migrations/0001_practice_games.sql`
   ([its text](https://github.com/abstractclass-org/abstractclass/raw/dev/apps/mistak/migrations/0001_practice_games.sql)),
   and run it. Do the same in `mistak-games-preview`. The file holds four statements, in this order: the table
   `practice_games`, its two indexes, and the table `deleted_browsers`. Each database then lists the tables
   `practice_games` and `deleted_browsers`.
3. **Bind them to the project.** Go to **Workers & Pages**
   ([the page](https://dash.cloudflare.com/?to=/:account/workers-and-pages)), select `mistak`, then
   **Settings → Bindings**. With the environment selector at the top right on **Production**: **Add → D1 database**,
   the variable name `GAMES`, the database `mistak-games`, and **Save**. Then with the selector on **Preview**:
   **Add → D1 database**, the variable name `GAMES`, the database `mistak-games-preview`, and **Save**. The name
   `GAMES` is the one that the Function reads, in both environments. Until Mistak's launch, only the previews use
   their binding.
4. **Turn the sending on:** in GitHub, the repository's **Settings → Secrets and variables → Actions → Variables →
   New repository variable**
   ([the page](https://github.com/abstractclass-org/abstractclass/settings/variables/actions/new)), with the name
   `MISTAK_STORE_PRACTICE_GAMES` and the value `on`, then **Add variable**. The job `mistak` gives it to the build as
   `VITE_STORE_PRACTICE_GAMES`, for production and for the previews. The other sites' variables
   (`HEDGESCHOOL_STORE_PRACTICE_GAMES`, `CYANOTYPE_STORE_PRACTICE_GAMES`) do not change Mistak's build.
5. **Deploy again:** run the workflow **Deploy** on `dev`
   ([the page](https://github.com/abstractclass-org/abstractclass/actions/workflows/deploy.yml): **Run workflow**, the
   branch `dev`, then **Run workflow**). Wait until the run's job `mistak` shows a pass. A binding and a variable take
   effect from the next deployment.
6. **Check on the preview:** in a terminal, in the folder `apps/mistak` of a checkout of `dev`, run `git fetch`, then
   `node scripts/release-check.mjs https://dev.mistak.pages.dev`. Make sure that the line of the Function says PASS
   (`/api/practice-games` answers 400 to a request that is not JSON), and that the last line says
   `release-check: PASS`. Then open `https://dev.mistak.pages.dev/practice`. If the banner "Help Mistak get better"
   shows, select **Accept** or **Decline**. Under "Choose your side to start", select **Black** (the button "Play as
   Black"), wait for Takumi's first move, then select **Resign** and confirm with **Resign**. On
   **D1 SQL database** ([the page](https://dash.cloudflare.com/?to=/:account/workers/d1)), open
   `mistak-games-preview`, select **Console**, and run
   `SELECT id, browser, side, outcome, moves, received FROM practice_games;`. The game is there, with the side `black`
   and the outcome `resigned`.

**Through Cloudflare's API** (its MCP server), steps 1, 2, 3 and the query of step 6 do the same, in this form:

- Step 1: create each database by its name only, and keep the id that each answer gives.
- Step 2: read the file from a checkout of `dev`, and send its whole text as one query to each database. The query
  runs the file's four statements in their order.
- Step 3: in the Pages project `mistak`, the dashboard's **Production** is the deployment configuration `production`,
  and **Preview** is `preview`. Give each the D1 binding `GAMES` with its database's id: `mistak-games` in
  `production`, `mistak-games-preview` in `preview`. Read the project's configuration before and after the change,
  and make sure that the change removed no other binding or variable.
- Step 6: run the `SELECT` as a query of `mistak-games-preview`.

Steps 4 and 5 are GitHub's, and step 6's game needs a browser: Cloudflare's API does not do them.

A later change to the schema is a new file in `apps/mistak/migrations/`, run the same way in both databases, preview
first. Its comments are block comments (`/* … */`) only: the Console joins a pasted file into one line, where a line
comment (`--`) hides the rest of the file.

## The launch switch

A push to `main` deploys each launched site live, and a push to another branch deploys a preview of each site. A site
that is not launched yet must not go live with another site's release. So its job in `.github/workflows/deploy.yml`
deploys previews only: on `main`, an `if:` on the branch skips the job. The job `mistak` has this switch until
Mistak's launch, as the job `cyanotype` had it until Cyanotype's. Its `if:` also waits for the owner's setup of
section 10, the repository variable `MISTAK_EDITION`:

```yaml
  mistak:
    if: github.ref_name != 'main' && vars.MISTAK_EDITION != ''
```

A skipped job deploys nothing, and the site's live address stays as it was. The run of `main` still passes. The
switch is enough because the production branch of each Pages project is `main` (section 3, and step 1 of sections 8
and 9). Wrangler's `--branch` gets the same branch name that the `if:` tests, so a push to another branch makes only
a preview.

**A new site's job starts with the switch.** The commit that adds the job to `deploy.yml` gives it the `if:` and the
comment above it. So its previews deploy at once, and its live deploy waits for its launch.

**A site's launch is one commit,** made on `dev` when the owner says to launch the site. It removes the job's `if:` and
the comment above it. The workflow's other comments and this document stay true after the launch, so the commit needs
no other change to them. The commit reaches `main` with the next release (`git push origin dev:main`), and only when
the owner says to release. Its run deploys the site live, with the other launched sites. Make the commit just before
that release: when it is on `dev`, any release launches the site. After the deploy, mark the launch done in the
site's own section, as its other steps are. Section 9, step 3, gives Cyanotype's release.

**A deploy job does not stay skipped without an issue** that says when it runs again. A job that is skipped on every
branch uploads nothing, so nothing tests its upload, and its first upload could be a release.

- **The launch switch alone needs no issue.** It skips the job on `main` only, and each push to another branch uploads
  a preview with the same steps. So the site's launch is not the job's first upload.
- **A second condition in the `if:` can need one.** Mistak's job also waits for `MISTAK_EDITION`. While that variable
  is not set, the job is skipped on every branch, and an open issue says when the setup of section 10 is done.
- **Before a launch commit,** make sure that the job passed on `dev`'s latest push. A run passes with a skipped job, so
  read the job's own result, not the run's.

The switch stops one mistake: a site that is not launched yet goes live with another site's release. It does not stop
a push to `main` that the owner did not say to make. The owner's word to release stays the gate on every push to
`main`.

## Deploy, check and roll back

- **Check the tests first:** release only a commit that passed the workflow **Tests** in a run of its own, started by
  hand on `dev`. A coordinator starts that run before the owner is asked whether to release the commit:
  1. Start it while `dev` is at the commit: `gh workflow run tests.yml --ref dev`.
  2. Find its id: `gh run list --workflow tests.yml --event workflow_dispatch --branch dev --commit <the full hash>`. A
     run shows there some seconds after its start. When none shows after a minute, `dev` was at another commit.
  3. Read it when it has ended: `gh run view <id>` shows the run and its nine test jobs. Each must be green.

  Only this run counts for the release. The green mark beside the commit is not enough: it can come from the branch's
  run, or from a push that ran no test (the next paragraph). The run by hand is a second sample, which finds the cases
  that fail by chance.

  **A push does not repeat a green run.** The commit that a branch merges has a green run already, so the push to `dev`
  first looks for a run that covers it: the run of the Tests with the newest result at the same commit, if each of its
  nine test jobs is green. With one, the test jobs stay out, and GitHub lists them as skipped. The job `after-deploy`
  names that run in the job's summary and in the last line of its step "Look for a run that covers this one, or wait for
  the Deploy": `after-deploy: covered by run <id>, attempt <n>: <url>`. **A covered run counts by the run that it
  names:** its own green mark says nothing more. In every other case the test jobs run, for example when the newest
  result is red or cancelled, or when GitHub gives no answer. A run by hand always runs every job, and so does a run
  that is started again with **Re-run all jobs**.

  A run has nine test jobs, which run at the same time (`.github/workflows/tests.yml`). A push cancels no run of the
  Tests and waits for no other commit's Tests, so each commit keeps its result.

  **The Deploy goes first.** GitHub runs 20 jobs at once for the organization. A push to `dev` starts one job of Tests,
  `after-deploy`, beside the Deploy's jobs. When no run covers the commit, the nine test jobs start when that Deploy
  has ended, green or not. They start without it when no Deploy of the commit shows in 3 minutes, or when it has not
  ended after 15. The last line of the job's step says which (`scripts/after-deploy.mjs`). The Deploys of `dev` run
  one after the other, so the wait can include the Deploy of the push before. In a run by hand, the job ends at once.
  When other runs hold about 19 places or more before the push, the Deploy still waits for them.

  Each test job builds the site as production does, with the practice games' storage on:
  - **`test (layout)`, `test (long)`, `test (failure)` and `test (other)`, on Linux:** the four parts of the job
    `test`, each a job on its own runner with its own previews. Each runs a part of the browser tests in Chromium: the
    layout test (tests/layout.spec.ts), the files of the variable `LONG_SPECS` in `tests.yml`, those of its variable
    `FAILURE_SPECS`, or every other spec file in tests/. Each case runs in one part, and a new spec file goes into
    `other` (`scripts/test-parts.test.mjs` checks both).
    `LONG_SPECS` holds the files that take the most time, such as Cyanotype's practice games against the bot
    (`cyanotype-practice.spec.ts`) and the live reviews with the engine (`cyanotype-live-review.spec.ts` and
    `mistak-live-review.spec.ts`). The other tests of a review load a stored one. `FAILURE_SPECS` holds the files about
    what goes wrong, such as an engine that fails or a game that the browser does not keep, and about what the browser
    keeps. `test (long)` first runs the tests of
    the three Git hooks (`scripts/*.test.sh`). Before its browser tests, it also runs `npm run check:all` at the root.
    That command holds the one list of the other checks before the browser tests (`scripts/check-all.mjs`). Run it
    before a push to get the same result. The three other parts run only its engine and build steps (the variable
    `BUILD_STEPS`). So a failed check, such as a hook's test, a type check or a unit test, turns `test (long)` red
    before its browser tests, and the other parts still give their results. A failed engine or build step turns each job
    red. `test (long)` also makes the partners' test builds of Cyanotype and Mistak, in a copy of the checkout, and runs
    the two sites' cases of a partner's page on them (`tests/partner-build.ts`). No other job takes these cases.
  - **`test-windows (layout)`, `test-windows (long)`, `test-windows (failure)` and `test-windows (other)`, on
    Windows:** the same four parts, by the same lists, without the cases that need a partners' test build.
    They run in Playwright's own Chromium, with Windows' scroll bars, Windows' fonts (`system-ui` is
    Segoe UI there) and Windows' drawing of text. Linux does not show these. They change where text wraps or overflows.
    Each runs only the engine and build steps of `check:all`. On this runner, a page's request for a chunk of the site's
    code sometimes fails with `net::ERR_NO_BUFFER_SPACE` (Windows' socket buffers), and a case fails. When each failed
    case's page log shows a fault of the machine's sockets (`ERR_NO_BUFFER_SPACE`, `ERR_NETWORK_CHANGED` or
    `ERR_ADDRESS_IN_USE`), the job reruns those cases once, on the same builds and previews (`scripts/fault-rerun.mjs`).
    The rerun also takes the cases that such a failure left unrun (of their `beforeAll`, or of an earlier case of their
    serial group). It passes only when each of these cases passes. A failure without such a fault, or more than 3 failed
    cases, gets no rerun. The job's summary names each first failure with its fault, then the rerun's result. The part's
    artifact then keeps the first run's files in `test-results-first`.
  - **`test-webkit`, on Linux:** three specs in WebKit, Safari's engine, on the three sites: the load notice
    (tests/load-notice.spec.ts), and a page left while its engine downloads (tests/engine-leave.spec.ts) or while
    something else of the site's loads (tests/site-leave.spec.ts). It runs only the engine and build steps of
    `check:all`. Its install of WebKit's system packages usually takes under a minute, but it took half an hour on a
    slow mirror. So it has a job and a time limit of its own: a slow install cannot stop the Chromium tests.

  Each job installs its browser in two tries, each a step with its own time limit. The first try has 4 minutes on Linux
  and 2 on Windows. When it fails or reaches its limit, the job stays green, and the step "second try" runs. On Linux,
  that step ends what is left of the first try and lets apt take the image's next mirror. It has 10 minutes for
  Chromium, 25 for WebKit and 5 on Windows. When the second try fails too, the job is red at that step.

  The sweep loads each page at every width from 360 to 1,920 pixels, with real scroll bars (tests/layout.spec.ts). A
  failed run keeps the failures' screenshots for a week (the run's **Artifacts**: `browser-tests-layout`,
  `browser-tests-long`, `browser-tests-other` and `browser-tests-webkit` for Linux, and `browser-tests-windows-` with
  the part's name for Windows).

  Each job also serves Cyanotype's build (`apps/cyanotype`) on port 4174, beside the site's preview on port 4173, and
  sets `CYANOTYPE_BASE_URL=http://127.0.0.1:4174`. The build is the early access (`VITE_EDITION=early`), as the site's
  is. It has the engine's release files that `apps/cyanotype/engine.lock.json` pins, so the tests that need them run,
  such as the review of Cyanotype's test game. Each job takes the build and the files that its own `check:all` made (its
  steps `cyanotype-engine` and `cyanotype-build`), so every job tests the same builds. Each job keeps Cyanotype's
  downloads in a cache, by the lock. Each Cyanotype test that a job runs uses this preview, except the cases that need
  the partners' test build. In CI, `playwright.config.ts` stops the run with a message when `CYANOTYPE_BASE_URL` is
  missing. Outside CI, the Cyanotype tests skip without it ([working-notes.md](working-notes.md), "The tests on
  Cyanotype").

  Each job also serves Mistak's build (`apps/mistak`) on port 4175, and sets `MISTAK_BASE_URL=http://127.0.0.1:4175`, in
  the same way: the early access, from the step `mistak-build` of `check:all`. It has the engine's release files that
  `apps/mistak/engine.lock.json` pins, from the step `mistak-engine`. Each job keeps Mistak's downloads in a cache, by
  the lock. In CI, `playwright.config.ts` stops the run when `MISTAK_BASE_URL` is missing. Outside CI, the Mistak tests
  skip without it.

  **A run that is red by a skip.** Playwright counts a skipped case as no failure, so a skip would pass the run and test
  nothing. In CI, the reporter `tests/skip-reporter.ts` fails each of the nine test jobs when a case skipped itself
  (`test.skip()` or `test.fixme()`, on the case, on its describe or in its body). The job's log ends with the list of
  these cases: each has its file and line, its title and the reason that its skip gives. To fix the run, make each
  case run in CI, or delete it. A case skips for a reason, such as a site's address that is missing or a feature that
  is not there yet: fix that reason, and do not add the case to a list, because there is none. A case that a filter
  leaves out (`--grep`, a file name) is no skip. A case that did not run because its `beforeAll` or an earlier case of
  its serial group failed is no skip either: the failed case is the failure. The Windows job's rerun
  (`scripts/fault-rerun.mjs`) does not run when a case skipped itself, so the skip stays in the result. The reporter
  works only with `CI` set: a short run on a computer, with no address of Cyanotype or Mistak, skips their cases on
  purpose and passes. To get the check there, set `CI=1`, `CYANOTYPE_BASE_URL` and `MISTAK_BASE_URL`. The cases that
  need a partners' test build then fail without `CYANOTYPE_PARTNER_BASE_URL` and `MISTAK_PARTNER_BASE_URL`
  (`tests/partner-build.ts`). A `--reporter` list on a command line replaces the config's list, and then this check
  does not run, so the workflow gives none (`scripts/skip-reporter.test.mjs` checks it). `PLAYWRIGHT_JSON_OUTPUT_FILE`
  adds a JSON report to the config's list.

  **A run that is red by a `test.only`.** A `test.only` leaves every other case out of the run, and no reporter sees
  those cases. In CI, `forbidOnly` in `playwright.config.ts` fails such a run before its first case, and the log names
  the file and the line. To fix the run, remove the `.only`. On a computer, with no `CI` set, `test.only` works.
- **The sweep in Edge, as an option,** on this computer, by the owner: it shows Edge's own drawing, with this
  computer's settings. A plain `npm run test:layout` runs no Edge. The project `edge` comes only when the
  environment has `HS_EDGE=1`. In `apps/hedgeschool`, build as production does (`VITE_EDITION=early npm run build`),
  start the preview (`npm run preview -- --host 127.0.0.1 --port 4173`), and run `HS_EDGE=1 HS_WHOLE_SUITE=1
  npx playwright test --project=edge` (about 7 minutes). A worker does not run Edge, because its profile signs in to the
  owner's Windows account. Any run can use another site:
  `BASE_URL=https://dev.hedgeschool.pages.dev HS_WHOLE_SUITE=1 npm run test:layout`.
- **Deploy:** release `dev` to `main` (`git push origin dev:main`). The workflow **Deploy** builds and uploads each
  launched site in a few minutes (Hedge School's build runs the unit tests and the type check again). A failed build
  leaves the live site as it was. A site that is not launched yet deploys nothing live ("The launch switch", above).
  Try a change first on `dev`'s preview.
- **Check:** `node scripts/release-check.mjs <base URL> [<commit>]` in the site's folder (`apps/hedgeschool`,
  `apps/cyanotype` or `apps/mistak`) does the checks below against the live site or a preview, when the workflow
  **Deploy** has finished. Without a commit, it takes `origin/main` for the live site and the project's address, and
  `origin/dev` for dev's preview: run `git fetch` first. It checks the engine's files against the `engine.lock.json` of
  a commit, as Git keeps it, never against the checkout's file. That commit is the one that the command names. When the
  command names none, it is the commit that the home page's footer names, the deployed commit. So after a rollback, a
  run with no commit says FAIL on the footer's line, which expects the branch's commit, and checks the engine's files
  against the deployed commit's lock. Its first line names the lock's commit, and says `read from the footer` when the
  footer gave it. A home page that does not answer, a footer that names no commit, or a commit that the clone does not
  have stops it with exit code 2. For a commit that the clone does not have, its line says to run `git fetch`. Each line
  says PASS, FAIL or INFO, or WAIT on Mistak alone. The last line says `release-check: PASS` or `release-check: FAIL`.
  The checks that the sites share are in `packages/site/src/release-check.mjs`. Each site's script gives its addresses,
  its header's links and its pages that lead home (Mistak has none). The check of the practice games' Function is a
  shared one too: a site's script asks for it with `practiceGames: true`, as Hedge School's and Cyanotype's do. A
  script can add checks of its own (`ownChecks`). Mistak's adds its own check of that Function, because its deployment
  can have no database yet: the WAIT line is that check's, and it does not count ("Mistak's practice games", above).
  The header's links, the pages that lead home, the practice games' check and the site's own checks come from the
  checkout's code, not from the commit. When the code that gives them (the site's script and
  `packages/site/src/release-check.mjs`) differs between the commit and the checkout, each of their PASS and FAIL lines
  says `(from this checkout)` after the name of its check. A request after the home page that gets no answer says FAIL
  on its check's line, with `the request failed` and the reason, and the check goes on. Another error of a check, such
  as a body that is not JSON, says FAIL with its message. The checks, all true on Hedge School's live site on
  2026-10-18 at commit `b4f0472`, and on its dev preview on 2026-10-20 at commit `f50704c`:
  - the footer's version is the commit that the deploy built.
  - the live address answers with no `X-Robots-Tag`, the project's address (`hedgeschool.pages.dev`,
    `cyanotype-ztp.pages.dev`, `mistak.pages.dev`) and the previews with `noindex` (design 23), and an unknown address
    answers 404.
  - `/_app/immutable/…` and `/engine/<id>/<file>` carry `Cache-Control: public, max-age=31536000, immutable`, and
    `/engine/manifest.json` does not.
  - the manifest names every file of `engine.lock.json`, with its SHA-256. The CPU module is served as
    `application/wasm`. The largest network (Hedge School's 20.6 MB, Cyanotype's 2.2 MB) and the terms download whole,
    as the page reads them (the manifest's parts, joined and decompressed), with the lock's SHA-256.
  - the header shows Practice, Review, Analysis, Tools, Notation and About, and "Early Access" while the site is in
    the early access. The check reads a link's whole text, without what is hidden from assistive technology.
  - the pages that are not in the early access lead home. Hedge School: `/puzzles`, `/learn` and `/lab/engine`.
    Cyanotype: `/lab/board`.
  - the Function on `/api/practice-games` answers 400 to a request that is not JSON. On Mistak, a 503 is a WAIT while
    the deployed build stores no practice games.
  - on the live site only: the domain's answers are signed (DNSSEC validated).

  A release's own changes need their own checks beside these.
- **A new engine:** change `engine.lock.json` to the new release (its tag, each asset's name, SHA-256 and size), and
  push. The paths under `/engine/` name the build and the network, so browsers download the new files and keep no stale
  ones. So a changed file needs a new path: a new id in the lock, and a new `dir` for a file that has one. Never give
  a deployed path other bytes, for example an asset replaced in its release, or a network exported again under its
  name. A browser keeps the old file for a year. The check `engine-paths` of `npm run check:all`
  (`scripts/engine-paths.mjs`) reads each version of the sites' locks in Git's history, and fails on a path of a lock
  now that has two SHA-256s. It names the path and the commits. It needs the whole history, so it fails in a shallow
  clone.
- **Roll back:** a rollback makes an earlier production deployment of one site live again, at once, with no build.
  Pages keeps each deployment. Only a production deployment whose build succeeded can come back, not a preview. A site
  that is not launched yet has no production deployment, so it has nothing to roll back ("The launch switch"). A
  rollback changes nothing in Git. The next push to `main`, or a run of **Deploy** on `main`, deploys `main` again to
  every launched site. That ends the rollback. **Deploy** gives each deployment its commit and the commit's first line
  (`--commit-hash`, `--commit-message`).

  **Never roll back past a new version of the browser's store** (`VERSION` in `packages/storage/src/db.ts`). A browser
  does not open a database at a lower version than the database has. So in each browser that had the undone release, no
  page of the older one could open the player's games. Each page would say that a newer version of the site is open in
  another tab, and a load of the page would not help. The games stay in the browser, and a release with the higher
  version shows them again. In place of the rollback, revert the bad change on `dev`, keep `VERSION` and its upgrade as
  they are, and release that.

  **The owner's steps, for each site to roll back.**

  1. Open the Cloudflare dashboard's **Workers & Pages** page,
     <https://dash.cloudflare.com/?to=/:account/workers-and-pages>. If the dashboard asks for an account, select the
     account that holds the projects of step 2.
  2. Select the site's Pages project: `hedgeschool` for Hedge School (`https://hedgeschool.abstractclass.org`),
     `cyanotype` for Cyanotype (`https://cyanotype.abstractclass.org`, after its launch), or `abstractclass` for the
     hub (`https://abstractclass.org`).
  3. Go to **Deployments**. In the **All deployments** list, find two production deployments (branch `main`): the one
     to undo, which is live now, and the one of the release before it. Note the commit of each. The list holds the
     previews (other branches) too. Skip them.
  4. For Hedge School and Cyanotype, check the version of the browser's store. The hub has none.
     - Open a terminal in a checkout of `dev`. Run `git fetch`.
     - For each of the two commits, run `git grep "export const VERSION" <the commit> -- packages/storage/src/db.ts`.
       It prints one line with a number at its end.
     - If the two numbers are the same, go to step 5. If the commit to undo has the higher number, stop: a rollback
       would hide the players' games. Tell the site's coordinator that the release needs a fix on `dev` in place of a
       rollback.
  5. Select the three dotted actions menu of the deployment of the release before, then **Rollback to this
     deployment**. A confirmation window opens. Confirm the rollback in it. The site's production deployment changes
     at once.
  6. Check the site.
     - For Hedge School and Cyanotype, open a terminal in a checkout of `dev`. Run `git pull`, then `npm ci` at the
       repository's root. `git fetch` alone is not enough: it leaves the checkout's older check script, which can
       read the wrong lock. Then run the site's check:
       - For Hedge School, in the folder `apps/hedgeschool`, run
         `node scripts/release-check.mjs https://hedgeschool.abstractclass.org <the commit of the release before>`.
       - For Cyanotype, in the folder `apps/cyanotype`, run
         `node scripts/release-check.mjs https://cyanotype.abstractclass.org <the commit of the release before>`.

       The first line must end with `the engine lock of commit` and the first 7 characters of the commit of the
       release before. The last line must say `release-check: PASS`. If a line says that the commit is not a commit
       in this clone, run the command that the line gives, then run the check again. If a line says
       `the request failed`, make sure that the computer is connected to the internet, then run the check again. The
       check takes three parts from the checkout, not from the commit: the header's links, the pages that lead home
       (`/puzzles`, `/learn` and `/lab/engine` on Hedge School, `/lab/board` on Cyanotype) and the Function on
       `/api/practice-games`. When the checkout's code of the check differs from its code at the commit of the
       release before, the lines of these parts say `(from this checkout)`. Such a line can say FAIL although the
       rollback worked, because the checkout's check can expect a change that the rollback undid. A FAIL on a line
       without `(from this checkout)` shows a fault of the site. For a FAIL with `(from this checkout)` on the
       header's links or on a page that leads home, open the site's address (`https://hedgeschool.abstractclass.org`
       or `https://cyanotype.abstractclass.org`) in a browser. Make sure that the header and those pages are as they
       were before the release that you undid. For a FAIL with `(from this checkout)` on the Function, run
       `git log --oneline <the commit of the release before>..HEAD -- scripts/release-check.mjs` in the site's folder
       (`apps/hedgeschool` or `apps/cyanotype`). It lists the commits after the release before that changed the site's
       check script. If it lists no commit, the FAIL shows a fault of the site. If it lists commits, the FAIL can come
       from their change.
     - For the hub, open `https://abstractclass.org` in a browser and reload the page. The hub shows no version and
       has no check script: check that the change to undo is gone.
  7. Before the next release, undo the bad change on `dev`. In a terminal, in a checkout of `dev`, run `git fetch`,
     then `git log --oneline <the commit of the release before>..<the commit of the deployment undone>`. It lists the
     commits of the release that you undid. Revert each bad one (`git revert <commit>`), or commit a fix. Then run
     `git push origin dev`. Otherwise the next push to `main` deploys the bad change again.

## Test a change of a workflow

A change of a file in `.github/workflows` shows its effect only on GitHub. Test it before its merge on a branch
`ci/<issue id>`. A push to such a branch starts no workflow: **Deploy** leaves these branches out, **Tests** and
**Documents** run on a push to `dev` alone, and **Flips** has no trigger for a push.

1. Start the branch from a commit of `dev` that has the line `branches-ignore: ["ci/**"]` in `deploy.yml`. GitHub reads
   the workflow's file in the pushed commit, so a branch from an older commit still deploys its previews.
2. Push the commit to test: `git push origin HEAD:refs/heads/ci/<issue id>`.
3. Start the workflow: `gh workflow run <file> --ref ci/<issue id>`, for example with `tests.yml` as the file. The run
   takes the file as it is on that branch. For `flips.yml`, use `node scripts/flips-github.mjs` with
   `--ref ci/<issue id>`, which gives the run its inputs.
4. Find the run's number with `gh run list --workflow <file> --branch ci/<issue id>`. Read its jobs with
   `gh run view <run id>`, and the log of the steps that failed with `gh run view <run id> --log-failed`.
5. When the test is done, the branch on GitHub has to go. To delete it needs the owner's word: the coordinator asks for
   it, and then runs `git push origin --delete ci/<issue id>`.

**A new workflow:** GitHub starts a workflow by hand only when its file is on the default branch, `main`, and has the
trigger `workflow_dispatch`. There is one exception: a workflow that has run at least once can start on any branch,
from `gh` or the API ([GitHub's documentation][dispatch]). So a new file that is not on `main` yet needs one run by a
push first. Give it a `push` trigger for its `ci/` branch, push it once, and take the trigger out again.

**A change of `deploy.yml` itself:** a run by hand has no filter for branches. `gh workflow run deploy.yml --ref
ci/<issue id>` deploys the branch's previews to each site's project, at public addresses. Start it only when the test
needs a deployment.

[dispatch]: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch

## What Cloudflare shows

No code of the site runs at Cloudflare, but Cloudflare sees each request to it. On the free plan, the dashboard shows
the requests and the visits. The menu is **Observability** at the account's level, not the Observability of Workers
under **Compute**.

- **Logs, the dataset "HTTP requests":** a row for each request to a hostname of the zone or of the Pages project.
  These include `hedgeschool.pages.dev` and the previews, such as `partner-test.hedgeschool.pages.dev`.
  - **The fields:** the time, the host, the path without its query, the method, the status at the edge and at the
    origin, and the cache status. Also the country, the IP address, the browser, the operating system, the device type,
    the user agent and the verified bot category. Also the security action and its source, the data center and the
    origin's response time. Logs shows no referrer and no response size. The SQL table that custom alerts query,
    `events.httpRequests`, also has the bytes sent. It lists the referrer's host and the query too, but the free plan
    refuses them.
  - **The search:** a query language filters the rows, for example `edgeResponseStatus = 404 AND
    startsWith(clientRequestHTTPHost, "hedgeschool")`. The field list shows each field's top values with their counts.
    The data goes back 30 days.
  - **Two rows for each request to the custom domain,** with the same Ray ID. The zone's row has a cache status
    (Dynamic, Miss, Hit, Revalidated, Bypass) and the origin's status. The row of Pages has the cache status None and no
    origin status. So each total of requests counts the custom domain twice: on the account's home page, in Account
    analytics and in the chart of Logs. To count each request once, filter on the host and on `cacheStatus != "none"`.
    A request to a `pages.dev` address has one row.
- **Analytics, then Web analytics:** the beacon's data. It leaves out bots by default.
  - Visits and page views by referrer, path, host, country, browser and operating system.
  - The Core Web Vitals (LCP, INP, CLS) from the 50th to the 99th percentile, split into their parts. A debug view names
    the element that gave each score.
  - The page's load time, split into DNS, TLS, request and processing.
  - The production build also answers at `hedgeschool.pages.dev`, and Web Analytics counts its visits too. The Host
    breakdown separates them.
- **Analytics, then Account analytics:** totals over 7 days. These are the requests, the bandwidth, the cache's share,
  the rates of 4xx and 5xx answers, the HTTP versions and the content types. It counts the custom domain's requests
  twice, as Logs does.
- **Alerts:** section 6 lists the alerts of this site.
- **Dashboards:** charts from the same data, made from templates (Traffic overview, Security overview, Cache
  performance, Error monitoring) or from nothing.
- **Of no use to this site:** Traces, and the datasets Workers, Containers, R2 and Issues in Logs, are for code that
  runs at Cloudflare. Logpush needs a paid subscription. OpenTelemetry exports the traces of Workers.

How to read the numbers:

- **A low cache hit rate (about 5% of requests) is normal.** Pages keeps the site's files in its own storage, so the
  zone's cache seldom holds them. "Served by Origin" means served by Pages, and it costs nothing.
- **Scanners get most of the 404 answers.** They ask for `/.env`, `/wp-config.php`, `/.git/HEAD` and similar paths.
  Cloudflare's free managed rules block some of them with a 403, and also POST requests to `/`.
- **A broken link of the site shows in Web Analytics, not among the 404 answers.** On the free plan, no record of a
  request gives its referrer. Logs has no such field. The SQL API and the GraphQL API refuse the referrer's host
  (`clientRefererHost`) and the query (`clientRequestQuery`) of `events.httpRequests`, although the table lists them.
  The beacon records the referrer of each page view, also on the 404 page, because the layout starts it on every page.
  A view at a path that is not a page of the site is a view of the 404 page. If its referrer has the same host, a link
  of the site led there. This query selects these views, as far back as Web Analytics keeps them (6 months):

  ```sql
  SELECT "requestHost", "requestPath", "refererPath", count() AS "views"
  FROM "events"."rumPageloadEvents"
  WHERE "accountTag" = '<the account ID>' AND "refererHost" = "requestHost"
    AND "requestPath" NOT IN ('/', '/review', '/analysis', '/practice', '/editor', '/how-reviews-work', '/tools',
      '/notation', '/about', '/developers', '/privacy', '/notices', '/import', '/learn', '/puzzles', '/lab/engine')
  GROUP BY "requestHost", "requestPath", "refererPath"
  ```

  The list holds every page of the site: the sitemap's pages and four more. Add each new page to it. The query sees
  only pages that a browser opens with the beacon. It does not see a missing file, a bot, or a browser that blocks the
  beacon. In the dashboard, the Path breakdown of Web analytics shows the same views, and its Referer breakdown shows
  the referrer's host.
- **Each deploy leaves old code behind.** A page that loaded before a deploy, or a crawler that read that page, asks
  for that build's files under `/_app/immutable/`. Pages serves only the new build's files, so these requests get 404.
  In a navigation, SvelteKit then loads the page again in full.
- **Crawlers read text as links.** The notices page's code holds the names `LICENSE.txt` and `NOTICES.txt`. A crawler
  asked for them under `/_app/immutable/nodes/`, the folder of that code, and got 404.
- **Crawlers come to every address:** AI search, AI crawlers and search engines. `noindex`, on the preview addresses,
  keeps a page out of an index. It does not stop the crawl.

## Not part of the site

- **Porkbun's DNS records are not used:** the nameservers are Cloudflare's, so only Cloudflare's records answer.
  Records still listed at Porkbun can be removed, for clarity. Porkbun's URL forwarding and email forwarding would not
  work either, for the same reason.
- **The bare domain and `www`:** Cloudflare copied Porkbun's parking records when the domain was added, all proxied: two
  A records for `abstractclass.org` (`207.207.210.107` and `207.207.210.229`) and a CNAME for `www`
  (`pixie.porkbun.com`). Porkbun's parking servers have no certificate for the domain, so Cloudflare answered HTTP 525.
  Cloudflare reads a domain's records from its old nameservers when the domain is added, and Porkbun's ALIAS record for
  the bare domain answered as the parking server's two addresses, so Cloudflare kept them as A records. At Porkbun the
  record showed as an ALIAS to `pixie.porkbun.com`, not as A records. Until the domain has a site of its own, these
  records go (they went on 2026-10-12, at Porkbun and at Cloudflare): the addresses then do not resolve, which is
  cleaner than an error page. The only record left is `hedgeschool`'s CNAME to `hedgeschool.pages.dev`. The hub takes
  the bare domain as a custom domain of its own Pages project (section 8), and Pages adds its record.
