import unittest
import numpy as np
from factorlab.robustness import family_permutation, run_one


class RobustnessTests(unittest.TestCase):
    def test_one_permutation_applies_to_whole_series_and_all_candidates(self):
        rng = np.random.default_rng(43)
        returns = rng.normal(size=(18, 12))
        factors = np.stack([returns, -returns, rng.normal(size=returns.shape)])
        result = family_permutation(factors, returns, seed=101, repetitions=199)
        self.assertAlmostEqual(result[0]["observed"], 1)
        self.assertAlmostEqual(result[1]["observed"], -1)
        self.assertEqual(result[0]["max_p"], 1/200)
        self.assertEqual(result[1]["max_p"], 1)
        self.assertEqual(result, family_permutation(factors, returns, seed=101, repetitions=199))
        for row in result:
            self.assertGreaterEqual(row["max_p"], row["raw_p"])

    def test_invalid_panels_do_not_default_to_zero(self):
        for bad in (np.full((1, 8, 9), np.nan), np.ones((2, 8, 9)), np.ones((3, 7, 9))):
            with self.assertRaises(ValueError):
                family_permutation(bad, np.ones((8,9)), seed=1, repetitions=99)

    def test_all_seven_candidates_match_original_engine(self):
        row = run_one(42, repetitions=99)
        self.assertEqual(row["counts"]["market_rows"], 10080)
        self.assertEqual(len(row["factors"]), 7)
        trend = next(item for item in row["factors"] if item["name"]=="二十日动量")
        self.assertEqual(trend["status"], "valid")
        self.assertAlmostEqual(trend["observed"], .0901, places=4)
        self.assertEqual(trend["n_dates"], 79)
