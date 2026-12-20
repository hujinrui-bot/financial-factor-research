import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from copy import deepcopy

import numpy as np
import pandas as pd

from factorlab.data import generate_dataset
from factorlab.forecast_study import run_study, verify


class StudyTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def test_custom_data_is_not_reported_as_the_independent_study(self):
        data, output = self.root / "data", self.root / "study"
        manifest = generate_dataset(data, 913, days=165, assets=10)
        manifest["evidence_mode"] = "user_supplied_unverified"
        manifest.pop("seed")
        (data / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        study = run_study(output, data_dir=data)
        self.assertEqual(study["evidence_mode"], "user_supplied_unverified")
        self.assertEqual(study["design"], "single_panel")
        self.assertEqual(list(study["summary"]), ["temporal"])
        self.assertEqual(study["runs"][0]["data"]["sha256"], manifest["sha256"])
        self.assertNotIn(str(data), (output / "study.json").read_text(encoding="utf-8"))
        self.assertIsNone(study["summary"]["temporal"]["models"]["mlp"]["ic"]["sd"])
        self.assertEqual(verify(output)["networks"], 3)
        with self.assertRaises(FileExistsError):
            run_study(output, data_dir=data)

    def test_pair_archive_replays_every_prediction_and_rejects_tampering(self):
        output = self.root / "out"
        study = run_study(output, pairs=1, start=80)
        row = study["runs"][0]
        self.assertEqual(row["data"]["seed"], 2180)
        self.assertEqual(row["external"]["seed"], 3180)
        self.assertEqual([row["splits"][s]["rows"] for s in ("train", "validation", "test", "external")],
                         [5448, 1896, 1896, 1896])
        for side in ("temporal", "external"):
            self.assertEqual(row["scores"][side]["mlp_11"]["ic_dates"], 79)
            self.assertIsNone(row["scores"][side]["zero"]["ic"])
        checks = verify(output)
        self.assertEqual(checks["rows"], 3792)
        self.assertEqual(checks["networks"], 3)
        self.assertLess(checks["max_replay_error"], 1e-12)
        frame = pd.read_csv(output / "predictions.csv.gz")
        self.assertEqual(len(frame), checks["rows"])
        self.assertFalse(frame.duplicated(["pair", "sample", "date", "asset"]).any())
        self.assertTrue((frame["target_end"] > frame["date"]).all())
        self.assertTrue((frame["zero"] == 0).all())

        # A changed weight must fail even after updating the byte checksum.
        path = output / "weights.npz"
        with np.load(path, allow_pickle=False) as archive:
            arrays = dict(archive)
        arrays[next(k for k in arrays if k.endswith("_b2"))] += 0.2
        np.savez_compressed(path, **arrays)
        with self.assertRaisesRegex(ValueError, "SHA256"):
            verify(output)
        manifest = json.loads((output / "checksums.json").read_text(encoding="utf-8"))
        manifest[path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
        (output / "checksums.json").write_text(json.dumps(manifest), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "权重"):
            verify(output)

    def test_reject_invalid_study_sizes(self):
        for kwargs in (dict(pairs=0), dict(start=-1), dict(start=999, pairs=2),
                       dict(pairs=2, data_dir=self.root)):
            with self.assertRaises(ValueError):
                run_study(self.root / "invalid", **kwargs)

    def test_mask_changes_only_the_financial_inputs_and_requires_exact_pairing(self):
        from factorlab.ablation import compare, check_pairs
        full, control = self.root / "full", self.root / "control"
        source = run_study(full, pairs=1, start=81)
        masked = run_study(control, pairs=1, start=81, mask_financial=True)
        self.assertEqual(verify(control)["networks"], 3)
        self.assertEqual(masked["protocol"]["masked"], ["季度资产盈利率", "应计利润率", "权益资产比"])
        self.assertEqual(masked["runs"][0]["scaling"]["x_mean"][4:], [0.0]*3)
        left = pd.read_csv(full / "predictions.csv.gz")
        right = pd.read_csv(control / "predictions.csv.gz")
        self.assertFalse(np.array_equal(left.mlp_11, right.mlp_11))
        self.assertTrue((right[masked["protocol"]["masked"]] == 0).all().all())
        delta = compare(full, control)["temporal"]["mlp"]["rmse"]
        expected = (source["summary"]["temporal"]["models"]["mlp"]["rmse"]["mean"]
                    - masked["summary"]["temporal"]["models"]["mlp"]["rmse"]["mean"])
        self.assertAlmostEqual(delta["mean"], expected)
        self.assertIsNone(delta["ci95"])
        changed = deepcopy(masked)
        changed["runs"][0]["data"]["seed"] += 1
        with self.assertRaisesRegex(ValueError, "输入"):
            check_pairs(source, changed, left, right)
        right.loc[0, "target_return"] += 0.01
        with self.assertRaisesRegex(ValueError, "行"):
            check_pairs(source, masked, left, right)
        with self.assertRaisesRegex(ValueError, "遮蔽"):
            check_pairs(source, source, left, left)
