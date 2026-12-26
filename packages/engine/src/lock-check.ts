// The check of an engine lock's numbers against its release's manifest, which fetch-engine.mjs runs for a lock that
// gives them. A lock copies two kinds of number by hand from the release's manifest (`manifest.json`, an asset of each
// release): the networks' sizes (`sizes`, from the manifest's `engine.sizes`) and an evaluator's `maxThreads` (from
// the evaluator's entry in the manifest's `assets`). The CPU form of the evaluator cannot check them against a
// network (cpu_evaluator.mjs): a wrong size traps ("unreachable") or plays another move with no message. So the step
// compares them with the release's own numbers and stops at a difference (design 03, "The engine's artifacts"). A
// number that the release gives and the lock leaves out is a difference too.
//
// The lock does not pin the manifest. The step compares the numbers with the manifest of each release that a network
// or a file with a maxThreads comes from (its source's tag). That manifest must give the release's tag, and list each
// file that the lock takes from the release with the lock's SHA-256 and size. So the numbers are compared with the
// release of the files that the lock pins, and a new release changes no other entry of the lock. A file from this
// machine (a source that is not a release) has no release's manifest, so the step names it and does not check it: a
// deploy refuses such a file. A lock that gives neither number has no numbers to check: Hedge School's lock gives
// neither.
//
// The lock's files must also be one release's set (checkOneReleaseSet): one of the lock's releases must name every file
// of the lock in its manifest, with the lock's SHA-256 and size. The lock takes each file from the release that first
// shipped its bytes, so that a browser's cache keeps a file that a release did not change (design 33, "The engine's
// files"). A release's manifest names every file of the release, the unchanged ones too. So the newest release of a
// correct lock names all its files. A lock that pairs a file of one release with an older file that the release
// replaced has no such release: for one, the threaded bot of a new release with the evaluator of an older release,
// which the new release changed. The rule needs no order of the releases. The step reads the manifest of every
// release of the lock for it.
//
// The step also takes the lock's engine modules from one engine commit (checkOneEngineCommit, design 03, "The engine's
// artifacts"). The engine modules are the WebAssembly modules that play the game's rules: the CPU and the GPU module
// (the analysis), and the practice bot's two modules. The step checks the komi cap of the practice modules only
// (practice-check.ts), and the analysis modules have the same rules only when they come from the same commit. A
// release's tag gives its commit: `engine-<commit>`, with or without a suffix (`engine-d6786eba`,
// `engine-d6786eba-terms2`). The other files do not count, since they hold no rules: the practice evaluator and the
// JavaScript libraries run the network, and a lock can take its networks, its terms and its notices from other releases
// (Hedge School's earlier networks come from wasm-v2-engine-632f2a0).
//
// The lock's terms (LICENSE.txt, the kind "terms") must name each code file that the lock takes (checkTermsNameCode).
// The terms keep a list of the names of the engine's own code, and the lock can take them from an older release than
// the code. The terms name the networks and their graphs by their endings, so the check leaves those out.
import type { ArtifactKind } from "./client.ts";
import type { NetworkSizes } from "./library.ts";

/** The part of an engine lock that this check reads (engine.lock.json). */
export interface Lock {
  sizes?: NetworkSizes;
  artifacts: { id: string; kind: ArtifactKind; source: { release?: { tag: string; asset: string } }; sha256: string;
               bytes: number; maxThreads?: number }[];
}

/** The part of a release's manifest that this check reads. */
export interface ReleaseManifest {
  tag?: string;
  engine?: { sizes?: Partial<NetworkSizes> };
  assets?: { file: string; sha256?: string; bytes?: number; maxThreads?: number }[];
}

// Each field of `sizes`: a field that NetworkSizes gains must be added here, or this file does not compile.
const SIZE_FIELDS = Object.keys({ board: 0, policyChannels: 0 } satisfies Record<keyof NetworkSizes, 0>) as
  (keyof NetworkSizes)[];
const NETWORKS: ReadonlySet<ArtifactKind> = new Set(["model", "graph"]);

