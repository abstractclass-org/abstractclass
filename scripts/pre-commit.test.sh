#!/bin/sh
# The tests of the pre-commit hook (.githooks/pre-commit). Run them at the repository's root:
#   sh scripts/pre-commit.test.sh
# Each test stages files in a throwaway repository and runs the hook there, as Git runs it. The throwaway repository
# holds one commit: a copy of scripts/doc-widths.mjs, and old.sh, a script at mode 100644 (as a script from Windows
# lands). Most tests stage a file in the index only (git update-index --cacheinfo), so a path that a file system cannot
# hold, such as 0:foo, is staged too. Git for Windows refuses a path with a colon or a newline, so those two tests run
# only on other systems, such as the workflow's Linux. The tests of private words lay out a throwaway planning folder:
# a copy of the planning folder's scripts/private-check, the throwaway repository in it, and a worktree of that
# repository. Their list of words is made up: PRIVATE_WORDS names it, except for the commit in the worktree, which
# goes through Git and reads the throwaway planning folder's own list. In a checkout with no planning folder around it
# (the workflow's), a stand-in takes the place of private-check (scripts/private-check.stand-in.py), and a line "REAL
# ONLY" names each case that needs the real one. A shell with no python skips the tests of private words. Some tests
# commit through Git, with a folder of hooks that holds this pre-commit alone, and run the fix that the hook prints.
# Some run the hook in the UTF-8 locale of a Mac's terminal, with a binary file and a Markdown file with a byte that is
# no UTF-8 (abscls-mlo5). Some call it as pre-push does (--pushed). One compares the block of the markers and the exec
# bit with planning's pre-commit, when the planning folder is around. The last test reads this repository's own index:
# each script of it has its exec bit, or the hook refuses its next edit.
# The job "test (long)" of .github/workflows/tests.yml runs this file, so a branch's run has it before the merge.

hook=$(pwd)/.githooks/pre-commit
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
failed=0
nl='
'
long=$(printf '%030d' 0 | sed 's/0/word /g')  # 150 characters with spaces: a line that can wrap
script="#!/bin/sh${nl}echo hi$nl"
case $(uname -s) in MINGW* | MSYS* | CYGWIN*) windows=1 ;; *) windows= ;; esac
hooks=$dir/hooks  # this pre-commit alone, for the commits that go through Git
mkdir "$hooks"
cp "$hook" "$hooks/pre-commit"
chmod +x "$hooks/pre-commit"
# A gzip's bytes (a .gz fixture: tr warned on them), and a Markdown file with bytes that are no UTF-8.
printf '\037\213\010\000\000\000\000\000\002\377\253\342\002\000\376\200\303\277\000\000' > "$dir/gzip"
printf 'short\n\351 not utf-8 \200\377\n' > "$dir/bytes"

base=$dir/base
repo=$dir/repo
git init -q --template= "$base"  # no sample hooks, nor a global templateDir's
git -C "$base" config user.email t@t
git -C "$base" config user.name t
mkdir "$base/scripts"
cp scripts/doc-widths.mjs "$base/scripts/"
printf '#!/bin/sh\necho old\n' > "$base/old.sh"  # printf sets no exec bit, so git add stages old.sh at 100644
git -C "$base" add old.sh scripts/doc-widths.mjs
git -C "$base" commit -q -m base --no-verify

# fresh: a copy of the base repository, for one test.
fresh() {
	rm -rf "$repo"
	cp -R "$base" "$repo"
}

# g <git arguments>: git in the throwaway repository.
g() { git -C "$repo" "$@"; }

# stage <mode> <path> <content>: the path in the index at that mode, with that content, and no file on disk. When Git
# refuses the path, the tests fail.
stage() {
	printf '%s' "$3" > "$dir/content"
	stage_file "$1" "$2" "$dir/content"
}

