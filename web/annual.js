"use strict";
const annual = {data: null, year: 0, ratio: 0, timer: null, url: null};
const asPercent = value => value == null ? "缺失" : (value * 100).toFixed(2) + "%";
function bindAnnual(data, name = "") {
  stopAnnual();
  annual.data = data;
  annual.year = annual.ratio = 0;
  $("annual").hidden = false;
  $("case-title").textContent = name || "微软 · 合并财务报表";
  $("case-mode").textContent = name ? "本机文档 · 年度比率" : "公开年报摘录";
  $("annual-meta").textContent = (name ? data.unit : "百万美元 · 6 月 30 日年结") + " · " + data.facts.length + " 个金额 · " + data.ratios.length + " 个比率";
  $("load-annual").hidden = Boolean(name) || Boolean(window.researchArchive);
  if (annual.url) URL.revokeObjectURL(annual.url);
  annual.url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: "application/json"}));
  $("annual-data").href = annual.url;
  $("annual-data").download = "年度比率与单元格证据.json";
  $("play-years").disabled = data.years.length < 2;
  renderAnnual();
}
function stopAnnual() {
  clearInterval(annual.timer); annual.timer = null;
  $("play-years").textContent = "▷";
  $("play-years").setAttribute("aria-label", "播放年度变化");
  $("play-years").title = "播放年度变化";
}
function renderAnnual() {
  if (!annual.data) return;
  const {years, ratios, checks} = annual.data;
  const year = years[annual.year], active = ratios[annual.ratio];
  $("annual-years").innerHTML = years.map((y,i) => `<button type="button" data-year="${i}" aria-pressed="${year === y}">${y}</button>`).reverse().join("");
  $("annual-rows").innerHTML = '<div class="annual-row-labels"><span>比率</span><span>经济分类</span><span>当前财年</span><span>同比百分点</span></div>' + ratios.map((row,i) => {
    const v = row.annual_values[year], previous = row.annual_values[year - 1];
    const change = v == null || previous == null ? null : (v - previous)*100;
    return `<button type="button" data-ratio="${i}" aria-pressed="${i === annual.ratio}"><span>${escapeHtml(row.name)}</span><small>${escapeHtml(row.category)}</small><b>${asPercent(v)}</b><em class="${change < 0 ? "negative":""}">${change == null ? "无可比值" : (change > 0 ? "+" : "") + change.toFixed(2)}</em></button>`;
  }).join("");
  $("annual-checks").textContent = year + " 财年 · " + (checks[year].balance === "matched" ? "资产 = 负债 + 权益，核对一致" : "资产负债表科目不全，未核对平衡");
  $("ratio-name").textContent = active.name + " · 年度变化";
  const parts = active.expression.split("/").map(key => active.source_facts.find(f => f.year === year && f.field === key));
  const v = active.annual_values[year];
  $("ratio-formula").textContent = v == null ? active.unavailable[year] : parts.map(f => f.value.toLocaleString("zh-CN",{maximumFractionDigits:8})).join(" ÷ ") + " = " + asPercent(v);
  $("ratio-location").textContent = parts.map(f => f ? f.label + " · 表" + f.table + " 行" + f.row + " 列" + f.column : "无对应科目").join(" / ");
  drawAnnual();
}
function drawAnnual() {
  if (!annual.data) return;
  const canvas = $("annual-plot"), w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = w*ratio; canvas.height = h*ratio;
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  const years = annual.data.years.slice().reverse();
  const vals = years.map(y => annual.data.ratios[annual.ratio].annual_values[y]);
  const available = vals.filter(v => v != null);
  const lo = Math.min(...available), hi = Math.max(...available);
  const span = Math.max(hi - lo, .01);
  const x = i => 38 + (w-76) * (years.length === 1 ? .5 : i / (years.length - 1));
  const y = v => 26 + (h-70) * (.5 + ((hi + lo)/2 - v) / span);
  ctx.lineWidth = 1;
  for (const base of [24, h/2-9, h-42]) {
    ctx.strokeStyle = "#e0e7eb"; ctx.beginPath(); ctx.moveTo(0,base); ctx.lineTo(w,base); ctx.stroke();
  }
  ctx.strokeStyle = "#277a71"; ctx.lineWidth = 2.3; ctx.beginPath();
  vals.forEach((v,i) => {
    if (v == null) return;
    if (i && vals[i-1] != null) ctx.lineTo(x(i), y(v)); else ctx.moveTo(x(i), y(v));
  });
  ctx.stroke();
  const stride = Math.ceil(years.length/Math.max(1,Math.floor(w/75)));
  ctx.textAlign = "center";
  vals.forEach((v,i) => {
    const selected = years[i] === annual.data.years[annual.year];
    if (!selected && i%stride) return;
    ctx.font = selected ? "bold 12px system-ui" : "11px system-ui";
    ctx.fillStyle = selected ? "#1653a5" : "#58717d";
    ctx.fillText(years[i],x(i),h-9);
    ctx.fillText(asPercent(v),x(i), v == null ? h/2 : y(v)-12, 70);
    if (v == null) return;
    ctx.beginPath(); ctx.arc(x(i), y(v), selected ? 5 : 3, 0, Math.PI*2); ctx.fill();
  });
}
$("annual-rows").addEventListener("click", event => {
  const row = event.target.closest("[data-ratio]"); if (!row) return;
  annual.ratio = Number(row.dataset.ratio); renderAnnual();
});
$("annual-years").addEventListener("click", event => {
  const button = event.target.closest("[data-year]"); if (!button) return;
  stopAnnual(); annual.year = Number(button.dataset.year); renderAnnual();
});
$("play-years").addEventListener("click", () => {
  if (annual.timer) return stopAnnual();
  $("play-years").textContent = "Ⅱ";
  $("play-years").setAttribute("aria-label","暂停"); $("play-years").title = "暂停";
  annual.timer = setInterval(() => {
    annual.year = (annual.year + annual.data.years.length - 1) % annual.data.years.length;
    renderAnnual();
  }, 1450);
});
new ResizeObserver(drawAnnual).observe($("annual-plot"));
$("load-annual").addEventListener("click", () => work("正在解析年度报表摘录…", async () => {
  const response = await fetch("/templates/annual.html");
  if (!response.ok) throw new Error("无法读取本地年报摘录");
  const doc = await api("/api/documents",await filePayload(new File([await response.blob()],"微软公开财务摘录.html")));
  selectDocument(doc); await refresh(); notice("5 项年度比率已载入。预测方向尚未确定。");
  $("review").scrollIntoView({block:"start"});
}));
if (window.researchArchive) bindAnnual(window.researchArchive.annual);
else api("/api/annual").then(data => { if (!model.document) bindAnnual(data); }).catch(error => notice(error.message, "error"));
