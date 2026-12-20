#!/usr/bin/env python3
"""
Factor effectiveness judgment script.
Reads input JSON, applies threshold policies and priority rules, outputs judgment results.
Usage: python scripts/judge.py --input <input.json>
"""

import argparse
import json
import math
import sys


def is_finite_number(value):
    return (isinstance(value, (int, float)) and not isinstance(value, bool)
            and (isinstance(value, int) or math.isfinite(value)))


def json_safe(value):
    """Use null for non-finite diagnostics; raw responses remain referenced separately."""
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, dict):
        return {key: json_safe(item) for key, item in value.items()}
    if isinstance(value, list):
        return [json_safe(item) for item in value]
    return value


def policy_errors(policy):
    errors = []
    for field in ("threshold_policy_id", "threshold_policy_version"):
        value = policy.get(field)
        if not isinstance(value, str) or not value.strip():
            errors.append(field + " must be a non-empty string")

    rules = policy.get("rules")
    if not isinstance(rules, list) or not rules:
        errors.append("rules must contain at least one metric threshold rule")
    else:
        for index, rule in enumerate(rules):
            if (not isinstance(rule, dict)
                    or not isinstance(rule.get("metric"), str)
                    or not rule["metric"].strip()
                    or rule.get("operator", ">=") not in (">=", ">", "<=", "<", "==", "!=")
                    or not is_finite_number(rule.get("threshold"))
                    or not isinstance(rule.get("use_absolute_value", False), bool)):
                errors.append("invalid metric rule at index " + str(index))

    required = policy.get("required_metrics", [])
    if (not isinstance(required, list)
            or any(not isinstance(name, str) or not name.strip() for name in required)):
        errors.append("required_metrics must be a list of non-empty strings")

    minimum_count = policy.get("minimum_sample_count")
    if minimum_count is not None and (
            type(minimum_count) is not int or minimum_count < 0):
        errors.append("minimum_sample_count must be a non-negative integer")
    minimum_coverage = policy.get("minimum_coverage")
    if minimum_coverage is not None and (
            not is_finite_number(minimum_coverage) or not 0 <= minimum_coverage <= 1):
        errors.append("minimum_coverage must be a finite number between 0 and 1")
    return errors


def find_factor_results(results_list, candidate_factor_id):
    """Find all results for a given candidate_factor_id in a list."""
    return [r for r in results_list if r.get("candidate_factor_id") == candidate_factor_id]


def collect_candidate_ids(input_data):
    """Collect all unique candidate_factor_ids from all result arrays."""
    ids = set()
    for key in ["precheck_results", "data_mapping_results", "code_results", "validation_results"]:
        for item in input_data.get(key, []):
            cid = item.get("candidate_factor_id")
            if cid is not None:
                ids.add(cid)
    return sorted(ids)


def match_threshold_policies(scope, threshold_policies):
    """Match threshold policies by factor_type + asset_class + frequency + forecast_horizon."""
    matches = []
    for policy in threshold_policies:
        ps = policy.get("scope", {})
        if (ps.get("factor_type") == scope.get("factor_type") and
                ps.get("asset_class") == scope.get("asset_class") and
                ps.get("frequency") == scope.get("frequency") and
                ps.get("forecast_horizon") == scope.get("forecast_horizon")):
            matches.append(policy)
    return matches


def compare_values(actual, operator, threshold, use_absolute_value=False):
    """Compare actual value against threshold using the given operator."""
    if not is_finite_number(actual) or not is_finite_number(threshold):
        return False
    value = abs(actual) if use_absolute_value else actual
    if operator == ">=":
        return value >= threshold
    elif operator == ">":
        return value > threshold
    elif operator == "<=":
        return value <= threshold
    elif operator == "<":
        return value < threshold
    elif operator == "==":
        return value == threshold
    elif operator == "!=":
        return value != threshold
    return False


