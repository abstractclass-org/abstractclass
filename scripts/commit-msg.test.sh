#!/bin/sh
# The tests of the commit-msg hook (.githooks/commit-msg). Run them at the repository's root:
#   sh scripts/commit-msg.test.sh
# Each test writes a message to a file, runs the hook on it, and compares the hook's exit status. The tests of the
# form run in a throwaway repository with no planning folder around it, so the check of private words is off there.
# The tests of private words lay out a throwaway planning folder: a copy of the planning folder's
# scripts/private-check, a clone in it, and a worktree of the clone. Their list of words is made up: PRIVATE_WORDS
# names it, except for the commit in the worktree, which goes through Git and reads the throwaway planning folder's
# own list. In a checkout with no planning folder around it (the workflow's), a stand-in takes the place of
# private-check (scripts/private-check.stand-in.py), and a line "REAL ONLY" names each case that needs the real one. A
# shell with no python skips the tests of private words.
# The job "test (long)" of .github/workflows/tests.yml runs this file, so a branch's run has it before the merge.

hook=$(pwd)/.githooks/commit-msg
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
failed=0
git init -q --template= "$dir/plain"
where=$dir/plain

# expect <0 or 1> <name> <message>: runs the hook in $where on the message, and checks its exit status.
expect() {
	printf '%s' "$3" > "$dir/msg"
	(cd "$where" && sh "$hook" "$dir/msg") 2> "$dir/err"
	status=$?
	check "$2" exits "$1"
}

# check <name> <test> [<argument> ...]: PASS when the test holds. A FAIL gives why, then the hook's messages.
check() {
	name=$1
	shift
	if "$@"; then
		echo "PASS  $name"
	else
		echo "FAIL  $name: $why"
		sed 's/^/      /' "$dir/err"
		failed=1
	fi
}

# The tests, as in scripts/pre-commit.test.sh: each returns 0 when it holds, or sets $why and returns 1.
exits() { [ "$status" -eq "$1" ] || { why="exit $status, expected $1"; return 1; }; }
has() { grep -qF -- "$1" "$dir/err" || { why="no \"$1\" in the output"; return 1; }; }
lacks() { ! grep -qF -- "$1" "$dir/err" || { why="\"$1\" in the output"; return 1; }; }
hides() { ! grep -qiF -- "$1" "$dir/err" || { why="the output holds the word"; return 1; }; }

# real_only <name>: whether the real private-check is here. With the stand-in, the case would test the stand-in itself,
# so it is left out, with a line that names it.
real_only() { [ -n "$source" ] || { echo "REAL ONLY  $1 (left out with the stand-in for private-check)"; return 1; }; }

s72=$(printf '%072d' 0 | tr 0 a)
s73=$(printf '%073d' 0 | tr 0 a)
# 72 characters, each "−" (U+2212) 3 bytes in UTF-8: 216 bytes.
minus72=$(printf '%072d' 0 | sed 's/0/−/g')
nl='
'

expect 0 "a short subject" "The hook refuses long lines (abscls-v26k)$nl"
expect 0 "a subject of 72 characters" "$s72$nl"
expect 1 "a subject of 73 characters" "$s73$nl"
expect 0 "a subject of 72 characters of 3 bytes each" "$minus72$nl"
expect 1 "a subject of 73 characters of 3 bytes each" "$minus72−$nl"
expect 0 "a subject with no line end" "$s72"
expect 1 "a subject of 73 characters with CRLF" "$s73$(printf '\r')$nl"
expect 0 "a subject of 72 characters with CRLF" "$s72$(printf '\r')$nl"
expect 0 "a body of 72-character lines" "Subject$nl$nl$s72$nl- $(printf '%070d' 0 | tr 0 b)$nl"
expect 1 "a body line of 73 characters with spaces" "Subject$nl${nl}a $s73$nl"
expect 0 "a body line of one long word" "Subject$nl$nl$s73$s73$nl"
expect 0 "a list item of one long URL" "Subject$nl$nl- https://example.com/$s73$nl"
expect 1 "a list item with text and a long URL" "Subject$nl$nl- See https://example.com/$s73$nl"
expect 0 "long comment lines" "Subject$nl# $s73 $s73$nl"
expect 0 "a long comment line before the subject" "# $s73 $s73${nl}Subject$nl"
expect 0 "blank lines before the subject" "$nl${nl}Subject$nl"
expect 0 "the diff below the scissors line" \
	"Subject$nl# ------------------------ >8 ------------------------$nl+ $s73 $s73$nl"