# stage_file <mode> <path> <file>: as stage, with the bytes of a file (a NUL too, which a shell variable cannot hold).
stage_file() {
	blob=$(g hash-object -w --no-filters -- "$3")
	g update-index --add --cacheinfo "$1,$blob,$2" || { echo "FAIL  git cannot stage $2"; failed=1; }
}

# write <path> <content>: the file on disk, in the throwaway repository, staged with git add (at mode 100644, as Git
# for Windows stages a new file, and printf sets no exec bit).
write() {
	printf '%s' "$2" > "$repo/$1"
	g --literal-pathspecs add -- "$1"
}

# commit [<locale>]: runs the hook at the throwaway repository's root, as Git runs it before a commit, in that locale
# when one is given (en_US.UTF-8: a Mac's terminal, where tr and awk warned, abscls-us46.112.173). It leaves its exit
# status in $status and its messages in $dir/out.
commit() {
	(cd "$repo" && ${1:+env LC_ALL=$1 LANG=$1} sh "$hook") > "$dir/out" 2>&1
	status=$?
}

# git_commit <folder> [<locale>]: a commit through Git in that folder, with the hooks of $hooks, in that locale when
# one is given. It leaves its exit status in $status and what it printed in $dir/out (Git sends the hook's stdout to
# stderr).
git_commit() {
	${2:+env LC_ALL=$2 LANG=$2} git -C "$1" -c core.hooksPath="$hooks" commit -q -m "A commit" > "$dir/out" 2>&1
	status=$?
}

# check <name> <test> [<argument> ...]: PASS when the test holds. A FAIL gives why, then the hook's messages.
check() {
	name=$1
	shift
	if "$@"; then
		printf "PASS  %s\n" "$name"
	else
		printf "FAIL  %s: %s (exit %s)\n" "$name" "$why" "$status"
		sed 's/^/      /' "$dir/out"
		failed=1
	fi
}

# The tests: each returns 0 when it holds, or sets $why and returns 1.
exits() { [ "$status" -eq "$1" ] || { why="expected exit $1"; return 1; }; }
has() { grep -qF -- "$1" "$dir/out" || { why="no \"$1\" in the output"; return 1; }; }
lacks() { ! grep -qF -- "$1" "$dir/out" || { why="\"$1\" in the output"; return 1; }; }
quiet() { [ ! -s "$dir/out" ] || { why="the output is not empty"; return 1; }; }
hides() { ! grep -qiF -- "$1" "$dir/out" || { why="the output holds the word"; return 1; }; }
# real_only <name>: whether the real private-check is here. With the stand-in, the case would test the stand-in itself,
# so it is left out, with a line that names it.
real_only() { [ -n "$source" ] || { echo "REAL ONLY  $1 (left out with the stand-in for private-check)"; return 1; }; }
# changes_type <path>: the index holds one change, a type change of that path.
changes_type() {
	got=$(g diff --cached --name-status)
	[ "$got" = "T	$1" ] || { why="git gives \"$got\""; return 1; }
}
# reports "<path> ...": the scripts that the hook names, in order, each followed by a space.
reports() {
	got=$(grep "starts with #!" "$dir/out" | cut -d ' ' -f2 | tr '\n' ' ')
	[ "$got" = "$1" ] || { why="it names \"$got\""; return 1; }
}
# fix_works <folder> <path>: a commit through Git in that folder is refused for the staged script at that path. The fix
# that the message gives, run there, prints nothing and gives the script its exec bit, and the next commit passes and
# prints nothing.
fix_works() {
	git_commit "$1"
	exits 1 || return 1
	case $(cat "$dir/out") in  # the whole output, not each line: a path can hold a newline
	*"pre-commit: $2 starts with #! and its mode is 100644: "*) ;;
	*) why="no message that names \"$2\""; return 1 ;;
	esac
	# The fix: the text after "and its mode is 100644: " up to the line of the last message, newlines in it too.
	fix=$(awk 'f && /^pre-commit: give each script/ { exit } f { print; next }
		{ i = index($0, " and its mode is 100644: ") } i { f = 1; print substr($0, i + 25) }' "$dir/out")
	(cd "$1" && sh -c "$fix") > "$dir/fix" 2>&1 || { why="the fix failed: $fix: $(cat "$dir/fix")"; return 1; }
	[ ! -s "$dir/fix" ] || { why="the fix printed: $(cat "$dir/fix")"; return 1; }
	mode=$(g --literal-pathspecs ls-files -s -- "$2" | cut -d ' ' -f1)
	[ "$mode" = 100755 ] || { why="after the fix ($fix), the mode is $mode"; return 1; }
	git_commit "$1"
	exits 0 && quiet
}

