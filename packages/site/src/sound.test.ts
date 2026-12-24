// Checks the loading of the move sounds (sound.ts): what a page requests, what it plays, and what a clip that does not
// load leaves behind. Each case takes a fresh copy of the module, as a page that loads does, with a fetch and an
// AudioContext made here: a clip's bytes are its address, a decoded sound holds those bytes, and a sound counts as
// played when its source has started and the context runs. So the cases cannot show that a browser decodes the site's
// clips, or that a sound is heard. Run: npm test.
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { MOVE_SOUNDS } from "./sound.ts";

const MOVE = MOVE_SOUNDS.button.move.url, REMOVAL = MOVE_SOUNDS.button.removal.url;
const VOLUME = 0.5;

type Answer = () => Promise<Response>;
const bytes = (text: string) => new TextEncoder().encode(text);
const dropped: Answer = async () => { throw new TypeError("Failed to fetch"); };
const status = (code: number): Answer => async () => new Response("an error page", { status: code });
const broken: Answer = async () => new Response("no sound");

let requests: string[], played: string[], unhandled: unknown[];
let answers: Record<string, Answer[]>; // an address's next answers, in order; then its clip arrives
let clicked: boolean; // the visitor has clicked or pressed a key on the page: the browser lets a context run
let started: Promise<void>; // settles when a context that may run does: a browser takes some milliseconds to start one

const onUnhandled = (reason: unknown) => { unhandled.push(reason); };
const real = { fetch: globalThis.fetch, AudioContext: globalThis.AudioContext };

/** A new context is suspended, as in the Web Audio specification, after the visitor's first click too (Chromium 153
 *  gives one that runs there). A resume's promise waits, and so does a source that starts. The click alone changes
 *  nothing. The next resume after it starts the context, and once that runs, it settles each promise that waits and
 *  plays each source. */
class FakeAudioContext {
  state = "suspended";
  destination = {};
  waiting: (() => void)[] = [];
  resume() {
    const resumed = new Promise<void>(done => { this.waiting.push(done); });
    if (clicked) void started.then(() => {
      this.state = "running";
      for (const go of this.waiting.splice(0)) go();
    });
    return resumed;
  }
  async decodeAudioData(data: ArrayBuffer) {
    const clip = new TextDecoder().decode(structuredClone(data, { transfer: [data] })); // takes the bytes, as a browser
    if (!clip.startsWith("/sounds/")) throw new DOMException("Unable to decode audio data", "EncodingError");
    return { clip };
  }
  createBufferSource() {
    const context = this;
    return {
      buffer: null as { clip: string } | null, playbackRate: { value: 1 },
      connect: <T>(node: T) => node,
      start() {
        const play = () => { played.push(this.buffer!.clip); };
        if (context.state === "running") play();
        else context.waiting.push(play);
      },
    };
  }
  createGain() { return { gain: { value: 1 }, connect: <T>(node: T) => node }; }
}

let pages = 0;
/** The module of a page that has just loaded. */
const openPage = async () => (await import(`./sound.ts?page=${++pages}`)) as typeof import("./sound.ts");
/** Lets every promise that can settle do so, and Node report the rejections that nothing handles. */
const settle = () => new Promise(done => setTimeout(done, 5));
const count = (url: string) => requests.filter(r => r === url).length;
/** Holds an address's next answer until the returned function is called. */
function hold(url: string, answer: Answer = async () => new Response(bytes(url))) {
  let arrive!: () => void;
  const arrived = new Promise<void>(done => { arrive = done; });
  answers[url] = [() => arrived.then(answer)];
  return arrive;
}

beforeEach(() => {
  requests = []; played = []; unhandled = []; answers = {}; clicked = true; started = Promise.resolve();
  globalThis.fetch = (async (url: string) => {
    requests.push(url);
    return (answers[url]?.shift() ?? (async () => new Response(bytes(url))))();
  }) as typeof fetch;
  globalThis.AudioContext = FakeAudioContext as unknown as typeof AudioContext;
  process.on("unhandledRejection", onUnhandled);
});
afterEach(() => {
  process.off("unhandledRejection", onUnhandled);
  Object.assign(globalThis, real);
});