expect 0 "a fixup subject" "fixup! $s73$nl"
expect 1 "a subject that only names fixup" "Fixup $s73$nl"
expect 0 "the subject and body of git revert" \
	"Revert \"$s72\"$nl${nl}This reverts commit 0123456789abcdef0123456789abcdef01234567.$nl"
expect 0 "the subject of a revert of a revert" "Reapply \"$s72\"$nl"
expect 0 "the subject of git pull's merge" \
	"Merge branch 'dev' of https://github.com/abstractclass-org/abstractclass into dev$nl"
expect 0 "the subject of a merge of a remote-tracking branch" "Merge remote-tracking branch 'origin/$s72'$nl"
expect 1 "a subject that only starts with Merge" "Merge the two caches $s73$nl"
expect 1 "a long subject and a long body line" "$s73$nl${nl}a $s73$nl"
expect 1 "a body glued to the subject" "The subject (abscls-x)$nl- a body line glued on$nl"
check "  it says why" has "commit-msg: the line after the subject is not blank"
expect 0 "a comment, then a blank line, after the subject" "Subject$nl# a comment$nl${nl}The body$nl"
expect 1 "a body glued to the subject past a comment" "Subject$nl# a comment${nl}The body$nl"

# The check of private words. The source of private-check: the planning folder around this repository's main
# checkout, as the hook finds it (at the planning folder's root, its own scripts/).
main=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) && main=$(dirname "$main")
source=
for c in "$main/scripts/private-check" "$main/../scripts/private-check"; do
	[ -f "$c" ] && { source=$c; break; }
done
# The planning folder's file leads to hearth's since its scripts moved there, and works only beside the others. So the
# throwaway folder gets the file that it leads to, with places.py, which that one loads.
scripts=${source%/private-check}
if [ -n "$source" ] && hearth=$("$scripts/places" hearth 2>/dev/null) && [ -f "$hearth/core/scripts/private-check" ]; then
	scripts=$hearth/core/scripts
fi
if ! command -v python > /dev/null 2>&1 && ! command -v python3 > /dev/null 2>&1; then
	echo "SKIP  the private words: no python"
