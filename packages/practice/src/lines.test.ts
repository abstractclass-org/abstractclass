// The lines on the last game as the shared parts show them: the settings card's (PracticeNotice.svelte), the game's end
// (GameEnd.svelte), and the side buttons while the page saves a game set aside (PracticeCard.svelte). When each comes:
// page.test.ts. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteComponents.ts";
import { createRawSnippet } from "svelte";
import { render } from "svelte/server";
import { NotKept } from "@abstractclass/analysis/games.ts";
import { UNMADE_LINES, type PracticeChoices, type Unmade } from "./practice.ts";

const { default: PracticeNotice } = await import("./PracticeNotice.svelte");
const { default: GameEnd } = await import("./GameEnd.svelte");
const { default: PracticeCard } = await import("./PracticeCard.svelte");

const PAGE = { unmade: null as Unmade | null, notice: "", abortedId: null, brought: null, dropped: false,
               notKept: null as NotKept | null, tabOnly: null, linesAt: () => () => {}, toSettings: () => {},
               game: { status: "over", savedId: null, kept: { start: null }, record: () => "" } };
const text = (body: string) => body.replace(/<!--.*?-->/gs, "").replace(/\s+/g, " ");

test("the settings card gives the line of each case as an error, after the browser's reason", () => {
  for (const why of Object.keys(UNMADE_LINES) as Unmade[]) {
    const notKept = why === "unkept" ? new NotKept("full") : null;
    const html = text(render(PracticeNotice, { props: { page: { ...PAGE, unmade: why, notKept }, place: "card" } }).body);
    assert.match(html, /role="alert"/);
    assert.ok(html.includes(UNMADE_LINES[why]), why);
    if (notKept) assert.ok(html.indexOf(notKept.message) < html.indexOf(UNMADE_LINES[why]));
  }
});

test("the end of a game whose save failed in the site's code: New game alone, and why", () => {
  const html = (unmade: Unmade | null) => text(render(GameEnd, { props: { page: { ...PAGE, unmade } } }).body);
  assert.ok(html("unsaved").includes(UNMADE_LINES.unsaved));
  assert.ok(html("unsaved").includes("New game</button>") && !html("unsaved").includes("Review the game"));
  assert.doesNotMatch(html(null), /role="alert"/);
});

test("while the page saves the last game, the side buttons are off and can keep the focus, and the line over them says so", () => {
  const choices: PracticeChoices = { bot: { network: "test", visits: 1, variety: "low" }, komi: 0, side: "blue", name: "" };
  const card = (saving: boolean, ready = true) => text(render(PracticeCard, { props: {
    choices, networks: [["test", "Test"]], networkHelp: "", ready, saving, intro: createRawSnippet(() => ({ render: () => "<i></i>" })),
    onside: () => {},
  } }).body);
  // `disabled` drops the focus of the side pressed, and aria-disabled keeps it
  const off = (html: string) => (html.match(/<button[^>]*aria-label="Play as [^>]*>/g) ?? [])
    .map(b => / aria-disabled="true"/.test(b) ? "aria" : / disabled/.test(b) ? "disabled" : "on");
  const three = (how: string) => [how, how, how];
  assert.deepEqual([off(card(false)), off(card(true)), off(card(false, false))], [three("on"), three("aria"), three("disabled")]);
  assert.match(card(false), /Choose your side to start/);
  assert.match(card(true), /Saving your last game…/);
  assert.doesNotMatch(card(true), /Choose your side/);
  assert.match(card(false, false), /Loading the rules…/);
});
