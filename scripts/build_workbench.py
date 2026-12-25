"""Build the integrated desk and its portable, read-only GitHub Pages edition."""
from __future__ import annotations

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))
from build_review import main as build_review

MODULES = ["engine.js", "data.js", "core.js", "charts.js", "markets.js",
           "research.js", "strategy.js", "extra.js", "collab.js", "integration.js"]


def load_json(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def inline_json(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace("<", "\\u003c")


def archive_data():
    evidence_path = ROOT / "docs/evidence.html"
    build_review(evidence_path)
    evidence = evidence_path.read_text(encoding="utf-8")
    original, _ = json.JSONDecoder().raw_decode(evidence.split("window.researchArchive=", 1)[1])
    extra = {
        "audit": load_json("examples/annual_case/audit.json"),
        "pdf": load_json("examples/extraction_benchmark/real_pdf/benchmark.json"),
        "baseline": load_json("examples/classified_demo/result.json"),
        "source_repository": "https://github.com/hujinrui-bot/financial-factor-research",
    }
    return original, extra, evidence


def build():
    source = ROOT / "workbench/src"
    snapshot = {
        "market": load_json("workbench/data/equities.json"),
        "yieldCSV": (ROOT / "workbench/data/china-bond-yields.csv").read_text(encoding="utf-8"),
        "sources": load_json("workbench/data/snapshot-sources.json"),
        "paths": {},
    }
    original, extra, evidence = archive_data()
    shell = (source / "shell.html").read_text(encoding="utf-8").replace("  <!-- SESSION -->\n", "").replace("<!-- SESSION -->", "")
    style = (source / "style.css").read_text(encoding="utf-8")
    modules = "\n;\n".join((source / name).read_text(encoding="utf-8") for name in MODULES)
    prelude = "window.CBSnapshot=" + inline_json(snapshot) + ";\n"
    prelude += "window.researchArchive=" + inline_json(original) + ";\n"
    prelude += "window.CBEvidence=" + inline_json(extra) + ";\n"
    editions = (
        ("public", ROOT / "docs/index.html", "evidence.html"),
        ("local", ROOT / "web/workbench.html", "/evidence.html"),
    )
    for mode, destination, evidence_url in editions:
        environment = {"mode": mode, "evidenceUrl": evidence_url, "defaultRoute": "overview"}
        environment["labUrl"] = "/index.html?embed=1" if mode == "local" else None
        script = "window.CBEnvironment=" + inline_json(environment) + ";\n" + prelude + modules + "\nwindow.CB.start();\n"
        if mode == "public":
            rendered = shell.replace("/* INLINED_STYLE */", style, 1).replace("/* INLINED_JS */", script, 1)
        else:
            rendered = shell.replace('<style>/* INLINED_STYLE */</style>', '<link rel="stylesheet" href="/workbench.css">', 1)
            rendered = rendered.replace('<script>/* INLINED_JS */</script>', '<script src="/workbench.js" defer></script>', 1)
            (ROOT / "web/workbench.css").write_text(style, encoding="utf-8", newline="\n")
            (ROOT / "web/workbench.js").write_text(script, encoding="utf-8", newline="\n")
        if "/* INLINED_" in rendered or "<!-- SESSION -->" in rendered:
            raise ValueError("An incomplete workbench bundle cannot be published")
        destination.write_text(rendered, encoding="utf-8", newline="\n")
    (ROOT / "web/evidence.html").write_text(evidence, encoding="utf-8", newline="\n")
    print("Built docs/index.html, docs/evidence.html and the local /workbench.html edition.")


if __name__ == "__main__":
    build()
