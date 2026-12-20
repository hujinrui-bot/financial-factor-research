import json
from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from factorlab.data import generate_dataset
from factorlab.pipeline import run_pipeline
from factorlab.validation import ValidationConfig


class PipelineTests(unittest.TestCase):
    def test_distinct_runs_preserve_old_referenced_artifacts(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            first_data, next_data, output = root / "first", root / "next", root / "result"
            generate_dataset(first_data, seed=7, days=140, assets=10)
            generate_dataset(next_data, seed=8, days=140, assets=10)
            config = ValidationConfig(minimum_dates=10, bootstrap_samples=20)
            first = run_pipeline(first_data / "demo_report.md", first_data, output, config=config)
            first_row = next(row for row in first["factors"] if row.get("metrics_path"))
            path = output / first_row["metrics_path"]
            original = path.read_bytes()
            second = run_pipeline(next_data / "demo_report.md", next_data, output, config=config)
            self.assertNotEqual(first["run_id"], second["run_id"])
            self.assertEqual(path.read_bytes(), original)

    def test_model_quote_presence_does_not_verify_invented_definitions(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            generate_dataset(root / "data", days=140, assets=10)
            report = root / "source.md"
            report.write_text("仅含合成数据说明，没有因子定义。", encoding="utf-8")
            candidate = {"name": "凭空解释", "expression": "pct_change(close,20)", "logic": "模型推测", "direction": 1,
                         "evidence": {"line": 1, "quote": "仅含合成数据说明，没有因子定义。"}}
            with patch("factorlab.pipeline.extract_model", return_value=[candidate]):
                result = run_pipeline(report, root / "data", root / "result", extractor="model")
            self.assertEqual(result["factors"][0]["status"], "pending_confirmation")
            package = json.loads((root / "result/effective_factors.json").read_text(encoding="utf-8"))
            self.assertEqual(package["factors"], [])

    def test_repeated_model_candidates_cannot_overwrite_original_factor(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            generate_dataset(root / "data", days=140, assets=10)
            candidate = {"name": "重复响应", "expression": "close", "logic": "验证重复模型响应", "direction": 1,
                         "evidence": {"line": 1, "quote": "合成数据"}}
            with patch("factorlab.pipeline.extract_model", return_value=[candidate, candidate.copy()]):
                result = run_pipeline(root / "data/demo_report.md", root / "data", root / "result", extractor="model")
            self.assertEqual(len({row["candidate_id"] for row in result["factors"]}), 2)
            with closing(sqlite3.connect(root / "result/factors.sqlite")) as connection:
                self.assertEqual(connection.execute("SELECT count(*) FROM factors").fetchone()[0], 2)

    def test_full_synthetic_workflow_preserves_failures_and_is_idempotent(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            data = root / "data"
            output = root / "result"
            generate_dataset(data, seed=7, days=140, assets=10)
            config = ValidationConfig(minimum_dates=10, bootstrap_samples=20)
            first = run_pipeline(data / "demo_report.md", data, output, config=config)
            second = run_pipeline(data / "demo_report.md", data, output, config=config)
            self.assertEqual(first["run_id"], second["run_id"])
            self.assertEqual(first["evidence_mode"], "synthetic")
            self.assertEqual(len(first["factors"]), 11)
            states = {row["name"]: row["status"] for row in first["factors"]}
            self.assertEqual(states["诊断：负滞后"], "invalid")
            self.assertEqual(states["诊断：未知字段"], "pending_data")
            self.assertEqual(states["诊断：重复表达式"], "duplicate")
            self.assertEqual(states["诊断：常数"], "invalid")
            with closing(sqlite3.connect(output / "factors.sqlite")) as connection:
                self.assertEqual(connection.execute("SELECT count(*) FROM factors").fetchone()[0], 11)
            self.assertTrue((output / "report.html").is_file())
            self.assertIn("合成数据", (output / "report.md").read_text(encoding="utf-8"))
            result = json.loads((output / "result.json").read_text(encoding="utf-8"))
            self.assertTrue(all(row["evidence_mode"] == "synthetic" for row in result["factors"]))

    def test_empty_extraction_does_not_claim_a_completed_research_run(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            generate_dataset(root, days=140, assets=10)
            report = root / "empty.md"
            report.write_text("没有因子表格", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "未抽取"):
                run_pipeline(report, root, root / "result")


if __name__ == "__main__":
    unittest.main()
