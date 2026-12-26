// The cases of the Function that keeps a site's practice games (storedFunction.ts), for each site's stored.test.ts: they
// run on the site's own Function and on the schema of its migrations/ in Node's own SQLite, behind the part of D1's
// binding that the Function uses. The package reads no site's file, so each site gives its migrations, its Function and
// a game of its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { Context, D1 } from "../storedFunction.ts";
import type { StoredPractice } from "../stored.ts";

/** A database with a site's schema (each migration of the folder `migrations`, in order), and the binding as the
 *  Function sees it. */
export function storedDatabase(migrations: URL) {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(migrations).filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(file, migrations), "utf8"));
  const binding: D1 = {
    prepare(sql) {
      let values: unknown[] = [];
      const statement = {
        bind(...v: unknown[]) { values = v; return statement; },
        async run() { return { meta: { changes: Number(db.prepare(sql).run(...(values as never[])).changes) } }; },
      };
      return statement;
    },
  };
  return { db, env: { GAMES: binding } };
}

/** The Function's address on a test site. */
export const STORED_URL = "https://site.example/api/practice-games";
const post = (body: unknown) =>
  new Request(STORED_URL, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const del = (browser: string) => new Request(STORED_URL, { method: "DELETE", body: JSON.stringify({ browser }) });

/** What a site gives the cases. */
interface StoredFunctionSite<Side extends string> {
  migrations: URL; // the site's folder of migrations, with its last "/"
  handlers: Record<"onRequestPost" | "onRequestDelete", (context: Context) => Promise<Response>>; // the site's Function
  game(over?: Partial<StoredPractice<Side>>): StoredPractice<Side>; // a game that the site keeps, with the fields of `over`
  sides: readonly [Side, Side]; // the players' words in a stored game
  column: "edges" | "moves"; // the schema's column of a record's moves
  moves: number; // the moves of that game's record
  refused?: Record<string, StoredPractice<Side>>; // games that the site's own rules refuse, by what is wrong
}

const BROWSER = "c9d8e7f6-a5b4-4c3d-8e2f-1a0b9c8d7e6f";
const [FIRST, SECOND, THIRD] =
  ["0b6a2c1e-5f3d-4a8b-9c7d-1e2f3a4b5c6d", "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e"];

export function storedFunctionTests<Side extends string>(site: StoredFunctionSite<Side>) {
  const { game, sides, handlers: { onRequestPost, onRequestDelete } } = site;
  /** The site's database, with what a case asks of it. */
  function database() {
    const { db, env } = storedDatabase(site.migrations);
    return {
      db,
      kept: async (body: unknown) => (await onRequestPost({ request: post(body), env })).status,
      deleted: async (browser: string) => {
        const r = await onRequestDelete({ request: del(browser), env });
        return r.status === 200 ? await r.json() as unknown : r.status;
      },
      count: () => db.prepare("SELECT COUNT(*) AS n FROM practice_games").get()!.n,
    };
  }

  test("the Function keeps a game once, with its moves, and deletes a browser's games", async () => {
    const { db, kept, deleted, count } = database();
    const first = game({ id: FIRST, browser: BROWSER, side: sides[0] });
    assert.equal(await kept(first), 201);
    assert.equal(await kept(first), 200); // the same game again
    assert.equal(await kept(game({ id: SECOND, browser: null, side: sides[1] })), 201);
    const rows = db.prepare(`SELECT id, browser, ended, site, network, visits, variety, form, side, outcome,
      ${site.column}, game FROM practice_games ORDER BY id`).all();
    assert.equal(rows.length, 2);
    const { game: text, ...row } = rows[0], { bot } = first;
    assert.deepEqual(row, { id: FIRST, browser: BROWSER, ended: first.ended, site: first.site, network: bot.network, visits: bot.visits,
                            variety: bot.variety, form: bot.form, side: sides[0], outcome: first.outcome, [site.column]: site.moves });
    assert.deepEqual(JSON.parse(String(text)), first); // the whole game, its takebacks too
    assert.equal(rows[1].side, sides[1]);
    assert.deepEqual(await deleted(BROWSER), { deleted: 1 });
    assert.equal(count(), 1); // the game sent with no number stays
  });

  test("a game that arrives after its number's games were deleted is not kept", async () => {
    // A game sent before the delete, from another tab or after a failed send, that reaches the site after it.
    const { db, kept, deleted } = database();
    assert.equal(await kept(game({ id: FIRST, browser: BROWSER })), 201);
    assert.deepEqual(await deleted(BROWSER), { deleted: 1 });
    assert.equal(await kept(game({ id: SECOND, browser: BROWSER })), 200);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM practice_games WHERE browser = ?").get(BROWSER)!.n, 0);
    assert.equal(await kept(game({ id: THIRD, browser: null })), 201); // no number: kept
    assert.deepEqual(await deleted(BROWSER), { deleted: 0 }); // a second delete
  });

  test("the Function refuses what it does not keep, and answers 503 without its database", async () => {
    const { kept, deleted, count } = database();
    assert.equal(await kept("{not json"), 400);
    assert.equal(await kept(game({ side: "green" as never })), 400);
    for (const [wrong, refused] of Object.entries(site.refused ?? {})) assert.equal(await kept(refused), 400, wrong);
    assert.equal(await kept("x".repeat(70_000)), 413); // a body over the size limit
    assert.equal(await deleted("*"), 400);
    assert.equal(count(), 0);
    assert.equal((await onRequestPost({ request: post(game()), env: {} })).status, 503); // a deployment with no database
    assert.equal((await onRequestDelete({ request: del(BROWSER), env: {} })).status, 503);
  });
}
