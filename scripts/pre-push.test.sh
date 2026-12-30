#!/bin/sh
# The tests of the pre-push hook (.githooks/pre-push). Run them at the repository's root:
#   sh scripts/pre-push.test.sh
# Each test runs the hook in a throwaway repository, as Git runs it for a push to origin, with a fake gh first on PATH.
# The fake gh writes its arguments to a file, and then prints $FAKE_GH_OUT (the lines that the hook's --jq filter would
# print) or fails with $FAKE_GH_FAIL. Some tests push through Git, to a throwaway origin on this disk. No test reaches
# GitHub. The tests of private words put the planning folder's scripts/private-check beside the throwaway repository, or
# scripts/private-check.stand-in.py where there is no planning folder (the workflow's), with a made-up list of words. A
# line "REAL ONLY" names the case that needs the real one. A shell with no python skips them.
# The job "test (long)" of .github/workflows/tests.yml runs this file, so a branch's run has it before the merge.

hooks=$(pwd)/.githooks
hook=$hooks/pre-push
shell=$(command -v sh)
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
failed=0
unset FAKE_GH_OUT FAKE_GH_FAIL NEW_BRANCH_OK

mkdir "$dir/bin"
cat > "$dir/bin/gh" <<'EOF'
#!/bin/sh
printf '%s
' "$*" >> "$FAKE_GH_LOG"
if [ -n "$FAKE_GH_FAIL" ]; then
	echo "gh: $FAKE_GH_FAIL" >&2
	exit 1
fi
[ -z "$FAKE_GH_OUT" ] || printf '%s\n' "$FAKE_GH_OUT"
EOF
chmod +x "$dir/bin/gh"

url=git@github.com:abstractclass-org/abstractclass.git
zero=0000000000000000000000000000000000000000

# The throwaway repository. Its first commit is $sha, which has no marker.
repo=$dir/repo
git init -q --template= "$repo"  # no sample hooks, nor a global templateDir's
g() { git -C "$repo" "$@"; }
g config user.email t@t
g config user.name t
g config core.autocrlf false
# save <path> <content> [<message>]: a commit of that file, which $head then names. It runs no pre-commit, as a rebase.
save() {
	printf '%s' "$2" > "$repo/$1"
	g add -- "$1"
	commit -m "${3:-A commit}"
}
commit() {  # commit <argument of git commit> ...: a commit of what is staged, which $head then names
	g commit -q --no-verify "$@"
	head=$(g rev-parse HEAD)
}
save doc.md "one
"
sha=$head
nl='
'
dev="refs/heads/dev $sha refs/heads/dev $zero"
tag="refs/tags/v1 $sha refs/tags/v1 $zero"
run1="123 abcdef0 2026-11-07T10:00:00Z"
run2="124 fedcba9 2026-11-07T10:05:00Z"

# push <ref lines> [VAR=value ...]: runs $hook in the throwaway repository, with the name of the remote ($remote) and
# its URL as its arguments and the ref lines on stdin. It leaves the hook's exit status in $status, its messages in
# $dir/err, and gh's calls in $dir/log.
remote=origin
push() {
	refs=$1
	shift
	: > "$dir/log"
	(cd "$repo" && printf '%s\n' "$refs" |
		env PATH="$dir/bin:$PATH" FAKE_GH_LOG="$dir/log" "$@" "$shell" "$hook" "$remote" "$url" 2> "$dir/err")
	status=$?
}

# check <name> <test> [<argument> ...]: PASS when the test holds. A FAIL gives why, then the hook's messages.
check() {
	name=$1
	shift
	if "$@"; then
		echo "PASS  $name"
	else
		echo "FAIL  $name: $why (exit $status)"
		sed 's/^/      /' "$dir/err"
		failed=1
	fi
}

