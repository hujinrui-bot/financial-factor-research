"""Executable local backend for evidence-tracked factor research."""

from collections import Counter
from dataclasses import asdict
import hashlib
import json
import os
from pathlib import Path

import numpy as np
import pandas as pd

from . import __version__
from .classification import classify_factor
from .data import FINANCIAL_FIELDS, load_dataset
from .extraction import extract_model, extract_table, load_document
from .formula import Formula, FormulaError
from .reporting import plot_summary, write_reports
from .storage import store_run
from .validation import ValidationConfig, evaluate_factor


def canonical_hash(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False).encode("utf-8")).hexdigest()


def run_pipeline(report_path, data_dir, output_dir, config=None, extractor="table", policy_explicit=False):
    config = config if config is not None else ValidationConfig()
    if not isinstance(config, ValidationConfig):
        raise ValueError("config 必须是 ValidationConfig")
    if extractor not in ("table", "model"):
        raise ValueError("抽取模式必须是 table 或 model")
    panel, manifest = load_dataset(Path(data_dir))
    document = load_document(report_path)
    extracted = extract_table(document["text"]) if extractor == "table" else extract_model(document["text"])
    if not extracted:
        raise ValueError("未抽取到候选因子；规则模式需要因子表格，非结构化正文可使用模型模式")
    if len(extracted) > 100:
        raise ValueError("单次候选超过100，请拆分任务")
    output = Path(output_dir)
    output.mkdir(parents=True, exist_ok=True)
    policy = asdict(config)
    data_hash = canonical_hash(manifest)
    policy_hash = canonical_hash(policy)
    source = {key: value for key, value in document.items() if key != "text"}
    results = []
    extractor_configuration = {"method": extractor, "version": "1.0"}
    if extractor == "model":
        extractor_configuration.update(model=os.getenv("FACTOR_MODEL_NAME", ""), temperature=0,
            endpoint_sha256=hashlib.sha256(os.getenv("FACTOR_MODEL_BASE_URL", "").encode()).hexdigest())
    run_id = "run_" + canonical_hash({"source": source["source_sha256"], "data": data_hash,
        "policy": policy_hash, "policy_explicit": policy_explicit, "extractor": extractor_configuration,
        "candidates": extracted, "engine": __version__})[:20]
    artifact_prefix = "artifacts/" + run_id
    artifact_root = output / artifact_prefix
    artifact_root.mkdir(parents=True, exist_ok=True)
    for name in ("code", "metrics", "values"):
        (artifact_root / name).mkdir(exist_ok=True)
    for target in (output, artifact_root):
        (target / "source.md").write_text(document["text"], encoding="utf-8", newline="\n")
        (target / "policy.json").write_text(json.dumps(policy, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    seen = {}
    candidate_ids = set()
    fields = set(FINANCIAL_FIELDS) | {"close", "volume", "open_interest"}
    for occurrence, candidate in enumerate(extracted):
        candidate_id = "cf_" + canonical_hash([source["source_sha256"], candidate])[:16]
        if candidate_id in candidate_ids:
            candidate_id = "cf_" + canonical_hash([source["source_sha256"], candidate, occurrence])[:16]
        candidate_ids.add(candidate_id)
        row = dict(candidate, candidate_id=candidate_id, evidence_mode=manifest["evidence_mode"],
                   source_sha256=source["source_sha256"], status="pending_confirmation", reasons=[], stages=["extracted"])
        row.update(classify_factor(candidate))
        results.append(row)
        try:
            formula = Formula(candidate["expression"])
        except FormulaError as exc:
            row.update(status="invalid", reasons=[str(exc)])
            continue
        row.update(formula_sha256=formula.signature, required_history=formula.lookback)
        row["stages"].append("standardized")
        if not formula.fields:
            row.update(status="invalid", reasons=["常数公式没有可研究的因子变化"])
            continue
        unmapped = formula.fields - fields
        row["unmapped_fields"] = sorted(unmapped)
        if unmapped:
            row.update(status="pending_data", reasons=["本地数据契约不包含字段: " + ", ".join(sorted(unmapped))])
            continue
        row["field_mapping"] = {name: {"field": name, "source": "financial.csv" if name in FINANCIAL_FIELDS else "market.csv",
            "availability": "published_at <= signal_timestamp" if name in FINANCIAL_FIELDS else "current_or_past_observation"}
            for name in sorted(formula.fields)}
        row["stages"].append("mapped")
        if candidate["direction"] not in (-1, 1):
            row["reasons"] = ["原文未明确方向，需要人工确认；不按测试结果反推方向"]
            continue
        duplicate_key = (formula.signature, candidate["direction"])
        if duplicate_key in seen:
            row.update(status="duplicate", duplicate_of=seen[duplicate_key], reasons=["与已有候选的规范化公式和方向一致"])
            continue
        seen[duplicate_key] = candidate_id
        code = "# 数据证据类型: " + manifest["evidence_mode"] + "\n" + formula.generate_code()
        code_path = artifact_prefix + "/code/" + candidate_id + ".py"
        (output / code_path).write_text(code, encoding="utf-8", newline="\n")
        row.update(code_path=code_path, code_sha256=hashlib.sha256(code.encode("utf-8")).hexdigest())
        try:
            compile(code, code_path, "exec")
            values = formula.execute_generated(panel)
            reference = formula.evaluate(panel)
            if not np.allclose(values, reference, rtol=1e-10, atol=1e-12, equal_nan=True):
                raise ValueError("生成代码与独立公式解释器结果不一致")
            row["stages"].extend(["code_generated", "code_checked", "computed"])
            result = evaluate_factor(panel, values, candidate["direction"], config, seed=manifest.get("seed") or 42)
            daily = result.pop("daily_ic")
            pd.DataFrame(daily, columns=["date", "split", "ic", "rank_ic", "assets"]).to_csv(
                artifact_root / "metrics" / (candidate_id + ".csv"), index=False, lineterminator="\n")
            value_frame = panel[["date", "asset"]].copy()
            value_frame["factor_value"] = values
            value_frame["evidence_mode"] = manifest["evidence_mode"]
            values_path = artifact_prefix + "/values/" + candidate_id + ".csv"
            value_frame.to_csv(output / values_path, index=False, lineterminator="\n")
            row.update(status=result["status"], reasons=result["reasons"], validation=result,
                       value_count=int(values.notna().sum()), values_path=values_path,
                       metrics_path=artifact_prefix + "/metrics/" + candidate_id + ".csv")
            row["stages"].extend(["validated", "judged"])
            if manifest["evidence_mode"] != "synthetic" and (
                    not policy_explicit or config.policy_id.startswith("synthetic")):
                row.update(status="pending_confirmation", reasons=["用户数据已计算指标，但需明确适用的正式阈值策略；不套用演示阈值"])
            if not document["text_integrity_verified"]:
                row.update(status="pending_confirmation", reasons=["转换文档已计算指标，但原文图表与完整性尚需人工核对"])
            if extractor == "model":
                row.update(status="pending_confirmation", reasons=["模型引文已定位，但公式、字段口径及方向的证据支持尚需人工确认"])
        except (ValueError, TypeError, ArithmeticError, KeyError) as exc:
            row.update(status="code_failed", reasons=["本地计算或校验失败: " + str(exc)])
    result = {
        "schema_version": "2.0", "engine_version": __version__, "run_id": run_id,
        "evidence_mode": manifest["evidence_mode"], "extractor": "markdown_table" if extractor == "table" else "configured_model",
        "document": source, "dataset": manifest, "data_sha256": data_hash, "policy_sha256": policy_hash,
        "extractor_configuration": extractor_configuration,
        "policy": policy, "status_counts": dict(Counter(row["status"] for row in results)), "factors": results,
        "category_counts": dict(Counter(row["category"] for row in results)),
        "contract": "local-panel-v1", "all_candidates_preserved": True,
        "artifact_directory": artifact_prefix,
    }
    store_run(output / "factors.sqlite", result)
    for target in (output, artifact_root):
        (target / "result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8", newline="\n")
    (output / "effective_factors.json").write_text(json.dumps({"run_id": run_id,
        "evidence_mode": result["evidence_mode"], "factors": [row for row in results if row["status"] == "valid"]},
        ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    plot_summary(output, results)
    write_reports(output, result)
    return result
