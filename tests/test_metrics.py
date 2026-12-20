import unittest

import numpy as np
import pandas as pd

from factorlab.validation import ValidationConfig, build_targets, split_targets, evaluate_factor


class ValidationTests(unittest.TestCase):
    def panel(self, days=60):
        rows = []
        for index, date in enumerate(pd.bdate_range("2024-01-01", periods=days)):
            for asset in range(4):
                rows.append({"date": date, "asset": str(asset), "close": 100 * (1 + (asset + 1) * .001) ** index})
        return pd.DataFrame(rows)

    def test_labels_are_purged_at_every_split_boundary(self):
        panel = self.panel(20)
        config = ValidationConfig(horizon=2, minimum_dates=1, minimum_assets=3)
        labeled = split_targets(build_targets(panel, 2), config)
        for _, group in labeled.groupby("split"):
            self.assertTrue((group["target_end"] <= group["split_end"]).all())
        train = labeled[labeled["split"] == "train"]
        self.assertEqual(train["date"].nunique(), 10)

    def test_direction_is_predeclared_and_changes_ic_sign(self):
        panel = self.panel()
        values = panel["asset"].astype(float)
        config = ValidationConfig(horizon=1, minimum_dates=2, minimum_assets=3)
        positive = evaluate_factor(panel, values, 1, config)
        negative = evaluate_factor(panel, values, -1, config)
        self.assertGreater(positive["splits"]["test"]["ic_mean"], .9)
        self.assertLess(negative["splits"]["test"]["ic_mean"], -.9)

    def test_constant_factor_is_not_approved(self):
        panel = self.panel()
        result = evaluate_factor(panel, pd.Series(1.0, index=panel.index), 1, ValidationConfig(minimum_assets=3))
        self.assertNotEqual(result["status"], "valid")
        self.assertEqual(result["splits"]["test"]["n_dates"], 0)

    def test_ic_is_invariant_to_small_factor_units(self):
        panel = self.panel()
        config = ValidationConfig(horizon=1, minimum_dates=2, minimum_assets=3)
        values = panel["asset"].astype(float)
        first = evaluate_factor(panel, values, 1, config)
        scaled = evaluate_factor(panel, values / 1e15, 1, config)
        self.assertEqual(first["splits"]["test"]["n_dates"], scaled["splits"]["test"]["n_dates"])
        self.assertAlmostEqual(first["splits"]["test"]["ic_mean"], scaled["splits"]["test"]["ic_mean"])

    def test_oversized_bootstrap_blocks_do_not_emit_false_precision(self):
        panel = self.panel()
        result = evaluate_factor(panel, panel["asset"].astype(float), 1,
                                 ValidationConfig(horizon=1, minimum_assets=3, block_length=79))
        self.assertEqual(result["splits"]["test"]["ic_mean_block_bootstrap_ci95"], [None, None])

    def test_invalid_configuration_is_rejected(self):
        for kwargs in [{"horizon": -1}, {"train_fraction": .9, "validation_fraction": .2}, {"minimum_coverage": 1.1}]:
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                ValidationConfig(**kwargs)


if __name__ == "__main__":
    unittest.main()
