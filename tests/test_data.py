"""Behavioral tests for reproducible, point-in-time local data."""

import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
import pandas as pd
from pandas.testing import assert_frame_equal


FIELDS = (
    "revenue", "net_income", "total_assets", "book_equity", "operating_cash_flow"
)


def market_frame():
    return pd.DataFrame({
        "date": ["2024-04-09", "2024-04-10", "2024-04-11", "2024-07-15",
                 "2024-07-16", "2024-07-17", "2024-07-18"],
        "asset": ["A"] * 7,
        "close": [10.0] * 7,
        "volume": [100.0] * 7,
        "open_interest": [0.0] * 7,
    })


def financial_frame():
    return pd.DataFrame([
        {"asset": "A", "period_end": period, "published_at": release,
         "revenue": revenue, "net_income": 10.0, "total_assets": 1000.0,
         "book_equity": 400.0, "operating_cash_flow": 12.0}
        for period, release, revenue in [
            ("2023-12-31", "2024-04-10", 100.0),
            ("2023-12-31", "2024-04-11", 110.0),
            ("2024-03-31", "2024-07-15", 200.0),
            ("2023-12-31", "2024-07-16", 999.0),
            ("2024-03-31", "2024-07-17", 220.0),
        ]
    ])


class DataModuleTests(unittest.TestCase):
    def setUp(self):
        # Missing production code is an explicit RED failure, not an import error.
        self.assertIsNotNone(
            importlib.util.find_spec("factorlab.data"),
            "factorlab.data has not been implemented",
        )
        from factorlab import data
        self.data = data


class AlignmentTests(DataModuleTests):
    def test_release_boundary_and_latest_revision_without_backfill(self):
        market, financial = market_frame(), financial_frame()
        market_before, financial_before = market.copy(deep=True), financial.copy(deep=True)
        panel = self.data.align_financials(market, financial)
        self.assertTrue(pd.isna(panel.loc[0, "revenue"]))
        self.assertTrue(pd.isna(panel.loc[0, "financial_published_at"]))
        self.assertEqual(panel["revenue"].iloc[1:3].tolist(), [100.0, 110.0])
        self.assertEqual(panel.loc[1, "financial_published_at"], pd.Timestamp("2024-04-10"))
        self.assertEqual(panel.loc[1, "financial_period_end"], pd.Timestamp("2023-12-31"))
        self.assertTrue(pd.api.types.is_datetime64_any_dtype(panel["date"]))
        self.assertTrue(panel["open_interest"].eq(0).all())
        assert_frame_equal(market, market_before)
        assert_frame_equal(financial, financial_before)

    def test_old_period_restatement_cannot_replace_newer_period(self):
        panel = self.data.align_financials(market_frame(), financial_frame())
        self.assertEqual(panel["revenue"].iloc[3:].tolist(), [200.0, 200.0, 220.0, 220.0])
        self.assertEqual(panel.loc[4, "financial_published_at"], pd.Timestamp("2024-07-15"))
        self.assertTrue(panel["financial_period_end"].iloc[3:].eq(pd.Timestamp("2024-03-31")).all())

    def test_unsorted_multiple_assets_and_simultaneous_period_releases(self):
        market = pd.concat([market_frame(), market_frame().assign(asset="B")], ignore_index=True)
        financial = financial_frame()
        simultaneous = financial.iloc[[0]].assign(
            period_end="2024-03-31", published_at="2024-04-10", revenue=300.0
        )
        financial = pd.concat([financial, simultaneous], ignore_index=True)
        panel = self.data.align_financials(
            market.sample(frac=1, random_state=7), financial.sample(frac=1, random_state=8)
        )
        self.assertEqual(panel["asset"].tolist(), ["A", "B"] * 7)
        self.assertTrue(panel.loc[panel.asset.eq("B"), list(FIELDS)].isna().all().all())
        a = panel.loc[panel.asset.eq("A")].reset_index(drop=True)
        self.assertEqual(a.loc[1, "revenue"], 300.0)
        self.assertEqual(a.loc[2, "revenue"], 300.0)
        known = panel["financial_published_at"].notna()
        self.assertTrue((panel.loc[known, "financial_published_at"] <= panel.loc[known, "date"]).all())

    def test_intraday_publication_is_not_available_at_midnight(self):
        market = market_frame().iloc[:3].copy()
        market["date"] = ["2024-04-10 00:00:00", "2024-04-10 12:00:00", "2024-04-10 16:00:00"]
        financial = financial_frame().iloc[[0]].assign(published_at="2024-04-10 12:00:00")
        panel = self.data.align_financials(market, financial)
        self.assertTrue(pd.isna(panel.loc[0, "revenue"]))
        self.assertEqual(panel.revenue.iloc[1:].tolist(), [100.0, 100.0])

    def test_empty_financial_table_keeps_market_and_unknown_fundamentals(self):
        panel = self.data.align_financials(market_frame(), financial_frame().iloc[:0])
        self.assertEqual(len(panel), 7)
        self.assertTrue(panel[list(FIELDS)].isna().all().all())
        self.assertTrue(pd.api.types.is_datetime64_any_dtype(panel["financial_published_at"]))

    def test_invalid_market_values_are_rejected(self):
        invalid = [
            ("date", "bad-date"), ("date", None), ("date", 20240409),
            ("asset", None), ("asset", ""), ("asset", 123),
            ("close", 0), ("close", -1), ("close", np.inf),
            ("close", "oops"), ("volume", -1), ("volume", np.nan),
            ("open_interest", -1), ("open_interest", np.inf), ("volume", True),
        ]
        for column, value in invalid:
            with self.subTest(column=column, value=value):
                market = market_frame().astype({column: object})
                market.loc[0, column] = value
                with self.assertRaises(ValueError):
                    self.data.align_financials(market, financial_frame())

    def test_invalid_financial_values_are_rejected(self):
        invalid = [
            ("period_end", "bad-date"), ("period_end", 20231231),
            ("published_at", None), ("published_at", "2023-12-30"),
            ("asset", " "), ("revenue", -1), ("net_income", np.inf),
            ("total_assets", 0), ("book_equity", np.nan),
            ("operating_cash_flow", "not-a-number"),
        ]
        for column, value in invalid:
            with self.subTest(column=column, value=value):
                financial = financial_frame().astype({column: object})
                financial.loc[0, column] = value
                with self.assertRaises(ValueError):
                    self.data.align_financials(market_frame(), financial)

    def test_duplicate_market_keys_and_ambiguous_financial_revisions_are_rejected(self):
        market, financial = market_frame(), financial_frame()
        with self.assertRaises(ValueError):
            self.data.align_financials(pd.concat([market, market.iloc[[0]]]), financial)
        with self.assertRaises(ValueError):
            self.data.align_financials(market, pd.concat([financial, financial.iloc[[0]]]))

    def test_missing_columns_and_non_dataframe_inputs_are_rejected(self):
        with self.assertRaises(ValueError):
            self.data.align_financials(market_frame().drop(columns="volume"), financial_frame())
        with self.assertRaises(ValueError):
            self.data.align_financials(market_frame(), financial_frame().drop(columns="revenue"))
        with self.assertRaises(ValueError):
            self.data.align_financials([], financial_frame())