else
	org=$dir/org
	mkdir -p "$org/scripts"
	git init -q --template= "$org"  # a repository, as the planning folder is
	if [ -n "$source" ]; then
		cp "$scripts/private-check" "$scripts/places.py" "$org/scripts/"
	else
		cp scripts/private-check.stand-in.py "$org/scripts/private-check"
	fi
	printf 'hostbox\n' > "$dir/words"
	export PRIVATE_WORDS="$dir/words"
	git init -q --template= "$org/clone"
	git -C "$org/clone" -c user.email=t@t -c user.name=t commit -q --allow-empty -m base --no-verify
	git -C "$org/clone" worktree add -q -b wt "$org/clone/worktrees/wt"
	leak="The subject$nl${nl}ssh to hostbox$nl"

	where=$org/clone
	expect 1 "a message with a listed word, in a main checkout" "The subject$nl${nl}ssh to HostBox$nl"
	check "  it names the line" has "private-check: the commit message, line 3 holds a private word: ssh to <private>"
	check "  it hides the word" hides hostbox
	check "  it says what to do" has "commit-msg: no commit. Take the private word out of the message"
	expect 1 "a subject with a listed word" "Ssh to hostbox$nl"
	if real_only "a listed word inside a longer name"; then
		expect 0 "a listed word inside a longer name" "The subject$nl${nl}the hostboxes$nl"
	fi
	expect 0 "a listed word in a comment" "The subject$nl${nl}A body$nl# Git's comment: hostbox$nl"
	expect 0 "a listed word below the scissors line" \
		"Subject$nl# ------------------------ >8 ------------------------$nl+ hostbox$nl"
	# With no editor (-m, -F) Git keeps both, and gives the hook GIT_EDITOR=: as the sign (abscls-kmck7).
	export GIT_EDITOR=:
	expect 1 "a listed word in a comment, with no editor" "The subject$nl${nl}A body$nl# ssh to hostbox$nl"
	check "  it names the line" has "private-check: the commit message, line 4 holds a private word: # ssh to <private>"
	expect 1 "a listed word below the scissors line, with no editor" \
		"Subject$nl$nl# ------------------------ >8 ------------------------${nl}ssh to hostbox$nl"
	expect 0 "a long comment line, with no editor" "Subject$nl$nl# $s73 $s73$nl"
	unset GIT_EDITOR
	# A CRLF message of git commit -v: Linux's and macOS's sed keep the CR, so the scissors line must match without it.
	cr=$(printf '\r')
	cut="# ------------------------ >8 ------------------------$cr$nl"
	expect 0 "a listed word below the scissors line of a CRLF message" \
		"Take a word out$cr$nl$cr${nl}The body$cr$nl$cut-ssh to hostbox$cr$nl"
	expect 1 "a listed word above the scissors line of a CRLF message" \
		"Take a word out$cr$nl$cr${nl}ssh to hostbox$cr$nl$cut"
	check "  it names the line" has "private-check: the commit message, line 3 holds a private word: ssh to <private>"

	# A commit in a worktree goes through Git, as a worker's does: Git exports GIT_DIR to the hook there. The list
	# is the throwaway planning folder's own .machine/private-words, with no PRIVATE_WORDS, as on a real machine.
	mkdir -p "$org/.machine" "$dir/hooks"
	cp "$dir/words" "$org/.machine/private-words"
	cp "$hook" "$dir/hooks/commit-msg"
	chmod +x "$dir/hooks/commit-msg"
	printf '%s' "$leak" > "$dir/msg"
	(unset PRIVATE_WORDS; git -C "$org/clone/worktrees/wt" -c core.hooksPath="$dir/hooks" -c user.email=t@t \
		-c user.name=t commit -q --allow-empty -F "$dir/msg") > "$dir/err" 2>&1
	status=$?
	check "a commit in a worktree with a listed word is refused" exits 1
	check "  it names the line" has "line 3 holds a private word: ssh to <private>"
	if real_only "a commit in a worktree: it finds the list"; then
		check "  it finds the list" lacks "the check is off"
	fi

	# An awk that fails at its second call, the check's: the first one reads the message's form (abscls-3yt3.97)
	mkdir "$dir/broken"
	printf '#!/bin/sh\n[ ! -e "%s" ] || exit 2\n: > "%s"\nexec "%s" "$@"\n' "$dir/called" "$dir/called" "$(command -v awk)" \
		> "$dir/broken/awk"
	chmod +x "$dir/broken/awk"
	path=$PATH PATH=$dir/broken:$PATH
	expect 1 "a message whose check of private words could not run" "The subject$nl"
	PATH=$path
	check "  it says so" has "commit-msg: no commit. The check of private words did not run (a git or awk failed)"

	PRIVATE_WORDS=$dir/no-such-list
	expect 0 "a machine with no list passes" "$leak"
	check "  it says that the check is off" has "the check is off"
	PRIVATE_WORDS=$dir/words

	printf 'raise SystemExit("private-check stopped")\n' > "$org/scripts/private-check"
	expect 1 "a message whose private-check failed" "The subject$nl"
	check "  it shows the check's own words" has "private-check stopped"

	rm "$org/scripts/private-check"
	expect 0 "a clone with no planning folder around it passes" "$leak"
	where=$org/clone/worktrees/wt
	expect 0 "  and so does its worktree" "$leak"
fi

exit $failed
