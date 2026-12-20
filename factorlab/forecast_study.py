"""实际训练、归档和离线复算七因子收益预测实验。"""

import argparse
import gzip
import hashlib
from importlib.metadata import version
import json
from pathlib import Path
import platform
import tempfile

import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits

from . import __version__
from .data import generate_dataset, load_dataset
from .forecast import (
    BASELINES, BOOTSTRAP_SAMPLES, BOOTSTRAP_SEED, FEATURES, INITIALIZATIONS, MAX_EPOCHS,
    MLP_NAMES, MLP_OPTIONS, PATIENCE, POLICY, RIDGE_GRID, TREE_GRID, TREE_OPTIONS,
    fit_models, forward_mlp, prepare, score, summarize,
)


ARTIFACTS = ("study.json", "weights.npz", "predictions.csv.gz", "metrics.csv")
PREDICTORS = (*BASELINES, *MLP_NAMES)
LAYERS = ("w0", "b0", "w1", "b1", "w2", "b2")
FINANCIAL_FEATURES = ("季度资产盈利率", "应计利润率", "权益资产比")


def _digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
                    encoding="utf-8", newline="\n")


def _protocol():
    return dict(features=FEATURES, horizon=POLICY.horizon,
                train_fraction=POLICY.train_fraction, validation_fraction=POLICY.validation_fraction,
                min_assets=POLICY.minimum_assets, min_dates=POLICY.minimum_dates,
                ridge_alpha=RIDGE_GRID, tree_iterations=TREE_GRID, tree=TREE_OPTIONS, mlp=MLP_OPTIONS,
                max_epochs=MAX_EPOCHS, patience=PATIENCE, initializations=INITIALIZATIONS,
                bootstrap_seed=BOOTSTRAP_SEED, bootstrap_samples=BOOTSTRAP_SAMPLES,
                selection="min_validation_rmse", primary="temporal_mlp_minus_ridge_rmse",
                aggregation="equal_weight_metrics_within_pair_then_equal_weight_pairs")


def _environment():
    packages = ("numpy", "pandas", "scipy", "scikit-learn", "threadpoolctl")
    return dict(python=platform.python_version(), system=platform.system(), engine=__version__,
                versions={key: version(key) for key in packages}, thread_limit=1)


def _load(seed, mask_financial, data_dir=None):
    if data_dir is not None:
        panel, manifest = load_dataset(data_dir)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            generate_dataset(tmp, seed=seed)
            panel, manifest = load_dataset(tmp)
    parts = prepare(panel)
    if mask_financial:
        # Mask only after complete cases and split boundaries are fixed.
        for part in parts.values():
            part.loc[:, list(FINANCIAL_FEATURES)] = 0.0
    return parts, {k: manifest.get(k) for k in ("seed", "counts", "sha256", "evidence_mode")}


def _boundaries(part):
    return dict(rows=len(part), dates=int(part.date.nunique()), assets=int(part.asset.nunique()),
                first_signal=part.date.min().isoformat(), last_signal=part.date.max().isoformat(),
                last_label=part.target_end.max().isoformat(), end=part.split_end.max().isoformat())


def _summary(runs):
    return {sample: summarize([run["scores"][sample] for run in runs])
            for sample in runs[0]["scores"]}


def _metric_rows(runs):
    for run in runs:
        for sample, results in run["scores"].items():
            for model, metrics in results.items():
                yield dict(pair=run["pair"], sample=sample, model=model,
                           selected=run["history"].get(model, {}).get("selected"), **metrics)


