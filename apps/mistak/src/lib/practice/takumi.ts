// Practice against Takumi (docs/design/34-tak-site.md, "Practice against Takumi"): Mistak's part of
// @abstractclass/practice (Hedge School's design 24). Its keys in this browser, its networks, its board sizes and komi,
// the bot's commands and name, and the game's record in PTN. The site has no rules: the result of a game that the rules
// ended is the engine's own, with the komi (recordCheck.ts, takQuery).
import {
  botLabel, choicesStore, keptStore, practiceTags, settingsCommands, type BotSettings, type KeptPractice as Kept,
  type KomiRule, type PracticeRules,
} from "@abstractclass/practice/practice.ts";
import type { BotMode } from "@abstractclass/practice/botMessages.ts";
import type { Player } from "@abstractclass/analysis/game.ts";
import { NETWORKS, networkName, offersNetwork } from "../analysis/engineSettings.ts";
import { boardOf, PLAYER_OF, type GamePosition } from "../board/described.ts";
import { komiLimit } from "../game/komi.ts";
import { writeRecord } from "../game/record.ts";
import { readPosition, setUpStart } from "../game/tps.ts";
import { flatsText, SIZES, type Played } from "../review/tak.ts";
import { ENGINE_NAME, PRACTICE_CHOICES_KEY, PRACTICE_GAME_KEY, SITE_NAME } from "../site.ts";
import { covers } from "../sound.ts";

/** The networks that the site ships, the first one first: the settings card offers them (engineSettings.ts). */
export { NETWORKS, networkName, offersNetwork };

/** The game in progress, with where the bot ran as the bot names it. */
export type KeptPractice = Kept<BotMode>;

/** What a komi does to the flat counts, in the glossary's words. */
const komiHelp = (komi: number): string =>
  komi ? `Black's flat count ${komi > 0 ? "gets" : "loses"} ${flatsText(Math.abs(komi))}.`
    : "Each player's flat count stays as it is.";

/** The komi as Tak's players know it: flats added to Black's flat count, whichever side the player has, in half flats,
 *  within the range of the start's size (game/komi.ts). */
const komiOf = (start: string | null): KomiRule => ({
  largest: komiLimit(start), grain: 0.5, step: 0.5, whose: "second",
  what: "It counts only in a flat win.", help: komiHelp,
  ends: () => ["White ahead", "Black ahead"], typed: "Type a multiple of 0.5",
});

/** Practice's board sizes, the one that the card has at first in front (6x6), and the komi of each. */
export const PRACTICE_RULES: PracticeRules = { sizes: [...SIZES].reverse(), komi: komiOf };

/** The player's choices on the settings card, and the game in progress, in this browser. */
export const practiceChoices = choicesStore(PRACTICE_CHOICES_KEY, NETWORKS[0].id, offersNetwork, PRACTICE_RULES);
export const keptGame = keptStore<BotMode>(PRACTICE_GAME_KEY, PRACTICE_RULES);

/** A kept game's start: its set-up start in TPS, or none for its size's empty board, and its size. A game always keeps
 *  its start (practice.ts, nextStart). One that names none, or that cannot be read, throws. */
export function startOfGame(k: Pick<KeptPractice, "start">): { setUp: string | undefined; size: number } {
  const position = readPosition(k.start ?? "");
  if (typeof position === "string") throw new Error(`the game's start: ${position}`);
  return { setUp: setUpStart(k.start), size: position.size };
}

/** Variety's half-life: GTP's default of 19 moves, as on the two other sites. */
const HALFLIFE = 19;
/** The commands that give the bot a game's size, settings and komi, after `tak-start`. The size comes first: the bot
 *  takes the komi of the size that it has. It keeps both through `tak-set-game` and `tak-set-position`. */
export const botCommands = (bot: BotSettings, size: number, komi = 0): string[] =>
  [`boardsize ${size}`, ...settingsCommands(bot, HALFLIFE, komi)];

/** The bot's name on the page: its network's release name with its settings, or the engine's name with the network's id
 *  where the network has no release name: "Takumi (b6c96-…), 64 visits, Low variety". */
export function botName(bot: BotSettings): string {
  const name = networkName(bot.network);
  return botLabel(name === bot.network ? `${ENGINE_NAME} (${name})` : name, bot);
}

/** The record's event for a practice game: the review knows a practice game by it (Hedge School's design 17,
 *  `practice_game`). */
export const PRACTICE_EVENT = `${SITE_NAME} practice`;

/** A move played: what the board draws of it, its text with the mark of a flattening, and whether it covered an
 *  opponent's piece (its sound). */
export interface PlayedMove extends Played { text: string; covers: boolean }

/** A move with what it did, from the engine's positions before and after it. */
export const playedOf = (name: string, before: GamePosition, after: GamePosition): PlayedMove => ({
  player: PLAYER_OF[before.mover], edge: name, flattened: !!after.flattened,
  text: name + (after.flattened ? "*" : ""), covers: covers(boardOf(before), name),
});

/** PTN's result when the player resigns: the bot's win (`0-1` when Black wins). PTN has no sign of its own for a
 *  resignation: the record's Termination tag gives it. */
export const resignedResult = (human: Player): string => (human === 0 ? "0-1" : "1-0");

/** A game's record in PTN, as Hedge School's Practice writes one (its design 24): the event, the date, both sides named,
 *  the board's size, the komi and the set-up start when the game has them, and the bot in full. `result` is PTN's, or
 *  `*` for a game not finished, and the termination is the record tag's for a game that ended. */
export function practiceRecord(k: KeptPractice, flattened: boolean[], result: string,
                               termination?: "normal" | "resignation"): string {
  const { Blue, Red, ...shared } = practiceTags(k, {
    event: PRACTICE_EVENT, site: SITE_NAME, bot: botName(k.bot), network: networkName(k.bot.network),
  });
  const { setUp, size } = startOfGame(k);
  return writeRecord({
    tags: {
      ...shared, Player1: Blue, Player2: Red, Size: String(size), ...(k.komi ? { Komi: String(k.komi) } : {}),
      ...(setUp ? { TPS: setUp } : {}), ...(termination ? { Termination: termination } : {}),
    },
    moves: k.moves, marked: flattened, result,
  });
}
