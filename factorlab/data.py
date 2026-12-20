"""Local synthetic data and publication-aware financial alignment.

Naive timestamps are treated as UTC; aware timestamps are converted to UTC
and returned without a timezone. Publication equality is inclusive. No date
normalization is performed, so an afternoon release is unavailable at midnight.
"""

from datetime import date, datetime
import hashlib
import io
import json
from numbers import Integral, Real
from pathlib import Path

import numpy as np
import pandas as pd


SCHEMA_VERSION = "1.0"
FINANCIAL_FIELDS = (
    "revenue", "net_income", "total_assets", "book_equity", "operating_cash_flow"
)
MARKET_COLUMNS = ("date", "asset", "close", "volume", "open_interest")
FINANCIAL_COLUMNS = ("asset", "period_end", "published_at", *FINANCIAL_FIELDS)
EVIDENCE_MODES = ("synthetic", "user_supplied_unverified")


def _table(frame: pd.DataFrame, required: tuple, label: str) -> pd.DataFrame:
    if not isinstance(frame, pd.DataFrame):
        raise ValueError(f"{label} must be a pandas DataFrame")
    if frame.columns.has_duplicates:
        raise ValueError(f"{label} has duplicate column names")
    missing = set(required).difference(frame.columns)
    if missing:
        raise ValueError(f"{label} missing columns: {', '.join(sorted(missing))}")
    result = frame.loc[:, list(required)].copy().reset_index(drop=True)
    valid = result["asset"].map(lambda x: isinstance(x, str) and bool(x.strip()))
    if not valid.all():
        raise ValueError(f"{label}.asset must contain nonempty strings")
    return result


def _dates(frame: pd.DataFrame, columns: tuple, label: str) -> None:
    for column in columns:
        values = frame[column]
        allowed = values.map(lambda x: isinstance(x, (str, date, datetime, np.datetime64)))
        if not allowed.all() or values.isna().any():
            raise ValueError(f"{label}.{column} must contain valid dates, not numeric dates or nulls")
        try:
            parsed = pd.to_datetime(values, format="mixed", errors="raise", utc=True)
            if parsed.isna().any():
                raise ValueError("missing date")
            frame[column] = parsed.dt.tz_convert(None).astype("datetime64[ns]")
        except (ValueError, TypeError, OverflowError) as exc:
            raise ValueError(f"{label}.{column} contains an invalid date") from exc


def _numbers(frame: pd.DataFrame, columns: tuple, positive: tuple, label: str, nonnegative=None) -> None:
    nonnegative = columns if nonnegative is None else nonnegative
    for column in columns:
        values = frame[column]
        valid = values.map(lambda x: isinstance(x, Real) and not isinstance(x, (bool, np.bool_)))
        if not valid.all():
            raise ValueError(f"{label}.{column} must contain real numbers")
        try:
            numeric = values.to_numpy(dtype=float)
        except (TypeError, ValueError, OverflowError) as exc:
            raise ValueError(f"{label}.{column} must contain finite real numbers") from exc
        if not np.isfinite(numeric).all() or (column in nonnegative and (numeric < 0).any()):
            raise ValueError(f"{label}.{column} must be finite and obey its sign constraint")
        if column in positive and (numeric <= 0).any():
            raise ValueError(f"{label}.{column} must be positive")
        frame[column] = numeric


