# 抽取与分类本地评测

数据类型：`in_house_authored_synthetic_prose`；文档数：2。
分类依据为名称关键词或正文明确类别标签，所有候选均待确认。

下表仅反映此单文档案例或对应自编样本分组；不代表外部泛化、语言模型表现或金融有效性。

| 方法 | 抽取数 | 名称命中/参考数 | Precision | Recall | 原文证据逐字匹配率 |
|---|---:|---:|---:|---:|---:|
| existing_markdown_table_parser | 0 | 0/4 | N/A（分母为0） | 0.0000 | N/A（分母为0） |
| deterministic_heading_sections | 4 | 4/4 | 1.0000 | 1.0000 | 1.0000 |

## 实际抽取结果

### 潮汐比

- 模式：`deterministic_heading_sections`；页码：1；状态：`needs_confirmation`。
- 公式：`flow / stock`；类别：其他/待确认。
- 分类依据：`{"rule_id": "unclassified", "field": null, "matched_terms": [], "explanation": "名称未命中规则且正文没有明确类别标签，不补充推断。"}`

> 指标一：潮汐比
> 定义：潮汐比为当日流量与库存的比值，用于描述流量压力。
> 公式：flow / stock

### 库存偏离指标

- 模式：`deterministic_heading_sections`；页码：1；状态：`needs_confirmation`。
- 公式：`None`；类别：其他/待确认。
- 分类依据：`{"rule_id": "unclassified", "field": null, "matched_terms": [], "explanation": "名称未命中规则且正文没有明确类别标签，不补充推断。"}`

> 指标二：库存偏离指标
> 定义：库存偏离指标描述库存偏离常态的程度，本样本未提供公式。

### 风险温差因子

- 模式：`deterministic_heading_sections`；页码：2；状态：`needs_confirmation`。
- 公式：`spread - lag(spread, 1)`；类别：其他/待确认。
- 分类依据：`{"rule_id": "unclassified", "field": null, "matched_terms": [], "explanation": "名称未命中规则且正文没有明确类别标签，不补充推断。"}`

> 1. 风险温差因子
> 定义：风险温差因子衡量相邻观测期价差的变化。
> 公式：spread - lag(spread, 1)

### 资金回声指标

- 模式：`deterministic_heading_sections`；页码：2；状态：`needs_confirmation`。
- 公式：`None`；类别：其他/待确认。
- 分类依据：`{"rule_id": "unclassified", "field": null, "matched_terms": [], "explanation": "名称未命中规则且正文没有明确类别标签，不补充推断。"}`

> 2. 资金回声指标
> 定义：资金回声指标描述资金变化的持续性，仅给出文字定义。

## 参考候选（真实PDF项仍需人工复核）

| 名称 | 页码 | 分类 | 来源 | 短引文 |
|---|---:|---|---|---|
| 潮汐比 | 1 | 其他/待确认 | in_house_written_explicit_ground_truth | 定义：潮汐比为当日流量与库存的比值，用于描述流量压力。 |
| 库存偏离指标 | 1 | 其他/待确认 | in_house_written_explicit_ground_truth | 定义：库存偏离指标描述库存偏离常态的程度，本样本未提供公式。 |
| 风险温差因子 | 2 | 其他/待确认 | in_house_written_explicit_ground_truth | 定义：风险温差因子衡量相邻观测期价差的变化。 |
| 资金回声指标 | 2 | 其他/待确认 | in_house_written_explicit_ground_truth | 定义：资金回声指标描述资金变化的持续性，仅给出文字定义。 |

## 限制

- Both methods are deterministic rules; no LLM/API was run and no LLM accuracy is claimed.
- Real PDF scores describe one known document against code-assisted reference candidates requiring human review; reference completeness is unverified.
- Synthetic documents are in-house written format tests with explicit answers, not real research or market results. Developer and held-out-format splits are reported separately.
- Label matching uses normalized names and declared aliases only; evidence_match_rate checks literal text, offsets and page, not semantic correctness or reference-quote equality.
- The PDF text layer is not Markdown table reconstruction. The unchanged table parser may yield no rows; this is an input-format limitation, not evidence of LLM superiority.
- Discovery requires explicit titles and definition cues; prose-only definitions may be missed. Excerpts are capped at 200 characters and never cross pages or subsequent headings.
- Only explicitly labeled, simple literal expressions are copied, never inferred from prose or fragmented PDF equations. Every candidate requires confirmation.
- Categories are name-keyword or explicit category-label rules with recorded basis, not validated financial semantics. Unknown names use other/requires confirmation.
- Document counts, candidate counts and market-record counts are different units. This benchmark provides no 5000-record market dataset and computes no return, IC, Sharpe or financial validity.
