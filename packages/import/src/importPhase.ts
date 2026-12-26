// What the import pages of the sites that check a record before the choice (Cyanotype and Mistak) show, by name. Each
// page adds what its phases carry.

/** The page reads the link, gets a playtak game, checks the record, offers the choice (ToolChoice.svelte), keeps the
 *  game for its review, shows a partner's arrival step, or says why it opens nothing. */
export type ImportPhase = "reading" | "playtak" | "checking" | "choose" | "keeping" | "partner" | "failed";

/** Whether the page has its parts, so that the footer can stand under them. While the page works, more comes in above
 *  the footer's place, or another page opens: a footer there would jump down, and the review has none at its start
 *  either. A partner's arrival step says itself how it goes on, and has the footer from its start. */
export const footerStands = (at: ImportPhase) => at === "choose" || at === "partner" || at === "failed";
