import base64
import tempfile
import unittest

from factorlab.service import Workbench


ROWS = [
    ["金额单位：万元", "", ""], ["科目", "2024年", "2023年"],
    ["营业收入", "1,000", "800"], ["净利润", "(40)", "0"],
    ["资产总计", "2500", "1200"], ["股东权益合计", "500", "340"],
    ["负债合计", "2000", "860"], ["经营活动产生的现金流量净额", "123", "50"],
]


def report(rows=ROWS):
    return ('<!DOCTYPE html><meta charset="UTF-8"><script>alert(123)</script><table>' +
            "".join("<tr>" + "".join("<td>" + cell + "</td>" for cell in row) + "</tr>" for row in rows) +
            "</table>").encode()


class Statements(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.app = Workbench(root.name)

    def upload(self, rows=ROWS):
        return self.app.upload_document(dict(name="年报.html", content_base64=base64.b64encode(report(rows)).decode()))

    def test_computes_real_numbers_with_year_and_source_but_no_predictive_direction(self):
        doc = self.upload()
        self.assertNotIn("alert(123)", doc["text"])
        data = doc["statements"]
        self.assertEqual(data["years"], [2024, 2023])
        self.assertEqual(data["unit"], "万元")
        self.assertEqual(data["checks"]["2024"]["balance"], "matched")
        self.assertEqual(len(data["facts"]), 12)
        fields = {item["expression"]: item for item in doc["candidates"]}
        self.assertEqual(len(fields), 5)
        loss = fields["net_income/revenue"]
        self.assertEqual(loss["category"], "盈利能力")
        self.assertEqual(loss["direction"], 0)
        self.assertEqual(loss["annual_values"]["2024"], -.04)
        self.assertIsNone(fields["operating_cash_flow/net_income"]["annual_values"]["2023"])
        self.assertEqual(fields["book_equity/total_assets"]["annual_values"]["2024"], .2)
        self.assertIn(loss["evidence"]["quote"], doc["text"])
        review = self.app.confirm_review(dict(document_id=doc["id"], reviewer="检验", confirmed=True,
            candidates=[{**loss, "confirmed": True, "direction": 1}]))
        self.assertEqual(review["candidates"][0]["expression_origin"], "derived_rule_reviewed")
        self.assertGreaterEqual(len(review["candidates"][0]["source_facts"]), 4)

    def test_conflicting_restatements_are_not_averaged(self):
        with self.assertRaisesRegex(ValueError, "冲突"):
            self.upload(ROWS + [["净利润", "90", "40"]])

    def test_note_with_unrelated_income_cannot_override_statement(self):
        from factorlab.statements import parse_statements
        note = [ROWS[0], ROWS[1], ["公司收购备考数据"], ["净利润", "500", "60"]]
        result = parse_statements([note, ROWS])
        self.assertEqual(len(result["facts"]), 12)
        self.assertEqual(result["ratios"][0]["annual_values"]["2024"], -.04)
        self.assertEqual(result["tables_used"], [2])

    def test_conflicting_original_is_recorded_as_failed_job(self):
        doc = self.upload()
        row = doc["candidates"][0]
        review = self.app.confirm_review(dict(document_id=doc["id"], reviewer="复核", confirmed=True,
            candidates=[{**row, "confirmed": True, "direction": 1}]))
        dataset = self.app.synthetic_dataset()
        original, _ = self.app.download("documents", doc["id"], "original")
        original.write_bytes(b"changed")
        job = self.app.run_job(dict(review_id=review["id"], dataset_id=dataset["id"], policy_confirmed=True,
            policy=dict(policy_id="rules", policy_version="1", horizon=5, minimum_ic=.02, minimum_icir=.1)))
        self.assertEqual(job["status"], "failed")
        self.assertIn("原始文档", job["error"])
        self.assertEqual(self.app.state()["jobs"][0]["status"], "failed")

    def test_unknown_scale_and_inconsistent_equation_fail_closed(self):
        with self.assertRaisesRegex(ValueError, "单位"):
            self.upload(ROWS[1:])
        with self.assertRaisesRegex(ValueError, "平衡"):
            self.upload(ROWS[:6] + [["负债合计", "1900", "860"]] + ROWS[7:])

    def test_separate_tables_with_spacers_are_joined_by_year_not_position(self):
        from factorlab.statements import parse_statements
        tables = [
            [["(In millions)"], ["Year Ended June 30,", "2024", "", "2023"],
             ["Total revenue", "$ 1,000", "", "900"], ["Net income", "30", "", "25"]],
            [["(In millions)"], ["June 30,", "2023", "2024"],
             ["Total assets", "300", "500"], ["Total stockholders' equity", "100", "200"]],
        ]
        data = parse_statements(tables)
        self.assertAlmostEqual(next(row for row in data["ratios"] if row["expression"] == "net_income/total_assets")["annual_values"]["2024"], .06)
        self.assertNotIn("operating_cash_flow/net_income", [row["expression"] for row in data["ratios"]])
        with self.assertRaisesRegex(ValueError, "单位"):
            parse_statements([tables[0], [["单位：万元"], *tables[1][1:]]])

    def test_keeps_missing_years_missing_and_rejects_ambiguous_periods(self):
        from factorlab.statements import parse_statements
        rows = [["单位：万元"], ["科目", "2024", "2023"], ["营业收入", "1000", "900"], ["净利润", "", "-90"]]
        data = parse_statements([rows])
        self.assertIsNone(data["ratios"][0]["annual_values"]["2024"])
        self.assertEqual(data["ratios"][0]["annual_values"]["2023"], -.1)
        with self.assertRaisesRegex(ValueError, "年度"):
            parse_statements([[rows[0], ["科目", "2024Q3", "2023Q3"], *rows[2:]]])
