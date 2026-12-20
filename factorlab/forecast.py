"""Seven fixed, point-in-time factors. No test data enters fit_models."""

from copy import deepcopy
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler

from .classification import classify_factor
from .data import DEMO_REPORT
from .extraction import extract_table
from .formula import Formula
from .validation import ValidationConfig, build_targets, split_targets


FEATURES = {row["name"]: row["expression"] for row in extract_table(DEMO_REPORT)
            if classify_factor(row)["candidate_role"] == "research"}
POLICY = ValidationConfig()
INITIALIZATIONS = (11, 29, 47)
MLP_NAMES = tuple(f"mlp_{seed}" for seed in INITIALIZATIONS)
BASELINES = ("zero", "ridge", "tree")
METRICS = ("rmse", "mae", "ic", "rank_ic")
RIDGE_GRID = (0.1, 10, 1000, 10000)
TREE_GRID = (20, 60, 120)
TREE_OPTIONS = dict(learning_rate=0.05, max_leaf_nodes=7, min_samples_leaf=50,
                    l2_regularization=1.0, early_stopping=False, random_state=0)
MLP_OPTIONS = dict(hidden_layer_sizes=(64, 32), activation="relu", solver="adam",
                   batch_size=128, learning_rate_init=0.001, alpha=0.001,
                   shuffle=True, early_stopping=False)
MAX_EPOCHS = 60
PATIENCE = 8
BOOTSTRAP_SEED = 20261220
BOOTSTRAP_SAMPLES = 10000


def prepare(panel):
    """Set date boundaries before dropping warm-up rows or missing disclosures."""
    if (panel["financial_published_at"] > panel["date"]).any():
        raise ValueError("检测到尚未披露的财务数据")
    labels = split_targets(build_targets(panel, POLICY.horizon), POLICY)
    for name, expression in FEATURES.items():
        labels[name] = Formula(expression).evaluate(panel).reindex(labels.index)
    usable = np.isfinite(labels[[*FEATURES, "target_return"]]).all(axis=1)
    parts = {}
    for name in ("train", "validation", "test"):
        part = labels.loc[usable & labels["split"].eq(name)].copy()
        counts = part.groupby("date").size()
        if (counts >= POLICY.minimum_assets).sum() < POLICY.minimum_dates:
            raise ValueError(f"{name}：完整因子截面不足，需至少 {POLICY.minimum_dates} 日、每天至少 {POLICY.minimum_assets} 个资产")
        parts[name] = part
    return parts


def _x(frame, scaling):
    return (frame[list(FEATURES)].to_numpy(dtype=float) - scaling["x_mean"]) / scaling["x_scale"]


def _restore(prediction, scaling):
    return prediction * scaling["y_scale"] + scaling["y_mean"]


@dataclass
class Fitted:
    models: dict
    scaling: dict
    history: dict

    def predict(self, frame):
        inputs = _x(frame, self.scaling)
        return {"zero": np.zeros(len(frame)),
                **{k: _restore(m.predict(inputs), self.scaling) for k, m in self.models.items()}}

    def weights(self, name):
        network = self.models[name]
        return {f"{kind}{i}": a for kind, arrays in (("w", network.coefs_), ("b", network.intercepts_))
                for i, a in enumerate(arrays)}


def forward_mlp(frame, scaling, weights):
    """Replay numeric arrays only; no serialized model objects or optimizer needed."""
    layer = _x(frame, scaling)
    for i in range(2):
        layer = np.maximum(0.0, layer @ weights[f"w{i}"] + weights[f"b{i}"])
    return _restore((layer @ weights["w2"] + weights["b2"]).ravel(), scaling)


def _epochs(x, y, seed):
    # Reuse the same optimizer and evolving RNG. sklearn's internal holdout
    # would randomly sample dates, so we control validation outside the model.
    model = MLPRegressor(**MLP_OPTIONS, random_state=np.random.RandomState(seed),
                         n_iter_no_change=MAX_EPOCHS + 1)
    for epoch in range(1, MAX_EPOCHS + 1):
        model.partial_fit(x, y)
        yield epoch, model


