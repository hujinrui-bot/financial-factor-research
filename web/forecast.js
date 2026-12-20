/* Lucide play, pause (lucide-static v0.468.0)
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
*/
"use strict";

const Forecast = (() => {
  const names = {zero: "零收益", ridge: "岭回归", tree: "梯度提升树", mlp: "MLP"};
  const labels = {rmse: "RMSE", mae: "MAE", ic: "IC", rank_ic: "Rank IC"};
  const el = id => document.getElementById("fc-" + id);
  const num = (value, digits=4) => value == null ? "缺失" : value.toFixed(digits);
  const units = (value, metric) => value == null ? "不适用" :
    ["rmse", "mae"].includes(metric) ? num(value * 10000, 2) : num(value);
  const signed = value => (value > 0 ? "+" : "") + num(value, 2);
  const button = (playing) => {
    const glyph = playing
      ? '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>'
      : '<polygon points="6 3 20 12 6 21 6 3"/>';
    const label = playing ? "暂停回放" : "播放训练记录";
    el("play").title = label;
    el("play").setAttribute("aria-label", label);
    el("play").innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + glyph + '</svg>';
  };
  let timer, observer;
  function stop() {
    clearInterval(timer);
    timer = null;
    if (el("play")) button(false);
  }

  function plottingArea(id) {
    const canvas = el(id);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.font = "11px system-ui";
    return {ctx, w, h};
  }

  function axis(ctx, w, h, min, max, digits) {
    const top = 14, height = h - 40, left = 52, width = w - left - 14;
    const y = v => top + (max - v) / (max - min) * height;
    ctx.textAlign = "right";
    for (let i = 0; i <= 4; i++) {
      const v = min + (max - min) * i / 4;
      ctx.fillStyle = "#566a73";
      ctx.fillText(v.toFixed(digits), left - 7, y(v) + 4);
      ctx.fillStyle = "#e4e9e9";
      ctx.fillRect(left, y(v), width, 1);
    }
    if (min <= 0 && max >= 0) {
      ctx.fillStyle = "#96a6ac";
      ctx.fillRect(left, y(0), width, 1);
    }
    ctx.textAlign = "center";
    return {y, left, width};
  }
  function curve(history, epoch) {
    const {ctx,w,h} = plottingArea("curve");
    if (!w) return;
    const points = history.trials;
    const values = points.flatMap(r => [r.train_rmse * 10000, r.validation_rmse * 10000]);
    const lo = Math.min(...values), hi = Math.max(...values);
    const space = (hi-lo) * .08 || 1;
    const {y,left,width} = axis(ctx, w, h, lo-space, hi+space, 1);
    const x = i => left + width * i / (points.length - 1);
    for (const [field,color] of [["train_rmse","#077763"],["validation_rmse","#345eae"]]) {
      ctx.beginPath();
      ctx.lineWidth = 2;
      ctx.fillStyle = ctx.strokeStyle = color;
      points.slice(0,epoch).forEach((r,i) => ctx.lineTo(x(i), y(r[field]*10000)));
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x(epoch-1), y(points[epoch-1][field]*10000), 3, 0, Math.PI*2);
      ctx.fill();
    }
    const best = history.selected - 1;
    if (best < epoch) {
      ctx.strokeStyle = "#b6562e";
      ctx.setLineDash([3,3]);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x(best),8); ctx.lineTo(x(best),h-24);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = "#b6562e";
      ctx.beginPath();
      ctx.arc(x(best),y(points[best].validation_rmse*10000),4,0,Math.PI*2);
      ctx.fill();
    }
    ctx.fillStyle = "#566a73";
    const step = Math.max(1,Math.ceil(points.length/(w<400?5:8)));
    for (let i=0; i<points.length-1; i+=step) {
      if (i===0 || x(points.length-1)-x(i)>25) ctx.fillText(i+1,x(i),h-5);
    }
    ctx.fillText(points.length,x(points.length-1),h-5);
  }

  function bars(values, chosen, isError) {
    const {ctx,w,h} = plottingArea("compare");
    if (!w) return;
    const nums = values.filter(v => v != null);
    const extent = Math.max(.0001,...nums.map(Math.abs))*1.1;
    const {y,left,width} = axis(ctx,w,h,Math.min(0,...nums)<0 ? -extent : 0,
      Math.max(0,...nums)>0 ? extent : 0.0001, isError?1:3);
    const dx = width / values.length;
    values.forEach((v,i) => {
      const x = left+dx*(i+.5);
      if (i===chosen) {
        ctx.fillStyle = "#365eac18";
        ctx.fillRect(x-dx/2,6,dx,h-28);
      }
      if (v != null) {
        ctx.fillStyle = i===chosen ? "#315aa3" : (isError ? v<=0 : v>=0) ? "#1a816d" : "#bc6240";
        ctx.fillRect(x-dx*.32,y(0),dx*.64,y(v)-y(0));
      }
      if (i===0 || i===values.length-1 || (i+1)%(w<420?5:2)===0) {
        ctx.fillStyle = "#546971";
        ctx.fillText(i+1,x,h-5);
      }
    });
    return {left,dx};
  }

  function show(host, data, ablation=null) {
    stop();
    observer?.disconnect();
    const paired = data.design==="paired", runs = data.runs;
    const seeds = data.protocol.initializations;
    host.innerHTML = `
      <div class="fc-top">
        <div><h2>七因子收益预测</h2><p id="fc-meta"></p></div>
        <div class="fc-switch" role="group" aria-label="测试样本" ${paired?"":"hidden"}>
          <button type="button" id="fc-temporal">时间留出</button>
          <button type="button" id="fc-external">独立面板</button>
        </div>
      </div>
      <div class="fc-strip" id="fc-numbers"></div>
      <div class="fc-grid ${paired?"":"fc-single"}">
        <div class="fc-column">
          <div class="fc-row"><h3 id="fc-table-label"></h3><span>误差单位：基点</span></div>
          <div class="table-scroll"><table id="fc-summary">
            <thead><tr><th>模型</th><th>RMSE</th><th>MAE</th><th>IC</th><th>Rank IC</th><th id="fc-count-label"></th></tr></thead>
            <tbody id="fc-table"></tbody>
          </table></div>
          <p id="fc-verdict"></p>
        </div>
        <div class="fc-column" ${paired?"":"hidden"}>
          <div class="fc-row"><h3>逐批差值</h3><div class="fc-toolbar">MLP 减
            <select id="fc-reference" aria-label="对照模型"><option value="ridge">岭回归</option><option value="tree">提升树</option><option value="zero">零收益</option></select>
            <select id="fc-metric" aria-label="比较指标">${Object.entries(labels).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select>
          </div></div>
          <canvas id="fc-compare" aria-label="MLP 相对于所选参照的逐批差值"></canvas>
          <p id="fc-difference"></p>
        </div>
      </div>
      <div class="fc-grid fc-training">
        <div class="fc-column">
          <div class="fc-row"><h3>MLP 训练回放</h3><div class="fc-toolbar">
            <select id="fc-pair" aria-label="训练批次" ${paired?"":"hidden"}></select>
            <select id="fc-seed" aria-label="初始化种子"></select>
          </div></div>
          <div class="fc-legend"><span>训练 RMSE</span><span>验证 RMSE</span><span id="fc-best"></span></div>
          <canvas id="fc-curve" aria-label="按训练轮次记录的训练和验证误差，单位基点"></canvas>
          <div class="fc-slider"><button id="fc-play" type="button"></button><input type="range" min="1" id="fc-epoch" aria-label="训练轮次"><output id="fc-progress"></output></div>
        </div>
        <div class="fc-column">
          <div class="fc-row"><h3 id="fc-detail-label">测试记录</h3><span id="fc-batch"></span></div>
          <p id="fc-split"></p>
          <div class="table-scroll"><table id="fc-detail">
            <thead><tr><th>模型</th><th>验证选择</th><th>RMSE</th><th>IC</th><th>Rank IC</th></tr></thead>
            <tbody id="fc-individual"></tbody>
          </table></div>
          <p id="fc-caption"></p>
        </div>
      </div>
      <div id="fc-ablation" ${ablation?"":"hidden"}>
        <h3>财务输入消融 · 探索性分析</h3>
        <p id="fc-ablation-text"></p>
      </div>
      <details><summary>七项输入与样本边界</summary>
        <div id="fc-formulas"></div><p id="fc-dates"></p>
      </details>`;

    let sample = "temporal";
    let geometry;
    const index = () => Number(el("pair").value);
    const current = () => runs[index()];
    const selectedModel = () => "mlp_"+el("seed").value;
    const trace = () => current().history[selectedModel()];
    const metric = () => el("metric").value;
    const reference = () => el("reference").value;
    const errorMetric = () => ["rmse","mae"].includes(metric());
    const delta = run => {
      const values = run.scores[sample];
      const ms = seeds.map(s => values["mlp_"+s][metric()]);
      const base = values[reference()][metric()];
      if (base==null || ms.includes(null)) return null;
      return (ms.reduce((a,b)=>a+b,0)/ms.length-base)*(errorMetric()?10000:1);
    };
    el("meta").textContent = (data.evidence_mode==="synthetic"?"合成面板":"用户面板 · 未核实来源")
      + " · 未来五期收益 · "+runs.length+" 批 · "+runs.length*seeds.length+" 次网络训练";
    el("table-label").textContent = paired?"跨批均值":"时间留出测试";
    el("count-label").textContent = paired?"正 IC 批次":"IC 天数";
    el("formulas").textContent = Object.entries(data.protocol.features).map(([name,expr])=>name+" = "+expr).join("\n");
    runs.forEach((r,i)=>el("pair").add(new Option("第 "+(i+1)+" 批",i)));
    seeds.forEach(s=>el("seed").add(new Option("种子 "+s,s)));

    function renderSummary() {
      const summary = data.summary[sample];
      const m = summary.models.mlp, diff = summary.paired.ridge.rmse;
      el("temporal").setAttribute("aria-pressed",sample==="temporal");
      el("external").setAttribute("aria-pressed",sample==="external");
      const stats = [["MLP 平均 RMSE",units(m.rmse.mean,"rmse")+" bp"],
                     ["相对岭回归的误差差值",signed(diff.mean*10000)+" bp"],
                     ["MLP 平均 IC",units(m.ic.mean,"ic")],
                     paired?["IC 批间标准差",units(m.ic.sd,"ic")]:["测试记录",current().splits.test.rows.toLocaleString("zh-CN")]];
      el("numbers").innerHTML = stats.map(([label,value])=>`<div><span>${label}</span><b>${value}</b></div>`).join("");
      el("table").innerHTML = Object.entries(names).map(([k,title])=>{
        const row = summary.models[k];
        const actual = runs[0].scores[sample];
        const counts = k==="mlp"?seeds.map(s=>actual["mlp_"+s].ic_dates):[actual[k].ic_dates];
        const count = paired ? (row.ic.n ? row.ic.positive+"/"+row.ic.n : "不适用")
            : [...new Set(counts)].join("/");
        return `<tr><th>${title}</th>${Object.keys(labels).map(key=>`<td>${units(row[key].mean,key)}</td>`).join("")}<td>${count}</td></tr>`;
      }).join("");
      const message = paired ? "MLP 误差低于岭回归："+diff.wins+" / "+diff.n+" 批。"
          : "单次时间切分未检验跨面板稳定性。";
      el("verdict").textContent = message+"每批对三次初始化的指标取平均。零收益预测没有截面变化，IC 不适用。";
      if (ablation) {
        const d = ablation[sample].mlp.rmse;
        const bounds = d.ci95.map(v=>signed(v*10000)).join(", ");
        el("ablation-text").textContent = "在相同样本上将 3 项财务输入置零，按原规则重新训练 60 次。加入财务信息后，MLP 的平均 RMSE 变化为 "
          +signed(d.mean*10000)+" bp，95% 区间 ["+bounds+"] bp，仅 "+d.wins+" / "+d.n+" 批误差下降。模拟器未设定财务指标驱动收益。";
      }
    }

    function compare() {
      if (!paired) return;
      const error = errorMetric();
      const diff = data.summary[sample].paired[reference()][metric()];
      geometry = bars(runs.map(delta),index(),error);
      const value = v => v==null ? "缺失" : error?signed(v*10000)+" bp":num(v);
      const ci = diff.ci95?.map(value).join(", ");
      el("difference").textContent = (error?"负值表示 MLP 误差更低。":"正值表示 MLP 相关性更高。")
        +"均值差 "+value(diff.mean)+(ci?"，95% 重采样区间 ["+ci+"]。":"。");
    }

    function playhead() {
      const epoch = Number(el("epoch").value);
      const history = trace();
      const point = history.trials[epoch-1];
      el("progress").textContent = epoch+" / "+history.trials.length+" 轮";
      el("best").textContent = "最优 "+history.selected+" 轮";
      const legends = host.querySelectorAll(".fc-legend span");
      legends[0].textContent = "训练 "+units(point.train_rmse,"rmse");
      legends[1].textContent = "验证 "+units(point.validation_rmse,"rmse");
      curve(history,epoch);
    }

    function selectRun() {
      stop();
      const run = current(), split = run.splits[sample==="temporal"?"test":"external"];
      const history = run.history;
      el("epoch").max = trace().trials.length;
      el("epoch").value = trace().trials.length;
      el("detail-label").textContent = (paired?"第 "+(index()+1)+" 批 · ":"")+(sample==="temporal"?"时间留出":"独立面板");
      el("batch").textContent = paired?"训练 "+run.data.seed+" / 测试 "+(sample==="temporal"?run.data.seed:run.external.seed):"7 → 64 → 32 → 1";
      el("split").textContent = "训练 "+run.splits.train.rows+" 条 · 验证 "+run.splits.validation.rows+" 条 · 测试 "+split.rows+" 条 / "+split.dates+" 日";
      const rows = [["ridge","岭回归","α "+history.ridge.selected],["tree","提升树",history.tree.selected+" 轮"],
                    ...seeds.map(s=>["mlp_"+s,"MLP "+s,history["mlp_"+s].selected+" 轮"])];
      el("individual").innerHTML = rows.map(([name,title,selected])=>{
        const s = run.scores[sample][name];
        return `<tr class="${name===selectedModel()?"fc-selected":""}"><th>${title}</th><td>${selected}</td><td>${units(s.rmse,"rmse")}</td><td>${units(s.ic,"ic")}</td><td>${units(s.rank_ic,"rank_ic")}</td></tr>`;
      }).join("");
      el("caption").textContent = sample==="temporal" ? "同一面板后续日期。按验证误差选择权重，测试集只用于评估。"
          : "独立生成面板的末段。沿用原模型及标准化参数，未重新拟合。";
      el("dates").textContent = "训练标签截至 "+run.splits.train.last_label.slice(0,10)
        +"，验证标签截至 "+run.splits.validation.last_label.slice(0,10)+"。测试信号日期 "+split.first_signal.slice(0,10)
        +" 至 "+split.last_signal.slice(0,10)+"，测试标签截至 "+split.last_label.slice(0,10)+"。";
      compare();
      playhead();
    }

    el("pair").onchange = el("seed").onchange = selectRun;
    el("metric").onchange = () => {
      el("reference").querySelector('[value="zero"]').disabled = !errorMetric();
      if (!errorMetric() && reference()==="zero") el("reference").value="ridge";
      compare();
    };
    el("reference").onchange = compare;
    el("compare").onclick = event => {
      if (!geometry) return;
      const idx = Math.floor((event.offsetX-geometry.left)/geometry.dx);
      if (idx>=0 && idx<runs.length) {
        el("pair").value = String(idx);
        selectRun();
      }
    };
    el("epoch").oninput = () => { stop(); playhead(); };
    el("play").onclick = () => {
      if (timer) return stop();
      const slider = el("epoch");
      if (slider.value===slider.max) slider.value = 1;
      button(true);
      playhead();
      timer = setInterval(() => {
        slider.stepUp();
        playhead();
        if (slider.value===slider.max) stop();
      }, 350);
    };
    for (const which of ["temporal","external"]) {
      el(which).onclick = () => { sample=which; renderSummary(); selectRun(); };
    }
    renderSummary();
    selectRun();
    observer = new ResizeObserver(()=>{ compare(); playhead(); });
    observer.observe(host);
  }
  return {show, stop};
})();
