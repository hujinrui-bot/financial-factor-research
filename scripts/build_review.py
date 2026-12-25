"""Build a portable read-only page from the published results, without a server."""
from pathlib import Path
import json
import sys

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from factorlab.extraction import load_document

def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def main(output=None):
    annual = load_document(ROOT/"web/templates/annual.html")["statements"]
    study = json.loads(read("examples/robustness/replications.json"))
    pdf = json.loads(read("examples/extraction_benchmark/real_pdf/benchmark.json"))["extractions"]
    forecast = json.loads(read("examples/forecast/study.json"))
    if (forecast["design"] != "paired" or forecast["evidence_mode"] != "synthetic"
            or forecast["protocol"].get("masked") or len(forecast["runs"]) != 20):
        raise ValueError("公开审阅页只接受已归档的 20 批合成预测实验")
    ablation = json.loads(read("examples/forecast/ablation.json"))
    data = json.dumps(dict(annual=annual, experiment=study, forecast=forecast, ablation=ablation,
                           pdf=[dict(name=r["name"], category=r["category"], page=r["evidence"]["page"]) for r in pdf]),
                      ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace("<", "\\u003c")
    tree = html.fromstring(read("web/index.html"))
    dashboard = "".join(html.tostring(e, encoding="unicode") for e in tree.xpath("//main/header | //*[@id='annual']"))
    page = """<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>财报因子研究 · 实验记录</title><style>""" + read("web/styles.css") + read("web/research.css") + read("web/forecast.css") + """
body {display:block}
main{margin:0 auto;max-width:1210px;padding:20px 28px}
nav, .experiment-heading, .controls{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px}
nav{padding-bottom:15px;border-bottom:1px solid #dce2e6;margin:0 0 22px}
nav a {font-size:13px}
#evidence{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:20px 0 0}
#evidence div {border-left:3px solid #6a9b91;padding-left:14px}
p {font-size:13px;color:#4a6067;margin:7px 0;line-height:1.8}
.controls{gap:6px}.controls select{width:145px}
#batch-details {min-width:838px;font-variant-numeric:tabular-nums}#batch-details td{font-size:13px}
.passing td:nth-child(6){color:#0e6757;font-weight:700}.passing{background:#ebf7f2}
#batch-info{margin:14px 0}.section{margin-top:15px}
@media(max-width:620px){main{padding:16px}#evidence{grid-template-columns:1fr}.section{padding:15px 0}}
</style><main>
<nav><strong>金融文档因子研究</strong><a href="#annual">财报透视</a><a href="#forecast">MLP 收益预测</a><a href="#experiment">单因子复验</a><a href="#definitions">研报证据</a>
<a href="https://github.com/hujinrui-bot/financial-factor-research">源代码及完整实验</a></nav>""" + dashboard + """
<p>数据来源：微软<a href="https://www.microsoft.com/investor/reports/ar24/index.html">2024 财年报告</a>与
<a href="https://www.microsoft.com/investor/reports/ar25/index.html">2025 财年报告</a>。9 项跨报告重复金额一致。表号及行列指整理后的摘录，
<a href="https://github.com/hujinrui-bot/financial-factor-research/blob/main/examples/annual_case/audit.json">原表坐标</a>单独保存。
比率为规则推导的年度描述值，未用于下方的模拟行情。</p>
<section class="section" id="forecast"></section>
<div class="links">
<a href="https://github.com/hujinrui-bot/financial-factor-research/tree/main/examples/forecast">实验与复算方法</a>
<a href="https://github.com/hujinrui-bot/financial-factor-research/blob/main/examples/forecast/metrics.csv">全部指标</a>
<a href="https://raw.githubusercontent.com/hujinrui-bot/financial-factor-research/main/examples/forecast/weights.npz">60 组权重 ↓</a>
<a href="https://raw.githubusercontent.com/hujinrui-bot/financial-factor-research/main/examples/forecast/predictions.csv.gz">逐条预测 ↓</a>
</div>
<p>误差按基点（bp）计，1 基点 = 0.01 个百分点。IC 为每日截面相关系数的均值。区间按 20 对面板重采样 10,000 次计算。数据由同一模拟机制生成，不代表真实证券收益。</p>
<section id="experiment" class="section">
<div class="experiment-heading"><h2>同一筛选规则，换样本后还能通过吗？</h2>
<div class="controls"><button id="previous" aria-label="上一批" title="上一批">‹</button>
<select id="which-panel" aria-label="合成数据批次"></select><button id="next" aria-label="下一批" title="下一批">›</button></div></div>
<p id="batch-info"></p>
<div class="table-scroll"><table id="batch-details"><thead><tr>
<th>候选</th><th>分类</th><th>验证 IC</th><th>测试 IC</th><th>测试 ICIR</th><th>阈值</th><th>单项置换 p</th><th>联合置换 p</th><th>重复通过</th>
</tr></thead><tbody id="batch-values"></tbody></table></div>
<p>原批次二十日动量达到预设阈值，但 20 批新样本中仅有 4 批通过。每批分别做 1,999 次资产整列置换，以七项统计量的最大值构造联合参照。重复实验中没有一项的联合置换 p 值不超过 0.05。合成数据不能证明真实市场收益。</p>
</section><section class="section" id="definitions"><h2>中文研报 · 定义定位</h2>
<p>中信期货《多空拥挤度指标用于国债期货择时》，2022 年 12 月 30 日。15 页文本层，5 个待人工复核的参考项，规则命中 3 项。公式排版受损，不自动补全。</p>
<div id="evidence"></div></section>
<footer>公开实验记录 · 只读。新文档、数据上传与独立复算使用仓库内本地程序。</footer></main>
<script>const $=id=>document.getElementById(id);
function escapeHtml(value){const node=document.createElement("span");node.textContent=value;return node.innerHTML;}
window.researchArchive=""" + data + ";\n" + read("web/annual.js") + "\n" + read("web/replications.js") + "\n" + read("web/forecast.js") + """
Forecast.show($("forecast"), window.researchArchive.forecast, window.researchArchive.ablation);
</script></html>
"""
    destination = Path(output) if output is not None else ROOT / "docs/evidence.html"
    destination.parent.mkdir(parents=True, exist_ok=True)
    page = "\n".join(line.rstrip() for line in page.splitlines()) + "\n"
    destination.write_text(page, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
