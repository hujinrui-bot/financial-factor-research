"""Offline, deterministic prose discovery and transparent extraction case studies.

No model calls, market calculations, or pipeline integration. Public fixtures and
short PDF reference excerpts live in examples/extraction_benchmark.
"""

import argparse
import ast
import hashlib
import importlib.metadata
import json
from pathlib import Path
import re
import sys
import unicodedata

from .extraction import extract_table, load_document


EXAMPLES = Path(__file__).resolve().parents[1] / "examples" / "extraction_benchmark"
PROVENANCE = "code_assisted_reference_requires_human_review"
SECTION_METHOD = "deterministic_heading_sections"
TABLE_METHOD = "existing_markdown_table_parser"
MAX_QUOTE = 200
PAGE = re.compile(r"^<!--\s*page:\s*(\d+)\s*-->\s*$", re.MULTILINE)
NUMBERED = re.compile(r"^(?:\d+[.、)]|[一二三四五六七八九十]+[、.]|[（(][一二三四五六七八九十\d]+[）)])\s*(.+)$")
LABEL = re.compile(r"^(?:指标|因子)(?:名称|[一二三四五六七八九十\d]+)?\s*[:：]\s*(.*)$")
DEFINITION = re.compile(r"定义|衡量|描述|用于|构造|计算")
DISTRACTOR = re.compile(r"阈值|交易规则|信号|策略|回测|参数|过滤|参考文献|免责声明|图表|资料来源")
CATEGORY_TERMS = (
    ("拥挤度", ("拥挤",)),
    ("交易活跃度", ("交易活跃度", "成交持仓比", "成交量", "换手率", "量比")),
    ("持仓结构", ("持仓结构", "对冲压力", "净持仓", "持仓比", "多空比")),
    ("现金流质量", ("现金流质量", "经营现金流", "盈利现金比")),
    ("资本结构", ("资本结构", "资产负债率", "杠杆率", "权益乘数", "债务权益比")),
    ("盈利能力", ("盈利能力", "净资产收益率", "总资产收益率", "毛利率", "净利率")),
    ("技术指标", ("技术指标", "动量", "反转", "波动率", "均线", "相对强弱")),
)
CATEGORIES = tuple(category for category, _ in CATEGORY_TERMS) + ("其他/待确认",)
LIMITATIONS = [
    "Both methods are deterministic rules; no LLM/API was run and no LLM accuracy is claimed.",
    "Real PDF scores describe one known document against code-assisted reference candidates requiring human review; reference completeness is unverified.",
    "Synthetic documents are in-house written format tests with explicit answers, not real research or market results. Developer and held-out-format splits are reported separately.",
    "Label matching uses normalized names and declared aliases only; evidence_match_rate checks literal text, offsets and page, not semantic correctness or reference-quote equality.",
    "The PDF text layer is not Markdown table reconstruction. The unchanged table parser may yield no rows; this is an input-format limitation, not evidence of LLM superiority.",
    "Discovery requires explicit titles and definition cues; prose-only definitions may be missed. Excerpts are capped at 200 characters and never cross pages or subsequent headings.",
    "Only explicitly labeled, simple literal expressions are copied, never inferred from prose or fragmented PDF equations. Every candidate requires confirmation.",
    "Categories are name-keyword or explicit category-label rules with recorded basis, not validated financial semantics. Unknown names use other/requires confirmation.",
    "Document counts, candidate counts and market-record counts are different units. This benchmark provides no 5000-record market dataset and computes no return, IC, Sharpe or financial validity.",
]


def normalize_name(value):
    """Normalize typography, not meaning; aliases must be declared separately."""
    value = unicodedata.normalize("NFKC", value).casefold()
    return "".join(char for char in value if char.isalnum())