# The tests: each returns 0 when it holds, or sets $why and returns 1.
exits() { [ "$status" -eq "$1" ] || { why="expected exit $1"; return 1; }; }
has() { grep -qF -- "$2" "$1" || { why="no \"$2\" in $1"; return 1; }; }
lacks() { ! grep -qF -- "$2" "$1" || { why="\"$2\" in $1"; return 1; }; }
empty() { [ ! -s "$1" ] || { why="$1 is not empty"; return 1; }; }
lines() { n=$(grep -c . "$1"); [ "$n" -eq "$2" ] || { why="$1 has $n lines, expected $2"; return 1; }; }

push "$dev" FAKE_GH_OUT="$run1"
check "a push to dev with a run in progress goes ahead" exits 0
check "  it names the run's id" has "$dir/err" 123
check "  it names the run's commit" has "$dir/err" abcdef0
check "  it names when the run started" has "$dir/err" 2026-11-07T10:00:00Z
check "  it gives the line that watches the run" has "$dir/err" "scripts/ci-watch abstractclass abcdef0"
check "  it says that the push goes ahead" has "$dir/err" "push goes ahead"
check "  it asks gh for the runs of Tests on dev" has "$dir/log" "--workflow Tests --branch dev"
check "  it asks about the repository of the push's URL" has "$dir/log" "--repo $url"

push "$dev" FAKE_GH_OUT="$run1$nl$run2"
check "a push to dev with two runs goes ahead" exits 0
check "  it names the first run" has "$dir/err" "scripts/ci-watch abstractclass abcdef0"
check "  it names the second run" has "$dir/err" "scripts/ci-watch abstractclass fedcba9"

push "$dev"
check "a push to dev with only completed runs passes" exits 0
check "  it asks gh once" lines "$dir/log" 1
check "  it prints nothing" empty "$dir/err"

push "refs/heads/abscls-fa50 $sha refs/heads/dev $zero" FAKE_GH_OUT="$run1"
check "a push of a branch to dev's ref goes ahead and names the run" exits 0
check "  it names the run" has "$dir/err" abcdef0

push "refs/heads/abscls-fa50 $sha refs/heads/abscls-fa50 $zero" FAKE_GH_OUT="$run1"
check "a push of another branch passes" exits 0
check "  it calls no gh" empty "$dir/log"

push "refs/heads/dev $sha refs/heads/main $zero" FAKE_GH_OUT="$run1"
check "the release, a push of dev to main, passes" exits 0
check "  it calls no gh" empty "$dir/log"

push "$tag" FAKE_GH_OUT="$run1"
check "a push of a tag passes" exits 0
check "  it calls no gh" empty "$dir/log"
check "  it prints nothing" empty "$dir/err"

push "refs/heads/abscls-fa50 $sha refs/heads/dev-old $sha" FAKE_GH_OUT="$run1"
check "a push to a branch whose name starts with dev passes, where the remote has it" exits 0
check "  it calls no gh" empty "$dir/log"

push "$dev$nl$tag" FAKE_GH_OUT="$run1"
check "a push of dev and a tag together goes ahead and names the run" exits 0
check "  it names the run" has "$dir/err" abcdef0

push "$tag$nl$dev" FAKE_GH_OUT="$run1"
check "a push of a tag and dev together goes ahead and names the run" exits 0
check "  it names the run" has "$dir/err" abcdef0

push "$dev" FAKE_GH_FAIL="HTTP 401: Bad credentials"
check "a push to dev passes when gh fails" exits 0
check "  it prints gh's error" has "$dir/err" "HTTP 401: Bad credentials"
check "  it warns that the check did not run" has "$dir/err" "did not run"

# A PATH that holds the hook's other commands and no gh.
mkdir "$dir/no-gh"
for tool in sh git awk mktemp rm; do
	printf '#!%s\nexec "%s" "$@"\n' "$shell" "$(command -v "$tool")" > "$dir/no-gh/$tool"
	chmod +x "$dir/no-gh/$tool"
done
push "$dev" PATH="$dir/no-gh"
check "a push to dev passes when gh is missing" exits 0
check "  it warns that the check did not run" has "$dir/err" "did not run"