fresh
printf '%s' "$script" > "$repo/new.sh"  # on disk too: the fix reads it there
g add -- new.sh  # at 100644, as Git for Windows stages every new file
commit
check "a new script at mode 100644 is refused" exits 1
check "  it names the fix" has "new.sh starts with #! and its mode is 100644: git update-index --chmod=+x -- 'new.sh'"
check "  it says what to do" has "pre-commit: give each script its exec bit (the command above), and commit again"
g update-index --chmod=+x -- new.sh
commit
check "  after the fix, it passes" exits 0
check "  after the fix, it prints nothing" quiet

# A check whose awk or git failed found nothing, and the commit is refused (abscls-3yt3.97). $dir/broken holds an awk
# that fails, and $dir/no-diff a git whose diff fails.
mkdir "$dir/broken" "$dir/no-diff"
printf '#!/bin/sh\nexit 2\n' > "$dir/broken/awk"
printf '#!/bin/sh\nfor a; do [ "$a" != diff ] || exit 128; done\nexec "%s" "$@"\n' "$(command -v git)" > "$dir/no-diff/git"
chmod +x "$dir/broken/awk" "$dir/no-diff/git"
unrun="did not run to its end (a git or awk failed"
for fault in broken no-diff; do
	fresh
	stage 100755 new.sh "$script"
	(PATH=$dir/$fault:$PATH; commit; exit "$status")  # the subshell's exit carries $status out
	status=$?
	check "a commit whose check of the exec bits could not run is refused ($fault)" exits 1
	check "  it says so" has "pre-commit: the check of the exec bits $unrun"
done

fresh
stage 100755 new.sh "$script"
commit
check "a new script at mode 100755 passes" exits 0
check "  it prints nothing" quiet

fresh
stage 100644 new.py "# not #!${nl}print(1)$nl"
stage 100644 blank.sh "$nl#!/bin/sh$nl"
commit
check "a file with no #! at its first byte, at mode 100644, passes" exits 0

fresh
stage 100644 old.sh "#!/bin/sh${nl}echo edited$nl"
commit
check "an edit of a script at mode 100644 is refused" exits 1
check "  it names the script" has "old.sh starts with #!"

fresh
g update-index --chmod=+x -- old.sh
g commit -q -m x --no-verify
g update-index --chmod=-x -- old.sh
commit
check "a script that loses its exec bit (a mode change only) is refused" exits 1
check "  it names the script" has "old.sh starts with #!"

fresh
g rm -q --cached old.sh
commit
check "a deleted script passes" exits 0

fresh
stage 100644 "a b.sh" "$script"
commit
check "a path with a space is checked" exits 1
check "  its fix quotes the path" has "git update-index --chmod=+x -- 'a b.sh'"

fresh
stage 120000 link "#!/bin/sh"
commit
check "a link passes, though its target starts with #!" exits 0

fresh
stage 120000 link old.sh
g commit -q -m link --no-verify
g rm -q --cached link
stage 100644 link "$script"
commit
check "a script that replaces a link (a type change) is refused" exits 1
check "  it names the script" has "link starts with #!"

