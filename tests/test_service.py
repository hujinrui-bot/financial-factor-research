"""Workbench integration tests use real extraction, datasets and pipeline runs."""

import base64
import csv
import hashlib
import http.client
import importlib.util
import io
import json
import math
from pathlib import Path
import tempfile
import threading
import unittest
import zipfile

import pandas as pd


def upload(name, content):
    if isinstance(content, str):
        content = content.encode("utf-8")
    return {"name": name, "content_base64": base64.b64encode(content).decode("ascii")}


def csv_bytes(columns, rows):
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(columns)
    writer.writerows(rows)
    return output.getvalue().encode("utf-8")


class WorkbenchTests(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(importlib.util.find_spec("factorlab.service"),
                             "The local workbench service has not been implemented")
        from factorlab import service
        self.service = service
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.app = service.Workbench(self.root / "workbench")

    def document(self):
        self.original = "# 独立研究笔记\n\n## 1. 价格变化因子\n定义：衡量过去价格变化，用于检验延续假设。\n"
        return self.app.upload_document(upload("任意研究.md", self.original))

    def review(self, document):
        candidate = document["candidates"][0]
        return self.app.confirm_review({"document_id": document["id"], "reviewer": "分析员甲",
            "confirmed": True, "candidates": [{"candidate_id": candidate["candidate_id"],
                "name": "人工确认的两日变化", "expression": "pct_change(close,2)",
                "logic": "人工提出的延续假设，原文未给出公式", "direction": 1, "confirmed": True}]})

    def dataset(self):
        dates = pd.bdate_range("2024-01-02", periods=90)
        market = csv_bytes(["date", "asset", "close", "volume", "open_interest"],
            [(date.date().isoformat(), f"{asset:06d}",
              20 + asset * 3 + day * .08 + math.sin(day * .4 + asset), 1000 + day + asset, 5000)
             for day, date in enumerate(dates) for asset in range(8)])
        financial = csv_bytes(["asset", "period_end", "published_at", "revenue", "net_income",
            "total_assets", "book_equity", "operating_cash_flow"],
            [(f"{asset:06d}", "2023-09-30", "2023-11-01", 100, 10, 1000, 500, 12)
             for asset in range(8)])
        self.market_bytes = market
        self.financial_bytes = financial
        return self.app.upload_dataset({"name": "自备行情", "market": upload("market.csv", market),
            "financial": upload("financial.csv", financial), "units": {
                "close": "CNY/unit", "volume": "units/day", "open_interest": "units",
                **{key: "CNY; single quarter" for key in ("revenue", "net_income", "operating_cash_flow")},
                "total_assets": "CNY; period-end", "book_equity": "CNY; period-end"}})

    def policy(self):
        return {"policy_id": "analyst-before-run", "policy_version": "1.0", "horizon": 2,
            "minimum_ic": .015, "minimum_icir": .1, "minimum_dates": 5,
            "minimum_assets": 8, "bootstrap_samples": 10}

    def test_arbitrary_prose_keeps_literal_evidence_and_requires_review(self):
        doc = self.document()
        row = doc["candidates"][0]
        self.assertEqual(row["name"], "价格变化因子")
        self.assertIsNone(row["expression"])
        self.assertIn(row["evidence"]["quote"], self.original)
        self.assertIsNone(row["evidence"]["page"])
        self.assertEqual(doc["source_sha256"], hashlib.sha256(self.original.encode()).hexdigest())
        self.assertFalse(row["confirmed"])

    def test_table_and_pdf_docx_ingestion_use_existing_parsers(self):
        table = "| 因子名称 | 公式 | 经济含义 | 方向 |\n|---|---|---|---|\n| 活跃比 | volume/open_interest | 活跃程度 | 正向 |\n"
        doc = self.app.upload_document(upload("table.txt", table))
        self.assertEqual(doc["candidates"][0]["expression"], "volume/open_interest")
        import fitz
        with fitz.open() as pdf:
            pdf.new_page().insert_text((72, 72), "An arbitrary analyst document.")
            pdf_bytes = pdf.tobytes()
        pdf_doc = self.app.upload_document(upload("report.pdf", pdf_bytes))
        self.assertEqual(pdf_doc["page_count"], 1)
        self.assertIn("An arbitrary analyst", pdf_doc["text"])
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as archive:
            archive.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Independent report.</w:t></w:r></w:p></w:body></w:document>')
        word = self.app.upload_document(upload("report.docx", buffer.getvalue()))
        self.assertEqual(word["text"], "Independent report.")

    def test_confirmed_review_distinguishes_human_formula_from_original(self):
        doc = self.document()
        review = self.review(doc)
        artifact, _ = self.app.download("reviews", review["id"], "reviewed")
        text = artifact.read_text(encoding="utf-8")
        self.assertIn(doc["source_sha256"], text)
        self.assertIn("pct_change(close,2)", text)
        self.assertNotIn("pct_change(close,2)", self.original)
        self.assertEqual(review["candidates"][0]["expression_origin"], "human_review")
        self.assertEqual(review["candidates"][0]["evidence"], doc["candidates"][0]["evidence"])
        self.assertIn("人工复核", text)

    def test_manual_candidate_requires_verbatim_source_quote(self):
        doc = self.app.upload_document(upload("plain.txt", "This report defines the level of closing prices."))
        self.assertEqual(doc["candidates"], [])
        payload = {"document_id": doc["id"], "reviewer": "A", "confirmed": True,
            "candidates": [{"name": "Level", "expression": "close", "direction": -1,
                "logic": "Manual hypothesis", "confirmed": True, "quote": "invented evidence"}]}
        with self.assertRaises(ValueError):
            self.app.confirm_review(payload)
        payload["candidates"][0]["quote"] = "defines the level of closing prices"
        review = self.app.confirm_review(payload)
        self.assertEqual(review["candidates"][0]["expression_origin"], "human_review")

    def test_two_csv_upload_manifest_has_real_counts_hashes_and_unverified_provenance(self):
        dataset = self.dataset()
        self.assertEqual(dataset["manifest"]["counts"], {
            "assets": 8, "days": 90, "market_rows": 720, "financial_rows": 8})
        self.assertEqual(dataset["manifest"]["evidence_mode"], "user_supplied_unverified")
        self.assertEqual(dataset["manifest"]["sha256"]["market.csv"], hashlib.sha256(self.market_bytes).hexdigest())
        from factorlab.data import load_dataset
        path, _ = self.app.download("datasets", dataset["id"], "manifest")
        panel, _ = load_dataset(path.parent)
        self.assertEqual(panel.asset.iloc[0], "000000")
        self.assertEqual(dataset["manifest"]["units"]["close"], "CNY/unit")

    def test_real_job_persists_reopens_and_exports_metrics_values_and_code(self):
        doc = self.document()
        review, dataset = self.review(doc), self.dataset()
        job = self.app.run_job({"review_id": review["id"], "dataset_id": dataset["id"],
            "policy_confirmed": True, "policy": self.policy()})
        self.assertEqual(job["status"], "completed")
        result = job["result"]
        row = result["factors"][0]
        self.assertEqual(row["value_count"], 704)
        self.assertGreater(row["validation"]["splits"]["test"]["n_dates"], 5)
        self.assertIsInstance(row["validation"]["splits"]["test"]["ic_mean"], float)
        self.assertEqual(result["evidence_mode"], "user_supplied_unverified")
        self.assertEqual(result["provenance"]["original_source_sha256"], doc["source_sha256"])
        self.assertEqual(result["provenance"]["reviewed_sha256"], review["reviewed_sha256"])
        reopened = self.service.Workbench(self.root / "workbench")
        self.assertEqual(reopened.get_job(job["id"])["result"], result)
        self.assertEqual(reopened.state()["jobs"][0]["id"], job["id"])
        for key in ("result", "reviewed", "original", "policy", "report"):
            path, _ = reopened.download("jobs", job["id"], key)
            self.assertTrue(path.is_file())
        values, _ = reopened.download("jobs", job["id"], "values_" + row["candidate_id"])
        self.assertEqual(len(pd.read_csv(values)), 720)
        code, _ = reopened.download("jobs", job["id"], "code_" + row["candidate_id"])
        self.assertIn("def calc(ctx)", code.read_text(encoding="utf-8"))

    def test_synthetic_is_separate_and_explicit(self):
        dataset = self.app.synthetic_dataset()
        self.assertEqual(dataset["manifest"]["evidence_mode"], "synthetic")
        self.assertEqual(dataset["manifest"]["counts"]["market_rows"], 10080)
        self.assertEqual(dataset["manifest"]["counts"]["financial_rows"], 240)

    def test_train_reopen_and_download_seven_factor_comparison(self):
        dataset = self.app.synthetic_dataset()
        payload = {"dataset_id": dataset["id"], "protocol": "seven-factor-v1"}
        with self.service.RUN_LOCK, self.assertRaises(RuntimeError):
            self.app.run_forecast(payload)
        with self.assertRaises(ValueError):
            self.app.run_forecast(dict(payload, protocol="arbitrary"))
        job = self.app.run_forecast(payload)
        self.assertEqual(job["status"], "completed", job.get("error"))
        self.assertEqual(job["kind"], "forecast")
        self.assertEqual(job["result"]["design"], "single_panel")
        self.assertEqual(job["result"]["runs"][0]["splits"]["test"]["rows"], 1896)
        self.assertEqual(job["verified"]["networks"], 3)
        reopened = self.service.Workbench(self.root / "workbench")
        self.assertEqual(reopened.get_job(job["id"])["result"], job["result"])
        self.assertEqual(reopened.state()["jobs"][0]["kind"], "forecast")
        for key in ("study", "weights", "predictions", "checksums", "metrics"):
            file, _ = reopened.download("jobs", job["id"], key)
            self.assertTrue(file.is_file())

    def test_no_training_on_truncated_or_changed_data(self):
        dataset = self.dataset()
        payload = {"dataset_id": dataset["id"], "protocol": "seven-factor-v1"}
        job = self.app.run_forecast(payload)
        self.assertEqual(job["status"], "failed")
        self.assertEqual(job["downloads"], {})
        self.assertIn("截面不足", job["error"])
        path, _ = self.app.download("datasets", dataset["id"], "manifest")
        path.write_text("{}", encoding="utf-8")
        job = self.app.run_forecast(payload)
        self.assertEqual(job["status"], "failed")
        self.assertIn("清单", job["error"])
        self.assertEqual(job["downloads"], {})

    def test_rejects_unconfirmed_invalid_formula_policy_and_unknown_fields(self):
        doc = self.document()
        for expression in ("lag(close,-1)", "__import__('os')", "market_cap", "1"):
            with self.subTest(expression=expression), self.assertRaises(ValueError):
                self.app.confirm_review({"document_id": doc["id"], "reviewer": "A", "confirmed": True,
                    "candidates": [{"candidate_id": doc["candidates"][0]["candidate_id"],
                        "name": "A", "expression": expression, "direction": 1, "logic": "A", "confirmed": True}]})
        review, dataset = self.review(doc), self.dataset()
        base = {"review_id": review["id"], "dataset_id": dataset["id"]}
        for extra in ({}, {"policy_confirmed": True, "policy": {}},
                      {"policy_confirmed": False, "policy": self.policy()},
                      {"policy_confirmed": True, "policy": dict(self.policy(), horizon=0)}):
            with self.assertRaises(ValueError):
                self.app.run_job(dict(base, **extra))
        self.assertEqual(self.app.state()["jobs"], [])

    def test_rejects_bad_uploads_csv_and_path_traversal(self):
        for payload in (upload("evil.py", "hello"), upload("../a.md", "hello"),
                        {"name": "x.md", "content_base64": "@@bad"}, upload("empty.txt", b"")):
            with self.assertRaises(ValueError):
                self.app.upload_document(payload)
        with self.assertRaises(ValueError):
            self.app.upload_document(upload("huge.md", b"x" * (30 * 1024 * 1024 + 1)))
        for record_id in ("../", "a/../../secret", "C:\\secret", "g" * 32):
            with self.assertRaises(ValueError):
                self.app.download("jobs", record_id, "result")
        doc = self.document()
        with self.assertRaises(ValueError):
            self.app.download("documents", doc["id"], "../../service.py")
        dataset = self.dataset()
        with self.assertRaises(ValueError):
            self.app.upload_dataset({"market": upload("market.csv", "date,asset,close\n2024-01-01,A,-1\n"),
                "financial": upload("financial.csv", self.financial_bytes), "units": dataset["manifest"]["units"]})

    def test_global_run_lock_rejects_concurrent_run_without_creating_job(self):
        doc = self.document()
        review, dataset = self.review(doc), self.dataset()
        with self.service.RUN_LOCK:
            with self.assertRaises(RuntimeError):
                self.app.run_job({"review_id": review["id"], "dataset_id": dataset["id"],
                    "policy_confirmed": True, "policy": self.policy()})
        self.assertEqual(self.app.state()["jobs"], [])

    def test_http_serves_ui_and_blocks_cross_origin_and_oversized_requests(self):
        server = self.service.make_server(self.root / "http", port=0)
        self.assertEqual(server.server_address[0], "127.0.0.1")
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        connection = http.client.HTTPConnection(*server.server_address)
        self.addCleanup(connection.close)
        connection.request("GET", "/")
        response = connection.getresponse()
        self.assertEqual(response.status, 200)
        self.assertIn("因子研究台", response.read().decode())
        connection.request("POST", "/api/forecasts", body="{}", headers={"Content-Type": "application/json"})
        response = connection.getresponse()
        self.assertEqual(response.status, 400)
        response.read()
        for file in ("forecast.js", "forecast.css"):
            connection.request("GET", "/" + file)
            response = connection.getresponse()
            self.assertEqual(response.status, 200)
            self.assertGreater(len(response.read()), 500)
        connection.request("POST", "/api/documents", body="{}", headers={
            "Content-Type": "application/json", "Origin": "https://example.com"})
        response = connection.getresponse()
        self.assertEqual(response.status, 403)
        response.read()
        connection.request("POST", "/api/documents", body=b"", headers={
            "Content-Type": "application/json", "Content-Length": str(90 * 1024 * 1024)})
        response = connection.getresponse()
        self.assertEqual(response.status, 413)
        response.read()
        connection.request("GET", "/api/files/documents/../../factorlab/service.py")
        response = connection.getresponse()
        self.assertIn(response.status, (400, 404))
        response.read()


if __name__ == "__main__":
    unittest.main()
