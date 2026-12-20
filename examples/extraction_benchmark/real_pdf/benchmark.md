# 抽取与分类本地评测

数据类型：`single_document_pdf_case_study`；文档数：1。
分类依据为名称关键词或正文明确类别标签，所有候选均待确认。

下表仅反映此单文档案例或对应自编样本分组；不代表外部泛化、语言模型表现或金融有效性。

| 方法 | 抽取数 | 名称命中/参考数 | Precision | Recall | 原文证据逐字匹配率 |
|---|---:|---:|---:|---:|---:|
| existing_markdown_table_parser | 0 | 0/5 | N/A（分母为0） | 0.0000 | N/A（分母为0） |
| deterministic_heading_sections | 3 | 3/5 | 1.0000 | 0.6000 | 1.0000 |

## 实际抽取结果

### 成交持仓比

- 模式：`deterministic_heading_sections`；页码：4；状态：`needs_confirmation`。
- 公式：`None`；类别：交易活跃度。
- 分类依据：`{"rule_id": "name_keyword", "field": "name", "matched_terms": ["成交持仓比"], "explanation": "名称包含明确关键词；规则分类仍需人工确认。"}`

> 指标一：成交持仓比 
> 参考了Garcia 等（1986）的做法，该指标定义为每日交易量（Trading Volume, 
> TV）和持仓量（Open Interest, OI）的比值： 
> 𝑅𝑎𝑡𝑖𝑜𝑡= 𝑇𝑉𝑡
> 𝑂𝐼𝑡
>  
> 该指标基于的假设是套保者持有头寸的时间比投机者更长，且套保者和投机
> 者在不同时间段内都持有自己的头寸。因此，该指标更适合反映短期的投机行为

### 对冲压力比

- 模式：`deterministic_heading_sections`；页码：4；状态：`needs_confirmation`。
- 公式：`None`；类别：持仓结构。
- 分类依据：`{"rule_id": "name_keyword", "field": "name", "matched_terms": ["对冲压力"], "explanation": "名称包含明确关键词；规则分类仍需人工确认。"}`

> 指标二：对冲压力比 
> 第二个指标则参考了Lucia and Pardo（2010）的做法，该指标定义为每日
> 持仓量变化与交易量的比值，作者将其命名为“对冲压力”（Hedge Pressure）指
> 标： 
> 𝑅𝑎𝑡𝑖𝑜𝑡= ∆𝑂𝐼𝑡
> 𝑇𝑉𝑡
>  
> 每日的持仓变化量取值范围为[-𝑇𝑉𝑡,𝑇𝑉𝑡] ，因此该指标的取值范围为[-1,1 。

### 投机性多空拥挤度

- 模式：`deterministic_heading_sections`；页码：5；状态：`needs_confirmation`。
- 公式：`None`；类别：拥挤度。
- 分类依据：`{"rule_id": "name_keyword", "field": "name", "matched_terms": ["拥挤"], "explanation": "名称包含明确关键词；规则分类仍需人工确认。"}`

> （一）投机性多空拥挤度的计算 
> 我们选取T 主力合约的会员席位成交持仓数据，基于前文构建的两个指标得
> 到了偏投机的会员席位，然后分别在这两个维度下计算偏投机会员席位的多空拥
> 挤度。 
> 我们定义第t 日的投机性多空拥挤度（SC, Speculation Crowdedness）为偏投
> 机会员的净持仓与总持仓的比值，具体如下： 
> 𝑆𝐶𝑡=
> ∑
> 𝑂𝐼𝐿𝑜𝑛𝑔,𝑡
> 𝑀
> −∑
> 𝑂𝐼𝑠ℎ𝑜𝑟𝑡,𝑡
> 𝑀
> ∑

## 参考候选（真实PDF项仍需人工复核）

| 名称 | 页码 | 分类 | 来源 | 短引文 |
|---|---:|---|---|---|
| 成交持仓比 | 4 | 交易活跃度 | code_assisted_reference_requires_human_review | 指标一：成交持仓比 <br>参考了Garcia 等（1986）的做法，该指标定义为每日交易量（Trading Volume, <br>TV）和持仓量（Open Interest, OI）的比值： |
| 对冲压力比 | 4 | 持仓结构 | code_assisted_reference_requires_human_review | 指标二：对冲压力比 <br>第二个指标则参考了Lucia and Pardo（2010）的做法，该指标定义为每日<br>持仓量变化与交易量的比值，作者将其命名为“对冲压力”（Hedge Pressure）指<br>标： |
| 投机性多空拥挤度 | 5 | 拥挤度 | code_assisted_reference_requires_human_review | 我们定义第t 日的投机性多空拥挤度（SC, Speculation Crowdedness）为偏投<br>机会员的净持仓与总持仓的比值，具体如下： |
| 套保性多空拥挤度 | 10 | 拥挤度 | code_assisted_reference_requires_human_review | 基于这一考虑，我们也构造了套保性多空拥挤度（HS,Hedging Crowdedness）<br>如下： |
| 加权多空拥挤度 | 10 | 拥挤度 | code_assisted_reference_requires_human_review | 结合两者对期货合约走势的影响程度大小，我们将投机性多空拥挤度和套保<br>性多空拥挤度分别按照0.9 和0.1 的比值进行加权，得到最终的多空拥挤度指标<br>如下： |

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
