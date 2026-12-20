"""探索性对照：核对样本后计算七因子减去财务输入遮蔽版的批内差异。"""

import argparse
import json
from pathlib import Path

import pandas as pd

from .forecast import FEATURES, METRICS, by_model, paired_difference
from .forecast_study import FINANCIAL_FEATURES, verify


def check_pairs(full, control, left, right):
    if (full["protocol"].get("masked") or
            control["protocol"] != dict(full["protocol"], masked=list(FINANCIAL_FEATURES))):
        raise ValueError("遮蔽对照或训练协议不匹配")
    if full["design"] != control["design"] or full["evidence_mode"] != control["evidence_mode"]:
        raise ValueError("实验设计与数据类型必须相同")
    for a, b in zip(full["runs"], control["runs"], strict=True):
        if any(a.get(k) != b.get(k) for k in ("pair", "data", "external", "splits")):
            raise ValueError("输入清单、批次或区间不一致")
        for name in FINANCIAL_FEATURES:
            i = list(FEATURES).index(name)
            if b["scaling"]["x_mean"][i] != 0 or b["scaling"]["x_scale"][i] != 1:
                raise ValueError("财务输入未在训练前遮蔽")
    columns = ["pair", "sample", "date", "asset", "target_end", "target_return",
               *(k for k in FEATURES if k not in FINANCIAL_FEATURES)]
    if not left[columns].equals(right[columns]):
        raise ValueError("逐行测试样本、标签或行情特征不匹配")
    if not (right[list(FINANCIAL_FEATURES)] == 0).all().all():
        raise ValueError("测试集遮蔽不完整")


def compare(full_dir, control_dir):
    def read(folder):
        folder = Path(folder)
        verify(folder)
        study = json.loads((folder / "study.json").read_text(encoding="utf-8"))
        data = pd.read_csv(folder / "predictions.csv.gz", float_precision="round_trip",
                           dtype={"asset": str}, keep_default_na=False)
        return study, data

    full, left = read(full_dir)
    control, right = read(control_dir)
    check_pairs(full, control, left, right)
    result = {}
    for side in full["summary"]:
        pairs = [(by_model(a["scores"][side]), by_model(b["scores"][side]))
                 for a, b in zip(full["runs"], control["runs"], strict=True)]
        result[side] = {}
        for name in ("ridge", "tree", "mlp"):
            result[side][name] = {}
            for metric in METRICS:
                diffs = [a[name][metric] - b[name][metric] for a, b in pairs
                         if None not in (a[name][metric], b[name][metric])]
                result[side][name][metric] = paired_difference(diffs, metric in ("rmse", "mae"))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("full", type=Path)
    parser.add_argument("control", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = compare(args.full, args.control)
    if args.output:
        with args.output.open("x", encoding="utf-8", newline="\n") as stream:
            json.dump(result, stream, indent=2, allow_nan=False)
            stream.write("\n")
    for side, models in result.items():
        print(side, "七因子 MLP 减去财务遮蔽版 RMSE：", models["mlp"]["rmse"])


if __name__ == "__main__":
    main()
