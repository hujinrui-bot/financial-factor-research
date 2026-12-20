import importlib.util
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "factor_static", ROOT / "skills/factor-code-generation/scripts/static_check.py"
)
checker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(checker)


class InstrumentSelectionTests(unittest.TestCase):
    def test_original_new_old_bond_example_is_rejected(self):
        code = (ROOT / "tests/fixtures/duplicate_bond.py").read_text(
            encoding="utf-8"
        )
        result = checker.static_check(code, {})
        self.assertFalse(result["passed"])
        self.assertTrue(any("DUPLICATE_INSTRUMENT" in e for e in result["errors"]))

    def test_distinct_selector_arguments_are_allowed(self):
        code = '''@factor(frequency="daily")
def calc(ctx):
    first = ctx.most_active_bond(year="10Y", issuer="cdb")
    second = ctx.most_active_bond(issuer="treasury", year="10Y")
    df = ctx.market_data(universe="bond", codes=[first, second], fields=["ytm"])
    if df.empty:
        return None
    return float(df.loc[first, "ytm"] - df.loc[second, "ytm"])
'''
        self.assertTrue(checker.static_check(code, {})["passed"])

    def test_keyword_order_does_not_disguise_identical_selectors(self):
        code = '''@factor(frequency="daily")
def calc(ctx):
    first = ctx.most_active_bond(year="10Y", issuer="cdb")
    second = ctx.most_active_bond(issuer="cdb", year="10Y")
    df = ctx.market_data(universe="bond", codes=[first, second], fields=["ytm"])
    if df.empty:
        return None
    return float(df.loc[first, "ytm"] - df.loc[second, "ytm"])
'''
        self.assertFalse(checker.static_check(code, {})["passed"])

    def test_reassigned_selection_does_not_cause_false_positive(self):
        code = '''@factor(frequency="daily")
def calc(ctx):
    first = ctx.most_active_bond(year="10Y", issuer="cdb")
    second = ctx.most_active_bond(year="10Y", issuer="cdb")
    second = ctx.most_active_bond(year="5Y", issuer="cdb")
    df = ctx.market_data(universe="bond", codes=[first, second], fields=["ytm"])
    if df.empty:
        return None
    return float(df.loc[first, "ytm"] - df.loc[second, "ytm"])
'''
        self.assertTrue(checker.static_check(code, {})["passed"])


if __name__ == "__main__":
    unittest.main()
