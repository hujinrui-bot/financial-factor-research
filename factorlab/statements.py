"""Annual statement field extraction. No reported ratio implies a return forecast."""

from decimal import Decimal
import math
import re

from lxml import html

from .classification import classify_factor


LABELS = {
    "revenue": ("营业收入", "营业总收入", "total revenue", "total revenues"),
    "net_income": ("净利润", "net income", "net earnings"),
    "total_assets": ("资产总计", "资产合计", "总资产", "total assets"),
    "book_equity": ("股东权益合计", "所有者权益合计", "total stockholders' equity",
                    "total shareholders' equity", "total equity"),
    "liabilities": ("负债合计", "总负债", "total liabilities"),
    "operating_cash_flow": ("经营活动产生的现金流量净额", "net cash from operations",
                            "net cash provided by operating activities", "cash flows from operating activities"),
}
LOOKUP = {label: code for code, labels in LABELS.items() for label in labels}
RATIOS = [
    ("销售净利率", "net_income", "revenue", "每单位收入转化的净利润"),
    ("期末资产净利率", "net_income", "total_assets", "当期利润与期末资产之比，分母不是平均资产"),
    ("经营现金净利比", "operating_cash_flow", "net_income", "利润的经营现金支持程度；亏损时需另行解读"),
    ("经营现金收入比", "operating_cash_flow", "revenue", "每单位收入对应的经营现金净流量"),
    ("权益资产比", "book_equity", "total_assets", "期末资产中账面权益所占比例"),
]
YEAR = re.compile(r"((?:19|20)\d{2})(?:年(?:度)?)?")
NUMBER = re.compile(r"[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?")
SCALE = re.compile(r"(?:金额)?单位[:：]\s*(?:人民币)?\s*(亿元|百万元|万元|千元|元)|\bIn (millions|thousands|billions)\b", re.I)


def clean(text):
    return " ".join(text.split()).replace("’", "'").replace("‘", "'")


def html_tables(content):
    # Parse only static table cells. Ignore external references and never render the source HTML.
    parser = html.HTMLParser(no_network=True, recover=True, encoding="utf-8")
    root = html.fromstring(content, parser=parser)
    for node in root.xpath("//script|//style|//noscript|//template"):
        node.drop_tree()
    tables = []
    for table in root.xpath("//table[not(.//table)]"):
        rows = []
        for row in table.xpath("./tr|./thead/tr|./tbody/tr|./tfoot/tr"):
            cells = []
            for cell in row.xpath("./td|./th"):
                cells.append(clean(cell.text_content()))
                span = cell.get("colspan", "")
                if span.isdecimal() and len(span) <= 2:
                    cells.extend([""] * (int(span) - 1))
            if cells:
                rows.append(cells)
        if rows:
            tables.append(rows)
    return tables


def number(cell):
    text = clean(cell).strip().lstrip("$¥￥").strip()
    if text in {"", "-", "—", "–", "N/A"}:
        return None
    negative = text.startswith("(") and text.endswith(")")
    if negative:
        text = text[1:-1].strip()
    if not NUMBER.fullmatch(text) or len(text) > 32 or (negative and text[:1] in "+-"):
        raise ValueError("财报金额无法解析：" + cell[:60])
    amount = Decimal(text.replace(",", "")) * (-1 if negative else 1)
    return int(amount) if amount == int(amount) else float(amount)


