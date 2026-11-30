"""Review original example markers, including ones left unchanged in the draft."""
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("original", type=Path)
parser.add_argument("hints", type=Path)
parser.add_argument("decisions", type=Path, nargs="?")
args = parser.parse_args()
source = args.original.read_text(encoding="utf-8")
hints = json.loads(args.hints.read_text(encoding="utf-8"))
if not isinstance(hints, list):
    parser.exit(1, "原文の接続候補JSONには抽出した配列を指定してください\n")
markers = {"たとえば", "例えば", "例を挙げると"}
items = {f"{h['line']}.{h['column']}": h['context'] for h in hints if h['surface'] in markers}
if args.decisions is None:
    print(json.dumps(items, ensure_ascii=False))
else:
    decisions = json.loads(args.decisions.read_text(encoding="utf-8"))
    if not isinstance(decisions, dict) or set(decisions) != set(items):
        parser.exit(1, "すべての原文候補に判定が必要です\n")
    for key, row in decisions.items():
        if row['relation'] not in ('example', 'other', 'unclear') or not row['reason'].strip():
            parser.exit(1, f"{key}: 関係と理由が必要です\n")
        if not row['quote'].strip() or row['quote'] not in source:
            parser.exit(1, f"{key}: 根拠として原文の該当箇所を引用してください\n")
    print(json.dumps({"checked": len(items)}))
