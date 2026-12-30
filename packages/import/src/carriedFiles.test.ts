// Checks the reader of a script's files (carriedFiles.ts) on small tools that this test writes: a file whose function
// the script carries, in each form of a function, and a file that gives the script no code. Run: npm test.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { carriedFiles } from "./carriedFiles.ts";
import { FRAME, scriptFiles, userscriptCode } from "./userscriptVersions.ts";

const made: string[] = [];
after(() => made.forEach(folder => rmSync(folder, { recursive: true, force: true })));

/** Writes these files in a new folder, and gives its path. */
function written(files: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), "carried-"));
  made.push(folder);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  return folder;
}
/** The names of the files that the script of these tools carries, and of the others. `tools.ts` gives the script. */
async function carried(files: Record<string, string>) {
  const folder = written({ "package.json": '{ "type": "module" }', ...files });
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

test("a function counts in an object, as the default export and in brackets, and not when another function makes it", async () => {
  const rows = "(game: string) => [game]";
  for (const text of [`export default ${rows};`, `export default { rows: ${rows} }.rows;`, `export default (${rows}) satisfies unknown;`])
    assert.deepEqual(await carried({ "tools.ts": tools('import rows from "./rows.ts";', "${rows}"), "rows.ts": text }),
                     { carried: ["rows.ts", "tools.ts"], others: [] }, text);
  // The others name its file: a site's test then asks for a look at it.
  assert.deepEqual(await carried({ "tools.ts": tools('import rows from "./rows.ts";', "${rows}"), "rows.ts": `const make = () => ${rows};\nexport default make();` }),
                   { carried: ["tools.ts"], others: ["rows.ts"] });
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

test("a script's version is of the frame, the shared files that the site names and its own, and changes with each", () => {
  const folder = written({ "tools.ts": "1", "page.ts": "2" }), own = ["tools.ts", "page.ts"].map(name => join(folder, name));
  const files = scriptFiles(pathToFileURL(join(folder, "userscriptFiles.ts")).href, ["tools.ts", "page.ts"], ["jamRows.ts"]);
  assert.deepEqual(files, [...FRAME, fileURLToPath(new URL("jamRows.ts", import.meta.url)), ...own]);
  const version = userscriptCode(files);
  assert.match(version, /^[0-9a-f]{12}$/);
  assert.equal(userscriptCode(files), version);
  for (const file of own) {
    const before = userscriptCode(files);
    writeFileSync(file, "a change");
    assert.notEqual(userscriptCode(files), before, file);
  }
});
