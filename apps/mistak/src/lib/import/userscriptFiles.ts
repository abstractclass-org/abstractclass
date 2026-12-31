// The files whose code Mistak's userscript carries (tools.ts): its own, and the shared one of the list of past games.
// vite.config.ts makes the version of the script's code from them (@abstractclass/import's userscriptVersions.ts), and
// the tools' test fails when the script carries another file, or none of one of these (carriedFiles.ts there).
import { scriptFiles } from "@abstractclass/import/userscriptVersions.ts";

export const USERSCRIPT_FILES = scriptFiles(import.meta.url, ["tools.ts", "playtakPage.ts"], ["historyButtons.ts"]);
