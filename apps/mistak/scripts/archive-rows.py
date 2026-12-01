"""The rows of playtak's game database (games_anon.db) for the archive check (archive-check.mjs), one JSON line each.

docs/design/34-tak-site.md, "The archive check". It opens the database read only, and reads only the columns of the
game: its number, size, moves in playtak's server notation, result, komi in half flats, reserve and opening. It reads
no player's name, and nothing from it goes into this repository. It runs where the database is (the engine
repository's runs, in WSL on this machine), with Python's standard library:

    python3 -I archive-rows.py DATABASE [EVERY] | node scripts/archive-check.mjs

EVERY takes each game whose number is a multiple of it: a sample. Without it, every game.
"""

import json
import sqlite3
import sys

COLUMNS = ["id", "size", "notation", "result", "komi", "pieces", "capstones", "opening"]


def main():
    path, every = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    query = f"SELECT {', '.join(COLUMNS)} FROM games WHERE id % ? = 0 ORDER BY id"
    for row in db.execute(query, (every,)):
        sys.stdout.write(json.dumps(dict(zip(COLUMNS, row))) + "\n")


if __name__ == "__main__":
    main()
