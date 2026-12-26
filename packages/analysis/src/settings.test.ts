// Checks a game's own network and depth (settings.ts, ownSettingsOf, withOwn and changeOwn) for a site with two
// networks on its menus and an earlier one that it still ships, as Hedge School's lock keeps them. Hedge School's
// engineSettings.test.ts checks them with its own networks. And the Analysis board's own network (an analysis file's,
// Hedge School's design 21: settings.ts, withBoardNetwork, and kept.ts, keptShipped), and the choice that a page holds
// for the session (reviewChoice and boardChoice). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { REVIEW_PRESETS, boardChoice, changeOwn, ownSettingsOf, reviewChoice, withBoardNetwork, withOwn, type EngineSettings,
         type OwnSettings } from "./settings.ts";
import type { GameSettings } from "./games.ts";
import { boardOfLine, keptShipped } from "./kept.ts";

const MENU = ["lite", "full"], EARLIER = "earlier";
const { ownSettings, settingsFor } = ownSettingsOf({ offers: id => MENU.includes(id ?? ""),
                                                     ships: id => MENU.includes(id) || id === EARLIER });
const browser: EngineSettings = { on: true, visits: 1024, seconds: 30, review: "lite", customReview: 512, network: "lite",
                                  workers: 2, gpu: "off" };
const mark = (network: string, visits: number) => ({ module: "m", model: "n", network, visits, at: "2026-11-07" });

test("a game reviews with the settings it came with, while the site ships their network, else with the browser's", () => {
  const own = { network: "full", visits: 2048 };
  assert.deepEqual(settingsFor({ settings: own }, browser), own);
  assert.deepEqual(ownSettings({ settings: own }), { settings: own, from: "stored" });
  assert.deepEqual(settingsFor(undefined, browser), { network: "lite", visits: REVIEW_PRESETS.lite });
  assert.equal(ownSettings({ settings: { network: "gone", visits: 512 } }), null); // a network that the site no longer ships
});

test("a game whose last review's network left the menus keeps that review's network and depth", () => {
  assert.deepEqual(ownSettings({ reviewed: mark(EARLIER, 1024) }), { settings: { network: EARLIER, visits: 1024 }, from: "mark" });
  assert.equal(ownSettings({ reviewed: mark("full", 1024) }), null); // a network of the menu: the browser's settings
});

test("the settings show a game's own network and depth, and a change changes the game's", () => {
  const own = ownSettings({ settings: { network: "full", visits: REVIEW_PRESETS.standard } })!;
  assert.deepEqual(withOwn(browser, own), { ...browser, network: "full", review: "standard" });
  const custom = ownSettings({ settings: { network: "full", visits: 4096 } })!;
  assert.deepEqual(withOwn(browser, custom), { ...browser, network: "full", review: "custom", customReview: 4096 });
  const changed = changeOwn(own, browser, { review: "lite" });
  assert.deepEqual(changed.settings, { network: "full", visits: REVIEW_PRESETS.lite });
  assert.deepEqual(withOwn(browser, changed), { ...browser, network: "full", review: "lite", customReview: 512 });
});

test("the Analysis board searches with its own network while the site ships it, else with the browser's", () => {
  assert.deepEqual(withBoardNetwork(browser, EARLIER), { ...browser, network: EARLIER });
  assert.equal(withBoardNetwork(browser, null), browser);
  const ships = (id: string) => MENU.includes(id) || id === EARLIER, board = boardOfLine(["a"]);
  assert.deepEqual(keptShipped({ ...board, network: EARLIER }, ships), { ...board, network: EARLIER });
  assert.deepEqual(keptShipped({ ...board, network: "gone" }, ships), board); // a network that the site no longer ships
  assert.equal(keptShipped(null, ships), null);
});

// The pages' choice that the session puts back (settings.ts, reviewChoice and boardChoice), as the pages wire it.
const BROWSER: EngineSettings = { ...browser, seconds: null, network: "n1" };

test("the review's choice put back: the game's own settings and the browser's network, with a change made since",
     () => {
  const engine = { ...BROWSER };
  // A game with the settings it came with: the network chosen is the game's, and the game stores it
  let own: OwnSettings | null = { settings: { network: "n1", visits: 512 }, from: "stored" };
  const stored: GameSettings[] = [];
  const hold = reviewChoice({ engine, own: () => own, setOwn: o => (own = o), store: s => stored.push(s) });
  let putBack = hold();
  own = changeOwn(own, engine, { network: "n2" }); // the player chooses n2 (the page's changeEngine)
  own = changeOwn(own, engine, { review: "standard" }); // then a Standard review, while n2 loads
  engine.visits = 2048; // and a deeper search of the position, in the browser's settings
  putBack();
  assert.deepEqual(own, { settings: { network: "n1", visits: 1024 }, from: "stored",
                          depthPerMove: { review: "standard", customReview: 512 } });
  assert.deepEqual(stored, [{ network: "n1", visits: 1024 }]);
  assert.deepEqual([engine.network, engine.visits], ["n1", 2048]);
  // A game whose own settings are its mark's: a network of the menu gave it the browser's settings, and the mark's
  // come back, with nothing stored
  const mark: OwnSettings = { settings: { network: "old", visits: 512 }, from: "mark" };
  own = mark;
  putBack = hold();
  own = null;
  engine.network = "n2";
  putBack();
  assert.deepEqual([own, engine.network, stored.length], [mark, "n1", 1]);
});

test("the board's choice put back: its own network, into its tree too, or none", () => {
  const engine = { ...BROWSER };
  let own: string | null = "file"; // an analysis file's network
  const kept: (string | null)[] = [];
  const hold = boardChoice({ engine, own: () => own, setOwn: n => (own = n), keep: n => kept.push(n) });
  let putBack = hold();
  own = "n2"; // the player chooses n2: the board's own (the page's changeEngine)
  putBack();
  assert.deepEqual([own, engine.network, kept], ["file", "n1", ["file"]]);
  // A board with no network of its own, which the start work gave one: the browser's network goes back, and the tree
  // keeps none
  own = null;
  putBack = hold();
  own = "n2";
  putBack();
  assert.deepEqual([own, engine.network, kept], [null, "n1", ["file", null]]);
  // The player chooses a network on such a board: it is the browser's (the page's changeEngine), which goes back
  own = null;
  putBack = hold();
  engine.network = "n2";
  putBack();
  assert.deepEqual([own, engine.network, kept], [null, "n1", ["file", null, null]]);
});
