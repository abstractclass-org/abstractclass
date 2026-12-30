// Checks the reader of a script's files (carriedFiles.ts) on small tools that this test writes: a file whose function
// the script carries, in each form of a function, and a file that gives the script no code. Run: npm test.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { carriedFiles, withChange } from "./carriedFiles.ts";
import { FRAME, scriptFiles, userscriptCode } from "./userscriptVersions.ts";

const made: string[] = [];
after(() => made.forEach(folder => rmSync(folder, { recursive: true, force: true })));

/** The names of the files that the script of these tools carries, and of the others. `tools.ts` gives the script. */
async function carried(files: Record<string, string>) {
  const folder = mkdtempSync(join(tmpdir(), "carried-"));
  made.push(folder);
  writeFileSync(join(folder, "package.json"), '{ "type": "module" }');
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  const tools = join(folder, "tools.ts"), { script } = await import(pathToFileURL(tools).href) as { script: string };
  const found = carriedFiles(tools, script), names = (paths: string[]) => paths.map(p => basename(p)).sort();
  return { carried: names(found.carried), others: names(found.others) };
}
const tools = (imports: string, script: string) =>
  `${imports}\nfunction read(): string { return "a game"; }\nexport const script = \`(\${read})(${script})\`;\n`;

test("a file is carried when the script has the text of one of its functions, with its types taken out", async () => {
  assert.deepEqual(await carried({
    "tools.ts": tools('import { rows } from "./rows.ts";', "${rows}"),
    "rows.ts": "/** The rows. */\nexport function rows(game: string): string[] { return [game as string]; }\n",
  }), { carried: ["rows.ts", "tools.ts"], others: [] });
  assert.deepEqual(await carried({
    "tools.ts": tools('import { rows } from "./rows.ts";', "${rows}"),
    "rows.ts": "export const rows = (game: string): string[] => [game];\n",
  }), { carried: ["rows.ts", "tools.ts"], others: [] });
});

test("a file is carried when another file puts its function in the script, by an import or an export", async () => {
  assert.deepEqual(await carried({
    "tools.ts": tools('import { text } from "./frame.ts";', "${text()}"),
    "frame.ts": 'import { wait } from "./wait.ts";\nexport { late } from "./late.ts";\nexport const text = () => `${wait}`;\n',
    "wait.ts": "function wait(ms: number) { return ms; }\nexport { wait };\n",
    "late.ts": "export function late() { return 1; }\n",
  }), { carried: ["tools.ts", "wait.ts"], others: ["frame.ts", "late.ts"] }); // frame.ts runs in the build alone
});

test("a file that gives a name, or a type, or a function that the script does not take is not carried", async () => {
  assert.deepEqual(await carried({
    "tools.ts": tools('import { NAME } from "./name.ts";\nimport type { Row } from "./row.ts";\nimport { rows } from "./rows.ts";',
                      "${JSON.stringify(NAME)}, ${rows ? null : rows}"),
    "name.ts": 'export const NAME = "Words";\n',
    "row.ts": "export interface Row { id: string }\nexport function row() { return 1; }\n",
    "rows.ts": "export function rows() { return []; }\n",
  }), { carried: ["tools.ts"], others: ["name.ts", "rows.ts"] });
});

test("the frame is carried by a script that has none of its functions, as it writes the script's text", () => {
  const { carried, others } = carriedFiles(FRAME[0], "");
  assert.deepEqual(carried.sort(), [...FRAME].sort());
  assert.ok(others.some(file => basename(file) === "historyButtons.ts"));
});

test("a script's version changes with each of its files, and with no other", () => {
  const files = scriptFiles(import.meta.url, ["importHash.ts"], ["jamRows.ts"]), version = userscriptCode(files);
  assert.match(version, /^[0-9a-f]{12}$/);
  assert.equal(userscriptCode(files), version);
  for (const name of ["userscript.ts", "pageCode.ts", "jamRows.ts", "importHash.ts"])
    assert.notEqual(userscriptCode(files, withChange(name)), version, name);
  assert.equal(userscriptCode(files, withChange("historyButtons.ts")), version);
});
