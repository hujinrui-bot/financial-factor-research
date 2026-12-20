"""Portable Chinese Markdown/HTML reports with explicit data provenance."""

from collections import Counter
import html
import json


STATUS = {"valid": "通过当前数据规则", "invalid": "未通过", "pending_data": "待补数据",
          "duplicate": "重复候选", "pending_confirmation": "待确认", "code_failed": "代码验证失败"}


def number(value):
    return "缺失" if value is None else f"{value:.4f}"


def write_reports(output, result):
    mode = "合成数据流程验证" if result["evidence_mode"] == "synthetic" else "用户数据：来源尚未独立核实"
    counts = Counter(row["status"] for row in result["factors"])
    lines = ["# 因子研究报告", "", f"> **{mode}**。统计结果仅适用于所列数据，不构成真实投资收益或实盘效果证明。", "",
        f"运行标识：`{result['run_id']}`。抽取方法：`{result['extractor']}`。候选数量：{len(result['factors'])}。", "",
        f"数据：{result['dataset']['counts']['assets']} 个资产，{result['dataset']['counts']['days']} 个工作日。",
        "时间切分：训练60%、验证20%、测试20%（若使用自定义配置，以 result.json 为准）；跨边界的预测标签被剔除。",
        "ICIR 为每日截面 IC 均值除以其样本标准差，不年化。区间使用移动区块自助法，仅为当前样本下的不确定性描述。", "",
        "## 状态统计", "", "| 状态 | 数量 |", "|---|---:|"]
    lines.extend(f"| {STATUS.get(state, state)} | {count} |" for state, count in sorted(counts.items()))
    lines.extend(["", "![测试集截面IC均值](ic_summary.png)", "", "## 来源与策略", "",
        f"原文件 SHA-256：`{result['document']['source_sha256']}`。",
        f"数据清单 SHA-256：`{result['data_sha256']}`。",
        f"阈值配置 SHA-256：`{result['policy_sha256']}`。",
        "阈值在本次计算前确定并写入 policy.json；本次运行不按结果自动调整阈值。", ""])
    for warning in result["document"]["warnings"]:
        lines.append("转换提醒：" + warning)
    for row in result["factors"]:
        lines.extend(["", "## " + row["name"], "", f"标识：`{row['candidate_id']}`；状态：{STATUS.get(row['status'], row['status'])}。",
            f"经济类别：{row.get('category', '待分类')}；角色：{'诊断候选' if row.get('candidate_role') == 'diagnostic' else '研究候选'}。",
            "分类依据：" + row.get("category_basis", "未记录"),
            f"公式：`{row['expression']}`。", "",
            "原因：" + "；".join(row["reasons"]), "", f"原文第 {row['evidence']['line']} 行：", "", "> " + row["evidence"]["quote"], ""])
        if row.get("code_path"):
            lines.append(f"[生成代码]({row['code_path']})，代码 SHA-256：`{row['code_sha256']}`。")
        if "validation" in row:
            lines.extend(["", "| 集合 | 有效日期 | 覆盖率 | IC均值 | 排序IC均值 | ICIR | IC均值95%区间 |", "|---|---:|---:|---:|---:|---:|---|"])
            for name, summary in row["validation"]["splits"].items():
                interval = summary["ic_mean_block_bootstrap_ci95"]
                lines.append(f"| {name} | {summary['n_dates']} | {number(summary['coverage'])} | {number(summary['ic_mean'])} | {number(summary['rank_ic_mean'])} | {number(summary['icir'])} | [{number(interval[0])}, {number(interval[1])}] |")
    lines.extend(["", "## 复核说明", "",
        "全部候选及失败原因均保存到 result.json 和 SQLite。有效包保留证据模式，不把合成验证结果混入真实因子证据。",
        "本演示没有组合构建、交易成本、交易执行或策略回测。多因子筛选涉及多重比较，当前阈值规则不能替代独立样本和多重检验控制。", ""])
    (output / "report.md").write_text("\n".join(lines), encoding="utf-8")
    headers = ["因子", "公式", "状态", "测试IC", "测试ICIR", "原因"]
    rows = []
    for row in result["factors"]:
        test = row.get("validation", {}).get("splits", {}).get("test", {})
        cells = [row["name"], row["expression"], STATUS.get(row["status"], row["status"]),
                 number(test.get("ic_mean")), number(test.get("icir")), "；".join(row["reasons"])]
        rows.append("<tr>" + "".join("<td>" + html.escape(str(cell)) + "</td>" for cell in cells) + "</tr>")
    document = """<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>金融因子研究报告</title><style>body{font:14px/1.65 system-ui,'Microsoft YaHei',sans-serif;color:#202824;background:#fff;margin:0}main{max-width:1200px;margin:auto;padding:28px 20px}h1{font-size:24px}aside{padding:14px;background:#fff1f0;border-left:4px solid #b23b35}table{border-collapse:collapse;width:100%;font-size:13px}td,th{text-align:left;border-bottom:1px solid #dce3de;padding:10px;vertical-align:top;overflow-wrap:anywhere}th{background:#edf4ef}.scroll{overflow-x:auto}img{max-width:100%;height:auto}a{color:#176945}</style><main>"""
    document += "<h1>金融因子研究报告</h1><aside><strong>" + html.escape(mode) + "</strong>。此页用于复核流程与当前样本统计，不证明真实投资效果。</aside>"
    document += "<p>运行标识：<code>" + result["run_id"] + "</code>；候选数：" + str(len(rows)) + "；抽取方法：" + html.escape(result["extractor"]) + "。</p>"
    document += '<p><a href="report.md">完整文字报告</a> · <a href="result.json">结构化结果</a> · <a href="policy.json">验证规则</a> · <a href="source.md">源文档</a></p>'
    document += '<img src="ic_summary.png" alt="测试集截面IC均值，标签为候选标识"><div class="scroll"><table><thead><tr>'
    document += "".join("<th>" + value + "</th>" for value in headers) + "</tr></thead><tbody>" + "".join(rows) + "</tbody></table></div>"
    document += "<p>按时间切分并剔除跨边界标签；财务字段按发布时间对齐。ICIR 不年化。固定规则只适用于当前证据类型；不包含交易成本或策略回测。</p></main></html>"
    (output / "report.html").write_text(document, encoding="utf-8")


def plot_summary(output, factors):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    items = [(row["candidate_id"][-6:], row["validation"]["splits"]["test"]["ic_mean"])
             for row in factors if row.get("validation", {}).get("splits", {}).get("test", {}).get("ic_mean") is not None]
    fig, axis = plt.subplots(figsize=(9, 4))
    if items:
        axis.bar([item[0] for item in items], [item[1] for item in items],
                 color=["#217c64" if item[1] >= 0 else "#bd4b49" for item in items])
    else:
        axis.text(.5, .5, "No computable test IC", transform=axis.transAxes, ha="center")
    axis.axhline(0, color="#68756c", linewidth=.8)
    axis.set(title="SYNTHETIC / unverified data: held-out cross-sectional IC",
             xlabel="Candidate ID suffix", ylabel="Mean IC (predeclared direction)")
    axis.grid(axis="y", alpha=.2)
    fig.tight_layout()
    fig.savefig(output / "ic_summary.png", dpi=160)
    plt.close(fig)