fresh
g mv old.sh renamed.sh
commit
check "a renamed script at mode 100644 is checked as a new file" exits 1
check "  it names the new path" has "renamed.sh starts with #!"
check "  it does not name the old path" lacks "'old.sh'"

fresh
g update-index --chmod=+x -- old.sh
g commit -q -m x --no-verify
g mv old.sh renamed.sh
commit
check "a renamed script at mode 100755 passes" exits 0

if [ -n "$windows" ]; then
	echo "SKIP  a path with a newline: Git for Windows refuses it"
else
	fresh
	stage 100644 "a${nl}b.txt" "text$nl"
	stage 100644 z.sh "$script"
	commit
	check "a path with a newline breaks the check of no other path" exits 1
	check "  it names the other path" has "z.sh starts with #!"
	check "  it does not name the path with the newline" lacks "b.txt"
fi

fresh
stage 100644 -x.sh "$script"
commit
check "a path that looks like an option is checked" exits 1
check "  its fix reads it as a path" has "git update-index --chmod=+x -- '-x.sh'"

if [ -n "$windows" ]; then
	echo "SKIP  a path that looks like a stage: Git for Windows refuses 0:foo"
else
	fresh
	stage 100644 foo "plain$nl"
	stage 100644 0:foo "$script"
	commit
	check "a path that looks like a stage is checked" exits 1
	check "  0:foo is read as a path, not as stage 0 of foo" has "0:foo starts with #!"
fi

fresh
write "it's a 'b'.sh" "$script"
check "the printed fix of a path with an apostrophe works" fix_works "$repo" "it's a 'b'.sh"

fresh
mkdir -p "$repo/a b/c"
write new.sh "$script"
check "the printed fix works from a subfolder, for a script above it" fix_works "$repo/a b/c" new.sh
write "a b/c/in.sh" "$script"
check "  and for a script in it" fix_works "$repo/a b/c" "a b/c/in.sh"

if [ -n "$windows" ]; then
	echo "SKIP  paths with a colon, a newline, a tab or a backslash: Git for Windows refuses them"
else
	for name in ":0 x.sh" "a${nl}b.sh" "a	b.sh" 'a\tb.sh' " a.sh"; do
		fresh
		write "$name" "$script"
		check "the printed fix of the path \"$name\" works" fix_works "$repo" "$name"
	done
fi

# One git cat-file gives every staged file's bytes in one stream: no file's bytes may hide the script after it.
fresh
stage_file 100644 a.gz "$dir/gzip"
stage 100644 b.txt ""
stage 100644 c.txt "no newline at the end"
printf '\351\226\203\350\272\253\r\n\n\nblob 3\n#!\n' > "$dir/d"
stage_file 100644 d.txt "$dir/d"
printf '\000#!\000\n\377\376\n' > "$dir/e"
stage_file 100644 e.bin "$dir/e"
stage 100644 f.sh "#!"
stage 100644 g.txt "blob 2${nl}#!/bin/sh$nl"
cjk=$(printf '\351\226\203.sh')
stage 100644 "$cjk" "$script"
commit
check "the files before a script do not hide it" exits 1
check "  it names the two scripts and no other file" reports "f.sh $cjk "

# gits: how many times git started in one run of the hook (a git show for each file took 16 s for 40 files on
# Windows: abscls-us46.112.355).
gits() {
	rm -f "$dir/trace"
	(cd "$repo" && GIT_TRACE="$dir/trace" sh "$hook") > /dev/null 2>&1
	grep -c "trace: built-in: git " "$dir/trace"
}
fresh
stage 100644 0.txt "0$nl"
one=$(gits)
for i in 1 2 3 4; do stage 100644 "$i.txt" "$i$nl"; done
five=$(gits)
why="git started $one times for one file and $five for five"
status=0  # the line FAIL gives $status
: > "$dir/out"
check "the check starts no git for each file" [ "$one" = "$five" ]

