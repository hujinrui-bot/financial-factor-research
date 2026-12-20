"""Explainable economic families, separate from lifecycle validity."""

import ast


def classify_factor(candidate):
    expression = candidate.get("expression", "")
    try:
        nodes = list(ast.walk(ast.parse(expression, mode="eval")))
        names = {node.id for node in nodes if isinstance(node, ast.Name)}
    except (SyntaxError, TypeError, ValueError):
        names = set()
    if "operating_cash_flow" in names:
        category, basis = "现金流质量", "公式使用经营现金流，考察现金支持或应计部分"
    elif "net_income" in names or "revenue" in names:
        category, basis = "盈利能力", "公式使用利润或营业收入，考察盈利与经营产出"
    elif "book_equity" in names:
        category, basis = "资本结构", "公式使用账面权益，考察权益与资产结构"
    elif "rolling_std" in names:
        category, basis = "波动风险", "公式显式计算历史窗口标准差"
    elif "volume" in names or "open_interest" in names:
        category, basis = "交易活跃度", "公式使用成交量或持仓量"
    elif "close" in names and names & {"pct_change", "delta", "rolling_mean", "lag", "zscore"}:
        category, basis = "趋势动量", "公式使用价格及其历史变化或滚动位置"
    else:
        category, basis = "待分类", "现有规则不足以确认经济含义，保留人工确认状态"
    return {"category": category, "category_basis": basis,
            "classification_method": "explicit_formula_dependencies_v1",
            "candidate_role": "diagnostic" if candidate.get("name", "").startswith("诊断") else "research"}