# The conflict markers (abscls-k8h0s). Each is put together here, so that this file's own commit adds none.
seven() { printf "$1$1$1$1$1$1$1"; }
ours="$(seven '<') HEAD" middle=$(seven '=') theirs="$(seven '>') side"
topic=refs/heads/abscls-fa50
# to <remote ref> [<sha>] [<remote sha>]: the line that Git gives for a push of that commit ($head) to a ref that the
# remote has at that commit (none: a new ref).
to() { echo "HEAD ${2:-$head} $1 ${3:-$zero}"; }
short() { g rev-parse --short "$1"; }
# back [<sha>]: the throwaway repository at that commit ($sha), with origin's dev and main there too.
back() {
	g checkout -q -f --detach "${1:-$sha}"
	g update-ref refs/remotes/origin/dev HEAD
	g update-ref refs/remotes/origin/main HEAD
	head=$(g rev-parse HEAD)
}
# refused <commit> <file:line> <marker>: the push is refused, and a line names all three.
refused() { exits 1 && has "$dir/err" "pre-push: $(short "$1") $2 is a conflict marker: $3" &&
	has "$dir/err" "pre-push: nothing was pushed"; }
# passes: the push goes ahead, and the hook prints nothing.
passes() { exits 0 && empty "$dir/err"; }

# A rebase that stops at a conflict and goes on with the markers in the file. Git runs no pre-commit for it, also with
# core.hooksPath set, so the markers are in the commit.
back
save doc.md "side$nl" "The side's commit"
side=$head
back
save doc.md "ours$nl" "Origin's commit"
back "$head"  # origin's dev and main hold it
g checkout -q --detach "$side"
g -c core.hooksPath="$hooks" rebase refs/remotes/origin/dev > "$dir/rebase" 2>&1  # it stops at the conflict
g add doc.md
g -c core.hooksPath="$hooks" -c core.editor=true rebase --continue >> "$dir/rebase" 2>&1
head=$(g rev-parse HEAD)
rebased=$head
status=0
g show HEAD:doc.md > "$dir/err"
check "a rebase that goes on commits the markers" has "$dir/err" "$ours"
head_mark=$(sed -n 1p "$dir/err")
end_mark=$(sed -n 5p "$dir/err")
for ref in refs/heads/dev refs/heads/main "$topic"; do
	push "$(to "$ref")"
	check "a rebased commit with a marker is refused at a push to $ref" refused "$rebased" doc.md:1 "$head_mark"
	check "  it names the middle line" has "$dir/err" "$(short "$rebased") doc.md:3 is a conflict marker: $middle"
	check "  it names the last line" has "$dir/err" "$(short "$rebased") doc.md:5 is a conflict marker: $end_mark"
	check "  it says what to do" has "$dir/err" "pre-push: take each marker out in the commit that added it"
	check "  it calls no gh" empty "$dir/log"
done
push "$(to refs/heads/dev)" FAKE_GH_FAIL="HTTP 401: Bad credentials"
check "a marker refuses a push to dev where gh fails too" refused "$rebased" doc.md:1 "$head_mark"

# The same push through Git, with this repository's hooks.
git init -q --bare --template= "$dir/origin.git"
g remote add origin "$dir/origin.git"
# git_push <argument> ...: a push through Git to the throwaway origin.
git_push() {
	PATH="$dir/bin:$PATH" FAKE_GH_LOG="$dir/log" git -C "$repo" -c core.hooksPath="$hooks" push -q origin "$@" \
		> "$dir/err" 2>&1
	status=$?
}
git_push "$sha:refs/heads/dev" "$sha:refs/heads/abscls-old"
check "Git pushes a clean commit to dev" exits 0
git_push "$rebased:refs/heads/dev"
check "Git pushes no commit with a marker" refused "$rebased" doc.md:1 "$head_mark"
git -C "$dir/origin.git" for-each-ref > "$dir/refs"
check "  origin's dev stays where it was" has "$dir/refs" "$sha commit	refs/heads/dev"
git_push --delete abscls-old
check "Git deletes a branch of origin's" passes

