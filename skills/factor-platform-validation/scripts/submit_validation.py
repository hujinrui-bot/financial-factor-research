#!/usr/bin/env python3
"""
因子策略中台验证 - 提交与状态查询脚本

功能：输入校验、幂等提交、异步状态查询、错误分类、脱敏日志
调用：python scripts/submit_validation.py --input input.json [--timeout 120] [--poll-interval 5] [--resume-token TOKEN]
输出：JSON 到 stdout
"""

import argparse
import json
import os
import sys
import hashlib
import time
from datetime import datetime, timezone

try:
    from coze_workload_identity import requests
except ModuleNotFoundError as exc:
    if exc.name != "coze_workload_identity":
        raise
    requests = None

API_KEY_ENV = "STRATEGY_PLATFORM_API_KEY"
API_URL_ENV = "STRATEGY_PLATFORM_API_URL"
SUBMIT_PATH_ENV = "STRATEGY_PLATFORM_SUBMIT_ENDPOINT"
STATUS_PATH_ENV = "STRATEGY_PLATFORM_STATUS_ENDPOINT"

DEFAULT_SUBMIT_PATH = "/api/v1/validations/submit"
DEFAULT_STATUS_PATH = "/api/v1/validations/status"


def make_error(error_code, error_message, task_id=None, validation_job_id=None,
               validation_config_id=None, resume_token=None, results=None, issues=None):
    """构建标准化错误输出。"""
    return {
        "success": False,
        "status": "failed",
        "job_status": "failed",
        "task_id": task_id,
        "validation_job_id": validation_job_id,
        "validation_config_id": validation_config_id,
        "data_version": None,
        "runtime_version": None,
        "metric_definition_version": None,
        "platform_response_ref": None,
        "platform_response_sha256": None,
        "resume_token": resume_token,
        "results": results or [],
        "issues": issues or [],
        "error_code": error_code,
        "error_message": error_message
    }


def get_api_config():
    """读取 API 配置。缺失时返回 None。"""
    base_url = os.getenv(API_URL_ENV)
    credential = os.getenv(API_KEY_ENV)

    if not base_url or not credential:
        return None

    submit_path = os.getenv(SUBMIT_PATH_ENV, DEFAULT_SUBMIT_PATH)
    status_path = os.getenv(STATUS_PATH_ENV, DEFAULT_STATUS_PATH)

    return {
        "base_url": base_url.rstrip("/"),
        "credential": credential,
        "submit_path": submit_path,
        "status_path": status_path
    }


def validate_factor(factor, index):
    """校验单个因子的提交资格。返回错误列表。"""
    errors = []

    if not factor.get("candidate_factor_id"):
        errors.append(f"factor[{index}]: candidate_factor_id is empty")

    if factor.get("code_status") != "generated":
        errors.append(
            f"factor[{index}]: code_status must be 'generated', "
            f"got '{factor.get('code_status')}'"
        )

    if factor.get("lifecycle_status") != "code_generated":
        errors.append(
            f"factor[{index}]: lifecycle_status must be 'code_generated', "
            f"got '{factor.get('lifecycle_status')}'"
        )

    static_check = factor.get("static_check", {})
    if not static_check.get("passed", False):
        errors.append(f"factor[{index}]: static_check.passed must be true")

    data_mapping = factor.get("data_mapping", {})
    if data_mapping.get("mapping_status") != "mapped":
        errors.append(
            f"factor[{index}]: mapping_status must be 'mapped', "
            f"got '{data_mapping.get('mapping_status')}'"
        )

    if not data_mapping.get("data_contract_version"):
        errors.append(f"factor[{index}]: data_contract_version is empty")

    unmapped = data_mapping.get("unmapped_variables", [])
    if unmapped:
        errors.append(
            f"factor[{index}]: has {len(unmapped)} unmapped variables"
        )

    if not factor.get("source_code"):
        errors.append(f"factor[{index}]: source_code is empty")

    if factor.get("factor_type") not in ("cross_sectional", "time_series"):
        errors.append(
            f"factor[{index}]: invalid factor_type '{factor.get('factor_type')}'"
        )

    return errors


