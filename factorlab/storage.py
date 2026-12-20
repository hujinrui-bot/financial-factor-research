"""Transactional, idempotent research run storage."""

import json
from contextlib import closing
from pathlib import Path
import sqlite3


def store_run(path, result):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path)) as connection, connection:
        connection.execute("PRAGMA foreign_keys=ON")
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS runs (
                run_id TEXT PRIMARY KEY, evidence_mode TEXT NOT NULL,
                source_sha256 TEXT NOT NULL, data_sha256 TEXT NOT NULL,
                policy_sha256 TEXT NOT NULL, result_json TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS factors (
                run_id TEXT NOT NULL REFERENCES runs(run_id),
                candidate_id TEXT NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL,
                evidence_mode TEXT NOT NULL, result_json TEXT NOT NULL,
                PRIMARY KEY (run_id, candidate_id)
            );
        """)
        encoded = json.dumps(result, ensure_ascii=False, sort_keys=True, allow_nan=False)
        connection.execute("INSERT INTO runs VALUES (?,?,?,?,?,?) ON CONFLICT(run_id) DO UPDATE SET result_json=excluded.result_json",
            (result["run_id"], result["evidence_mode"], result["document"]["source_sha256"],
             result["data_sha256"], result["policy_sha256"], encoded))
        for factor in result["factors"]:
            connection.execute("INSERT INTO factors VALUES (?,?,?,?,?,?) ON CONFLICT(run_id,candidate_id) DO UPDATE SET status=excluded.status,result_json=excluded.result_json",
                (result["run_id"], factor["candidate_id"], factor["name"], factor["status"], factor["evidence_mode"],
                 json.dumps(factor, ensure_ascii=False, sort_keys=True, allow_nan=False)))


def read_library(path, status=None):
    path = Path(path)
    if not path.is_file():
        raise ValueError("因子库文件不存在")
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as connection:
        query = "SELECT result_json FROM factors"
        parameters = ()
        if status is not None:
            query += " WHERE status=?"
            parameters = (status,)
        return [json.loads(row[0]) for row in connection.execute(query + " ORDER BY run_id,candidate_id", parameters)]
