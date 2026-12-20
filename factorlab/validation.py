"""Time-purged cross-sectional IC evaluation with explicitly versioned policies."""

from dataclasses import asdict, dataclass
import math

import numpy as np
import pandas as pd


@dataclass(frozen=True)
class ValidationConfig:
    horizon: int = 5
    train_fraction: float = .6
    validation_fraction: float = .2
    minimum_assets: int = 8
    minimum_dates: int = 20
    minimum_coverage: float = .6
    minimum_ic: float = .015
    minimum_icir: float = .1
    policy_id: str = "synthetic-demo-policy"
    policy_version: str = "1.0"
    bootstrap_samples: int = 200
    block_length: int = 5

    def __post_init__(self):
        for name, minimum, maximum in (("horizon", 1, 63), ("minimum_assets", 3, 100000),
                ("minimum_dates", 1, 100000), ("bootstrap_samples", 10, 10000), ("block_length", 1, 252)):
            value = getattr(self, name)
            if type(value) is not int or not minimum <= value <= maximum:
                raise ValueError("非法验证参数: " + name)
        for name in ("train_fraction", "validation_fraction", "minimum_coverage", "minimum_ic", "minimum_icir"):
            value = getattr(self, name)
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                raise ValueError("非法验证参数: " + name)
        if not (0 < self.train_fraction < 1 and 0 < self.validation_fraction < 1
                and self.train_fraction + self.validation_fraction < 1
                and 0 <= self.minimum_coverage <= 1 and 0 <= self.minimum_ic <= 1 and self.minimum_icir >= 0):
            raise ValueError("时间切分或阈值超出范围")
        if not all(isinstance(value, str) and value.strip() for value in (self.policy_id, self.policy_version)):
            raise ValueError("策略标识和版本不能为空")


def build_targets(panel, horizon):
    result = panel[["date", "asset", "close"]].copy()
    grouped = result.groupby("asset", sort=False)
    result["target_return"] = grouped["close"].shift(-horizon) / result["close"] - 1
    result["target_end"] = grouped["date"].shift(-horizon)
    return result


def split_targets(targets, config):
    dates = sorted(targets["date"].unique())
    first = int(len(dates) * config.train_fraction)
    second = int(len(dates) * (config.train_fraction + config.validation_fraction))
    if first < 1 or second <= first or second >= len(dates):
        raise ValueError("时间范围不足以划分训练、验证和测试集")
    result = []
    for name, start, end in (("train", 0, first), ("validation", first, second), ("test", second, len(dates))):
        split_end = dates[end - 1]
        mask = ((targets["date"] >= dates[start]) & (targets["date"] <= split_end)
                & (targets["target_end"] <= split_end) & targets["target_return"].notna())
        subset = targets.loc[mask].copy()
        subset["split"] = name
        subset["split_end"] = split_end
        result.append(subset)
    return pd.concat(result).sort_index()


def _correlation(first, second):
    x, y = np.asarray(first, dtype=float), np.asarray(second, dtype=float)
    if len(x) < 3 or not np.isfinite(x).all() or not np.isfinite(y).all():
        return None
    x_scale, y_scale = np.max(np.abs(x)), np.max(np.abs(y))
    if x_scale == 0 or y_scale == 0:
        return None
    x, y = x / x_scale, y / y_scale
    x, y = x - x.mean(), y - y.mean()
    x_norm, y_norm = np.linalg.norm(x), np.linalg.norm(y)
    if x_norm == 0 or y_norm == 0:
        return None
    value = float(np.clip(np.dot(x / x_norm, y / y_norm), -1, 1))
    return value if np.isfinite(value) else None


def _confidence_interval(values, config, seed):
    if len(values) <= config.block_length:
        return [None, None]
    random = np.random.default_rng(seed)
    size = len(values)
    block = config.block_length
    starts = random.integers(0, size, size=(config.bootstrap_samples, math.ceil(size / block)))
    indices = (starts[:, :, None] + np.arange(block)) % size
    samples = np.asarray(values)[indices.reshape(config.bootstrap_samples, -1)[:, :size]].mean(axis=1)
    return [float(value) for value in np.quantile(samples, [.025, .975])]


def evaluate_factor(panel, values, direction, config, seed=42):
    if type(direction) is not int or direction not in (-1, 1):
        raise ValueError("因子方向必须预先指定为1或-1")
    data = split_targets(build_targets(panel, config.horizon), config)
    data["factor_value"] = pd.to_numeric(values, errors="coerce").replace([np.inf, -np.inf], np.nan).reindex(data.index) * direction
    summaries = {}
    daily = []
    for index, name in enumerate(("train", "validation", "test")):
        split = data[data["split"] == name]
        pair = split.dropna(subset=["factor_value", "target_return"])
        rows = []
        for date, group in pair.groupby("date", sort=True):
            if len(group) < config.minimum_assets:
                continue
            ic = _correlation(group["factor_value"], group["target_return"])
            rank_ic = _correlation(group["factor_value"].rank(), group["target_return"].rank())
            if ic is not None and rank_ic is not None:
                row = {"date": pd.Timestamp(date).date().isoformat(), "split": name,
                       "ic": ic, "rank_ic": rank_ic, "assets": len(group)}
                rows.append(row)
                daily.append(row)
        ics = np.array([row["ic"] for row in rows])
        standard_deviation = float(ics.std(ddof=1)) if len(ics) > 1 else 0.0
        mean_ic = float(ics.mean()) if len(ics) else None
        summaries[name] = {
            "n_dates": len(rows), "paired_observations": len(pair), "eligible_observations": len(split),
            "coverage": len(pair) / len(split) if len(split) else 0.0,
            "ic_mean": mean_ic,
            "rank_ic_mean": float(np.mean([row["rank_ic"] for row in rows])) if rows else None,
            "icir": mean_ic / standard_deviation if standard_deviation > 1e-12 else None,
            "ic_mean_block_bootstrap_ci95": _confidence_interval(ics, config, seed + index),
            "ci_status": "available" if len(ics) > config.block_length else "insufficient_dates_for_block_length",
            "first_signal_date": str(split["date"].min().date()) if len(split) else None,
            "last_label_date": str(split["target_end"].max().date()) if len(split) else None,
            "split_end": str(split["split_end"].max().date()) if len(split) else None,
        }
    reasons = []
    status = "valid"
    for name in ("validation", "test"):
        summary = summaries[name]
        if (summary["n_dates"] < config.minimum_dates or summary["coverage"] < config.minimum_coverage
                or summary["icir"] is None):
            status = "pending_data"
            reasons.append(name + "：有效日期、覆盖率或可计算指标不足")
        elif summary["ic_mean"] < config.minimum_ic or summary["icir"] < config.minimum_icir:
            if status != "pending_data":
                status = "invalid"
            reasons.append(name + "：未通过预先配置的方向性 IC 与非年化 ICIR 阈值")
    if not reasons:
        reasons.append("验证集与测试集均通过当前预设阈值；结论仅适用于当前数据证据类型")
    return {"status": status, "reasons": reasons, "splits": summaries, "daily_ic": daily,
            "policy": asdict(config), "metric_definition": "cross_sectional_ic_v1_nonannualized_icir"}
