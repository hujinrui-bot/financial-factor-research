# 金融文档因子挖掘与可追溯验证工作台

[打开整合后的研究工作台](https://hujinrui-bot.github.io/financial-factor-research/) · [原版研究归档与训练回放](https://hujinrui-bot.github.io/financial-factor-research/evidence.html) · [整合设计与运行边界](docs/工作台整合说明.md)

工作台把原有财报透视、研报证据、时点因子验证、20 批复验与模型对照放进统一导航，并增加历史行情、公式编辑、选股、曲线利差与研究笔记。核心实验与归档结论保持原样。公开站点可直接查看证据和使用浏览器历史数据工具，新文档上传和 Python 计算使用本机服务。界面参考 CowBuddy 产品介绍，自主实现，未连接 CowBuddy 官方客户端。

本地运行后打开 `http://127.0.0.1:8791/workbench.html`，或双击仓库根目录的 `Open-Workbench.bat`。原本机工具仍保留在 `/index.html`。构建整套公开页和本机界面使用 `python scripts/build_workbench.py`，原只读归档由 `python scripts/build_review.py` 生成到 `docs/evidence.html`。

**研究问题：如何把财报和研报里的描述变成可复核的指标？把多个指标交给非线性模型，能否比简单模型更准确地预测未来五期收益？**

[查看训练回放与模型对照](https://hujinrui-bot.github.io/financial-factor-research/#forecast) · [查看财报与研报](https://hujinrui-bot.github.io/financial-factor-research/) · [预测实验报告](examples/forecast/README.md) · [本地运行](docs/实际使用与核查.md) · [核查索引](docs/审阅指南.md)

项目用公开文件检查**信息提取是否准确**，用独立生成的合成面板检查**预测方法能否跨样本复现**。这两类数据没有拼在一起。微软年报和中文研报不是模型训练样本，没有真实证券收益或实盘交易结论。

## 预测实验

将四项行情因子和三项财务因子输入双隐藏层多层感知机（MLP，7 → 64 → 32 → 1），对照岭回归、直方图梯度提升树和零收益预测。主实验 20 批，每批训练 3 次 MLP，共 60 组权重。每批先检验原面板后续日期，再将模型与标准化参数冻结，在独立生成的另一个面板上检验。

| 测试样本 | 零收益 RMSE | 岭回归 RMSE | 提升树 RMSE | MLP RMSE | MLP 平均 IC | MLP 正 IC 批数 |
|---|---:|---:|---:|---:|---:|---:|
| 时间留出 | 359.16 | 361.07 | 363.17 | 366.01 | −0.0106 | 8/20 |
| 独立面板 | 369.92 | 370.00 | 371.03 | 374.12 | 0.0225 | 16/20 |

误差以基点计，越小越好；1 基点 = 0.01 个百分点。IC 衡量每日各资产预测值与实际收益的截面相关性。**MLP 没有降低误差。** 时间留出测试中，MLP 相对岭回归的 RMSE 平均高 4.94 个基点，按批配对重采样的 95% 区间为 [3.49, 6.73]。独立面板上 MLP 的平均 IC 转正，但仍低于岭回归的 0.0388。两种测试中平均误差最低的均是零收益基线。

另做[财务输入消融](docs/财务输入消融设计.md)：在相同样本上将三个财务输入固定为零，重新训练 60 次网络。七因子版本仅在 3/20 批时间留出测试中降低 RMSE。生成器没有设定财务指标驱动未来收益，不能据此判定真实财务信息无效。

![真实训练日志回放：第1批，初始化种子11，验证误差最低在第7轮](docs/训练回放.gif)

[训练前固定的协议](docs/收益预测实验设计.md) · [逐批指标](examples/forecast/metrics.csv) · [逐条预测与标签](examples/forecast/predictions.csv.gz) · [全部训练曲线](examples/forecast/study.json) · [权重](examples/forecast/weights.npz) · [对照组归档](examples/forecast_control/)

## 可以核查什么

| 证据 | 实际输入 | 结果与局限 |
|---|---|---|
| [公开年报](examples/annual_case/README.md) | 微软 2024、2025 两份官方年度报告 | 各提取 15 项金额，9 个重叠值均一致。去重后 21 个金额，覆盖 2022 至 2025 财年，派生 5 种比率、18 个可计算值，分为盈利能力、现金流质量、资本结构三类 |
| [中文研报](examples/extraction_benchmark/real_pdf/benchmark.md) | 一份 15 页国债期货研报 | 定位成交持仓比、对冲压力比、投机性多空拥挤度，分别归为交易活跃度、持仓结构、拥挤度。5 项辅助参考中命中 3 项。逐字引文可定位，但公式破碎，保留待确认 |
| [单批计算](examples/classified_demo/report.md) | 24 个合成资产 × 420 个观察日，10,080 条行情及 240 条财务发布 | 7 个经济候选、4 个诊断样例。合计 1 项通过演示阈值、8 项未通过、1 项待补数据、1 项重复 |
| [重复实验](examples/robustness/README.md) | 20 个新随机种子，同样的生成规则和 7 个经济候选 | 二十日动量只有 4 批通过原阈值。每批 1,999 次整列置换，7 个候选均未在任何新增批次达到联合置换 p≤0.05 |
| [联合建模](examples/forecast/README.md) | 20 对全新合成面板，每对各有一个拟合面板和一个独立检验面板 | 75,840 条测试记录；比较预测误差、截面 IC、秩相关与跨批波动，保留所有初始化 |

![两份微软年报的年度比率回放](docs/运行回放.gif)

**为什么保留负结果？** 原始种子 42 的二十日动量测试集方向性 IC 为 0.0901、非年化 ICIR 为 0.4079，有效日期为 79 个。统计阈值通过并不意味着具有稳定预测力：这个候选的单项置换 p 值为 0.061，联合参照为 0.371；换 20 批面板后的平均测试 IC 仅 0.0044。模拟机制本身含收益自相关。上述结果只描述固定模拟机制和探索性检验，不能作为市场收益证据。

## 本地交互

建议 Python 3.11 至 3.13，在仓库根目录运行：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -X utf8 -m factorlab.service --port 8791
```

打开 http://127.0.0.1:8791/workbench.html 。其他系统可在激活独立环境后运行 `python -m factorlab.service --port 8791`。服务仅本机访问。公开页展示研究归档，行情 CSV 可在浏览器内处理；新文档提取、面板验证和 Python 训练使用本机服务。

- 新财报：上传有明确年度、金额单位及报表科目的 UTF-8 静态 HTML。表格识别依据为科目组合而非文件名或固定表号。查看同一比率的年度变化和单元格证据。
- 新研报：上传带文字层的 PDF、Word、Markdown 或文本。表格、标题和段落抽取均为确定性规则。网页不向外部模型发送文件。[抽取评测设计](docs/抽取评测设计.md)
- 新面板：上传自己的行情和单季度财务 CSV，或生成独立标注的合成面板。手工补写或修改的公式、财报派生规则与原文显式公式分别记录。
- 新训练：选好面板，在“模型训练”区点击“训练并比较”。这是一套固定的七因子研究协议，独立于人工复核的单因子任务。只用所选面板做时间留出，保留训练曲线和可下载的权重、预测及指标。
- 工作台在 `docs/index.html`，原审阅档案在 `docs/evidence.html`，两者断网可打开。统一生成命令为 `python scripts/build_workbench.py`。下面命令默认在激活独立环境后执行。

## 研究问题与设计

金融文档里的因子描述经常同时包含公式、参数、阈值和交易规则。即使代码能够运行，也可能因为字段口径错误、引用未来数据或缺少真实来源而无法形成可靠结论。

本项目围绕四个问题组织实现：

1. 如何把候选因子与逐字原文证据、标准化公式及生成代码联系起来？
2. 如何确保财务字段在预测时已经发布，而不是按报告期提前使用？
3. 如何区分不可计算、数据不足、重复候选、代码失败与统计规则未通过？
4. 如何区分训练误差降低、验证集选择和未参与拟合的测试表现？

```mermaid
flowchart LR
    A[本地检索或上传文档] --> B[正文读取与来源哈希]
    B --> C[规则或模型抽取]
    C --> D[公式标准化与字段映射]
    D --> E[代码生成和一致性验证]
    E --> F[时间切分与指标计算]
    F --> G[版本化规则判断]
    G --> H[全部候选入库]
    H --> I[报告和有效候选包]
    J[发布时点对齐的行情与财务数据] --> E
    J --> K[七个固定因子与五期标签]
    K --> L[按日期切分并剔除跨界标签]
    L --> M[训练集拟合与验证集选参]
    M --> N[时间留出与独立面板测试]
```

## 命令行复现

需要 Python 3.11 及以上。建议在独立环境安装依赖。

```bash
python -m pip install -r requirements.txt
python -m factorlab demo --output runs/demo --seed 42 --days 420 --assets 24
```

打开 `runs/demo/report.html` 查看本地报告，也可直接阅读 `runs/demo/report.md`。无需启动网页服务。

复核归档不需要重新训练；训练命令须指定一个尚不存在的目录。运行一批时只有单批对照，不能估计批间区间。

```bash
python -m factorlab.forecast_study --verify examples/forecast
python -m factorlab.forecast_study --pairs 1 --output runs/quick
python -m factorlab.forecast_study --pairs 20 --output runs/full
python -m factorlab.forecast_study --pairs 20 --mask-financial --output runs/control
python -m factorlab.ablation runs/full runs/control
```

```bash
python -m unittest discover -s tests -v
python -m factorlab library --db runs/demo/factors.sqlite
python -m factorlab library --db runs/demo/factors.sqlite --status valid
```

重复使用相同数据、公式、抽取配置和策略配置时，运行标识相同，数据库执行幂等写入，不会把同一批候选重复累加。每批代码、指标、因子值和来源快照保存到独立的 `artifacts/运行标识/`，新数据批次不会覆盖旧数据库记录指向的文件；输出根目录展示最近一次报告。

## 模块与证据

| 原工作流职责 | 本地实现 | 可复查产物 |
|---|---|---|
| 研报检索 | `extraction.search_reports`，字符词组向量检索本地全文 | 文档路径、相关度、来源哈希 |
| 文档转换 | `extraction.load_document` | 正文、字符数、原文件和正文哈希、转换提醒 |
| 因子抽取 | 表格解析或可配置模型接口 | 名称、公式、经济含义、方向、逐字引文和行号 |
| 标准化预检 | `Formula`、方向确认与公式去重 | 规范化公式哈希、历史窗口、拒绝原因 |
| 数据映射 | 本地面板数据契约与字段清单 | 字段、来源文件、可用时点规则 |
| 代码生成 | 受限公式树转为规范 `calc(ctx)` 代码 | 单因子 Python 文件和代码哈希 |
| 平台计算 | 本地参考后端执行规范生成代码 | 因子值、每日截面 IC、代码与解释器一致性 |
| 有效性判断 | 固定版本策略，同时检查验证与测试集 | 阈值快照、样本量、覆盖率、状态原因 |
| 因子入库 | SQLite 事务写入 | 全部候选、运行来源和版本 |
| 结果输出 | 中文报告、图表、结构化包 | HTML、Markdown、JSON、CSV |
| 多模型预测 | `forecast.py`、`forecast_study.py` | 归一化参数、验证选择、训练曲线、权重、逐条预测、配对区间 |
| 财务输入消融 | `ablation.py` | 检查两组数据指纹与时间边界，再逐行核对标签和四项行情输入 |

本地后端使用 `local-panel-v1` 契约，`ctx.panel` 是包含全部资产历史的面板；生成代码仅使用当前或历史字段。原 Coze/HiAgent 导出平台使用另一套 `ctx.history` 等接口，两者不会被自动混用。`skills/` 保留代码静态检查、阈值判断、平台提交三个适配脚本；接入外部策略中台仍需按其正式契约适配与联调。

## 数据与时点约束

行情文件 `market.csv`：

| 字段 | 要求 |
|---|---|
| `date`、`asset` | 唯一的观察时点与资产标识 |
| `close` | 正的有限数值 |
| `volume`、`open_interest` | 非负有限数值；零分母产生缺失值 |

财务文件 `financial.csv`：

| 字段 | 含义 |
|---|---|
| `asset` | 与行情对应的资产标识，字符串保留前导零 |
| `period_end` | 财务期间结束时间 |
| `published_at` | 实际可用的发布时间，不得早于期间结束 |
| `revenue`、`net_income`、`operating_cash_flow` | 单季度流量，非累计、非年化 |
| `total_assets`、`book_equity` | 季度末存量 |

亏损、负经营现金流和负权益可以输入；总资产必须为正，收入非负。系统在每个预测时点选择已经发布的最新期间及其最新修订。旧期间的迟到重述不会覆盖更新期间的数据。尚未发布的数据保留缺失，禁止向前回填未来财报。

时间统一按 UTC 解析。日期格式行情代表当日 00:00；盘中发布的数据不会进入当天零点。接入实际日终行情时，应将信号时点明确设为对应收盘时间，不能只改显示日期。

`manifest.json` 必须包含证据模式、数据规模、字段单位与 CSV 哈希。哈希证明数据与本地清单一致，不证明第三方来源真实。支持的证据模式为 `synthetic` 和 `user_supplied_unverified`；输出、因子库和有效候选包保留该标记。

合成资产把价格、成交、持仓和基本面放在同一玩具面板中，用于覆盖多类字段和计算路径，不对应真实股票或期货市场的完整机制。工作日历也没有模拟交易所节假日。

## 公式语言与代码验证

允许字段、有限常量、加减乘除及下列函数：

| 函数 | 含义 |
|---|---|
| `lag(x,n)` | 各资产向过去滞后 n 期 |
| `pct_change(x,n)` | 当前值相对 n 期前的变化 |
| `rolling_mean(x,n)`、`rolling_std(x,n)` | 完整历史窗口均值与样本标准差 |
| `zscore(x,n)` | 按各资产滚动窗口标准化 |
| `delta(x,n)` | 当前值减去 n 期前值 |
| `rank(x)` | 同一观察时点的截面百分位排序 |

窗口限制为 1 至 252，累计所需历史不超过 1000 期。负滞后、对象属性调用、导入语句、任意函数和过大表达式被拒绝。计算前检查每个资产的时间顺序。

系统只执行由自身白名单编译器重新生成的规范代码，不执行模型返回或用户上传的任意 Python 文件。生成代码和独立公式解释器逐值比较，一致后才计算指标。这种受限编译设计不等同于通用代码隔离环境。

## 指标与判断规则

- 在每个观察时点，计算因子值与后续收益的截面相关系数和排序相关系数。
- 因子方向取自原文或人工事先指定；未知方向进入待确认状态，不根据结果选择正负号。
- 将每日截面 IC 均值除以其样本标准差得到 ICIR，不进行年化。
- 使用长度 5 的循环移动区块自助法生成 IC 均值的 95% 区间，默认 200 次重采样。有效日期数不大于区块长度时，区间标为不可计算，避免退化为虚假的零宽区间。
- 训练、验证、测试按时间划分；任一预测收益跨出所在集合边界时剔除该行。
- 默认演示要求至少 8 个资产、20 个有效日期、60% 覆盖率，验证和测试集均满足 IC≥0.015、非年化 ICIR≥0.1。

上述阈值是预先写入的演示规则，不是通用金融因子有效性标准。真实项目应按研究目标和资产特征制定版本化策略。用户数据如果未提供明确的非演示策略，只计算指标并标为待确认。

```bash
python -m factorlab run --report reports/example.md --data-dir data/example --output runs/research --policy policies/research.json
```

策略文件字段参考 [示例策略](examples/classified_demo/policy.json)。修改策略标识、版本与参数后，配置哈希和运行标识都会改变。

## 文档与模型抽取

默认表格模式识别以下结构：

```markdown
| 因子名称 | 公式 | 经济含义 | 方向 |
|---|---|---|---|
| 资产盈利率 | net_income/total_assets | 已发布的季度盈利效率 | 正向 |
```

支持 Markdown、文本、PDF 文本层和 Word 正文/表格。PDF 图像与 Word 嵌入图片没有自动完成 OCR；转换完整性未确认时，指标可计算，但候选保持待确认。

本地检索：

```bash
python -m factorlab search --query "盈利能力 现金流" --directory data/reports
```

文档抽取的外部模型接口与本地训练的 MLP 分属不同任务。抽取接口读取环境变量 `FACTOR_MODEL_BASE_URL`、`FACTOR_MODEL_API_KEY`、`FACTOR_MODEL_NAME`，向兼容聊天接口请求结构化因子定义。本程序不自动加载 `.env`，请用运行环境或终端设置变量。

```bash
python -m factorlab run --report data/report.md --data-dir data/example --extractor model --policy policies/research.json --output runs/model
```

模型返回的每条引文必须在完整输入正文中逐字定位；公式仍要经过相同的白名单、字段和时点检查。逐字匹配不能证明引文支持模型提出的公式和方向，因此模型候选即使完成计算也保持待确认，不自动进入有效候选包。复核后应把确认的定义和证据写成表格文档重新运行。没有配置或调用失败时返回明确错误，不生成虚构模型响应。本次记录未执行外部模型调用，因此没有报告模型抽取准确率或召回率。

## 产物与目录

```text
factorlab/                  本地完整研究后端
skills/                     原模块工作流的校验和适配脚本
tests/                      行为与回归测试
examples/classified_demo/     已执行的合成数据示例
  dataset/                  数据、原始示例文档和清单
  artifacts/运行标识/         按批次隔离的代码、数值、指标及来源快照
  result.json               全部候选的状态与证据
  effective_factors.json    当前规则通过包，保留证据模式
  report.md / report.html   可独立阅读的报告
examples/forecast/          七因子预测主实验与配对差值
examples/forecast_control/  财务输入遮蔽对照
.github/workflows/ci.yml     持续集成配置
```

数据库按运行标识和候选标识联合去重；候选无论通过、失败、重复或待确认都入库。演示数据库可用命令重新生成，默认不提交二进制数据库文件。

## 验证范围与后续研究

本地测试覆盖财报发布时间边界、盘中发布时间、旧报告重述、零持仓、负利润、数据损坏、非法公式、资产间窗口隔离、分割边界、重复候选、空抽取及幂等入库。持续集成已配置 Python 3.11/3.12 与 Windows/Linux；远程工作流需在仓库实际运行后查看状态。

当前没有真实行情收益实验，没有策略组合、交易成本或交易执行。独立重复实验提供七项同时比较的探索性置换诊断，不自动改变主流程的通过状态。要形成真实金融研究结论，需要独立来源数据、预先确定的研究假设、更长样本外区间、相应的多重检验控制和失败样例分析。规则抽取也不能替代人工标注数据上的模型质量评测。

原平台导出包含环境专属配置，未放入公开版本。公开代码、合成数据和报告足以复现本地演示，不需要个人账号标识或私有平台密钥。
