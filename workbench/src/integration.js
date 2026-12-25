(function(root){
  'use strict';
  const C=root.CB,{E,D,state,$,esc,icon,btn,pill,panel,pageHead,tabs,metrics,fmt,plain,register,action,download}=C;
  const A=root.researchArchive,B=root.CBEvidence,env=root.CBEnvironment;
  const repo=B.source_repository;
  const local=env.mode==='local';
  const source=(path,title)=>C.outLink(repo+'/blob/main/'+path,title);
  const route=(name,title,ico='arrow')=>btn(title,'go',name,'secondary',ico);
  const integer=value=>Number(value).toLocaleString('zh-CN');
  const recordCount=B.audit.merged.ratios.reduce((n,r)=>n+Object.values(r.annual_values).filter(E.num).length,0);
  const ratioNames=Object.keys(A.forecast.protocol.features);
  state.evidenceYear=2025;state.evidenceRatio=0;state.evidenceBatch=0;state.evidenceModelSample='temporal';
  state.evidenceLibrary=[];
  try{state.evidenceLibrary=JSON.parse(localStorage.getItem('cowbuddy-workbench-evidence-library')||'[]');}catch{}

  function timeline(){
    return `<ol class="pipeline">${[
      ['文档与来源','两份年报和一份中文研报的原文定位、单位与来源摘要','annual'],
      ['候选与公式','财报规则派生比率与研报显式定义分开记录','definitions'],
      ['发布时点与计算','财报披露后才进入面板，剔除跨集合的未来收益标签','lab'],
      ['独立检验','固定阈值、20 批重采样与模型基线比较','experiment'],
    ].map(([name,desc,to],i)=>`<li><span class="step-no">${i+1}</span><span><strong>${esc(name)}</strong><br><small>${esc(desc)}</small></span>${btn('查看','go',to,'plain','right')}</li>`).join('')}</ol>`;
  }
  function projectHead(title,description){return pageHead('FACTORLAB · DOCUMENT TO VALIDATION',title,description,`${source('README.md','源代码与复算方法')} ${route('lab',local?'打开文档工作台':'本地运行方式','code')}`);}
  function overview(){
    const baseline=B.baseline,groups=A.experiment.groups,momentum=groups.find(x=>x.name==='二十日动量');
    return projectHead('面向科学 AI 的可追溯研究系统','以金融作为受控实验场，验证如何把领域知识、时间约束和模型比较组织成可复核的计算实验。')+
      `<div class="research-hero"><div><span class="eyebrow">SCIENTIFIC AI · EVIDENCE · VALIDATION</span><h2>把领域问题变成可验证、可复现、可追溯的计算实验</h2><p>FactorLab 不把金融结果包装成预测产品，而是研究一套可迁移的科学 AI 工作流：从原始文档和测量单位出发，构造有来源的表示，按信息可用时点计算，在时间留出、独立面板和重复置换下检验模型是否学到可推广规律。</p><div class="row-actions space">${route('science','查看科学 AI 方法','spark')}${route('data','浏览原始数据','database')}${route('experiment','检查重复实验','activity')}${source('docs/项目介绍.md','完整研究说明')}</div></div><div class="hero-fact"><strong>${integer(recordCount)}</strong><span>可核查的年度观察</span><small>${B.audit.merged.ratios.length} 种规则派生比率 · ${B.audit.sources.length} 份公开年报</small></div></div>`+
      `<div class="space">${metrics([
        ['去重财报金额',integer(B.audit.merged.facts.length),'9 项跨报告重复金额全部一致'],
        ['研报原文定义',String(B.pdf.extractions.length),'15 页中文研报 · 记录页码和引文'],
        ['每批合成行情',integer(baseline.dataset.counts.market_rows),`${baseline.dataset.counts.financial_rows} 条财务发布事件`],
        ['独立复验批次',String(A.experiment.groups[0].panels),`每批 ${integer(A.experiment.permutations_per_panel)} 次资产序列置换`]
      ])}</div><div class="layout-two space"><div class="stack">${panel('文档、因子与验证流程',timeline(),{sub:'研究引擎处理文档与时点计算，交互工作台连接证据、验证结果和行情工具'})}
      ${panel('已完成的证据与结果',`<div class="grid2">${[
        ['annual','财报与证据','21 项金额、5 种比率，逐项核对原表坐标','file'],
        ['definitions','研报定义定位','3 项定义保留逐字原文、页码和未确认公式','search'],
        ['experiment','跨批稳定性','固定原阈值，展示每一批和联合置换结果','activity'],
        ['forecast','多模型对照','MLP、岭回归、提升树与零收益基线','chart'],
      ].map(([id,title,text,ico])=>`<button class="report-tile" type="button" data-go="${id}"><span class="report-tile-top"><span class="cover-dot blue">${icon(ico)}</span><span><strong>${title}</strong><small>${text}</small></span></span></button>`).join('')}</div>`,{sub:'公开年报核查、中文研报定位、合成面板复验与模型对照均保留原始产物'})}</div><div class="stack">${panel('实验结果与适用范围',`<div class="callout info">二十日动量在新增 ${momentum.panels} 批中仅 ${momentum.passes} 批通过原阈值。七项经济候选均未达到归档实验的联合置换参照水平。</div><p class="fine space">MLP 在时间留出和独立面板中都没有降低预测误差。平均 RMSE 最低者为零收益基线。上述结果来自固定生成机制的合成面板，年度财报案例和历史行情工具分别保留各自证据范围。</p><div class="space">${source('examples/robustness/README.md','复验设计与局限')}</div><div class="space">${source('examples/forecast/README.md','预测实验与完整产物')}</div>`,{actions:pill('完整实验归档','teal')})}
      ${panel('为什么这属于科学 AI 方法',`<div class="callout info">金融只是验证场景。系统真正检验的是：如何从带有口径差异的领域材料构造表示，如何保证训练时只看到当时可获得的信息，以及如何用基线、消融和跨样本复验区分规律与噪声。</div><p class="fine space">这套流程可迁移到科学仪器时序、实验条件优化或自主观测：把财报科目替换为科学测量，把发布时点替换为观测可用时间，把收益标签替换为待预测的实验结果。</p><div class="row-actions space">${route('science','查看问题形式化','spark')}${route('lab','打开本地复现实验','code')}</div>`,{sub:'金融数据用于展示方法边界，不构成实盘策略或金融建议'})}
      ${panel('当前工作空间',`${C.list([
        ['访问方式',local?'本机 Python 服务，可上传并重新计算':'GitHub Pages 静态展示'],
        ['研究证据','公开文档与已归档实验'],
        ['行情工具',`${D.market.length} 个代表性历史标的`],
        ['策略观察','历史价格和收益率演示'],
      ])}<div class="row-actions space">${route('quotes','打开行情','quotes')}${route('screen','安全公式选股','filter')}</div><p class="footnote">行情切片和合成面板互相独立。工作台为自主实现，界面参考 CowBuddy 产品介绍，未连接其官方客户端。</p>`)}</div></div>`;
  }

  function science(){
    const cards=[
      ['01','问题形式化','把“因子是否有效”拆成可检验的表示、标签、可用时间和评价指标。科学问题也需要先定义测量对象、观测窗口与失败条件。'],
      ['02','证据与表示','保留原始文档、单位、表格坐标和文本页码；把显式定义与规则派生量分开，避免未经确认的公式进入模型。'],
      ['03','时间与泄漏控制','按照 published_at ≤ signal timestamp 合并信息，冻结训练集的标准化参数，剔除跨训练、验证和测试边界的未来标签。'],
      ['04','模型与基线','同一输入、切分和评价口径下比较零收益、岭回归、提升树与 MLP；模型复杂度不能替代样本外证据。'],
      ['05','重复与不确定性','固定原阈值重复 20 批，每批 1,999 次资产序列置换，并保留未通过结果；区分单批显著、跨批稳定和联合参照。'],
      ['06','向科学场景迁移','把金融因子替换为仪器测量，把披露时点替换为观测可用时间，把收益标签替换为实验结果，仍可使用同一验证骨架。'],
    ];
    return projectHead('科学 AI 方法与迁移边界','这是一套以金融为实验场的可复现计算研究流程，重点是如何获得可信证据，而不是宣传金融预测能力。')+
      `<div class="callout info space"><strong>给 AIS 导师看的核心贡献：</strong>系统把领域文档、数据可用性、受限计算、模型对照和失败结果连接成一个可检查的实验链条。金融是输入数据的来源，方法本身面向更广泛的科学计算问题。</div>`+
      `<div class="grid3">${cards.map(([n,t,d])=>`<article class="factor-item science-card"><span class="step-no">${n}</span><h3 class="space">${t}</h3><p>${d}</p></article>`).join('')}</div>`+
      `<div class="layout-two space"><div class="stack">${panel('一个可迁移的实验契约',`${C.list([['输入','带来源的领域观测与元数据'],['表示','受限公式或显式特征定义'],['可用性','观测/发布时间不晚于信号时间'],['切分','按时间或实验批次隔离'],['评价','基线、误差、相关性、稳定性'],['输出','原始证据、配置、权重、预测与失败原因']])}<p class="fine space">如果某一项不能被追溯，页面会把它标为缺失或待确认，而不是填入零值或生成看似完整的结论。</p>`)}</div><div class="stack">${panel('当前项目明确没有声称的内容',`<ul class="plain-list"><li>没有声称金融因子可以稳定预测真实市场或产生交易收益。</li><li>没有把合成数据实验称为真实科学测量或通用基准。</li><li>没有把页面中的本地模板称为已接入的大语言模型。</li><li>没有把一次通过阈值称为跨样本可复现规律。</li></ul>`,{sub:'把结论边界写清楚，是科学 AI 系统的一部分'})}${panel('下一步研究问题',`<p>在科学仪器的有噪声时序中，模型应直接采取动作，还是先追加一次有成本的观测？可以在固定观测预算下比较定时采样与不确定性驱动采样的漏检率、校准误差和信息增益。</p><div class="row-actions space">${route('forecast','查看现有模型对照','chart')}${route('lab','在本机替换为新数据','code')}</div>`)}</div></div>`;
  }

  function data(){
    const ledger=B.audit.sources.flatMap(s=>s.statements.facts.map(f=>({...f,report:s.year,source_url:s.url,source_sha256:s.sha256})));
    const fields=[...new Set(ledger.map(f=>f.field))];
    const rows=ledger.map(f=>`<tr><td>${f.report}</td><td>${f.year}</td><td><strong>${esc(f.field)}</strong><br><small>${esc(f.label)}</small></td><td class="right">${fmt(f.value,0)}</td><td>${esc(String(f.raw))}</td><td>${f.table} / ${f.row} / ${f.column}</td><td>${C.outLink(f.source_url,'Official report')}</td></tr>`).join('');
    return projectHead('原始数据浏览与数据契约','把财报事实、来源报告、原始字符串和表格坐标放在同一个可筛选、可导出的数据页中。')+
      `${metrics([['原始报告记录',String(ledger.length),'两份年报各 15 项金额'],['去重事实',String(B.audit.merged.facts.length),'同一科目与财年合并'],['字段类型',String(fields.length),'收入、净利润、资产等'],['单位',B.audit.unit,'原始文件摘要中的单位']])}`+
      `<div class="layout-two space"><div class="stack">${panel('财报事实账本',`<div class="row-actions space"><label class="inline-field">年度 ${selectYears(B.audit.merged.years)}</label><label class="inline-field">科目 ${selectFields(fields)}</label>${btn('导出全部 JSON','raw-data-export','','secondary','download')}</div><div class="table-wrap data-ledger"><table class="data-table" id="raw-facts-table"><thead><tr><th>报告</th><th>财年</th><th>字段 / 原文标签</th><th class="right">金额</th><th>原始字符串</th><th>表 / 行 / 列</th><th>来源</th></tr></thead><tbody>${rows}</tbody></table></div><p class="footnote">数值按原始摘要记录显示，单位为百万美元；原始字符串保留逗号、美元符号等格式差异。重复金额不删除，便于比较两份报告是否一致。</p>`,{sub:'每一行都能回到来源报告和原表坐标'})}${panel('派生比率全表',`<div class="table-wrap"><table class="data-table"><thead><tr><th>比率</th><th>表达式</th>${B.audit.merged.years.map(y=>`<th class="right">${y}</th>`).join('')}</tr></thead><tbody>${B.audit.merged.ratios.map(r=>`<tr><td><strong>${esc(r.name)}</strong></td><td><code>${esc(r.expression)}</code></td>${B.audit.merged.years.map(y=>`<td class="right">${E.num(r.annual_values[y])?fmt(r.annual_values[y]*100,2)+'%':'缺失'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,{sub:'缺失值显示为缺失，不转成零'})}</div><div class="stack">${panel('来源文件清单',B.audit.sources.map(s=>`<article class="factor-item"><div class="factor-item-head"><strong>Microsoft FY${s.year} annual report</strong>${pill(String(s.statements.facts.length)+' facts','blue')}</div><p class="space">${C.outLink(s.url,'打开官方报告')}</p><small class="mono fine">SHA-256: ${esc(s.sha256)}</small><p class="fine space">Tables used: ${esc(s.statements.tables_used.join(', '))}</p></article>`).join(''))}${panel('数据核查状态',metrics([['重复金额一致',B.audit.overlap.filter(x=>x.consistent).length+'/'+B.audit.overlap.length,'逐项比较'],['2022 资产字段','缺失','比率分母不补零'],['备考口径差异','已记录','2024 附注 88,308 vs 主表 88,136'],['下游训练使用','否','财报案例与合成训练分离']])+`<div class="row-actions space">${route('annual','回到财报证据','file')}${source('examples/annual_case/audit.json','下载原始审计 JSON')}</div>`)}</div></div>`;
  }
  function selectYears(years){return `<select class="field" data-ledger-filter="year"><option value="">全部年度</option>${years.map(y=>`<option value="${y}">${y}</option>`).join('')}</select>`;}
  function selectFields(fields){return `<select class="field" data-ledger-filter="field"><option value="">全部科目</option>${fields.map(f=>`<option value="${esc(f)}">${esc(f)}</option>`).join('')}</select>`;}

  function annual(){
    const merged=B.audit.merged,ratios=merged.ratios,ratio=ratios[state.evidenceRatio]||ratios[0],year=Number(state.evidenceYear);
    const facts=ratio.source_facts.filter(f=>f.year===year);
    const actual=B.audit.sources.flatMap(s=>s.statements.facts.filter(f=>f.year===year&&facts.some(v=>v.field===f.field)).map(f=>({...f,report:s.year,url:s.url,sha256:s.sha256})));
    const plot=Object.entries(ratio.annual_values).map(([year,value])=>({date:year+'-06-30',value:E.num(value)?value*100:null})).sort((a,b)=>a.date.localeCompare(b.date));
    C.chartCatalog.set('annual-ratio',{lines:[{name:ratio.name,data:plot,kind:'line',unit:' %'}]});
    const factTable=`<div class="table-wrap"><table class="data-table"><thead><tr><th>科目 / 原文</th><th>归属财年</th><th>来源报告</th><th class="right">金额（百万美元）</th><th>原表坐标</th></tr></thead><tbody>${actual.map(f=>`<tr><td><strong>${esc(f.label)}</strong><br><small class="stock-code">${esc(f.field)}</small></td><td>${f.year}</td><td>${C.outLink(f.url,f.report+' 年报')}</td><td class="right">${fmt(f.value,0)}</td><td>表 ${f.table} / 行 ${f.row} / 列 ${f.column}</td></tr>`).join('')||'<tr><td colspan="5">此年度未披露全部所需科目，保持缺值。</td></tr>'}</tbody></table></div>`;
    return projectHead('财报比率与原始证据','微软 2024、2025 两份公开年报，按科目组合识别主表，金额单位为百万美元。')+
      `<div class="grid4">${ratios.map((r,i)=>`<button class="report-tile ${state.evidenceRatio===i?'active':''}" type="button" data-action="audit-ratio" data-value="${i}"><strong>${esc(r.name)}</strong><code class="stock-code">${esc(r.expression)}</code><div class="space"><b>${E.num(r.annual_values[year])?fmt(r.annual_values[year]*100,2)+'%':'缺少科目'}</b> ${pill(year+' 财年','outline')}</div></button>`).join('')}</div>
      <div class="layout-two space"><div class="stack">${panel(ratio.name,`${tabs(merged.years.map(y=>[String(y),y+' 财年']),String(year),'audit-year',{compact:true,label:'财报年度'})}<code class="formula-chip space">${esc(ratio.expression)}</code><p class="fine space">${esc(ratio.logic)}。该比率由规则派生，未自动赋予收益预测方向。</p><div class="chart-frame space"><div class="chart-shell" data-chart-fn="series" data-id="annual-ratio" data-height="240"></div></div><div class="row-actions space">${btn('导出此比率证据','audit-export',String(state.evidenceRatio),'secondary','download')}${source('examples/annual_case/audit.json','完整金额与原始坐标')}</div>`,{sub:ratio.category,actions:pill('来源可核对','green')})}
      ${panel('计算所用科目 · 原表坐标',factTable,{sub:'保留每份原报告的表、行、列与原始金额，整理摘录的坐标另列保存'})}</div><div class="stack">${panel('跨报告核对',`${metrics([['公开原报告',String(B.audit.sources.length),'2024 和 2025 财年'],['重复金额一致',B.audit.overlap.filter(x=>x.consistent).length+'/'+B.audit.overlap.length,'同科目、同财年逐项比较'],['去重金额',String(merged.facts.length),'2022–2025 财年'],['可计算比率',String(recordCount),'2022 年部分资产科目缺失']])}<div class="callout info space">2024 年报附注含备考净利润 88,308，合并利润表为 88,136。解析依据为科目组合，避免将不同口径视为同一金额。</div><p class="footnote">两份报告的最终披露口径只用于文档核查。它们没有被用于下方合成行情的训练或历史投资回测。</p>`)}${panel('重叠金额核查',`<div class="table-wrap"><table class="data-table"><thead><tr><th>科目</th><th>年度</th><th class="right">共同金额</th><th>一致</th></tr></thead><tbody>${B.audit.overlap.map(x=>`<tr><td>${esc(x.field)}</td><td>${x.year}</td><td class="right">${fmt(x.observations[0].value,0)}</td><td>${pill(x.consistent?'一致':'需复核',x.consistent?'green':'amber')}</td></tr>`).join('')}</tbody></table></div>`)}</div></div>`;
  }

  function definitions(){
    const pdf=B.pdf,doc=pdf.source_documents[0];
    return projectHead('研报定义与逐字证据','中信期货《多空拥挤度指标用于国债期货择时》，2022-12-30，15 页文字层。')+
      `<div class="layout-two"><div class="stack">${pdf.extractions.map((r,i)=>{
        const saved=state.evidenceLibrary.some(x=>x.name===r.name&&x.source_sha256===doc.source_sha256);
        return panel(r.name,`<div class="tags">${pill(r.category,'blue')}${pill('PDF 第 '+r.evidence.page+' 页','outline')}${pill('公式待人工确认','amber')}</div><blockquote class="evidence-quote">${esc(r.evidence.quote)}</blockquote><p class="fine">${esc(r.category_basis?.explanation||r.logic||'按原文定义定位。')}</p><code class="formula-chip space">expression = null</code><p class="footnote">文字层中的分数排版已断裂，归档没有自动补全可执行公式。对应策略页的公式属于另外的人工方法示例。</p><div class="row-actions space">${btn(saved?'已存入证据库':'保存证据卡','evidence-save',String(i),saved?'tint':'secondary',saved?'check':'plus')}${btn('导出来源 JSON','definition-export',String(i),'secondary','download')}${source('examples/extraction_benchmark/real_pdf/benchmark.json','核查原始定位记录')}</div>`,{sub:'先记录原文，再确认公式。'});
      }).join('')}</div><div class="stack">${panel('抽取覆盖与缺失',`${metrics([['人工参考项',String(pdf.references.length),'参考集也需人工复核'],['规则命中',String(pdf.extractions.length),'3 / 5 项'],['定位证据',String(pdf.extractions.filter(r=>r.evidence?.page).length),'逐项有页码'],['当前证据库',String(state.evidenceLibrary.length),'当前浏览器保存']])}<p class="fine space">未命中的“套保性多空拥挤度”和“加权多空拥挤度”保留在参考集。命中率只描述这个单文档案例。</p><div class="space mono fine">原文件 SHA-256<br>${esc(doc.source_sha256)}</div><div class="row-actions space">${route('lab','进入文档提取与复核','code')}${source('docs/抽取评测设计.md','抽取评测设计')}</div>`,{actions:pill('未重建破碎公式','amber')})}${panel('证据和策略的关系',`<p class="fine">研报因子卡证明定义可以回溯到原文。策略观察页还需要主力合约、会员成交与持仓、换月规则和费用。页码命中不能替代真实持仓序列。</p><div class="space">${btn('查看拥挤度方法演示','study','crowd','secondary','chart')}</div>`)}</div></div>`;
  }

  function experiment(){
    const rep=A.experiment,run=rep.runs[state.evidenceBatch]||rep.runs[0],factors=run.factors;
    return projectHead('固定规则的跨批复验','7 项经济候选，20 批新种子，每批 1,999 次共享资产序列置换。完整保留未通过的结果。')+
      `${metrics([['原始随机种子',String(rep.original_seed),'原单批与复验段分别保留'],['复验批次',String(rep.replication_seeds.length),'100–119 新随机种子'],['每批置换数',integer(rep.permutations_per_panel),'同一轮候选共享资产置换'],['联合参照通过',String(rep.groups.reduce((n,g)=>n+g.exceeds_joint_null,0)),'p≤0.05 的新增候选批次数']])}<div class="layout-two space"><div class="stack">${panel('选择一批查看全部候选',`${tabs(rep.runs.map((r,i)=>[String(i),'种子 '+r.seed]),String(state.evidenceBatch),'audit-batch',{compact:true,label:'复验种子'})}<div class="table-wrap space"><table class="data-table"><thead><tr><th>经济候选</th><th class="right">验证 IC</th><th class="right">测试 IC</th><th class="right">ICIR</th><th>原阈值</th><th class="right">单项 p</th><th class="right">联合 p</th></tr></thead><tbody>${factors.map(f=>`<tr><td><strong>${esc(f.name)}</strong><br><span class="stock-code">${esc(f.expression)}</span></td><td class="right">${fmt(f.validation_ic,4)}</td><td class="right">${fmt(f.test_ic,4)}</td><td class="right">${fmt(f.test_icir,4)}</td><td>${pill(f.status==='valid'?'本批通过':'本批未通过',f.status==='valid'?'green':'outline')}</td><td class="right">${fmt(f.raw_p,4)}</td><td class="right">${fmt(f.max_p,4)}</td></tr>`).join('')}</tbody></table></div><div class="row-actions space">${btn('导出本批归档','replication-export','','secondary','download')}${source('examples/robustness/replications.json','全部逐批数据')}</div>`,{sub:`当前种子 ${run.seed} · 24 个合成资产，420 个工作日`})}
      ${panel('跨 20 批汇总',`<div class="table-wrap"><table class="data-table"><thead><tr><th>候选</th><th class="right">平均测试 IC</th><th class="right">原阈值通过</th><th class="right">联合 p≤0.05</th></tr></thead><tbody>${rep.groups.map(g=>`<tr><td>${esc(g.name)}</td><td class="right">${fmt(g.mean_test_ic,4)}</td><td class="right">${g.passes}/${g.panels}</td><td class="right">${g.exceeds_joint_null}/${g.panels}</td></tr>`).join('')}</tbody></table></div>`)}</div><div class="stack">${panel('如何解读结果',`<div class="callout info">二十日动量仅 4/20 批通过原阈值。联合置换参照不支持归档候选具有稳定的预测能力。</div><p class="fine space">资产共享生成机制、波动与暴露不同，严格可交换性未被证明。这里是观察原始结果后追加的探索性诊断，不宣称精确控制家族错误率。</p><div class="space">${source('examples/robustness/README.md','检验设计、零假设及边界')}</div>`)}${panel('固定计算口径',`${C.list([['数据类型',rep.evidence_mode],['行情行数',integer(run.counts.market_rows)],['财务发布',integer(run.counts.financial_rows)],['预测期','后续 5 个资产观察期'],['时间切分','60% / 20% / 20%'],['跨界标签','训练、验证、测试分别剔除']])}`)}${panel('原始阈值与证据',`<p class="fine">原单批统计规则通过和跨样本稳定有效是不同的结论。单批状态不因新的置换检验而回写，从而能复核每次研究时的判断依据。</p>${source('examples/classified_demo/result.json','原单批完整候选及状态')}`)}</div></div>`;
  }

  function forecast(){
    const sample=state.evidenceModelSample,summary=A.forecast.summary[sample],models=summary.models,labels={zero:'零收益基线',ridge:'岭回归',tree:'直方图提升树',mlp:'双隐藏层 MLP'};
    return projectHead('多模型训练与留出对照','七个固定因子，20 对合成面板，三种 MLP 初始化，所有初始权重与负结果完整归档。')+
      `<div class="layout-two"><div class="stack">${panel('未参与拟合的样本对照',`${tabs([['temporal','按时间留出'],['external','独立生成面板']],sample,'audit-model',{free:true,label:'预测测试样本'})}<div class="table-wrap"><table class="data-table"><thead><tr><th>模型</th><th class="right">RMSE (bp)</th><th class="right">MAE (bp)</th><th class="right">平均 IC</th><th class="right">正 IC 批数</th></tr></thead><tbody>${Object.entries(labels).map(([k,name])=>{const m=models[k];return `<tr><td><strong>${name}</strong></td><td class="right">${fmt(m.rmse.mean*10000,2)}</td><td class="right">${fmt(m.mae.mean*10000,2)}</td><td class="right">${fmt(m.ic.mean,4)}</td><td class="right">${m.ic.positive==null?'不适用':m.ic.positive+'/20'}</td></tr>`;}).join('')}</tbody></table></div><div class="callout info space">两种测试中，平均 RMSE 最低的都是零收益基线。MLP 没有降低误差。独立面板上的平均 IC 转正仍不能替代预测误差和基线比较。</div><div class="row-actions space">${btn('查看完整训练回放','audit-archive','forecast','secondary','play')}${source('examples/forecast/study.json','全部曲线、选参与指标')}${source('examples/forecast/metrics.csv','逐批指标 CSV')}</div>`,{sub:'原有预测实验直接读取，未因界面整合重新选模型或改阈值'})}
      ${panel('固定的七项输入',`<div class="factor-list">${Object.entries(A.forecast.protocol.features).map(([name,expression])=>`<div class="factor-item"><div class="factor-item-head"><strong>${esc(name)}</strong>${pill('固定协议','outline')}</div><code class="formula-chip space">${esc(expression)}</code></div>`).join('')}</div>`)}</div><div class="stack">${panel('模型与样本边界',`${C.list([['MLP 结构','7 → 64 → 32 → 1'],['独立批数',String(A.forecast.runs.length)],['每批初始化',A.forecast.protocol.initializations.join('、')],['标签','未来 5 个观察期收益'],['选参标准','验证集最小 RMSE'],['证据模式',A.forecast.evidence_mode]])}<p class="footnote">公司年报和中文研报用于文档核查，不是此模拟面板的训练样本。仅在训练集拟合标准化参数，选参不看测试集。</p>`)}${panel('权重和预测可复算',`<div class="stack">${source('examples/forecast/weights.npz','60 组归档权重')}${source('examples/forecast/predictions.csv.gz','75,840 条预测与标签')}${source('docs/财务输入消融设计.md','财务因子输入消融')}${source('docs/收益预测实验设计.md','固定训练协议')}</div><p class="footnote">展示页读取归档，不在访问时重训。新数据训练请打开本机文档工作台。</p>`)}</div></div>`;
  }

  function lab(){
    if(local)return projectHead('文档提取、人工复核与时点验证','复用原项目的 Python 引擎，在当前工作台内上传报告、核对证据、配置策略和运行研究。')+
      `<div class="callout info space">原引擎保留自身的数据契约。财报比率不自动填入历史行情，公式来源、可用时点和跨界标签仍需逐项复核。</div><div class="row-actions space">${btn('读取最近研究记录','lab-refresh','','secondary','retry')}<a class="button secondary" href="/index.html" target="_blank" rel="noopener">${icon('link')}独立打开完整研究工具</a>${route('definitions','返回来源证据','layers')}</div><section class="panel space lab-frame-panel"><iframe class="lab-frame" src="/index.html?embed=1#documents" title="文档提取、候选复核与时点验证工具"></iframe></section>`;
    return projectHead('文档提取与独立复算','公开展示读取已归档证据，本机 Python 服务可上传新文件并运行完整验证流程。')+
      `<div class="layout-two"><div class="stack">${panel('在本机继续研究',`<p>下载仓库后，在项目目录执行。</p><pre class="formula-chip space">python -m pip install -r requirements.txt\npython -m factorlab.service --port 8791</pre><p class="fine space">启动后访问 <code>http://127.0.0.1:8791/workbench.html#lab</code>。支持财报静态 HTML、研报 PDF / Word / 文本和行情 / 财务 CSV。</p><div class="row-actions space">${source('docs/实际使用与核查.md','本地运行与数据格式')}${source('README.md','下载与复算说明')}${route('annual','先核对公开财报','file')}</div>`,{sub:'本地工具调用已有 factorlab.service，不会把上传文件发送到 GitHub Pages'})}${panel('文档到验证的现有能力',timeline())}</div><div class="stack">${panel('两个运行版本',`${C.list([['公开展示','已归档财报、研报和实验结果'],['浏览器计算','行情公式、历史利差和 CSV 演示'],['本机服务','新文档上传、人工复核、面板与训练'],['统一入口','同一套导航和来源索引']])}<p class="fine space">GitHub Pages 不能执行 Python。工作台提供本机启动入口和真实产物，不会在公开站点伪造上传成功或后台训练进度。</p>`)}${panel('已保存的原文证据',state.evidenceLibrary.length?`<div class="stack">${state.evidenceLibrary.map(x=>`<div class="factor-item"><strong>${esc(x.name)}</strong><p>PDF 第 ${x.evidence.page} 页 · 公式待复核</p><small class="mono fine">${esc(x.source_sha256)}</small></div>`).join('')}</div>`:`<p class="fine">在“研报定义定位”里保存来源卡片，可以把需要人工复核的研究候选留在当前浏览器。</p>`)}</div></div>`;
  }
  function environment(){
    return projectHead('运行环境与数据契约','财报时点引擎和浏览器行情工具各自保留明确的输入、公式语言与输出范围。')+
      `<div class="grid2">${panel('文档与验证引擎',`${C.list([['实现','Python · factorlab.service'],['公式语言','lag / pct_change / rolling_mean / rank'],['发布时点','published_at ≤ signal timestamp'],['代码检查','规范生成代码与解释器逐值比对'],['持久化','SQLite 与独立运行产物目录'],['当前连接',local?'本机服务':'公开静态版']])}${route('lab','进入文档工作台','code')}`)}${panel('行情与界面工具',`${C.list([['实现','浏览器 JavaScript'],['公式语言','MA / EMA / REF / RSI / CROSS'],['行情日期',D.sources.market.latest],['收益率日期',D.sources.yield.to],['实时行情 / 外部 LLM','未接入'],['同步边界','两个公式契约不自动互相转换']])}${route('formula','打开行情公式','code')}`)}</div><div class="space">${panel('构建与复算',`<pre class="formula-chip">python scripts/build_workbench.py\npython -m unittest discover -s tests -v\nnode --test workbench/tests/engine.test.cjs</pre><p class="fine space">工作台源文件保存在 <code>workbench/src</code>，公开页由相同的源文件和归档构建。界面参考 CowBuddy 介绍资料，自主实现。原实验与代码历史在同一个仓库保留。</p>`)}</div>`;
  }

  register('overview',overview);register('science',science);register('data',data);register('annual',annual);register('definitions',definitions);
  register('experiment',experiment);register('forecast',forecast);register('lab',lab);register('python',environment);
  const nativeScreen=C.renderResearch;
  C.renderResearch=()=>projectHead('研报方法与历史观察','采用独立的历史数据与方法演示，原始文档证据和跨批统计结果可从研究导航核对。')+
    tabs([['spread','期限利差'],['crowd','期货拥挤度'],['attrib','国开利差归因'],['context','情景因子']],state.study,'study',{free:true,label:'研报研究方法'})+nativeScreen();
  action('audit-ratio',v=>{state.evidenceRatio=E.integer(v,'比率索引',0,B.audit.merged.ratios.length-1);C.draw();});
  action('audit-year',v=>{E.check(B.audit.merged.years.includes(Number(v)),'未知财报年度');state.evidenceYear=Number(v);C.draw();});
  action('audit-batch',v=>{state.evidenceBatch=E.integer(v,'复验批次',0,A.experiment.runs.length-1);C.draw();});
  action('audit-model',v=>{E.check(['temporal','external'].includes(v),'未知模型样本');state.evidenceModelSample=v;C.draw();});
  action('raw-data-export',()=>{const ledger=B.audit.sources.flatMap(s=>s.statements.facts.map(f=>({...f,report:s.year,source_url:s.url,source_sha256:s.sha256})));download('factorlab-financial-facts.json',JSON.stringify({unit:B.audit.unit,records:ledger,ratios:B.audit.merged.ratios,overlap:B.audit.overlap},null,2),'application/json');});
  action('audit-export',v=>{const r=B.audit.merged.ratios[Number(v)];C.download('factorlab-ratio-evidence.json',JSON.stringify({ratio:r,original_sources:B.audit.sources.map(x=>({year:x.year,url:x.url,sha256:x.sha256})),note:'年度文档描述值，未用于证券收益回测。'},null,2),'application/json');});
  action('definition-export',v=>{const r=B.pdf.extractions[Number(v)];C.download('factorlab-definition-evidence.json',JSON.stringify({...r,source:B.pdf.source_documents[0],expression:null},null,2),'application/json');});
  action('evidence-save',v=>{const r=B.pdf.extractions[Number(v)];if(!r)return;const card={...r,source_sha256:B.pdf.source_documents[0].source_sha256,expression:null};if(!state.evidenceLibrary.some(x=>x.name===r.name&&x.source_sha256===card.source_sha256)){state.evidenceLibrary.push(card);C.persist('evidence-library',state.evidenceLibrary);}C.draw();C.toast('逐字证据与来源摘要已存入当前浏览器。');});
  action('replication-export',()=>{C.download('factorlab-replication-'+A.experiment.runs[state.evidenceBatch].seed+'.json',JSON.stringify({evidence_mode:'synthetic',policy:A.experiment.policy,permutations:A.experiment.permutations_per_panel,run:A.experiment.runs[state.evidenceBatch]},null,2),'application/json');});
  action('audit-archive',v=>{C.dialog('完整归档与训练曲线',`<p class="fine">保留原有交互展示、训练曲线和全部逐批指标。</p><div class="row-actions space"><a class="button primary" href="${esc(env.evidenceUrl+'#'+v)}" target="_blank" rel="noopener">打开完整研究归档 ${icon('link')}</a>${source('examples/forecast/README.md','复算说明')}</div>`);});
  action('lab-refresh',async()=>{E.check(local,'请先启动本机研究服务');const response=await fetch('/api/state');if(!response.ok)throw new Error('本机研究服务未返回工作区状态');const result=await response.json();state.validationWorkspace=result;C.toast(`本机研究记录：${result.documents.length} 份文档、${result.reviews.length} 份复核稿、${result.jobs.length} 次任务。`);});
  document.addEventListener('change',event=>{if(!event.target.dataset.ledgerFilter)return;const filters=Object.fromEntries([...document.querySelectorAll('[data-ledger-filter]')].map(x=>[x.dataset.ledgerFilter,x.value]));document.querySelectorAll('#raw-facts-table tbody tr').forEach(row=>{const cells=row.children;const match=(!filters.year||cells[1].textContent===filters.year)&&(!filters.field||cells[2].querySelector('strong')?.textContent===filters.field);row.hidden=!match;});});
  C.integration={mode:env.mode,archive:A,evidence:B,recordCount};
})(globalThis);
