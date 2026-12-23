// Checks the sender's delete (send.ts, deletePractice) when the site refuses it, on a stand-in for the browser's
// storage and for the site's answer. The queue's sends are checked in Mistak's stored.test.ts, against its Function.
// Run: npm test.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { practiceSender } from "./send.ts";

const OUTBOX = "test:outbox";
const NUMBER = "c9d8e7f6-a5b4-4c3d-8e2f-1a0b9c8d7e6f";
// The queue reads only a waiting game's id and number
const LINKED = { id: "0b6a2c1e-5f3d-4a8b-9c7d-1e2f3a4b5c6d", browser: NUMBER };
const UNLINKED = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", browser: null };

/** A browser with the number and the two waiting games, whose requests get `answer`. */
function browserWith(t: TestContext, answer: () => Promise<Response>) {
  const items = new Map([[OUTBOX, JSON.stringify([LINKED, UNLINKED])]]);
  const storage = {
    getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  };
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  const request = t.mock.method(globalThis, "fetch", answer);
  let number: string | null = NUMBER;
  const { deletePractice } = practiceSender({
    outbox: OUTBOX, stores: true, version: "abc1234", linksGames: () => true, keptNumber: () => number,
    forgetNumber() { number = null; },
  });
  return { deletePractice, request, number: () => number, waiting: () => JSON.parse(items.get(OUTBOX) ?? "[]") as unknown };
}

const REFUSALS: [string, () => Promise<Response>, RegExp][] = [
  ["answers 503", async () => new Response(null, { status: 503 }), /503/],
  ["does not answer", async () => { throw new TypeError("Failed to fetch"); }, /Failed to fetch/],
];
for (const [what, answer, message] of REFUSALS)
  test(`a delete when the site ${what}: it throws, the number stays, and only the games with it leave the queue`, async t => {
    const { deletePractice, request, number, waiting } = browserWith(t, answer);
    await assert.rejects(deletePractice(NUMBER), message);
    assert.equal(request.mock.callCount(), 1);
    assert.equal(number(), NUMBER);
    assert.deepEqual(waiting(), [UNLINKED]);
  });
