#!/usr/bin/env python3
"""Static code checker for factor code generation.

Performs AST-based static analysis on generated factor code and outputs
check results (passed, errors, warnings) along with the code SHA-256.

Usage:
    python scripts/static_check.py \\
        --code-file ./temp_code.py \\
        --factor-file ./temp_factor.json
"""
import argparse
import ast
import hashlib
import json
import re
import sys

# Allowed ctx attributes (from the AI factor writing guide)
ALLOWED_CTX_ATTRS = {
    "market_data",
    "history",
    "most_active_bond",
    "bonds_by_year",
    "code",
    "date",
}

# Allowed frequency values
ALLOWED_FREQUENCIES = {"daily", "tick"}

# Allowed universe values
ALLOWED_UNIVERSES = {"bond", "future"}

# Runtime-injected names (available without import, per guide section 5.5 & 7.2)
RUNTIME_INJECTED = {"pd", "np", "math"}

# Allowed fields by universe (from guide section 4)
BOND_FIELDS = {
    "close", "dirty", "open", "high", "low",
    "ytm", "volume", "code", "date",
}
FUTURE_FIELDS = {
    "close", "open", "high", "low",
    "volume", "total_volume", "open_interest", "total_open_interest",
}

# Forbidden keywords (factor evaluation / trading concepts)
FORBIDDEN_KEYWORDS = [
    "IC",
    "ICIR",
    "backtest",
    "sharpe",
    "max_drawdown",
    "portfolio",
    "signal",
]

# Forbidden regex patterns (network, file, database, system)
FORBIDDEN_PATTERNS = [
    (r"\brequests\b", "requests library (network access)"),
    (r"\bsubprocess\b", "subprocess (system commands)"),
    (r"(?<!\.)\bopen\s*\(", "file open() call"),
    (r"\bsocket\b", "socket (network access)"),
    (r"\burllib\b", "urllib (network access)"),
    (r"\bhttp\b", "http module"),
    (r"\bconnect\s*\(", "database connect"),
    (r"\bcursor\b", "database cursor"),
    (r"\bexecute\s*\(", "database execute"),
    (r"\bcommit\s*\(", "database commit"),
    (r"\beval\s*\(", "eval (code injection)"),
    (r"\bexec\s*\(", "exec (code injection)"),
    (r"\b__import__\s*\(", "dynamic import"),
    (r"\bos\.system\b", "os.system"),
    (r"\bpopen\b", "popen"),
    (r"\bshutil\b", "shutil (file operations)"),
    (r"\bpickle\b", "pickle (serialization)"),
    (r"\bctypes\b", "ctypes (foreign function)"),
    (r"\bimportlib\b", "importlib (dynamic import)"),
]


def _extract_mapped_fields(field_mappings):
    """Return set of field names from field_mappings entries."""
    fields = set()
    for fm in field_mappings:
        if isinstance(fm, dict):
            f = fm.get("field") or fm.get("field_name") or fm.get("data_field")
            if f:
                fields.add(f)
    return fields


def _get_decorator_info(func_node):
    """Extract @factor decorator info from a FunctionDef AST node.

    Returns (has_factor: bool, frequency: str|None, decorator_kwargs: dict).
    """
    has_factor = False
    frequency = None
    kwargs = {}
    for dec in func_node.decorator_list:
        # @factor(frequency="daily", ...)
        if isinstance(dec, ast.Call):
            if isinstance(dec.func, ast.Name) and dec.func.id == "factor":
                has_factor = True
                for kw in dec.keywords:
                    if kw.arg == "frequency":
                        if isinstance(kw.value, ast.Constant):
                            frequency = kw.value.value
                    elif kw.arg and isinstance(kw.value, ast.Constant):
                        kwargs[kw.arg] = kw.value.value
        # @factor (bare, no call)
        elif isinstance(dec, ast.Name) and dec.id == "factor":
            has_factor = True
    return has_factor, frequency, kwargs


def _get_subscript_key(slice_node):
    """Extract string key from a subscript slice node.

    Handles both Python 3.8 (ast.Index) and 3.9+ (direct value).
    """
    if isinstance(slice_node, ast.Constant):
        return slice_node.value if isinstance(slice_node.value, str) else None
    # Python 3.8 compatibility
    if hasattr(ast, "Index") and isinstance(slice_node, ast.Index):
        return _get_subscript_key(slice_node.value)
    return None