def validate_input(data):
    """
    校验输入 Schema 和因子资格。
    返回 (valid_factors, top_errors, per_factor_issues)
    """
    top_errors = []

    for field in ("task_id", "idempotency_key", "validation_config_id", "factors"):
        if field not in data or data[field] is None:
            top_errors.append(f"Missing required field: {field}")

    if top_errors:
        return [], top_errors, []

    factors = data.get("factors", [])
    if not isinstance(factors, list) or len(factors) == 0:
        return [], ["factors must be a non-empty array"], []

    valid_factors = []
    issues = []

    for i, factor in enumerate(factors):
        factor_errors = validate_factor(factor, i)
        fid = factor.get("candidate_factor_id", f"unknown_{i}")
        if factor_errors:
            issues.append({
                "candidate_factor_id": fid,
                "error_code": "VALIDATION_FAILED",
                "error_message": "; ".join(factor_errors)
            })
        else:
            valid_factors.append(factor)

    if not valid_factors and not top_errors:
        top_errors.append("No eligible factors to submit after validation")

    return valid_factors, top_errors, issues


def compute_sha256(text):
    """计算字符串的 SHA-256 哈希。"""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def sanitize(obj):
    """脱敏：移除敏感字段值。"""
    sensitive_keys = {
        "credential", "token", "authorization", "api_key",
        "secret", "password", "access_token", "refresh_token"
    }
    if isinstance(obj, dict):
        sanitized = {}
        for k, v in obj.items():
            if k.lower() in sensitive_keys:
                sanitized[k] = "***REDACTED***"
            else:
                sanitized[k] = sanitize(v)
        return sanitized
    elif isinstance(obj, list):
        return [sanitize(item) for item in obj]
    return obj


def submit_to_platform(config, task_id, idempotency_key, validation_config_id, factors):
    """
    提交因子到策略中台。
    返回 (response_data, error_code, error_message)
    """
    url = f"{config['base_url']}{config['submit_path']}"

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {config['credential']}",
        "Idempotency-Key": idempotency_key
    }

    payload = {
        "task_id": task_id,
        "validation_config_id": validation_config_id,
        "factors": []
    }

    for f in factors:
        payload["factors"].append({
            "candidate_factor_id": f["candidate_factor_id"],
            "factor_type": f["factor_type"],
            "source_code": f["source_code"],
            "code_sha256": f.get("code_sha256", compute_sha256(f["source_code"])),
            "frequency": f.get("frequency", ""),
            "forecast_horizon": f.get("forecast_horizon", ""),
            "validation_target": f.get("validation_target", ""),
            "data_mapping": f.get("data_mapping", {})
        })

    try:
        response = requests.post(url, headers=headers, json=payload, timeout=60)

        if response.status_code == 401 or response.status_code == 403:
            return None, "PLATFORM_AUTH_FAILED", (
                f"Authentication failed (HTTP {response.status_code})"
            )

        if response.status_code == 409:
            try:
                existing = response.json()
            except Exception:
                existing = {}
            return existing, "IDEMPOTENCY_CONFLICT", (
                "Idempotency key conflict; returning existing task data"
            )

        if response.status_code >= 500:
            return None, "PLATFORM_ERROR", (
                f"Server error (HTTP {response.status_code})"
            )

        if response.status_code >= 400:
            return None, "PLATFORM_BAD_REQUEST", (
                f"Bad request (HTTP {response.status_code}): {response.text[:500]}"
            )

        data = response.json()
        return data, None, None

    except requests.exceptions.Timeout:
        return None, "PLATFORM_TIMEOUT", "Submission request timed out"
    except requests.exceptions.ConnectionError:
        return None, "PLATFORM_CONNECTION_ERROR", "Connection to platform failed"
    except Exception as e:
        return None, "PLATFORM_FAILED", f"Submission failed: {str(e)}"