class DatasetTests(DataModuleTests):
    def setUp(self):
        super().setUp()
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def generate(self, name="data", **kwargs):
        folder = self.root / name
        manifest = self.data.generate_dataset(folder, **kwargs)
        return folder, manifest

    def write_manifest(self, folder, manifest):
        (folder / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False), encoding="utf-8"
        )

    def test_default_generation_counts_hashes_units_and_initial_history(self):
        folder, manifest = self.generate()
        self.assertEqual(manifest["evidence_mode"], "synthetic")
        self.assertEqual(manifest["seed"], 42)
        self.assertTrue(manifest["schema_version"])
        self.assertEqual(manifest["counts"]["assets"], 24)
        self.assertEqual(manifest["counts"]["days"], 420)
        market, financial = pd.read_csv(folder / "market.csv"), pd.read_csv(folder / "financial.csv")
        self.assertEqual(len(market), 10080)
        self.assertEqual(manifest["counts"]["market_rows"], 10080)
        self.assertEqual(manifest["counts"]["financial_rows"], len(financial))
        for name in ("market.csv", "financial.csv"):
            self.assertEqual(manifest["sha256"][name], hashlib.sha256((folder / name).read_bytes()).hexdigest())
        self.assertTrue((financial[list(FIELDS)] > 0).all().all())
        self.assertGreater(financial.total_assets.min(), 1_000_000)
        self.assertTrue(pd.to_datetime(financial.period_end).dt.is_quarter_end.all())
        self.assertTrue((pd.to_datetime(financial.published_at) > pd.to_datetime(financial.period_end)).all())
        panel, loaded = self.data.load_dataset(folder)
        self.assertEqual(loaded, manifest)
        self.assertEqual(len(panel), 10080)
        self.assertTrue(panel.groupby("asset").head(1)[list(FIELDS)].notna().all().all())
        self.assertTrue((panel.date.dt.dayofweek < 5).all())
        self.assertEqual(panel.date.nunique(), 420)
        self.assertEqual(panel.asset.nunique(), 24)
        self.assertFalse(panel.duplicated(["date", "asset"]).any())
        assert_frame_equal(panel, panel.sort_values(["date", "asset"]).reset_index(drop=True))

    def test_generation_is_byte_reproducible_and_seed_changes_market(self):
        a, ma = self.generate("a", days=35, assets=3, seed=17)
        b, mb = self.generate("b", days=35, assets=3, seed=17)
        c, _ = self.generate("c", days=35, assets=3, seed=18)
        self.assertEqual(ma, mb)
        for name in ("market.csv", "financial.csv", "manifest.json", "demo_report.md"):
            self.assertEqual((a / name).read_bytes(), (b / name).read_bytes(), name)
        self.assertNotEqual((a / "market.csv").read_bytes(), (c / "market.csv").read_bytes())

    def test_csv_tampering_and_missing_files_fail_closed(self):
        for name in ("market.csv", "financial.csv"):
            with self.subTest(name=name):
                folder, _ = self.generate(name.replace(".", "_"), days=4, assets=2)
                with (folder / name).open("ab") as handle:
                    handle.write(b"\n")
                with self.assertRaisesRegex(ValueError, "(?i)hash|sha256|integrity"):
                    self.data.load_dataset(folder)
                (folder / name).unlink()
                with self.assertRaises(ValueError):
                    self.data.load_dataset(folder)

    def test_invalid_manifest_modes_versions_counts_and_hashes_fail(self):
        mutations = [
            lambda m: m.update(evidence_mode="real"),
            lambda m: m.pop("evidence_mode"),
            lambda m: m.update(schema_version="unsupported"),
            lambda m: m.pop("schema_version"),
            lambda m: m["counts"].update(market_rows=999),
            lambda m: m["counts"].update(assets=99),
            lambda m: m["counts"].update(days=99),
            lambda m: m["counts"].update(financial_rows=999),
            lambda m: m["sha256"].update({"financial.csv": "0" * 64}),
            lambda m: m.pop("sha256"),
            lambda m: m.update(seed=True),
        ]
        for i, mutate in enumerate(mutations):
            with self.subTest(case=i):
                folder, manifest = self.generate(str(i), days=4, assets=2)
                mutate(manifest)
                self.write_manifest(folder, manifest)
                with self.assertRaises(ValueError):
                    self.data.load_dataset(folder)

    def test_malformed_or_absent_manifest_is_value_error(self):
        folder, _ = self.generate(days=3, assets=1)
        for payload in ("{broken", "[]", "null"):
            with self.subTest(payload=payload):
                (folder / "manifest.json").write_text(payload, encoding="utf-8")
                with self.assertRaises(ValueError):
                    self.data.load_dataset(folder)
        (folder / "manifest.json").unlink()
        with self.assertRaises(ValueError):
            self.data.load_dataset(folder)

    def test_user_supplied_unverified_mode_preserves_label_and_string_asset_ids(self):
        folder, manifest = self.generate(days=3, assets=1)
        manifest["evidence_mode"] = "user_supplied_unverified"
        market = pd.read_csv(folder / "market.csv").assign(asset="000001")
        financial = pd.read_csv(folder / "financial.csv").assign(asset="000001")
        for name, frame in (("market.csv", market), ("financial.csv", financial)):
            frame.to_csv(folder / name, index=False)
            manifest["sha256"][name] = hashlib.sha256((folder / name).read_bytes()).hexdigest()
        self.write_manifest(folder, manifest)
        panel, loaded = self.data.load_dataset(folder)
        self.assertEqual(loaded["evidence_mode"], "user_supplied_unverified")
        self.assertEqual(panel.asset.unique().tolist(), ["000001"])

    def test_rehashed_invalid_csv_still_fails_input_validation(self):
        folder, manifest = self.generate(days=3, assets=1)
        market = pd.read_csv(folder / "market.csv")
        market.loc[0, "close"] = -1
        market.to_csv(folder / "market.csv", index=False)
        manifest["sha256"]["market.csv"] = hashlib.sha256((folder / "market.csv").read_bytes()).hexdigest()
        self.write_manifest(folder, manifest)
        with self.assertRaises(ValueError):
            self.data.load_dataset(folder)

    def test_generator_rejects_invalid_dimensions_and_seed_before_writing(self):
        for arguments in ({"days": 0}, {"days": 1.5}, {"assets": -1},
                          {"assets": True}, {"seed": -1}, {"seed": "42"}):
            with self.subTest(arguments=arguments):
                folder = self.root / "must_not_exist"
                with self.assertRaises(ValueError):
                    self.data.generate_dataset(folder, **arguments)
                self.assertFalse(folder.exists())


class SignedFinancialFieldsTests(unittest.TestCase):
    def test_generated_report_uses_canonical_lf_for_source_hashes(self):
        from factorlab.data import generate_dataset
        with tempfile.TemporaryDirectory() as folder:
            generate_dataset(Path(folder), days=10, assets=3)
            payload = (Path(folder) / "demo_report.md").read_bytes()
        self.assertFalse(b"\r\n" in payload, "Source hashing requires canonical LF bytes")

    def test_losses_negative_cash_flow_and_negative_equity_are_supported(self):
        from factorlab.data import align_financials
        market = pd.DataFrame({"date": ["2024-05-01"], "asset": ["A"], "close": [10.0], "volume": [10.0], "open_interest": [100.0]})
        financial = pd.DataFrame({"asset": ["A"], "period_end": ["2024-03-31"], "published_at": ["2024-04-30"],
            "revenue": [100.0], "net_income": [-10.0], "total_assets": [1000.0], "book_equity": [-5.0], "operating_cash_flow": [-20.0]})
        result = align_financials(market, financial)
        self.assertEqual(result.loc[0, "net_income"], -10.0)
        self.assertEqual(result.loc[0, "operating_cash_flow"], -20.0)


if __name__ == "__main__":
    unittest.main()

