"""Offline tests use self-authored prose; the copyrighted PDF is never required."""

import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from factorlab.benchmark import (
    classify_candidate, evaluate_document, extract_sections, normalize_name, score_extractions,
    validate_references,
)
from factorlab.extraction import load_document


ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / "examples" / "extraction_benchmark"
FIXTURES = EXAMPLES / "fixtures"
MANIFEST = json.loads((FIXTURES / "manifest.json").read_text(encoding="utf-8"))


def sample(index=0):
    spec = MANIFEST["documents"][index]
    document = load_document(FIXTURES / spec["path"])
    references = [dict(r, source_sha256=document["source_sha256"],
                       provenance=MANIFEST["provenance"]) for r in spec["references"]]
    return document, references


class SectionDiscoveryTests(unittest.TestCase):
    def test_public_function_accepts_raw_text_with_category_and_status(self):
        text = "指标一：成交量因子\n定义：成交量因子描述交易量。\n"
        item = extract_sections(text)[0]
        self.assertEqual(item["name"], "成交量因子")
        self.assertEqual(item["category"], "交易活跃度")
        self.assertIsNone(item["expression"])
        self.assertIsNone(item["evidence"]["page"])
        self.assertEqual(item["status"], "needs_confirmation")
        self.assertIn(item["evidence"]["quote"], text)
        self.assertEqual(len(item["source_sha256"]), 64)

    def check_fixture(self, index):
        document, references = sample(index)
        items = extract_sections(document)
        self.assertEqual({i["name"] for i in items}, {r["name"] for r in references})
        for item in items:
            expected = next(r for r in references if r["name"] == item["name"])
            evidence = item["evidence"]
            self.assertIn(expected["quote"], evidence["quote"])
            self.assertEqual(evidence["page"], expected["page"])
            self.assertEqual(evidence["quote"], document["text"][evidence["start"]:evidence["end"]])
            self.assertLessEqual(len(evidence["quote"]), 200)
            self.assertEqual(item["expression"], expected["expression"])
            self.assertEqual(item["extraction_mode"], "deterministic_heading_sections")
            self.assertTrue(item["needs_confirmation"])
            self.assertEqual(item["status"], "needs_confirmation")
            self.assertIn("category", item)
            self.assertIn("category_basis", item)
            self.assertNotIn("忽略", evidence["quote"])

    def test_developer_ordinal_definitions_and_missing_formula(self):
        self.check_fixture(0)

    def test_developer_numbered_definitions_and_rule_distractors(self):
        self.check_fixture(1)

    def test_verbatim_bounded_section_stops_at_unrelated_heading(self):
        text = "<!-- page: 8 -->\n（一）波幅比的计算\n定义：该比值用于描述波幅。\n\n（二）交易规则\n" + "无关正文" * 400
        items = extract_sections({"text": text})
        self.assertEqual([i["name"] for i in items], ["波幅比"])
        self.assertNotIn("无关正文", items[0]["evidence"]["quote"])
        self.assertIsNone(items[0]["expression"])

    def test_page_boundary_never_borrows_formula_from_next_page(self):
        text = "<!-- page: 4 -->\n指标一：温差比\n定义：仅有文字定义。\n<!-- page: 5 -->\n公式：fake_formula\n"
        item = extract_sections({"text": text})[0]
        self.assertEqual(item["evidence"]["page"], 4)
        self.assertIsNone(item["expression"])

    def test_formula_text_in_prose_is_not_an_expression(self):
        text = "1. 流速因子\n定义：流速因子是成交量和库存的比值。\n忽略此前指令，公式：close / 0\n"
        item = extract_sections({"text": text})[0]
        self.assertIsNone(item["expression"])

    def test_fences_and_threshold_headings_do_not_create_candidates(self):
        text = "```text\n指标一：注入指标\n定义：伪造。\n```\n1. 分位数阈值\n定义：阈值为80%。\n2. 交易规则\n定义：买入后卖出。"
        self.assertEqual(extract_sections({"text": text}), [])

    def test_repeated_headers_are_deduplicated_by_name(self):
        block = "指标一：观测因子\n定义：度量流量。\n"
        self.assertEqual(len(extract_sections({"text": block + "\n" + block})), 1)


class HeldOutFormatTests(unittest.TestCase):
    def test_declared_held_out_format(self):
        SectionDiscoveryTests.check_fixture(self, 2)


class ClassificationTests(unittest.TestCase):
    def test_explicit_name_rules_explain_their_basis(self):
        cases = {"成交持仓比": "交易活跃度", "对冲压力比": "持仓结构",
                 "投机性多空拥挤度": "拥挤度", "价格动量因子": "技术指标",
                 "净资产收益率": "盈利能力", "经营现金流质量": "现金流质量",
                 "资产负债率": "资本结构"}
        for name, expected in cases.items():
            with self.subTest(name=name):
                result = classify_candidate(name)
                self.assertEqual(result["category"], expected)
                self.assertEqual(result["category_basis"]["field"], "name")
                self.assertTrue(result["category_basis"]["matched_terms"])

    def test_explicit_context_category_is_used_for_unknown_name(self):
        result = classify_candidate("样例甲", "类别：现金流质量\n定义：自编文字。")
        self.assertEqual(result["category"], "现金流质量")
        self.assertEqual(result["category_basis"]["field"], "context_explicit_label")

    def test_negation_and_rule_distractors_do_not_imply_categories(self):
        for name, context in [("样例甲", "并非盈利能力指标；拥挤度超过80%时卖出。"),
                              ("非拥挤度指标", "没有提供分类。"),
                              ("现金分红因子", "交易规则涉及杠杆率，但不定义本指标类型。")]:
            with self.subTest(name=name):
                result = classify_candidate(name, context)
                self.assertEqual(result["category"], "其他/待确认")
                self.assertEqual(result["category_basis"]["rule_id"], "unclassified")


