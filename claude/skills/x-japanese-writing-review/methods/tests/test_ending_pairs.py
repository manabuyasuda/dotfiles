import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


CHECK = Path(__file__).resolve().parents[2] / "scripts/review-draft.mjs"


class EndingPairsTest(unittest.TestCase):
    def check(self, original, draft, *args, parser=sys.executable):
        with tempfile.TemporaryDirectory() as folder:
            before, after = (Path(folder) / name for name in ("original.md", "draft.md"))
            before.write_text(original, encoding="utf-8")
            after.write_text(draft, encoding="utf-8")
            return subprocess.run(
                ["node", str(CHECK), str(before), str(after), *args, "--ending-parser", parser],
                capture_output=True, text=True,
            )

    def test_unchanged_repetition_and_new_repetition_are_both_reported(self):
        original = "# 手順\n\n最初です。次です。\n\n最後です。\n"
        draft = original + "もう一文です。\n"
        result = json.loads(self.check(original, draft).stdout)["endingPairs"]
        self.assertEqual([[(s["line"], s["column"]) for s in p] for p in result["original"]],
                         [[(3, 1), (3, 6)]])
        self.assertEqual([[(s["line"], s["column"]) for s in p] for p in result["draft"]],
                         [[(3, 1), (3, 6)], [(5, 1), (6, 1)]])

    def test_markdown_containers_and_quoted_examples(self):
        text = ("- 一つ目です。\n- 同じ項目です。\n  続く文です。\n\n"
                "> 引用です。引用です。\n\n~~~md\n例です。例です。\n~~~\n\n"
                "    例です。例です。\n\n`例です。例です。`\n\n"
                "「引用です。\n\n継続です。例です。\n\n終わりです。」\n\n"
                "一文です。別の段落になります。\n\n独立です。\n")
        pairs = json.loads(self.check(text, text).stdout)["endingPairs"]["draft"]
        self.assertEqual([[s["text"] for s in p] for p in pairs], [["同じ項目です。", "続く文です。"]])

    def test_scoped_edits_shift_only_the_draft_range(self):
        original = "範囲外です。\n元の文です。\n\n末尾です。\n次です。\n"
        draft = original.replace("元の文です。", "修正稿です。\n追加文です。")
        result = json.loads(self.check(original, draft, "--lines", "2-2").stdout)
        self.assertEqual(result["range"], [2, 3])
        self.assertEqual(result["endingPairs"]["original"], [])
        self.assertEqual([[s["line"] for s in p] for p in result["endingPairs"]["draft"]], [[2, 3]])

    def test_optional_parser_failure_preserves_scope_and_term_checks(self):
        source = "保持\n最初です。次です。\n"
        result = json.loads(self.check(source, source, "--lines", "2-2", parser="/missing/python").stdout)
        self.assertIsNone(result["endingPairs"])
        self.assertTrue(result["endingError"])
        self.assertEqual(result["range"], [2, 2])
        self.assertEqual(result["reducedTerms"], [])
        self.assertNotEqual(self.check(source, source.replace("保持", "変更"), "--lines", "2-2",
                                       parser="/missing/python").returncode, 0)


if __name__ == "__main__":
    unittest.main()