# The name of a new branch (abscls-l05f.109).
back
named="pre-push: a new branch is named by its issue's id alone (abscls-l05f.109) or ci/<name>"
# misnamed: the push is refused, in one line for the name, which it does not print.
misnamed() { exits 1 && has "$dir/err" "$named" && has "$dir/err" "NEW_BRANCH_OK=1" && lines "$dir/err" 2 &&
	has "$dir/err" "pre-push: nothing was pushed"; }
for name in abscls-l05f.109 abscls-tdk0u abscls-shfz.18.46 ci/x ci/abscls-l05f.57 dev main partner_test; do
	push "$(to "refs/heads/$name")"
	check "a new branch $name passes" passes
done
for name in abscls-gpaeg-packages abscls-l05f.109-fix abscls-l05f.x abscls-l05f. abscls-l05f..1 abscls-.1 abscls- \
	abscls-L05F l05f.109 my-abscls-l05f dev-old dev/x ci ci/ cix/y feature/x; do
	push "$(to "refs/heads/$name")"
	check "a new branch $name is refused" misnamed
done
push "$(to refs/heads/made-up)"
check "a refusal does not print the name" lacks "$dir/err" made-up
push "$(to refs/heads/made-up)" NEW_BRANCH_OK=1
check "  the switch lets it through" passes
push "$(to refs/heads/made-up "$sha" "$sha")"
check "  it passes where the remote has the branch" passes
push "(delete) $zero refs/heads/made-up $sha"
check "  and so does its deletion" passes
push "$(to refs/tags/made-up)"
check "a new tag passes, whatever its name" passes
push "$(to refs/heads/dev)$nl$(to refs/heads/made-up)"
check "a made-up name beside dev is refused" misnamed
git_push "HEAD@{0 seconds ago}:refs/heads/made-up"
check "Git pushes no new branch with a made-up name, from a commit typed with blanks" has "$dir/err" "$named"
git_push "$sha:refs/heads/made-up"
check "Git pushes no new branch with a made-up name" exits 1
git -C "$dir/origin.git" for-each-ref > "$dir/refs"
check "  origin does not get it" lacks "$dir/refs" made-up

# A marker that a later commit of the same push takes out.
back
save a.txt "one$nl$ours$nl"
bad=$head
save a.txt "one$nl"
for ref in refs/heads/dev refs/heads/main; do
	push "$(to "$ref" "$head" "$sha")"
	check "a marker that a later commit takes out is refused at $ref" refused "$bad" a.txt:2 "$ours"
	push "$(to "$ref")"
	check "  and where the remote has no such ref" refused "$bad" a.txt:2 "$ours"
done
push ":/two words $head refs/heads/dev $sha"
check "  and where the text typed for the commit has blanks" refused "$bad" a.txt:2 "$ours"
push "$(to "$topic")"
check "  and passes on another branch" passes
g update-ref refs/remotes/origin/topic "$head"
push "$(to refs/heads/dev "$head" "$sha")"
check "  a branch of origin's that holds the commit does not clear it for dev" refused "$bad" a.txt:2 "$ours"
g update-ref -d refs/remotes/origin/topic

# What origin holds already is not read again.
g update-ref refs/remotes/origin/dev "$head"
push "$(to refs/heads/main "$head" "$sha")"
check "a release of commits that origin's dev holds passes" passes
save b.txt "$theirs$nl"
push "$(to refs/heads/main "$head" "$sha")"
check "  a release with one commit more is refused for that one" refused "$head" b.txt:1 "$theirs"
check "  and not for a commit that origin's dev holds" lacks "$dir/err" a.txt
back
save old.txt "$ours$nl"
g update-ref refs/remotes/origin/dev "$head"
g update-ref refs/remotes/origin/main "$sha"
save old.txt "$ours${nl}more$nl"
for ref in refs/heads/dev refs/heads/main "$topic"; do
	push "$(to "$ref")"
	check "a marker that origin's dev holds already stops no push to $ref" passes
done
g update-ref refs/remotes/origin/main refs/remotes/origin/dev
g update-ref refs/remotes/origin/dev "$sha"
push "$(to refs/heads/dev)"
check "a marker that origin's main holds already stops no push to dev" passes
g update-ref refs/remotes/origin/main "$sha"
push "$(to refs/heads/dev "$head" "$(g rev-parse "$head~")")"
check "a marker that the remote's dev holds already, with no fetch since, stops no push to it" passes

