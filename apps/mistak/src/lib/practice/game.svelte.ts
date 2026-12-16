// A practice game (docs/design/34-tak-site.md, "Practice against Takumi"): the player against Takumi's practice bot, as
// Cyanotype's Practice plays one (its src/lib/practice/game.svelte.ts). The positions, what each move did, the player's
// legal moves and the result come from the engine's rules worker (describe, describe_game), which takes the game's komi:
// the site has no rules. Each move goes to the bot too, so that the two play the same game, and each of the bot's moves
// must be in the rules' legal moves. The game's moves and settings are kept in this browser after each move
// (takumi.ts, keptGame), so that a reload, or a new build, continues it from its moves. A game that ends goes into the
// player's games (game/store.ts), and to the site, as on the two other sites (Hedge School's design 25): the practice's
// flow keeps each move's time and each takeback for the stored game (send.ts).
// A game from a standard start goes to the bot as its moves (`tak-set-game`), and one from a set-up start as its position
// (`tak-set-position`) with its moves after it as `play`. The turns, the takeback, Resign and Abort are the practice's
// (@abstractclass/practice/game.svelte.ts).
import { refusal, type PracticeBot } from "@abstractclass/practice/bot.ts";
import { PracticeGame as BaseGame } from "@abstractclass/practice/game.svelte.ts";
import { gtpColor, type PracticeOutcome } from "@abstractclass/practice/practice.ts";
import type { EngineWorker } from "@abstractclass/engine/client.ts";
import { withKomi, type Player } from "@abstractclass/analysis/game.ts";
import { NotKept } from "@abstractclass/analysis/games.ts";
import { boardOf, PLAYER_OF, type DescribeReply, type GamePosition } from "../board/described.ts";
import type { InputRules } from "../board/input.ts";
import { parseRecord } from "../game/record.ts";
import { keepGame } from "../game/store.ts";
import { rulesBy, startProblem, takQuery } from "../review/recordCheck.ts";
import { positionOf, type Position } from "../review/tak.ts";
import { ENGINE_NAME } from "../site.ts";
import { browserNumber } from "../analytics.svelte.ts";
import { sendPractice, storedGame, type StoredPractice } from "./send.ts";
import type { TakSide } from "./stored.ts";
import { botCommands, keptGame, playedOf, practiceRecord, resignedResult, startOfGame, type KeptPractice,
         type PlayedMove } from "./takumi.ts";

/** The engine's query of a kept game: its start, its moves and its komi, so that the engine's result counts the komi. */
function queryOf(k: KeptPractice) {
  const { setUp, size } = startOfGame(k);
  return takQuery(setUp, size, k.moves, k.komi);
}

/** The engine's positions of a kept game's moves, from its start. */
async function describedOf(k: KeptPractice, rulesWorker: EngineWorker): Promise<GamePosition[]> {
  return (await rulesWorker.describeGame<GamePosition>(queryOf(k))).reply.positions;
}

/** A game of Tak against Takumi: the practice's flow with the engine's positions and moves, each of the bot's moves
 *  checked against the rules' legal moves. */
export class PracticeGame extends BaseGame<KeptPractice, Position, PlayedMove, InputRules> {
  savedId = $state<string | null>(null); // the game's id in the player's games (game/store.ts), once it is there
  /** `onnotkept`: the browser did not keep the game in the player's games, and why. */
  constructor(kept: KeptPractice, rulesWorker: EngineWorker, bot: PracticeBot, private onnotkept: (why: NotKept) => void) {
    super(kept, rulesWorker, bot);
  }
  private described = $state.raw<GamePosition[]>([]); // the engine's positions, each with what the move to it did
  /** PTN's result once the rules have ended the game, with the komi (`R-0`, `0-F`, `1/2-1/2`), else null. */
  result = $derived(this.described.at(-1)?.outcome?.result ?? null);

  /** The player to move on the latest position. */
  get mover(): Player | null { const p = this.described.at(-1); return p ? PLAYER_OF[p.mover] : null; }
  protected get over(): boolean { return !!this.described.at(-1)?.outcome; }
  protected keep(k: KeptPractice | null) { keptGame.keep(k); }

  /** A position from the rules, with the game's komi in Black's score (Hedge School's design 24). */
  private withGameKomi(fields: GamePosition): Position { return withKomi(positionOf(fields), this.kept.komi ?? 0); }

  /** The set-up start's check by the engine's rules, in the words of the card's notice (recordCheck.ts). */
  protected startProblem(start: string) { return startProblem(rulesBy(this.rulesWorker), start, "its start"); }

  /** Gives the bot the game's size, settings and komi, sets its game to the game's start and the moves kept, and notes a
   *  new build. */
  protected async prepare() {
    const { setUp, size } = startOfGame(this.kept), { moves } = this.kept;
    await this.setUpBot(botCommands(this.kept.bot, size, this.kept.komi));
    const described = await describedOf(this.kept, this.rulesWorker);
    if (setUp) {
      await this.bot.command(`tak-set-position ${setUp}`);
      for (const [i, move] of moves.entries())
        await this.bot.command(`play ${gtpColor(PLAYER_OF[described[i].mover])} ${move}`);
    } else if (moves.length) await this.bot.command(`tak-set-game ${moves.join(" ")}`);
    this.show(described);
  }

