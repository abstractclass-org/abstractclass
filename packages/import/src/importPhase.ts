// What the import pages of the sites that check a record before the choice (Cyanotype and Mistak) show, by name. Each
// page declares its own phases under these names, with what they carry.

/** The page reads the link, gets a playtak game, checks the record, offers the choice (ToolChoice.svelte), keeps the
 *  game for its review, shows a partner's arrival step, or says why it opens nothing. */
export type ImportPhase = "reading" | "playtak" | "checking" | "choose" | "keeping" | "partner" | "failed";

/** Whether the page has settled, so that the parts under its main text can stand: "The record" under the choice, and the
 *  footer. While the page works, more comes in above their place, or another page opens: a part there would jump down.
 *  A partner's arrival step says itself how it goes on, and has the footer from its start. */
export const settled = (at: ImportPhase) => at === "choose" || at === "partner" || at === "failed";