def classify_candidate(name, context=""):
    """Return an explainable tentative category without inferring semantics."""
    normalized = normalize_name(name)
    for category, terms in CATEGORY_TERMS:
        matched = []
        for term in terms:
            key = normalize_name(term)
            # A negated mention is not positive category evidence.
            if key in normalized and not re.search(r"(?:非|并非|不是|不属于|不反映|不衡量)" + re.escape(key), normalized):
                matched.append(term)
        if matched:
            return {"category": category, "category_basis": {
                "rule_id": "name_keyword", "field": "name", "matched_terms": matched,
                "explanation": "名称包含明确关键词；规则分类仍需人工确认。",
            }}
    # Context mentions in trading rules are deliberately insufficient evidence.
    explicit = re.search(r"^\s*(?:分类|类别|因子类别|指标类别)\s*[:：]\s*(" +
                         "|".join(map(re.escape, CATEGORIES)) + r")\s*$", context, re.MULTILINE)
    if explicit:
        return {"category": explicit[1], "category_basis": {
            "rule_id": "explicit_context_category", "field": "context_explicit_label",
            "matched_terms": [explicit[1]], "explanation": "原文明确写出类别；未推断其经济有效性。",
        }}
    return {"category": "其他/待确认", "category_basis": {
        "rule_id": "unclassified", "field": None, "matched_terms": [],
        "explanation": "名称未命中规则且正文没有明确类别标签，不补充推断。",
    }}


def _pages(text):
    markers = list(PAGE.finditer(text))
    if not markers:
        return [(None, 0, len(text))]
    return [(int(marker[1]), marker.end(), markers[index + 1].start() if index + 1 < len(markers) else len(text))
            for index, marker in enumerate(markers)]


def _page_at(text, start, end):
    for page, left, right in _pages(text):
        if left <= start < end <= right:
            return page
    return None


def _lines(text):
    """Keep exact offsets, including fenced blocks as boundaries, never content."""
    rows = []
    offset = 0
    fence = None
    for raw in text.splitlines(keepends=True):
        stripped = raw.strip()
        token = re.match(r"^(`{3,}|~{3,})", stripped)
        blocked = fence is not None or token is not None
        if token:
            if fence is None:
                fence = token[1][0]
            elif token[1][0] == fence:
                fence = None
        rows.append((offset, offset + len(raw), stripped, blocked))
        offset += len(raw)
    return rows


def _title(line):
    cleaned = re.sub(r"^#{1,6}\s+", "", line).strip().rstrip("#").strip()
    label = LABEL.fullmatch(cleaned)
    numbered = NUMBERED.fullmatch(cleaned)
    if label:
        return label[1].strip(), True
    if numbered:
        return numbered[1].strip(), False
    if cleaned != line:
        return cleaned, False
    return None


def _factor_name(title, explicit):
    title = re.sub(r"的(?:计算|定义|构造|构建)$", "", title).strip()
    if not 2 <= len(title) <= 40 or DISTRACTOR.search(title):
        return None
    if re.search(r"[，。；：:=]", title) or re.match(r"^(?:基于|考虑|采用|关于|研究|我们)", title):
        return None
    if not explicit and not re.search(r"(?:因子|指标|比|比率|率|度)$", title):
        return None
    return title


def _literal_expression(body):
    match = re.search(r"^\s*(?:公式|表达式)\s*[:：]\s*([^\n]+)", body, re.MULTILINE)
    if not match:
        return None
    expression = match[1].strip()
    if len(expression) > 120 or not expression.isascii():
        return None
    try:
        tree = ast.parse(expression, mode="eval")
    except (SyntaxError, ValueError):
        return None
    allowed = (ast.Expression, ast.BinOp, ast.UnaryOp, ast.Name, ast.Load,
               ast.Constant, ast.Call, ast.Add, ast.Sub, ast.Mult, ast.Div,
               ast.Pow, ast.USub, ast.UAdd)
    calls = {"lag", "pct_change", "rolling_mean", "rolling_std", "zscore", "rank", "delta", "abs"}
    for node in ast.walk(tree):
        if not isinstance(node, allowed):
            return None
        if isinstance(node, ast.Call) and (not isinstance(node.func, ast.Name) or node.func.id not in calls or node.keywords):
            return None
        if isinstance(node, ast.Constant) and type(node.value) not in (int, float):
            return None
    return expression


