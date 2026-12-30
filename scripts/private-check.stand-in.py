# A stand-in for the planning folder's scripts/private-check, for the tests of the Git hooks on a machine with no
# planning folder, such as GitHub's runner. scripts/commit-msg.test.sh, scripts/pre-commit.test.sh and
# scripts/pre-push.test.sh copy it into their throwaway planning folder as scripts/private-check. It has the real one's
# arguments, output and exit status as the three hooks use them, so the tests see which lines and paths a hook hands
# over, and what it does with the answer. How the real one matches a word and finds its list is tested in hearth. Here
# the word is the list's one line, whole and in any case, as there. The list is the file that PRIVATE_WORDS names, or
# .machine/private-words of the folder above.
import os
import re
import sys

args = sys.argv[1:]
tagged = args == ["--tagged"]
if not tagged and (len(args) != 2 or args[0] != "--label"):
    sys.exit(f"private-check (the stand-in): arguments that no hook gives: {args}")
above = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = os.environ.get("PRIVATE_WORDS") or os.path.join(above, ".machine", "private-words")
if not os.path.exists(path):
    print("private-check: no list of private words: the check is off", file=sys.stderr)
    sys.exit(0)
with open(path, encoding="utf-8") as file:
    word = re.compile(rf"(?<![A-Za-z0-9]){re.escape(file.read().strip())}(?![A-Za-z0-9])", re.IGNORECASE)
found = False
for n, line in enumerate(sys.stdin.buffer.read().decode("utf-8", "replace").split("\n"), 1):
    where = f"{args[-1]}, line {n}"
    if tagged and "\t" in line:
        where, line = line.split("\t", 1)
    if word.search(line):
        found = True
        print(f"private-check: {word.sub('<private>', where)} holds a private word: {word.sub('<private>', line)}")
sys.exit(1 if found else 0)