def _fit_pair(index, data_dir, weights, stream, first, mask_financial):
    parts, manifest = _load(2100 + index, mask_financial, data_dir)
    fitted = fit_models(parts["train"], parts["validation"])
    for name in MLP_NAMES:
        for key, value in fitted.weights(name).items():
            weights[f"p{index}_{name}_{key}"] = value

    run = dict(pair=index, data=manifest, splits={k: _boundaries(v) for k, v in parts.items()},
               scaling=fitted.scaling, history=fitted.history, scores={})
    evaluation = {"temporal": parts["test"]}
    if data_dir is None:
        # Only after model selection is complete do we create the independent panel.
        external, run["external"] = _load(3100 + index, mask_financial)
        evaluation["external"] = external["test"]
        run["splits"]["external"] = _boundaries(external["test"])
    for sample, frame in evaluation.items():
        predictions = fitted.predict(frame)
        run["scores"][sample] = {m: score(frame, values) for m, values in predictions.items()}
        audit = frame[["date", "asset", "target_end", "target_return", *FEATURES]].copy()
        audit.insert(0, "sample", sample)
        audit.insert(0, "pair", index)
        for m, values in predictions.items():
            audit[m] = values
        audit.to_csv(stream, index=False, header=first and sample == "temporal", lineterminator="\n")
    return run


def run_study(output, *, pairs=None, start=0, data_dir=None, progress=None, mask_financial=False):
    """Write a new directory atomically. Do not overwrite a previous experiment."""
    if pairs is None:
        pairs = 20 if data_dir is None else 1
    if (type(pairs) is not int or type(start) is not int or not 1 <= pairs <= 100
            or not 0 <= start <= 1000 - pairs):
        raise ValueError("批次范围无效：1 到 100 批，批次序号为 0 至 999")
    if data_dir is not None and (pairs != 1 or start):
        raise ValueError("自备面板只运行一批时间留出实验，不生成独立面板")
    output = Path(output)
    if output.exists():
        raise FileExistsError(f"输出目录已存在，请另选新目录：{output}")
    output.parent.mkdir(exist_ok=True, parents=True)
    runs, weights = [], {}
    with tempfile.TemporaryDirectory(dir=output.parent) as temp, threadpool_limits(limits=1):
        stage = Path(temp) / "archive"
        stage.mkdir()
        with gzip.GzipFile(stage / "predictions.csv.gz", "wb", compresslevel=6, mtime=0) as stream:
            for index in range(start, start + pairs):
                run = _fit_pair(index, data_dir, weights, stream, index == start, mask_financial)
                runs.append(run)
                if progress:
                    progress(len(runs), pairs, run)
        np.savez_compressed(stage / "weights.npz", **weights)
        pd.DataFrame(_metric_rows(runs)).to_csv(stage / "metrics.csv", index=False, lineterminator="\n")
        result = dict(schema="factor-forecast-v1", design="paired" if data_dir is None else "single_panel",
                      evidence_mode=runs[0]["data"]["evidence_mode"], environment=_environment(),
                      protocol=_protocol(), runs=runs, summary=_summary(runs))
        if mask_financial:
            result["protocol"]["masked"] = list(FINANCIAL_FEATURES)
        _write(stage / "study.json", result)
        _write(stage / "checksums.json", {name: _digest(stage / name) for name in ARTIFACTS})
        stage.rename(output)
    return result


def _compare(actual, expected, label):
    if isinstance(actual, dict) and isinstance(expected, dict) and actual.keys() == expected.keys():
        for key, value in actual.items():
            _compare(value, expected[key], f"{label}.{key}")
    elif isinstance(actual, (float, list)) and expected is not None:
        if not np.allclose(actual, expected, atol=1e-12, rtol=1e-10):
            raise ValueError(f"复算不一致：{label}")
    elif actual != expected:
        raise ValueError(f"复算不一致：{label}")


def _replay(run, sample, frame, archive):
    boundary = run["splits"]["test" if sample == "temporal" else "external"]
    dates = pd.to_datetime(frame.date, format="mixed")
    ends = pd.to_datetime(frame.target_end, format="mixed")
    if (len(frame) != boundary["rows"] or dates.nunique() != boundary["dates"]
            or frame.duplicated(["asset", "date"]).any() or not (dates < ends).all()
            or ends.max() > pd.Timestamp(boundary["end"]) or dates.min() != pd.Timestamp(boundary["first_signal"])
            or dates.max() != pd.Timestamp(boundary["last_signal"]) or ends.max() != pd.Timestamp(boundary["last_label"])):
        raise ValueError("归档行数、日期或标签边界不一致")
    if not (frame["zero"] == 0).all():
        raise ValueError("零收益参照错误")
    errors = []
    for name in MLP_NAMES:
        weights = {k: archive[f"p{run['pair']}_{name}_{k}"] for k in LAYERS}
        pred = forward_mlp(frame, run["scaling"], weights)
        error = float(np.max(np.abs(pred - frame[name].to_numpy())))
        if not np.isfinite(error) or error > 1e-12:
            raise ValueError(f"{name} 权重复放不一致")
        errors.append(error)
    metrics = {m: score(frame, frame[m]) for m in PREDICTORS}
    _compare(metrics, run["scores"][sample], f"{run['pair']}/{sample}")
    return max(errors)


