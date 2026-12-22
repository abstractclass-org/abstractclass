import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { storedFiles } from "./stored-files.ts";

/** `length` bytes that gzip cannot make smaller, the same for the same seed. */
const noise = (seed: string, length: number) =>
  Buffer.concat(Array.from({ length: Math.ceil(length / 32) },
                           (_, k) => createHash("sha256").update(`${seed} ${k}`).digest())).subarray(0, length);
const names = (stored: ReturnType<typeof storedFiles>) => stored.files.map(f => f.name);

test("a file within the limit is stored as it is, under its own name", () => {
  const bytes = noise("a", 100);
  assert.deepEqual(storedFiles("a.wasm", bytes, false, 100), { files: [{ name: "a.wasm", bytes }] });
});

test("a compressed file within the limit has one name, whatever its bytes", () => {
  const asked = storedFiles("model.onnx", noise("a", 100), true, 1000);
  assert.equal(asked.encoding, "gzip");
  assert.deepEqual(names(asked), ["model.onnx.gz"]);
  assert.deepEqual(names(storedFiles("a.wasm", Buffer.alloc(5000), false, 1000)), ["a.wasm.gz"]);
});

test("the parts of a larger file join to its compression, each within the limit", () => {
  const bytes = noise("a", 2500);
  const { encoding, files } = storedFiles("model.onnx", bytes, true, 1000);
  assert.equal(encoding, "gzip");
  assert.equal(files.length, 3);
  assert.ok(files.every(f => f.bytes.length <= 1000));
  assert.deepEqual(gunzipSync(Buffer.concat(files.map(f => f.bytes))), bytes);
});

test("the parts' names change with their bytes, in every part", () => {
  const bytes = noise("a", 2500), other = Buffer.from(bytes);
  other[2499] ^= 1; // the last part's bytes only
  const before = names(storedFiles("model.onnx", bytes, true, 1000));
  assert.match(before[0], /^model\.onnx\.gz\.[0-9a-f]{16}\.0$/);
  assert.deepEqual(names(storedFiles("model.onnx", bytes, true, 1000)), before);
  const after = names(storedFiles("model.onnx", other, true, 1000));
  assert.equal(after.length, before.length);
  assert.ok(after.every(name => !before.includes(name)));
});
