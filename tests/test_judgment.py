import copy
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "factor_judge", ROOT / "skills/factor-effectiveness-judgment/scripts/judge.py"
)
judge = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(judge)


def judgment_input():
    scope = {
        "factor_type": "time_series",
        "asset_class": "future",
        "frequency": "daily",
        "forecast_horizon": "1d",
    }
    return {
        "task_id": "regression-fixture-not-market-evidence",
        "validation_results": [{
            "candidate_factor_id": "F001",
            "platform_status": "success",
            "validation_job_id": "fixture-job",
            "validation_run_id": "fixture-run",
            "metric_definition_version": "fixture-v1",
            "platform_response_ref": "fixture://response",
            "platform_response_sha256": "a" * 64,
            "sample_count": 200,
            "coverage": 0.95,
            "metrics": {"time_series_ic": 0.06},
            "scope": scope,
        }],
        "threshold_policies": [{
            "threshold_policy_id": "fixture-policy",
            "threshold_policy_version": "fixture-v1",
            "scope": copy.deepcopy(scope),
            "minimum_sample_count": 100,
            "minimum_coverage": 0.8,
            "required_metrics": ["time_series_ic"],
            "rules": [{
                "metric": "time_series_ic",
                "operator": ">=",
                "threshold": 0.03,
                "use_absolute_value": False,
            }],
        }],
    }


class JudgmentTests(unittest.TestCase):
    def status(self, data):
        return judge.determine_final_status(data, "F001")[0]

    def test_complete_finite_measurements_use_configured_threshold(self):
        data = judgment_input()
        self.assertEqual(self.status(data), "valid")
        data["validation_results"][0]["metrics"]["time_series_ic"] = 0.01
        self.assertEqual(self.status(data), "invalid")

    def test_missing_or_ambiguous_policy_never_approves(self):
        data = judgment_input()
        data["threshold_policies"] *= 2
        self.assertEqual(self.status(data), "pending_confirmation")
        data["threshold_policies"] = []
        self.assertEqual(self.status(data), "pending_confirmation")

    def test_empty_rules_cannot_prove_effectiveness(self):
        data = judgment_input()
        data["threshold_policies"][0]["rules"] = []
        self.assertEqual(self.status(data), "pending_confirmation")

    def test_unversioned_or_malformed_policy_needs_confirmation(self):
        for field, value in [
            ("threshold_policy_version", ""),
            ("rules", [{"metric": "time_series_ic", "operator": "typo", "threshold": 0}]),
            ("rules", [{"metric": "time_series_ic", "operator": ">=", "threshold": True}]),
            ("minimum_coverage", 1.5),
        ]:
            with self.subTest(field=field, value=value):
                data = judgment_input()
                data["threshold_policies"][0][field] = value
                self.assertEqual(self.status(data), "pending_confirmation")

    def test_invalid_measurements_need_data_and_do_not_crash_batch(self):
        for value in [float("inf"), float("-inf"), float("nan"), True, "0.06", {}, []]:
            with self.subTest(value=value):
                data = judgment_input()
                data["validation_results"][0]["metrics"]["time_series_ic"] = value
                self.assertEqual(self.status(data), "pending_data")

    def test_invalid_sample_information_never_approves(self):
        for field, value in [
            ("sample_count", float("inf")), ("sample_count", True),
            ("sample_count", 100.5), ("sample_count", "200"),
            ("coverage", float("nan")), ("coverage", 1.5), ("coverage", "0.95"),
        ]:
            with self.subTest(field=field, value=value):
                data = judgment_input()
                data["validation_results"][0][field] = value
                self.assertEqual(self.status(data), "pending_data")

    def test_absent_metric_container_needs_data(self):
        data = judgment_input()
        data["validation_results"][0]["metrics"] = None
        self.assertEqual(self.status(data), "pending_data")

    def test_overflowing_input_number_produces_standard_json_diagnostic(self):
        data = judgment_input()
        encoded = json.dumps(data).replace('"time_series_ic": 0.06', '"time_series_ic": 1e400')
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "input.json"
            path.write_text(encoded, encoding="utf-8")
            completed = subprocess.run(
                [sys.executable, "-X", "utf8", str(SPEC.origin), "--input", str(path)],
                capture_output=True, text=True, encoding="utf-8", env=dict(os.environ, PYTHONUTF8="1"),
            )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        def reject_constant(value):
            raise AssertionError("Non-standard JSON constant: " + value)
        output = json.loads(completed.stdout, parse_constant=reject_constant)
        self.assertEqual(output["results"][0]["final_status"], "pending_data")


if __name__ == "__main__":
    unittest.main()
