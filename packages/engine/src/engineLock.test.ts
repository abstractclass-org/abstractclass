import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { shipsGpu, type Lock } from "./engineLock.ts";

// The engine step stores ONNX Runtime Web's files (fetch-engine.mjs), and the Notices page names it
// (@abstractclass/site/NoticesPage.svelte), for a lock with a GPU module: of the sites' own locks, Hedge School's and
// Cyanotype's have one, and Mistak's has the CPU module alone.
const lock = (site: string): Lock =>
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", "apps", site, "engine.lock.json"), "utf8"));

test("a site ships ONNX Runtime Web when its lock has a GPU module", () => {
  assert.equal(shipsGpu(lock("hedgeschool")), true);
  assert.equal(shipsGpu(lock("cyanotype")), true);
  assert.equal(shipsGpu(lock("mistak")), false);
  assert.equal(shipsGpu(undefined), false);
});