  protected async fromRules() { this.show(await describedOf(this.kept, this.rulesWorker)); }

  /** The game's positions and moves played, from the engine's positions of the moves kept. */
  private show(described: GamePosition[]) {
    this.described = described;
    this.positions = described.map(f => this.withGameKomi(f));
    this.played = this.kept.moves.map((m, i) => playedOf(m, described[i], described[i + 1]));
  }

  /** A takeback: the engine's positions. */
  protected undid(undone: string[]) { this.described = this.described.slice(0, -undone.length); }

  /** The game's record, with PTN's result: the bot's win when the player resigned, the rules' result once they have ended
   *  the game, else `*`. */
  record(kept: KeptPractice = this.kept): string {
    return practiceRecord(kept, this.played.map(m => m.flattened), this.recordResult(),
                          this.resigned ? "resignation" : this.over ? "normal" : undefined);
  }

  /** PTN's result of the record. */
  private recordResult(): string { return this.resigned ? resignedResult(this.human) : this.result ?? "*"; }

  /** The game as the site stores it (Hedge School's design 25), with the player's outcome and the browser's number
   *  (null without the visitor's consent): its record has no name. Null for a game with no move played against the
   *  bot. */
  stored(outcome: PracticeOutcome, browser: string | null): StoredPractice<TakSide> | null {
    return storedGame(this.kept, this.record({ ...this.kept, name: "" }), this.recordResult(), outcome, browser);
  }

  /** Keeps the game in the player's games: at its end, or unfinished when the player aborts it. Answers its id, or null
   *  when the browser did not keep it: the page then offers no review, and says why. */
  private async save(): Promise<string | null> {
    return (this.savedId = await keptOrTold(this.record(), this.onnotkept));
  }

  /** The game is over, by the rules or by Resign: it goes into the player's games. */
  protected async finished() { await this.save(); }

  /** An aborted game goes into the player's games as unfinished (`*`) when it has moves, so that it can still be
   *  reviewed. */
  protected async aborted() { return this.played.length ? this.save() : null; }

  /** A move played, by either side: its position from the rules, kept with the game. */
  protected async add(name: string) {
    const from = this.kept.moves.length;
    this.kept.moves.push(name);
    this.keep(this.kept);
    const [before, after] = (await this.rulesWorker.describeGame<GamePosition>(queryOf(this.kept), from)).reply.positions;
    this.described = [...this.described, after];
    this.played = [...this.played, playedOf(name, before, after)];
    this.positions = [...this.positions, this.withGameKomi(after)];
  }

  /** The player's legal moves on the latest position. */
  private async describe(): Promise<DescribeReply> {
    return (await this.rulesWorker.describe<DescribeReply>(queryOf(this.kept))).reply;
  }

  /** The bot's move, which must be one of the rules' legal moves. */
  protected async botMove(player: Player): Promise<string> {
    const [legal, move] = await Promise.all([this.describe().then(d => d.legal), super.botMove(player)]);
    if (!legal.includes(move)) throw refusal(`${ENGINE_NAME} played ${move}, which is not a legal move here`);
    return move;
  }

  protected async humanRules(): Promise<InputRules> {
    const reply = await this.describe();
    return { position: boardOf(reply), legal: reply.legal, final: true }; // a move made is final (board/input.ts)
  }
}

/** Keeps a game's record in the player's games. Answers its id, or null when the browser did not keep it: `onnotkept`
 *  gets why (@abstractclass/analysis/games.ts, NotKept). */
async function keptOrTold(text: string, onnotkept: (why: NotKept) => void): Promise<string | null> {
  try {
    return await keepGame(text, parseRecord(text));
  } catch (e) {
    if (!(e instanceof NotKept)) throw e;
    onnotkept(e);
    return null;
  }
}

/** Keeps a game in the player's games from its moves alone, unfinished: a start brought to the page replaces it before
 *  its bot has started (Hedge School's saveUnfinished). The game set aside goes to the site as set aside (Hedge
 *  School's design 25). Nothing for a game with no moves, or with a start or moves that the engine cannot read: that
 *  game is dropped. */
export async function saveUnfinished(kept: KeptPractice, rulesWorker: EngineWorker,
                                     onnotkept: (why: NotKept) => void): Promise<string | null> {
  if (!kept.moves.length) return null;
  let described: GamePosition[];
  try {
    described = await describedOf(kept, rulesWorker);
  } catch {
    return null;
  }
  const flattened = described.slice(1).map(p => !!p.flattened);
  sendPractice(storedGame(kept, practiceRecord({ ...kept, name: "" }, flattened, "*"), "*", "set_aside", browserNumber()));
  return keptOrTold(practiceRecord(kept, flattened, "*"), onnotkept);
}