def align_financials(market: pd.DataFrame, financial: pd.DataFrame) -> pd.DataFrame:
    """Return a copy sorted by (date, asset), using only published fundamentals.

    Choose the greatest available period_end, then its latest published_at.
    Ambiguous duplicate revisions are rejected. Missing releases stay NaN/NaT;
    zero open_interest is retained so the expression engine can mask division
    by zero. Market fields and revenue are nonnegative; close/total_assets
    are strictly positive. Losses, negative cash flow and equity are supported.
    """
    left = _table(market, MARKET_COLUMNS, "market")
    right = _table(financial, FINANCIAL_COLUMNS, "financial")
    _dates(left, ("date",), "market")
    _dates(right, ("period_end", "published_at"), "financial")
    _numbers(left, ("close", "volume", "open_interest"), ("close",), "market")
    _numbers(right, FINANCIAL_FIELDS, ("total_assets",), "financial", nonnegative=("revenue", "total_assets"))
    if left.duplicated(["asset", "date"]).any():
        raise ValueError("market has duplicate asset-date observations")
    if right.duplicated(["asset", "period_end", "published_at"]).any():
        raise ValueError("financial has ambiguous duplicate asset-period-publication revisions")
    if (right["published_at"] < right["period_end"]).any():
        raise ValueError("financial publication cannot precede period_end")

    left = left.sort_values(["date", "asset"]).reset_index(drop=True)
    if right.empty or left.empty:
        for column in FINANCIAL_FIELDS:
            left[column] = np.nan
        left["financial_published_at"] = pd.NaT
        left["financial_period_end"] = pd.NaT
        return left

    # Drop old-period restatements from the event stream before the as-of join.
    # At simultaneous releases, sorting period_end last selects the newest period.
    right = right.sort_values(["asset", "published_at", "period_end"])
    latest_period = right.groupby("asset", sort=False)["period_end"].cummax()
    right = right.loc[right["period_end"].eq(latest_period)]
    right = right.drop_duplicates(["asset", "published_at"], keep="last")
    right = right.rename(columns={
        "published_at": "financial_published_at", "period_end": "financial_period_end"
    }).sort_values(["financial_published_at", "asset"])
    return pd.merge_asof(
        left, right, left_on="date", right_on="financial_published_at", by="asset",
        direction="backward", allow_exact_matches=True,
    ).sort_values(["date", "asset"]).reset_index(drop=True)


def _integer(value, name: str, minimum: int) -> int:
    if isinstance(value, (bool, np.bool_)) or not isinstance(value, Integral) or value < minimum:
        raise ValueError(f"{name} must be an integer >= {minimum}")
    return int(value)


_DEMO_REPORT = """# 合成数据因子研究演示

> “本报告只使用本地程序生成的合成行情与合成财务数据，不引用任何真实证券行情、真实收益或外部网络资料。”

证据模式：synthetic。用途是检查提取、表达式校验、时点合并和研究流程；任何统计结果都只是合成样本的流程验证，不构成真实投资有效性证据。

行情从 2023-01-02 起按工作日生成（未模拟交易所节假日）。价格为正的指数累积过程：共同冲击 m[t]=0.20*m[t-1]+N(0,0.006)，单资产对数收益 r[t]=0.00015+0.18*r[t-1]+beta*m[t]+sigma*epsilon[t]，截断在 [-0.12,0.12]；beta 在 [0.6,1.2]、sigma 在 [0.008,0.016]，epsilon 为独立标准正态噪声。成交量随绝对收益和独立噪声变化；持仓量围绕资产基准随噪声变化。它们是抽象玩具资产，不代表某一真实股票或期货合约。

价格单位为合成货币/单位，成交量为单位/工作日，持仓量为单位。财务字段单位均为合成货币：营业收入、净利润、经营现金流为单季度流量（非累计、非年化），总资产、账面权益为季度末存量。总资产基准为 20 亿至 600 亿，叠加温和增长和独立噪声；收入为资产的一部分，利润与现金流按正利润率生成，账面权益按权益比例生成。全部为人为设定的正值，不由未来市场收益反推。

财务期间为自然季度末；每份财报在期间结束后 30 至 65 个日历日发布。另生成起始日前四个季度，以提供当时已知的初始基本面；尚未发布的数据保持缺失。按 published_at 判断可用性，同日时间戳相等时视为已知，使用已发布的最新期间及该期间最新修订。所有时间按 UTC 解释；日期行情代表当日 00:00，盘中发布不会提前进入当天零点。

以下方向仅为待检验的经济假设，“正向”表示数值越大预期未来表现越强，“负向”表示越弱。原始表格同时保留诊断行，供系统产生实际校验状态；本报告不预填任何校验或回测结果。

| 因子名称 | 公式 | 经济含义 | 方向 |
| --- | --- | --- | --- |
| 换手持仓比 | volume/open_interest | 成交相对于存量持仓的活跃程度；零持仓时该比值应视为缺失 | 正向 |
| 二十日动量 | pct_change(close,20) | 过去二十个工作日的价格延续假设 | 正向 |
| 二十日波动率 | rolling_std(pct_change(close,1),20) | 日收益波动衡量风险暴露，低波动假设有待验证 | 负向 |
| 相对成交量 | volume/rolling_mean(volume,20) | 当前交易活跃程度相对近期均量的偏离 | 正向 |
| 季度资产盈利率 | net_income/total_assets | 已发布的季度利润相对于期末资产的盈利效率，非年化 | 正向 |
| 应计利润率 | (net_income-operating_cash_flow)/total_assets | 盈利中未由经营现金流支持的部分 | 负向 |
| 权益资产比 | book_equity/total_assets | 资本结构中的权益缓冲；不是账面市值比 | 正向 |
| 诊断：负滞后 | lag(close,-1) | 非法前视参数，应被拒绝 | 正向 |
| 诊断：未知字段 | market_cap/total_assets | 输入不包含 market_cap，应标记不支持 | 正向 |
| 诊断：重复表达式 | pct_change(close,20) | 与“二十日动量”相同，应识别重复来源 | 正向 |
| 诊断：常数 | 1 | 无横截面或时间变化，应识别为常数无效候选 | 正向 |
"""


