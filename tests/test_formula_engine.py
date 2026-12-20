import unittest

import numpy as np
import pandas as pd

from factorlab.formula import Formula, FormulaError


class FormulaEngineTests(unittest.TestCase):
    def setUp(self):
        self.panel = pd.DataFrame({
            "date": pd.to_datetime(["2024-01-01", "2024-01-01", "2024-01-02", "2024-01-02", "2024-01-03", "2024-01-03"]),
            "asset": ["A", "B", "A", "B", "A", "B"],
            "close": [10.0, 100.0, 20.0, 50.0, 30.0, 25.0],
            "volume": [1.0, 0.0, 2.0, 0.0, 3.0, 0.0],
        })

    def test_lags_do_not_cross_assets_and_generated_code_matches(self):
        formula = Formula("pct_change(close, 1)")
        expected = [np.nan, np.nan, 1.0, -0.5, 0.5, -0.5]
        np.testing.assert_allclose(formula.evaluate(self.panel), expected, equal_nan=True)
        np.testing.assert_allclose(formula.execute_generated(self.panel), expected, equal_nan=True)
        self.assertIn("def calc(ctx)", formula.generate_code())

    def test_rolling_windows_require_complete_history(self):
        actual = Formula("rolling_mean(close, 2)").evaluate(self.panel)
        np.testing.assert_allclose(actual, [np.nan, np.nan, 15, 75, 25, 37.5], equal_nan=True)

    def test_ranks_use_same_date_cross_section(self):
        formula = Formula("rank(close)")
        expected = [0.5, 1.0, 0.5, 1.0, 1.0, 0.5]
        np.testing.assert_allclose(formula.evaluate(self.panel), expected)
        np.testing.assert_allclose(formula.execute_generated(self.panel), expected)

    def test_future_lookups_and_python_execution_are_rejected(self):
        for expression in ["lag(close, -1)", "close.shift(-1)", "__import__('os')", "rolling_mean(close, 999999)", "1e400", "close ** 9999", "rolling_mean(-1,2) + close", "lag(1+1,2)"]:
            with self.subTest(expression=expression), self.assertRaises(FormulaError):
                Formula(expression)

    def test_zero_denominators_are_missing_values(self):
        actual = Formula("close / volume").evaluate(self.panel)
        np.testing.assert_allclose(actual, [10, np.nan, 10, np.nan, 10, np.nan], equal_nan=True)

    def test_undefined_intermediate_values_stay_missing_after_nested_operations(self):
        panel = pd.DataFrame({"date": pd.to_datetime(["2024-01-01"] * 3), "asset": ["A", "B", "C"],
                              "close": [10., 20., 30.], "open_interest": [0., 10., 10.]})
        for expression, expected in [("rank(close/open_interest)", [np.nan, .5, 1.]),
                                     ("1/(close/open_interest)", [np.nan, .5, 1/3])]:
            with self.subTest(expression=expression):
                formula = Formula(expression)
                np.testing.assert_allclose(formula.evaluate(panel), expected, equal_nan=True)
                np.testing.assert_allclose(formula.execute_generated(panel), expected, equal_nan=True)

    def test_whitespace_does_not_hide_duplicates(self):
        self.assertEqual(Formula("close / volume").signature, Formula("close/volume").signature)


if __name__ == "__main__":
    unittest.main()