# The width check runs in node, after the exec bit check. A shell with no node skips it, as the hook does.
if command -v node > /dev/null 2>&1; then
	fresh
	stage 100644 new.md "# Title$nl$nl$long$nl"
	commit
	check "a long line in a staged Markdown file is refused" exits 1
	check "  it names the line" has "new.md:3: 150 characters (at most 120)"

	fresh
	stage 100644 new.ts "const a = 1;$nl// $long$nl"
	commit
	check "a long comment line in a staged code file is refused" exits 1
	check "  it names the line" has "new.ts:2: 153 characters (at most 120) in a comment"

	fresh
	stage 100644 new.ts "const a = '$long';$nl"
	commit
	check "a long line of code passes" exits 0

	fresh
	stage 100644 new.sh "$script"
	stage 100644 new.md "# Title$nl$nl$long$nl"
	commit
	check "a script and a long line are both reported" exits 1
	check "  it names the script" has "new.sh starts with #!"
	check "  it names the long line" has "new.md:3: 150 characters"
else
	echo "SKIP  the width check: no node"
fi

# A binary file and a Markdown file with bytes that are no UTF-8, at mode 100644, in a Mac's UTF-8 locale: tr warned on
# the first, and awk stopped at the second, so that its check did not read the next files (abscls-us46.112.173). The
# hook runs under LC_ALL=C.
fresh
stage_file 100644 fixture.json.gz "$dir/gzip"
stage_file 100644 bytes.md "$dir/bytes"
commit en_US.UTF-8
check "a binary file and a Markdown file with no UTF-8 pass in a UTF-8 locale" exits 0
check "  nothing is printed" quiet
git_commit "$repo" en_US.UTF-8
check "  a commit of them through Git passes too" exits 0
check "  and prints nothing" quiet
g show --name-only --format= HEAD > "$dir/out"
check "  the commit holds the binary file" has fixture.json.gz

fresh
stage_file 100644 a.json.gz "$dir/gzip"
stage_file 100644 b.md "$dir/bytes"
stage 100644 z.sh "$script"
stage 100644 z.md "# Title$nl$nl$long$nl"
commit en_US.UTF-8
check "after them, the checks of the next files still run" exits 1
check "  the check of the exec bit" has "z.sh starts with #!"
if command -v node > /dev/null 2>&1; then
	check "  the width check" has "z.md:3: 150 characters"
fi

# The conflict markers (abscls-r21do). Each is put together here, so that this file's own commit adds none.
seven() { printf "$1$1$1$1$1$1$1"; }
ours=$(seven '<') base_mark=$(seven '|') theirs=$(seven '>') middle=$(seven '=')
for mark in "$ours HEAD" "$ours" "$base_mark parent" "$theirs abc123" "$theirs"; do
	fresh
	stage 100644 notes.txt "one$nl$mark${nl}two$nl"
	commit
	check "a line with a conflict marker is refused: $mark" exits 1
	check "  it names the line" has "pre-commit: notes.txt:2 is a conflict marker: $mark"
	check "  it says what to do" has "pre-commit: resolve each conflict and take its markers out"
done

fresh
stage 100644 code.ts "a$nl$ours HEAD${nl}b$nl$middle${nl}c$nl$theirs other$nl"
commit
check "a whole conflict in a code file is refused" exits 1
check "  it names the middle line too" has "pre-commit: code.ts:4 is a conflict marker: $middle"

fresh
stage 100644 notes.md "A heading$nl$middle$nl${nl}| a |$nl"
stage 100644 table.txt "$base_mark$nl"
commit
check "a heading's underline and a row of empty cells pass" exits 0
check "  they print nothing" quiet

fresh
stage 100644 notes.md "A marker, shown:$nl$nl    $ours HEAD$nl$nl\`$theirs abc\`$nl"
stage 100644 longer.txt "$ours<<<$nl${theirs}x$nl"
commit
check "an indented or quoted marker and a longer line pass" exits 0