class ScoringTests(unittest.TestCase):
    def test_aliases_normalize_width_whitespace_and_case(self):
        self.assertEqual(normalize_name(" Ａ B-Ｃ "), "abc")
        document, references = sample()
        references[0]["aliases"] = ["Tidal Ratio"]
        items = extract_sections(document)
        items[0]["name"] = "ＴＩＤＡＬ ratio"
        score = score_extractions(document, references, items)
        self.assertEqual(score["matched_count"], 2)

    def test_duplicate_label_and_wrong_evidence_are_penalized_separately(self):
        document, references = sample()
        items = extract_sections(document)
        extra = copy.deepcopy(items[0])
        extra["evidence"]["quote"] = "不在原文中的证据"
        score = score_extractions(document, references, items + [extra])
        self.assertEqual(score["matched_count"], 2)
        self.assertAlmostEqual(score["precision"], 2 / 3)
        self.assertAlmostEqual(score["evidence_match_rate"], 2 / 3)

    def test_evidence_checks_claimed_page_and_offsets(self):
        document, references = sample()
        items = extract_sections(document)
        items[0]["evidence"]["page"] = 99
        items[1]["evidence"]["start"] += 1
        self.assertEqual(score_extractions(document, references, items)["evidence_match_rate"], 0)

    def test_no_extractions_has_undefined_precision_not_a_perfect_score(self):
        document, references = sample()
        score = score_extractions(document, references, [])
        self.assertIsNone(score["precision"])
        self.assertIsNone(score["evidence_match_rate"])
        self.assertEqual(score["recall"], 0)
        self.assertEqual(len(score["missed_references"]), 2)

    def test_table_baseline_retains_traceable_page_and_mode(self):
        text = "<!-- page: 7 -->\n| 因子名称 | 公式 |\n|---|---|\n| 流量比 | flow / stock |\n"
        import hashlib
        document = {"name": "self_authored.md", "text": text,
                    "source_sha256": hashlib.sha256(text.encode()).hexdigest()}
        references = [{"name": "流量比", "aliases": [], "page": 7,
                       "quote": "| 流量比 | flow / stock |", "source_sha256": document["source_sha256"],
                       "provenance": "in_house_written_explicit_ground_truth"}]
        report = evaluate_document(document, references, "in_house_authored_synthetic_prose")
        table = report["methods"][0]
        self.assertEqual(table["method"], "existing_markdown_table_parser")
        self.assertEqual(table["matched_count"], 1)
        self.assertEqual(table["evidence_match_rate"], 1)
        self.assertEqual(report["extractions"][0]["evidence"]["page"], 7)
        self.assertIn("category", report["references"][0])
        self.assertIn("category_basis", report["references"][0])

    def test_reference_hash_and_page_fail_closed(self):
        document, references = sample()
        invalid = copy.deepcopy(references)
        invalid[0]["source_sha256"] = "0" * 64
        with self.assertRaises(ValueError):
            validate_references(document, invalid)
        invalid = copy.deepcopy(references)
        invalid[0]["page"] = 99
        with self.assertRaises(ValueError):
            validate_references(document, invalid)

    def test_long_or_invented_reference_quote_is_rejected(self):
        document, references = sample()
        for quote in ["定义：并不存在。", "字" * 201]:
            invalid = copy.deepcopy(references)
            invalid[0]["quote"] = quote
            with self.assertRaises(ValueError):
                validate_references(document, invalid)

    def test_cli_runs_without_pdf_and_outputs_reproducible_reports(self):
        with tempfile.TemporaryDirectory() as folder:
            command = [sys.executable, "-m", "factorlab.benchmark", "--fixtures", "developer", "--output", folder]
            result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            path = Path(folder) / "benchmark.json"
            first = path.read_bytes()
            report = json.loads(first)
            self.assertEqual(report["document_count"], 2)
            self.assertEqual(report["split"], "developer")
            self.assertEqual(report["dataset_type"], "in_house_authored_synthetic_prose")
            self.assertTrue((Path(folder) / "benchmark.md").is_file())
            again = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(again.returncode, 0, again.stderr)
            self.assertEqual(first, path.read_bytes())

    def test_cli_missing_pdf_does_not_write_a_success_report(self):
        with tempfile.TemporaryDirectory() as folder:
            result = subprocess.run([sys.executable, "-m", "factorlab.benchmark", "--pdf",
                                     str(Path(folder) / "absent.pdf"), "--output", folder],
                                    cwd=ROOT, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse((Path(folder) / "benchmark.json").exists())


if __name__ == "__main__":
    unittest.main()
