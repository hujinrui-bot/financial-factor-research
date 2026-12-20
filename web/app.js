"use strict";

const $ = (id) => document.getElementById(id);
const model = {state: {documents: [], datasets: [], reviews: [], jobs: []}, document: null, rows: [], review: null, selected: -1, job: null, busy: false};
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[char]));
const labelStatus = (value) => ({completed: "已完成", running: "计算中", failed: "运行失败", valid: "通过本次规则", invalid: "未通过", pending_data: "待补数据", pending_confirmation: "待确认", code_failed: "计算失败", duplicate: "重复候选"}[value] || value);
const modeLabel = (mode) => mode === "synthetic" ? "合成数据 · 仅流程验证" : "用户数据 · 来源尚未独立核实";
const fmt = (value) => value == null ? "—" : typeof value === "number" ? value.toFixed(4) : escapeHtml(value);
const link = (url, title) => `<a href="${escapeHtml(url)}" download>${escapeHtml(title)} ↓</a>`;

function notice(message, kind = "") {
  $("notice").textContent = message;
  $("notice").className = kind;
  $("notice").hidden = false;
}

async function api(path, payload) {
  const response = await fetch(path, payload === undefined ? {} : {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `请求失败 ${response.status}`);
  return result;
}

async function work(message, action) {
  if (model.busy) return;
  model.busy = true;
  document.body.setAttribute("aria-busy", "true");
  notice(message, "busy");
  updateButtons();
  try { await action(); }
  catch (error) {
    if ($("job-status").textContent === "计算中") $("job-status").textContent = "未提交";
    notice(error.message, "error");
  }
  finally { model.busy = false; document.body.setAttribute("aria-busy", "false"); updateButtons(); }
}

function filePayload(file) {
  if (!file) return Promise.reject(new Error("请选择上传文件"));
  if (file.size > 30 * 1024 * 1024) return Promise.reject(new Error("单个文件上限30 MB"));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({name: file.name, content_base64: reader.result.split(",")[1]});
    reader.onerror = () => reject(new Error("文件读取失败"));
    reader.readAsDataURL(file);
  });
}

async function refresh() {
  model.state = await api("/api/state");
  const currentDataset = $("dataset-select").value;
  $("document-select").innerHTML = '<option value="">选择研报</option>' + model.state.documents.map((row) => `<option value="${row.id}">${escapeHtml(row.name)}</option>`).join("");
  $("document-select").value = model.document?.id || "";
  $("dataset-select").innerHTML = '<option value="">选择数据集</option>' + model.state.datasets.map((row) => `<option value="${row.id}">${escapeHtml(row.name)} · ${row.manifest.counts.market_rows}行</option>`).join("");
  $("dataset-select").value = currentDataset;
  renderHistory();
}

function updateButtons() {
  $("fc-train").disabled = model.busy || !$("dataset-select").value;
  $("dataset-select").disabled = model.busy;
  ["upload-document", "upload-dataset", "synthetic-dataset", "refresh-history"].forEach((id) => { $(id).disabled = model.busy; });
  $("add-candidate").disabled = model.busy || !model.document;
  $("confirm-review").disabled = model.busy || !model.rows.some((row) => row.confirmed) || !$("review-confirm").checked || !$("reviewer").value.trim();
  $("run-button").disabled = model.busy || !model.review || !$("dataset-select").value || !$("policy-confirm").checked;
}

function invalidateReview(index) {
  model.review = null;
  $("review-confirm").checked = false;
  $("review-summary").textContent = "有未保存修改，请重新核对并保存复核稿";
  if (index >= 0) {
    model.rows[index].confirmed = false;
    const checkbox = $("candidate-body").querySelector(`input[data-row="${index}"][data-field="confirmed"]`);
    if (checkbox) checkbox.checked = false;
  }
  updateButtons();
}

