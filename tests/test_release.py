import hashlib
import json
from pathlib import Path
import unittest

import numpy as np
import pandas as pd

from factorlab.data import load_dataset
from factorlab.extraction import load_document


ROOT = Path(__file__).resolve().parents[1]


def read(name):
    return json.loads((ROOT/name).read_text(encoding="utf-8"))


class PublishedEvidenceTests(unittest.TestCase):
    def test_training_records_are_complete_and_not_reused_single_factor_samples(self):
        study = read("examples/forecast/study.json")
        self.assertEqual(study["design"], "paired")
        self.assertEqual(study["evidence_mode"], "synthetic")
        runs = study["runs"]
        self.assertEqual([r["data"]["seed"] for r in runs], list(range(2100, 2120)))
        self.assertEqual([r["external"]["seed"] for r in runs], list(range(3100, 3120)))
        self.assertEqual(len({r[k]["sha256"]["market.csv"] for r in runs for k in ("data", "external")}), 40)
        for run in runs:
            for key in ("data", "external"):
                self.assertEqual(run[key]["counts"]["market_rows"], 10080)
                self.assertEqual(run[key]["counts"]["financial_rows"], 240)
            split = run["splits"]
            self.assertLess(split["train"]["last_label"], split["validation"]["first_signal"])
            self.assertLess(split["validation"]["last_label"], split["test"]["first_signal"])
            for name in ("mlp_11", "mlp_29", "mlp_47"):
                trace = run["history"][name]
                best = min(trace["trials"], key=lambda t: t["validation_rmse"])
                self.assertEqual(trace["selected"], best["parameter"])
                self.assertEqual(len(trace["trials"]), min(60, 8 + trace["selected"]))

    def test_published_weights_predictions_and_interactive_summary_agree(self):
        from factorlab.ablation import compare
        from factorlab.forecast_study import _compare
        delta = compare(ROOT / "examples/forecast", ROOT / "examples/forecast_control")
        _compare(delta, read("examples/forecast/ablation.json"), "ablation")
        review = (ROOT / "docs/index.html").read_text(encoding="utf-8")
        obj, _ = json.JSONDecoder().raw_decode(review.split("window.researchArchive=", 1)[1])
        self.assertEqual(obj["forecast"], read("examples/forecast/study.json"))
        self.assertEqual(obj["ablation"], read("examples/forecast/ablation.json"))
        archive_page = (ROOT / "docs/evidence.html").read_text(encoding="utf-8")
        self.assertIn('id="forecast"', archive_page)
        archived, _ = json.JSONDecoder().raw_decode(archive_page.split("window.researchArchive=", 1)[1])
        self.assertEqual(archived["forecast"], obj["forecast"])

    def test_separate_recalculation_of_the_main_comparison(self):
        frame = pd.read_csv(ROOT / "examples/forecast/predictions.csv.gz")
        view = frame[frame["sample"] == "temporal"]
        models = ["ridge", "mlp_11", "mlp_29", "mlp_47"]
        residuals = view[models].sub(view["target_return"], axis=0)
        rmse = np.sqrt(residuals.pow(2).groupby(view.pair).mean())
        diff = rmse[models[1:]].mean(axis=1) - rmse.ridge
        study = read("examples/forecast/study.json")
        primary = study["summary"]["temporal"]["paired"]["ridge"]["rmse"]
        self.assertEqual(len(diff), 20)
        self.assertEqual(len(frame), 75840)
        self.assertAlmostEqual(primary["mean"], diff.mean())
        self.assertEqual(primary["wins"], int((diff < 0).sum()))
        self.assertAlmostEqual(primary["mean"], 0.0004941163068555305)

    def test_public_excerpt_and_original_cells_agree(self):
        case = read("examples/annual_case/audit.json")
        published = load_document(ROOT/"web/templates/annual.html")["statements"]
        self.assertEqual(published, case["merged"])
        self.assertEqual(len(case["sources"]), 2)
        self.assertEqual(len(case["overlap"]), 9)
        self.assertTrue(all(r["consistent"] for r in case["overlap"]))
        amounts = {}
        for item in case["sources"]:
            self.assertEqual(len(item["statements"]["facts"]), 15)
            for fact in item["statements"]["facts"]:
                key = fact["field"], fact["year"]
                self.assertEqual(amounts.setdefault(key, fact["value"]),fact["value"])
        self.assertEqual(len(amounts), 21)
        self.assertEqual(amounts, {(f["field"], f["year"]): f["value"] for f in published["facts"]})
        self.assertEqual(sum(value is not None for row in published["ratios"]
                             for value in row["annual_values"].values()),18)

    def test_original_panel_and_repeated_study_agree(self):
        folder = ROOT/"examples/classified_demo"
        panel, metadata = load_dataset(folder/"dataset")
        self.assertEqual(len(panel), 10080)
        self.assertEqual(metadata["counts"]["financial_rows"],240)
        result = read("examples/classified_demo/result.json")
        self.assertEqual(len(result["factors"]),11)
        self.assertEqual(result["evidence_mode"],"synthetic")
        batches = read("examples/robustness/replications.json")["runs"]
        self.assertEqual([row["seed"] for row in batches],[42,*range(100,120)])
        for batch in batches:
            self.assertEqual(len(batch["factors"]),7)
            self.assertEqual(batch["counts"],metadata["counts"])
        for recorded, repeated in zip(result["factors"][:7],batches[0]["factors"],strict=True):
            self.assertEqual(recorded["name"],repeated["name"])
            self.assertEqual(recorded["status"],repeated["status"])
            self.assertAlmostEqual(recorded["validation"]["splits"]["test"]["ic_mean"],repeated["observed"])
            for key in ("code_path","values_path","metrics_path"):
                self.assertTrue((folder/recorded[key]).is_file(),key)
            self.assertEqual(hashlib.sha256((folder/recorded["code_path"]).read_bytes()).hexdigest(),
                             recorded["code_sha256"])
