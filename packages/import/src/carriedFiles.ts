// For each site's test of its userscript's version (userscriptVersions.ts): the files whose code the script carries,
// found from the script itself. The version's list of files is written by hand (each site's userscriptFiles.ts), and a
// file that is missing there would change the script and leave its version as it is.
import { readFileSync } from "node:fs";
import { createRequire, isBuiltin, stripTypeScriptTypes } from "node:module";
import { basename } from "node:path";
import ts from "typescript";
import { FRAME } from "./userscriptVersions.ts";

/** The modules that this code imports when it runs, and the texts of its functions: each function declaration and each
 *  function in a constant, at the top level. */
function parts(file: string): { imports: string[]; functions: string[] } {
  // The types go as Node takes them out when it runs the file, so a function has the text that the script carries.
  const code = ts.createSourceFile(file, stripTypeScriptTypes(readFileSync(file, "utf8")), ts.ScriptTarget.Latest, true);
  const imports: string[] = [], functions: string[] = [];
  for (const s of code.statements) {
    if ((ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier) imports.push((s.moduleSpecifier as ts.StringLiteral).text);
    // A declaration's `export` is no part of the function's own text.
    if (ts.isFunctionDeclaration(s)) functions.push(s.getText().replace(/^export (default )?/, ""));
    if (ts.isVariableStatement(s))
      for (const { initializer: value } of s.declarationList.declarations)
        if (value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))) functions.push(value.getText());
  }
  return { imports, functions };
}

/** The files that a site's `tools` (the path of its tools.ts) reaches by its imports: those with a function whose text
 *  is in `script`, the userscript, and the `others`. The frame (FRAME) is always of the first: it writes the script's
 *  text, also where none of a file's own functions is in it. The others give the script data at most, such as a name or
 *  a picture, or run only in the build. The imports alone do not tell: userscript.ts imports historyButtons.ts for
 *  each site, and a script whose site has no history list carries nothing of it. */
export function carriedFiles(tools: string, script: string): { carried: string[]; others: string[] } {
  const carried: string[] = [], others: string[] = [], seen = new Set([tools]);
  for (const file of seen) { // grows as it goes
    const { imports, functions } = parts(file), { resolve } = createRequire(file);
    (FRAME.includes(file) || functions.some(text => script.includes(text)) ? carried : others).push(file);
    for (const name of imports) if (!isBuiltin(name)) seen.add(resolve(name));
  }
  return { carried, others };
}

/** Reads a file for userscriptCode as it would be after a change of the file with this name. */
export const withChange = (name: string) => (file: string): string =>
  readFileSync(file, "utf8") + (basename(file) === name ? "// a change" : "");
