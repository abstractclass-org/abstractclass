// Checks the Export menu's shared deliveries (exports.ts): the note after a review's link, what the review's and the
// Analysis board's exports copy and save, and the line of an export that failed. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { inSiteWords, type Again } from "@abstractclass/site/engineLines.ts";
import { LineError } from "@abstractclass/site/lineError.ts";
import { EXPORT_FAILED, boardRecordNote, copyReviewLink, deliverBoardExport, deliverFileOrRecord, exportFailure,
         reviewDelivery, shareNote, wholeBranches, type BoardExport, type ExportKind,
         type ReviewSite } from "./exports.ts";

/** The clipboard, as the browser gives it: the texts written to it. */
const copied: string[] = [];
Object.defineProperty(globalThis.navigator, "clipboard", {
  value: { writeText: async (text: string) => { copied.push(text); } }, configurable: true,
});

/** The page, as far as a download uses it (download.ts): the files given to save, each with its name and its text. */
let saved: Promise<[string, string]>[] = [];
Object.defineProperty(globalThis, "document", {
  value: {
    createElement: () => ({
      click(this: { href: string; download: string }) {
        saved.push(resolveObjectURL(this.href)!.text().then(text => [this.download, text]));
      },
      remove() {},
    }),
    body: { append() {} },
  },
  configurable: true,
});
/** The files saved since the last call, each as its name and its text. */
const files = async () => { const all = await Promise.all(saved); saved = []; return all; };

const BOARD: BoardExport = {
  link: () => "https://example.org/analysis#packed=AAAA",
  file: async () => ({ format: "test" }),
  fileName: "test-analysis.json",
  annotated: () => "1. a b *",
};

test("the note after a link is copied warns past a Discord message's limit", () => {
  assert.match(shareNote(653), /^Link copied \(653 characters\)/);
  assert.match(shareNote(2400), /2,400 characters.*Delete some variations, or send the review file\.$/);
});

test("a review's link is copied, with its length and its note", async () => {
  copied.length = 0;
  const link = `https://example.org/review#packed=${"A".repeat(2100)}`;
  assert.deepEqual(await copyReviewLink(link), { linkLength: link.length, note: shareNote(link.length) });
  assert.deepEqual(copied, [link]);
});

test("a review's file is saved by its name, and its annotated record by that name with .txt", async () => {
  await deliverFileOrRecord("review_file", "game.json", async () => ({ format: "test" }), () => "1. a b *");
  await deliverFileOrRecord("record_file", "game.json", async () => ({ format: "test" }), () => "1. a b *");
  assert.deepEqual(await files(), [["game.json", '{"format":"test"}'], ["game.txt", "1. a b *"]]);
});

test("the Analysis board's link is copied with its length alone, its file saved, and its record copied or saved", async () => {
  copied.length = 0;
  assert.deepEqual(await deliverBoardExport("share_link", BOARD), { linkLength: BOARD.link().length });
  assert.equal(await deliverBoardExport("record_copy", BOARD), undefined);
  assert.deepEqual(copied, [BOARD.link(), "1. a b *"]);
  await deliverBoardExport("analysis_file", BOARD);
  await deliverBoardExport("record_file", BOARD);
  assert.deepEqual(await files(), [["test-analysis.json", '{"format":"test"}'], ["analysis.txt", "1. a b *"]]);
});

test("an export that failed: the engine's line for its failure, the player's own line with no report, else the site's", () => {
  const trap = new Error("RuntimeError: unreachable");
  assert.deepEqual(exportFailure(inSiteWords(new EngineFailed("error", trap), "StampDuty")),
                   { line: "StampDuty has an error. Load the page again.", report: true });
  assert.deepEqual(exportFailure(new LineError("Let this site open pop-ups.")), { line: "Let this site open pop-ups.", report: false });
  assert.deepEqual(exportFailure(trap), { line: EXPORT_FAILED, report: true });
});

