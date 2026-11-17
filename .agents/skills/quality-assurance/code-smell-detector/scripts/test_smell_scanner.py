from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

import smell_scanner  # type: ignore


class SmellScannerTests(unittest.TestCase):
    def test_collect_file_metrics_counts_functions_and_long_lines(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            sample = Path(tmpdir) / "sample.py"
            sample.write_text(
                "def alpha():\n"
                "    return 1\n\n"
                "def beta(a, b, c, d, e):\n"
                "    return a + b + c + d + e\n",
                encoding="utf-8",
            )

            metrics = smell_scanner.collect_file_metrics(sample)

            self.assertEqual(metrics["path"], str(sample).replace("\\", "/"))
            self.assertEqual(metrics["line_count"], 5)
            self.assertEqual(metrics["function_like_count"], 2)
            self.assertEqual(metrics["max_parameter_count"], 5)
            self.assertGreaterEqual(metrics["long_line_count"], 1)


if __name__ == "__main__":
    unittest.main()