function selectDocument(doc) {
  model.document = doc;
  if (doc.statements) {
    bindAnnual({...doc.statements, ratios: doc.candidates}, doc.name);
  } else {
    stopAnnual();
    $("annual").hidden = true;
    $("case-title").textContent = "金融文档因子研究";
    $("case-mode").textContent = "本地分析";
  }
  model.rows = structuredClone(doc.candidates).map((row) => ({...row, expression: row.expression || "", manual: false, confirmed: false}));
  model.review = null;
  $("document-select").value = doc.id;
  $("review-confirm").checked = false;
  $("document-summary").innerHTML = `<strong>${escapeHtml(doc.name)}</strong> · ${doc.characters.toLocaleString()} 字 · ${doc.page_count ?? "无固定"} 页<br><span class="hash">SHA-256 ${doc.source_sha256}</span><div class="links">${link(doc.downloads.original, "原始文档")}${link(doc.downloads.converted, "转换正文")}</div>${doc.warnings.map((value) => `<p>${escapeHtml(value)}</p>`).join("")}`;
  $("review-summary").textContent = "尚未保存复核稿";
  $("source-details").hidden = false;
  $("source-text").textContent = doc.text;
  renderCandidates();
  if (model.rows.length) inspect(0); else $("evidence-inspector").hidden = true;
  updateButtons();
}

function renderCandidates() {
  $("candidate-count").textContent = model.rows.length;
  $("candidate-body").innerHTML = model.rows.length ? model.rows.map((row, index) => `<tr class="${index === model.selected ? "selected" : ""}">
    <td><input aria-label="候选${index + 1}名称" data-row="${index}" data-field="name" value="${escapeHtml(row.name)}"></td>
    <td><input aria-label="候选${index + 1}公式" data-row="${index}" data-field="expression" value="${escapeHtml(row.expression)}" placeholder="待人工确认"></td>
    <td><select aria-label="候选${index + 1}方向" data-row="${index}" data-field="direction"><option value="0" ${!row.direction ? "selected" : ""}>待确认</option><option value="1" ${row.direction === 1 ? "selected" : ""}>正向</option><option value="-1" ${row.direction === -1 ? "selected" : ""}>负向</option></select></td>
    <td><span data-category="${index}">${escapeHtml(row.category || "待分类")}</span><br><span class="muted">统计效力待运行</span></td>
    <td><button data-inspect="${index}" type="button">${row.manual ? "人工证据" : (row.evidence.page ? `第${row.evidence.page}页` : `第${row.evidence.line}行`)} ↗</button></td>
    <td><input aria-label="确认候选${index + 1}" type="checkbox" data-row="${index}" data-field="confirmed" ${row.confirmed ? "checked" : ""}></td></tr>`).join("") : '<tr><td colspan="6" class="empty">未发现规则候选，可登记人工候选并引用原文</td></tr>';
}

function inspect(index) {
  model.selected = index;
  const row = model.rows[index];
  if (!row) return;
  $("evidence-inspector").hidden = false;
  $("evidence-title").textContent = row.name || "人工候选";
  $("evidence-location").textContent = row.manual ? "人工登记 · 需逐字原文" : `页码 ${row.evidence.page ?? "无固定页码"} · 第${row.evidence.line}行`;
  $("evidence-quote").textContent = row.source_facts?.length
    ? row.source_facts.map(f => f.year + " · " + f.label + " " + f.raw + "（表" + f.table + " 行" + f.row + " 列" + f.column + "）").join("\n")
    : row.evidence?.quote || "";
  $("classification-basis").textContent = `${row.category || "待分类"} · ${typeof row.category_basis === "object" ? row.category_basis.explanation : row.category_basis || "分类规则尚无充分依据"}`;
  $("candidate-logic").value = row.logic || "";
  $("manual-quote").hidden = !row.manual;
  $("manual-quote-label").hidden = !row.manual;
  $("manual-quote").value = row.quote || "";
  $("formula-feedback").textContent = "";
  $("candidate-body").querySelectorAll("tr").forEach((element, position) => element.classList.toggle("selected", position === index));
}

function renderDataset() {
  const dataset = model.state.datasets.find((row) => row.id === $("dataset-select").value);
  $("fc-dataset").textContent = dataset ? dataset.name + " · " + dataset.manifest.counts.market_rows.toLocaleString() + " 条行情" : "未选择研究数据";
  clearForecast();
  if (!dataset) { $("dataset-summary").textContent = "尚未选择数据集"; updateButtons(); return; }
  const manifest = dataset.manifest;
  $("dataset-summary").innerHTML = `<span class="badge ${manifest.evidence_mode === "synthetic" ? "warn" : "neutral"}">${modeLabel(manifest.evidence_mode)}</span><p>${manifest.counts.assets} 个资产 · ${manifest.counts.days} 个观察日<br>行情 ${manifest.counts.market_rows.toLocaleString()} 行 / 财务 ${manifest.counts.financial_rows.toLocaleString()} 行</p><div class="hash">market SHA-256 ${manifest.sha256["market.csv"]}</div><div class="links">${link(dataset.downloads.manifest, "数据清单")}${link(dataset.downloads.market, "行情")}${link(dataset.downloads.financial, "财务")}</div>`;
  $("policy-confirm").checked = false;
  updateButtons();
}

