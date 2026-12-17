#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
script="$root/claude/agents/commit-message-writer/scripts/log-utterances.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export CODEX_HOME="$tmp/codex" CLAUDE_PROJECTS="$tmp/claude" CURSOR_CHATS="$tmp/cursor"
logs="$CODEX_HOME/sessions"
mkdir -p "$logs"

cat > "$logs/rollout-local.jsonl" <<'EOF'
{"type":"session_meta","payload":{"cwd":"/work"}}
{"type":"response_item","payload":{"type":"message","role":"developer","content":[{"text":"instructions"}]}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"text":"first"},{"text":"second"}]}}
{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"text":"<context>"}]}}
{"incomplete":
{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"text":"answer"}]}}
{"type":"session_meta","payload":{"cwd":"/elsewhere"}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"text":"unrelated"}]}}
EOF
sed 's|"/work"|"/elsewhere"|' "$logs/rollout-local.jsonl" > "$logs/rollout-other.jsonl"
cat > "$logs/rollout-old.jsonl" <<'EOF'
{"type":"session_meta","payload":{"cwd":"/work"}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"text":"older"}]}}
EOF
touch -t 202001010000 "$logs/rollout-old.jsonl"

# File order is unspecified. Check the order of the messages within each file.
printf 'codex [user] first\nsecond\ncodex [assistant] answer\n' > "$tmp/expected"
"$BASH" "$script" --cwd /work --since 1700000000 > "$tmp/actual"
diff -u "$tmp/expected" "$tmp/actual"

"$BASH" "$script" --cwd /work > "$tmp/all"
test "$(grep -Fxc 'codex [user] older' "$tmp/all")" = 1
grep -Fvx 'codex [user] older' "$tmp/all" > "$tmp/recent"
diff -u "$tmp/expected" "$tmp/recent"

# Claude Code and Cursor use project-specific paths.
cursor="$CURSOR_CHATS/$(printf '%s' /work | { md5 -q 2>/dev/null || md5sum | cut -d' ' -f1; })"
mkdir -p "$CLAUDE_PROJECTS/-work" "$cursor"
printf '%s\n' '{"type":"user","message":{"content":"request"}}' > "$CLAUDE_PROJECTS/-work/log.jsonl"
sqlite3 "$cursor/store.db" <<'SQL'
CREATE TABLE blobs(data TEXT);
INSERT INTO blobs VALUES
  ('invalid'),
  ('{"role":"user","content":[{"text":"<user_query>question</user_query>"}]}'),
  ('{"role":"assistant","content":[{"type":"tool_use"}]}'),
  ('{"role":"assistant","content":[{"type":"tool_use"},{"type":"text","text":"reply"}]}'),
  ('{"role":"assistant","content":[{"type":"text","text":"next"}]}');
SQL
{
  echo 'claude [user] request'
  cat "$tmp/expected"
  echo 'cursor [user] question'
  echo 'cursor [assistant] reply'
  echo 'cursor [assistant] next'
} > "$tmp/combined"
"$BASH" "$script" --cwd /work --since 1700000000 > "$tmp/actual"
diff -u "$tmp/combined" "$tmp/actual"

# Match literal component names and keep context within one session.
cat > "$logs/rollout-search.jsonl" <<'EOF'
{"type":"session_meta","payload":{"cwd":"/work"}}
{"timestamp":"2020-01-01T00:00:00Z","type":"response_item","payload":{"type":"message","role":"assistant","content":[{"text":"TableView expired"}]}}
{"timestamp":"2023-11-14T22:13:20Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"text":"boundary"}]}}
{"timestamp":"2025-01-01T00:00:01.000Z","type":"response_item","payload":{"type":"message","role":"assistant","content":[{"text":"<TableView> A or B?"}]}}
{"timestamp":"2025-01-01T00:00:02Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"text":"Aで"}]}}
{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"text":"unrelated reply"}]}}
EOF
cat >> "$CLAUDE_PROJECTS/-work/log.jsonl" <<'EOF'
{"type":"user","timestamp":"2020-01-01T00:00:00Z","message":{"content":"TableView expired"}}
{"type":"user","timestamp":"2024-01-01T00:00:00Z","message":{"content":"new topic"}}
{"type":"assistant","timestamp":"2025-01-01T00:00:00Z","message":{"content":[{"type":"text","text":"TableView default"}]}}
{"type":"user","message":{"content":"yes"}}
EOF
sqlite3 "$cursor/store.db" <<'SQL'
INSERT INTO blobs VALUES
 ('{"role":"user","timestamp":1600000000000,"content":[{"text":"<user_query>TableView expired</user_query>"}]}'),
 ('{"role":"user","content":[{"text":"<user_query>new topic</user_query>"}]}'),
 ('{"role":"assistant","timestamp":1750000000000,"content":[{"type":"text","text":"TableView option"}]}'),
 ('{"role":"user","content":[{"text":"<user_query>approved</user_query>"}]}');
SQL
search_logs() { "$BASH" "$script" --cwd /work "$@" > "$tmp/search"; }
search_logs --since 1700000000 --match tableview --limit 1
for phrase in 'boundary' '<TableView> A or B?' 'Aで' 'TableView default' 'yes' 'TableView option' 'approved'; do
  grep -Fq "$phrase" "$tmp/search"
done
if grep -Eq 'expired|unrelated|first|older' "$tmp/search"; then exit 1; fi
search_logs --match '.*'
test ! -s "$tmp/search"
search_logs --match TableView
test "$(grep -c expired "$tmp/search")" = 3
test "$(grep -c 'TableView option' "$tmp/search")" = 1
search_logs --match TableView --limit 1
if grep -q expired "$tmp/search"; then exit 1; fi

# Never borrow a reply from another file or a subsequent session.
search_logs --match answer
if grep -Eq 'older|unrelated|Aで' "$tmp/search"; then exit 1; fi
search_logs --match 'Aで'
grep -Fq '<TableView> A or B?' "$tmp/search"
if search_logs --limit 0 2>/dev/null; then exit 1; fi

# Alternatives use repeated flags, not a regular expression.
search_logs --match 'TableView' --match 'Aで' --match 'answer'
grep -Fq 'codex [assistant] answer' "$tmp/search"
test "$(grep -Fc '<TableView> A or B?' "$tmp/search")" = 1
test "$(grep -Fc 'codex [user] Aで' "$tmp/search")" = 1
if search_logs --match '' 2>/dev/null; then exit 1; fi