def has_non_empty(value):
    """Check if a value is non-empty (not None, not empty string, not empty container)."""
    if value is None:
        return False
    if isinstance(value, str) and value.strip() == "":
        return False
    if isinstance(value, (dict, list)) and len(value) == 0:
        return False
    return True


def get_scope_from_results(precheck_r, data_mapping_r, code_r, validation_r):
    """Extract scope from the first available result that has one."""
    for r in [validation_r, precheck_r, data_mapping_r, code_r]:
        if r and r.get("scope"):
            return r["scope"]
    return {}


def determine_final_status(input_data, candidate_factor_id):
    """
    Determine final status for a candidate factor based on upstream results
    and threshold policy rules, following the deterministic priority chain.

    Returns: (final_status, decision_reasons, rule_results,
              judgment_input_snapshot, threshold_policy_id, threshold_policy_version)
    """
    decision_reasons = []
    rule_results = []
    judgment_input_snapshot = {
        "validation_job_id": None,
        "validation_run_id": None,
        "metric_definition_version": None,
        "platform_response_ref": None,
        "platform_response_sha256": None,
        "sample_count": None,
        "coverage": None,
        "metrics": {}
    }
    threshold_policy_id = None
    threshold_policy_version = None

    # Gather upstream results for this factor
    precheck = find_factor_results(input_data.get("precheck_results", []), candidate_factor_id)
    data_mapping = find_factor_results(input_data.get("data_mapping_results", []), candidate_factor_id)
    code = find_factor_results(input_data.get("code_results", []), candidate_factor_id)
    validation = find_factor_results(input_data.get("validation_results", []), candidate_factor_id)

    precheck_r = precheck[0] if precheck else None
    data_mapping_r = data_mapping[0] if data_mapping else None
    code_r = code[0] if code else None
    validation_r = validation[0] if validation else None

    threshold_policies = input_data.get("threshold_policies", [])

    # ---- Priority 1: precheck rejected_logic -> invalid ----
    if precheck_r and precheck_r.get("status") == "rejected_logic":
        decision_reasons.append(
            "标准化预检判定为 rejected_logic: " + precheck_r.get("reason", "存在确定性逻辑缺陷")
        )
        return ("invalid", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Priority 2: formula/direction/type/caliber pending -> pending_confirmation ----
    if precheck_r and precheck_r.get("status") == "pending_confirmation":
        pending_fields = precheck_r.get("pending_fields", [])
        reason = precheck_r.get("reason", "公式、方向、类型或口径待确认")
        if pending_fields:
            reason += " (待确认: " + ", ".join(pending_fields) + ")"
        decision_reasons.append(reason)
        return ("pending_confirmation", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Priority 3: data_mapping partial/unavailable or code pending_data -> pending_data ----
    if data_mapping_r and data_mapping_r.get("status") in ("partial", "unavailable"):
        decision_reasons.append(
            "数据映射状态为 " + data_mapping_r.get("status") + ": " +
            data_mapping_r.get("reason", "数据不完整")
        )
        return ("pending_data", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    if code_r and code_r.get("status") == "pending_data":
        decision_reasons.append(
            "代码状态为 pending_data: " + code_r.get("reason", "等待数据")
        )
        return ("pending_data", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Priority 4: code generation_failed -> code_failed ----
    if code_r and code_r.get("status") == "generation_failed":
        decision_reasons.append(
            "代码生成失败: " + code_r.get("reason", "generation_failed")
        )
        return ("code_failed", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Priority 5: data_mapping or validation platform_failed -> platform_failed ----
    if data_mapping_r and data_mapping_r.get("status") == "platform_failed":
        decision_reasons.append(
            "数据映射平台失败: " + data_mapping_r.get("reason", "platform_failed")
        )
        return ("platform_failed", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    if validation_r and validation_r.get("platform_status") == "platform_failed":
        decision_reasons.append(
            "验证接口平台失败: " + validation_r.get("reason", "platform_failed")
        )
        return ("platform_failed", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Priority 6: code generated but platform not returned terminal -> pending_validation ----
    if code_r and code_r.get("status") in ("generated", "code_ready"):
        if not validation_r:
            decision_reasons.append("代码已生成但平台任务尚未提交")
            return ("pending_validation", decision_reasons, rule_results, judgment_input_snapshot,
                    threshold_policy_id, threshold_policy_version)

    if validation_r:
        val_status = validation_r.get("platform_status", "")
        if val_status in ("not_submitted", "pending", "running", "queued", "submitted"):
            decision_reasons.append(
                "平台任务尚未返回终态 (状态: " + val_status + "): " +
                validation_r.get("reason", "")
            )
            return ("pending_validation", decision_reasons, rule_results, judgment_input_snapshot,
                    threshold_policy_id, threshold_policy_version)

    # ---- Priority 7: platform compile_failed/runtime_failed -> code_failed ----
    if validation_r and validation_r.get("platform_status") in ("compile_failed", "runtime_failed"):
        val_status = validation_r.get("platform_status")
        decision_reasons.append(
            "平台执行失败 (" + val_status + "): " + validation_r.get("reason", "")
        )
        return ("code_failed", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Priority 8: platform insufficient_data -> pending_data ----
    if validation_r and validation_r.get("platform_status") == "insufficient_data":
        decision_reasons.append(
            "平台返回数据不足: " + validation_r.get("reason", "insufficient_data")
        )
        return ("pending_data", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Need platform success for metric judgment ----
    if not validation_r:
        decision_reasons.append("缺少验证结果，无法进行指标判断")
        return ("pending_confirmation", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    val_status = validation_r.get("platform_status", "")
    if val_status != "success":
        decision_reasons.append(
            "平台状态 " + val_status + " 非成功终态，无法进入指标阈值判断"
        )
        return ("pending_confirmation", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Prerequisite: all traceability fields must be non-empty ----
    required_fields = {
        "validation_job_id": validation_r.get("validation_job_id"),
        "validation_run_id": validation_r.get("validation_run_id"),
        "metric_definition_version": validation_r.get("metric_definition_version"),
        "platform_response_ref": validation_r.get("platform_response_ref"),
        "platform_response_sha256": validation_r.get("platform_response_sha256"),
    }
    missing_fields = [k for k, v in required_fields.items() if not has_non_empty(v)]
    if missing_fields:
        decision_reasons.append(
            "平台执行成功但缺少必要溯源字段 (" + ", ".join(missing_fields) +
            ")，无法进入指标阈值判断"
        )
        return ("pending_confirmation", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Build judgment input snapshot ----
    sample_count = validation_r.get("sample_count")
    coverage = validation_r.get("coverage")
    metrics = validation_r.get("metrics", {})

    judgment_input_snapshot = {
        "validation_job_id": required_fields["validation_job_id"],
        "validation_run_id": required_fields["validation_run_id"],
        "metric_definition_version": required_fields["metric_definition_version"],
        "platform_response_ref": required_fields["platform_response_ref"],
        "platform_response_sha256": required_fields["platform_response_sha256"],
        "sample_count": sample_count,
        "coverage": coverage,
        "metrics": metrics
    }

    # ---- Match threshold policy ----
    scope = get_scope_from_results(precheck_r, data_mapping_r, code_r, validation_r)
    matched = match_threshold_policies(scope, threshold_policies)

    if len(matched) == 0:
        decision_reasons.append(
            "未找到匹配的阈值策略 (scope: " + json.dumps(scope, ensure_ascii=False) + ")"
        )
        return ("pending_confirmation", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    if len(matched) > 1:
        pids = [str(p.get("threshold_policy_id", "?")) for p in matched]
        decision_reasons.append(
            "匹配到多个阈值策略 (" + ", ".join(pids) + ")，无法确定唯一策略"
        )
        return ("pending_confirmation", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Exactly one policy matched ----
    policy = matched[0]
    threshold_policy_id = policy.get("threshold_policy_id")
    threshold_policy_version = policy.get("threshold_policy_version")
    configuration_errors = policy_errors(policy)
    if configuration_errors:
        decision_reasons.append("Invalid threshold policy: " + "; ".join(configuration_errors))
        return ("pending_confirmation", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    required_metrics = policy.get("required_metrics", [])
    rules = policy.get("rules", [])
    minimum_sample_count = policy.get("minimum_sample_count")
    minimum_coverage = policy.get("minimum_coverage")

    if (not isinstance(metrics, dict)
            or (sample_count is not None and (
                type(sample_count) is not int or sample_count < 0))
            or (coverage is not None and (
                not is_finite_number(coverage) or not 0 <= coverage <= 1))):
        decision_reasons.append("Invalid metrics, sample_count or coverage; corrected platform data required")
        return ("pending_data", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Check missing sample/coverage info if required by policy ----
    if minimum_sample_count is not None and sample_count is None:
        decision_reasons.append(
            "策略要求最小样本量 " + str(minimum_sample_count) + "，但平台未返回样本量信息"
        )
        return ("pending_data", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    if minimum_coverage is not None and coverage is None:
        decision_reasons.append(
            "策略要求最小覆盖率 " + str(minimum_coverage) + "，但平台未返回覆盖率信息"
        )
        return ("pending_data", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Data quality checks: sample count and coverage ----
    data_quality_failed = False

    if minimum_sample_count is not None:
        sc_passed = sample_count is not None and sample_count >= minimum_sample_count
        rule_results.append({
            "metric": "sample_count",
            "actual_value": sample_count,
            "operator": ">=",
            "threshold": minimum_sample_count,
            "use_absolute_value": False,
            "passed": sc_passed
        })
        if not sc_passed:
            data_quality_failed = True

    if minimum_coverage is not None:
        cov_passed = coverage is not None and coverage >= minimum_coverage
        rule_results.append({
            "metric": "coverage",
            "actual_value": coverage,
            "operator": ">=",
            "threshold": minimum_coverage,
            "use_absolute_value": False,
            "passed": cov_passed
        })
        if not cov_passed:
            data_quality_failed = True

    # Data quality failure -> pending_data (not invalid)
    if data_quality_failed:
        failed_dq = []
        for rr in rule_results:
            if not rr["passed"]:
                failed_dq.append(
                    rr["metric"] + "=" + str(rr["actual_value"]) +
                    " (要求 " + rr["operator"] + " " + str(rr["threshold"]) + ")"
                )
        decision_reasons.append("数据质量不满足要求: " + "; ".join(failed_dq))
        return ("pending_data", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Apply metric rules ----
    missing_metrics = []
    metric_rule_results = []
    checked_metrics = set()

    for rule in rules:
        metric_name = rule.get("metric")
        operator = rule.get("operator", ">=")
        threshold = rule.get("threshold")
        use_abs = rule.get("use_absolute_value", False)
        checked_metrics.add(metric_name)

        actual_value = metrics.get(metric_name)
        if not is_finite_number(actual_value):
            missing_metrics.append(metric_name)
            passed = False
        else:
            passed = compare_values(actual_value, operator, threshold, use_abs)

        metric_rule_results.append({
            "metric": metric_name,
            "actual_value": actual_value,
            "operator": operator,
            "threshold": threshold,
            "use_absolute_value": use_abs,
            "passed": passed
        })

    # ---- Check required metrics not covered by rules ----
    for req_metric in required_metrics:
        if req_metric not in checked_metrics:
            actual_value = metrics.get(req_metric)
            checked_metrics.add(req_metric)
            if not is_finite_number(actual_value):
                missing_metrics.append(req_metric)
                metric_rule_results.append({
                    "metric": req_metric,
                    "actual_value": None,
                    "operator": "exists",
                    "threshold": None,
                    "use_absolute_value": False,
                    "passed": False
                })
            else:
                metric_rule_results.append({
                    "metric": req_metric,
                    "actual_value": actual_value,
                    "operator": "exists",
                    "threshold": None,
                    "use_absolute_value": False,
                    "passed": True
                })

    rule_results.extend(metric_rule_results)

    # ---- Missing metrics -> pending_data ----
    if missing_metrics:
        decision_reasons.append("必要指标缺失或不是有限数值: " + ", ".join(missing_metrics))
        return ("pending_data", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Priority 9: all rules passed -> valid ----
    all_metric_passed = all(rr["passed"] for rr in metric_rule_results)

    if all_metric_passed:
        passed_desc = []
        for rr in metric_rule_results:
            if rr["operator"] == "exists":
                passed_desc.append(rr["metric"] + " 存在")
            else:
                abs_note = " (绝对值)" if rr["use_absolute_value"] else ""
                passed_desc.append(
                    rr["metric"] + "=" + str(rr["actual_value"]) + abs_note +
                    " " + rr["operator"] + " " + str(rr["threshold"])
                )
        decision_reasons.append("全部规则通过 (" + str(len(metric_rule_results)) + " 条): " + "; ".join(passed_desc))
        return ("valid", decision_reasons, rule_results, judgment_input_snapshot,
                threshold_policy_id, threshold_policy_version)

    # ---- Priority 10: platform returned complete metrics but rules failed -> invalid ----
    failed_desc = []
    for rr in metric_rule_results:
        if not rr["passed"]:
            if rr["actual_value"] is not None:
                abs_note = " (取绝对值)" if rr["use_absolute_value"] else ""
                failed_desc.append(
                    rr["metric"] + "=" + str(rr["actual_value"]) + abs_note +
                    " " + rr["operator"] + " " + str(rr["threshold"]) + " 未通过"
                )
            else:
                failed_desc.append(rr["metric"] + " 缺失")
    decision_reasons.append("指标未通过规则: " + "; ".join(failed_desc))
    return ("invalid", decision_reasons, rule_results, judgment_input_snapshot,
            threshold_policy_id, threshold_policy_version)


def main():
    parser = argparse.ArgumentParser(
        description="Factor effectiveness judgment - apply threshold rules deterministically"
    )
    parser.add_argument("--input", required=True, help="Path to input JSON file")
    args = parser.parse_args()

    try:
        with open(args.input, "r", encoding="utf-8") as f:
            input_data = json.load(f)
    except FileNotFoundError:
        print(json.dumps({
            "success": False,
            "status": "failed",
            "task_id": "",
            "results": [],
            "issues": ["输入文件不存在: " + args.input]
        }, ensure_ascii=False, indent=2))
        sys.exit(1)
    except json.JSONDecodeError as e:
        print(json.dumps({
            "success": False,
            "status": "failed",
            "task_id": "",
            "results": [],
            "issues": ["JSON解析失败: " + str(e)]
        }, ensure_ascii=False, indent=2))
        sys.exit(1)

    task_id = input_data.get("task_id", "")
    candidate_ids = collect_candidate_ids(input_data)

    results = []
    issues = []

    for cid in candidate_ids:
        final_status, decision_reasons, rule_results, snapshot, tp_id, tp_version = \
            determine_final_status(input_data, cid)

        results.append({
            "candidate_factor_id": cid,
            "final_status": final_status,
            "threshold_policy_id": tp_id,
            "threshold_policy_version": tp_version,
            "decision_reasons": decision_reasons,
            "rule_results": rule_results,
            "judgment_input_snapshot": snapshot
        })

    # Determine overall status
    if not results:
        status = "failed"
        issues.append("未找到任何候选因子")
    elif all(r["final_status"] == "valid" for r in results):
        status = "success"
    else:
        status = "partial_success"

    output = {
        "success": True,
        "status": status,
        "task_id": task_id,
        "results": results,
        "issues": issues
    }

    print(json.dumps(json_safe(output), ensure_ascii=False, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
