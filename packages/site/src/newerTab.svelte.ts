// Whether a newer version of the site is open in another tab, so that this tab no longer saves (@abstractclass/storage's
// db.ts, "newerTab"). The site's frame then says so once, on every page (NewerTabNote.svelte), and a page's own notes leave
// that reason out.
import { onNewerTab } from "@abstractclass/storage/db.ts";

let replaced = $state(false);
onNewerTab(() => { replaced = true; });

export const newerTab = () => replaced;