def _evidence(text, start, end):
    while start < end and text[start].isspace():
        start += 1
    original_end = end
    end = min(end, start + MAX_QUOTE)
    if end < original_end:
        boundary = text.rfind("\n", start, end)
        if boundary > start + 30:
            end = boundary
    while end > start and text[end - 1].isspace():
        end -= 1
    return {"page": _page_at(text, start, end), "line": text.count("\n", 0, start) + 1,
            "start": start, "end": end, "quote": text[start:end],
            "truncated": bool(text[end:original_end].strip())}


def extract_sections(document: dict | str) -> list[dict]:
    """Discover explicitly titled definitions in a document mapping or raw text.

    Returned candidates are operational extraction results with verbatim evidence,
    nullable expression, rule category and confirmation status. No reference names
    or document hashes participate in discovery.
    """
    if isinstance(document, str):
        document = {"text": document,
                    "source_sha256": hashlib.sha256(document.encode("utf-8")).hexdigest()}
    text = document["text"]
    rows = _lines(text)
    results, seen = [], set()
    for index, (start, _, line, blocked) in enumerate(rows):
        if blocked or PAGE.fullmatch(line):
            continue
        title = _title(line)
        if title is None:
            continue
        value, explicit = title
        body_index = index + 1
        if explicit and not value:
            if body_index >= len(rows) or rows[body_index][3]:
                continue
            value = rows[body_index][2]
            body_index += 1
        name = _factor_name(value, explicit)
        if name is None or normalize_name(name) in seen:
            continue
        end = len(text)
        for next_start, _, next_line, next_blocked in rows[body_index:]:
            if next_blocked or PAGE.fullmatch(next_line) or _title(next_line) is not None:
                end = next_start
                break
        # Bound scanning as well as output, including paragraphs with no next title.
        end = min(end, start + 2000)
        body_start = rows[body_index][0] if body_index < len(rows) else end
        body = text[body_start:end]
        if not DEFINITION.search(body):
            continue
        evidence = _evidence(text, start, end)
        expression = _literal_expression(body)
        results.append({
            "name": name, "expression": expression,
            "expression_status": "literal_unvalidated" if expression is not None else "unavailable_needs_confirmation",
            "extraction_mode": SECTION_METHOD, "status": "needs_confirmation",
            "needs_confirmation": True, "source_sha256": document.get("source_sha256"),
            "evidence": evidence, **classify_candidate(name, evidence["quote"]),
        })
        seen.add(normalize_name(name))
    return results


def validate_references(document, references):
    """Fail closed on a different source or nonliteral/out-of-page short quote."""
    if not references:
        raise ValueError("Reference candidates must not be empty")
    for item in references:
        quote = item.get("quote")
        if item.get("source_sha256") != document.get("source_sha256") or not item.get("source_sha256"):
            raise ValueError("Reference source_sha256 does not match the document")
        if not isinstance(quote, str) or not quote.strip() or len(quote) > MAX_QUOTE:
            raise ValueError("Reference quote must contain 1 to 200 literal characters")
        if not any(page == item.get("page") and quote in document["text"][left:right]
                   for page, left, right in _pages(document["text"])):
            raise ValueError("Reference quote not found on its claimed page: " + item.get("name", ""))
        if not item.get("name") or not item.get("provenance"):
            raise ValueError("Reference name and provenance are required")


def _valid_evidence(text, evidence):
    quote, start, end = (evidence.get(key) for key in ("quote", "start", "end"))
    if not isinstance(quote, str) or not quote.strip() or len(quote) > MAX_QUOTE:
        return False
    if type(start) is not int or type(end) is not int or not 0 <= start < end <= len(text):
        return False
    return (text[start:end] == quote and
            any(page == evidence.get("page") and left <= start < end <= right
                for page, left, right in _pages(text)) and
            evidence.get("line") == text.count("\n", 0, start) + 1)


