(function(root){
  'use strict';
  const C=root.CB,{E,D,state,$,$$,esc,icon,btn,iconButton,pill,panel,pageHead,tabs,metrics,fmt,plain,signed,pct,cls,dateText,quoteCode,currentPool,quoteList,getStock,allFormulas,empty,download,csvFile,markdown,archive,toast,register,action,form}=C;
  function fullFormulas(){return allFormulas();}
  function formulaById(id){return fullFormulas().find(f=>f.id===id)||null;}
  function formulaWorkspace(){
    const visible=fullFormulas().filter(f=>state.formula.systemFilter==='all'||(state.formula.systemFilter==='user'?!f.system:f.type===state.formula.systemFilter)).filter(f=>!state.formula.search||`${f.name} ${f.code} ${f.description}`.toLowerCase().includes(state.formula.search.toLowerCase()));
    const stock=getStock(),bars=stock?.day||[],existing=state.formula.result;
    const typePill=state.formula.type||'主图';
    const results=existing?.data||[];
    const recent=results.slice(-160);
    const run=()=>{
      const r=state.formula.result;
      if(!r)return empty('运行公式查看实际结果','只解析白名单算子；所有曲线对应当前历史 K 线。','code');
      const tail=r.data.slice(-7);
      const table=`<div class="table-wrap space"><table class="data-table"><thead><tr><th>日期</th><th class="right">${esc(state.formula.name||'指标')}</th><th>预览</th></tr></thead><tbody>${tail.map((v,i)=>`<tr><td>${dateText(r.bars[r.bars.length-tail.length+i].date)}</td><td class="right mono">${E.num(v)?fmt(v,4):'—'}</td><td>${E.num(v)?v!==0?pill('有效','green'):pill('0','outline'):pill('窗口缺值','outline')}</td></tr>`).join('')}</tbody></table></div>`;
      return `${metrics([['有效最后值',E.num(r.value)?fmt(r.value,5):'—','日收盘后数据'],['公式状态','无执行外部代码','受限解析器'],['历史观测',String(r.bars.length),'包含前期预热窗口'],['股票标的',stock?.name||'—',quoteCode(stock)]])}${table}${r.error?`<div class="callout error space">${esc(r.error)}</div>`:`<div class="callout info space">${esc(state.formula.code)}  ·  结果采用最近 ${r.bars.length} 条本地${D.periodLabels[state.chartPeriod]||'日线'}观测计算。</div>`}`;
    };
    return pageHead('RESEARCH · FORMULA IDE','公式 IDE','受限指标语言 · 白名单计算 · 预览、解释、语法检查、历史保存和选股复用',`${btn('导入股票行情','import','stock','secondary','upload')}${btn('打开选股','go','screen','primary','filter')}`)+
      `<div class="editor-layout"><div class="stack">${panel('公式库',`<div class="stack"><input id="formula-search" class="field full" type="search" placeholder="按名称或代码搜索" value="${esc(state.formula.search)}">${tabs([['all','系统与用户'],['user','我的公式'],['主图','主图'],['副图','副图'],['选股','选股']],state.formula.systemFilter,'formula-filter',{compact:true,label:'公式分类'})}<div class="library-list">${visible.map(f=>`<button type="button" class="library-item ${f.id===state.formula.id?'active':''}" data-action="formula-select" data-value="${esc(f.id)}"><span>${icon('code')} ${esc(f.name)}</span>${pill(f.system?'内置':'用户',f.system?'blue':'green')}</button>`).join('')||empty('没有匹配公式','可以修改搜索词或检查分类。','search')}</div></div>`,{sub:`${visible.length} 条可用公式`,actions:btn('新建','formula-new','','secondary','plus')})}</div>
      ${panel('安全公式编辑器',`<form data-form="formula" class="stack"><div class="form-grid compact">${C.label('公式名称','formula-name',C.field('name','formula-name',state.formula.name,'maxlength="48" required'))}${C.label('用途分类','formula-type',C.select('type','formula-type',[['主图','主图'],['副图','副图'],['选股','选股']],typePill))}</div><label><span class="group-label">公式正文</span><textarea class="field editor-code" name="code" id="formula-code" maxlength="800" spellcheck="false" autocomplete="off" autocapitalize="off" aria-describedby="formula-help">${esc(state.formula.code)}</textarea></label><div class="row-actions">${btn('本地 AI 解释','formula-explain','','secondary','spark')}<button class="button secondary" type="submit" name="operation" value="validate">${icon('check')}验证与试跑</button><button class="button primary" type="submit" name="operation" value="save">${icon('save')}保存到我的公式</button></div></form><p class="fine" id="formula-help">禁止网络、全局对象、循环、属性访问和未来数据。公式长度 800 字。REF 仅支持过去数据。无效数值以空值保留。</p>${panel('预览结果',`<div id="formula-result">${run()}</div>`,{sub:existing?`${esc(state.formula.code)} · 更新于 ${esc(state.formulaRunAt||'本次工作区')}`:'单击验证后显示实际指标',className:'space'})}`,{sub:'MA / EMA / HHV / LLV / RSI / ROC / REF / CROSS / MACD',actions:pill('安全解析','green')})}
      <div class="stack editor-assist">${panel('公式说明',`<ul class="mini-guide"><li>字段 <code>OPEN</code>、<code>HIGH</code>、<code>LOW</code>、<code>CLOSE</code>、<code>VOL</code></li><li>算子 <code>MA(CLOSE, 20)</code>、<code>REF(CLOSE, 1)</code></li><li>公式 <code>CLOSE > MA(CLOSE, 20)</code></li><li>交易信号用 <code>AND</code> 与比较符</li><li>分母为 0 与预热期保持缺值</li></ul>`,{actions:iconButton('了解公式语法','formula-help-open','info')})}${panel('AI 生成指标',`<form data-form="formula-prompt" class="stack"><label><span class="group-label">用一句话描述</span><textarea class="field full" name="prompt" maxlength="200" placeholder="例如收盘高于近 20 日均线并连续上涨"></textarea></label><button type="submit" class="button secondary">${icon('spark')}安全生成公式</button></form><p class="fine space">仅由内置公式模板生成，不连接在线模型。自然语言推断不替代逻辑校验。</p>`)}${panel('当前股票数据',`${C.list([['标的',esc(stock?.name||'—')],['首条日线',dateText(bars[0]?.date)],['末条日线',dateText(bars.at(-1)?.date)],['历史样本数',String(bars.length)],['前视保护','禁止未来 REF']])}${btn('看行情','go','candles','secondary','candles')}`)}</div></div>`;
  }
  register('formula',formulaWorkspace);
  const modeByKey={strategy:'strategy',cards:'cards',conditions:'conditions',formula:'formula',pattern:'pattern',workflow:'workflow'};
  function screenView(){
    if(state.screenMode==='research')return C.renderResearch();
    const formulas=fullFormulas().filter(f=>f.type==='选股');const selected=formulaById(state.screenFormula)||formulas[0]||D.formulas.find(x=>x.type==='选股');
    state.screenCode=state.screenCode||selected.code;
    const view=state.screenMode;
    if(view==='strategy'){
      const content=panel('股票策略组合',`<form data-form="strategy" class="stack"><div class="form-grid compact">${C.label('信号公式','strategy-formula',C.select('formula','strategy-formula',formulas.map(x=>[x.id,x.name]),state.screenFormula))}${C.label('股票范围','strategy-scope',C.select('group','strategy-scope',[['all','沪深 A 股、创业板和科创板'],['ETF','ETF'],['沪深A股','沪深 A 股'],['创业板','创业板'],['科创板','科创板']],state.screenGroup||'all'))}${C.label('成本模型 (bp)','strategy-cost',C.field('cost','strategy-cost',state.strategyCost??10,'type="number" min="0" max="100"'))}${C.label('样本内比例','strategy-ratio',C.select('ratio','strategy-ratio',[['0.65','65% / 35%'],['0.7','70% / 30%'],['0.8','80% / 20%']],String(state.strategyRatio??.7)))}</div><div class="formula-chip">${esc(selected.code)}</div><div class="callout warn">按 t−1 收盘信号在 t 日开盘进场，当日开盘至下一观测日开盘持有。每天等权重重配。不含股息、精确交易限制、精确买卖佣金或真实历史成分。</div><button type="submit" class="button primary">${icon('play')}运行策略 / 留出段测试</button></form>`,{sub:'策略信号有清楚的日期滞后与成本估计'});
      const rest=state.screenResult?screenResultPanel():panel('可复用安全策略',formulas.map(f=>`<article class="factor-item"><div class="factor-item-head"><h3>${esc(f.name)}</h3>${btn('设为当前策略','formula-select',f.id,'secondary','check')}</div><code class="formula-chip space">${esc(f.code)}</code><p>${esc(f.description)}</p></article>`).join(''),{sub:'内置白名单公式与用户的独立公式'});
      return `<div class="layout-two"><div class="stack">${content}${rest}</div><div class="stack">${panel('模型解释',`<div class="callout info">公式在历史样本上滚动验证。此处不接订单、不调用 AI 生成交易、不运行任何自动定时任务。</div>`)}</div></div>`;
    }
    if(view==='cards')return panel('策略信号卡',`<div class="grid3">${D.cards.filter(c=>c.report==='spread'||c.report==='context').map(c=>`<button type="button" class="preset-tile" data-action="screen-study" data-value="${esc(c.report)}"><div class="report-tile-top"><span class="cover-dot ${c.report==='spread'?'':'blue'}">${esc(c.report==='spread'?'曲':'因')}</span><span><strong>${esc(c.title)}</strong><small>${esc(c.type)}</small></span></div><p>${esc(c.meaning)}</p><code class="formula-chip space">${esc(c.formula)}</code><span class="fine">${esc(D.reports.find(x=>x.id===c.report).firm)} · 研报第 ${c.from} 页</span></button>`).join('')}</div>`,{sub:'报告启发的因子概念。只有市场日线的策略需要使用明示的本地公式或导入完整基础字段。'});
    if(view==='conditions')return `<div class="layout-two"><div class="stack">${panel('条件选股',`<form data-form="condition" class="stack"><div class="form-grid compact">${C.label('筛选分组','condition-group',C.select('group','condition-group',[['all','所有可交易类别'],['沪深A股','沪深 A 股'],['创业板','创业板'],['科创板','科创板'],['ETF','ETF']],state.conditionGroup||'all'))}${C.label('满足范围','condition-mode',C.select('logic','condition-mode',[['trend','高于 20 日均线'],['breakout','收盘突破近 20 日最高'],['rsi','RSI 14 低于 40 且收盘回升'],['formula','自定义安全公式']],state.conditionLogic||'trend'))}${C.label('最少成交金额 (万元)','condition-turnover',C.field('turnover','condition-turnover',state.conditionTurnover||0,'type="number" min="0" max="100000000"'))}</div><label><span class="group-label">自定义条件</span><textarea class="field full editor-code" name="code" id="condition-formula">${esc(state.conditionCode||'CLOSE > MA(CLOSE, 20) AND MA(CLOSE, 5) > MA(CLOSE, 20)')}</textarea></label><button class="button primary" type="submit">${icon('filter')}执行条件筛选</button></form>`,{sub:'逐股票按各自有完整数据的最近一笔交易日筛选'})}${state.screenResults?panel('条件筛选结果',equityHits()):''}</div><div class="stack">${panel('筛选口径',`<ul class="mini-guide"><li>现有历史样本终日一致性逐标的比较</li><li>低于预热周期的窗口值不通过</li><li>收盘信号不能推断同收盘成交</li><li>换手额条件使用收盘乘原始成交量</li><li>输出历史观察，不构成交易操作</li></ul>`)}</div></div>`;
    if(view==='formula')return `<div class="layout-two"><div class="stack">${panel('安全公式筛选',`<form data-form="screen-formula" class="stack">${C.label('选股公式','screen-formula-select',C.select('formula','screen-formula-select',formulas.map(x=>[x.id,x.name]),state.screenFormula))}<div class="formula-chip">${esc(selected.code)}</div>${C.label('筛选范围','screen-stock-group',C.select('group','screen-stock-group',[['all','所有股票 / ETF'],['沪深A股','沪深 A 股'],['创业板','创业板'],['科创板','科创板'],['ETF','ETF']],state.screenGroup||'all'))}<button type="submit" class="button primary">${icon('play')}执行公式选股</button></form>`,{actions:btn('编辑','go','formula','secondary','code')})}${state.screenResults?panel('选股结果',equityHits()):''}</div>${panel('每条信号均可复核',`<div class="callout info">信号 = 当前最后完整日线的公式结果。不同股票均要求最近一个日期有效。温热期、零成交和错误公式不自动补值。</div>`)}</div>`;
    if(view==='pattern')return patternPage();
    return workflowPage();
  }
  function equityHits(){
    const matches=state.screenResults?.hits||[];if(!matches.length)return empty('暂时没有匹配项','可以检查样本期、策略条件或股票 CSV 列名。','search');
    return `<div class="table-wrap"><table class="data-table"><thead><tr><th>标的</th><th>分组</th><th>行业</th><th class="right">观察日</th><th class="right">收盘</th><th class="right">涨幅</th><th class="right">条件值</th></tr></thead><tbody>${matches.map(s=>`<tr data-click data-action="open-stock" data-value="${esc(s.symbol)}"><td><strong>${esc(s.name)}</strong><br><span class="stock-code">${esc(s.symbol)}</span></td><td>${esc(s.group)}</td><td>${esc(s.sector)}</td><td class="right">${dateText(s.bar.date)}</td><td class="right">${fmt(s.bar.close)}</td><td class="right ${cls(s.change)}">${pct(s.change)}</td><td class="right mono">${fmt(s.value,4)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function screenResultPanel(){
    const b=state.screenResult;const train=b.train,test=b.test;
    return panel(state.screenMode==='strategy'?'真实时间戳回测观察':'公式回测观察',`${metrics([['留出段总回报',pct(test.total*100),'从留出起点净值到终点',cls(test.total)],['留出最大回撤',pct(-test.drawdown*100),'逐观测日从峰值计'],['训练段回报',pct(train.total*100),`${b.trainCount} 条持仓回报`,cls(train.total)],['测试区间',`${dateText(test.rows[0]?.date)}–${dateText(test.rows.at(-1)?.end)}`,`目标标的 ${test.universe} 只`]])}<div class="chart-frame space"><div class="chart-shell" data-chart-fn="series" data-id="screen-equity" data-height="226"></div></div><div class="chart-caption"><span>信号延迟至下一观测开盘交易 · 组合收益扣换手成本</span></div><div class="row-actions space"><button class="button secondary" type="button" data-action="equity-export">${icon('download')}导出逐日回测</button><button class="button secondary" type="button" data-action="equity-report">${icon('file')}归档结果</button></div><p class="footnote">前视控制来自程序行为检查。在 t−1 收盘后才形成持仓，在 t 日开盘成交，收益从 t 日开盘开始计入。上段用于展示，不构成未来回报保证。</p>`,{sub:`所有股票目前仅为 20 只代表性样本 · 观测不全，${b.cost} bp / 单位换手成本`});
  }
  function patternPage(){
    const s=getStock(),bars=s?.day||[],n=Number(state.patternLength||15),ref=bars.slice(-n).map(x=>x.close);
    const choices=currentPool().filter(x=>['沪深A股','创业板','科创板'].includes(x.group)).map(x=>[x.symbol,x.name+' · '+x.symbol]);
    const controls=`<div class="callout warn">使用标准化欧氏距离比较已有历史片段，不推断新闻、基本面、走势方向或未来胜率。</div><form data-form="pattern" class="stack space"><div class="form-grid compact">${C.label('参考标的','pattern-stock',C.select('symbol','pattern-stock',choices,s.symbol))}${C.label('形态长度','pattern-length',C.select('length','pattern-length',[['5','5 日'],['10','10 日'],['15','15 日'],['20','20 日'],['30','30 日']],String(state.patternLength||15)))}${C.label('匹配类别','pattern-group',C.select('group','pattern-group',[['equities','股票'],['all','股票与 ETF']],state.patternGroup||'equities'))}</div><div class="row-actions"><button type="submit" class="button primary">${icon('search')}搜索历史片段</button><span class="fine">排除最后一个参考窗口，避免自我匹配</span></div></form><div class="space">${state.patternResult?.length?`找到 ${state.patternResult.length} 个候选片段。`: `参考 ${esc(s?.name||'')} · 近 ${n} 个历史日线收盘`}</div>`;
    const matchPanel=panel('历史形态相似度',controls,{sub:'本地价格标准化搜索 · 不代表走势预测'});
    const result=state.patternResult?patternResults():'';
    const meaning=panel('匹配距离说明',`<div class="stack"><code class="formula-chip">sqrt(mean((z(pattern) − z(history))²))</code><div class="callout info">数字越小，片段相似度越高。每段先减去本身均值，再按自身标准差缩放，保留线形走势。</div><p class="fine">样本限制包含历史成分缺失、复权未核验以及停牌和流动性过滤数据不可用。</p></div>`);
    return `<div class="layout-two"><div class="stack">${matchPanel}${result}</div>${meaning}</div>`;
  }
  function patternResults(){
    const matches=state.patternResult||[];return panel('相似片段（按距离升序）',matches.length?`<div class="stack">${matches.map((r,i)=>`<button class="shape-tile report-tile" type="button" data-action="shape-open" data-value="${esc(r.symbol)}"><span><span class="cover-dot blue">${i+1}</span><span style="min-width:0"><strong>${esc(r.name)} · ${esc(r.symbol)}</strong><small>${dateText(r.start)} – ${dateText(r.date)} · 欧氏距离 ${fmt(r.distance,4)}</small></span></span>${sparkline(r.values,true)}</button>`).join('')}</div><div class="callout warn space">相似波动是形状比较，不是基本面相似度；测试依赖有限历史行情快照。</div>`:empty('没有可比较的历史片段'));
  }
  function workflowPage(){
    const items=state.workflowDraft||D.workflowSteps.map(x=>x.id);const steps=D.workflowSteps.filter(x=>items.includes(x.id));
    return `<div class="layout-two"><div class="stack">${panel('可视化选股工作流',`<form data-form="workflow" class="stack"><ol class="pipeline">${steps.map((v,i)=>`<li><span class="step-no">${i+1}</span><span><strong>${esc(v.name)}</strong><br><small>${esc(v.desc)}</small></span>${iconButton('移除节点','workflow-delete','x',v.id,'small')}</li>`).join('')||'<li>至少添加一个步骤。</li>'}</ol><div class="form-grid">${C.label('添加节点','workflow-node',C.select('node','workflow-node',D.workflowSteps.filter(x=>!items.includes(x.id)).map(x=>[x.id,x.name]),D.workflowSteps.find(x=>!items.includes(x.id))?.id||''))}<div class="row-actions"><button class="button secondary" type="button" data-action="workflow-add">${icon('plus')}添加节点</button><button class="button primary" type="submit">${icon('play')}顺序执行演示</button></div></div></form>`,{sub:'本地顺序执行 · 组件只有明确的演示功能'})}${state.workflowOutput?panel('本地运行轨迹',`<div class="stack">${state.workflowOutput.map((r,i)=>`<div class="activity-item"><span class="step-no">${i+1}</span><span><strong>${esc(r.title)}</strong><br>${esc(r.result)}</span></div>`).join('')}</div><div class="callout warn space">这个流程只在当前页面同步运行，不支持后台执行、定时任务、机器人智能决策或在线市场数据。</div>`):''}</div>${panel('相关报告',`${D.cards.filter(c=>['spread','context'].includes(c.report)).slice(0,5).map(c=>`<button class="quick-link" data-action="study" data-value="${c.report}" type="button"><span>${icon('layers')}</span><span><strong>${esc(c.title)}</strong><small>${reportBy(c.report)}</small></span>${icon('right')}</button>`).join('')}`)}</div>`;
  }
  function reportBy(id){const x=D.reports.find(r=>r.id===id);return x?`${x.firm} · 第 ${D.cards.find(c=>c.report===id)?.from} 页`:id;}
  register('screen',screenView);

  action('formula-filter',v=>{state.formula.systemFilter=v;C.draw();});
  action('formula-select',v=>{const f=formulaById(v);if(!f)return;state.formula={id:f.id,name:f.name,code:f.code,type:f.type,search:state.formula.search,systemFilter:state.formula.systemFilter,prompt:state.formula.prompt,result:null};C.draw();});
  action('formula-new',()=>{state.formula={id:'',name:'我的新公式',code:'CLOSE > MA(CLOSE, 20)',type:'选股',search:state.formula.search,systemFilter:'user',prompt:'',result:null};C.draw();$('#formula-name')?.focus();});
  action('formula-explain',()=>{const code=$('#formula-code')?.value??state.formula.code;let ast;try{ast=E.compileFormula(code);state.formula.code=code;state.formula.result={ast,data:E.runFormula(ast,getStock().day),bars:getStock().day,value:E.runFormula(ast,getStock().day).at(-1)};C.draw();toast('已安全解析公式；下方显示选定股票的实际历史值。');}catch(e){C.toast(e.message,'error');}});
  action('formula-help-open',()=>C.dialog('公式语法与安全边界',`<ul class="mini-guide"><li>算术 <code>+ − × ÷</code></li><li>比较 <code>&lt; &gt; &lt;= &gt;= == !=</code></li><li>逻辑 <code>AND</code>、<code>OR</code></li><li>函数 <code>MA(x,n)</code>、<code>EMA(x,n)</code>、<code>REF(x,n)</code>、<code>RSI(x,n)</code>、<code>ROC(x,n)</code>、<code>HHV(x,n)</code>、<code>LLV(x,n)</code>、<code>CROSS(x,y)</code>、<code>MACD(x)</code></li><li>所有因子只向过去和当前日期读取。REF 的第二个参数要求非负整数。</li><li>不调用任意脚本、网络或系统。</li></ul>`));
  action('screen-tab',v=>{state.screenMode=v;state.screenResults=null;C.draw();});
  action('screen-study',v=>C.changeStudy(v));
  action('screen-export',()=>exportScreen());
  action('screen-run',()=>runScreen());
  action('pattern-reset',()=>{state.patternResult=null;state.patternLength=15;C.draw();});
  action('shape-open',v=>C.showStock(v,'candles'));
  action('workflow-add',()=>{const v=$('#workflow-node')?.value;if(!v)return;state.workflowDraft=state.workflowDraft||D.workflowSteps.map(x=>x.id);state.workflowDraft.push(v);C.draw();});
  action('workflow-delete',v=>{state.workflowDraft=(state.workflowDraft||D.workflowSteps.map(x=>x.id)).filter(x=>x!==v);C.draw();});
  form('formula',(f,event)=>{
    const data=new FormData(f);if(event?.submitter?.name)data.set(event.submitter.name,event.submitter.value);
    const op=data.get('operation')||'validate',name=String(data.get('name')||'我的公式').trim().slice(0,48),code=String(data.get('code')||'');
    const ast=E.compileFormula(code),stock=getStock();E.check(stock?.day.length,'没有可用 K 线');
    const values=E.runFormula(ast,stock.day),latest=values.at(-1);state.formula={...state.formula,name,code,type:data.get('type'),result:{ast,data:values,bars:stock.day,value:latest}};state.formulaRunAt=dateText(stock.day.at(-1).date);
    if(op==='save'){
      const id=state.formula.id&&!formulaById(state.formula.id)?.system?state.formula.id:`u-${Date.now().toString(36)}`;
      state.customFormulas=[...state.customFormulas.filter(x=>x.id!==id),{id,name,code,type:state.formula.type,description:'用户本地公式 · 经安全解析',system:false}];state.formula.id=id;C.persist('formulas',state.customFormulas);toast('公式已保存到本地公式库');
    }else toast(`语法验证通过 · 当前股票 ${stock.name} · 最新结果 ${E.num(latest)?C.fmt(latest,4):'窗口不足'}`);
    C.draw();
  });
  form('formula-prompt',f=>{
    const prompt=String(new FormData(f).get('prompt')||'').trim();E.check(prompt,'请描述需要的指标条件');
    const pool=[[/RSI|超卖|弱势|相对强弱/i,'rsi14'],[/动量|涨幅/i,'moment'],[/放量|突破/i,'vol'],[/均线|趋势|站上/i,'trend']];
    const chosen=pool.find(([re])=>re.test(prompt))?.[1]||'trend',v=formulaById(chosen);state.formula={...state.formula,id:v.id,name:v.name,code:v.code,type:v.type,prompt,result:null};C.draw();toast('已按可用模板生成草稿。AI 连网模型未启用。');
  });
  form('strategy',f=>{
    const formData=new FormData(f),id=formData.get('formula'),formula=formulaById(id),group=formData.get('group'),ratio=Number(formData.get('ratio')),cost=Number(formData.get('cost'));
    E.check(formula,'找不到安全选股公式');E.check(cost>=0&&cost<=100,'每次成交成本需为 0–100 bp');
    const pool=currentPool().filter(s=>['沪深A股','创业板','科创板','ETF'].includes(s.group)&&(!group||group==='all'||s.group===group));
    const back=E.testEquity(pool,formula.code,{cost});const split=Math.floor(back.rows.length*ratio);
    E.check(split>=10&&back.rows.length-split>=4,'训练段或留出段观测不足');
    const train={rows:back.rows.slice(0,split),total:back.rows[split-1].equity-1,drawdown:maxDrawdown(back.rows.slice(0,split),false)};
    const start=back.rows[split-1].equity,testingRows=back.rows.slice(split).map((r,i)=>({...r,equity:r.equity/start}));
    const test={rows:testingRows,total:testingRows.at(-1).equity-1,drawdown:maxDrawdown(testingRows,true),universe:back.universe};
    state.screenResult={train,test,trainCount:split,totalRows:back.rows.length,cost,formula:formula.name,group};state.lastBacktest=state.screenResult;C.draw();toast(`已完成 ${back.rows.length} 个逐日观察 · 留出段 ${test.rows.length} 条`);
  });
  function maxDrawdown(rows,normalised=true){let peak=normalised?1:rows[0]?.equity??1,max=0;for(const r of rows){peak=Math.max(peak,r.equity);if(peak)max=Math.max(max,1-r.equity/peak);}return max;}
  form('condition',f=>{
    const d=Object.fromEntries(new FormData(f)),mode=d.logic,formula=mode==='trend'?'CLOSE > MA(CLOSE, 20) AND MA(CLOSE, 5) > MA(CLOSE, 20)':mode==='breakout'?'CLOSE > REF(HHV(HIGH, 20), 1)':mode==='rsi'?'RSI(CLOSE, 14) < 40 AND CLOSE > REF(CLOSE, 1)':d.code;
    const pool=currentPool().filter(s=>['沪深A股','创业板','科创板','ETF'].includes(s.group));const items=E.screen(pool,formula,{group:d.group==='all'?undefined:d.group});const min=Number(d.turnover)||0;
    const hits=items.filter(x=>x.bar.close*x.bar.volume>=min*10000);state.screenResults={hits,formula,mode};state.conditionLogic=mode;state.conditionCode=String(d.code||'');state.conditionGroup=d.group;state.conditionTurnover=min;C.draw();toast(`匹配 ${hits.length} 个历史样本标的`);
  });
  form('screen-formula',f=>{
    const d=Object.fromEntries(new FormData(f)),formula=formulaById(d.formula);E.check(formula,'选股公式不存在');
    const hits=E.screen(currentPool().filter(s=>['沪深A股','创业板','科创板','ETF'].includes(s.group)),formula.code,{group:d.group==='all'?undefined:d.group});state.screenResults={hits,formula:formula.code,mode:'公式'};state.screenFormula=formula.id;state.screenGroup=d.group;C.draw();toast(`公式筛选 ${hits.length} 个候选`);
  });
  form('pattern',f=>{
    const d=Object.fromEntries(new FormData(f)),s=currentPool().find(x=>x.symbol===d.symbol);E.check(s,'请选择有效的形态参考标的');
    const n=Number(d.length),pattern=s.day.slice(-n).map(b=>b.close);E.check(pattern.length===n,`参考证券当前只有 ${pattern.length} 个日线观测`);
    const pool=currentPool().filter(x=>x.group!=='指数'&&(d.group==='all'||x.group!=='ETF'));
    state.patternResult=E.findShapes(pool,pattern,s.day.at(-1).date,s.symbol);state.patternLength=n;state.patternGroup=d.group;C.draw();toast(`历史近似匹配 ${state.patternResult.length} 个结果`);
  });
  form('workflow',()=>{
    const ids=state.workflowDraft||D.workflowSteps.map(x=>x.id),out=ids.map(id=>{
      const step=D.workflowSteps.find(x=>x.id===id);let text='';
      if(id==='overview'){const s=getStock(),q=s?.day.at(-1);text=q?`${s.name} ${dateText(q.date)} 收盘 ${fmt(q.close)}；代表性历史池 ${currentPool().length} 个标的。`:'当前没有可用 K 线。';}
      if(id==='spread'){const y=(state.imported.yield?.rows||D.yields).at(-1);text=y?`${dateText(y.date)} 3Y−1Y ${fmt((y.y3-y.y1)*100)} bp。日线历史，不代表实时行情。`:'没有可计算期限收益率。';}
      if(id==='factor')text=`${D.cards.length} 张研报因子卡可供对照，缺少关键原始数据的项目需单独导入。`;
      if(id==='screen'){const hit=E.screen(currentPool(),'CLOSE > MA(CLOSE, 20) AND CLOSE > MA(CLOSE, 5)').length;text=`收盘高于 5 日及 20 日均线的代表性标的 ${hit} 个。`}
      return {title:step.name,result:text};
    });state.workflowOutput=out;C.draw();toast(`本地流程按 ${out.length} 个顺序节点完成`);
  });
  function exportScreen(){
    const b=state.screenResult;E.check(b,'还没有要导出的回测');csvFile('cowbuddy-equity-backtest.csv',[['日期','结束观察','归一化净值','持仓数量','换手率','单日收益'],...[...b.train.rows,...b.test.rows].map(x=>[x.date,x.end,x.equity,x.count,x.turnover,x.daily])]);
  }
  action('equity-export',exportScreen);
  action('equity-report',()=>{const b=state.screenResult;E.check(b,'还没有要归档的策略回测');const r=archive(`选股策略 · ${b.formula||'策略'}`,`# 股票历史模拟观察\n\n- 信号：${b.formula||'选股公式'}\n- 训练段已实现 ${pct(b.train.total*100)}\n- 留出段净值变化 ${pct(b.test.total*100)}\n- 留出段最大回撤 ${pct(-b.test.drawdown*100)}\n- 费用设定：${b.cost} bp / 换手\n- 数据：${state.imported.stock?.name||'新浪财经有限历史日线样本'}\n- 标的数量：${b.test.universe}\n\n公告：不含完整市场、股息、退市、精确复权和交易规则。结果不是真实投资产品收益。`,{key:'equity'});state.reportId=r.id;toast('已归档研究报告');});
  action('chart-tab',v=>{state.chartsMode=v;C.draw();});
  action('market-group',v=>{state.group=v;C.draw();});
  action('chart-options',()=>{state.chartOptions.ma=!state.chartOptions.ma;C.draw();});
  const oldStart=C.start;
  function stableFormSupport(){return typeof oldStart==='function'}
  C.strategyReady=stableFormSupport();
})(globalThis);