def query_task_status(config, validation_job_id, timeout_seconds, poll_interval):
    """
    轮询任务状态直到完成或超时。
    返回 (status_data, error_code, error_message, resume_token)
    """
    url = f"{config['base_url']}{config['status_path']}/{validation_job_id}"

    headers = {
        "Authorization": f"Bearer {config['credential']}",
        "Content-Type": "application/json"
    }

    start_time = time.time()
    last_data = None

    while True:
        elapsed = time.time() - start_time
        if elapsed >= timeout_seconds:
            resume_token = json.dumps({
                "validation_job_id": validation_job_id,
                "elapsed_seconds": int(elapsed),
                "last_status": (last_data or {}).get("status", "running"),
                "timestamp": datetime.now(timezone.utc).isoformat()
            }, ensure_ascii=False)
            return last_data, None, None, resume_token

        try:
            response = requests.get(url, headers=headers, timeout=30)

            if response.status_code >= 500:
                return None, "PLATFORM_ERROR", (
                    f"Status query server error (HTTP {response.status_code})"
                ), None

            if response.status_code == 401 or response.status_code == 403:
                return None, "PLATFORM_AUTH_FAILED", (
                    f"Authentication failed on status query (HTTP {response.status_code})"
                ), None

            if response.status_code >= 400:
                return None, "PLATFORM_BAD_REQUEST", (
                    f"Status query failed (HTTP {response.status_code})"
                ), None

            data = response.json()
            last_data = data
            status = data.get("status", "unknown")

            terminal_statuses = {"success", "completed", "failed", "partial_success"}
            if status in terminal_statuses:
                return data, None, None, None

            time.sleep(poll_interval)

        except requests.exceptions.Timeout:
            return None, "PLATFORM_TIMEOUT", "Status query timed out", None
        except requests.exceptions.ConnectionError:
            return None, "PLATFORM_CONNECTION_ERROR", (
                "Connection failed during status query"
            ), None
        except Exception as e:
            return None, "PLATFORM_FAILED", f"Status query failed: {str(e)}", None


