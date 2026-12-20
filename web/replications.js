"use strict";
const study=window.researchArchive.experiment;
const fixed = n => Number(n).toFixed(4);
function renderPanel(index) {
  const batch=study.runs[index];
  $("which-panel").value=String(index);
  $("batch-info").textContent= (index===0?"原始批次":"重复批次 "+index+"/20")+" · "+batch.counts.market_rows.toLocaleString("zh-CN")+" 条合成行情 · "+batch.counts.financial_rows+" 条合成财务记录";
  $("batch-values").replaceChildren();
  for (const group of study.groups) {
    const row=batch.factors.find(item=>item.name===group.name);
    const tr=document.createElement("tr");
    for(const cell of [row.name,row.category,fixed(row.validation_ic),fixed(row.test_ic),fixed(row.test_icir),
        row.status==="valid"?"通过":"未通过",fixed(row.raw_p),fixed(row.max_p),group.passes+"/20"]){
      const td=document.createElement("td");td.textContent=cell;tr.append(td);
    }
    if(row.status==="valid") tr.className="passing";
    $("batch-values").append(tr);
  }
  $("previous").disabled=index===0;
  $("next").disabled=index===study.runs.length-1;
}
study.runs.forEach((run,index)=>$("which-panel").append(new Option("随机种子 "+run.seed,String(index))));
$("which-panel").onchange=event=>renderPanel(Number(event.target.value));
$("previous").onclick=()=>renderPanel(Number($("which-panel").value)-1);
$("next").onclick=()=>renderPanel(Number($("which-panel").value)+1);
renderPanel(0);
const report=window.researchArchive.pdf;
for (const row of report) {
  const point=document.createElement("div");
  const title=document.createElement("strong"); title.textContent=row.name;
  const source=document.createElement("p");
  source.textContent=row.category+" · 原报告第 "+row.page+" 页 · 公式待确认";
  point.append(title,source); $("evidence").append(point);
}