test("an open page's record: the variations on the screen, or a line where the engine or the browser failed to give one", async () => {
  const branches = { "a x": 1 }, readFailure = new EngineFailed("error", new Error("RuntimeError: unreachable"));
  assert.equal(wholeBranches({ branches, readFailure: null }), branches);
  const lineOf = (engine?: string, again?: Again) => deliverBoardExport("record_copy", { ...BOARD,
    annotated: () => String(wholeBranches({ branches, readFailure }, engine, again)) })
    .then(() => assert.fail("a record came"), exportFailure);
  copied.length = 0;
  assert.deepEqual(await lineOf(), { line: "The engine has an error. Load the page again.", report: true });
  assert.deepEqual(await lineOf("StampDuty"), { line: "StampDuty has an error. Load the page again.", report: true });
  // A link's board that the browser did not keep
  assert.deepEqual(await lineOf("StampDuty", "link"), { line: "StampDuty has an error. Open the link again.", report: true });
  const unread = { branches, readFailure: new Error("the browser did not give the kept variations") }; // no engine's failure
  assert.throws(() => wholeBranches(unread, "StampDuty"), e => {
    assert.deepEqual(exportFailure(e), { line: EXPORT_FAILED, report: true });
    return true;
  });
  assert.deepEqual(copied, []);
});

test("the Analysis board's record names the site and the network", () => {
  assert.equal(boardRecordNote("Test", "Lite", "b10c128"), "Test's Analysis board, with Lite (the network b10c128).");
});

/** A game's review of a test site, in a browser with no database (Node): the calls that the site's parts get. */
const PARTNER = { name: "a partner", save: "https://partner.example/save" };
const MANIFEST = { artifacts: [{ kind: "model", sha256: "net1" }, { kind: "module", sha256: "wasm" }] } as never;
function testSite(parts: Partial<ReviewSite<string>> = {}) {
  const calls: unknown[] = [];
  const deliver = reviewDelivery<string>({
    version: "v1",
    loadGame: async () => undefined,
    fileName: (record, id) => `${record}-${id}.json`,
    exportReview: async (id, version, models) => {
      calls.push(["file", id, version, [...models ?? []]]);
      return { id };
    },
    link: () => { throw new Error("no link asked for"); },
    saveToPartner: async (partner, file) => { calls.push(["save", partner, await file]); },
    ...parts,
  });
  const run = (kind: ExportKind, partner?: typeof PARTNER) =>
    deliver(kind, "g1", "rec", MANIFEST, () => "1. a *", partner);
  return { calls, run };
}

test("a review saved to its partner: the site's save gets the file, and the note names the partner", async () => {
  const { calls, run } = testSite();
  assert.deepEqual(await run("partner_save", PARTNER), { note: "Saved to a partner." });
  assert.deepEqual(calls, [["file", "g1", "v1", ["net1"]],
                           ["save", PARTNER, { name: "rec-g1.json", review: { id: "g1" } }]]);
  assert.deepEqual(await files(), [], "no download");
});

test("the save starts within the click, before the file is ready, and its failure goes on", async () => {
  let started = false;
  const { run } = testSite({
    exportReview: () => new Promise(() => {}),
    saveToPartner: async () => { started = true; throw new Error("no answer"); },
  });
  const saving = run("partner_save", PARTNER);
  assert.equal(started, true, "called with no wait");
  await assert.rejects(saving, /no answer/);
});

test("a game that came from no partner site has nowhere to save its review", async () => {
  const { calls, run } = testSite();
  await assert.rejects(run("partner_save"), /this game came from no partner site/);
  assert.deepEqual(calls, []);
});

test("a review's file and record go out as downloads, and no link before the review is done", async () => {
  const { calls, run } = testSite();
  await run("review_file");
  await run("record_file");
  assert.deepEqual(await files(), [["rec-g1.json", '{"id":"g1"}'], ["rec-g1.txt", "1. a *"]]);
  assert.deepEqual(calls, [["file", "g1", "v1", ["net1"]]]);
  await assert.rejects(run("share_link"), /the game's review is not done/);
  await assert.rejects(run("analysis_file"), /the review has no such export/);
});
