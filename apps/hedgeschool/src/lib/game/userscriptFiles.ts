// The files whose code Hedge School's userscript carries (tools.ts): its own, and the shared ones of the history lists.
// vite.config.ts makes the version of the script's code from them (@abstractclass/import's userscriptVersions.ts), and
// the tools' test fails when the script carries another file, or none of one of these (carriedFiles.ts there).
import { scriptFiles } from "@abstractclass/import/userscriptVersions.ts";

export const USERSCRIPT_FILES = scriptFiles(import.meta.url, ["tools.ts", "meafPage.ts", "meaf.ts", "strategyjamPage.ts", "strategyjam.ts"],
  ["historyButtons.ts", "jamRows.ts"]);