fresh
printf 'one\n%s HEAD\n' "$ours" > "$repo/kept.txt"
g add kept.txt
g -c user.email=t@t -c user.name=t commit -q --no-verify -m kept
printf 'one\n%s HEAD\nmore\n' "$ours" > "$repo/kept.txt"
g add kept.txt
commit
check "a marker that the file held before stops no one" exits 0

fresh
stage 100755 new.sh "$script"
(PATH=$dir/no-diff:$PATH; commit; exit "$status")
status=$?
check "a commit whose check of the conflict markers could not run is refused" exits 1
check "  it says so" has "pre-commit: the check of the conflict markers $unrun"

# pre-commit --pushed, the call of pre-push (abscls-k8h0s): 3 for no marker, 4 for a refusal, and no look at the staged
# files. scripts/pre-push.test.sh has the pushes.
# pushed <argument> ...: runs the hook with --pushed and those arguments, as commit does.
pushed() {
	(cd "$repo" && sh "$hook" --pushed "$@") > "$dir/out" 2>&1
	status=$?
}
fresh
stage 100644 notes.txt "one$nl"
g commit -q --no-verify -m clean
stage 100644 notes.txt "one$nl$ours HEAD$nl"
stage 100644 staged.sh "$script"
pushed "" log -c --root --format='commit %h' HEAD
check "--pushed ends with 3 for commits with no marker, whatever is staged" exits 3
check "  it prints nothing" quiet
g rm -q --cached staged.sh
g commit -q --no-verify -m "with a marker"
marked=$(g rev-parse --short HEAD)
pushed "" log -c --root --format='commit %h' HEAD
check "--pushed ends with 4 for a commit with a marker" exits 4
check "  it names the commit, the file and the line" has \
	"pre-push: $marked notes.txt:2 is a conflict marker: $ours HEAD"
pushed HEAD diff HEAD~ HEAD
check "--pushed ends with 4 for a marker in the change between two commits" exits 4
check "  it names the commit, the file and the line" has \
	"pre-push: $marked notes.txt:2 is a conflict marker: $ours HEAD"
check "  it names the commit that touches the line" has "pre-push: $marked adds or takes out such a line: with a marker"
(PATH=$dir/no-diff:$PATH; pushed HEAD diff HEAD~ HEAD; exit "$status")
status=$?
check "--pushed ends with 4 where its git fails" exits 4
check "  it says so" has "pre-push: the check of the conflict markers $unrun"

