"""Integration contracts for the shared desk, published evidence and local engine."""
import http.client
import json
from pathlib import Path
import re
import threading
import tempfile
import unittest

from lxml import html

ROOT = Path(__file__).resolve().parents[1]


def json_variable(page, name):
    return json.JSONDecoder().raw_decode(page.split(name + "=", 1)[1])[0]


class WorkbenchPublicationTests(unittest.TestCase):
    def test_public_desk_keeps_original_evidence_and_exact_archived_experiments(self):
        page = (ROOT / "docs/index.html").read_text(encoding="utf-8")
        archive = json_variable(page, "window.researchArchive")
        evidence = json_variable(page, "window.CBEvidence")
        for name, path in (("experiment", "examples/robustness/replications.json"),
                           ("forecast", "examples/forecast/study.json"),
                           ("ablation", "examples/forecast/ablation.json")):
            with self.subTest(archive=name):
                self.assertEqual(archive[name], json.loads((ROOT / path).read_text(encoding="utf-8")))
        self.assertEqual(len(evidence["audit"]["merged"]["facts"]), 21)
        ratios = evidence["audit"]["merged"]["ratios"]
        self.assertEqual(sum(value is not None for ratio in ratios
                             for value in ratio["annual_values"].values()), 18)
        self.assertEqual(sum(value is None for ratio in ratios
                             for value in ratio["annual_values"].values()), 2)
        self.assertEqual(len(evidence["pdf"]["extractions"]), 3)
        self.assertTrue(all(row["expression"] is None for row in evidence["pdf"]["extractions"]))
        environment = json_variable(page, "window.CBEnvironment")
        self.assertEqual(environment["mode"], "public")
        self.assertIsNone(environment["labUrl"])
        self.assertEqual(environment["defaultRoute"], "overview")

    def test_portable_public_entry_has_no_backend_dependency_or_private_computer_paths(self):
        page = (ROOT / "docs/index.html").read_text(encoding="utf-8")
        tree = html.fromstring(page)
        self.assertFalse(tree.xpath('//script[@src]'))
        self.assertFalse(tree.xpath('//link[@rel="stylesheet"]'))
        self.assertIsNone(re.search(r"[A-Za-z]:[/\\]Users[/\\]", page))
        self.assertFalse(tree.xpath('//meta[@name="cowbuddy-session"]'))
        self.assertNotIn("/* INLINED_", page)
        evidence = (ROOT / "docs/evidence.html").read_text(encoding="utf-8")
        self.assertIn('id="forecast"', evidence)
        self.assertEqual(json_variable(page, "window.researchArchive"),
                         json_variable(evidence, "window.researchArchive"))

    def test_market_snapshot_stays_outside_synthetic_training_archive(self):
        page = (ROOT / "docs/index.html").read_text(encoding="utf-8")
        market = json_variable(page, "window.CBSnapshot")
        archive = json_variable(page, "window.researchArchive")
        self.assertEqual(len(market["market"]), 20)
        self.assertEqual(market["sources"]["market"]["latest"], "2026-12-22")
        self.assertEqual(archive["experiment"]["evidence_mode"], "synthetic")
        self.assertEqual(archive["forecast"]["evidence_mode"], "synthetic")
        self.assertTrue(all(run["data"]["seed"] in range(2100, 2120)
                            for run in archive["forecast"]["runs"]))

    def test_local_entry_serves_the_real_engine_and_all_referenced_workbench_assets(self):
        from factorlab.service import make_server
        with tempfile.TemporaryDirectory() as folder:
            server = make_server(root=Path(folder), port=0)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                for path, mime in (("/workbench.html", "text/html"),
                                   ("/workbench.js", "text/javascript"),
                                   ("/workbench.css", "text/css"),
                                   ("/evidence.html", "text/html"),
                                   ("/index.html?embed=1", "text/html"),
                                   ("/embed.js", "text/javascript"),
                                   ("/embed.css", "text/css"),
                                   ("/api/state", "application/json")):
                    with self.subTest(path=path):
                        connection = http.client.HTTPConnection(*server.server_address, timeout=10)
                        try:
                            connection.request("GET", path)
                            response = connection.getresponse()
                            content = response.read()
                            self.assertEqual(response.status, 200)
                            self.assertTrue(response.getheader("Content-Type").startswith(mime))
                            self.assertGreater(len(content), 20)
                            if path == "/workbench.js":
                                self.assertEqual(json_variable(content.decode(), "window.CBEnvironment")["mode"], "local")
                            if path == "/index.html?embed=1":
                                self.assertIn("frame-ancestors 'self'", response.getheader("Content-Security-Policy"))
                            if path == "/api/state":
                                self.assertEqual(json.loads(content)["jobs"], [])
                        finally:
                            connection.close()
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=3)


if __name__ == "__main__":
    unittest.main(verbosity=2)