/** The releases whose manifests the step compares the lock's numbers with (`tags`), and the files with numbers from
 *  this machine, which no release's manifest describes (`unchecked`, their ids). For a lock that gives sizes or a
 *  maxThreads, the files with numbers are the networks (a model or its graph) and each file with a maxThreads. A lock
 *  with neither number has none, so both lists are empty. */
export function releasesToCheck(lock: Lock): { tags: string[]; unchecked: string[] } {
  const givesNumbers = lock.sizes !== undefined || lock.artifacts.some(a => a.maxThreads !== undefined);
  const numbered = givesNumbers ? lock.artifacts.filter(a => NETWORKS.has(a.kind) || a.maxThreads !== undefined) : [];
  return { tags: lockReleases({ artifacts: numbered }), unchecked: localFiles(numbered) };
}

/** The ids of the files from this machine (a source that is not a release). */
const localFiles = (artifacts: Lock["artifacts"]) => artifacts.filter(a => !a.source.release).map(a => a.id);

type Entry = NonNullable<ReleaseManifest["assets"]>[number];

/** The lock's files from release `tag` (from any release when `tag` is null), each with its release's tag, its asset's
 *  name in the release and its entry in `release`'s manifest. */
const fromRelease = (lock: Lock, tag: string | null, release: ReleaseManifest) =>
  lock.artifacts.flatMap(a => {
    const from = a.source.release;
    return from && (tag === null || from.tag === tag)
      ? [{ a, tag: from.tag, asset: from.asset, entry: release.assets?.find(r => r.file === from.asset) }] : [];
  });
const show = (value: unknown) => (value === undefined ? "none" : JSON.stringify(value));
/** Whether the manifest's entry gives the file the lock's SHA-256 and size. */
const sameEntry = (a: Lock["artifacts"][number], entry: Entry | undefined) =>
  entry?.sha256 === a.sha256 && entry.bytes === a.bytes;
/** An entry's SHA-256 and size, the lock's or a manifest's, for a message. */
const entryText = (e: { sha256?: string; bytes?: number }) =>
  `the SHA-256 ${show(e.sha256)} and ${show(e.bytes)} bytes`;

/** Why `release` is not the manifest of release `tag` for this lock: it gives another tag, or it does not list a file
 *  that the lock takes from the release with the lock's SHA-256 and size. Null when it is that manifest. */
export function whyNotTheRelease(lock: Lock, tag: string, release: ReleaseManifest): string | null {
  if (release.tag !== tag) return `it gives the tag ${show(release.tag)}`;
  for (const { a, asset, entry } of fromRelease(lock, tag, release)) {
    if (!sameEntry(a, entry))
      return `it gives ${asset} ${entry ? entryText(entry) : "no entry"}, but engine.lock.json gives ${a.id} ` +
             entryText(a);
  }
  return null;
}

/** An error when `release` is not the manifest of release `tag` for this lock (whyNotTheRelease). */
function assertTheRelease(lock: Lock, tag: string, release: ReleaseManifest): void {
  const wrong = whyNotTheRelease(lock, tag, release);
  if (wrong)
    throw new Error(`The manifest.json of release ${tag} does not describe the files that engine.lock.json takes ` +
                    `from it: ${wrong}. Copy the release's entries into engine.lock.json.`);
}

/** Compares the lock's numbers with the manifest of release `tag`: its sizes when a network comes from the release,
 *  and the maxThreads of each file from the release. The manifest must be the release's first (whyNotTheRelease). An
 *  error names the field, the lock's value and the release's, for the first difference. */
