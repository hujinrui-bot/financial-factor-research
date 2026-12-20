"""Restricted, causal factor expressions and a canonical Python code generator."""

import ast
import hashlib
import math
import operator
from types import SimpleNamespace

import numpy as np
import pandas as pd


FUNCTIONS = {"lag", "pct_change", "rolling_mean", "rolling_std", "zscore", "rank", "delta"}
OPERATORS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv}


class FormulaError(ValueError):
    pass


def _clean(value, panel):
    if not isinstance(value, pd.Series):
        value = pd.Series(value, index=panel.index, dtype=float)
    return pd.to_numeric(value, errors="coerce").replace([np.inf, -np.inf], np.nan).astype(float)


def _functions(panel):
    def lag(value, window):
        return value.groupby(panel["asset"], sort=False).shift(window)

    def rolling_mean(value, window):
        return value.groupby(panel["asset"], sort=False).transform(
            lambda group: group.rolling(window, min_periods=window).mean()
        )

    def rolling_std(value, window):
        return value.groupby(panel["asset"], sort=False).transform(
            lambda group: group.rolling(window, min_periods=window).std(ddof=1)
        )

    return {
        "lag": lag,
        "pct_change": lambda value, window: value / lag(value, window) - 1,
        "rolling_mean": rolling_mean,
        "rolling_std": rolling_std,
        "zscore": lambda value, window: (value - rolling_mean(value, window)) / rolling_std(value, window),
        "rank": lambda value: value.groupby(panel["date"], sort=False).rank(method="average", pct=True),
        "delta": lambda value, window: value - lag(value, window),
    }


def factor(**metadata):
    def decorate(function):
        function.factor_metadata = metadata
        return function
    return decorate


class Formula:
    def __init__(self, expression):
        if not isinstance(expression, str) or not expression.strip() or len(expression) > 1000:
            raise FormulaError("公式必须是长度不超过 1000 的非空文本")
        self.expression = expression.strip()
        try:
            self.tree = ast.parse(self.expression, mode="eval")
        except SyntaxError as exc:
            raise FormulaError("公式语法错误") from exc
        if sum(1 for _ in ast.walk(self.tree)) > 128:
            raise FormulaError("公式过于复杂")
        self.fields = set()
        self.functions = set()
        self.lookback = self._validate(self.tree.body, 0)
        if self.lookback > 1000:
            raise FormulaError("累计历史窗口超过 1000")
        self.signature = hashlib.sha256(ast.dump(self.tree, include_attributes=False).encode()).hexdigest()

    def _validate(self, node, depth):
        if depth > 24:
            raise FormulaError("公式嵌套过深")
        if isinstance(node, ast.Name):
            if node.id.startswith("_") or node.id in FUNCTIONS:
                raise FormulaError("非法字段名")
            self.fields.add(node.id)
            return 1
        if isinstance(node, ast.Constant):
            if (type(node.value) not in (int, float)
                    or abs(node.value) > 1e15 or not math.isfinite(node.value)):
                raise FormulaError("常量必须是合理范围内的有限数值")
            return 1
        if isinstance(node, ast.BinOp) and type(node.op) in OPERATORS:
            return max(self._validate(node.left, depth + 1), self._validate(node.right, depth + 1))
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            return self._validate(node.operand, depth + 1)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in FUNCTIONS:
            name = node.func.id
            if node.keywords or len(node.args) != (1 if name == "rank" else 2):
                raise FormulaError("函数参数不符合规范: " + name)
            if not any(isinstance(child, ast.Name) and child.id not in FUNCTIONS
                       for child in ast.walk(node.args[0])):
                raise FormulaError("窗口函数需要字段或序列表达式")
            history = self._validate(node.args[0], depth + 1)
            self.functions.add(name)
            if name == "rank":
                return history
            window = node.args[1]
            if (not isinstance(window, ast.Constant) or type(window.value) is not int
                    or not 1 <= window.value <= 252):
                raise FormulaError("窗口必须是 1 至 252 的正整数，禁止未来数据引用")
            return history + window.value if name in ("lag", "pct_change", "delta") else history + window.value - 1
        raise FormulaError("不允许的表达式，仅支持算术与白名单窗口函数")

    def _prepare(self, panel):
        missing = ({"asset", "date"} | self.fields) - set(panel.columns)
        if missing:
            raise FormulaError("缺少字段: " + ", ".join(sorted(missing)))
        if panel.duplicated(["asset", "date"]).any():
            raise FormulaError("同一资产日期重复")
        if not panel.groupby("asset", sort=False)["date"].apply(lambda dates: dates.is_monotonic_increasing).all():
            raise FormulaError("每个资产必须按日期升序，防止时间错位")

    def evaluate(self, panel):
        self._prepare(panel)
        functions = _functions(panel)

        def visit(node):
            if isinstance(node, ast.Constant):
                return node.value
            if isinstance(node, ast.Name):
                return panel[node.id]
            if isinstance(node, ast.BinOp):
                return _clean(OPERATORS[type(node.op)](visit(node.left), visit(node.right)), panel)
            if isinstance(node, ast.UnaryOp):
                return -visit(node.operand) if isinstance(node.op, ast.USub) else visit(node.operand)
            return _clean(functions[node.func.id](*[visit(arg) for arg in node.args]), panel)

        with np.errstate(divide="ignore", invalid="ignore", over="ignore"):
            return _clean(visit(self.tree.body), panel)

    def generate_code(self):
        fields = self.fields

        class FieldReferences(ast.NodeTransformer):
            def visit_Name(self, node):
                if node.id in fields:
                    return ast.copy_location(ast.Subscript(
                        value=ast.Name(id="panel", ctx=ast.Load()),
                        slice=ast.Constant(node.id), ctx=ast.Load()), node)
                return node

            def visit_BinOp(self, node):
                self.generic_visit(node)
                return ast.copy_location(ast.Call(func=ast.Name(id="_clean", ctx=ast.Load()),
                    args=[node, ast.Name(id="panel", ctx=ast.Load())], keywords=[]), node)

            def visit_Call(self, node):
                self.generic_visit(node)
                return ast.copy_location(ast.Call(func=ast.Name(id="_clean", ctx=ast.Load()),
                    args=[node, ast.Name(id="panel", ctx=ast.Load())], keywords=[]), node)

        tree = FieldReferences().visit(ast.parse(self.expression, mode="eval"))
        expression = ast.unparse(ast.fix_missing_locations(tree))
        lines = [
            "# 此代码由已校验公式生成；不是任意 Python 执行入口。",
            "from factorlab.formula import factor, _functions, _clean", "",
            f"@factor(frequency='daily', formula_sha256={self.signature!r})",
            "def calc(ctx):", "    panel = ctx.panel", "    functions = _functions(panel)",
        ]
        lines.extend(f"    {name} = functions[{name!r}]" for name in sorted(self.functions))
        lines.extend([f"    result = {expression}", "    return _clean(result, panel)", ""])
        return "\n".join(lines)

    def execute_generated(self, panel):
        self._prepare(panel)
        # Execute only our regenerated canonical template, never a supplied Python file.
        namespace = {}
        source = self.generate_code()
        with np.errstate(divide="ignore", invalid="ignore", over="ignore"):
            exec(compile(source, "<canonical-factor>", "exec"), namespace)
            return namespace["calc"](SimpleNamespace(panel=panel))
