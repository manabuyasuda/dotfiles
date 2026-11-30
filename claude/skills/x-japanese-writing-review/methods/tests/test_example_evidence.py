import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


CHECK = Path(__file__).resolve().parents[2] / "scripts/example-evidence.py"


class ExampleEvidenceTest(unittest.TestCase):
    def verify(self, hints, decisions):
        source = "番号票に補足情報を記入できます。たとえば、撮影日を記入できます。"
        with tempfile.TemporaryDirectory() as directory:
            original, candidates, records = (Path(directory) / name for name in ("original.md", "hints.json", "records.json"))
            original.write_text(source, encoding="utf-8")
            candidates.write_text(json.dumps(hints), encoding="utf-8")
            records.write_text(json.dumps(decisions), encoding="utf-8")
            return subprocess.run([sys.executable, str(CHECK), str(original), str(candidates), str(records)],
                                  capture_output=True, text=True)

    def test_only_a_candidate_array_can_report_zero_checks(self):
        self.assertNotEqual(self.verify({}, {}).returncode, 0)
        self.assertEqual(json.loads(self.verify([], {}).stdout), {"checked": 0})

    def test_unchanged_example_requires_a_decision_and_a_verbatim_source_quote(self):
        marker = {"surface": "たとえば", "line": 1, "column": 17, "context": "たとえば、撮影日を記入できます。"}
        row = {"relation": "example", "quote": "補足情報を記入できます", "reason": "撮影日は補足情報の一例"}
        self.assertNotEqual(self.verify([marker], {}).returncode, 0)
        self.assertNotEqual(self.verify([marker], {"1.17": {**row, "quote": "住所を記入します"}}).returncode, 0)
        self.assertEqual(json.loads(self.verify([marker], {"1.17": row}).stdout), {"checked": 1})


if __name__ == "__main__":
    unittest.main()