export function checkLockAgainstRelease(lock: Lock, tag: string, release: ReleaseManifest): void {
  assertTheRelease(lock, tag, release);
  const difference = (field: string, locked: unknown, released: unknown, where: string, why: string) =>
    new Error(`engine.lock.json gives ${field} ${show(locked)}, but the manifest of release ${tag} gives ` +
              `${show(released)} (${where}). ${why} Copy the release's value into engine.lock.json.`);
  const files = fromRelease(lock, tag, release);
  if (files.some(({ a }) => NETWORKS.has(a.kind))) {
    for (const field of SIZE_FIELDS) {
      const locked = lock.sizes?.[field], released = release.engine?.sizes?.[field];
      if (locked !== released)
        throw difference(`sizes.${field}`, locked, released, `engine.sizes.${field}`,
                         "A wrong size makes the CPU evaluator trap or play another move with no message.");
    }
  }
  for (const { a, asset, entry } of files) {
    if (a.maxThreads !== entry?.maxThreads)
      throw difference(`${a.id} the maxThreads`, a.maxThreads, entry?.maxThreads, `assets, ${asset}, maxThreads`,
                       "More search threads than the evaluator allows make it trap.");
  }
}

/** The tags of the releases that the lock's files come from, each once, in the lock's order: the releases whose
 *  manifests checkOneReleaseSet reads. */
export const lockReleases = (lock: Lock): string[] =>
  [...new Set(lock.artifacts.flatMap(a => (a.source.release ? [a.source.release.tag] : [])))];

/** One of the lock's releases: its tag and its manifest. */
export interface LockRelease { tag: string; manifest: ReleaseManifest }

/** Checks that the lock's files are one release's set: one of `releases` names every file of the lock from a release
 *  (by the asset's name) with the lock's SHA-256 and size. So a lock cannot pair a file of a release with an older
 *  file that the release replaced, such as the threaded bot of a new release with an earlier release's evaluator, or
 *  keep a file that the newest release dropped. The order of `releases` does not count. `releases` must be the lock's
 *  releases (lockReleases), and each manifest its release's (whyNotTheRelease): an error otherwise. Gives that release
 *  (`release`, the first in the lock's order, null when no file comes from a release) and the files from this machine
 *  (`unchecked`, their ids), which no release's manifest describes. An error names the release that names the most
 *  files with the lock's entries, and each file that it does not, with both entries. */
export function checkOneReleaseSet(lock: Lock, releases: LockRelease[]):
  { release: string | null; unchecked: string[] } {
  // The files of the lock from a release that each of its releases does not name with the lock's entry.
  const missed = lockReleases(lock).map(tag => {
    const release = releases.find(r => r.tag === tag);
    if (!release)
      throw new Error(`the check has no manifest of release ${tag}, which engine.lock.json takes files from`);
    assertTheRelease(lock, tag, release.manifest);
    return { tag, files: fromRelease(lock, null, release.manifest).filter(f => !sameEntry(f.a, f.entry)) };
  });
  // The fewest misses. The sort is stable, so the first in the lock's order on a tie.
  const [closest] = missed.toSorted((x, y) => x.files.length - y.files.length);
  const unchecked = localFiles(lock.artifacts);
  if (closest?.files.length)
    throw new Error(`engine.lock.json's files are not one release's set: no release of the lock names all its ` +
                    `${lock.artifacts.length - unchecked.length} files from releases with the lock's SHA-256 and ` +
                    `size. The closest, ${closest.tag}, does not name ` + closest.files.map(f =>
                      `${f.a.id} (${f.asset}, from release ${f.tag}, ${entryText(f.a)}): ` +
                      (f.entry ? `it gives ${entryText(f.entry)}` : "it has no entry")).join("; ") +
                    `. Take the files from one release, with the entries of its manifest.`);
  return { release: closest?.tag ?? null, unchecked };
}

// Whether each kind is an engine module: one that plays the game's rules. A kind that ArtifactKind gains must be added
// here, or this file does not compile.
const IS_ENGINE_MODULE = {
  "module": true, "gpu-module": true, "practice-module": true, "practice-threaded-module": true,
  "gpu-library": false, "practice-library": false, "cpu-evaluator-library": false, "practice-evaluator": false,
  "model": false, "graph": false, "notices": false, "terms": false, "ort-glue": false, "ort-wasm": false,
} satisfies Record<ArtifactKind, boolean>;
/** A release's tag with an engine commit: `engine-<commit>`, with or without a suffix. */
const ENGINE_TAG = /^engine-([0-9a-f]+)(?:-|$)/;