def verify(output):
    """Replay archived MLPs and recompute the reported errors, IC and paired results."""
    output = Path(output)
    hashes = json.loads((output / "checksums.json").read_text(encoding="utf-8"))
    if hashes != {name: _digest(output / name) for name in ARTIFACTS}:
        raise ValueError("SHA256 文件校验失败")
    study = json.loads((output / "study.json").read_text(encoding="utf-8"))
    if (study["schema"] != "factor-forecast-v1" or study["protocol"]["features"] != FEATURES
            or list(study["protocol"]["features"]) != list(FEATURES)):
        raise ValueError("实验版本或特征不一致")
    runs = study["runs"]
    samples = ["temporal", "external"] if study["design"] == "paired" else ["temporal"]
    panels = pd.read_csv(output / "predictions.csv.gz", dtype={"asset": str}, keep_default_na=False,
                         float_precision="round_trip")
    grouped = panels.groupby(["pair", "sample"])
    pairs = {run["pair"] for run in runs}
    if len(pairs) != len(runs) or set(grouped.groups) != {(p, s) for p in pairs for s in samples}:
        raise ValueError("测试批次不完整或重复")
    errors = []
    with np.load(output / "weights.npz", allow_pickle=False) as archive, threadpool_limits(limits=1):
        for run in runs:
            if list(run["scores"]) != samples:
                raise ValueError("测试集类型不一致")
            for sample in samples:
                frame = grouped.get_group((run["pair"], sample))
                errors.append(_replay(run, sample, frame, archive))
    _compare(_summary(runs), study["summary"], "summary")
    metrics = pd.read_csv(output / "metrics.csv", float_precision="round_trip")
    try:
        pd.testing.assert_frame_equal(metrics, pd.DataFrame(_metric_rows(runs)), check_dtype=False,
                                      rtol=1e-10, atol=1e-12)
    except AssertionError as exc:
        raise ValueError("指标表与实验记录不一致") from exc
    return dict(pairs=len(runs), networks=len(runs) * len(MLP_NAMES), rows=len(panels),
                max_replay_error=max(errors))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--output", type=Path, help="新建输出目录")
    action.add_argument("--verify", type=Path, help="离线校验已归档实验")
    parser.add_argument("--pairs", type=int, help="合成实验的面板对数，默认 20")
    parser.add_argument("--start", type=int, default=0, help="从第几个种子偏移开始，默认 0")
    parser.add_argument("--data-dir", type=Path, help="已有清单和双表的单面板，只做时间留出检验")
    parser.add_argument("--mask-financial", action="store_true", help="消融对照：将三项财务输入固定为零并重新训练")
    args = parser.parse_args()
    if args.verify and (args.pairs is not None or args.start or args.data_dir or args.mask_financial):
        parser.error("离线校验不接受训练参数")

    def progress(i, n, run):
        epochs = [run["history"][key]["selected"] for key in MLP_NAMES]
        print(f"[{i}/{n}] 已训练，三次 MLP 的验证最优轮次：{epochs}", flush=True)

    try:
        if args.output:
            result = run_study(args.output, pairs=args.pairs, start=args.start,
                               data_dir=args.data_dir, progress=progress, mask_financial=args.mask_financial)
            for name, summary in result["summary"].items():
                print(name, "MLP - 岭回归 RMSE：", summary["paired"]["ridge"]["rmse"])
        print("离线复核：", verify(args.output or args.verify))
    except (OSError, ValueError, KeyError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