def _track_dataframe_vars(tree):
    """Find variables assigned from ctx.market_data() or ctx.history() calls.

    Returns dict: var_name -> {"source": str, "universe": str|None}
    """
    df_vars = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            if isinstance(node.value, ast.Call):
                call = node.value
                if (
                    isinstance(call.func, ast.Attribute)
                    and isinstance(call.func.value, ast.Name)
                    and call.func.value.id == "ctx"
                ):
                    method = call.func.attr
                    if method in ("market_data", "history"):
                        universe = None
                        for kw in call.keywords:
                            if kw.arg == "universe":
                                if isinstance(kw.value, ast.Constant):
                                    universe = kw.value.value
                        for target in node.targets:
                            if isinstance(target, ast.Name):
                                df_vars[target.id] = {
                                    "source": method,
                                    "universe": universe,
                                }
    return df_vars


def _check_field_access(tree, df_vars):
    """Check all field accesses on tracked DataFrame variables.

    Returns list of warning dicts with var_name, field, and allowed_fields.
    """
    issues = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Subscript):
            # Pattern 1: var["close"]
            if isinstance(node.value, ast.Name) and node.value.id in df_vars:
                field = _get_subscript_key(node.slice)
                if field:
                    var_info = df_vars[node.value.id]
                    issues.append({
                        "var": node.value.id,
                        "field": field,
                        "universe": var_info["universe"],
                    })

            # Pattern 2: var.loc[code, "ytm"]
            elif (
                isinstance(node.value, ast.Attribute)
                and isinstance(node.value.value, ast.Name)
                and node.value.value.id in df_vars
                and node.value.attr == "loc"
            ):
                if isinstance(node.slice, ast.Tuple) and len(node.slice.elts) >= 2:
                    field = _get_subscript_key(node.slice.elts[1])
                    if field:
                        var_info = df_vars[node.value.value.id]
                        issues.append({
                            "var": node.value.value.id,
                            "field": field,
                            "universe": var_info["universe"],
                        })

            # Pattern 3: var.iloc[0] -- no field to check
    return issues


def _check_universe_args(tree):
    """Check universe arguments in ctx.market_data() and ctx.history() calls.

    Returns list of (call_method, universe_value) tuples for invalid universes.
    """
    issues = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            if (
                isinstance(node.func, ast.Attribute)
                and isinstance(node.func.value, ast.Name)
                and node.func.value.id == "ctx"
                and node.func.attr in ("market_data", "history")
            ):
                for kw in node.keywords:
                    if kw.arg == "universe":
                        if isinstance(kw.value, ast.Constant):
                            universe = kw.value.value
                            if universe not in ALLOWED_UNIVERSES:
                                issues.append((node.func.attr, universe))
    return issues


def _check_duplicate_instruments(calc_funcs):
    """Detect provably identical instrument requests in straight-line code."""
    errors = []

    def instrument_key(expr, bindings):
        if isinstance(expr, ast.Name):
            return bindings.get(expr.id)
        if isinstance(expr, ast.Constant) and isinstance(expr.value, str):
            return ("literal", expr.value)
        if (isinstance(expr, ast.Call) and isinstance(expr.func, ast.Attribute)
                and isinstance(expr.func.value, ast.Name) and expr.func.value.id == "ctx"
                and expr.func.attr == "most_active_bond"
                and all(kw.arg is not None for kw in expr.keywords)):
            values = expr.args + [kw.value for kw in expr.keywords]
            if all(isinstance(value, ast.Constant) for value in values):
                return (
                    "most_active_bond",
                    tuple(ast.dump(arg) for arg in expr.args),
                    tuple(sorted((kw.arg, ast.dump(kw.value)) for kw in expr.keywords)),
                )
        return None

    for func in calc_funcs:
        bindings = {}
        for statement in func.body:
            # Branch-dependent assignments cannot be resolved statically here.
            if not isinstance(statement, (ast.Assign, ast.AnnAssign, ast.Expr)):
                for child in ast.walk(statement):
                    if isinstance(child, ast.Name) and isinstance(child.ctx, ast.Store):
                        bindings.pop(child.id, None)
                continue
            expr = statement.value
            if (isinstance(expr, ast.Call) and isinstance(expr.func, ast.Attribute)
                    and isinstance(expr.func.value, ast.Name) and expr.func.value.id == "ctx"
                    and expr.func.attr in ("market_data", "history")):
                for keyword in expr.keywords:
                    if keyword.arg == "codes" and isinstance(keyword.value, (ast.List, ast.Tuple)):
                        seen = set()
                        for item in keyword.value.elts:
                            key = instrument_key(item, bindings)
                            if key is not None:
                                if key in seen:
                                    errors.append(
                                        "DUPLICATE_INSTRUMENT at line " + str(expr.lineno)
                                        + ": codes select the same instrument more than once; "
                                        "separate instruments require a supported selector or explicit mapping"
                                    )
                                seen.add(key)
            if isinstance(statement, (ast.Assign, ast.AnnAssign)):
                targets = statement.targets if isinstance(statement, ast.Assign) else [statement.target]
                key = instrument_key(expr, bindings)
                for target in targets:
                    for child in ast.walk(target):
                        if isinstance(child, ast.Name) and isinstance(child.ctx, ast.Store):
                            bindings.pop(child.id, None)
                    if isinstance(target, ast.Name) and key is not None:
                        bindings[target.id] = key
    return errors


