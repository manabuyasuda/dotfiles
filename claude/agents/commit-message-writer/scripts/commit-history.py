#!/usr/bin/env python3
"""Return style hints and up to five examples from one short Git log."""
import argparse
import re
import subprocess


def subjects():
    log = subprocess.run(
        ["git", "log", "-20", "--no-show-signature", "--format=%ct%x09%P%x09%s"],
        capture_output=True, encoding="utf-8", errors="replace",
    )
    if log.returncode:
        # A branch without commits has no HEAD yet. Keep other Git errors visible.
        ref = subprocess.run(["git", "symbolic-ref", "-q", "HEAD"], capture_output=True, text=True)
        if ref.returncode == 0 and subprocess.run(
            ["git", "show-ref", "--verify", "--quiet", ref.stdout.strip()]
        ).returncode == 1:
            return []
        raise SystemExit(log.stderr.strip())
    return [line.split("\t", 2) for line in log.stdout.split("\n") if line]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--related", action="append", default=[], help="literal word in a subject")
    words = [word.casefold() for word in parser.parse_args().related if word]
    rows = subjects()
    if not rows:
        print("count=0 language=ja")
        return

    # Absence of Japanese characters does not establish that a language is English.
    japanese = any(re.search(r"[ぁ-ヿ一-鿿]", title) for _, _, title in rows)
    print(f"count={len(rows)} language={'ja' if japanese else 'check'} since={rows[0][0]}")
    titles = list(dict.fromkeys(
        title for _, parents, title in rows if title and len(parents.split()) < 2
    ))
    types = set()
    for title in titles:
        match = re.match(r"([a-zA-Z][\w-]*)(?:\([^)]+\))?!?:\s", title)
        if match:
            types.add(match[1])
    if types:
        print("types=" + ",".join(sorted(types)))

    related = [title for title in titles[3:] if any(w in title.casefold() for w in words)]
    for title in list(dict.fromkeys(titles[:3] + related + titles[3:]))[:5]:
        print("- " + title)


if __name__ == "__main__":
    main()