/** The engine commit of an engine module (`id`) from release `tag`. An error when the tag gives none. */
function commitOf({ id, tag }: { id: string; tag: string }): string {
  const commit = ENGINE_TAG.exec(tag)?.[1];
  if (!commit)
    throw new Error(`${id}: the release ${show(tag)} gives no engine commit. An engine module must come from a ` +
                    `release whose tag is engine-<commit>, with or without a suffix.`);
  return commit;
}

/** Checks that the lock's engine modules from releases all come from one engine commit, and gives it (null when no
 *  engine module comes from a release), with the engine modules from this machine (`unchecked`, their ids), which no
 *  tag describes. An error when a module's tag gives no commit, or when the tags give two commits or more: it names
 *  each commit with its modules. */
export function checkOneEngineCommit(lock: Lock): { commit: string | null; unchecked: string[] } {
  const modules = lock.artifacts.filter(a => IS_ENGINE_MODULE[a.kind]);
  const byCommit = Map.groupBy(
    modules.flatMap(a => (a.source.release ? [{ id: a.id, tag: a.source.release.tag }] : [])), commitOf);
  if (byCommit.size > 1)
    throw new Error(`engine.lock.json takes its engine modules from more than one engine commit: ` +
                    [...byCommit].map(([commit, of]) => `${commit} (${of.map(m => m.id).join(", ")})`).join(", ") +
                    `. The step checks the practice modules' komi cap only, and the analysis modules have the same ` +
                    `rules only from the same commit. Take every engine module from one engine commit's releases.`);
  return { commit: [...byCommit.keys()][0] ?? null, unchecked: modules.filter(a => !a.source.release).map(a => a.id) };
}

// Whether each kind is a file of the engine's own code, which the terms name one by one. ONNX Runtime's two files are
// the work of others, and no lock gives them. A kind that ArtifactKind gains must be added here, or this file does not
// compile.
const IS_ENGINE_CODE = {
  "module": true, "gpu-module": true, "practice-module": true, "practice-threaded-module": true,
  "gpu-library": true, "practice-library": true, "cpu-evaluator-library": true, "practice-evaluator": true,
  "model": false, "graph": false, "notices": false, "terms": false, "ort-glue": false, "ort-wasm": false,
} satisfies Record<ArtifactKind, boolean>;

/** The file names in a text: each run of letters, digits, `_`, `-` and `.`, without the full stops at its end. So a
 *  part of a longer name is no name of its own. */
const namesIn = (text: string) => new Set((text.match(/[\w.-]+/g) ?? []).map(name => name.replace(/\.+$/, "")));

/** Checks that the lock's terms name each code file that the lock takes from a release, by the asset's name. Gives the
 *  number of these files (`named`) and the code files from this machine (`unchecked`, their ids), which no release's
 *  terms describe. `terms`: the file of the lock's kind "terms", or null when the lock has none. An error names each
 *  file that the terms do not name, with the path of the lock (`lockPath`) and of the terms. A lock with code files
 *  from a release and no terms is an error too. */
export function checkTermsNameCode(lock: Lock, terms: { path: string; text: string } | null, lockPath: string):
  { named: number; unchecked: string[] } {
  const code = lock.artifacts.filter(a => IS_ENGINE_CODE[a.kind]);
  const assets = code.flatMap(a => (a.source.release ? [a.source.release.asset] : []));
  if (assets.length && !terms)
    throw new Error(`${lockPath} takes ${assets.length} code files and no file of the kind "terms", so no terms name ` +
                    `them. Take the release's LICENSE.txt into the lock.`);
  const names = namesIn(terms?.text ?? "");
  const missing = assets.filter(asset => !names.has(asset));
  if (missing.length)
    throw new Error(`the engine's terms (${terms?.path}) do not name ${missing.length} of the ${assets.length} code ` +
                    `files that ${lockPath} takes: ${missing.join(", ")}. The terms come from an engine release: ask ` +
                    `the engine repository for a release whose LICENSE.txt names them.`);
  return { named: assets.length, unchecked: localFiles(code) };
}