function renderHistory() {
  $("history-list").innerHTML = model.state.jobs.length ? model.state.jobs.map((job) => `<button class="history-item ${model.job?.id === job.id ? "active" : ""}" data-job="${job.id}"><strong>${escapeHtml(job.name)}</strong><span>${new Date(job.created_at).toLocaleString("zh-CN")}</span><span>${labelStatus(job.status)} · ${job.evidence_mode === "synthetic" ? "合成" : "用户数据"}</span></button>`).join("") : '<p class="muted">暂无运行记录</p>';
}

function clearForecast() {
  Forecast.stop();
  $("forecast").hidden = true;
  $("fc-state").textContent = "";
  $("fc-downloads").replaceChildren();
}

function renderForecast(job) {
  model.job = job;
  $("dataset-select").value = job.dataset_id;
  renderDataset();
  renderHistory();
  $("fc-state").textContent = job.status === "completed" ?
    "权重复核通过 · " + job.verified.rows.toLocaleString() + " 条测试记录 · " + new Date(job.created_at).toLocaleString("zh-CN") :
    job.error || labelStatus(job.status);
  if (job.status !== "completed") return;
  $("forecast").hidden = false;
  Forecast.show($("forecast"), job.result);
  const titles = {study:"配置与训练记录", metrics:"指标表", predictions:"逐条预测", weights:"网络权重", checksums:"校验清单"};
  $("fc-downloads").innerHTML = Object.entries(job.downloads).map(([k,url])=>link(url,titles[k])).join("");
}

function renderResult(job) {
  model.job = job;
  $("job-status").textContent = labelStatus(job.status);
  $("job-status").className = `badge ${job.status === "failed" ? "bad" : "good"}`;
  if (job.status !== "completed") { $("result-content").innerHTML = `<p>${escapeHtml(job.error || "正在计算")}</p>`; return; }
  const result = job.result;
  const provenance = result.provenance;
  $("result-content").className = "";
  $("result-content").innerHTML = `<div class="result-meta"><span>${escapeHtml(modeLabel(result.evidence_mode))}</span><span>${result.factors.length} 个已确认候选</span><span>策略 ${escapeHtml(result.policy.policy_id)} / ${escapeHtml(result.policy.policy_version)}</span><span>预测期 ${result.policy.horizon} 日</span></div>
    <div class="result-downloads">${link(job.downloads.result, "完整 JSON")}${link(job.downloads.report, "研究报告")}${link(job.downloads.policy, "本次策略")}${link(job.downloads.original, "原始文档")}${link(job.downloads.reviewed, "人工复核稿")}</div>
    <div class="result-provenance"><p>原始研报 <span class="hash">${provenance.original_source_sha256}</span></p><p>人工复核稿 <span class="hash">${provenance.reviewed_sha256}</span></p><p>复核人 ${escapeHtml(provenance.reviewer)} · ${escapeHtml(provenance.reviewed_at)}</p><p>本次计算基于人工复核稿；人工提出的公式不表示原研报包含该公式。</p>${provenance.original_conversion_warnings.map((value) => `<p>${escapeHtml(value)}</p>`).join("")}</div>
    <canvas id="metric-chart" class="metric-chart" aria-label="各因子测试集IC均值"></canvas>
    ${result.factors.map((row) => `<article class="factor-result"><div class="factor-heading"><h3>${escapeHtml(row.name)}</h3><span class="badge ${row.status === "valid" ? "good" : row.status === "invalid" ? "bad" : "warn"}">${labelStatus(row.status)}</span></div>
      <div class="expression">${escapeHtml(row.expression)} · ${row.direction === 1 ? "正向" : "负向"}</div><p>经济类别：${escapeHtml(row.category)} · 公式来源：${({"human_review":"人工提出或修改","derived_rule_reviewed":"由年度财报科目推导，已复核","source_literal_reviewed":"原文显式公式经人工复核"})[row.expression_origin] || "待确认"}</p>
      ${row.validation ? `<div class="table-scroll"><table class="metrics-table"><thead><tr><th>样本区间</th><th>有效日期</th><th>覆盖率</th><th>IC</th><th>Rank IC</th><th>ICIR</th><th>IC 95%区间</th></tr></thead><tbody>${Object.entries(row.validation.splits).map(([name, split]) => `<tr><td>${({train: "训练", validation: "验证", test: "测试"})[name]}</td><td>${split.n_dates}</td><td>${fmt(split.coverage)}</td><td>${fmt(split.ic_mean)}</td><td>${fmt(split.rank_ic_mean)}</td><td>${fmt(split.icir)}</td><td>${split.ic_mean_block_bootstrap_ci95.map(fmt).join(" ~ ")}</td></tr>`).join("")}</tbody></table></div>` : ""}
      <p>${row.reasons.map(escapeHtml).join("；")}</p><details><summary>原文证据与人工逻辑</summary><blockquote>${escapeHtml(row.original_evidence.quote)}</blockquote><p>原文页码：${row.original_evidence.page ?? "无固定页码"}；行号：${row.original_evidence.line}</p><p>${escapeHtml(row.logic)}</p></details>
      <div class="links">${Object.entries(row.downloads || {}).map(([key, url]) => link(url, ({code: "代码", values: "因子值 CSV", metrics: "每日 IC CSV"})[key])).join("")}</div>
      ${row.code ? `<details><summary>生成代码</summary><pre class="code-block">${escapeHtml(row.code)}</pre></details>` : ""}</article>`).join("")}`;
  drawChart(result.factors);
  renderHistory();
}