def static_check(code, factor):
    """Run all static checks on generated factor code.

    Args:
        code: str, the Python source code of the factor.
        factor: dict, the factor metadata (variables, field_mappings, etc.)

    Returns:
        dict with keys: passed, errors, warnings, code_sha256
    """
    errors = []
    warnings = []

    code_sha256 = hashlib.sha256(code.encode("utf-8")).hexdigest()

    # --- 1. Python syntax check ---
    try:
        tree = ast.parse(code)
    except SyntaxError as e:
        errors.append(f"Syntax error: line {e.lineno}: {e.msg}")
        return {
            "passed": False,
            "errors": errors,
            "warnings": warnings,
            "code_sha256": code_sha256,
        }

    # --- 2. Exactly one def calc(ctx) ---
    calc_funcs = [
        n for n in ast.walk(tree)
        if isinstance(n, ast.FunctionDef) and n.name == "calc"
    ]
    if len(calc_funcs) == 0:
        errors.append("Missing 'def calc(ctx)' function")
    elif len(calc_funcs) > 1:
        errors.append(
            f"Found {len(calc_funcs)} 'def calc' functions, expected exactly 1"
        )

    # Check calc parameter is exactly (ctx)
    for func in calc_funcs:
        args = func.args
        all_args = args.posonlyargs + args.args
        if len(all_args) != 1 or all_args[0].arg != "ctx":
            errors.append(
                "def calc must have exactly one parameter named 'ctx'"
            )

    errors.extend(_check_duplicate_instruments(calc_funcs))

    # --- 3. @factor decorator with valid frequency ---
    has_factor_decorator = False
    frequency = None
    decorator_kwargs = {}
    for func in calc_funcs:
        hf, freq, kwargs = _get_decorator_info(func)
        if hf:
            has_factor_decorator = True
            frequency = freq
            decorator_kwargs.update(kwargs)

    if not has_factor_decorator:
        errors.append("Missing @factor decorator on calc function")
    else:
        if frequency is None:
            errors.append("@factor decorator missing 'frequency' parameter")
        elif frequency not in ALLOWED_FREQUENCIES:
            errors.append(
                f"Invalid frequency '{frequency}'; "
                f"must be one of {sorted(ALLOWED_FREQUENCIES)}"
            )

    # --- 4. No other @factor-decorated functions ---
    other_decorated = []
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef) and node.name != "calc":
            hf, _, _ = _get_decorator_info(node)
            if hf:
                other_decorated.append(node.name)
    if other_decorated:
        errors.append(
            f"Other @factor-decorated functions found: {other_decorated}. "
            "Only 'calc' should be decorated with @factor"
        )

    # --- 5. Import checking ---
    # pandas/numpy/math are runtime-injected (pd, np, math); importing them
    # causes errors per guide section 7.2. All other imports are forbidden.
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                name = alias.name
                if name in ("pandas", "numpy", "math"):
                    injected = {"pandas": "pd", "numpy": "np", "math": "math"}
                    errors.append(
                        f"Do not import '{name}'; it is runtime-injected as "
                        f"'{injected[name]}' (per guide section 7.2). "
                        f"Use '{injected[name]}' directly without import."
                    )
                else:
                    errors.append(
                        f"Import not allowed: import {name} "
                        "(only pd/np/math are available, runtime-injected)"
                    )
        elif isinstance(node, ast.ImportFrom):
            module = node.module or ""
            names = [a.name for a in node.names]
            if module in ("pandas", "numpy", "math"):
                errors.append(
                    f"Do not import from '{module}'; it is runtime-injected. "
                    "Use pd/np/math directly without import."
                )
            else:
                errors.append(
                    f"Import not allowed: from {module} import {names} "
                    "(only pd/np/math are available, runtime-injected)"
                )

    # --- 6. Check ctx attribute access ---
    ctx_attrs_used = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Attribute):
            if isinstance(node.value, ast.Name) and node.value.id == "ctx":
                ctx_attrs_used.add(node.attr)

    forbidden_attrs = ctx_attrs_used - ALLOWED_CTX_ATTRS
    if forbidden_attrs:
        errors.append(
            f"Forbidden ctx attributes: {sorted(forbidden_attrs)}. "
            f"Allowed: {sorted(ALLOWED_CTX_ATTRS)}"
        )

    # --- 7. Universe validation ---
    universe_issues = _check_universe_args(tree)
    for method, universe in universe_issues:
        errors.append(
            f"Invalid universe '{universe}' in ctx.{method}(); "
            f"must be one of {sorted(ALLOWED_UNIVERSES)}"
        )

    # --- 8. Field access validation ---
    df_vars = _track_dataframe_vars(tree)
    field_issues = _check_field_access(tree, df_vars)
    field_mappings = factor.get("field_mappings", []) or []
    mapped_fields = _extract_mapped_fields(field_mappings)

    for fi in field_issues:
        field = fi["field"]
        universe = fi["universe"]

        # Check against universe-specific allowed fields
        if universe == "bond":
            allowed = BOND_FIELDS
        elif universe == "future":
            allowed = FUTURE_FIELDS
        else:
            # Unknown universe, can't validate
            continue

        if field not in allowed:
            errors.append(
                f"Field '{field}' is not a valid {universe} field. "
                f"Allowed {universe} fields: {sorted(allowed)}"
            )

        # Cross-check with field_mappings (warning level)
        if mapped_fields and field not in mapped_fields:
            warnings.append(
                f"Field '{field}' accessed on '{fi['var']}' but not found "
                f"in field_mappings for this factor"
            )

    # --- 9. Forbidden regex patterns ---
    for pattern, desc in FORBIDDEN_PATTERNS:
        if re.search(pattern, code):
            errors.append(f"Forbidden pattern detected: {desc}")

    # --- 10. Forbidden keywords (IC, ICIR, backtest, etc.) ---
    for kw in FORBIDDEN_KEYWORDS:
        if re.search(r"\b" + re.escape(kw) + r"\b", code):
            errors.append(
                f"Forbidden keyword: '{kw}' "
                "(not allowed in factor code)"
            )

    # --- 11. Class definitions not allowed ---
    classes = [n for n in ast.walk(tree) if isinstance(n, ast.ClassDef)]
    if classes:
        errors.append(
            f"Class definitions not allowed: {[c.name for c in classes]}"
        )

    # --- 12. Global / nonlocal statements not allowed ---
    for node in ast.walk(tree):
        if isinstance(node, (ast.Global, ast.Nonlocal)):
            errors.append("global/nonlocal statements not allowed")

    # --- 13. calc_threshold check (warning level) ---
    if "calc_threshold" in code:
        definition = factor.get("definition", "") or ""
        formula = factor.get("formula", "") or ""
        if (
            "calc_threshold" not in definition
            and "calc_threshold" not in formula
        ):
            warnings.append(
                "calc_threshold found in code but not in factor definition "
                "or formula; verify it is from standardized definition or "
                "formal validation config"
            )

    # --- 14. Return statement check (warning level) ---
    has_return = any(
        isinstance(node, ast.Return) for node in ast.walk(tree)
    )
    if not has_return:
        warnings.append("No return statement found in code")

    # --- 15. Empty DataFrame guard check (warning level) ---
    has_empty_check = (
        ".empty" in code
        or "len(" in code
        or "if not " in code
    )
    if not has_empty_check:
        warnings.append(
            "No empty data guard detected; consider adding "
            "'if df.empty: return None' or 'if len(df) < N: return None'"
        )

    # --- 16. Check for calls to undefined non-builtin functions ---
    defined_names = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef):
            defined_names.add(node.name)

    # Names that are always available (builtins + runtime-injected)
    builtin_names = {
        "len", "max", "min", "abs", "sum", "round", "float", "int",
        "str", "bool", "list", "dict", "set", "tuple", "range",
        "sorted", "reversed", "enumerate", "zip", "map", "filter",
        "any", "all", "isinstance", "type", "print", "None", "True",
        "False", "ValueError", "TypeError", "KeyError", "IndexError",
        "ZeroDivisionError", "Exception", "StopIteration",
    }
    allowed_names = builtin_names | RUNTIME_INJECTED | {"factor"}

    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name):
                fname = node.func.id
                if fname not in defined_names and fname not in allowed_names:
                    warnings.append(
                        f"Call to undefined function '{fname}'; "
                        "verify it is not another factor"
                    )

    passed = len(errors) == 0

    return {
        "passed": passed,
        "errors": errors,
        "warnings": warnings,
        "code_sha256": code_sha256,
    }


def main():
    parser = argparse.ArgumentParser(
        description="Static code checker for factor code generation"
    )
    parser.add_argument(
        "--code-file",
        required=True,
        help="Path to generated factor code file",
    )
    parser.add_argument(
        "--factor-file",
        required=True,
        help="Path to factor metadata JSON file",
    )
    args = parser.parse_args()

    with open(args.code_file, "r", encoding="utf-8") as f:
        code = f.read()

    with open(args.factor_file, "r", encoding="utf-8") as f:
        factor = json.load(f)

    result = static_check(code, factor)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