def main():
    parser = argparse.ArgumentParser(
        description="Submit factors for platform validation and query status"
    )
    parser.add_argument("--input", required=True, help="Path to input JSON file")
    parser.add_argument(
        "--timeout", type=int, default=120,
        help="Total timeout for status polling in seconds (default: 120)"
    )
    parser.add_argument(
        "--poll-interval", type=int, default=5,
        help="Polling interval in seconds (default: 5)"
    )
    parser.add_argument(
        "--resume-token", default=None,
        help="Resume token from a previous timed-out query"
    )
    args = parser.parse_args()

    # --- Read input ---
    try:
        with open(args.input, "r", encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        result = make_error("INPUT_NOT_FOUND", f"Input file not found: {args.input}")
        print(json.dumps(result, ensure_ascii=False))
        return
    except json.JSONDecodeError as e:
        result = make_error("INPUT_PARSE_ERROR", f"Invalid JSON: {str(e)}")
        print(json.dumps(result, ensure_ascii=False))
        return
    except Exception as e:
        result = make_error("INPUT_READ_ERROR", str(e))
        print(json.dumps(result, ensure_ascii=False))
        return

    # --- Check API configuration ---
    config = get_api_config()
    if not config:
        missing = []
        if not os.getenv(API_URL_ENV):
            missing.append(API_URL_ENV)
        if not os.getenv(API_KEY_ENV):
            missing.append(API_KEY_ENV)
        result = make_error(
            "CONFIG_MISSING",
            f"Strategy platform API configuration is missing. "
            f"Required environment variables not set: {', '.join(missing)}. "
            f"Please configure the API URL and credential before submitting."
        )
        print(json.dumps(result, ensure_ascii=False))
        return

    # --- Validate input ---
    task_id = data.get("task_id")
    idempotency_key = data.get("idempotency_key")
    validation_config_id = data.get("validation_config_id")

    valid_factors, top_errors, issues = validate_input(data)

    if top_errors:
        result = make_error(
            "VALIDATION_FAILED",
            "; ".join(top_errors),
            task_id=task_id,
            validation_config_id=validation_config_id,
            issues=issues
        )
        print(json.dumps(result, ensure_ascii=False))
        return

    if requests is None:
        result = make_error(
            "DEPENDENCY_MISSING",
            "coze_workload_identity is unavailable. Run in the supported platform runtime.",
            task_id=task_id,
            validation_config_id=validation_config_id,
            issues=issues,
        )
        print(json.dumps(result, ensure_ascii=False))
        return

    # --- Handle resume ---
    validation_job_id = None
    if args.resume_token:
        try:
            resume_data = json.loads(args.resume_token)
            validation_job_id = resume_data["validation_job_id"]
        except (json.JSONDecodeError, KeyError):
            result = make_error(
                "INVALID_RESUME_TOKEN",
                "Cannot parse resume token. Please submit a new task.",
                task_id=task_id,
                validation_config_id=validation_config_id
            )
            print(json.dumps(result, ensure_ascii=False))
            return
    else:
        # --- Submit to platform ---
        submit_result, err_code, err_msg = submit_to_platform(
            config, task_id, idempotency_key, validation_config_id, valid_factors
        )

        if err_code and err_code != "IDEMPOTENCY_CONFLICT":
            result = make_error(
                err_code, err_msg,
                task_id=task_id,
                validation_config_id=validation_config_id,
                issues=issues
            )
            print(json.dumps(result, ensure_ascii=False))
            return

        if err_code == "IDEMPOTENCY_CONFLICT":
            validation_job_id = (submit_result or {}).get("validation_job_id")
            if not validation_job_id:
                result = make_error(
                    "IDEMPOTENCY_NO_JOB_ID",
                    "Idempotency conflict but no existing validation_job_id returned",
                    task_id=task_id,
                    validation_config_id=validation_config_id
                )
                print(json.dumps(result, ensure_ascii=False))
                return
        else:
            validation_job_id = (submit_result or {}).get("validation_job_id")
            if not validation_job_id:
                result = make_error(
                    "MISSING_JOB_ID",
                    "Platform did not return a validation_job_id",
                    task_id=task_id,
                    validation_config_id=validation_config_id
                )
                print(json.dumps(result, ensure_ascii=False))
                return

    # --- Query status ---
    status_data, err_code, err_msg, resume_token = query_task_status(
        config, validation_job_id, args.timeout, args.poll_interval
    )

    if err_code:
        result = make_error(
            err_code, err_msg,
            task_id=task_id,
            validation_job_id=validation_job_id,
            validation_config_id=validation_config_id,
            resume_token=resume_token,
            issues=issues
        )
        print(json.dumps(result, ensure_ascii=False))
        return

    # --- Build output ---
    response_str = json.dumps(status_data, ensure_ascii=False, sort_keys=True)
    response_sha256 = compute_sha256(response_str)

    job_status = (status_data or {}).get("status", "running")
    is_terminal = job_status in {"success", "completed", "failed", "partial_success"}

    output = {
        "success": is_terminal and job_status != "failed",
        "status": "success" if is_terminal and job_status == "success" else (
            "partial_success" if job_status == "partial_success" else (
                "failed" if job_status == "failed" else "success"
            )
        ),
        "job_status": job_status,
        "task_id": task_id,
        "validation_job_id": validation_job_id,
        "validation_config_id": validation_config_id,
        "data_version": (status_data or {}).get("data_version"),
        "runtime_version": (status_data or {}).get("runtime_version"),
        "metric_definition_version": (status_data or {}).get("metric_definition_version"),
        "platform_response_ref": None,
        "platform_response_sha256": response_sha256,
        "resume_token": resume_token,
        "results": (status_data or {}).get("factor_results", []),
        "issues": issues,
        "raw_platform_response": sanitize(status_data)
    }

    print(json.dumps(output, ensure_ascii=False))


if __name__ == "__main__":
    main()