function drawChart(rows) {
  const canvas = $("metric-chart");
  if (!canvas) return;
  const pairs = rows.filter(row => row.validation?.splits.test.ic_mean != null);
  const width = canvas.clientWidth, height = 60 + 34 * Math.max(1,pairs.length), ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio; canvas.height = height * ratio;
  canvas.style.height = height + "px";
  const ctx = canvas.getContext("2d"); ctx.scale(ratio, ratio);
  ctx.fillStyle = "#fff"; ctx.fillRect(0,0,width,height);
  ctx.font = "12px system-ui"; ctx.fillStyle = "#49606b";
  ctx.fillText("测试集截面 IC 均值与 95% 区块自助区间", 6, 18);
  if (!pairs.length) { ctx.fillText("有效指标不足",6,54); return; }
  const series = pairs.map(row => row.validation.splits.test);
  const extent = Math.max(.05,...series.flatMap(s => [s.ic_mean,...s.ic_mean_block_bootstrap_ci95]).map(Math.abs));
  const left = Math.min(width*.34,175), right = width-69, middle = (left+right)/2;
  const x = v => middle + v/extent * (right-left)/2;
  ctx.strokeStyle = "#9db0b7"; ctx.beginPath();ctx.moveTo(middle,29);ctx.lineTo(middle,height-20);ctx.stroke();
  pairs.forEach((row, i) => {
    const y=42+i*34, value=series[i].ic_mean, [lo,hi]=series[i].ic_mean_block_bootstrap_ci95;
    ctx.fillStyle = "#243d46"; ctx.textAlign="left"; ctx.fillText(row.name,6,y+4,left-14);
    ctx.fillText(fmt(value),right+9,y+4,58);
    ctx.strokeStyle = ctx.fillStyle = value >= 0 ? "#0b7863" : "#ab513c";
    if(lo!=null && hi!=null) {
      ctx.beginPath();ctx.moveTo(x(lo),y);ctx.lineTo(x(hi),y);
      for (const end of [lo,hi]) {ctx.moveTo(x(end),y-4);ctx.lineTo(x(end),y+4);}
      ctx.stroke();
    }
    ctx.beginPath();ctx.arc(x(value),y,4,0,Math.PI*2);ctx.fill();
  });
  ctx.fillStyle="#6b7d87";ctx.textAlign="center";
  for(const value of [-extent,0,extent]) ctx.fillText(value.toFixed(2),x(value),height-4);

}