def generate_dataset(output: Path, seed: int = 42, days: int = 420, assets: int = 24) -> dict:
    """Write four reproducible demo artifacts and return their manifest.

    This function performs no network access. Bytes are deterministic for the
    same parameters in the same numpy/pandas environment; no wall clock or
    output directory appears in the manifest or report.
    """
    seed = _integer(seed, "seed", 0)
    days = _integer(days, "days", 1)
    assets = _integer(assets, "assets", 1)
    output = Path(output)
    rng = np.random.default_rng(seed)
    try:
        dates = pd.bdate_range("2023-01-02", periods=days)
    except (ValueError, OverflowError) as exc:
        raise ValueError("days exceeds the supported timestamp range") from exc
    names = [f"SYN{i + 1:03d}" for i in range(assets)]
    asset_base = rng.uniform(2e9, 60e9, assets)
    equity_fraction = rng.uniform(0.35, 0.75, assets)
    margin = rng.uniform(0.06, 0.20, assets)
    base_volume = rng.uniform(2e5, 3e6, assets)
    base_interest = rng.uniform(2e6, 2e7, assets)
    beta = rng.uniform(0.6, 1.2, assets)
    sigma = rng.uniform(0.008, 0.016, assets)
    prices = rng.uniform(15.0, 150.0, assets)
    previous_return = np.zeros(assets)
    common = 0.0
    market_rows = []
    for timestamp in dates:
        common = 0.20 * common + rng.normal(0.0, 0.006)
        returns = 0.00015 + 0.18 * previous_return + beta * common + sigma * rng.normal(size=assets)
        returns = np.clip(returns, -0.12, 0.12)
        prices = prices * np.exp(returns)
        volume = np.rint(base_volume * np.exp(8 * np.abs(returns) + rng.normal(0, 0.18, assets)))
        interest = np.rint(base_interest * np.exp(rng.normal(0, 0.045, assets)))
        for i, asset in enumerate(names):
            market_rows.append((timestamp, asset, prices[i], volume[i], interest[i]))
        previous_return = returns
    market = pd.DataFrame(market_rows, columns=MARKET_COLUMNS)

    periods = pd.period_range(start="2022Q1", end=dates[-1].to_period("Q"), freq="Q")
    financial_rows = []
    for quarter_number, quarter in enumerate(periods):
        period_end = quarter.end_time.normalize()
        if period_end > dates[-1]:
            continue
        for i, asset in enumerate(names):
            total_assets = asset_base[i] * np.exp(0.012 * quarter_number + rng.normal(0, 0.025))
            revenue = total_assets * rng.uniform(0.12, 0.24)
            net_income = revenue * margin[i] * rng.uniform(0.85, 1.15)
            cash_flow = net_income * rng.uniform(0.65, 1.35)
            book_equity = total_assets * equity_fraction[i]
            published_at = period_end + pd.Timedelta(days=int(rng.integers(30, 66)))
            financial_rows.append((
                asset, period_end, published_at, revenue, net_income,
                total_assets, book_equity, cash_flow,
            ))
    financial = pd.DataFrame(financial_rows, columns=FINANCIAL_COLUMNS).sort_values(
        ["asset", "period_end", "published_at"]
    ).reset_index(drop=True)
    align_financials(market, financial)

    output.mkdir(parents=True, exist_ok=True)
    for name, frame in (("market.csv", market), ("financial.csv", financial)):
        frame.to_csv(
            output / name, index=False, encoding="utf-8", float_format="%.10f",
            date_format="%Y-%m-%d", lineterminator="\n",
        )
    manifest = {
        "schema_version": SCHEMA_VERSION,
        "evidence_mode": "synthetic",
        "seed": seed,
        "counts": {
            "assets": assets, "days": days,
            "market_rows": len(market), "financial_rows": len(financial),
        },
        "sha256": {
            name: hashlib.sha256((output / name).read_bytes()).hexdigest()
            for name in ("market.csv", "financial.csv")
        },
        "units": {
            "close": "synthetic currency per unit",
            "volume": "units per business day", "open_interest": "units",
            "revenue": "synthetic currency, single quarter",
            "net_income": "synthetic currency, single quarter",
            "operating_cash_flow": "synthetic currency, single quarter",
            "total_assets": "synthetic currency, quarter-end stock",
            "book_equity": "synthetic currency, quarter-end stock",
        },
        "mechanism": {
            "market": "Clipped AR(1) log returns with shared AR(1) shock and independent innovations; see demo_report.md.",
            "financial": "Positive quarterly levels with independent noise; four pre-start quarters; 30-65 calendar-day release lag.",
            "calendar": "Weekdays only, not an exchange holiday calendar; UTC midnight timestamps.",
            "evidence": "Fully synthetic pipeline validation, never evidence of real investment returns.",
        },
    }
    (output / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n"
    )
    (output / "demo_report.md").write_text(_DEMO_REPORT, encoding="utf-8", newline="\n")
    return manifest


