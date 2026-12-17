"""Read project conversations. A literal search includes adjacent turns in the same session."""
import argparse
import datetime
import hashlib
import heapq
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys


def timestamp(value):
    if isinstance(value, (int, float)):
        return value / 1000 if value > 1e11 else value
    if isinstance(value, str):
        try:
            return datetime.datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
        except ValueError:
            pass
    return None


def record(data):
    try:
        value = json.loads(data)
        return value if isinstance(value, dict) else {}
    except (ValueError, TypeError):
        return {}


def json_messages(path, source, cwd):
    with path.open("rb") as stream:
        if source == "codex":
            meta = record(stream.readline())
            payload = meta.get("payload")
            if meta.get("type") != "session_meta" or not isinstance(payload, dict) or payload.get("cwd") != cwd:
                return
        for line in stream:
            if source == "codex":
                if b'"session_meta"' not in line and b'"message"' not in line:
                    continue
                row = record(line)
                if row.get("type") == "session_meta":
                    break
                msg = row.get("payload") or {}
                if row.get("type") != "response_item" or not isinstance(msg, dict) or msg.get("type") != "message":
                    continue
                role = msg.get("role")
            else:
                row = record(line)
                role = row.get("type")
                msg = row.get("message") or {}
            if role not in ("user", "assistant") or not isinstance(msg, dict):
                continue
            content = msg.get("content")
            if isinstance(content, list):
                content = "\n".join(
                    block["text"] for block in content
                    if isinstance(block, dict) and isinstance(block.get("text"), str)
                    and block.get("type", "text") in ("text", "input_text", "output_text")
                )
            if not isinstance(content, str) or not content.strip():
                continue
            if content.startswith(("<environment_context>", "<system-reminder>", "<turn_aborted>")) or content == "<context>":
                continue
            yield timestamp(row.get("timestamp")), role, content


def cursor_messages(path):
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=1)
    try:
        for (data,) in db.execute("SELECT data FROM blobs ORDER BY rowid"):
            msg = record(data)
            role = msg.get("role")
            if role not in ("user", "assistant") or not isinstance(msg.get("content"), list):
                continue
            for block in msg["content"]:
                if not isinstance(block, dict) or not isinstance(block.get("text"), str):
                    continue
                text = block["text"]
                if role == "user":
                    text = text.partition("<user_query>")[2].partition("</user_query>")[0]
                elif block.get("type") != "text":
                    continue
                if text:
                    yield timestamp(msg.get("timestamp")), role, text
                    break
    finally:
        db.close()


def matches(source, root, pattern, args):
    for path in sorted(root.rglob(pattern)):
        try:
            mtime = path.stat().st_mtime
            if mtime < args.since:
                continue
            rows = cursor_messages(path) if source == "cursor" else json_messages(path, source, args.cwd)
            # Without a message timestamp the file mtime is the only available bound.
            turns = (row for row in rows if row[0] is None or row[0] >= args.since)
            previous = None
            current = next(turns, None)
            index = 0
            while current:
                following = next(turns, None)
                when, _, text = current
                folded = text.casefold() if args.match else ""
                if not args.match or any(word in folded for word in args.match):
                    window = (previous, current, following) if args.match else (None, current, None)
                    yield when if when is not None else mtime, path, index, window
                previous, current = current, following
                index += 1
        except (OSError, sqlite3.Error) as exc:
            print(f"{source}: {path.name}: {exc}", file=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cwd")
    parser.add_argument("--since", type=int, default=0, help="inclusive Unix timestamp")
    parser.add_argument("--match", action="append", type=str.casefold,
                        help="literal text, ignoring case. Repeat for alternatives")
    parser.add_argument("--limit", type=int, help="most recent matches per source")
    args = parser.parse_args()
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be positive")
    if args.match and any(not word.strip() for word in args.match):
        parser.error("--match needs nonempty text")
    if not args.cwd:
        args.cwd = subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True).strip()
    home = Path.home()
    project = args.cwd.replace("/", "-").replace(".", "-")
    digest = hashlib.md5(args.cwd.encode()).hexdigest()
    sources = [
        ("claude", Path(os.getenv("CLAUDE_PROJECTS", home / ".claude/projects")) / project, "*.jsonl"),
        ("codex", Path(os.getenv("CODEX_HOME", home / ".codex")) / "sessions", "rollout-*.jsonl"),
        ("cursor", Path(os.getenv("CURSOR_CHATS", home / ".cursor/chats")) / digest, "store.db"),
    ]
    for source, root, pattern in sources:
        hits = matches(source, root, pattern, args)
        if args.limit:
            recent = heapq.nlargest(args.limit + 1, hits)
            if len(recent) > args.limit:
                print(f"{source}: showing latest {args.limit} matches", file=sys.stderr)
            hits = sorted(recent[:args.limit], key=lambda hit: (hit[1], hit[2]))
        # Collapse overlapping context windows, never join separate conversations.
        last_path, last_index = None, -1
        for _, path, index, window in hits:
            if args.match and (path != last_path or index - 1 > last_index + 1):
                print("---")
            for pos, turn in enumerate(window, index - 1):
                if turn and (path != last_path or pos > last_index):
                    print(f"{source} [{turn[1]}] {turn[2]}")
                    last_path, last_index = path, pos


if __name__ == "__main__":
    main()
