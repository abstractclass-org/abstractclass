// The review's display settings (display.ts), by the sites' test (@abstractclass/review/testing/display.ts), and the
// move sounds of the settings that a browser kept before the review had them. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { testSiteDisplay } from "@abstractclass/review/testing/display.ts";
import { DEFAULT_DISPLAY, loadDisplay } from "./display.ts";

testSiteDisplay(DEFAULT_DISPLAY, loadDisplay);

/** The settings loaded from what the browser kept. */
function loadKept(kept: object) {
  Object.assign(globalThis, { localStorage: { getItem: () => JSON.stringify(kept) } });
  return loadDisplay();
}
const sounds = ({ sound, moveSound, volume }: typeof DEFAULT_DISPLAY) => ({ sound, moveSound, volume });

test("the settings that the review kept before it had the move sounds load with Hedge School's default", () => {
  // The review kept the default sounds, which it did not offer, with the player's other choices
  const loaded = loadKept({ ...DEFAULT_DISPLAY, judge: "edge" });
  assert.deepEqual(sounds(loaded), { sound: true, moveSound: "button", volume: 0.4 });
  assert.equal(loaded.judge, "edge");
});

test("a choice of sounds made on Practice holds in the review", () => {
  const choice = { sound: false, moveSound: "pencil", volume: 0.75 };
  assert.deepEqual(sounds(loadKept({ ...DEFAULT_DISPLAY, ...choice })), choice);
});

test("a kept set of sounds that the site does not have gives way to the default", () => {
  assert.equal(loadKept({ ...DEFAULT_DISPLAY, moveSound: "crayon" }).moveSound, "button");
});
