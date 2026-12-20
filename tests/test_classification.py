import unittest

from factorlab.classification import classify_factor


class FactorClassificationTests(unittest.TestCase):
    def test_classifies_explicit_formula_dependencies(self):
        cases = {
            "pct_change(close,20)": "趋势动量",
            "rolling_std(pct_change(close,1),20)": "波动风险",
            "volume/open_interest": "交易活跃度",
            "net_income/total_assets": "盈利能力",
            "(net_income-operating_cash_flow)/total_assets": "现金流质量",
            "book_equity/total_assets": "资本结构",
        }
        for expression, category in cases.items():
            with self.subTest(expression=expression):
                result = classify_factor({"name": "候选", "expression": expression})
                self.assertEqual(result["category"], category)
                self.assertTrue(result["category_basis"])

    def test_diagnostic_role_is_separate_from_economic_family(self):
        result = classify_factor({"name": "诊断：重复表达式", "expression": "pct_change(close,20)"})
        self.assertEqual(result["category"], "趋势动量")
        self.assertEqual(result["candidate_role"], "diagnostic")

    def test_unknown_fields_are_not_claimed_as_known_financial_category(self):
        result = classify_factor({"name": "未知定义", "expression": "mystery/other"})
        self.assertEqual(result["category"], "待分类")


if __name__ == "__main__":
    unittest.main()