test("each clip is requested once, however many moves play it", async () => {
  const { playMove, preload } = await openPage();
  preload("button");
  for (const removal of [false, true, false, true]) await playMove(VOLUME, "button", removal);
  assert.deepEqual(played, [MOVE, REMOVAL, MOVE, REMOVAL]);
  assert.deepEqual(requests, [MOVE, REMOVAL]);
});

test("a move with no preload requests both clips of its set, so that the other sound is ready", async () => {
  const { playMove } = await openPage();
  await playMove(VOLUME, "button");
  assert.deepEqual(played, [MOVE]);
  assert.deepEqual(requests, [MOVE, REMOVAL]);
});

for (const [name, answer] of [["a dropped connection", dropped], ["a 404", status(404)], ["a 500", status(500)],
                              ["a file that does not decode", broken]] as const)
  test(`${name}: the move is silent, and the next one requests the clip again and plays it`, async () => {
    answers[MOVE] = [answer];
    const { playMove } = await openPage();
    await playMove(VOLUME, "button");
    await settle();
    assert.deepEqual(played, []);
    await playMove(VOLUME, "button");
    assert.deepEqual(played, [MOVE]);
    assert.equal(count(MOVE), 2);
    await settle();
    assert.deepEqual(unhandled, []);
  });

test("an error's answer is not decoded, even one whose body is a clip", async () => {
  answers[MOVE] = [async () => new Response(bytes(MOVE), { status: 500 })];
  const { playMove } = await openPage();
  await playMove(VOLUME, "button");
  assert.deepEqual(played, []);
});

test("a clip that fails each time: one request for each move, and none between the moves", async () => {
  answers[MOVE] = Array.from({ length: 9 }, () => dropped);
  const { playMove } = await openPage();
  for (let move = 1; move <= 4; move++) {
    await playMove(VOLUME, "button");
    await settle();
    assert.equal(count(MOVE), move);
  }
  assert.deepEqual(played, []);
  assert.deepEqual(unhandled, []);
});

// The failed load's two promises settle one after the other: the later one must not drop the new move's load. In
// Node 26 a move shares the failed load up to 5 microtasks after the failure, and the later one settles after the 6th
test("a move that starts right after a failure keeps its own load, at whichever microtask it starts", async () => {
  for (let ticks = 0; ticks <= 12; ticks++) {
    requests = [];
    const fail = hold(MOVE, dropped);
    const { playMove } = await openPage();
    const first = playMove(VOLUME, "button");
    fail();
    for (let i = 0; i < ticks; i++) await null;
    await Promise.all([first, playMove(VOLUME, "button")]);
    await playMove(VOLUME, "button");
    assert.equal(count(MOVE), 2, `${ticks} microtasks after the failure`);
  }
});

for (const [name, answer] of [["download", dropped], ["decoding", broken]] as const)
  test(`the two sounds stand apart: one whose ${name} fails leaves the other's`, async () => {
    answers[REMOVAL] = Array.from({ length: 9 }, () => answer);
    const { playMove } = await openPage();
    for (const removal of [false, true, false]) {
      await playMove(VOLUME, "button", removal);
      await settle();
    }
    assert.deepEqual(played, [MOVE, MOVE]);
    assert.equal(count(MOVE), 1);
    assert.deepEqual(unhandled, []);
  });

test("moves while the clips download: one request, and one sound when they arrive, the last move's", async () => {
  const arrivals = [hold(MOVE), hold(REMOVAL)];
  const { playMove, preload } = await openPage();
  preload("button");
  const moves = [false, true, false, true].map(removal => playMove(VOLUME, "button", removal));
  await settle();
  assert.deepEqual([requests, played], [[MOVE, REMOVAL], []]);
  for (const arrive of arrivals) arrive();
  await Promise.all(moves);
  assert.deepEqual(played, [REMOVAL]);
  await playMove(VOLUME, "button"); // the next move has its sound
  assert.deepEqual(played, [REMOVAL, MOVE]);
  assert.deepEqual(requests, [MOVE, REMOVAL]);
});

