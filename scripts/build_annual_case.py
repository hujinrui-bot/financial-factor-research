"""Extract public annual numbers and check repeated fiscal years across filings."""
import argparse
import html
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from factorlab.extraction import load_document
from factorlab.statements import LABELS, statement_document


def compare(documents):
    entries = {}
    for doc in documents:
        for row in doc["statements"]["facts"]:
            key = (row["field"], row["year"])
            entries.setdefault(key, []).append({"report": doc["year"], "value": row["value"]})
    overlap = [{"field": key[0], "year": key[1], "observations": observations,
                "consistent": len({o["value"] for o in observations}) == 1}
               for key, observations in entries.items() if len(observations) > 1]
    if not overlap or not all(row["consistent"] for row in overlap):
        raise ValueError("跨报告复核未通过，请检查重述或口径差异")
    return overlap, entries


def build(sources, out):
    documents = []
    for year, source in sources:
        doc = load_document(source)
        if doc["statements"]["years"][0] != year or doc["statements"]["unit"] != "数量级：millions":
            raise ValueError("请核对报告年度和单位")
        documents.append(dict(year=year, url=f"https://www.microsoft.com/investor/reports/ar{year%100:02d}/index.html",
                              sha256=doc["source_sha256"], statements=doc["statements"]))
    overlap, entries = compare(documents)
    years = sorted({year for _, year in entries}, reverse=True)
    rows = [["金额单位：百万元"], ["科目", *map(str, years)]]
    for field, labels in LABELS.items():
        rows.append([labels[0], *[str(entries[(field, year)][0]["value"]) if (field, year) in entries else ""
                                 for year in years]])
    table = "\n".join("<tr>" + "".join("<td>" + html.escape(v) + "</td>" for v in row) + "</tr>" for row in rows)
    excerpt = ('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>微软公开财报摘录</title>'
               '<h1>微软 2024、2025 财年合并报表数值摘录</h1><p>单位：百万美元；截至每年6月30日。'
               '仅为两个报告版本的历史摘录，非当时可得数据。</p><table>' + table + '</table></html>\n')
    _, combined = statement_document(excerpt.encode("utf-8"))
    summary = dict(company="微软", currency="USD", unit="百万美元", fiscal_end="06-30",
                   sources=documents, overlap=overlap, merged=combined)
    out.mkdir(parents=True, exist_ok=True)
    (out / "audit.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (ROOT / "web/templates/annual.html").write_text(excerpt, encoding="utf-8")
    print("跨报表重复字段", len(overlap), "去重金额", len(entries), "可计算比率",
          sum(v is not None for r in combined["ratios"] for v in r["annual_values"].values()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("report_2024", type=Path)
    parser.add_argument("report_2025", type=Path)
    args = parser.parse_args()
    build([(2024, args.report_2024), (2025, args.report_2025)], ROOT / "examples/annual_case")