# The check of private words. The source of private-check: the planning folder around this repository's main
# checkout, as the hook finds it.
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
	mkdir -p "$dir/org/scripts"
	git init -q --template= "$dir/org"  # a repository, as the planning folder is
	if [ -n "$source" ]; then
		cp "$scripts/private-check" "$scripts/places.py" "$dir/org/scripts/"
	else
		cp scripts/private-check.stand-in.py "$dir/org/scripts/private-check"
	fi
	printf 'hostbox\n' > "$dir/words"
	export PRIVATE_WORDS="$dir/words"
	repo=$dir/org/repo

	fresh
	stage 100644 notes.txt "fine${nl}ssh to HostBox now$nl"
	commit
	check "an added line with a listed word is refused" exits 1
	check "  it names the line" has "private-check: notes.txt:2 holds a private word: ssh to <private> now"
	check "  it hides the word" hides hostbox

	fresh
	stage 100644 hostbox.md "fine$nl"
	commit
	check "a new path with a listed word is refused" exits 1
	check "  it names the path" has "private-check: <private>.md holds a private word: <private>.md"
	check "  it hides the word" hides hostbox

	# A pure rename and an empty new file add no line, and their diff has no +++ line: the path comes from
	# --name-only.
	fresh
	printf 'fine\n' > "$repo/notes.txt"
	g add -- notes.txt
	g commit -q -m notes --no-verify
	g mv -- notes.txt hostbox.txt
	commit
	check "a pure rename to a path with a listed word is refused" exits 1
	check "  it names the path" has "private-check: <private>.txt holds a private word: <private>.txt"
	check "  it hides the word" hides hostbox

	fresh
	stage 100644 hostbox.txt ""
	commit
	check "an empty new file with a listed word in its path is refused" exits 1
	check "  it names the path" has "private-check: <private>.txt holds a private word: <private>.txt"
	check "  it hides the word" hides hostbox

	# --name-only gives each path that the commit changes too: an old path stops each edit of its file, as an old line
	# does not.
	fresh
	stage 100644 hostbox.txt "fine$nl"
	g commit -q -m old --no-verify
	stage 100644 hostbox.txt "fine, edited$nl"
	commit
	check "an edit of a file whose path holds a listed word is refused" exits 1
	check "  it names the path" has "private-check: <private>.txt holds a private word: <private>.txt"

	fresh
	stage_file 100644 a.json.gz "$dir/gzip"
	stage_file 100644 b.md "$dir/bytes"
	stage 100644 z.txt "ssh to hostbox$nl"
	commit en_US.UTF-8
	check "after a binary file and a Markdown file with no UTF-8, a listed word is refused" exits 1
	check "  it names the line" has "private-check: z.txt:1 holds a private word: ssh to <private>"

	if real_only "a listed word inside a longer name passes"; then
		fresh
		stage 100644 notes.txt "the hostboxes$nl"
		commit
		check "a listed word inside a longer name passes" exits 0
	fi

	fresh
	stage 100644 old.txt "an old hostbox line${nl}short$nl"
	g commit -q -m old --no-verify
	stage 100644 old.txt "an old hostbox line${nl}short, edited$nl"
	commit
	check "an old line with a listed word stops no edit of the file" exits 0
	check "  it prints nothing" quiet

	# A type change (T): git gives the old content as a deletion and the new content as a new file (abscls-l5pf).
	fresh
	stage 120000 link old.sh
	g commit -q -m link --no-verify
	stage 100644 link "fine${nl}ssh to hostbox$nl"
	check "a link that becomes a file is a type change" changes_type link
	commit
	check "a link that becomes a file with a listed word is refused" exits 1
	check "  it names the line" has "private-check: link:2 holds a private word: ssh to <private>"
	check "  it hides the word" hides hostbox
	stage 100644 link "fine$nl"
	commit
	check "a link that becomes a file with no listed word passes" exits 0
	check "  it prints nothing" quiet

	fresh
	stage 120000 old.sh ../hostbox/notes  # a link's content is its target, with no newline at its end
	check "a file that becomes a link is a type change" changes_type old.sh
	commit
	check "a file that becomes a link to a target with a listed word is refused" exits 1
	check "  it names the line" has "private-check: old.sh:1 holds a private word: ../<private>/notes"
	check "  it hides the word" hides hostbox
	stage 120000 old.sh ../notes
	commit
	check "a file that becomes a link to a target with no listed word passes" exits 0
	check "  it prints nothing" quiet

	fresh
	stage 100644 hostbox.txt "fine$nl"
	g commit -q -m old --no-verify
	stage 120000 hostbox.txt notes
	commit
	check "a type change of a file whose path holds a listed word is refused" exits 1
	check "  it names the path" has "private-check: <private>.txt holds a private word: <private>.txt"

	# A commit in a worktree goes through Git, as a worker's does: Git exports GIT_DIR to the hook there. The list is
	# the throwaway planning folder's own .machine/private-words, with no PRIVATE_WORDS, as on a real machine.
	fresh
	g worktree add -q -b wt "$dir/org/wt"
	printf 'ssh to hostbox\n' > "$dir/org/wt/notes.txt"
	git -C "$dir/org/wt" add -- notes.txt
	mkdir -p "$dir/org/.machine"
	cp "$dir/words" "$dir/org/.machine/private-words"
	(unset PRIVATE_WORDS; git_commit "$dir/org/wt"; exit "$status")  # the subshell's exit carries $status out
	status=$?
	check "a commit in a worktree with a listed word is refused" exits 1
	check "  it names the line" has "private-check: notes.txt:1 holds a private word: ssh to <private>"
	if real_only "a commit in a worktree: it finds the list"; then
		check "  it finds the list" lacks "the check is off"
	fi

	for fault in broken no-diff; do
		fresh
		stage 100644 notes.txt "ssh to hostbox$nl"
		(PATH=$dir/$fault:$PATH; commit; exit "$status")
		status=$?
		check "a commit whose check of private words could not run is refused ($fault)" exits 1
		check "  it says so" has "pre-commit: the check of private words did not run (a git or awk failed"
	done

	PRIVATE_WORDS=$dir/no-such-list
	fresh
	stage 100644 notes.txt "ssh to hostbox$nl"
	commit
	check "a machine with no list passes" exits 0
	check "  it says that the check is off" has "the check is off"
	PRIVATE_WORDS=$dir/words

	printf 'raise SystemExit("private-check stopped")\n' > "$dir/org/scripts/private-check"
	fresh
	stage 100644 notes.txt "fine$nl"
	commit
	check "a commit whose private-check failed is refused" exits 1
	check "  it shows the check's own words" has "private-check stopped"

	rm "$dir/org/scripts/private-check"
	fresh
	stage 100644 notes.txt "ssh to hostbox$nl"
	commit
	check "a clone with no planning folder around it passes" exits 0
	check "  it prints nothing" quiet
	g worktree add -q -b wt2 "$dir/org/wt2"
	printf 'ssh to hostbox\n' > "$dir/org/wt2/notes.txt"
	git -C "$dir/org/wt2" add -- notes.txt
	git_commit "$dir/org/wt2"
	check "  and so does a commit in its worktree" exits 0
	check "  it prints nothing" quiet
