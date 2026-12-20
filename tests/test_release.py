import hashlib
import json
from pathlib import Path
import unittest

from factorlab.data import load_dataset
from factorlab.extraction import load_document


ROOT = Path(__file__).resolve().parents[1]


def read(name):
    return json.loads((ROOT/name).read_text(encoding="utf-8"))


class PublishedEvidenceTests(unittest.TestCase):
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
