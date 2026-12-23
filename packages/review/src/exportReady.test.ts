// Checks when a kept game's Export opens in the Review tab, and what its tooltip says when it does not
// (exportReady.ts): with the engine's manifest loaded, while it loads, and when it did not load, in each site's words.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ReviewMark } from "@abstractclass/analysis/games.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import { exportReady } from "./exportReady.ts";

const manifest = (module: string) => ({ artifacts: [
  { kind: "module", id: "module", sha256: module },
  { kind: "model", id: "net", sha256: "n1" },
] }) as unknown as Manifest;
const LOADED = manifest("m1"), LOADING = undefined, FAILED = null;
const settings = { network: "net", visits: 1024 };
const FINISHED: ReviewMark = { module: "m1", model: "n1", network: "net", visits: 1024, at: "2026-12-01T00:00:00Z" };
const SHALLOW: ReviewMark = { ...FINISHED, visits: 256 };

const REVIEW = "Open the game to review it, then export.";
const FINISH = "Open the game to finish its review with the engine settings now, then export.";
const AGAIN = "The engine has a new version: open the game, choose Review again, then export.";
const SET_UP = "A game from a set-up start opens on the Analysis board: export it there.";

/** The Export of a game with the review `mark`: "ready", or its tooltip. */
function tooltip(mark: ReviewMark | undefined, manifest: Manifest | null | undefined,
                 { setUp = false, engine }: { setUp?: boolean; engine?: string } = {}) {
  const { ready, why } = exportReady({ mark, setUp, settings, manifest, engine });
  assert.ok(!ready || why === "", "an Export that opens gives no reason");
  return ready ? "ready" : why;
}

test("with the manifest, a finished review exports, and another says what to do", () => {
  assert.equal(tooltip(FINISHED, LOADED), "ready");
  assert.equal(tooltip(SHALLOW, LOADED), FINISH);
  assert.equal(tooltip(FINISHED, manifest("m2")), AGAIN);
  assert.equal(tooltip(undefined, LOADED), REVIEW);
  assert.equal(tooltip(undefined, LOADED, { setUp: true }), SET_UP);
});

for (const [site, engine, line] of [
  ["Hedge School", undefined, "The engine did not start. Load the page again."],
  ["Cyanotype", "StampDuty", "StampDuty did not start. Load the page again."],
  ["Mistak", "Takumi", "Takumi did not start. Load the page again."],
] as const) {
  test(`${site}: a manifest that did not load is an engine that did not start, and no fault of the review`, () => {
    assert.equal(tooltip(FINISHED, FAILED, { engine }), line);
    assert.equal(tooltip(SHALLOW, FAILED, { engine }), line); // the site cannot tell the two apart without the manifest
    assert.equal(tooltip(undefined, FAILED, { engine }), REVIEW);
    assert.equal(tooltip(undefined, FAILED, { engine, setUp: true }), SET_UP);
  });
}

test("while the manifest loads, a reviewed game's tooltip says nothing: no failure, and no review to finish", () => {
  assert.equal(tooltip(FINISHED, LOADING), "");
  assert.equal(tooltip(SHALLOW, LOADING), "");
  assert.equal(tooltip(undefined, LOADING), REVIEW);
  assert.equal(tooltip(undefined, LOADING, { setUp: true }), SET_UP);
});

test("a manifest that loaded without the game's network is no engine that did not start", () => {
  const gone = { ...settings, network: "gone" };
  assert.deepEqual(exportReady({ mark: FINISHED, setUp: false, settings: gone, manifest: LOADED }),
                   { ready: false, why: FINISH });
});