def score_extractions(document, references, extractions):
    aliases = [{normalize_name(r["name"]), *(normalize_name(a) for a in r.get("aliases", []))}
               for r in references]
    edges = [[index for index, names in enumerate(aliases) if normalize_name(item["name"]) in names]
             for item in extractions]
    owners = {}

    def match(predicted, visited):
        for ref_index in edges[predicted]:
            if ref_index in visited:
                continue
            visited.add(ref_index)
            if ref_index not in owners or match(owners[ref_index], visited):
                owners[ref_index] = predicted
                return True
        return False

    for index in range(len(extractions)):
        match(index, set())
    valid = sum(_valid_evidence(document["text"], item.get("evidence", {})) for item in extractions)
    predicted, reference_count, matched = len(extractions), len(references), len(owners)
    return {
        "predicted_count": predicted, "reference_count": reference_count, "matched_count": matched,
        "precision": matched / predicted if predicted else None,
        "recall": matched / reference_count if reference_count else None,
        "evidence_matched_count": valid, "evidence_match_rate": valid / predicted if predicted else None,
        "missed_references": [r["name"] for i, r in enumerate(references) if i not in owners],
        "unmatched_extractions": [item["name"] for i, item in enumerate(extractions) if i not in owners.values()],
    }


def _table_candidates(document):
    candidates = []
    lines = document["text"].splitlines(keepends=True)
    offsets = [0]
    for line in lines:
        offsets.append(offsets[-1] + len(line))
    for item in extract_table(document["text"]):
        start = offsets[item["evidence"]["line"] - 1]
        quote = item["evidence"]["quote"]
        evidence = _evidence(document["text"], start, start + len(quote))
        candidates.append({**item, "extraction_mode": TABLE_METHOD, "evidence": evidence,
                           "status": "needs_confirmation", "needs_confirmation": True,
                           "source_sha256": document.get("source_sha256"),
                           "expression_status": "literal_unvalidated",
                           **classify_candidate(item["name"], quote)})
    return candidates


def evaluate_document(document, references, dataset_type):
    validate_references(document, references)
    annotated = [{**item, **classify_candidate(item["name"], item["quote"]),
                  "status": "needs_confirmation"} for item in references]
    methods, extractions = [], []
    for method, items in ((TABLE_METHOD, _table_candidates(document)),
                          (SECTION_METHOD, extract_sections(document))):
        methods.append({"method": method, "extraction_mode": method,
                        **score_extractions(document, references, items)})
        extractions.extend(items)
    source = {key: document[key] for key in ("name", "source_type", "source_sha256", "text_sha256",
                                            "characters", "page_count", "warnings") if key in document}
    return {"dataset_type": dataset_type, "document_count": 1, "source_documents": [source],
            "methods": methods, "references": annotated, "extractions": extractions,
            "limitations": list(LIMITATIONS)}


def evaluate_fixtures(split, fixture_directory=None):
    folder = Path(fixture_directory) if fixture_directory else EXAMPLES / "fixtures"
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    reports = []
    for spec in manifest["documents"]:
        if spec["split"] != split:
            continue
        document = load_document(folder / spec["path"])
        refs = [{**ref, "source_sha256": document["source_sha256"], "provenance": manifest["provenance"]}
                for ref in spec["references"]]
        result = evaluate_document(document, refs, manifest["dataset_type"])
        result["document_id"] = spec["id"]
        reports.append(result)
    if not reports:
        raise ValueError("No fixture documents in split: " + split)
    methods = []
    for index, method in enumerate((TABLE_METHOD, SECTION_METHOD)):
        counts = {key: sum(r["methods"][index][key] for r in reports)
                  for key in ("predicted_count", "reference_count", "matched_count", "evidence_matched_count")}
        predicted, expected = counts["predicted_count"], counts["reference_count"]
        methods.append({"method": method, "extraction_mode": method, **counts,
                        "precision": counts["matched_count"] / predicted if predicted else None,
                        "recall": counts["matched_count"] / expected if expected else None,
                        "evidence_match_rate": counts["evidence_matched_count"] / predicted if predicted else None,
                        "per_document": [{"document_id": r["document_id"], **r["methods"][index]} for r in reports]})
    return {"dataset_type": manifest["dataset_type"], "split": split,
            "split_policy": manifest["split_policy"], "document_count": len(reports),
            "source_documents": [dict(r["source_documents"][0], document_id=r["document_id"]) for r in reports],
            "methods": methods,
            "references": [dict(item, document_id=r["document_id"]) for r in reports for item in r["references"]],
            "extractions": [dict(item, document_id=r["document_id"]) for r in reports for item in r["extractions"]],
            "limitations": list(LIMITATIONS)}