def fit_models(train, validation):
    """No test features, labels or test-time normalizers are arguments here."""
    xs = StandardScaler().fit(train[list(FEATURES)].to_numpy(dtype=float))
    ys = StandardScaler().fit(train[["target_return"]].to_numpy(dtype=float))
    scaling = dict(x_mean=xs.mean_.tolist(), x_scale=xs.scale_.tolist(),
                   y_mean=float(ys.mean_[0]), y_scale=float(ys.scale_[0]))
    x, xv = _x(train, scaling), _x(validation, scaling)
    y, yv = (part["target_return"].to_numpy(dtype=float) for part in (train, validation))
    z = (y - scaling["y_mean"]) / scaling["y_scale"]
    fitted = Fitted({}, scaling, {})

    def select(name, sequence, patience=None):
        trials = []
        best = np.inf
        for parameter, model in sequence:
            def error(features, target):
                residual = _restore(model.predict(features), scaling) - target
                return float(np.sqrt(np.mean(residual ** 2)))
            trial = dict(parameter=parameter, train_rmse=error(x, y), validation_rmse=error(xv, yv))
            if not np.isfinite([trial["train_rmse"], trial["validation_rmse"]]).all():
                raise ValueError(f"{name} 出现非有限误差")
            trials.append(trial)
            if trial["validation_rmse"] < best:
                best, selected = trial["validation_rmse"], parameter
                # partial_fit mutates the network on the next iteration.
                fitted.models[name] = deepcopy(model) if patience else model
            if patience and parameter - selected >= patience:
                break
        fitted.history[name] = dict(trials=trials, selected=selected)

    select("ridge", ((a, Ridge(alpha=a).fit(x, z)) for a in RIDGE_GRID))
    select("tree", ((n, HistGradientBoostingRegressor(max_iter=n, **TREE_OPTIONS).fit(x, z))
                    for n in TREE_GRID))
    for seed in INITIALIZATIONS:
        select(f"mlp_{seed}", _epochs(x, z, seed), PATIENCE)
    return fitted


def score(frame, prediction):
    """Row-weighted errors but equal-date IC; a constant has undefined IC."""
    pred = np.asarray(prediction, dtype=float)
    y = frame["target_return"].to_numpy(dtype=float)
    if (not len(y) or y.shape != pred.shape or not np.isfinite(pred).all()
            or not np.isfinite(y).all() or frame["date"].isna().any()):
        raise ValueError("测试集日期、预测与标签必须完整、等长且有限")
    pairs = pd.DataFrame({"actual": y, "pred": pred, "date": frame["date"].to_numpy()})
    daily = pairs.groupby("date", sort=True)[["actual", "pred"]]
    ranks = daily.rank(method="average").to_numpy()
    values = pairs[["actual", "pred"]].to_numpy()
    ic, rank = [], []
    for idx in daily.indices.values():
        if len(idx) < POLICY.minimum_assets or (np.ptp(values[idx], axis=0) == 0).any():
            continue
        ic.append(np.corrcoef(values[idx].T)[0, 1])
        rank.append(np.corrcoef(ranks[idx].T)[0, 1])
    residual = pred - y
    return dict(rmse=float(np.sqrt(np.mean(residual**2))), mae=float(np.mean(np.abs(residual))),
                ic=float(np.mean(ic)) if ic else None, ic_dates=len(ic),
                rank_ic=float(np.mean(rank)) if rank else None)


def by_model(row):
    """Equal weight per initialization, not a prediction ensemble."""
    result = {m: row[m] for m in BASELINES}
    result["mlp"] = {}
    for metric in METRICS:
        values = [row[m][metric] for m in MLP_NAMES]
        result["mlp"][metric] = None if None in values else float(np.mean(values))
    return result


def paired_difference(values, lower_is_better):
    diff = np.asarray(values)
    limits = None
    if len(diff) > 1:
        rng = np.random.default_rng(BOOTSTRAP_SEED)
        means = rng.choice(diff, size=(BOOTSTRAP_SAMPLES, len(diff)), replace=True).mean(axis=1)
        limits = np.quantile(means, [0.025, 0.975]).tolist()
    return dict(n=len(diff), mean=float(diff.mean()) if len(diff) else None, ci95=limits,
                wins=int(np.sum(diff < 0 if lower_is_better else diff > 0)),
                ties=int(np.sum(diff == 0)))


def summarize(batches):
    rows = [by_model(row) for row in batches]
    models, paired = {}, {}
    for model in (*BASELINES, "mlp"):
        models[model] = {}
        if model in BASELINES:
            paired[model] = {}
        for metric in METRICS:
            values = [r[model][metric] for r in rows if r[model][metric] is not None]
            models[model][metric] = dict(
                n=len(values), mean=float(np.mean(values)) if values else None,
                sd=float(np.std(values, ddof=1)) if len(values) > 1 else None,
                positive=sum(v > 0 for v in values) if values else None)
            if model in BASELINES:
                differences = [r["mlp"][metric] - r[model][metric] for r in rows
                               if None not in (r["mlp"][metric], r[model][metric])]
                paired[model][metric] = paired_difference(differences, metric in ("rmse", "mae"))
    return dict(models=models, paired=paired)