test("a later move whose clip fails: it is silent, and so is the earlier one that waited", async () => {
  const arrive = hold(MOVE);
  answers[REMOVAL] = [dropped];
  const { playMove } = await openPage();
  const moves = [playMove(VOLUME, "button"), playMove(VOLUME, "button", true)];
  await settle(); // the later move's clip has failed
  arrive();
  await Promise.all(moves);
  await settle();
  assert.deepEqual([played, unhandled], [[], []]);
});

test("a later move whose clip is there plays at once, and the earlier one that waits is dropped", async () => {
  const arrive = hold(MOVE);
  const { playMove } = await openPage();
  const first = playMove(VOLUME, "button");
  await settle();
  await playMove(VOLUME, "button", true);
  assert.deepEqual(played, [REMOVAL]);
  arrive();
  await first;
  assert.deepEqual(played, [REMOVAL]);
});

test("a later move at a volume of 0 drops the sound that waits too", async () => {
  const arrive = hold(MOVE);
  const { playMove } = await openPage();
  const first = playMove(VOLUME, "button");
  await playMove(0, "button");
  arrive();
  await first;
  assert.deepEqual(played, []);
});

test("moves before the visitor's first click have no sound, then or later, and the click's own move has its sound", async () => {
  clicked = false;
  const { playMove } = await openPage();
  const before = [playMove(VOLUME, "button")];
  await settle(); // the clips are there
  before.push(playMove(VOLUME, "button"));
  await settle();
  clicked = true;
  await settle();
  assert.deepEqual(played, []);
  await playMove(VOLUME, "button", true);
  await Promise.all(before);
  assert.deepEqual(played, [REMOVAL]);
  await playMove(VOLUME, "button");
  assert.deepEqual(played, [REMOVAL, MOVE]);
});

test("while the context starts, a move's sound waits, and a second move drops it", async () => {
  for (const removals of [[false], [false, true]]) {
    played = [];
    let start!: () => void;
    started = new Promise(done => { start = done; });
    const { playMove } = await openPage();
    const moves: Promise<void>[] = [];
    for (const removal of removals) {
      moves.push(playMove(VOLUME, "button", removal));
      await settle(); // the clips are there
    }
    assert.deepEqual(played, []);
    start();
    await Promise.all(moves);
    assert.deepEqual(played, [removals.length > 1 ? REMOVAL : MOVE]);
  }
});

test("a context that cannot start: silence, and nothing stays unhandled, at a volume of 0 too", async () => {
  globalThis.AudioContext = class extends FakeAudioContext {
    async resume(): Promise<void> { throw new DOMException("no audio device", "InvalidStateError"); }
  } as unknown as typeof AudioContext;
  const { playMove } = await openPage();
  for (const volume of [0, VOLUME]) await playMove(volume, "button");
  await settle();
  assert.deepEqual([played, unhandled], [[], []]);
});

test("the switch that goes off drops the sound that waits, and the next move after it has its sound", async () => {
  const arrive = hold(MOVE);
  const { playMove, dropWaiting } = await openPage();
  const first = playMove(VOLUME, "button");
  dropWaiting();
  arrive();
  await first;
  assert.deepEqual(played, []);
  await playMove(VOLUME, "button");
  assert.deepEqual(played, [MOVE]);
});

test("a preload that fails: nothing stays unhandled, and the first move requests the clips again", async () => {
  answers[MOVE] = [dropped];
  answers[REMOVAL] = [status(404)];
  const { playMove, preload } = await openPage();
  preload("button");
  await settle();
  assert.deepEqual(unhandled, []);
  assert.deepEqual(requests, [MOVE, REMOVAL]); // no try of its own
  await playMove(VOLUME, "button");
  await playMove(VOLUME, "button", true);
  assert.deepEqual(played, [MOVE, REMOVAL]);
  assert.deepEqual(requests, [MOVE, REMOVAL, MOVE, REMOVAL]);
});

// The pages call neither function while the switch is off (moveSounds.svelte.ts, ReviewView.svelte): here, the rest
test("no request without a sound to play: no call, a volume of 0, and no Web Audio in the browser", async () => {
  const { playMove } = await openPage();
  await playMove(0, "button");
  globalThis.AudioContext = undefined as unknown as typeof AudioContext;
  await (await openPage()).playMove(VOLUME, "button");
  await settle();
  assert.deepEqual([requests, played, unhandled], [[], [], []]);
});