def render_markdown(report):
    def number(value):
        return "N/A（分母为0）" if value is None else f"{value:.4f}"

    def cell(value):
        return str(value).replace("|", "\\|").replace("\n", "<br>")

    lines = ["# 抽取与分类本地评测", "", f"数据类型：`{report['dataset_type']}`；文档数：{report['document_count']}。",
             "分类依据为名称关键词或正文明确类别标签，所有候选均待确认。", "",
             "下表仅反映此单文档案例或对应自编样本分组；不代表外部泛化、语言模型表现或金融有效性。", "",
             "| 方法 | 抽取数 | 名称命中/参考数 | Precision | Recall | 原文证据逐字匹配率 |",
             "|---|---:|---:|---:|---:|---:|"]
    for method in report["methods"]:
        lines.append(f"| {method['method']} | {method['predicted_count']} | {method['matched_count']}/{method['reference_count']} | "
                     f"{number(method['precision'])} | {number(method['recall'])} | {number(method['evidence_match_rate'])} |")
    lines.extend(["", "## 实际抽取结果", ""])
    for item in report["extractions"]:
        evidence = item["evidence"]
        lines.extend([f"### {item['name']}", "", f"- 模式：`{item['extraction_mode']}`；页码：{evidence['page']}；状态：`{item['status']}`。",
                      f"- 公式：`{item['expression'] if item['expression'] is not None else 'None'}`；类别：{item['category']}。",
                      f"- 分类依据：`{json.dumps(item['category_basis'], ensure_ascii=False)}`", "", "> " + evidence["quote"].replace("\n", "\n> "), ""])
    lines.extend(["## 参考候选（真实PDF项仍需人工复核）", "", "| 名称 | 页码 | 分类 | 来源 | 短引文 |", "|---|---:|---|---|---|"])
    for ref in report["references"]:
        lines.append("| " + " | ".join(cell(ref[key]) for key in ("name", "page", "category", "provenance", "quote")) + " |")
    lines.extend(["", "## 限制", ""] + ["- " + item for item in report["limitations"]] + [""])
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--pdf", type=Path, help="Local PDF; never copied into output")
    inputs.add_argument("--fixtures", choices=("developer", "held_out_format"), help="Run self-authored offline sample split")
    parser.add_argument("--references", type=Path, default=EXAMPLES / "reference_candidates.json")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        if args.pdf:
            if args.pdf.suffix.lower() != ".pdf":
                raise ValueError("--pdf requires a PDF file")
            document = load_document(args.pdf)
            bundle = json.loads(args.references.read_text(encoding="utf-8"))
            if bundle["source_sha256"] != document["source_sha256"] or bundle["provenance"] != PROVENANCE:
                raise ValueError("PDF source hash or reference provenance mismatch")
            report = evaluate_document(document, bundle["references"], "single_document_pdf_case_study")
            report["reference_metadata"] = {key: value for key, value in bundle.items() if key != "references"}
        else:
            report = evaluate_fixtures(args.fixtures)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.error(str(exc))
    report["software"] = {"python": sys.version.split()[0], "algorithm_version": "deterministic_sections_v1"}
    if args.pdf:
        report["software"]["pymupdf"] = importlib.metadata.version("PyMuPDF")
    report["implementation_sha256"] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    args.output.mkdir(parents=True, exist_ok=True)
    json_path = args.output / "benchmark.json"
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (args.output / "benchmark.md").write_text(render_markdown(report), encoding="utf-8")
    print(json.dumps({"dataset_type": report["dataset_type"], "document_count": report["document_count"],
                      "output": str(json_path.resolve())}, ensure_ascii=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
