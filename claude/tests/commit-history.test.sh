#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
script="$root/claude/agents/commit-message-writer/scripts/commit-history.py"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
git init -q
git config user.name Test
git config user.email test@example.org
git config core.hooksPath /dev/null
add_subject() { git commit --allow-empty -qm "$1"; }
history_sample() { "$script" "$@" > sample; }
check_size() { test "$(grep -c '^- ' sample)" = "$1"; }

history_sample
check_size 0
grep -q '^count=0 language=ja$' sample
add_subject 'docs(core): 手順を追加する'
add_subject 'fix(core): update TableView'
history_sample
check_size 2
grep -q '^count=2 language=ja' sample
add_subject 'test(core): cover tableview'
add_subject 'fix(core): fix row'
add_subject 'fix(core): fix column'
history_sample
check_size 5
for i in {6..20}; do add_subject "feat(core): add feature $i"; done
history_sample --related TableView
check_size 5
grep -q "^count=20 language=ja since=$(git log -1 --format=%ct)$" sample
grep -q 'types=.*docs' sample
grep -q 'add feature 20$' sample
grep -q 'add feature 18$' sample
grep -q 'update TableView$' sample
grep -q 'cover tableview$' sample
if grep -q '手順' sample; then exit 1; fi

add_subject 'feat(core): add feature 21'
history_sample
check_size 5
grep -q '^count=20 language=check' sample
grep -q 'add feature 17$' sample
# A real merge is excluded from the examples, even with a custom subject.
git checkout -qb other
add_subject 'fix(core): fix something'
git checkout -q -
git merge -q --no-ff other -m 'merge branches'
history_sample
check_size 5
if grep -q 'merge branches' sample; then exit 1; fi
add_subject 'feat(core): add feature 21'
history_sample --related '.*'
check_size 5
test "$(grep -c 'add feature 21$' sample)" = 1
