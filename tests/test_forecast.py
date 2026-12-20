"""Regression tests for causal splits, actual learning and daily scoring."""

import tempfile
import unittest

import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits

from factorlab.data import generate_dataset, load_dataset
from factorlab.forecast import (
    FEATURES, INITIALIZATIONS, prepare, fit_models, forward_mlp, score, summarize,
)


def panel_for_tests():
    with tempfile.TemporaryDirectory() as folder:
        generate_dataset(folder, seed=1701, days=160, assets=12)
        return load_dataset(folder)[0]


class TemporalDesignTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.panel = panel_for_tests()

    def test_date_boundaries_precede_feature_deletion(self):
        parts = prepare(self.panel)
        self.assertEqual(len(FEATURES), 7)
        self.assertEqual([len(parts[k]) for k in ("train", "validation", "test")],
                         [71 * 12, 27 * 12, 27 * 12])
        dates = self.panel.date.unique()
        self.assertEqual(parts["train"].date.min(), dates[20])
        self.assertEqual(parts["train"].target_end.max(), dates[95])
        self.assertEqual(parts["validation"].date.min(), dates[96])
        self.assertEqual(parts["validation"].target_end.max(), dates[127])
        self.assertEqual(parts["test"].date.min(), dates[128])
        self.assertEqual(parts["test"].target_end.max(), dates[159])
        row = parts["test"].iloc[0]
        history = self.panel[self.panel.asset == row.asset].reset_index(drop=True)
        self.assertAlmostEqual(row.target_return, history.close[133] / history.close[128] - 1)
        self.assertAlmostEqual(row["二十日动量"], history.close[128] / history.close[108] - 1)

    def test_changing_future_prices_does_not_change_development_data(self):
        altered = self.panel.copy()
        altered.loc[altered.date >= altered.date.unique()[128], "close"] *= 10
        parts, other = prepare(self.panel), prepare(altered)
        for name in ("train", "validation"):
            pd.testing.assert_frame_equal(parts[name], other[name])
        self.assertFalse(parts["test"]["二十日动量"].equals(other["test"]["二十日动量"]))

    def test_insufficient_dates_and_unpublished_data_are_not_filled(self):
        no_fundamentals = self.panel.copy()
        no_fundamentals["net_income"] = np.nan
        with self.assertRaisesRegex(ValueError, "train"):
            prepare(no_fundamentals)
        with self.assertRaises(ValueError):
            prepare(self.panel.iloc[:120])
        future = self.panel.copy()
        future.loc[0, "financial_published_at"] = future.date.max()
        with self.assertRaisesRegex(ValueError, "披露"):
            prepare(future)


