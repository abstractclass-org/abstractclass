// Practice games against Takumi, stored when they end (docs/design/34-tak-site.md, "Practice against Takumi"; Hedge
// School's design 25): POST keeps a game, DELETE removes the games of a browser's random number. A Pages Function on
// Mistak's own Cloudflare project, with a D1 database bound as GAMES: the production deployment's own, and the
// previews' own (docs/hosting.md, "Mistak's practice games"). The schema is in migrations/, Cyanotype's. The handlers
// are the practice's (@abstractclass/practice/storedFunction.ts), as the two other sites', with Tak's check (the PTN
// move, the players White and Black, and the komi in half flats within its size's limit) and the schema's count of a
// record's moves. Without its database it answers 503, and the browser keeps the game for a later visit. The Function
// keeps no IP address, logs no request, and answers no reads: the games are read in Cloudflare's dashboard, or exported
// from it.
import { practiceGamesFunction } from "@abstractclass/practice/storedFunction.ts";
import { TAK } from "../../src/lib/practice/stored.ts";

export type { D1 } from "@abstractclass/practice/storedFunction.ts";

// POST keeps a game: 201 when kept now, 200 when it is kept already or its number's games were deleted. DELETE
// deletes the games of a browser's random number (the privacy page's "Delete my practice games"): their count.
export const { onRequestPost, onRequestDelete } = practiceGamesFunction(TAK, "moves");