$("document-form").addEventListener("submit", (event) => {
  event.preventDefault();
  work("正在保存原始文档并抽取候选…", async () => {
    const doc = await api("/api/documents", await filePayload($("report-file").files[0]));
    selectDocument(doc); await refresh(); notice(`已抽取 ${doc.candidates.length} 个候选，请核对原文和公式。`);
  });
});
$("document-select").addEventListener("change", () => {
  if (!$("document-select").value) {
    model.document = model.review = null; model.rows = [];
    $("document-summary").textContent = "尚未选择文档";
    $("evidence-inspector").hidden = $("source-details").hidden = true;
    $("review-summary").textContent = "尚未保存复核稿";
    $("review-confirm").checked = false;
    renderCandidates(); updateButtons();
    work("正在加载公开报表…", async () => {bindAnnual(await api("/api/annual")); $("notice").hidden = true;});
    return;
  }
  work("正在打开研报…", async () => { selectDocument(await api(`/api/documents/${$("document-select").value}`)); notice("已打开研报"); });
});
$("dataset-form").addEventListener("submit", (event) => {
  event.preventDefault();
  work("正在验证 CSV 字段、日期、数值与发布时间…", async () => {
    const currency = $("currency-unit").value.trim(), quantity = $("quantity-unit").value.trim(), basis = $("financial-basis").value;
    const units = {close: `${currency} per ${quantity}`, volume: `${quantity} per observation day`, open_interest: quantity, total_assets: `${currency}; period-end stock`, book_equity: `${currency}; period-end stock`};
    ["revenue", "net_income", "operating_cash_flow"].forEach((field) => { units[field] = `${currency}; ${basis}`; });
    const dataset = await api("/api/datasets", {name: $("market-file").files[0].name + " + " + $("financial-file").files[0].name, market: await filePayload($("market-file").files[0]), financial: await filePayload($("financial-file").files[0]), units});
    await refresh(); $("dataset-select").value = dataset.id; renderDataset(); notice("用户数据已校验并选中，来源保留为尚未独立核实。");
  });
});
$("dataset-form").addEventListener("invalid", () => { $("schema-details").open = true; }, true);
$("synthetic-dataset").addEventListener("click", () => work("正在生成独立标记的合成数据…", async () => {
  const dataset = await api("/api/datasets/synthetic", {}); await refresh(); $("dataset-select").value = dataset.id; renderDataset(); notice("已生成10080条行情和240条财务记录，仅供流程验证。");
}));
$("dataset-select").addEventListener("change", renderDataset);
$("fc-train").addEventListener("click", () => work("正在本机训练并复核预测…", async () => {
  clearForecast();
  $("fc-state").textContent = "训练中 · 正在选择模型参数并验证权重";
  try {
    const job = await api("/api/forecasts", {dataset_id:$("dataset-select").value, protocol:"seven-factor-v1"});
    await refresh();
    renderForecast(job);
    notice(job.status === "completed" ? "训练完成，已保存测试预测及训练记录。" : job.error,
           job.status === "completed" ? "" : "error");
  } catch (error) {
    $("fc-state").textContent = error.message;
    throw error;
  }
}));
$("candidate-body").addEventListener("input", (event) => {
  const input = event.target;
  if (!input.dataset.field) return;
  const index = Number(input.dataset.row), field = input.dataset.field;
  if (field === "confirmed") {
    model.rows[index].confirmed = input.checked;
    model.review = null;
    $("review-confirm").checked = false;
    $("review-summary").textContent = "候选选择已变化，请保存本次复核稿";
    updateButtons(); return;
  }
  model.rows[index][field] = field === "direction" ? Number(input.value) : input.value;
  if (field === "expression") {
    model.rows[index].category = "待校验";
    model.rows[index].category_basis = "公式已修改";
    $("candidate-body").querySelector('[data-category="' + index + '"]').textContent = "待校验";
  }
  if (index !== model.selected || field === "name" || field === "expression") inspect(index);
  invalidateReview(index);
});
$("candidate-body").addEventListener("click", (event) => {
  const button = event.target.closest("[data-inspect]"); if (button) inspect(Number(button.dataset.inspect));
});
$("add-candidate").addEventListener("click", () => {
  model.rows.push({name: "", expression: "", logic: "", direction: 0, category: "待分类", manual: true, quote: "", confirmed: false, evidence: {quote: "", page: null}});
  invalidateReview(); renderCandidates(); inspect(model.rows.length - 1);
});
$("remove-candidate").addEventListener("click", () => {
  model.rows.splice(model.selected, 1); invalidateReview(); renderCandidates();
  if (model.rows.length) inspect(0); else $("evidence-inspector").hidden = true;
});
$("candidate-logic").addEventListener("input", () => { model.rows[model.selected].logic = $("candidate-logic").value; invalidateReview(model.selected); });
$("manual-quote").addEventListener("input", () => { model.rows[model.selected].quote = $("manual-quote").value; invalidateReview(model.selected); });
$("validate-formula").addEventListener("click", () => work("正在按受限公式语言校验…", async () => {
  const row = model.rows[model.selected], result = await api("/api/formula", {expression: row.expression});
  row.category = result.category; row.category_basis = result.category_basis;
  $("classification-basis").textContent = result.category + " · " + result.category_basis;
  $("formula-feedback").textContent = `公式可执行 · 字段 ${result.fields.join(", ")} · 历史 ${result.lookback} 日；统计有效性尚未运行`;
  const element = $("candidate-body").querySelector(`[data-category="${model.selected}"]`); if (element) element.textContent = result.category;
  notice("公式语言校验通过");
}));
$("reviewer").addEventListener("input", () => { invalidateReview(); });
$("review-confirm").addEventListener("change", updateButtons);
$("confirm-review").addEventListener("click", () => work("正在保存不可变的人工复核稿…", async () => {
  const candidates = model.rows.filter((row) => row.confirmed).map((row) => ({candidate_id: row.manual ? undefined : row.candidate_id, name: row.name, expression: row.expression, direction: row.direction, logic: row.logic, quote: row.quote, confirmed: true}));
  model.review = await api("/api/reviews", {document_id: model.document.id, reviewer: $("reviewer").value, confirmed: $("review-confirm").checked, candidates});
  $("review-summary").innerHTML = `<strong>已保存 ${candidates.length} 个候选</strong> · ${link(model.review.downloads.reviewed, "人工复核稿")}<br><span class="hash">SHA-256 ${model.review.reviewed_sha256}</span>`;
  await refresh(); notice("复核稿已保存，请确定本次数据集和验证策略。");
}));
$("run-form").addEventListener("input", (event) => { if (event.target.id !== "policy-confirm") $("policy-confirm").checked = false; updateButtons(); });
$("run-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!model.review) { notice("请先保存人工复核稿", "error"); return; }
  const policy = {policy_id: $("policy-id").value, policy_version: $("policy-version").value};
  const controls = {horizon: "horizon", minimum_ic: "minimum-ic", minimum_icir: "minimum-icir", minimum_coverage: "minimum-coverage", minimum_assets: "minimum-assets", minimum_dates: "minimum-dates", train_fraction: "train-fraction", validation_fraction: "validation-fraction", bootstrap_samples: "bootstrap-samples", block_length: "block-length"};
  Object.entries(controls).forEach(([key, id]) => { policy[key] = Number($(id).value); });
  work("正在按已确认策略进行真实计算，请等待结果…", async () => {
    $("job-status").textContent = "计算中";
    const job = await api("/api/jobs", {review_id: model.review.id, dataset_id: $("dataset-select").value, policy_confirmed: $("policy-confirm").checked, policy});
    await refresh(); renderResult(job); $("policy-confirm").checked = false;
    notice(job.status === "completed" ? "研究运行完成，结果和证据已保存。" : job.error, job.status === "completed" ? "" : "error");
    $("results").scrollIntoView({block: "start"});
  });
});
$("history-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-job]");
  if (button) work("正在打开历史结果…", async () => {
    const job = await api(`/api/jobs/${button.dataset.job}`);
    if (job.kind === "forecast") renderForecast(job); else renderResult(job);
    $(job.kind === "forecast" ? "predict" : "results").scrollIntoView({block:"start"});
    notice("已打开持久化运行结果");
  });
});
$("refresh-history").addEventListener("click", () => work("正在刷新历史…", async () => { await refresh(); notice("历史已刷新"); }));
window.addEventListener("resize", () => { if (model.job?.result?.factors) drawChart(model.job.result.factors); });
work("正在打开本机研究空间…", async () => { await refresh(); $("notice").hidden = true; });
