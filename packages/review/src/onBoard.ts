// The address that opens a kept game on the Analysis board: a game from a set-up start, which the review does not take.
// The games' list gives it (ReviewTab.svelte), and so does the review page's refusal of such a game (SetUpRefusal.svelte).

/** The Analysis board's address with a kept game's record. */
export const onBoardHref = (record: string): string => `/analysis#${new URLSearchParams({ record, via: "your_games" })}`;
