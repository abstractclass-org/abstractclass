// The archive check (docs/design/34-tak-site.md, "The archive check"): playtak's games read through the site's own code
// path, as the import reads a game from playtak. Each game's record as playtak's PTN writes it (its tags, with no
// player's name, and its moves in PTN), then the import's reader (bringRecord), the engine's check of the record
// (recordChecked, with the engine's CPU module in Node: @abstractclass/engine/node-engine.mjs), the review's
// positions (tak.ts, positionOf and stepOfAfter) and the end that the page shows (endOf). It prints counts only: the
// games are other people's, and none goes into this repository. Run it in apps/mistak, after fetch-engine, with the
// rows that archive-rows.py reads from the database (a job of more than a minute goes through the planning
// repository's scripts/machine run):
//   python3 -I scripts/archive-rows.py DATABASE [EVERY] | node scripts/archive-check.mjs
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { EngineError } from "@abstractclass/engine/client.ts";
import { assertLockEngine, nodeEngine } from "@abstractclass/engine/node-engine.mjs";
import { bringRecord } from "../src/lib/import/ways.ts";
import { writeRecord } from "../src/lib/game/record.ts";
import { endOf, recordChecked } from "../src/lib/review/recordCheck.ts";
import { positionOf, stepOfAfter } from "../src/lib/review/tak.ts";

/** A move of playtak's server notation in PTN: "P C3 W" is Sc3, and "M A1 A3 1 2" is 3a1+12. Null for another text. */
export function ptnMove(move) {
  const t = move.trim().split(/\s+/);
  if (t[0] === "P" && (t.length === 2 || t.length === 3)) {
    const stone = t.length === 3 ? { W: "S", C: "C" }[t[2]] : "";
    return stone === undefined ? null : stone + t[1].toLowerCase();
  }
  if (t[0] !== "M" || t.length < 4) return null;
  const [a, b] = [t[1].toLowerCase(), t[2].toLowerCase()], drops = t.slice(3);
  let direction, distance;
  if (a[0] === b[0] && a.slice(1) !== b.slice(1)) {
    direction = Number(b.slice(1)) > Number(a.slice(1)) ? "+" : "-";
    distance = Math.abs(Number(b.slice(1)) - Number(a.slice(1)));
  } else if (a.slice(1) === b.slice(1) && a[0] !== b[0]) {
    direction = b > a ? ">" : "<";
    distance = Math.abs(b.charCodeAt(0) - a.charCodeAt(0));
  } else return null;
  if (distance !== drops.length || !drops.every(d => /^[1-9]\d*$/.test(d))) return null;
  const count = drops.reduce((sum, d) => sum + Number(d), 0);
  return (count > 1 ? String(count) : "") + a + direction + (drops.length > 1 ? drops.join("") : "");
}

/** A game's record as playtak's PTN writes it: the site's tags (no player's name, no game's number), the komi in flats,
 *  the reserve where the game set one, the opening where it is not the swap, then the moves. Null when a move is not
 *  playtak's notation. */
export function recordOf(row) {
  const moves = row.notation ? row.notation.split(",").map(ptnMove) : [];
  if (moves.some(m => m === null)) return null;
  const tags = { Site: "PlayTak.com", Size: String(row.size), Komi: String(row.komi / 2) };
  if (row.pieces >= 0) tags.Flats = String(row.pieces);
  if (row.capstones >= 0) tags.Caps = String(row.capstones);
  if (row.opening && row.opening !== "swap") tags.Opening = row.opening;
  return writeRecord({ tags, moves, marked: moves.map(() => false), result: row.result || null });
}

/** A refusal's words as a reason to count: each number is N, and each quoted move is "…". */
const reason = text => text.replace(/"[^"]*"|“[^”]*”/g, "…").replace(/\b[a-h][1-8]\b/g, "SQ")
  .replace(/\d+(\.\d+)?/g, "N").replace(/\bN(\.|\.\.\.) \S+/g, "N. MOVE");

const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
const sorted = map => Object.fromEntries([...map].sort((a, b) => b[1] - a[1]));

async function main() {
  const app = fileURLToPath(new URL("..", import.meta.url));
  assertLockEngine(app);
  const { call } = await nodeEngine(app);
  const reply = request => {
    const r = call(request);
    if (r && typeof r === "object" && "error" in r) throw new EngineError(r);
    return r;
  };
  let positions = [];
  const rules = {
    describe: async q => reply({ id: "d", action: "describe", ...q }),
    describeGame: async q => (positions = reply({ id: "g", action: "describe_game", ...q, from: 0 }).positions),
  };

  const games = new Map(), notation = new Map(), reader = new Map(), engine = new Map(), ends = new Map();
  const longest = new Map(), plies = new Map();
  let read = 0, reviewed = 0, reviewPositions = 0, start = Date.now();
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    const row = JSON.parse(line), size = `${row.size}x${row.size}`;
    count(games, size);
    if (++read % 20000 === 0) console.error(`${read} games, ${Math.round((Date.now() - start) / 1000)} s`);
    const text = recordOf(row);
    if (text === null) { count(notation, size); continue; }
    let game;
    try {
      game = bringRecord(text, false).game;
    } catch (e) {
      count(reader, `${size}: ${reason(e instanceof Error ? e.message : String(e))}`);
      continue;
    }
    positions = [];
    const checked = await recordChecked(rules, game);
    if (checked.problem) { count(engine, `${size}: ${reason(checked.problem)}`); continue; }
    // The review's positions, as the review page reads the engine's describe_game.
    positions.map(positionOf);
    positions.slice(1).map(stepOfAfter);
    reviewPositions += positions.length;
    reviewed++;
    count(plies, size);
    if (game.moves.length > (longest.get(size) ?? 0)) longest.set(size, game.moves.length);
    const end = endOf(game, checked.outcome);
    const record = game.result ?? "none";
    count(ends, end.byRules ? (end.differs ? `${size}: the rules end it ${end.byRules.result}, the record says ${record}`
                                           : `${size}: the rules end it as the record says (${record})`)
                            : `${size}: before the rules' end (record ${record})`);
  }
  console.log(JSON.stringify({
    games: read, bySize: sorted(games), notationRefused: sorted(notation), readerRefused: sorted(reader),
    engineRefused: sorted(engine), reviewed, reviewedBySize: sorted(plies), reviewPositions,
    longestReviewed: Object.fromEntries(longest), ends: sorted(ends), seconds: Math.round((Date.now() - start) / 1000),
  }, null, 1));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
