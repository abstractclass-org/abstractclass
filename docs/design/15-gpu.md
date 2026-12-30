# The review on the visitor's GPU

**Status:** in force, built. Request [06](../requests/06-webgpu.md) asked the engine repository for the GPU module.

## Context

The review searches every position of a game in the visitor's browser, one position for each CPU worker
([design 02](02-static-site.md)). The network takes about 97% of a search's time. The engine repository's release
`wasm-v2-engine-06534ee` added a GPU module, and `wasm-v2-engine-632f2a0` made its graphs half as large: many searches
in one worker, whose network evaluations go to the GPU in batches through ONNX Runtime Web on WebGPU (the engine
repository's [games/enclosure/docs/design/19-webgpu-module.md](https://github.com/abstractclass-org/engines/blob/main/games/enclosure/docs/design/19-webgpu-module.md)).
The GPU is fast only in batches: one search alone runs no faster there than on a CPU worker. It needs JSPI and WebGPU,
which Chrome and Edge have from version 137.

## Decision

1. **The GPU worker is one more worker.** It joins the CPU workers in the review's pool and does not replace them. It
   runs 16 searches at once, and each counts as one engine in the pool. The engine repository measured 16. It starts
   when more tasks wait than the CPU workers can take: none is free, and each worker that still loads takes one. So a
   finished review loads no GPU, and neither does one search after the workers' idle release. That release ends the GPU
   worker too ([design 09](09-engine-settings.md), "An idle review keeps no search engine"). A GPU worker that still
   loads then ends when it has loaded, unless a new search came first. The setting's line then says "Waiting", and the
   next backlog starts the GPU again. A GPU that did not start stays off through the release, and the line still says
   that it did not start. The page tries it again when the setting changes. A new review, a new load of the page and
   another network that loads each try it once, because each has a pool of its own.
2. **A task takes a free CPU worker first,** and a free GPU engine when no CPU worker is free.
3. **A setting: Auto, On or Off.** It is in the engine settings, under the workers. Auto is the default.
4. **Auto tests the GPU on its first use, on the review's own work.** The GPU joins the review at once. When the GPU
   worker and the CPU workers have each searched for 20 seconds, the page compares the GPU worker's network
   evaluations a second with one CPU worker's visits a second. Where the GPU is slower, it leaves the review, and Auto
   keeps it off from then on. The browser keeps the result for each network, each GPU (by the vendor and
   architecture that WebGPU gives: "nvidia blackwell") and each build of the GPU module, which a new release can make
   faster. The setting's line names the GPU and gives its speed as a multiple of a worker's. The test counts only
   the seconds in which the GPU and the CPU workers search, and it has no time limit. The GPU searches only when no
   CPU worker is free (item 2). So the test waits when a short review has ended, and also while a worker searches
   alone once the workers have their 20 seconds. While the test waits, the line says "In use. The speed test
   continues with the next searches." While it measures, the line says "In use. Testing its speed against a worker…".
   When the setting turns to On during the test, the test goes on and Auto keeps its result, but the line shows the
   test only under Auto. When the setting returns to Auto before the test ends, the line shows the test again. Off ends
   the test with the GPU worker. When the setting then turns to Auto, the next GPU worker has a test of its own, which
   adds to the seconds that the ended test counted. A change between Auto and On while the GPU worker loads keeps that
   one load. The line still says that the GPU's files load. A load that began under On and ends under Auto follows the
   stored result. With no stored result, the test runs. With one that says that the GPU is slower, the line says so as
   soon as the setting turns to Auto, and the GPU worker ends once it has loaded. A GPU worker whose load began and
   ended under On has no test while it stays, also when the setting turns to Auto later. The test then runs with the
   next GPU worker that loads under Auto.
5. **One cache for both modules.** The page keys a result from the GPU by the workers' search, as it keys a result
   from a CPU worker ([design 05](05-review-analysis.md), item 3). The page uses the GPU module only when it reports
   the workers' search (`gpu.svelte.ts`). A review can mix the two.
6. **The deploy compresses the large files.** Cloudflare Pages serves no file over 25 MiB. The deploy stores each
   network's graph and ONNX Runtime's WebAssembly compressed with gzip, and splits a compressed file over 24 MiB into
   parts. The page joins the parts, decompresses them and checks the SHA-256. A part's name holds a hash of the
   compressed bytes: a browser keeps each file for a year, and a new version of Node can compress a file to other
   bytes. No file needs parts now.
7. **A GPU that is lost while it runs gets one more try.** A GPU is lost when a search on it fails for another reason
   than the engine's own reply. For example, the browser lost the GPU device, or the GPU worker ended. The GPU worker
   then leaves the review, its searches run again on the CPU workers, and one error report goes. The line says "Off: the
   GPU failed during a search. The workers do all the searches. The page tries the GPU again after a pause in the
   searches." The pause is the idle release (item 1): after it the line says "Waiting", and the next backlog starts the
   GPU. A second loss in the same review keeps the GPU off, with a second error report, and a release no longer tries it
   again. The line then says "Off: the GPU failed again during a search. The workers do all the searches. To try the GPU
   again, change this setting." A change of the setting starts the count again, and so does the control of a new pool,
   as for a GPU that did not start (item 1).

## Why

- **One more worker.** The engine repository measured that the GPU and the CPU workers together are faster than
  either alone, on an Apple laptop too.
- **The CPU first.** Each search on the GPU waits for its batch, so it runs slower than a search on a CPU worker. On the
  engine repository's RTX 5080, 16 searches ran at 571 visits a second together, 36 each, against 83 for one CPU worker.
  The GPU gains by the number of its searches. So the CPU workers take the work first, and the GPU takes the rest: in
  the sweep and the label stage, that is most of the game. A few deep searches, such as the position on screen's, then
  run mostly on the CPU workers. Where the GPU took them first, they ran in small batches while the CPU workers were
  idle. KataGo's analysis config gives the same advice: many positions at once on the GPU.
- **Auto, with a test.** GPUs differ a lot. On the engine repository's RTX 5080, the GPU worker ran 7 times faster
  than one CPU worker. A weak integrated GPU can be slower than a CPU worker, and there a CPU worker does the same work
  better.
- **The test on the review's own work.** Request 06 first planned a test of a few evaluations, in a second or two,
  before the review. The test on real work measures what the review gets: full batches from the label stage, the
  search's own CPU time in the GPU worker, and the CPU workers' speed while the GPU worker runs beside them. A
  second or two would mostly measure the first batches, which compile the GPU's kernels. So the test's count starts
  after the GPU's first batch. And the test's work is not lost: it is the review's.
- **Evaluations, not visits, for the GPU.** A search on the GPU runs at a sixteenth of the GPU's speed, so it can take
  minutes on a weak GPU: on the integrated Radeon, a search of 707 visits took about three minutes. A count of the
  visits of the searches that end would see almost none of that work in 20 seconds. The first build counted so, and
  gave the Radeon 2 visits a second. The GPU's library counts its evaluations as they happen, and the page samples
  that count once a second. A visit needs at most one evaluation, so the comparison leans to the CPU a little.
- **Two losses, and not one or many.** WebGPU gives a page no cause that its code can use: the reason is "destroyed"
  when the page itself ended the device, and else "unknown", and the message is for debugging only. The [best practices
  for device loss](https://toji.dev/webgpu-best-practices/device-loss.html) say so. They name a crash or an update of
  the driver, too much load on the GPU, and a shader that runs too long, and say that a new try can work. So one loss is
  no reason to stop.
  A second one makes a lasting cause more likely, and each loss costs the player: up to 16 searches start again on the
  CPU workers, and the GPU's files load again. No source that we read gives a number for a page such as ours. Chrome
  refuses a page a new adapter after a second crash of its GPU process within two minutes, until the page loads again
  (the same page says so).
  [Babylon.js](https://github.com/BabylonJS/Babylon.js/blob/master/packages/dev/core/src/Engines/webgpuEngine.pure.ts)
  makes at most 5 tries in a row to start its device, and
  [web-llm](https://github.com/mlc-ai/web-llm/blob/main/src/engine.ts) makes none.
  **Two is our own choice:** the simplest rule that gives a lost GPU another chance. The error reports were not
  counted for it.
- **One cache.** The two modules are one build of the engine and differ only in the network's arithmetic. They agree
  on the top move in 332 of 332 positions, with the win chance within 2.1e-6. The site does not need reproducible
  searches (request 06): a search on more threads varies from run to run in KaTrain and KataGo too.
- **Compressed files.** ONNX Runtime's WebAssembly is 26.8 MB, and gzip makes it 6.6 MB. gzip makes a graph 9%
  smaller (20.5 MB to 18.7 MB for HedgeFund 0.1).

## Alternatives considered

- **The GPU in place of the CPU workers.** The position on screen would be slower, and the CPU would sit idle.
- **A test before the review** (request 06's first plan). See Why.
- **Compare the GPU with all the CPU workers together.** The GPU worker adds to them and does not replace them. So the
  question is whether the GPU worker is worth more than one more CPU worker.
- **FP16 arithmetic on the GPU.** At most 17% faster, and less exact (the same top move in 30 of 32 positions). The
  graphs of `wasm-v2-engine-632f2a0` keep the weights in FP16, as the network file does, and compute in FP32: half
  the size of the first graphs, with the same outputs.
- **ONNX Runtime from its CDN.** The site would depend on another host. The site serves every file itself
  ([design 02](02-static-site.md)).

## Consequences

- **The first use downloads more:** the GPU module (1.1 MB), its library, ONNX Runtime's WebAssembly (6.6 MB
  compressed) and the network's graph (5.9 MB for HedgeFund 0.1 Lite, 18.7 MB for HedgeFund 0.1, compressed). In all,
  13.7 MB with Lite and 26.5 MB with the larger network. The setting's help line gives the size for the chosen
  network. The browser keeps the files.
- **Memory:** about 13 MB for each of the 16 searches (208 MB), and the graph's weights on the GPU.
- **A browser without JSPI or WebGPU keeps the CPU workers.** The setting's line says what is missing.
- **The test runs once for each network, GPU and GPU module on each browser.** A review shorter than the test leaves
  no result. Then the test continues on the next review. Clearing the site's data clears the result.
- **The cache keys of the earlier engine build no longer matched,** so the stored reviews searched again once with
  the new build. The keys then named the build. They now name the engine's search (design 05, item 3).
- **The gain, measured on one desktop** (an RTX 5080, with the CPU busy with other work): with 4 CPU workers, the GPU
  made the label stage 2.05 times as fast with Lite ([decisions/engine.md](../decisions/engine.md), "The GPU in the
  review").
- **A faster GPU and a slower one, measured on the same quiet desktop:** with Lite, the RTX 5080 made 404 evaluations
  a second, against 62 visits a second for a CPU worker (6.5 times). The CPU's integrated AMD Radeon (2 compute units)
  made 38, against 59 (0.64 times), and Auto turned it off.
- **Not yet measured:** a laptop's integrated GPU and a phone.
- **A GPU that is lost each time sends two error reports in one review.** With no limit, it sent one for each idle
  release: three losses gave three reports. A second loss long after the first counts too: the GPU then stays off until
  the setting changes or a new pool starts (item 7).
- **Off ends the GPU worker at once,** and so does a test that finds the GPU slower. Its unfinished searches run again
  on the CPU workers, and their partial work is lost. Each of them runs at a sixteenth of the GPU's speed, so a new
  search on a CPU worker ends sooner where the GPU is slower than a worker. And Off frees the GPU for the visitor's
  other work.

## In the code

- `packages/engine/src/gpuWorker.ts`: the GPU worker: ONNX Runtime, the engine's library `gpu_engine.mjs`, and a search
  in slices for each engine.
- `packages/engine/src/gpuClient.ts`: the page's side: `GpuEngines` and its slots, and `gpuSupport()`.
- `packages/engine/src/channel.ts`: both workers' messages, on both sides: a promise for each request, and a search in
  slices.
- `packages/engine/src/library.ts`: the engine's library, which the CPU workers use too (`createCpuEngine`).
- `packages/engine/src/artifacts.ts`: a stored file's bytes: its parts joined, decompressed and checked.
- `packages/engine/src/pool.ts`: `SearchEngine`, `addGpu`, `dropGpu`, `measureGpu`, a CPU worker first, and
  `SpeedMeter`.
- `packages/analysis/src/gpu.svelte.ts`: `GpuControl`, one for each pool (the setting applied, the start on a backlog,
  the test), the setting's states, the test's length and the stored results. The engine measure
  (`packages/measure`) takes parts of it too, such as `startGpu` (the GPU worker's start, and the check of its module's
  search), `gpuRatio` and `adapterFacts`. `adapterFacts` is the one place where the site's pages ask WebGPU for the
  adapter, and the engine lab (`/lab/engine`) uses it too. It asks for the high-performance adapter. In the GPU worker,
  ONNX Runtime asks for an adapter by itself. The worker's session names no preference, and the source of ONNX Runtime
  (1.30.0) then asks for the high-performance adapter too. So on a computer with two GPUs, the page names the GPU that
  searches. An update of ONNX Runtime can change its default: the page's request then changes with it. No computer with
  two GPUs was measured.
- `packages/analysis/src/session.svelte.ts`: a `GpuControl` for each pool (`EngineSession`).
- `packages/engine/src/fetch-engine.mjs`: the GPU's files, ONNX Runtime's two files, and the compressed storage.
- `vite.config.ts`: ONNX Runtime's build that takes its WebAssembly from the page, and module workers.
- `scripts/hedgeschool-gpu-check.mjs`: the check of the GPU paths on Hedge School's preview: the review, the Analysis
  board with the GPU beside its one worker, Practice's bot, and the weak walls with the GPU On (the rings show, and no
  request for them reaches a GPU worker). One run checks On, then Auto. It runs only as a GPU-path check, in
  Playwright's full Chromium ([working-notes.md](../working-notes.md), "The GPU in Playwright's Chromium"). With
  `--cpu`, it checks the same pages off the GPU. `scripts/gpu-check.mjs` holds the parts and the limits that it shares
  with Cyanotype's check (`scripts/cyanotype-gpu-check.mjs`).

## Log

- [decisions/engine.md](../decisions/engine.md), "The GPU in the review".