def _read_manifest(data_dir: Path) -> dict:
    try:
        manifest = json.loads((data_dir / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError, UnicodeError) as exc:
        raise ValueError("Cannot read a valid manifest.json") from exc
    if not isinstance(manifest, dict):
        raise ValueError("manifest must be an object")
    if manifest.get("schema_version") != SCHEMA_VERSION:
        raise ValueError(f"Unsupported manifest schema_version; expected {SCHEMA_VERSION}")
    if manifest.get("evidence_mode") not in EVIDENCE_MODES:
        raise ValueError("manifest evidence_mode must be synthetic or user_supplied_unverified")
    if manifest["evidence_mode"] == "synthetic" or manifest.get("seed") is not None:
        _integer(manifest.get("seed"), "manifest.seed", 0)
    counts = manifest.get("counts")
    if not isinstance(counts, dict):
        raise ValueError("manifest counts must be an object")
    for name in ("assets", "days", "market_rows", "financial_rows"):
        _integer(counts.get(name), f"manifest.counts.{name}", 0 if name == "financial_rows" else 1)
    hashes = manifest.get("sha256")
    if not isinstance(hashes, dict):
        raise ValueError("manifest must declare CSV sha256 hashes")
    for name in ("market.csv", "financial.csv"):
        digest = hashes.get(name)
        if not isinstance(digest, str) or len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest):
            raise ValueError(f"manifest sha256 for {name} must be a lowercase SHA256 digest")
    return manifest


def load_dataset(data_dir: Path) -> tuple[pd.DataFrame, dict]:
    """Verify declared evidence, CSV bytes and counts, then align by publication.

    SHA256 establishes consistency with the local manifest, not authenticity
    of an external source. User data is explicitly unverified. Both modes use
    schema 1.0, the same columns/validation, and the same counts/hash layout.
    """
    data_dir = Path(data_dir)
    manifest = _read_manifest(data_dir)
    frames = {}
    for name in ("market.csv", "financial.csv"):
        try:
            payload = (data_dir / name).read_bytes()
        except OSError as exc:
            raise ValueError(f"Cannot read dataset file {name}") from exc
        if hashlib.sha256(payload).hexdigest() != manifest["sha256"][name]:
            raise ValueError(f"SHA256 integrity mismatch for {name}")
        try:
            # Parse the verified bytes, rather than reopening a mutable file.
            frames[name] = pd.read_csv(io.BytesIO(payload), dtype={"asset": str}, keep_default_na=False)
        except (ValueError, UnicodeError, OSError) as exc:
            raise ValueError(f"Cannot parse {name}") from exc
    market, financial = frames["market.csv"], frames["financial.csv"]
    panel = align_financials(market, financial)
    actual_counts = {
        "assets": panel["asset"].nunique(), "days": panel["date"].nunique(),
        "market_rows": len(market), "financial_rows": len(financial),
    }
    for name, actual in actual_counts.items():
        if manifest["counts"][name] != actual:
            raise ValueError(f"manifest count mismatch for {name}: declared {manifest['counts'][name]}, actual {actual}")
    return panel, manifest
