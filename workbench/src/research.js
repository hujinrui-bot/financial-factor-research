(function(root){
  'use strict';
  const C=root.CB,{E,D,state,$,$$,esc,icon,btn,iconButton,pill,panel,pageHead,tabs,metrics,fmt,plain,signed,pct,cls,dateText,reportSources,currentPool,sourceReport,archive,csvFile,markdown,toast,register,action,form,list}=C;
  C.chartCatalog=new Map();
  const symbols={y03m:'3月',y06m:'6月',y1:'1年',y3:'3年',y5:'5年',y7:'7年',y10:'10年',y30:'30年'};
  const cardTone=id=>({spread:'',context:'blue',attrib:'teal',crowd:'amber'})[id]||'';
  const reportName=id=>D.reports.find(r=>r.id===id)?.firm||'研究';
  function cardsFiltered(){
    const query=(state.factorQuery||'').trim().toLowerCase();return D.cards.filter(c=>{
      const rep=D.reports.find(r=>r.id===c.report);return (!state.focusReport||c.report===state.focusReport)&&(!query||[c.title,c.type,c.formula,c.meaning,c.inputs,rep?.firm,rep?.name].join(' ').toLowerCase().includes(query));
    });
  }
  function reportTiles(){
    const f=(state.factorQuery||'').toLowerCase();return D.reports.filter(r=>!f||`${r.firm} ${r.name} ${r.full} ${r.summary}`.toLowerCase().includes(f)).map(r=>`<button class="report-tile ${r.id===state.focusReport?'active':''}" type="button" data-action="factor-report" data-value="${esc(r.id)}"><span class="report-tile-top"><span class="cover-dot ${cardTone(r.id)}">${esc(r.letter)}</span><span style="min-width:0"><strong>${esc(r.name)}</strong><small>${esc(r.firm)} · ${r.date} · ${r.pages} 页</small></span></span><p>${esc(r.summary)}</p><div class="tags space">${pill(r.category,cardTone(r.id))}${pill(D.cards.filter(c=>c.report===r.id).length+' 张因子卡','outline')}</div></button>`).join('')||'<div class="empty">没有找到匹配报告。</div>';
  }
  function factorCards(){
    const items=cardsFiltered();if(!items.length)return'<div class="empty"><strong>没有匹配的因子</strong><span>可以清除关键词，或重新选择研报。</span></div>';
    return `<div class="factor-list">${items.map(c=>{const on=state.factorBook.has(c.id),current=state.factorSelected===c.id;return `<article class="factor-item ${current?'active':''}"><div class="factor-item-head"><div class="stock-title"><span class="cover-dot ${cardTone(c.report)}" style="width:27px;height:27px;font-size:12px">${esc(c.type.slice(0,1))}</span><h3>${esc(c.title)}</h3>${pill(c.type,cardTone(c.report))}</div><div class="row-actions">${btn(on?'已在因子库':'收藏因子','factor-save',c.id,on?'tint':'secondary',on?'check':'plus')}${btn('详情','factor-detail',c.id,'secondary','file')}</div></div><p>${esc(c.meaning)}</p><code class="formula-chip">${esc(c.formula)}</code><div class="factor-item-head space"><span class="fine">${esc(c.coverage)}</span>${sourceReport(c.report,c.from,'原研报 · 第 '+c.from+' 页')}</div>${current?`<div class="callout info space"><strong>最低数据依赖</strong><p>${esc(c.inputs)}</p><p class="space">${esc(D.reports.find(x=>x.id===c.report).method)}</p><div class="row-actions space"><button class="button primary" type="button" data-action="study" data-value="${c.study}">${icon('chart')}查看研究演示</button>${btn('保存为选股公式','factor-formula',c.id,'secondary','code')}</div></div>`:''}</article>`;}).join('')}</div>`;
  }
  function citations(report){
    return sourceReport(report.id,report.from||1,'《'+report.full+'》 · '+report.date+' · 研报第 '+(report.from||1)+' 页');
  }
  function factorView(){
    const current=D.reports.find(r=>r.id===state.focusReport)||D.reports[0];
    const imported=Object.entries(state.imported||{}).filter(([,v])=>v).map(([k,v])=>[k,v.count]);
    const library=state.factorFilter==='library';
    const summary=panel('研报资料',reportTiles(),{sub:'4 份本地研报 · 原件路径保持可追溯',actions:pill(`${D.reports.length} 份`,'outline')});
    const review=panel(`${current.firm} · 研究结构`,
      `<div class="cover-dot ${cardTone(current.id)}" style="width:42px;height:45px;font-size:19px">${esc(current.letter)}</div><p class="space">${esc(current.full)}</p><p class="fine">${esc(current.date)} · ${current.pages} 页 · ${esc(current.category)}</p><div class="callout info space">${esc(current.summary)}</div><div class="space">${citations({...current,from:D.cards.find(x=>x.report===current.id)?.from||1})}</div><div class="space">${btn('查看研究计算','study',current.id==='context'?'context':current.id==='attrib'?'attrib':current.id==='crowd'?'crowd':'spread','primary','chart')}</div>`,{sub:current.method});
    const audit=panel('导入数据检查',`${imported.length?`<div class="stack">${imported.map(([key,count])=>`<div class="activity-item"><span class="step-no">${icon('check')}</span><div><strong>${esc(({context:'横截面因子',attrib:'归因序列',crowd:'会员拥挤度',yield:'期限收益率',stock:'股票与 ETF'})[key]||key)}</strong> · ${count} 行<br><span>本次工作区已验证</span></div></div>`).join('')}</div>`:`<div class="activity-item">${icon('info')}<span>尚未导入研报专属 CSV。期限研究可使用中债收益率历史，其他研报需要相应标的数据。</span></div>`}<div class="row-actions space">${btn('导入本地研究 CSV','import',studyImport(current.id),'secondary','upload')}${btn('查看计算','study',current.id,'secondary','arrow')}</div>`);
    const libraryView=library?(state.factorBook.size?`<div class="stack">${[...state.factorBook].map(k=>{const c=card(k);return c?factorCardsForSaved(c):''}).join('')}</div>`:`<div class="empty">还没有收藏因子。选择研报中的因子卡，再按「收藏因子」保存。</div>`):
      `<div class="layout-two"><div class="stack">${summary}</div><div class="stack">${review}${audit}</div></div>`;
    return pageHead('RESEARCH · PAPERS & FACTORS','研报因子','研报方法与因子卡片本地索引 · 原研报、日期和所需字段可追溯',`${btn('导入横截面数据','import','context','secondary','upload')}${btn('打开研究计算','go','screen','primary','chart')}`)+
      `<div class="callout info space no-margin" style="margin-bottom:11px">研报 PDF 原件没有被改动。中金研报是扫描件，关键内容已 OCR 并核读。可重复检验需要字段和样本都合格的原始数据。</div>${tabs([['reports','研报提取'],['library','我的因子库']],state.factorFilter,'factor-tab',{free:true,label:'因子索引'})}${panel('研报与因子卡片',`<label class="inline-field" style="width:100%;margin-bottom:9px">${icon('search')}<input class="field full" type="search" id="factor-query" placeholder="搜索研报、因子、指标或数据依赖" value="${esc(state.factorQuery||'')}"></label>${factorCards()}`,{sub:`${current.firm} · ${current.name} · 当前共 ${D.cards.length} 张研究卡片`,actions:pill(state.factorFilter==='library'?state.factorBook.size+' 个已收藏':current.category,cardTone(current.id))})}${libraryView}`;
  }
  function card(id){return D.cards.find(c=>c.id===id);}
  function studyImport(id){return ({spread:'yield',context:'context',crowd:'crowd',attrib:'attrib'})[id]||'yield';}
  function factorCardsForSaved(c){return `<article class="factor-item"><div class="factor-item-head"><h3>${esc(c.title)}</h3>${C.btn('移出因子库','factor-remove',c.id,'secondary','x')}</div><div class="formula-chip space">${esc(c.formula)}</div><p>${esc(c.meaning)}</p><div class="row-actions">${sourceReport(c.report,c.from,'研报出处')}${C.btn('使用此方法','study',c.study,'tint','arrow')}</div></article>`;}
  function factorDialog(id){
    const f=card(id);if(!f)throw new Error('找不到此因子卡片。');
    const r=D.reports.find(x=>x.id===f.report);
    return C.dialog(f.title,`<div class="stack"><div class="tags">${pill(r.firm,cardTone(r.id))}${pill(r.date,'outline')}${pill(`原研报第 ${f.from}–${f.to} 页`,'outline')}</div><p>${esc(f.meaning)}</p><code class="formula-chip">${esc(f.formula)}</code>${C.list([['可解释范围',r.summary],['复现需要',f.inputs],['研究局限',f.coverage],['作者方法',r.method]])}<div class="callout warn">符号卡片用于辅助复核研究思路。缺少底层时间序列、点时成分、成本和一致口径数据时，不能将研报结论直接外推。</div>${sourceReport(r.id,f.from,'在本机打开原研报')}<div class="row-actions space"><button class="button primary" data-action="study" data-value="${esc(f.study)}" type="button">查看可计算演示</button>${btn('收藏到因子库','factor-save',f.id,'secondary','plus')}</div></div>`);
  }
  function getYields(){return state.imported.yield?.rows||D.yields;}
  function spreadRows(pair){const [long,short]=pair.split('|');return E.yieldSpreads(getYields(),`y${long}`,'y'+short);}
  function selectOptions(){return Object.keys(symbols).map(k=>[k,symbols[k]]);}
  function reportSub(c){return `${reportName(c.report)} · 研报 ${c.from}–${c.to} 页`}
  function spreadState(){
    const s=state.spreadSettings||{pair:'3|1',window:360,direction:'steep',entry:50,exit:95,cost:.2,take:5,stop:3,split:.8};
    const data=spreadRows(s.pair);
    const back=state.researchSpread||E.walkSpread(data,{window:Number(s.window),direction:s.direction,entry:Number(s.entry),exit:Number(s.exit),cost:Number(s.cost),take:Number(s.take),stop:Number(s.stop)},Number(s.split));
    return {s,data,back,long:s.pair.split('|')[0],short:s.pair.split('|')[1]};
  }
  function spreadPage(){
    const x=spreadState(),{s,data,back,long,short}=x,last=data.at(-1),q=E.rollingRank(data.map(r=>r.bp),Number(s.window)).at(-1),testing=back.test,train=back.train;
    const portion=state.imported.yield?'本地导入收益率':(D.sources.yield?.label||'公开中债国债收益率');
    const tradeRows=testing.trades.slice().reverse().slice(0,9);
    const picked=back.best||{entry:s.entry,exit:s.exit};
    const settings=panel('策略设定',`<form data-form="spread" class="stack"><div class="form-grid compact">${C.label('利差期限','spread-pair',C.select('pair','spread-pair',[['3|1','3Y − 1Y 国债'],['5|1','5Y − 1Y 国债'],['10|1','10Y − 1Y 国债']],s.pair))}${C.label('窗口（天）','spread-window',C.field('window','spread-window',s.window,'type="number" min="60" max="360" step="30"'))}${C.label('方向','spread-direction',C.select('direction','spread-direction',[['steep','做陡'],['flat','做平']],s.direction))}${C.label('入场分位 %','spread-entry',C.field('entry','spread-entry',s.entry,'type="number" min="0" max="100"'))}${C.label('退出分位 %','spread-exit',C.field('exit','spread-exit',s.exit,'type="number" min="0" max="100"'))}${C.label('单次成本 bp','spread-cost',C.field('cost','spread-cost',s.cost,'type="number" min="0" max="5" step=".05"'))}${C.label('止盈 bp','spread-take',C.field('take','spread-take',s.take,'type="number" min="0" max="50"'))}${C.label('止损幅度 bp','spread-stop',C.field('stop','spread-stop',s.stop,'type="number" min="0" max="50"'))}${C.label('训练比例','spread-split',C.select('split','spread-split',[['0.6','60 / 40'],['0.7','70 / 30'],['0.8','80 / 20']],String(s.split)))}</div><div class="row-actions"><button type="submit" class="button primary">${icon('play')}重新计算</button><span class="fine">${data.length} 日 · ${dateText(data[0].date)}–${dateText(last.date)} · ${esc(portion)}</span></div></form>`,{sub:'保留入场参数；在训练段为留出期选择更高分位组'});
    const stats=metrics([
      ['最新利差',`${plain(last.bp)} bp`,`${symbols['y'+long]}−${symbols['y'+short]} · ${dateText(last.date)}`],
      ['最新窗口分位',q==null?'不足':`${plain(q*100,1)}%`,`过去 ${s.window} 日观测`],
      ['训练段已实现',`${plain(back.train.realized)} bp`,`${back.train.closed} 笔，参数选择仅此段`],
      ['留出段已实现',`${plain(testing.realized)} bp`,`${testing.closed} 笔 · 回撤 ${plain(testing.maxDrawdown)} bp`,cls(testing.realized)]
    ]);
    const chartData=data.slice(-220).map(r=>({date:r.date,value:r.bp}));
    const chartContent=`${chartPane('spread-equity',[{name:'期限利差',data:chartData,kind:'line',unit:' bp'}],{height:207,zero:true})}${chartCaption([['期限利差','bp']],`最新 ${plain(last.bp)} bp`)}`;
    const pricechart=panel(`${symbols['y'+long]} − ${symbols['y'+short]} · 滚动利差`,chartContent,{sub:`${portion} · ${dateText(data[0].date)} 至 ${dateText(last.date)}`,actions:pill('历史观测','blue')});
    const trained=metrics([
      ['训练段已实现',`${plain(back.train.realized)} bp`,`${back.train.closed} 笔`],
      ['参数样本内选择',back.best?`入 ${back.best.entry}% / 出 ${back.best.exit}%`:'保留手动参数','不用于留出窗口估参'],
      ['留出区间',`${dateText(back.testStart)}–${dateText(last.date)}`,`${testing.closed} 笔已完成`],
      ['留出净值近似',`${plain(testing.realized)} bp`,'前视和成本已说明',cls(testing.realized)]
    ]);
    const checkPanel=panel('按时间分段验证',`${trained}<div class="callout warn space">利差变动近似为 DV01 中性组合的价值变化，尚未建模具体券久期、票息、流动性、可借做空和成交冲击。</div><div class="row-actions space"><button class="button secondary" type="button" data-action="spread-export">${icon('download')}导出明细</button><button class="button secondary" type="button" data-action="spread-report">${icon('file')}归档</button></div>`);
    const rowsHtml=tradeRows.map(t=>`<tr><td>${s.direction==='steep'?pill('做陡','blue'):pill('做平','teal')}</td><td>${dateText(t.signalDate)}</td><td>${dateText(t.entryDate)}</td><td>${dateText(t.exitDate)}</td><td class="right">${plain(t.entryBP)}</td><td class="right">${plain(t.exitBP)}</td><td>${esc(t.reason)}</td><td class="right ${cls(t.net)}">${signed(t.net,2)} bp</td></tr>`).join('');
    const trades=panel('留出期已完成交易',`<div class="table-wrap"><table class="data-table"><thead><tr><th>方向</th><th>触发日</th><th>执行入场</th><th>执行退出</th><th class="right">入场 bp</th><th class="right">退出 bp</th><th>退出条件</th><th class="right">估算净收益</th></tr></thead><tbody>${rowsHtml||'<tr><td colspan="8">留出期尚无已完成交易</td></tr>'}</tbody></table></div>`,{sub:'仅包含留出窗口内已退出的交易。收益为线性 DV01 近似，不是债券组合收益。'});
    const references=panel('依据与限制',`<div class="split-equal"><div><h3>报告机制</h3><p class="fine">近 360 日分位定位曲线。做陡低位进入、高位退出。做平高位进入、低位退出。对比不同起止样本优化阈值。</p><p class="fine space">报告提到止盈 +5 bp、止损 −3 bp，并使用平仓组合衡量收益。</p></div><div><h3>当前执行约定</h3><ul class="mini-guide"><li>信号在本观测收盘后形成</li><li>下一个观测日按利差记价</li><li>入场、平仓各扣一次设定费用</li><li>只报告已完成留出段交易</li></ul>${sourceReport('spread',13,'原研报 · 触发与平仓定义')}</div></div>`,{sub:'研究规则源自华福证券报告'});
    return `<div class="stack"><div class="hero-slab"><div><span class="eyebrow">期限利差量化策略</span><h2>窗口分位 · 做平与做陡 · 时间分段验证</h2><p>报告止盈止损与 DV01 中性思想 · 近似实现范围清楚披露</p></div><div class="row-actions">${sourceReport('spread',14,'研报第 14–23 页')}${btn('恢复默认','spread-reset','','secondary','retry')}</div></div>${settings}${stats}<div class="market-layout">${pricechart}${checkPanel}</div>${trades}${references}</div>`;
  }
  function chartPane(id,lines,opts={}){C.chartCatalog.set(id,{lines,zero:!!opts.zero});return `<div class="chart-shell" data-chart-fn="${esc(id==='spread-equity'||id==='crowd-equity'||id==='attrib-eval'||id==='context-ic'?'series':'equity')}" data-id="${esc(id)}" data-zero="${!!opts.zero}" data-height="${opts.height||190}"></div>`;}
  function chartCaption(items,after=''){return `<div class="chart-caption">${items.map(([n,u],i)=>`<span><i class="legend-dot" style="color:${['var(--brand)','var(--blue)','var(--teal)'][i%3]}"></i>${esc(n)}${esc(u?' · '+u:'')}</span>`).join('')}${after?`<span style="margin-left:auto">${esc(after)}</span>`:''}</div>`;}
  const aSafe=esc;
  function crowdInput(){return state.imported.crowd?.rows||D.syntheticCrowding();}
  function crowdResult(){
    const s=state.crowdSettings||{window:90,smooth:5,top:80,bottom:20,cooldown:5,cost:1};
    const data=crowdInput(),result=state.researchCrowd||E.runCrowding(data,Object.fromEntries(Object.entries(s).map(([k,v])=>[k,Number(v)])));
    return {s,data,result};
  }
  function crowdPage(){
    const {s,data,result}=crowdResult(),last=result.rows.at(-1),trades=[];let previous=0,start=null;
    for(const r of result.rows){if(r.position!==previous){if(r.position&&previous===0)start=r;else if(!r.position&&previous)trades.push({start,exit:r,dir:previous});previous=r.position;}}
    const closeD=data.length>1?(data.at(-1).close/data.at(-2).close-1)*100:0;
    return `<div class="stack"><div class="hero-slab"><div><span class="eyebrow">中信期货 · 会员持仓拥挤度择时</span><h2>双口径席位分类 · 分位触发 · 信号延后执行</h2><p>主力合约持仓与成交数据未齐时使用明确标识的合成样例。</p></div>${sourceReport('crowd',4,'原研报 · 方法第 4–9 页')}</div>
    ${panel('策略参数',`<form data-form="crowd" class="stack"><div class="form-grid compact">${C.label('滚动分位窗口','crowd-window',C.field('window','crowd-window',s.window,'type="number" min="40" max="500"'))}${C.label('因子平滑天数','crowd-smooth',C.field('smooth','crowd-smooth',s.smooth,'type="number" min="1" max="30"'))}${C.label('上界 (做空)','crowd-top',C.field('top','crowd-top',s.top,'type="number" min="50" max="100"'))}${C.label('下界 (做多)','crowd-bottom',C.field('bottom','crowd-bottom',s.bottom,'type="number" min="0" max="50"'))}${C.label('换月冷却日','crowd-cooldown',C.field('cooldown','crowd-cooldown',s.cooldown,'type="number" min="0" max="15"'))}${C.label('单边成本估计 (bp)','crowd-cost',C.field('cost','crowd-cost',s.cost,'type="number" min="0" max="10" step=".25"'))}</div><div class="row-actions"><button type="submit" class="button primary">${icon('play')}重算双因子回测</button><span class="fine">数据 ${data.length} 日 · ${dateText(data[0].date)}–${dateText(data.at(-1).date)} · 每次变向按双边成本计</span></div></form>`,{sub:'对于两种席位分类方法分别计算拥挤度分位，再等权合并方向'})}
    ${metrics([['净值收益近似',pct(result.total*100),'下一日开盘信号 · 当日收盘估值',cls(result.total)],['最大回撤',pct(-result.drawdown*100),'仅此合约快照与成本假设'],['有仓观测',`${result.count} 天`,`两因子方向平均后仓位区间 [-1, 1]`],['当前拥挤度',last?.sc1==null?'无有效指标':`${plain(last.sc1,3)} / ${plain(last.sc2,3)}`,`${last?.n1??'—'} / ${last?.n2??'—'} 个偏投机会员`,cls(last?.sc1)]])}
    <div class="market-layout space">${panel('拥挤度与情绪',`${chartPane('crowd-equity', [{name:'成交持仓分类',data:result.rows.map(r=>({date:r.date,value:r.sc1})),kind:'line'},{name:'对冲压力分类',data:result.rows.map(r=>({date:r.date,value:r.sc2})),kind:'line'}],{height:223,zero:true})}${chartCaption([['成交持仓维度','SC1'],['对冲压力维度','SC2']],`合约：${esc(last?.contract||'')}`)}`,{sub:state.imported.crowd?'已导入期货拥挤度文件':'合成样本 · 不对应任何真实期货合约',actions:pill(state.imported.crowd?'导入数据':'合成样例',state.imported.crowd?'green':'amber')})}
     ${panel('执行口径与样例回测',`${chartPane('crowd-equity', [{name:'样例策略净值',data:result.rows.map(r=>({date:r.date,value:r.equity})),kind:'line'}],{height:194})}${metrics([['末日收盘变化',pct(closeD),'非连续涨跌过滤',cls(closeD)],['当期日收益',pct(last?.daily*100),'开盘到收盘近似',cls(last?.daily)],['触发信号',last?.signal>0?'信号偏多':last?.signal<0?'信号偏空':'中性','最近一期触发后的目标方向'],['当前仓位',last?.position==1?'多头':last?.position==-1?'空头':'空仓','采用上一期生成信号']])}<div class="callout warn space">日期和合约来自 CSV 列。等权反向信号采用各因子信号的算术平均，允许半仓；没有会员名单、持仓移仓明细或交易所价格时，绩效仅代表此处的简化示意，不能对照报告绩效。</div>${btn('导出拥挤度净值序列','crowd-export','','secondary','download')} ${btn('生成研究报告','crowd-report','','secondary','file')}`)}</div>
    ${panel('会员行为重算口径',`<div class="split-equal"><div class="stack"><h3>成交 / 持仓比</h3><code class="formula-chip">会员成交量 /（多头持仓 + 空头持仓）</code><p class="fine">与合约总量比值对照，较高视为短周期投机。按逐日会员表重新分类。</p></div><div class="stack"><h3>对冲压力比</h3><code class="formula-chip">|多头持仓变化 + 空头持仓变化| / 成交量</code><p class="fine">低于主力合约对照组的绝对比值归类。因日持仓口径可能有差异，应先核对同一供应商算法。</p></div></div><div class="row-actions space">${btn('导入已对齐会员持仓表','import','members','secondary','upload')}${sourceReport('crowd',4,'打开指标定义')}</div>`,{sub:`最新标的 ${esc(last?.contract||'')} · 当前只显示内置/已导入行情`})}</div>`;
  }
  const FF=(v,i)=>{const r=D.reports.find(x=>x.id===i);return r?sourceReport(r.id,v,r.firm+' · 第 '+v+' 页'):''};
  function attributionInput(){return state.imported.attrib?.rows||E.attribRows(D.syntheticAttribution()).rows;}
  function attributionLabels(){return E.attribRows([{...D.syntheticAttribution()[0]}]).names;}
  function attributionResult(){
    const settings=state.attribSettings||{window:250,extended:false},ext=!!settings.extended;
    const input=state.imported.attrib?.rows||D.syntheticAttribution();
    const prep=state.imported.attrib?E.attribRows(input,ext):E.attribRows(input,ext);
    const back=state.researchAttrib||E.runAttribution(prep.rows,Number(settings.window));
    return {settings,data:prep.rows,back,names:prep.names,raw:input};
  }
  function attributionPage(){
    const {settings:s,data,back,names,raw}=attributionResult(),last=back.last;
    const factors=names.map((name,i)=>[name,last.standard[i]]);
    return `<div class="stack"><div class="hero-slab"><div><span class="eyebrow">德邦证券 · 归因回归观察</span><h2>国开债−国债利差 · 分段系数和样本外解释能力</h2><p>四因子和扩展变量来自报告框架。缺失来源数据时不拼接或伪造 Wind 序列。</p></div>${sourceReport('attrib',4,'原研报 · 第 4–10 页')}</div>
    ${panel('回归参数',`<form data-form="attrib" class="stack"><div class="form-grid compact">${C.label('滚动 OLS 窗口','attrib-window',C.field('window','attrib-window',s.window,'type="number" min="20" max="360"'))}${C.label('变量模型','attrib-model',C.select('model','attrib-model',[['base','报告基准四因子'],['extended','加美元指数与中美利差']],s.extended?'extended':'base'))}<div class="fine">${data.length} 条可回归差分 · ${esc(dateText(raw[0]?.date))} 至 ${esc(dateText(raw.at(-1)?.date))}</div></div><button type="submit" class="button primary">${icon('play')}更新滚动回归</button></form>`,{sub:'HP 滤波 λ=14,400 和训练期内标准化可在点时计算分支中逐项检验；当前保留透明可核验的滚动 OLS'})}
    ${metrics([['留出观察数',String(back.rows.length),'每条窗口用截至前一日数据拟合'],['滚动误差',fmt(back.rmse,5),'变化单位 bp / 日'],['留出拟合度 R²',back.r2==null?'不可定义':fmt(back.r2,3),'用全部预测误差与样本方差计算'],['最新日变动',signed(last.actual,3,' bp'),`预测 ${signed(last.pred,3)} bp · ${dateText(last.date)}`,cls(last.residual)]])}
    <div class="market-layout space">${panel('利差变化的滚动预测',`${chartPane('attrib-eval',[{name:'实际变化',data:back.rows.slice(-150).map(x=>({date:x.date,value:x.actual})),kind:'line',unit:' bp'},{name:'滚动预测',data:back.rows.slice(-150).map(x=>({date:x.date,value:x.pred})),kind:'line',unit:' bp'}],{height:230,zero:true})}${chartCaption([['实际变化','bp / 日'],['样本外预测','bp / 日']],`RMSE ${fmt(back.rmse,4)} bp`)}`,{sub:state.imported.attrib?'使用用户导入的公共日线字段':'合成演示：相关性仅为代码路径示例',actions:pill(state.imported.attrib?'已导入数据':'明确标记模拟',state.imported.attrib?'green':'amber')})}
    ${panel('最新窗口系数',`${`<div class="stack">${names.map((n,i)=>`<div class="factor-item"><div class="factor-item-head"><strong>${esc(n)}</strong><span class="mono ${cls(last.standard[i])}">${signed(last.standard[i],4)}</span></div><div class="formula-chip space">当期冲击贡献 ${signed(last.contributions[i],5)} · 预测期训练到 ${dateText(last.trainEnd)}</div></div>`).join('')}</div>`}<div class="callout warn space">系数依赖窗口、频率、预处理和变量定义。单个系数不能直接解释为政策因果效应。</div><div class="row-actions space">${btn('导出滚动归因','attrib-export','','secondary','download')}${btn('保存研究纪要','attrib-report','','secondary','file')}</div>`)}</div>
    ${panel('研究变量核对清单',`${['国开与国债 10 年收益率','7 天质押回购利率 DR007','沪深 300 指数','国开债累计净发行量','债券型基金合计净资产','美元指数 DXY','中美 10Y 国债利差'].map((x,i)=>`<div class="activity-item"><span class="step-no">${i<4?'A':'B'}</span><span><strong>${esc(x)}</strong> · ${i<names.length?'纳入当前设置':'模型扩展变量'}</span></div>`).join('')}<div class="row-actions space">${btn('导入公开日序列','import','attrib','secondary','upload')}${sourceReport('attrib',7,'查看研报变量与滤波说明')}</div>`,{sub:'研报预处理为一阶差分 HP 滤波及 Z-score。当前样机不复称已复刻该指标预处理'})}</div>`;
  }
  function contextInput(){return state.imported.context?.rows||E.panelRows(D.pricePanel().length>=100?D.pricePanel():D.syntheticPanel());}
  function contextResult(){const settings=state.contextSettings||{split:.7,mode:'liquidity'};const panels=state.imported.context?.rows||(D.pricePanel().length>=100?D.pricePanel():D.syntheticPanel());return {settings,panels,result:state.researchContext||E.runContext(panels,Number(settings.split))};}
  function contextPage(){
    const {settings:s,panels,result}=contextResult();const last=result.rows.at(-1);
    return `<div class="stack"><div class="hero-slab"><div><span class="eyebrow">中金公司 · 非线性情景因子</span><h2>按横截面中位数分组 · 组内学习权重 · 留出期验证</h2><p>点时收益可见日严格限制训练期，避免把尚未实现的未来收益用于估权。</p></div>${sourceReport('context',6,'原研报 · 分组和检验方法')}</div>
    ${panel('情景设定',`<form data-form="context" class="stack"><div class="form-grid compact">${C.label('样本内 / 留出期','context-split',C.select('split','context-split',[['0.6','60% / 40%'],['0.7','70% / 30%'],['0.8','80% / 20%']],String(s.split)))}${C.label('情景特征','context-mode',C.select('mode','context-mode',[['liquidity','流动性 / 市值金额'],['size','对数市值 / 平均价量'],['valuation','已导入价值特征']],s.mode))}<div><span class="group-label">当前样本</span><span class="fine">${state.imported.context?'已导入 '+panels.length+' 条':'历史日线推导 '+panels.length+' 条股票截面'}</span></div></div><button class="button primary" type="submit">${icon('play')}重新学习 / 验证</button></form>`,{sub:'统一日内分组，按训练期已观察到的标签估计分组差异权重'})}
    ${metrics([['训练截至',dateText(result.trainEnd),'较留出开始严格提前'],['留出期',`${dateText(result.testStart)}–${dateText(result.testEnd)}`,'收益可见日先于第一留出日'],['情景组合平均 IC',fmt(result.ic,3),'Spearman · 按日计算'],['全市场组合平均 IC',fmt(result.baseIC,3),'相同留出日基准比较']])}
    <div class="market-layout space">${panel('留出期按日 IC',`${chartPane('context-ic',[{name:'情景分组评分',data:result.rows.filter(r=>E.num(r.contextIC)).map(r=>({date:r.date,value:r.contextIC})),kind:'line'},{name:'统一全市场权重',data:result.rows.filter(r=>E.num(r.baseIC)).map(r=>({date:r.date,value:r.baseIC})),kind:'line'}],{height:217,zero:true})}${chartCaption([['按情景分组','IC'],['统一打分','IC']])}`,{sub:state.imported.context?'使用用户提供的分组、因子与未来收益':'历史价量推导 / 合成 Alpha · 代码链路示意'})}
    ${panel('实际可检验数据与范围',`${list([['样本行数',`${result.count} 条横截面记录`],['留出有效日期',`${result.rows.length} 期`],['训练范围',`${dateText(panels[0]?.date)}–${dateText(result.trainEnd)}`],['留出分组','至少 4 个标的 / 高低组']])}<div class="callout warn space">本地公式的代表性因子是旧日均量规模和收盘动量。它不是市值、基本面、卖方盈利预测或历史成分，不得冒充 CICC 报告使用的经济 Alpha。</div><div class="row-actions space">${btn('导入点时截面 CSV','import','context','secondary','upload')}${sourceReport('context',17,'查看研报讨论和样本期限制')}</div>`)}</div>
    ${panel('训练期估计的情景权重',`<div class="split-equal">${Object.entries(result.weights).map(([key,v])=>`<div class="factor-item"><div class="factor-item-head"><h3>${key==='all'?'全市场统一模型':key==='high'?'高流动 / 特征组':'低流动 / 特征组'}</h3>${pill(`${v.observations[0]} 个有效训练期`,key==='all'?'blue':'teal')}</div>${list([['Alpha A',fmt(v.w[0],3)],['Alpha B',fmt(v.w[1],3)],['训练期平均 Rank IC',`${fmt(v.ic[0],3)} / ${fmt(v.ic[1],3)}`]])}</div>`).join('')}</div><p class="footnote">默认 Alpha A 是 20 日收盘动量，Alpha B 是低成交量 / 流动性观察因子。每个截面内做两组 Rank 标准化，按训练期的平均有效 Rank IC 加权。若训练相关性不含信息，默认等权。</p>` )}</div>`;
  }
  function spreadStudy(){
    if(state.researchSpread)return spreadPage();
    try{const v=E.walkSpread(spreadRows((state.spreadSettings||{pair:'3|1'}).pair),state.spreadSettings||{window:360,direction:'steep',entry:50,exit:95,cost:.2,take:5,stop:3,split:.8},.8);state.researchSpread=v;return spreadPage();}
    catch(err){return pageHead('RESEARCH · LIVE DATA','期限利差研究','公开中债收益率曲线 · 历史时间范围已注明',`${btn('导入收益率 CSV','import','yield','secondary','upload')}${sourceReport('spread',13,'查看原研报')}`)+`<div class="callout warn space">${esc(err.message)} ${D.yields.length?`当前公开数据 ${D.yields.length} 条日线，${dateText(D.yields[0].date)} 至 ${dateText(D.yields.at(-1).date)}。`:'中债接口当前未返回可用记录。'}</div>${D.yields.length<370?`<div class="callout warn space">当前有效日数少于报告参考窗口 360 日。可临时缩短窗口运行，界面将标出更短观察期。</div>`:''}`;}
  }
  function researchView(){
    if(state.study==='spread')return spreadStudy();if(state.study==='crowd')return crowdPage();if(state.study==='attrib')return attributionPage();return contextPage();
  }
  register('factors',factorView);register('screen',()=>{
    if(state.screenMode==='research')return researchView();
    return pageHead('STRATEGY · SCREEN & BACKTEST','选股与回测','可运行安全公式 · 规则筛选 · 股票历史模拟 · 明确买卖执行日',`${btn('导入股票 CSV','import','stock','secondary','upload')}${btn('打开公式 IDE','go','formula','primary','code')}`)+
      tabs([['strategy','策略组合'],['cards','卡片选股'],['conditions','条件选股'],['formula','公式选股'],['pattern','AI 形态识别'],['workflow','选股工作流']],state.screenMode,'screen-tab',{free:true,label:'筛选方式'})+
      `<div class="layout-two"><div class="stack">${panel(state.screenMode==='strategy'?'组合选股与样本回测':'条件筛选',screenMain(),{sub:'仅使用当前本地历史数据 · 禁止实时买卖和真实成交声明'})}${state.screenResult?screenResultPanel():''}</div><div class="stack">${panel('当前样本池',`<div class="metrics">${[['可用标的',String(currentPool().length)],['可用于回测',String(currentPool().filter(x=>['沪深A股','创业板','科创板','ETF'].includes(x.group)).length)],['行情日期',dateText(D.sources.market?.latest||D.day)],['模式',state.stockMode==='snapshot'?'离线历史快照':'导入 CSV']].map(([k,v])=>`<div class="metric"><span class="metric-key">${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}</div><div class="space">${C.list([['股票数据',state.imported.stock?.name||'新浪历史快照 · 20 只代表性标的'],['基准日期',`${dateText(currentPool()[0]?.day[0]?.date)} — ${dateText(D.sources.market?.latest||D.day)}`],['类别范围','股票与 ETF · 指数仅用于显示'],['复权状态','供应商默认 · 未独立核验']])}</div>`,{actions:pill('本地运行','green')})}${panel('明确研究约束',`<div class="stack"><div class="callout info">选股信号在 <strong>t−1 收盘后</strong>计算，模拟在 <strong>t 日开盘</strong>成交，期间不参与持仓目标值或收益判断。</div><div class="callout warn">缺少股息、退市、历史上市范围、价格复权、停牌和涨跌停数据时，策略回测不等于真实 A 股实盘。默认本金等权、每天再平衡。</div>${D.cards.filter(x=>x.report==='context').slice(0,2).map(c=>`<button class="quick-link" type="button" data-action="study" data-value="context"><span>${icon('layers')}</span><span><strong>${esc(c.title)}</strong><small>${esc(c.coverage)}</small></span>${icon('right')}</button>`).join('')}</div>`)}</div></div>`;
  });
  action('factor-tab',v=>{state.factorFilter=v;C.draw();});
  action('factor-report',v=>{state.focusReport=v;state.factorSelected=D.cards.find(c=>c.report===v)?.id||null;C.draw();});
  action('factor-detail',factorDialog);
  action('factor-save',v=>{state.factorBook.add(v);C.persist('factors',[...state.factorBook]);C.draw();toast('研报因子已保存到本机');});
  action('factor-remove',v=>{state.factorBook.delete(v);C.persist('factors',[...state.factorBook]);C.draw();});
  action('factor-formula',v=>{const c=card(v);if(!c)return;state.formula.code=state.screenCode;state.formula.prompt=c.title;C.toast('该卡描述的是研报数据逻辑，不会直接伪写成股票指标。需要独立定义可测试字段后再生成安全公式。','');C.go('formula');});
  action('spread-reset',()=>{state.spreadSettings={pair:'3|1',window:360,direction:'steep',entry:50,exit:95,cost:.2,take:5,stop:3,split:.8};state.researchSpread=null;C.draw();});
  action('spread-export',()=>{const {data,back}=spreadState();const rows=[['direction','signal_date','entry_date','exit_signal_date','exit_date','entry_spread_bp','exit_spread_bp','net_bp','exit_reason'],...back.test.trades.map(t=>[t.entryBP<0?'curve steepen':'curve position',t.signalDate,t.entryDate,t.exitSignalDate,t.exitDate,t.entryBP,t.exitBP,t.net,t.reason])];csvFile('cowbuddy-spread-trades.csv',rows);});
  action('spread-report',()=>{const {data,back,s}=spreadState(),r=archive('期限利差滚动分段研究',`# 期限利差策略观察\n\n- 最新观测日：${dateText(data.at(-1)?.date)}\n- 最新利差：${fmt(data.at(-1)?.bp)} bp\n- 参数：${s.window} 日，${s.direction}，入场 ${s.entry}% / 退出 ${s.exit}%\n- 样本外净收益：${fmt(back.test.total)} bp\n- 最大回撤：${fmt(back.test.maxDrawdown)} bp\n- 数据：${state.imported.yield?.name||D.sources.yield?.label}\n- 原文：华福证券《${D.reports[0].full}》\n\n本地 DV01 近似研究，不构成交易建议。`,{key:'spread'});toast('已保存报告中心');state.reportId=r.id;});
  action('crowd-export',()=>{const {result}=crowdResult();csvFile('cowbuddy-crowding-timeseries.csv',[['date','contract','smoothed_sc1','smoothed_sc2','rank_sc1','rank_sc2','signal','position','daily_nav_return','net_asset'],...result.rows.map(r=>[r.date,r.contract,r.sc1,r.sc2,r.q1,r.q2,r.signal,r.position,r.daily,r.equity])]);});
  action('crowd-report',()=>{const {result}=crowdResult();const r=archive('国债期货拥挤度回测摘要',`# 国债期货拥挤度观察\n\n- 样本日期：${dateText(result.rows[0]?.date)} – ${dateText(result.rows.at(-1)?.date)}\n- 历史净值近似：${pct(result.total*100)}\n- 回撤：${pct(-result.drawdown*100)}\n- 有仓天数：${result.count}\n- 数据：${state.imported.crowd?.name||'合成样例，非实盘/交易所观测'}\n- 原文：中信期货《${D.reports[3].full}》\n\n假设：下一观测期开盘到收盘、上分位 80%、下分位 20%，计估算换手成本。`,{key:'crowd'});state.reportId=r.id;toast('已保存报告中心');});
  action('attrib-export',()=>{const {data,back,names}=attributionResult();csvFile('cowbuddy-spread-attribution.csv',[['date','actual_spread_change_bp','rolling_prediction_bp','residual_bp',...names,'train_end'],...back.rows.map(r=>[r.date,r.actual,r.pred,r.residual,...r.contributions,r.trainEnd])]);});
  action('attrib-report',()=>{const {back}=attributionResult();const r=archive('国开国债利差归因观察',`# 国开债–国债利差归因\n\n- 留出观测 ${back.rows.length} 条\n- 滚动误差 ${fmt(back.rmse,5)} bp\n- 全留出 R² ${fmt(back.r2,4)}\n- 模型仅为报告设计框架复演，现有未导入来源列使用合成样例。\n- 原始来源：${D.reports[2].full}\n- 仅为描述性滚动 OLS，不作因果推断。`,{key:'attrib'});state.reportId=r.id;toast('已保存报告中心');});
  form('spread',f=>{
    const d=Object.fromEntries(new FormData(f));const s={pair:d.pair,window:Number(d.window),direction:d.direction,entry:Number(d.entry),exit:Number(d.exit),cost:Number(d.cost),take:Number(d.take),stop:Number(d.stop),split:Number(d.split)};
    const data=spreadRows(s.pair);state.researchSpread=E.walkSpread(data,s,s.split);state.spreadSettings=s;state.lastResearch=state.researchSpread;C.draw();toast('期限利差已重新计算');
  });
  form('crowd',f=>{const s=Object.fromEntries([...new FormData(f)].map(([k,v])=>[k,Number(v)]));state.researchCrowd=E.runCrowding(crowdInput(),s);state.crowdSettings=s;state.lastResearch=state.researchCrowd;C.draw();toast('拥挤度策略已重算');});
  form('attrib',f=>{const d=Object.fromEntries(new FormData(f)),s={window:Number(d.window),extended:d.model==='extended'},x=E.attribRows(state.imported.attrib?.rows||D.syntheticAttribution(),s.extended);state.researchAttrib=E.runAttribution(x.rows,s.window);state.attribSettings=s;state.lastResearch=state.researchAttrib;C.draw();toast('滚动归因已重新计算');});
  form('context',f=>{const d=Object.fromEntries(new FormData(f)),s={split:Number(d.split),mode:d.mode};const data=state.imported.context?.rows||E.panelRows(D.pricePanel().length>=100?D.pricePanel():D.syntheticPanel());state.researchContext=E.runContext(data,s.split);state.contextSettings=s;state.lastResearch=state.researchContext;C.draw();toast('分组权重与留出表现已计算');});
  document.addEventListener('input',ev=>{if(ev.target.id==='factor-query'){state.factorQuery=ev.target.value;const focused=ev.target.selectionStart;const content=$('#content');content.innerHTML=factorView();const next=$('#factor-query');next.focus();next.setSelectionRange(focused,focused);}});
  // Ignore this state's optional local datasets until a fully validated upload replaces them.
  C.cardById=card;C.renderResearch=researchView;C.researchHelpers={spreadRows,spreadState,crowdResult,attributionResult,contextResult};
})(globalThis);