# Another branch: one change from the merge base, in a new ref and in one that the remote has.
back
save new.txt "one$nl$ours$nl" "The commit that adds it"
bad=$head
save new.txt "zero${nl}one$nl$ours$nl" "The commit after it"
push "$(to "$topic")"
check "a marker in a new branch is refused, with the pushed commit" refused "$head" new.txt:3 "$ours"
check "  it names the commit that added it" has "$dir/err" \
	"pre-push: $(short "$bad") adds or takes out such a line: The commit that adds it"
push "$(to "$topic" "$head" "$bad")"
check "a marker in a branch that the remote has already is refused" refused "$head" new.txt:3 "$ours"
push "$(to "$topic" "$head" 1234567890123456789012345678901234567890)"
check "  and one whose remote commit this clone lacks" refused "$head" new.txt:3 "$ours"
g update-ref -d refs/remotes/origin/dev
push "$(to "$topic")"
check "a clone with no origin/dev reads each new commit of a branch" refused "$bad" new.txt:2 "$ours"
push "$(to refs/heads/dev)"
check "  and of dev" refused "$bad" new.txt:2 "$ours"

# Several refs in one push, and a deleted ref.
back
save new.txt "one$nl"
clean=$head
save new.txt "one$nl$ours$nl"
push "$(to refs/heads/dev "$clean")$nl$(to "$topic" "$head")"
check "the second ref of a push is read" refused "$head" new.txt:2 "$ours"
push "$(to "$topic" "$head")$nl$(to refs/heads/dev "$clean")"
check "the first ref of a push is read" refused "$head" new.txt:2 "$ours"
push "$(to refs/heads/dev "$clean")$nl$(to "$topic" "$clean")" FAKE_GH_OUT="$run1"
check "two refs with no marker pass" exits 0
check "  and the run on dev is named" has "$dir/err" abcdef0
push "(delete) $zero $topic $head"
check "a deleted branch passes, though its commit has a marker" passes
push "(delete) $zero $topic $sha$nl$(to refs/heads/main "$head")"
check "a ref after a deleted one is read" refused "$head" new.txt:2 "$ours"

back
save notes.md "A marker, shown:$nl$nl    $ours$nl$nl\`$theirs\`$nl$nl> $ours$nl"
for ref in refs/heads/dev "$topic"; do
	push "$(to "$ref")"
	check "an indented or quoted marker passes at a push to $ref" passes
done

# A check that did not run found nothing, and the push is refused. $dir/<tool>-fails holds a git whose log and diff
# fail, or an awk that fails.
back
save new.txt "one$nl"
clean=$head
save new.txt "one$nl$ours$nl"
mkdir "$dir/git-fails" "$dir/awk-fails"
printf '#!%s\nfor a; do case $a in log | diff) exit 128 ;; esac; done\nexec "%s" "$@"\n' "$shell" "$(command -v git)" \
	> "$dir/git-fails/git"
printf '#!%s\nexit 2\n' "$shell" > "$dir/awk-fails/awk"
chmod +x "$dir/git-fails/git" "$dir/awk-fails/awk"
for ref in refs/heads/dev "$topic"; do
	push "$(to "$ref" "$clean")" PATH="$dir/git-fails:$dir/bin:$PATH"
	check "a git that fails refuses a push to $ref" exits 1
	check "  it says that the check did not run" has "$dir/err" "pre-push: the check of the conflict markers did not run"
	push "$(to "$ref")" PATH="$dir/awk-fails:$dir/bin:$PATH"
	check "an awk that fails refuses a push to $ref" exits 1
	check "  it says that the check did not run" has "$dir/err" "pre-push: the check of the conflict markers did not run"
done

# The private words (abscls-l05f.109). private-check is found as in scripts/pre-commit.test.sh, and goes into the folder
# above the throwaway repository. The list's one word is made up.
main=$(git rev-parse --path-format=absolute --git-common-dir 2> /dev/null) && main=$(dirname "$main")
source=
for c in "$main/scripts/private-check" "$main/../scripts/private-check"; do
	[ -f "$c" ] && { source=$c; break; }
