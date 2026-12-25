"""Loopback-only analyst workbench: python -m factorlab.service --port 8791."""

import argparse
import base64
import binascii
from dataclasses import asdict
from datetime import datetime, timezone
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import mimetypes
import os
from pathlib import Path
import re
import tempfile
import threading
from urllib.parse import urlsplit
import uuid

import pandas as pd

from .benchmark import extract_sections
from .classification import classify_factor
from .data import FINANCIAL_FIELDS, SCHEMA_VERSION, generate_dataset, load_dataset
from .extraction import extract_table, load_document
from .formula import Formula
from .pipeline import run_pipeline
from .validation import ValidationConfig


PROJECT_ROOT = Path(__file__).resolve().parents[1]
WEB_ROOT = Path(__file__).with_name("web")
if not WEB_ROOT.is_dir():
    WEB_ROOT = PROJECT_ROOT / "web"
MAX_UPLOAD = 30 * 1024 * 1024
MAX_REQUEST = 2 * ((MAX_UPLOAD + 2) // 3 * 4) + 1024 * 1024
RUN_LOCK = threading.Lock()
FIELDS = {"close", "volume", "open_interest", *FINANCIAL_FIELDS}
KINDS = {"documents", "reviews", "datasets", "jobs"}


def now():
    return datetime.now(timezone.utc).isoformat()


def sha256(content):
    return hashlib.sha256(content).hexdigest()


def write_json(path, value):
    path = Path(path)
    temporary = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    os.replace(temporary, path)


def text_field(value, label, limit=1000):
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError(label + "不能为空且长度必须 <= " + str(limit))
    return value.strip()


def decode_upload(value, extensions):
    if not isinstance(value, dict):
        raise ValueError("上传文件必须包含 name 和 content_base64")
    name = text_field(value.get("name"), "文件名", 180)
    if any(token in name for token in ("/", "\\", ":")) or name in (".", ".."):
        raise ValueError("文件名不能包含路径")
    if Path(name).suffix.lower() not in extensions:
        raise ValueError("不支持的文件类型：" + Path(name).suffix)
    encoded = value.get("content_base64")
    if not isinstance(encoded, str) or len(encoded) > ((MAX_UPLOAD + 2) // 3 * 4):
        raise ValueError("单个文件上限 30 MB")
    try:
        content = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("文件 base64 无效") from exc
    if not content or len(content) > MAX_UPLOAD:
        raise ValueError("文件为空或超过 30 MB")
    return name, content


def validate_formula(expression):
    formula = Formula(expression)
    if not formula.fields:
        raise ValueError("常数公式没有可研究的因子变化")
    if formula.fields - FIELDS:
        raise ValueError("数据契约不包含字段：" + ", ".join(sorted(formula.fields - FIELDS)))
    return {"valid": True, "fields": sorted(formula.fields), "lookback": formula.lookback,
            "formula_sha256": formula.signature, **classify_factor({"expression": expression})}


def source_evidence(text, quote, start=None):
    if not isinstance(quote, str) or not quote.strip() or quote not in text:
        raise ValueError("引文必须逐字存在于原始转换正文")
    start = text.index(quote) if start is None else start
    if text[start:start + len(quote)] != quote:
        raise ValueError("引文位置与正文不符")
    pages = list(re.finditer(r"<!--\s*page:\s*(\d+)\s*-->", text[:start]))
    return {"quote": quote, "start": start, "end": start + len(quote),
            "line": text.count("\n", 0, start) + 1, "page": int(pages[-1][1]) if pages else None}


class Workbench:
    def __init__(self, root=None):
        self.root = Path(root or Path.cwd() / "runs" / "workbench").resolve()
        for kind in (*KINDS, "tmp"):
            (self.root / kind).mkdir(parents=True, exist_ok=True)
        # A process restart cannot resume a partially executed matplotlib/pipeline run.
        for record in self._records("jobs"):
            if record["status"] == "running":
                record.update(status="failed", error="服务已重启，运行被中断；请重新提交。", finished_at=now())
                self._save("jobs", record)

    def _folder(self, kind, record_id):
        if kind not in KINDS or not isinstance(record_id, str) or not re.fullmatch(r"[0-9a-f]{32}", record_id):
            raise ValueError("资源类型或 ID 无效，ID 必须为32位十六进制")
        path = (self.root / kind / record_id).resolve()
        if not path.is_relative_to(self.root):
            raise ValueError("资源路径无效")
        return path

    def _load(self, kind, record_id):
        try:
            return json.loads((self._folder(kind, record_id) / "record.json").read_text(encoding="utf-8"))
        except FileNotFoundError as exc:
            raise ValueError("资源不存在") from exc

    def _save(self, kind, record):
        folder = self._folder(kind, record["id"])
        folder.mkdir(parents=True, exist_ok=True)
        write_json(folder / "record.json", record)
        return record

    def _records(self, kind):
        records = []
        for path in (self.root / kind).glob("*/record.json"):
            if not re.fullmatch(r"[0-9a-f]{32}", path.parent.name):
                continue
            try:
                records.append(self._load(kind, path.parent.name))
            except (ValueError, OSError):
                continue
        return sorted(records, key=lambda row: row["created_at"], reverse=True)

    def _files(self, kind, record_id, files):
        return {key: f"/api/files/{kind}/{record_id}/{key}" for key in files}

    def _public(self, kind, record):
        return {**{key: value for key, value in record.items() if key != "files"},
                "downloads": self._files(kind, record["id"], record.get("files", {}))}

    def state(self):
        return {kind: [{key: value for key, value in self._public(kind, row).items()
                       if key not in ("text", "result")}
                      for row in self._records(kind)] for kind in KINDS}

    def get_document(self, record_id):
        return self._public("documents", self._load("documents", record_id))

    def get_job(self, record_id):
        return self._public("jobs", self._load("jobs", record_id))

    def upload_document(self, payload):
        name, content = decode_upload(payload, {".pdf", ".docx", ".md", ".txt", ".htm", ".html"})
        record_id = uuid.uuid4().hex
        with tempfile.TemporaryDirectory(dir=self.root / "tmp") as temporary:
            source = Path(temporary) / ("original" + Path(name).suffix.lower())
            source.write_bytes(content)
            document = load_document(source)
            candidates = document.get("statements", {}).pop("ratios", [])
            lines = document["text"].splitlines(keepends=True)
            offsets = [0]
            for line in lines:
                offsets.append(offsets[-1] + len(line))
            for candidate in extract_table(document["text"]):
                evidence = candidate["evidence"]
                candidate["evidence"] = source_evidence(document["text"], evidence["quote"], offsets[evidence["line"] - 1])
                candidates.append(dict(candidate, extraction_mode="existing_markdown_table_parser"))
            table_names = {row["name"] for row in candidates}
            if "statements" not in document:
                candidates.extend(row for row in extract_sections(document) if row["name"] not in table_names)
            if len(candidates) > 100:
                raise ValueError("候选超过100条，请拆分研报")
            for candidate in candidates:
                candidate.update(candidate_id=uuid.uuid4().hex, confirmed=False)
                candidate.setdefault("logic", "")
                candidate.setdefault("direction", 0)
                candidate.update(classify_factor(candidate) if candidate.get("expression") else {})
                candidate.setdefault("category", "其他/待确认")
                candidate["formula_status"] = "pending_confirmation"
            folder = self._folder("documents", record_id)
            folder.mkdir()
            original_name = "original" + Path(name).suffix.lower()
            (folder / original_name).write_bytes(content)
            (folder / "converted.txt").write_text(document["text"], encoding="utf-8", newline="\n")
            record = dict(document, id=record_id, name=name, created_at=now(), candidates=candidates,
                          files={"original": f"documents/{record_id}/{original_name}",
                                 "converted": f"documents/{record_id}/converted.txt"})
            return self._public("documents", self._save("documents", record))

    def confirm_review(self, payload):
        if payload.get("confirmed") is not True:
            raise ValueError("必须明确确认人工复核")
        document = self._load("documents", payload.get("document_id"))
        reviewer = text_field(payload.get("reviewer"), "复核人", 100)
        candidates = payload.get("candidates")
        if not isinstance(candidates, list) or not 1 <= len(candidates) <= 100:
            raise ValueError("请选择1至100个已确认候选")
        originals = {row["candidate_id"]: row for row in document["candidates"]}
        reviewed = []
        for item in candidates:
            if not isinstance(item, dict) or item.get("confirmed") is not True:
                raise ValueError("每个候选必须单独确认")
            name = text_field(item.get("name"), "因子名称", 150)
            expression = text_field(item.get("expression"), "公式")
            logic = text_field(item.get("logic"), "经济逻辑", 2000)
            validity = validate_formula(expression)
            direction = item.get("direction")
            if type(direction) is not int or direction not in (-1, 1):
                raise ValueError("方向必须明确指定为1或-1")
            original = originals.get(item.get("candidate_id"))
            if item.get("candidate_id") and original is None:
                raise ValueError("候选 ID 不属于此研报")
            evidence = original["evidence"] if original else source_evidence(document["text"], text_field(item.get("quote"), "原文引文", 3000))
            origin = "human_review"
            if original and expression == original.get("expression"):
                origin = ("derived_rule_reviewed" if original.get("extraction_mode") == "derived_annual_ratio"
                          else "source_literal_reviewed")
            reviewed.append({"candidate_id": item.get("candidate_id") or uuid.uuid4().hex,
                "name": name, "expression": expression, "logic": logic, "direction": direction,
                "confirmed": True, "evidence": evidence, **validity,
                "expression_origin": origin, "source_facts": (original or {}).get("source_facts", []),
                "original_candidate": original})
        record_id = uuid.uuid4().hex
        metadata = {"id": record_id, "document_id": document["id"], "reviewer": reviewer,
                    "created_at": now(), "original_source_sha256": document["source_sha256"],
                    "authority": "human_review; formulas may be human proposals, not original report claims",
                    "candidates": reviewed}
        def cell(value):
            return str(value).replace("\\", "\\\\").replace("|", "\\|").replace("\r", " ").replace("\n", " ")
        lines = ["# 人工复核因子表", "", "此文档为人工复核稿。人工公式不代表原研报给出或支持该公式。",
                 "原始文件 SHA-256: " + document["source_sha256"], "", "## 复核元数据", "", "```json",
                 json.dumps(metadata, ensure_ascii=False, indent=2), "```", "", "## 已确认候选", "",
                 "| 因子名称 | 公式 | 经济含义 | 方向 |", "| --- | --- | --- | --- |"]
        for row in reviewed:
            lines.append("| " + " | ".join(map(cell, (row["name"], row["expression"], row["logic"], "正向" if row["direction"] == 1 else "负向"))) + " |")
        content = ("\n".join(lines) + "\n").encode("utf-8")
        folder = self._folder("reviews", record_id)
        folder.mkdir()
        (folder / "reviewed.md").write_bytes(content)
        record = dict(metadata, reviewed_sha256=sha256(content), files={"reviewed": f"reviews/{record_id}/reviewed.md"})
        return self._public("reviews", self._save("reviews", record))

    def upload_dataset(self, payload):
        units = payload.get("units")
        if not isinstance(units, dict) or any(not isinstance(units.get(key), str) or not units[key].strip() or len(units[key]) > 200 for key in FIELDS):
            raise ValueError("请声明所有价格、数量、财务字段的单位与期间口径")
        files = {key + ".csv": decode_upload(payload.get(key), {".csv"})[1] for key in ("market", "financial")}
        frames = {key: pd.read_csv(io.BytesIO(content), dtype={"asset": str}, keep_default_na=False) for key, content in files.items()}
        market, financial = frames["market.csv"], frames["financial.csv"]
        if not {"asset", "date"}.issubset(market.columns):
            raise ValueError("market.csv 缺少 date 或 asset")
        manifest = {"schema_version": SCHEMA_VERSION, "evidence_mode": "user_supplied_unverified",
            "counts": {"assets": int(market.asset.nunique()), "days": int(pd.to_datetime(market.date, format="mixed", utc=True).nunique()),
                       "market_rows": len(market), "financial_rows": len(financial)},
            "sha256": {key: sha256(content) for key, content in files.items()},
            "units": {key: units[key].strip() for key in sorted(FIELDS)},
            "provenance": "User supplied; source, units, adjustments and authenticity have not been independently verified."}
        record_id = uuid.uuid4().hex
        with tempfile.TemporaryDirectory(dir=self.root / "tmp") as temporary:
            folder = Path(temporary)
            for key, content in files.items():
                (folder / key).write_bytes(content)
            write_json(folder / "manifest.json", manifest)
            panel, _ = load_dataset(folder)
            availability = {key: int(panel[key].notna().sum()) for key in FINANCIAL_FIELDS}
            target = self._folder("datasets", record_id)
            folder.rename(target)
            record = {"id": record_id, "name": text_field(payload.get("name") or "用户上传数据", "数据名称", 150),
                "created_at": now(), "manifest": manifest, "financial_available_rows": availability,
                "files": {key: f"datasets/{record_id}/{filename}" for key, filename in (
                    ("market", "market.csv"), ("financial", "financial.csv"), ("manifest", "manifest.json"))}}
            return self._public("datasets", self._save("datasets", record))

    def synthetic_dataset(self):
        record_id = uuid.uuid4().hex
        folder = self._folder("datasets", record_id)
        manifest = generate_dataset(folder)
        load_dataset(folder)
        record = {"id": record_id, "name": "合成数据 · 仅流程验证", "created_at": now(), "manifest": manifest,
            "files": {key: f"datasets/{record_id}/{filename}" for key, filename in (
                ("market", "market.csv"), ("financial", "financial.csv"), ("manifest", "manifest.json"), ("sample_report", "demo_report.md"))}}
        return self._public("datasets", self._save("datasets", record))

    def _checked_dataset(self, dataset):
        manifest_path, _ = self.download("datasets", dataset["id"], "manifest")
        if json.loads(manifest_path.read_text(encoding="utf-8")) != dataset["manifest"]:
            raise ValueError("数据清单与登记时不符，请重新登记")
        return manifest_path.parent

    def run_forecast(self, payload):
        from .forecast_study import ARTIFACTS, run_study, verify

        if payload.get("protocol") != "seven-factor-v1":
            raise ValueError("需要确认七因子五期收益预测协议")
        dataset = self._load("datasets", payload.get("dataset_id"))
        if not RUN_LOCK.acquire(blocking=False):
            raise RuntimeError("已有运行正在计算，请稍后重试")
        try:
            record_id = uuid.uuid4().hex
            folder = self._folder("jobs", record_id)
            record = dict(id=record_id, kind="forecast", created_at=now(), status="running",
                          name="收益预测 · " + dataset["name"], dataset_id=dataset["id"],
                          evidence_mode=dataset["manifest"]["evidence_mode"], files={})
            self._save("jobs", record)
            try:
                output = folder / "forecast"
                run_study(output, data_dir=self._checked_dataset(dataset))
                verified = verify(output)
                result = json.loads((output / "study.json").read_text(encoding="utf-8"))
                files = {name.split(".")[0]: f"jobs/{record_id}/forecast/{name}"
                         for name in (*ARTIFACTS, "checksums.json")}
                record.update(status="completed", result=result, verified=verified, files=files)
            except Exception as exc:
                record.update(status="failed", error=str(exc))
            record["finished_at"] = now()
            return self._public("jobs", self._save("jobs", record))
        finally:
            RUN_LOCK.release()

    def run_job(self, payload):
        review = self._load("reviews", payload.get("review_id"))
        dataset = self._load("datasets", payload.get("dataset_id"))
        document = self._load("documents", review["document_id"])
        policy = payload.get("policy")
        required = {"policy_id", "policy_version", "horizon", "minimum_ic", "minimum_icir"}
        if payload.get("policy_confirmed") is not True or not isinstance(policy, dict) or not required.issubset(policy):
            raise ValueError("运行前请明确确认策略ID、版本、预测期及IC/ICIR阈值")
        try:
            config = ValidationConfig(**policy)
        except TypeError as exc:
            raise ValueError("策略包含未知参数") from exc
        if len(config.policy_id) > 150 or len(config.policy_version) > 100:
            raise ValueError("策略ID或版本过长")
        if dataset["manifest"]["evidence_mode"] != "synthetic" and config.policy_id.startswith("synthetic"):
            raise ValueError("用户数据必须指定适用的研究策略，不能套用 synthetic 演示策略")
        if not RUN_LOCK.acquire(blocking=False):
            raise RuntimeError("已有运行正在计算，请稍后重试")
        try:
            record_id = uuid.uuid4().hex
            folder = self._folder("jobs", record_id)
            record = {"id": record_id, "name": document["name"], "created_at": now(), "status": "running",
                "document_id": document["id"], "review_id": review["id"], "dataset_id": dataset["id"],
                "evidence_mode": dataset["manifest"]["evidence_mode"], "policy": asdict(config), "files": {}}
            self._save("jobs", record)
            output = folder / "output"
            try:
                reviewed_path, _ = self.download("reviews", review["id"], "reviewed")
                if sha256(reviewed_path.read_bytes()) != review["reviewed_sha256"]:
                    raise ValueError("复核稿哈希已变化，请重新复核")
                original_path, _ = self.download("documents", document["id"], "original")
                if sha256(original_path.read_bytes()) != document["source_sha256"]:
                    raise ValueError("原始文档哈希已变化，请重新登记")
                result = run_pipeline(reviewed_path, self._checked_dataset(dataset), output,
                                      config=config, extractor="table", policy_explicit=True)
                provenance = {"original_source_sha256": document["source_sha256"],
                    "original_text_sha256": document["text_sha256"], "original_document_id": document["id"],
                    "reviewed_sha256": review["reviewed_sha256"], "review_id": review["id"],
                    "reviewer": review["reviewer"], "reviewed_at": review["created_at"],
                    "original_conversion_warnings": document["warnings"],
                    "policy_confirmed_before_run": True,
                    "meaning": "Engine source is the reviewed artifact; manual formulas are human hypotheses. Original evidence and user data provenance remain unverified."}
                result["provenance"] = provenance
                files = {"original": document["files"]["original"], "reviewed": review["files"]["reviewed"],
                    "result": f"jobs/{record_id}/result.json", "policy": f"jobs/{record_id}/output/policy.json",
                    "report": f"jobs/{record_id}/evidence-report.md", "chart": f"jobs/{record_id}/output/ic_summary.png"}
                if len(result["factors"]) != len(review["candidates"]):
                    raise ValueError("复核稿行数变化，无法匹配原文证据")
                for index, row in enumerate(result["factors"]):
                    source = review["candidates"][index]
                    row["source_facts"] = source.get("source_facts", [])
                    row.update(original_evidence=source["evidence"], expression_origin=source["expression_origin"],
                               original_source_sha256=document["source_sha256"], reviewed_sha256=review["reviewed_sha256"])
                    row["downloads"] = {}
                    for key in ("code", "values", "metrics"):
                        relative = row.get(key + "_path")
                        if relative:
                            artifact = (output / relative).resolve()
                            if not artifact.is_relative_to(output.resolve()) or not artifact.is_file():
                                raise ValueError("计算产物路径无效")
                            file_key = key + "_" + row["candidate_id"]
                            files[file_key] = artifact.relative_to(self.root).as_posix()
                            row["downloads"][key] = f"/api/files/jobs/{record_id}/{file_key}"
                            if key == "code":
                                row["code"] = artifact.read_text(encoding="utf-8")
                result["downloads"] = self._files("jobs", record_id, files)
                write_json(folder / "result.json", result)
                header = ("# 因子研究台运行证据\n\n原始研报 SHA-256: " + document["source_sha256"] +
                    "\n\n人工复核稿 SHA-256: " + review["reviewed_sha256"] +
                    "\n\n以下引擎报告中的来源文件为人工复核稿。人工公式不表示原研报含有该公式。\n\n" +
                    "数据证据模式: " + result["evidence_mode"] + "。用户数据来源尚未独立核实；合成数据仅供流程验证。\n\n")
                (folder / "evidence-report.md").write_text(header + (output / "report.md").read_text(encoding="utf-8"), encoding="utf-8")
                record.update(status="completed", result=result, files=files)
            except Exception as exc:
                record.update(status="failed", error=str(exc))
            record["finished_at"] = now()
            return self._public("jobs", self._save("jobs", record))
        finally:
            RUN_LOCK.release()

    def download(self, kind, record_id, key):
        record = self._load(kind, record_id)
        if not isinstance(key, str) or not re.fullmatch(r"[a-z0-9_]+", key) or key not in record.get("files", {}):
            raise ValueError("下载资源不在允许列表")
        path = (self.root / record["files"][key]).resolve()
        if not path.is_relative_to(self.root) or not path.is_file():
            raise ValueError("下载文件不存在或路径无效")
        return path, mimetypes.guess_type(path.name)[0] or "application/octet-stream"


class Handler(BaseHTTPRequestHandler):
    server_version = "FactorWorkbench/1.0"

    def setup(self):
        super().setup()
        self.connection.settimeout(60)

    def _send(self, status, content, content_type="application/json; charset=utf-8", download=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        archived_page = urlsplit(self.path).path == "/evidence.html"
        inline = " 'unsafe-inline'" if archived_page else ""
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'" + inline + "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'")
        if download:
            self.send_header("Content-Disposition", 'attachment; filename="' + download + '"')
        self.end_headers()
        self.wfile.write(content)

    def _json(self, status, value):
        self._send(status, json.dumps(value, ensure_ascii=False, allow_nan=False).encode("utf-8"))

    def _local_request(self):
        port = self.server.server_port
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        return self.headers.get("Host") in hosts and self.headers.get("Origin", "") in ({""} | {"http://" + host for host in hosts})

    def do_GET(self):
        if not self._local_request():
            self._json(403, {"error": "仅允许本机同源访问"})
            return
        path = urlsplit(self.path).path
        app = self.server.workbench
        try:
            if path == "/api/state":
                self._json(200, app.state())
            elif re.fullmatch(r"/api/(documents|jobs)/[0-9a-f]{32}", path):
                _, _, kind, record_id = path.split("/")
                self._json(200, app.get_job(record_id) if kind == "jobs" else app.get_document(record_id))
            elif path.startswith("/api/files/"):
                parts = path.split("/")
                if len(parts) != 6:
                    raise ValueError("下载地址无效")
                _, _, _, kind, record_id, key = parts
                file, mime = app.download(kind, record_id, key)
                self._send(200, file.read_bytes(), mime, file.name)
            elif path == "/api/annual":
                sample = load_document(WEB_ROOT / "templates/annual.html")
                self._json(200, sample["statements"])
            elif path in ("/", "/index.html", "/app.js", "/annual.js", "/styles.css", "/research.css",
                          "/forecast.js", "/forecast.css",
                          "/workbench.html", "/workbench.js", "/workbench-en.html", "/workbench-en.js", "/workbench.css", "/evidence.html", "/embed.js", "/embed.css",
                          "/templates/annual.html", "/templates/market.csv", "/templates/financial.csv", "/templates/report.md"):
                file = WEB_ROOT / ("index.html" if path == "/" else path.lstrip("/"))
                mime = {".js": "text/javascript", ".css": "text/css", ".html": "text/html"}.get(file.suffix, mimetypes.guess_type(file.name)[0] or "text/plain")
                self._send(200, file.read_bytes(), mime + "; charset=utf-8", file.name if "/templates/" in path else None)
            else:
                self._json(404, {"error": "地址不存在"})
        except (ValueError, OSError) as exc:
            self._json(400, {"error": str(exc)})

    def do_POST(self):
        if not self._local_request():
            self._json(403, {"error": "仅允许本机同源请求"})
            return
        try:
            length = int(self.headers.get("Content-Length", "-1"))
            if length > MAX_REQUEST:
                self._json(413, {"error": "请求过大；单文件上限30 MB"})
                return
            if length < 0 or self.headers.get_content_type() != "application/json":
                raise ValueError("需要 Content-Length 与 application/json")
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError("请求体必须是 JSON 对象")
            routes = {"/api/documents": self.server.workbench.upload_document,
                "/api/reviews": self.server.workbench.confirm_review,
                "/api/datasets": self.server.workbench.upload_dataset,
                "/api/datasets/synthetic": lambda value: self.server.workbench.synthetic_dataset(),
                "/api/jobs": self.server.workbench.run_job,
                "/api/forecasts": self.server.workbench.run_forecast,
                "/api/formula": lambda value: validate_formula(value.get("expression"))}
            action = routes.get(urlsplit(self.path).path)
            if action is None:
                self._json(404, {"error": "地址不存在"})
                return
            self._json(200, action(payload))
        except RuntimeError as exc:
            self._json(409, {"error": str(exc)})
        except (ValueError, KeyError, TypeError, OSError) as exc:
            self._json(400, {"error": str(exc)})
        except Exception as exc:
            self.log_error("Request failed: %s", exc)
            self._json(400, {"error": "文件解析或计算失败：" + str(exc)})


def make_server(root=None, port=8791):
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.workbench = Workbench(root)
    server.daemon_threads = True
    return server


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8791)
    args = parser.parse_args(argv)
    with make_server(port=args.port) as server:
        print(f"金融文档因子研究工作台 http://127.0.0.1:{server.server_port}/workbench.html", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