def parse_statements(tables):
    facts, amounts, units, years = [], {}, set(), set()
    used = set()
    matched_rows = 0
    for table_index, table in enumerate(tables, 1):
        # Do not mix isolated note/segment amounts with statement totals.
        fields = {LOOKUP.get(clean(r[0]).lower().rstrip(":：")) for r in table if r}
        selected = set()
        if {"revenue", "net_income"} <= fields:
            selected.update(("revenue", "net_income"))
        if "total_assets" in fields and fields.intersection({"liabilities", "book_equity"}):
            selected.update(("total_assets", "liabilities", "book_equity"))
        if "operating_cash_flow" in fields:
            selected.add("operating_cash_flow")
        if not selected:
            continue
        columns, unit = {}, None
        for row_index, original in enumerate(table, 1):
            row = [clean(value) for value in original]
            if not row:
                continue
            for match in SCALE.finditer(" ".join(row)):
                unit = match[1] or "数量级：" + match[2].lower()
            key = LOOKUP.get(row[0].lower().rstrip(":："))
            if not key:
                year_cells = {i: int(m[1]) for i, value in enumerate(row) if (m := YEAR.fullmatch(value))}
                if year_cells and (row[0] in {"", "科目", "项目", "财年", "报告期"} or
                                   re.match(r"^(?:year[s]? ended|as of|june 30|december 31)", row[0], re.I)):
                    if len(set(year_cells.values())) != len(year_cells):
                        raise ValueError("同一张表含重复年度，请单独提供合并口径报表")
                    columns = year_cells
                continue
            if not columns or key not in selected:
                continue
            if not unit:
                raise ValueError("财报表格缺少单位，请在同一表格中声明金额单位")
            units.add(unit)
            used.add(table_index)
            matched_rows += 1
            for col, year in columns.items():
                years.add(year)
                value = number(row[col]) if col < len(row) else None
                if value is None:
                    continue
                if (year, key) in amounts:
                    if amounts[year, key] != value:
                        raise ValueError(f"{year} 年 {row[0]} 在多个表中冲突，请先确认合并与重述口径")
                    continue
                amounts[year, key] = value
                facts.append(dict(year=year, field=key, label=row[0], value=value, unit=unit,
                                  table=table_index, row=row_index, column=col + 1, raw=row[col]))
    if not matched_rows:
        raise ValueError("找不到带年度列和可识别科目的静态财报表格")
    if len(units) != 1:
        raise ValueError("不同报表的金额单位不一致，不能直接跨表计算")
    ordered = sorted(years, reverse=True)
    checks = {}
    for year in ordered:
        assets, liabilities, equity = (amounts.get((year, k)) for k in ("total_assets", "liabilities", "book_equity"))
        if assets is not None and assets <= 0:
            raise ValueError(f"{year} 年总资产必须为正数")
        if None not in (assets, liabilities, equity):
            if not math.isclose(assets, liabilities + equity, rel_tol=1e-10, abs_tol=1e-8):
                raise ValueError(f"{year} 年资产负债表不平衡，请复核金额与口径")
            status = "matched"
        else:
            status = "missing_inputs"
        checks[str(year)] = {"balance": status}
    ratios = []
    for name, top, bottom, logic in RATIOS:
        values, unavailable = {}, {}
        for year in ordered:
            a, b = amounts.get((year, top)), amounts.get((year, bottom))
            if a is None or b is None or b == 0:
                values[str(year)] = None
                unavailable[str(year)] = "缺少科目" if a is None or b is None else "分母为零"
            else:
                values[str(year)] = a / b
        if all(value is None for value in values.values()):
            continue
        entry = dict(name=name, expression=f"{top}/{bottom}", logic=logic, direction=0,
                     annual_values=values, unavailable=unavailable, extraction_mode="derived_annual_ratio",
                     source_facts=[fact for fact in facts if fact["field"] in (top, bottom)])
        ratios.append({**entry, **classify_factor(entry)})
    if not ratios:
        raise ValueError("识别到科目，但缺少同年且分母非零的成对数据")
    return dict(years=ordered, unit=units.pop(), facts=facts, checks=checks,
                tables_used=sorted(used), ratios=ratios)


def statement_document(content):
    tables = html_tables(content)
    statements = parse_statements(tables)
    lines = [f"表{f['table']} 行{f['row']} 列{f['column']} | {f['year']} | {f['label']} | {f['raw']}"
             for f in statements["facts"]]
    for ratio in statements["ratios"]:
        index = statements["facts"].index(ratio["source_facts"][0])
        ratio["evidence"] = dict(quote=lines[index], line=index + 1, page=None)
    return "\n".join(lines), statements