done
scripts=${source%/private-check}
if [ -n "$source" ] && hearth=$("$scripts/places" hearth 2> /dev/null) &&
	[ -f "$hearth/core/scripts/private-check" ]; then
	scripts=$hearth/core/scripts
fi
stopped="pre-push: the check of private words did not run to its end"
# worded <commit> <where>: the push is refused, a line names the commit and the place, and no line holds the word.
worded() { exits 1 && has "$dir/err" "pre-push: $(short "$1") $2 holds a private word: " && hides; }
words() {
	n=$(grep -c "holds a private word: " "$dir/err")
	[ "$n" -eq "$1" ] || { why="$n lines name a word, expected $1"; return 1; }
}
hides() { ! grep -qi hostbox "$dir/err" || { why="the output holds the word"; return 1; }; }
if ! command -v python > /dev/null 2>&1 && ! command -v python3 > /dev/null 2>&1; then
	echo "SKIP  the private words: no python"
else
	back
	save word.txt "ssh to hostbox$nl"
	bad=$head
	push "$(to "$topic")"
	check "with no planning folder there is no check of private words" passes
	mkdir "$dir/scripts"
	if [ -n "$source" ]; then
		cp "$scripts/private-check" "$scripts/places.py" "$dir/scripts/"
	else
		cp scripts/private-check.stand-in.py "$dir/scripts/private-check"
	fi
	printf 'hostbox\n' > "$dir/words"
	export PRIVATE_WORDS="$dir/words"

	save word.txt "ssh to it$nl"  # a later commit takes the word out
	save other.txt "one${nl}two$nl"
	for ref in refs/heads/dev refs/heads/main "$topic" refs/heads/ci/x refs/tags/v2; do
		push "$(to "$ref")"
		check "a word that a later commit takes out is refused at a push to $ref" worded "$bad" word.txt:1
		check "  for that commit alone" words 1
	done
	git_push "$head:$topic"
	check "Git pushes no commit with a private word" worded "$bad" word.txt:1
	git_push "HEAD@{0 seconds ago}:$topic"
	check "  and none that is typed with blanks" worded "$bad" word.txt:1
	push "$(to "$topic" "$head" "$bad")"
	check "a word that the remote's branch holds already passes" passes
	g update-ref refs/remotes/origin/ci/y "$bad"
	push "$(to refs/heads/dev "$head" "$sha")"
	check "a word that another branch of origin's holds already passes" passes
	g update-ref -d refs/remotes/origin/ci/y
	push "(delete) $zero $topic $head"
	check "the deletion of a branch whose commit holds a word passes" passes
	back "$head"
	push "$(to refs/heads/main "$head" "$sha")"
	check "a release of a word that origin's dev holds already passes" passes
	save more.txt "one$nl"
	push "$(to refs/heads/dev "$head" "$(g rev-parse "$head~")")"
	check "a commit with no word, after one that origin holds, passes" passes

	back
	save one.txt "one$nl" "The subject

