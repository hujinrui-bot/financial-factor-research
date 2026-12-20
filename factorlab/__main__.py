import argparse
import json
from pathlib import Path
import sys

from .data import generate_dataset
from .extraction import search_reports
from .pipeline import run_pipeline
from .storage import read_library
from .validation import ValidationConfig


def main():
    parser = argparse.ArgumentParser(description="金融研报因子研究：抽取、计算、验证、入库与报告")
    commands = parser.add_subparsers(dest="command", required=True)
    demo = commands.add_parser("demo", help="用明确标注的合成数据运行完整流程")
    demo.add_argument("--output", type=Path, default=Path("runs/demo"))
    demo.add_argument("--seed", type=int, default=42)
    demo.add_argument("--days", type=int, default=420)
    demo.add_argument("--assets", type=int, default=24)
    demo.add_argument("--policy", type=Path)
    run = commands.add_parser("run", help="读取有清单的数据和研报运行研究流程")
    run.add_argument("--report", required=True, type=Path)
    run.add_argument("--data-dir", required=True, type=Path)
    run.add_argument("--output", type=Path, default=Path("runs/research"))
    run.add_argument("--extractor", choices=("table", "model"), default="table")
    run.add_argument("--policy", type=Path)
    search = commands.add_parser("search", help="本地全文字符词组检索，不访问网络")
    search.add_argument("--query", required=True)
    search.add_argument("--directory", required=True, type=Path)
    library = commands.add_parser("library", help="只读查询因子库，保留证据模式")
    library.add_argument("--db", required=True, type=Path)
    library.add_argument("--status", choices=("valid", "invalid", "pending_data", "duplicate", "pending_confirmation", "code_failed"))
    args = parser.parse_args()
    try:
        if args.command == "search":
            if not args.directory.is_dir():
                raise ValueError("检索目录不存在")
            result = search_reports(args.query, args.directory)
        elif args.command == "library":
            result = read_library(args.db, args.status)
        else:
            policy = ValidationConfig(**json.loads(args.policy.read_text(encoding="utf-8"))) if args.policy else ValidationConfig()
            if args.command == "demo":
                if args.days < 100 or args.assets < policy.minimum_assets:
                    raise ValueError("演示至少需要100个工作日，资产数不得少于策略 minimum_assets")
                data_dir = args.output / "dataset"
                generate_dataset(data_dir, seed=args.seed, days=args.days, assets=args.assets)
                report_path = data_dir / "demo_report.md"
                extractor = "table"
            else:
                data_dir, report_path, extractor = args.data_dir, args.report, args.extractor
            run_result = run_pipeline(report_path, data_dir, args.output, config=policy,
                                      extractor=extractor, policy_explicit=args.policy is not None)
            result = {"run_id": run_result["run_id"], "evidence_mode": run_result["evidence_mode"],
                      "candidates": len(run_result["factors"]), "status_counts": run_result["status_counts"],
                      "report": str((args.output / "report.html").resolve())}
        print(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False))
        return 0
    except (ValueError, OSError, TypeError, ImportError) as exc:
        print(json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
