"""Exploratory sensitivity study, restricted to the complete synthetic test panels."""

import argparse
from dataclasses import asdict
import json
from pathlib import Path
import tempfile

import numpy as np

from .classification import classify_factor
from .data import generate_dataset, load_dataset
from .extraction import extract_table
from .formula import Formula
from .validation import build_targets, evaluate_factor, split_targets, ValidationConfig


def family_permutation(factors, returns, *, seed, repetitions):
    """One-sided joint null diagnostic. Keep serial dependence within each asset."""
    x, y = np.asarray(factors, dtype=float), np.asarray(returns, dtype=float)
    if (x.ndim != 3 or y.ndim != 2 or x.shape[1:] != y.shape or not x.shape[0]
            or y.shape[1] < 3 or not y.shape[0] or not np.isfinite(x).all()
            or not np.isfinite(y).all() or not 1 <= repetitions <= 100000):
        raise ValueError("置换检验需要完整的有限矩形测试面板")

    def normalize(a):
        centered = a - a.mean(axis=-1, keepdims=True)
        norm = np.linalg.norm(centered, axis=-1, keepdims=True)
        if (norm == 0).any():
            raise ValueError("常数截面无相关系数")
        return centered / norm

    # Cross-products averaged over time. Each permutation sums one entry
    # per asset, with the same assignment for every date and factor.
    contributions = np.einsum("fta,tb->fab", normalize(x), normalize(y)) / y.shape[0]
    observed = contributions.trace(axis1=1, axis2=2)
    assets = np.arange(y.shape[1])
    rng = np.random.default_rng(seed)
    permutations = np.stack([rng.permutation(assets) for _ in range(repetitions)])
    null = contributions[:, assets, permutations].sum(axis=-1)
    peak = null.max(axis=0)
    result = []
    for value, draws in zip(observed, null):
        def p(sample):
            return (1 + int(np.count_nonzero(sample >= value - 1e-12))) / (1 + repetitions)
        result.append(dict(observed=float(value), raw_p=p(draws), max_p=p(peak),
                           placebo_mean=float(draws.mean()), placebo_q95=float(np.quantile(draws,.95))))
    return result


def run_one(seed, repetitions=1999):
    policy = ValidationConfig()
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        generate_dataset(root, seed=seed)
        panel, manifest = load_dataset(root)
        candidates = extract_table((root/"demo_report.md").read_text(encoding="utf-8"))
    targets = split_targets(build_targets(panel, policy.horizon), policy)
    evaluation = targets.loc[targets["split"].eq("test")]
    def matrix(series):
        return evaluation.assign(measure=series).pivot(index="date", columns="asset", values="measure").to_numpy()
    rows, matrices = [], []
    for item in candidates:
        category = classify_factor(item)
        if category["candidate_role"] != "research":
            continue
        values = Formula(item["expression"]).evaluate(panel)
        validation = evaluate_factor(panel, values, item["direction"], policy)
        matrices.append(matrix(values * item["direction"]))
        test = validation["splits"]["test"]
        rows.append(dict(name=item["name"], category=category["category"], expression=item["expression"],
                         direction=item["direction"], status=validation["status"], n_dates=test["n_dates"],
                         validation_ic=validation["splits"]["validation"]["ic_mean"],
                         test_ic=test["ic_mean"], test_icir=test["icir"]))
    results = family_permutation(matrices, matrix(evaluation["target_return"]),
                                 seed=10000+seed, repetitions=repetitions)
    for row, result in zip(rows, results):
        if abs(row["test_ic"] - result["observed"]) > 1e-10:
            raise ValueError("置换检验的观测统计量与主验证引擎不一致")
        row.update(result)
    return dict(seed=seed, counts=manifest["counts"], sha256=manifest["sha256"], factors=rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    seeds = [42, *range(100, 120)]
    runs = []
    for seed in seeds:
        runs.append(run_one(seed))
        print("已完成合成面板", seed, flush=True)
    groups = []
    for candidate in runs[0]["factors"]:
        name = candidate["name"]
        rows = [next(r for r in run["factors"] if r["name"] == name) for run in runs[1:]]
        groups.append(dict(name=name, panels=len(rows), mean_test_ic=float(np.mean([r["test_ic"] for r in rows])),
            passes=sum(r["status"] == "valid" for r in rows),
            exceeds_joint_null=sum(r["max_p"] <= .05 for r in rows),
            both=sum(r["status"] == "valid" and r["max_p"] <= .05 for r in rows)))
    out = dict(evidence_mode="synthetic", policy=asdict(ValidationConfig()), original_seed=42,
               replication_seeds=seeds[1:], permutations_per_panel=1999, groups=groups, runs=runs)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(out, ensure_ascii=False, indent=2, allow_nan=False)+"\n", encoding="utf-8")
    print(json.dumps(groups, ensure_ascii=False))


if __name__ == "__main__":
    main()