class ScoringTests(unittest.TestCase):
    def test_ic_is_equal_weighted_by_date_not_a_pooled_correlation(self):
        target = pd.DataFrame({"date": [1]*8 + [2]*12, "target_return": np.arange(20.)})
        pred = np.r_[np.arange(8.), np.arange(19., 7., -1)]
        result = score(target, pred)
        self.assertEqual(result["ic_dates"], 2)
        self.assertAlmostEqual(result["ic"], 0)
        self.assertAlmostEqual(result["rank_ic"], 0)
        self.assertAlmostEqual(result["rmse"], np.sqrt(np.mean((pred - np.arange(20))**2)))
        self.assertAlmostEqual(result["mae"], np.mean(np.abs(pred - np.arange(20))))
        for vector in (np.zeros(20), np.full(20, 0.37)):
            constant = score(target, vector)
            self.assertIsNone(constant["ic"])
            self.assertIsNone(constant["rank_ic"])
            self.assertEqual(constant["ic_dates"], 0)
        with self.assertRaises(ValueError):
            score(target, np.full(20, np.nan))

    def test_only_eligible_dates_and_average_ties(self):
        target = pd.DataFrame({"date": [1]*8 + [2]*7, "target_return": np.arange(15.)})
        pred = np.arange(15.) // 2
        result = score(target, pred)
        self.assertEqual(result["ic_dates"], 1)
        self.assertAlmostEqual(result["rank_ic"], np.corrcoef(pred[:8], np.arange(8))[0, 1])

    def test_difference_is_paired_and_initializations_are_not_extra_panels(self):
        def scores(error):
            return dict(rmse=error, mae=error, ic=0.05, rank_ic=0.1, ic_dates=12)
        batches = []
        for value in (1, 2, 3):
            row = dict(zero=dict(scores(value), ic=None, rank_ic=None, ic_dates=0),
                       ridge=scores(value + 2), tree=scores(value + 1))
            for i, seed in enumerate(INITIALIZATIONS):
                row[f"mlp_{seed}"] = scores(value + i)
            batches.append(row)
        result = summarize(batches)
        self.assertAlmostEqual(result["models"]["mlp"]["rmse"]["mean"], 3)
        self.assertAlmostEqual(result["models"]["mlp"]["rmse"]["sd"], 1)
        self.assertEqual(result["models"]["mlp"]["ic"]["n"], 3)
        self.assertEqual(result["models"]["zero"]["ic"]["n"], 0)
        diff = result["paired"]["ridge"]["rmse"]
        self.assertEqual(diff["wins"], 3)
        self.assertEqual(diff["ci95"], [-1., -1.])
        self.assertIsNone(result["paired"]["zero"]["ic"]["mean"])
        self.assertIsNone(summarize(batches[:1])["paired"]["tree"]["rmse"]["ci95"])


class TrainingTests(unittest.TestCase):
    def test_validation_only_selection_and_replay_of_actual_weights(self):
        data = prepare(panel_for_tests())
        train, validation = data["train"], data["validation"].copy()
        validation.loc[:, list(FEATURES)] += 0.1
        with threadpool_limits(limits=1):
            fitted = fit_models(train, validation)
            pred = fitted.predict(validation)
        np.testing.assert_allclose(fitted.scaling["x_mean"], train[list(FEATURES)].mean())
        self.assertAlmostEqual(fitted.scaling["y_mean"], train.target_return.mean())
        self.assertEqual(set(pred), {"zero", "ridge", "tree", "mlp_11", "mlp_29", "mlp_47"})
        self.assertEqual(np.count_nonzero(pred["zero"]), 0)
        for name, trace in fitted.history.items():
            best = min(trace["trials"], key=lambda r: r["validation_rmse"])
            self.assertEqual(best["parameter"], trace["selected"])
            self.assertAlmostEqual(best["validation_rmse"], score(validation, pred[name])["rmse"])
            if name.startswith("mlp"):
                self.assertTrue(9 <= len(trace["trials"]) <= 60)
                self.assertGreater(np.std(pred[name]), 0)
                replay = forward_mlp(validation, fitted.scaling, fitted.weights(name))
                np.testing.assert_allclose(pred[name], replay, atol=1e-12)
        self.assertFalse(np.allclose(pred["mlp_11"], pred["mlp_47"]))

    def test_learns_a_known_nonlinearity_not_a_constant_or_linear_stub(self):
        # Positive control only. These known targets never enter the research archive.
        rng = np.random.default_rng(735)
        frame = pd.DataFrame(rng.normal(size=(2400, 7)), columns=list(FEATURES))
        frame["target_return"] = (np.abs(frame.iloc[:, 0]) - 0.8) * 0.02
        with threadpool_limits(limits=1):
            fitted = fit_models(frame.iloc[:1600], frame.iloc[1600:2000])
            predictions = fitted.predict(frame.iloc[2000:])
        y = frame["target_return"].to_numpy()[2000:]
        for key in ("mlp_11", "mlp_29", "mlp_47", "tree"):
            self.assertLess(np.mean((predictions[key] - y)**2),
                            np.mean((predictions["ridge"] - y)**2) * 0.4)