fi

# The text from "export LC_ALL=C" to the exec bit's message, the walk of the markers in it, is the same as in planning's
# pre-commit (the hook's header says why): planning's is the one beside the private-check found above.
planning=${source%/scripts/private-check}/.githooks/pre-commit
if [ -z "$source" ] || [ ! -f "$planning" ]; then
	echo "SKIP  the block of the markers and the exec bit: no planning folder around this checkout"
else
	block() { sed -n '/^export LC_ALL=C/,/echo "pre-commit: give each script/p' "$1"; }
	block "$hook" > "$dir/ours"
	block "$planning" > "$dir/theirs"
	{ [ -s "$dir/ours" ] || echo "no block in $hook"; diff "$dir/ours" "$dir/theirs"; } > "$dir/out" 2>&1
	status=0
	check "the block of the markers and the exec bit is the text of planning's pre-commit" quiet
fi

# This repository's index: each file that starts with #! has mode 100755. git grep reads the staged content of every
# file, binary too (-a), and gives each match as its path, its line's number and the match (-o), each one followed by a
# NUL (-z: a path with no quotes). A match on line 1 is a #! first. Then git ls-files gives the mode of each such file.
{
	git grep --cached -a -n -o -z -e '^#!' -- . | tr '\0' '\n' |
		awk 'NR % 3 == 1 { path = $0 } NR % 3 == 2 && $0 == "1" { print path }' > "$dir/scripts"
	git ls-files -s -z | tr '\0' '\n' | awk '
		FILENAME == ARGV[1] { script[$0] = 1; next }
		{
			path = substr($0, index($0, "\t") + 1)  # "mode sha stage", a tab, the path
			if ((path in script) && $1 != "100755")
				printf "%s has mode %s: git update-index --chmod=+x -- \047%s\047\n", path, $1, path
		}' "$dir/scripts" -
} > "$dir/out" 2>&1  # an error of git is in the output too, and fails the test
status=0  # the line FAIL gives $status, and no hook ran here
check "each script of this repository has its exec bit" quiet

exit $failed