A body on HostBox."
	bad=$head
	save two.txt "one$nl"
	push "$(to "$topic")"
	check "a word in a message is refused, in any case" worded "$bad" "the message:3"
	back
	save one.txt "one${nl}two${nl}three$nl"
	save one.txt "one${nl}two${nl}three${nl}+++ hostbox$nl"
	bad=$head
	save three.txt "1${nl}2${nl}hostbox$nl"
	push "$(to "$topic")"
	check "a line's own number is named" worded "$bad" one.txt:4
	check "  and each commit that holds a word" worded "$head" three.txt:3
	back
	save clean.txt "one$nl"
	clean=$head
	back
	save b.txt "hostbox$nl"
	push "$(to refs/heads/dev "$clean")$nl$(to "$topic" "$head")"
	check "the second ref of a push is read for words" worded "$head" b.txt:1
	push "$(to "$topic" "$head")$nl$(to refs/heads/dev "$clean")"
	check "the first ref of a push is read for words" worded "$head" b.txt:1

	back
	save "a hostbox.txt" ""
	push "$(to "$topic")"
	check "a word in the path of an empty file is refused" worded "$head" "a <private>.txt"
	back "$head"
	g mv "a hostbox.txt" "a name.txt"
	commit -m "A rename"
	push "$(to "$topic")"
	check "a rename that takes a word out of a path passes" passes
	back
	g mv doc.md hostbox.md
	commit -m "A rename"
	push "$(to "$topic")"
	check "a pure rename to a path with a word is refused" worded "$head" "<private>.md"
	back
	save side.txt "side$nl"
	side=$head
	back
	save ours.txt "ours$nl"
	g merge -q --no-commit "$side" > /dev/null 2>&1
	printf 'side\nhostbox\n' > "$repo/side.txt"
	printf 'ours\nhostbox\n' > "$repo/ours.txt"
	printf 'hostbox\n' > "$repo/new.txt"
	g add side.txt ours.txt new.txt
	commit -m "A merge"
	push "$(to "$topic")"
	check "a word that a merge itself adds is refused" worded "$head" new.txt:1

	# Lines and paths in the forms that a walk of a diff can take for something else, in one push.
	back
	printf 'one\r\nhostbox\r\n' > "$repo/crlf.txt"
	printf 'one\rhostbox\rthree' > "$repo/cr.txt"
	printf 'one\nhostbox' > "$repo/no-end.txt"
	printf '@@ -1 +1 @@ hostbox\n' > "$repo/hunk.txt"
	printf 'diff --git hostbox hostbox\n' > "$repo/diff.txt"
	printf ':100644 hostbox\n' > "$repo/raw.txt"
	printf 'hostbox\n' > "$repo/a blank.txt"
	g mv doc.md "b blank.md"
	printf 'hostbox\n' >> "$repo/b blank.md"
	g add -A
	commit -m "Forms"
	push "$(to "$topic")"
	for at in crlf.txt:2 cr.txt:1 no-end.txt:2 hunk.txt:1 diff.txt:1 raw.txt:1 "a blank.txt:1" "b blank.md:2"; do
		check "a word is refused at $at" worded "$head" "$at"
	done
	check "  and each is named once" words 8

	# What git log leaves out by itself, or shows in another form than the repository holds it.
	back
	g rm -q doc.md
	commit -m "Delete it from hostbox"
	push "$(to "$topic")"
	check "a word in the message of a commit that only deletes a file is refused" worded "$head" "the message:1"
	back
	commit --allow-empty -m "Nothing for hostbox"
	push "$(to "$topic")"
	check "  and of an empty commit" worded "$head" "the message:1"
	back
	commit --allow-empty -m "Before a merge"
	g merge -q --no-ff --no-commit "$side" > /dev/null 2>&1
	g mv doc.md hostbox.md
	commit -m "A merge with a rename for hostbox"
	push "$(to "$topic")"
	check "a merge's own pure rename to a path with a word is refused" worded "$head" "<private>.md"
	check "  and a word in its message" worded "$head" "the message:1"
	back
	save hostbox.txt "ssh to hostbox$nl"
	g rm -q hostbox.txt
	commit -m "Delete it"
	push "$(to "$topic" "$head" "$(g rev-parse "$head~")")"
	check "the deletion of a file with a word in its path and its lines passes" passes
	back
	tree=$(g rev-parse "HEAD^{tree}")
	marked=$(printf 'Subject\n\n\001commit 0\n\001end\nssh to hostbox\n' | g commit-tree "$tree" -p HEAD)
	push "$(to "$topic" "$marked")"
	check "a message with an odd byte is read to its end" worded "$marked" "the message:5"
	blob=$(echo one | g hash-object -w --stdin)
	tree=$(printf '100644 blob %s\t%s\0' "$blob" "a	hostbox" | g mktree -z)  # Windows cannot check this name out
	tabbed=$(echo "A tab in a path" | g commit-tree "$tree" -p HEAD)
	push "$(to "$topic" "$tabbed")"
	check "a word after a tab in a path is refused" worded "$tabbed" '"a <private>"'
	save word.txt "ssh to hostbox$nl"
	bad=$head
	g replace "$bad" "$sha"
	push "$(to "$topic" "$bad")"
	check "a commit is read as the push sends it, not as git replace shows it" worded "$bad" word.txt:1
	g replace -d "$bad" > /dev/null

	# A clone whose origin is another clone on this disk knows as origin's what no public repository holds yet.
	back "$bad"
	for remote in "$url" elsewhere; do
		push "$(to refs/heads/main "$bad" "$sha")"
		check "a word that origin holds is refused at a push to $remote" worded "$bad" word.txt:1
	done
	g update-ref refs/remotes/elsewhere/dev "$bad"
	push "$(to "$topic" "$bad" "$sha")"
	check "  and passes where that remote's own branch holds it" passes
	g update-ref -d refs/remotes/elsewhere/dev
	remote=origin

	if [ -n "$source" ]; then
		back
		mkdir -p "$repo/packages/site/src"
		save packages/site/src/copyright.ts "export const SITE_COPYRIGHT = \"© 2026 hostbox\";$nl"
		push "$(to "$topic")"
		check "the sites' copyright line passes" passes
	else
		echo "REAL ONLY  the sites' copyright line passes (left out with the stand-in for private-check)"
	fi

	back
	save c.txt "one$nl"
	push "$(to "$topic")" PRIVATE_WORDS="$dir/no-such-list"
	check "a machine with no list passes" exits 0
	check "  it says that the check is off" has "$dir/err" "the check is off"
	for tool in git-fails awk-fails; do
		push "$(to "$topic")" PATH="$dir/$tool:$dir/bin:$PATH"
		check "a check of private words that could not run refuses the push ($tool)" exits 1
		check "  it says so" has "$dir/err" "$stopped"
	done
	mkdir "$dir/log-fails"  # its git fails for the log of this check alone, with a word in the error's text
	printf '#!%s\nfor a; do [ "$a" != --raw ] || { echo "fatal: no hostbox" >&2; exit 128; }; done\nexec "%s" "$@"\n' \
		"$shell" "$(command -v git)" > "$dir/log-fails/git"
	chmod +x "$dir/log-fails/git"
	push "$(to "$topic")" PATH="$dir/log-fails:$dir/bin:$PATH"
	check "a git that fails with a word in its error refuses the push" exits 1
	check "  it says so" has "$dir/err" "$stopped"
	check "  it prints the error" has "$dir/err" "fatal: no <private>"
	check "  with no word in it" hides
	mkdir -p "$dir/a\\tb"  # on Windows two folders, as in a TMPDIR of its own form
	push "$(to "$topic")" TMPDIR="$dir/a\\tb"
	check "a folder for temporary files with a backslash in its path passes" passes
	printf 'raise SystemExit("private-check stopped at hostbox")\n' > "$dir/scripts/private-check"
	push "$(to "$topic")"
	check "a private-check that stops with an error refuses the push" exits 1
	check "  it says so" has "$dir/err" "$stopped"
	check "  it says that the error's text is left out" has "$dir/err" "pre-push: an error's text is left out"
	check "  and prints no word" hides
	rm -r "$dir/scripts"
fi

# A folder of hooks whose pre-commit is not there, and one whose pre-commit is from before --pushed: it reads the staged
# files and ends with 0 or 1.
mkdir "$dir/alone"
cp "$hook" "$dir/alone/pre-push"
hook=$dir/alone/pre-push
for old in none 0 1; do
	[ "$old" = none ] || printf '#!/bin/sh\nexit %s\n' "$old" > "$dir/alone/pre-commit"
	for ref in refs/heads/dev "$topic"; do
		push "$(to "$ref" "$clean")"
		check "a push to $ref is refused with no pre-commit that knows --pushed ($old)" exits 1
		check "  it says so" has "$dir/err" "/pre-commit is not there, is from before --pushed, or stopped"
	done
done

exit $failed
