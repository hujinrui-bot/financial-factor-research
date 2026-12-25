(function(root){
  'use strict';
  const C=root.CB,{E,D,state,$,$$,esc,icon,btn,iconButton,pill,panel,pageHead,tabs,metrics,fmt,plain,signed,pct,compact,cls,dateText,quoteCode,qstats,currentPool,quoteList,getStock,sourceReport,outLink,list,download,csvFile,markdown,archive,toast,register,action,form}=C;
  function byGroup(){
    const all=quoteList();
    if(state.group==='全部')return all;
    if(state.group==='自选')return all.filter(s=>state.watch.has(s.symbol));
    if(state.group==='板块')return D.sectors(currentPool());
    return all.filter(s=>s.group===state.group);
  }
  function watchButton(s){return `<button type="button" class="watch-toggle" aria-label="${state.watch.has(s.symbol)?'移出':'加入'}自选 ${esc(s.name)}" aria-pressed="${state.watch.has(s.symbol)}" data-action="watch" data-value="${esc(s.symbol)}">${icon('star')}</button>`;}
  function tileData(s){
    const b=s.day||[],week=b.slice(-48),first=week[0],last=b.at(-1),prev=b.at(-2);
    return {s,b,last,change:prev?last.close/prev.close-1:null,abs:prev?last.close-prev.close:null,spark:week.map(x=>({date:x.date,value:x.close}))};
  }
  function marketChart(s){
    const b=s.day||[],p=b.at(-2),chg=p?b.at(-1).close/p.close-1:0;
    return [{name:s.name,data:b.slice(-92).map(x=>({date:x.date,value:x.close})),kind:'line'}];
  }
  function indexTiles(){
    return D.indices.map(code=>{const s=currentPool().find(x=>x.symbol===code)||D.market.find(x=>x.symbol===code);if(!s)return'';
      const q=tileData(s),line=q.spark.map(x=>x.value),d=q.change*100;
      return `<button type="button" class="index-tile" data-action="open-chart" data-value="${esc(s.symbol)}" aria-label="${esc(s.name)} ${fmt(q.last.close)} ${pct(d)}"><span><span class="index-name">${esc(s.name)} ${pill('历史','outline')}</span><strong class="index-value">${fmt(q.last.close)}</strong><span class="index-meta ${cls(d)}"><b>${pct(d)}</b><span>${signed(q.abs,2)}</span></span></span><span class="index-spark">${sparkline(line,d>=0)}</span></button>`;
    }).join('');
  }
  function sparkline(values,positive){
    if(values.length<2)return'';let mn=Math.min(...values),mx=Math.max(...values),span=mx-mn||1;
    const points=values.map((v,i)=>`${2+i/Math.max(1,values.length-1)*94},${32-(v-mn)/span*26}`).join(' ');
    const c=positive?'var(--up)':'var(--down)';return `<svg class="spark-svg" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><line x1="1" y1="34" x2="99" y2="34" stroke="var(--chart-grid)"/><polyline points="${points}" fill="none" stroke="${c}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function rowsTable(rows,{dense=false,clickAction='open-stock',allowIndex=false}={}){
    if(!rows.length)return '<div class="table-wrap">'+`<table class="data-table"><thead><tr><th>自选</th><th>代码</th><th>名称</th><th>分组</th><th class="right">最新价</th><th class="right">涨跌幅</th><th class="right">成交额</th></tr></thead></table>`+`<div class="empty">${icon('search')}<strong>还没有标的</strong><span>可在右上角导入本地 CSV，或打开已有历史快照。</span>${btn('查看历史行情','clear-import','','secondary','candles')}</div></div>`;
    const more=dense?'':'<th>自选</th>';
    return `<div class="table-wrap" ${dense?'style="max-height:312px"':''}><table class="data-table" aria-label="行情列表"><thead><tr><th aria-label="走势">走势</th><th>代码 / 组别</th><th>名称 / 板块</th><th class="right">最新价</th><th class="right">涨跌幅</th><th class="right">成交量</th>${more?'<th>操作</th>':''}</tr></thead><tbody>${rows.map(s=>{
      const q=qstats(s);if(!q)return'';const p=s.day.at(-2),d=p?q.close/p.close-1:null;
      return `<tr data-click data-action="${aSafe(clickAction)}" data-value="${esc(s.symbol)}"${state.selected===s.symbol?' class="is-current"':''}><td>${sparkline(s.day.slice(-22).map(b=>b.close),d==null||d>=0)}</td><td><span class="stock-code">${esc(quoteCode(s))}</span><span class="fine">${esc(s.group)}</span></td><td><span class="stock-name">${esc(s.name)}</span><span class="fine">${esc(s.sector)}</span></td><td class="right no-wrap">${fmt(q.close,q.close<20?3:2)}</td><td class="right ${cls(d)}">${pct(d*100)}</td><td class="right">${esc(compact(q.volume))}</td>${more?`<td><span data-click-stop>${watchButton(s)}</span></td>`:''}</tr>`;
    }).join('')}</tbody></table></div>`;
  }
  function aSafe(s){return esc(s);}
  function metadata(){return D.sources.market||{};}
  function quoteSource(){const m=metadata();return `${esc(m.label||'公开历史行情')} · ${esc(m.latest||D.day)} · ${D.market.length} 个本地可用标的`}
  function quoteView(){
    const pool=byGroup(), favorites=pool.filter(s=>state.watch.has(s.symbol)), indices=currentPool().filter(s=>D.indices.includes(s.symbol));
    const acts=btn('导入行情','import','stock','secondary','upload')+btn('打开 K 线','go','candles','primary','candles');
    return pageHead('MARKET · SNAPSHOT','行情报价','公开历史行情快照 · 来源与采集日期随页面显示',acts)+
      `<div class="grid4">${indexTiles()}</div>`+
      `<section class="panel space"><div class="panel-head"><div><h2>全市场报价</h2><p>沪深 A 股、创业板、科创板、ETF、指数和行业聚合 · 数据按历史样本日期 · 点选标的联动 K 线</p></div><div class="row-actions">${pill(state.stockMode==='import'?'本地导入':'历史快照',state.stockMode==='import'?'green':'blue')}${pill(todayDisplay(),'outline')}</div></div>
      ${tabs(D.groups,state.group,'market-group',{label:'行情分组'})}<div class="panel-body"><div class="filter-row" style="justify-content:space-between;margin-bottom:8px"><span class="fine">${state.group==='自选'?favorites.length:pool.length} 个${state.group}条目 · ${state.stockMode==='snapshot'?'指数和板块按可用股票历史数据计算':'当前股票数据集已切换为导入文件'}</span><div class="segmented" role="group" aria-label="行情来源">${tabs([['snapshot','本地快照'],['import','导入行情']],state.stockMode,'market-source',{compact:true})}</div></div>${rowsTable(pool,{dense:pool.length>12})}</div><div class="panel-foot"><span>${quoteSource()}</span><span>${btn('来源说明','market-source-info','','secondary','info')}</span></div></section>`;
  }
  function barsFor(s,period){
    if(!s)return[];const raw=period==='M5'||period==='INTRA'?s.intraday:s.day;
    if(period==='INTRA'&&!s.intraday.length)return[];
    if((period==='M5'||period==='INTRA')&&s.intraday.length){const day=s.day.at(-1)?.date;return E.aggregate(s.intraday.filter(b=>b.date.slice(0,10)===day),'M5');}
    return E.aggregate(s.day,period);
  }
  function candleView(){
    const s=getStock(),q=qstats(s),periods=Object.entries(D.periodLabels);
    const periodsHtml=periods.map(([k,v])=>`<button class="tab" type="button" aria-pressed="${k===state.period}" data-action="chart-period" data-value="${k}">${esc(v)}</button>`).join('');
    const bars=barsFor(s,state.period);const v=bars.at(-1)||s.day.at(-1),prev=bars.at(-2),change=prev?v.close/prev.close-1:null;
    const chartSource=state.period==='M5'||state.period==='INTRA'?
      `${s.intraday.length?s.intraday.length+' 条公开 5 分钟 K 线。':'此标的没有公开 5 分钟条目。'} ${esc(s.intraday?.at(-1)?.date?.slice(0,10)||'未配置')}`:
      `${bars.length} 个${esc(D.periodLabels[state.period])}观测 · ${esc(bars[0]?.date||'')} 至 ${esc(bars.at(-1)?.date||'')} · 复权状态未独立核验`;
    const price=q?.close??0;
    const technical=()=>{
      const p=s.day,cl=p.map(b=>b.close),last=p.at(-1),m5=E.moving(cl,5).at(-1),m20=E.moving(cl,20).at(-1),mom=cl.length>20?(last.close/cl.at(-21)-1)*100:null;
      return list([['收盘',fmt(last.close,last.close<20?3:2)],['MA 5',fmt(m5,last.close<20?3:2)],['MA 20',fmt(m20,last.close<20?3:2)],['近 20 日变化',pct(mom)],['来源日期',dateText(last.date)]]);
    };
    const chartActions=`<button class="icon-button small" type="button" aria-label="打开图表工坊" data-action="go" data-value="charts">${icon('cube')}</button>${iconButton('重置均线','chart-options','retry')}`;
    return pageHead('MARKET · PRICE & VOLUME','行情 K 线',`${quoteSource()} · 5 分钟条目按标的供应；分钟线未覆盖的区间不可推断`,
      `${btn('进入选股','go','screen','secondary','filter')}${btn('用公式分析','go','formula','secondary','code')}`)+
      `<div class="market-layout"><section class="panel"><div class="quote-summary"><div><div class="stock-title"><h2>${esc(s?.name||'')}</h2>${pill(quoteCode(s),'outline')}${pill(s?.group||'','blue')}</div><span class="fine">${esc(s?.sector||'')} · 离线历史 K 线</span></div><div style="text-align:right"><strong class="quote-price">${fmt(price,price<20?3:2)}</strong><div class="${cls(change)}"><b>${pct(change*100)}</b> <small>${signed(prev?v.close-prev.close:0,2)}</small></div></div></div>
      <div class="chart-tools"><div class="filter-row" role="group" aria-label="K 线周期">${periodsHtml}</div><div class="filter-row">${chartActions}</div></div><div class="chart-frame"><div class="chart-shell" data-chart-fn="kline" data-period="${aSafe(state.period)}" data-height="322"></div></div><div class="chart-caption"><span><i class="legend-dot" style="color:var(--brand)"></i>MA5</span><span><i class="legend-dot" style="color:var(--yellow-line)"></i>MA10</span><span><i class="legend-dot" style="color:var(--purple-line)"></i>MA20</span><span style="margin-left:auto">成交量 Vol</span></div>
      <div class="panel-foot"><span>${chartSource}</span><span>${outLink((D.sources.market||{}).page||'https://finance.sina.com.cn/stock/','行情来源')}</span></div></section>
      <div class="stack">${panel('行情信息',`<div class="metrics">${[['开盘',fmt(q?.open,q?.open<20?3:2),q?.date],['最高',fmt(q?.high,q?.high<20?3:2),'日内最高'],['最低',fmt(q?.low,q?.low<20?3:2),'日内最低'],['成交量',compact(q?.volume),'原始行情单位']].map(([k,val,sub])=>`<div class="metric"><span class="metric-key">${k}</span><strong>${val}</strong><small>${esc(sub||'')}</small></div>`).join('')}</div><div class="space">${technical()}</div>`,{actions:watchButton(s)+' '+btn(state.chartOptions.ma?'隐藏均线':'显示均线','chart-toggle','ma','secondary','chart')})}
      ${panel('自选与标的',`${tabs(D.groups.slice(0,6),state.group,'market-group',{compact:true,label:'K 线标的筛选'})}<div class="space">${rowsTable((state.group==='自选'?quoteList().filter(x=>state.watch.has(x.symbol)):byGroup()).slice(0,11),{dense:true})}</div>`)}
      ${panel('研究入口',`<div class="stack" style="gap:2px">${D.cards.filter(c=>c.report==='spread').map(c=>`<button class="quick-link" data-action="study" data-value="spread" type="button"><span>${icon('layers')}</span><span><strong>${esc(c.title)}</strong><small>${esc(c.meaning)}</small></span>${icon('right')}</button>`).slice(0,2).join('')}${`<button class="quick-link" data-go="analysis" type="button"><span>${icon('spark')}</span><span><strong>标的研究</strong><small>核查技术形态、数据与风险</small></span>${icon('right')}</button>`}</div>`)}
      </div></div>`;
  }
  register('quotes',quoteView);register('candles',candleView);

  function quoteRun(){
    const s=getStock();if(!s)return;
    const bars=barsFor(s,state.focusPeriod),max=Math.min(360,bars.length),range=bars.slice(-Math.min(90,max));
    const close=range.map(b=>b.close),hma=E.moving(close,5).map((v,i)=>({date:range[i].date,value:v}));
    const p=range.at(-1),prev=range.at(-2);const series=[{name:s.name,data:range.map(b=>({date:b.date,value:b.close})),kind:'line'},
      {name:'MA 5',data:hma,kind:'line'}];
    C.marketSeries.set('focus', {lines:series});return range;
  }
  function indexSparkCard(s,serial){
    const q=qstats(s),d=q?.chg,selected=state.selected===s.symbol;
      return `<button type="button" class="index-tile ${selected?'active':''}" data-action="open-chart" data-value="${esc(s.symbol)}"><span><span class="index-name">${esc(s.name)} ${pill(s.group==='指数'?'指数':s.group,'outline')}</span><strong class="index-value">${fmt(q?.close,q?.close<20?3:2)}</strong><span class="index-meta ${cls(d)}"><b>${pct(d)}</b><span>${esc(s.sector)}</span></span></span><span class="index-spark">${sparkline(s.day.slice(-34).map(x=>x.close),d>=0)}</span></button>`;
  }
  function quoteWorkspace(){
    const p=quoteList();const chosen=state.group==='自选'?p.filter(s=>state.watch.has(s.symbol)):byGroup();
    const indices=p.filter(s=>D.indices.includes(s.symbol)),s=getStock(),b=s?.day||[],change=b.length>1?(b.at(-1).close/b.at(-2).close-1)*100:null;
    const display=chosen.length?chosen:state.stockMode==='snapshot'?p.filter(s=>['沪深A股','创业板','科创板','ETF'].includes(s.group)):p;
    const segment=Object.entries(D.periodLabels).filter(([k])=>['M5','M15','M30','M60','D','W','M'].includes(k));
    state.focusPeriod=state.focusPeriod||'D';
    quoteRun();
    return pageHead('MARKET · DESK','行情报价','列表、自选、联动图表与研究入口 · 本地历史行情来源及日期已标注',btn('导入股票数据','import','stock','secondary','upload'))+
    `<div class="grid4">${indices.map(indexSparkCard).join('')}</div><div class="market-layout space"><div class="stack">${panel('报价列表',`${tabs(D.groups,state.group,'market-group',{label:'市场筛选'})}<div class="panel-body">${rowsTable(display)}</div>`,{sub:quoteSource(),actions:btn('K 线联动','go','candles','tint','candles'),foot:`${display.length} 个${esc(state.group)}标的 · 点击任意行切换右侧分时或 K 线 · 复权方式未独立验证`})}
    ${panel('全市场观察',`<div class="grid2">${indices.map(indexSparkCard).join('')||empty('导入指数行情')}</div>`,{sub:'宽基指数快照'})}</div>
    <div class="stack"><section class="panel"><div class="quote-summary"><div><div class="stock-title"><h2>${esc(s?.name||'')}</h2>${pill(quoteCode(s),'outline')}</div><span class="fine">${esc(s?.sector||'')} · ${esc(s?.group||'')} · ${dateText(b.at(-1)?.date)}</span></div><div style="text-align:right"><strong class="quote-price">${fmt(b.at(-1)?.close,b.at(-1)?.close<20?3:2)}</strong><div class="${cls(change)}">${pct(change)}</div></div></div>
    <div class="chart-tools">${tabs(segment,state.focusPeriod,'focus-period',{compact:true,label:'图表周期'})}${btn('打开 K 线','go','candles','secondary','arrow')}</div><div class="chart-frame"><div class="chart-shell" data-chart-fn="series" data-id="focus" data-height="228"></div></div><div class="chart-caption"><span>${esc(s?.name||'')} · ${D.periodLabels[state.focusPeriod]}</span><span style="margin-left:auto">近 ${Math.min(state.focusPeriod==='D'?90:90,b.length)} 个可用观测</span></div>
    <div class="panel-foot"><span>${esc((D.sources.market||{}).label||'公开市场行情')} · 调整方式待核验</span><span>${outLink((D.sources.market||{}).page||'https://finance.sina.com.cn/stock/','数据源')}</span></div></section>
    ${panel('今日关键观察',`${metrics([['当日收盘',fmt(b.at(-1)?.close,b.at(-1)?.close<20?3:2),dateText(b.at(-1)?.date)],['涨跌幅',pct(change),'对比最近两个日线观测',cls(change)],['成交量',compact(b.at(-1)?.volume),'提供方原始量纲'],['最近 20 日',pct((b.at(-1)?.close/b.at(-21)?.close-1)*100),'累计收盘变化']])}<div class="callout info space">${state.focusPeriod==='D'?'最近一笔行情为公开历史日线快照，不代表实时行情或可执行报价。':'周期图由日线聚合，分钟线仅在供应商确有对应数据时显示。'} 价格复权状态和成交流动性未独立验证。</div>`,{actions:watchButton(s)})}
    ${panel('快捷研究',`<div class="grid2">${[['期限利差','spread','spread'],['拥挤择时','crowd','crowd'],['因子分组','context','factors'],['市场资讯','news','news']].map(([n,v,g])=>`<button class="quick-link" data-${g==='factors'?'go':'action'}="${g==='factors'?'factors':'study'}" data-value="${v}" type="button"><span>${icon('spark')}</span><span><strong>${n}</strong><small>查看方法与本地数据</small></span>${icon('right')}</button>`).join('')}</div>`)}
    </div></div>`;
  }
  register('quotes',quoteWorkspace);register('candles',candleView);
  action('open-stock',v=>C.showStock(v,'candles'));
  action('open-chart',v=>C.showStock(v,'quotes'));
  action('clear-import',()=>{state.stockMode='snapshot';state.imported.stock=null;state.group='沪深A股';state.selected=D.initialWatch[0];C.draw();});
  action('market-source',v=>{state.stockMode=v;if(v==='snapshot'){state.selected=D.initialWatch[0];}C.draw();});
  action('market-group',v=>{state.group=v;C.draw();});
  action('market-source-info',()=>C.dialog('行情数据说明',`<div class="stack"><div class="callout info">${quoteSource()}</div>${C.list([['类别','沪深证券公开历史 K 线'],['日线区间',`${D.market[0]?.day[0]?.date||'—'} 至 ${D.sources.market?.latest||D.day}`],['公开供应','新浪财经 K 线接口'],['复权方式','供应商返回方式，未独立验证'],['实时行情','未接入；没有延时、交易所认证或下单能力。'],['限额','20 个标的。少数标的提供最近交易日 5 分钟 K 线。']])}<p class="fine">宽基指数、板块和行情汇总由本地观察池计算，页面明确显示标的数量和原始来源。价格仅供研究。</p></div>`));
  action('chart-period',v=>{state.period=v;state.chartPeriod=v;C.draw();});
  action('focus-period',v=>{state.focusPeriod=v;C.draw();});
  action('chart-options',()=>{state.chartOptions.ma=!state.chartOptions.ma;C.draw();});
  action('chart-toggle',v=>{if(v==='ma')state.chartOptions.ma=!state.chartOptions.ma;else state.chartOptions[v]=!state.chartOptions[v];C.draw();});

  function cardById(key){return D.cards.find(x=>x.id===key);}
  function selectedCardView(){
    const card=cardById(state.selectedCard);if(!card)return'';
    const rep=D.reports.find(r=>r.id===card.report),counts=rep?.id==='context'?E.pricePanel().length:rep?.id==='spread'?D.yields.length:0;
    return `<section class="panel space"><div class="panel-head"><div><h2>${esc(card.title)}</h2><p>${esc(rep?.firm||'')} · 研报第 ${card.from}–${card.to} 页</p></div>${btn('打开回测','study',card.study,'primary','chart')}</div><div class="panel-body stack"><div class="formula-chip">${esc(card.formula)}</div><p class="fine">${esc(card.meaning)}</p>${C.list([['研究依赖',card.inputs],['样本情况',card.report==='spread'?`${D.yields.length} 条中债历史观测`:card.report==='context'?`离线可计算 ${counts} 条股票横截面`:state.imported[card.report]?.count?`已导入 ${state.imported[card.report].count} 条`: '需要匹配字段的 CSV'],['数据说明',card.coverage]])}<div class="tags">${C.reportSources([card.report])}${pill(card.type,'blue')}${pill('需关注因果时序','amber')}</div></div></section>`;
  }
  register('charts',()=>{
    const s=getStock();const sectors=D.sectors();const p=sectors.map(x=>x.day.at(-1)).filter(Boolean);const latest=p[0]?.date||D.day;
    return pageHead('MARKET · CHART STUDIO','图表工坊','跨周期 K 线、均线副图、预定义多轴结构及手绘笔记。本地行情范围与日期保持可见',btn('选择标的','go','quotes','secondary','search'))+
      tabs([['stock','个股 K 线'],['inspect','三维透视'],['scatter','三轴散点'],['dashboard','自定义面板'],['notes','画线笔记'],['dynamic','动态 UI 工坊']],state.chartsMode,'chart-tab',{free:true,label:'图表模块'})+
      (state.chartsMode==='stock'?`<div class="market-layout"><div class="stack"><section class="panel"><div class="quote-summary"><div><div class="stock-title"><h2>${esc(s?.name||'')}</h2>${pill(quoteCode(s),'outline')}</div><div class="fine">${esc(s?.sector||'')} · ${dateText(s?.day.at(-1)?.date)} · 本地历史数据</div></div><strong class="quote-price">${fmt(s?.day.at(-1)?.close)}</strong></div><div class="chart-tools">${tabs(Object.entries(D.periodLabels).filter(([k])=>['D','W','M','Q','Y','M5','M15','M30','M60'].includes(k)),state.chartPeriod,'focus-period',{compact:true,label:'蜡烛周期'})}${btn('进入行情','go','candles','secondary','chart')}</div><div class="chart-frame"><div class="chart-shell" data-chart-fn="kline" data-period="${aSafe(state.chartPeriod)}" data-height="359"></div></div><div class="panel-foot"><span>${quoteSource()} · 移动平均 ${state.chartOptions.ma?'显示':'隐藏'}</span><button class="table-action" type="button" data-action="chart-options">切换主图均线</button></div></section>${panel('自选标的与图表',rowsTable(quoteList().filter(x=>state.watch.has(x.symbol)),{dense:true}))}</div><div class="stack">${panel('添加本地自选',`${tabs(D.groups,state.group,'market-group',{compact:true,label:'可选股票组'})}<div class="panel-body">${rowsTable(byGroup().filter(x=>['沪深A股','创业板','科创板','ETF'].includes(x.group)).slice(0,10),{dense:true})}</div>`)}${panel('图表设置',`${metrics([['交易标的',esc(s?.name||'')],['日线起始',dateText(s?.day[0]?.date)],['日线截至',dateText(s?.day.at(-1)?.date)],['复权方式','尚未核验']])}<div class="callout warn space">仅提供方确有该周期 K 线时显示分时；高周期由日线聚合生成。缺少的分钟 OHLC 不做伪造。</div>`)}<div class="callout info">MA、MACD 和 KDJ 为基于现有 K 线计算的观察指标，不能单独构成交易结论。</div></div></div>`:
      state.chartsMode==='inspect'?`<div class="layout-two"><div class="stack">${panel('跨标的结构浏览',`<div class="form-grid">${C.label('时间窗','scatter-window',C.select('window','scatter-window',[['30','30 日'],['90','90 日'],['180','180 日']],state.scatterWindow||'90'))}${C.label('时间步','scatter-stride',C.select('stride','scatter-stride',[['5','5 个交易日'],['10','10 个交易日'],['20','20 个交易日']],state.scatterStride||'10'))}</div><div class="chart-frame space"><canvas id="volume-scatter" class="notes-canvas" height="260" style="height:270px;border-style:solid" aria-label="展示标的、时间、收盘水平和对数成交量的可旋转三维图"></canvas></div><div class="filter-row">${iconButton('向左旋转','scatter-turn','left','left')}${iconButton('向右旋转','scatter-turn','right','right')}${pill('横轴：相对日期','outline')}${pill('纵轴：收盘归一化','outline')}${pill('深度：成交量','outline')}</div><div class="fine space">价格和成交量都按标的独立归一，仅展示已载入历史样本。曲线和散点的后退时间由采样步长控制。</div>`,{sub:'原生本地交互投影 · 点击或拖动旋转'})}${panel('样本范围与行业',`${list([['横截面标的',`${currentPool().filter(s=>['沪深A股','创业板','科创板'].includes(s.group)).length} 只个股 / ${sectors.length} 个行业估算`],['历史快照',`${dateText(D.market[0]?.day[0]?.date)} 至 ${dateText(D.sources.market?.latest||D.day)}`],['来源',D.sources.market?.label||'新浪财经公开历史 K 线'],['覆盖情况','不完整 A 股全市场，无法还原完整历史成分']])}`)}<div class="callout warn">不提供逐笔资金流向、机构持仓或实时盘口。成交量轴显示历史观察数据。</div></div>${panel('选定标的历史区间',`<div class="fine">当前选定 <strong>${esc(s?.name||'')}</strong> · ${dateText(s?.day.at(-1)?.date)}</div>`)} </div>`:
      state.chartsMode==='scatter'?`<div class="layout-two"><section class="panel"><div class="panel-head"><div><h2>个股成交量与收益</h2><p>股票横截面散点 · 日期和截面样本同时显示</p></div><div class="row-actions">${pill('公开历史日线','blue')}${btn('切换自选','go','quotes','secondary','search')}</div></div><div class="panel-body"><div class="form-grid">${C.label('观察日','scatter-date',C.field('scatterDate','scatter-date',state.scatterDate||D.sources.market?.latest||D.day,'type="date"'))}${C.label('排序指标','scatter-axis',C.select('axis','scatter-axis',[['volume','成交量'],['change','单日变化'],['range','日内振幅']],state.scatterAxis||'volume'))}${C.label('样本组','scatter-group',C.select('group','scatter-group',[['all','可用全部股票'],['watch','自选']],state.scatterGroup||'all'))}</div><div class="chart-frame space"><canvas id="daily-scatter" class="notes-canvas" height="220" style="height:230px;border-style:solid" aria-label="日期、单日变化、成交量大小的个股横截面图"></canvas></div><div id="scatter-legend" class="chart-caption"></div></div></section><div class="stack">${panel('图表说明',`<div class="callout info">横轴为标的当日涨跌幅，纵轴为归一化成交量。每个点代表一只当日有效交易的标的，鼠标可查看标的、行业和原始日线量。</div><div class="space">${list([['观测日',dateText(state.scatterDate||D.sources.market?.latest||D.day)],['当前股票数',String(currentPool().filter(x=>['沪深A股','创业板','科创板','ETF'].includes(x.group)).length)],['来源','本地下载的历史日线'],['价格复权','未独立核验']])}</div>`,{sub:'结构探索用途'})}${panel('成交量柱形分布',`<div id="volume-bars"></div>`)}</div></div>`:
      state.chartsMode==='notes'?`<div class="layout-two"><section class="panel"><div class="panel-head"><div><h2>${esc(s?.name||'')} · 走势图线笔记</h2><p>鼠标或触屏拖动绘制 · 笔记保存在当前浏览器</p></div>${btn('清除画线','note-clear',s?.symbol,'secondary','retry')}</div><div class="chart-frame"><div class="chart-shell" data-chart-fn="kline" data-period="D" data-height="316"></div></div><canvas id="draw-notes" class="notes-canvas" height="148" style="height:148px;border-top-left-radius:0;border-top-right-radius:0" aria-label="拖动鼠标绘制走势图笔记"></canvas><div class="panel-foot"><span>图线单独呈现为便签层，不会改变 OHLC 或回测输入。</span>${pill('手绘备注','outline')}</div></section><div class="stack">${panel('保存一条文字笔记',`<form data-form="note" class="stack"><label><span class="group-label">笔记内容</span><textarea class="field full" name="text" maxlength="600" placeholder="记录方法、观察和需要核实的事项"></textarea></label><div class="row-actions end"><button class="button primary" type="submit">${icon('save')}保存笔记</button></div></form>`)}${panel('已保存观察',`<div class="stack">${state.notes.filter(x=>x.symbol===s?.symbol).slice(0,8).map(n=>`<article class="factor-item"><div class="factor-item-head"><strong>${dateText(n.date)}</strong>${iconButton('删除笔记','note-delete','trash',n.id,'small')}</div><p>${esc(n.text||'K 线手绘备注')}</p></article>`).join('')||empty('还没有本地笔记','拖动图表下方画线，或新建文字笔记。','note')}</div>`)}</div></div>`:
      state.chartsMode==='dashboard'?`<div class="layout-two"><div class="stack">${panel('拼接观察面板',`<div class="grid2">${(state.dashboardWidgets||['quote','curve','factors','news']).map((k,i)=>{const opt={quote:['行情行情切片','公开行情'],curve:['期限利差','固定收益'],factors:['研报与因子','研究'],news:['公开资讯源','资讯'] }[k];return `<button type="button" class="preset-tile" data-action="dashboard-widget" data-value="${k}"><span class="report-tile-top"><span class="cover-dot ${['','blue','teal','amber'][i%4]}">${['行情','曲','因','资'][i%4]}</span><span><strong>${esc(opt[0])}</strong><small>${esc(opt[1])}</small></span></span>${opt[0]==='期限利差'?`${fmt(((D.yields.at(-1)?.y3||0)-(D.yields.at(-1)?.y1||0))*100)} bp · ${dateText(D.yields.at(-1)?.date)}`:opt[0]==='公开资讯源'?`${D.officialFeeds.length} 个可见公开源`:opt[0]==='行情行情切片'?`${D.market.length} 标的 · ${dateText(D.sources.market?.latest||D.day)}`:`${D.cards.length} 张附源研报卡`}</button>`;}).join('')}</div><div class="fine space">点选模块安排展示次序。面板只显示本地或已标注的公开资料。</div>`,{sub:'轻量本地视图编排'})}${panel('快捷结构',`<div class="row-actions">${btn('看行情','go','quotes','secondary','quotes')}${btn('期限利差','study','spread','secondary','chart')}${btn('选股筛选','go','screen','secondary','filter')}${btn('资讯','go','news','secondary','news')}</div>`)}</div><div class="stack">${panel('当前模块排列',`<ol class="pipeline">${(state.dashboardWidgets||['quote','curve','factors','news']).map((k,i)=>`<li><span class="step-no">${i+1}</span><span>${esc(({quote:'行情报价',curve:'期限利差观察',factors:'研报因子索引',news:'公开资讯源'})[k]||k)}</span>${iconButton('移除模块','dashboard-remove','x',k,'small')}</li>`).join('')}</ol>`)}${panel('使用范围',`<div class="callout warn">尚未连接 CowBuddy 桌面客户端的动态 UI 引擎或账户同步。此处为本地工作区布局。</div>`)}</div></div>`:
      `<div class="layout-two"><section class="panel"><div class="panel-head"><div><h2>自然语言生成轻量操作面板</h2><p>可用的本地组件 · 有字段、有计算和明确数据出处</p></div>${pill('仅本地设计草稿','amber')}</div><div class="panel-body"><form data-form="widget" class="stack"><label><span class="group-label">一句话需求</span><textarea class="field full" name="prompt" maxlength="220" placeholder="例如 组合近月利差和市场成交概览"></textarea></label><div class="row-actions"><label class="inline-field"><span>布局宽度</span><select class="field sm" name="width"><option>舒适</option><option>紧凑</option></select></label><button class="button primary" type="submit">${icon('spark')}组装预览</button></div></form><div id="widget-preview" class="space"></div></div></section><div class="stack">${panel('组件图例',`<div class="stack">${[['quotes','行情与日线'],['yield','利差计算与分位'],['factors','研报方法与出处'],['screen','本地公式与股票池'],['news','公开来源登记']].map(([v,n])=>`<button class="quick-link" type="button" data-action="widget-example" data-value="${v}"><span>${icon('cube')}</span><span><strong>${n}</strong><small>支持直接跳转</small></span>${icon('plus')}</button>`).join('')}</div>`)}${panel('保存到本机',`<div class="callout info">生成内容只包含明示的数据模块、观察口径和本地导航，不会连接网络、创建计划或执行后台任务。</div>`)}</div></div>`);
  });
  // Correct all internal use of the visible group selector above while preserving stable navigation state.
  action('chart-tab',v=>{state.chartsMode=v;C.draw();});
  action('scatter-window',v=>{state.scatterWindow=v;C.draw();});action('scatter-stride',v=>{state.scatterStride=v;C.draw();});
  action('scatter-date',v=>{state.scatterDate=v;C.draw();});action('scatter-axis',v=>{state.scatterAxis=v;C.draw();});action('scatter-group',v=>{state.scatterGroup=v;C.draw();});
  action('scatter-turn',v=>{state.scatterYaw=E.clamp((state.scatterYaw||.62)+(v==='left'?.14:-.14),-2,2);C.draw();});
  action('dashboard-widget',v=>{state.dashboardWidgets=state.dashboardWidgets||['quote','curve','factors','news'];const i=state.dashboardWidgets.indexOf(v);if(i>=0)state.dashboardWidgets.splice(i,1);else state.dashboardWidgets.push(v);C.draw();});
  action('dashboard-remove',v=>{state.dashboardWidgets=(state.dashboardWidgets||['quote','curve','factors','news']).filter(x=>x!==v);C.draw();});
  action('widget-example',v=>{state.widgetPrompt=({quotes:'布局包含股票报价和 K 线。',yield:'布局包含期限利差与分位。',factors:'布局包含研报因子和出处。',screen:'布局包含本地公式筛选。',news:'布局包含公开新闻来源登记。'})[v];C.draw();});
  action('note-clear',v=>{state.notes=state.notes.filter(n=>n.symbol!==v||n.kind!=='drawing');C.persist('notes',state.notes);C.draw();});
  action('note-delete',v=>{state.notes=state.notes.filter(n=>n.id!==v);C.persist('notes',state.notes);C.draw();});
  action('focus-period',v=>{state.focusPeriod=v;C.draw();});
  action('chart-options',()=>{state.chartOptions.ma=!state.chartOptions.ma;C.draw();});
  action('chart-toggle',v=>{state.chartOptions[v]=!state.chartOptions[v];C.draw();});
  action('market-source',v=>{state.stockMode=v;if(v==='snapshot')state.selected=D.initialWatch[0];C.draw();});
  action('clear-import',()=>{state.stockMode='snapshot';state.imported.stock=null;state.selected=D.initialWatch[0];C.draw();});
  form('note',f=>{const val=String(new FormData(f).get('text')||'').trim();if(!val)return;state.notes.unshift({id:`note-${Date.now()}`,symbol:state.selected,date:D.day,text:val.slice(0,600)});state.notes=state.notes.slice(0,70);C.persist('notes',state.notes);C.draw();toast('笔记保存在当前浏览器');});
  form('widget',f=>{const prompt=String(new FormData(f).get('prompt')||'').trim();C.E.check(prompt.length>0,'请先描述希望查看什么');
    const hits=Object.entries({quotes:/行情|报价|指数|股票|K线/,yield:/期限|利差|曲线|国债/,factors:/研报|因子|归因|拥挤/,screen:/公式|选股|策略|筛选/,news:/新闻|资讯|日历|公开源/}).filter(([,re])=>re.test(prompt));
    const names=hits.length?hits.map(x=>x[0]):['quotes','factors'];state.widgetPrompt=prompt;state.widgetResult=names;C.draw();toast('已组装本地组件，不会连接在线模型。');});
  // The chart plugin calls this after each page render. All series are drawn from actual loaded OHLC.
  C.marketSeries=new Map();
  C.archiveRecord=()=>state.lastBacktest||state.lastResearch||null;
  function renderExtraCharts(){
    if(state.chartsMode==='inspect')drawVolume3d();
    if(state.chartsMode==='scatter')drawDailyScatter();
    if(state.chartsMode==='notes')drawNotes();
    if(state.chartsMode==='dynamic'&&state.widgetResult){const host=$('#widget-preview');if(host)host.innerHTML=state.widgetResult.map(x=>`<div class="factor-item"><div class="factor-item-head"><h3>${esc(({quotes:'行情切片',yield:'期限利差',factors:'研究因子',screen:'选股公式',news:'公开资讯源'})[x]||x)}</h3>${C.goButton('查看',({quotes:'quotes',yield:'screen',factors:'factors',screen:'screen',news:'news'})[x]||'quotes','secondary')}</div><p>${esc((D.workflowSteps.find(y=>y.id===x)||D.workflowSteps[0]).desc)}</p></div>`).join('');}
  }
  function canvasSize(canvas){const ratio=Math.min(devicePixelRatio||1,2),w=Math.max(280,canvas.clientWidth),h=canvas.clientHeight||240;canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);return {ctx,w,h};}
  function drawVolume3d(){
    const can=$('#volume-scatter');if(!can)return;const {ctx,w,h}=canvasSize(can);ctx.clearRect(0,0,w,h);
    const pool=currentPool().filter(s=>['沪深A股','创业板','科创板','ETF'].includes(s.group)).slice(0,10),N=Number(state.scatterWindow||'90'),stride=Number(state.scatterStride||'10'),yaw=state.scatterYaw||.61;
    if(!pool.length)return;const data=pool.map(s=>({s,base:s.day.at(-N)?.close||s.day[0]?.close,b:s.day.slice(-N)})).filter(x=>x.base>0);
    const pad=35,scale=Math.min((w-2*pad)/1.6,(h-2*pad)/1.6),cx=w/2,cy=h/2+10;
    const pr=(x,y,z)=>({x:cx+scale*(x*Math.cos(yaw)-z*Math.sin(yaw)),y:cy-scale*(y*.73+x*Math.sin(yaw)*.52+z*Math.cos(yaw)*.52)});
    ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--chart-grid');ctx.lineWidth=1;
    for(let k=0;k<=4;k++){let t=-.65+k*.32,a=pr(t,-.54,-.5),b=pr(t,-.54,.56);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();a=pr(-.65,-.54,t);b=pr(.65,-.54,t);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
    ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--line-strong');
    const orig=pr(-.65,-.54,-.5);for(const q of [[.72,-.54,-.5],[-.65,.55,-.5],[-.65,-.54,.58]]){const p=pr(...q);ctx.beginPath();ctx.moveTo(orig.x,orig.y);ctx.lineTo(p.x,p.y);ctx.stroke();}
    ctx.font='11px system-ui';ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--muted');ctx.fillText('日期 →',Math.max(2,w-68),Math.max(13,orig.y+17));ctx.fillText('收益 ↑',Math.max(3,orig.x-40),26);ctx.fillText('量 ↗',Math.max(2,orig.x+18),Math.max(13,orig.y-4));
    const colors=['var(--brand)','var(--blue)','var(--teal)','var(--amber)','var(--purple-line)'];
    for(let k=0;k<data.length;k++){
      const {s,base,b}=data[k],changes=b.map(v=>(v.close/base-1)),lo=Math.min(-.30,...changes),hi=Math.max(.30,...changes);
      ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue(['--brand','--blue','--teal','--amber','--purple-line'][k%5]).trim();ctx.globalAlpha=.75;ctx.lineWidth=1.45;ctx.beginPath();let started=false;
      for(let j=0;j<b.length;j+=stride){const gain=E.clamp(changes[j],lo,hi),vol=Math.log1p(b[j].volume),z=E.clamp((vol-Math.log(1.05))/11,-.48,.48),p=pr((j/Math.max(1,b.length-1)-.5)*1.15,gain*2.1,z);if(started)ctx.lineTo(p.x,p.y);else{ctx.moveTo(p.x,p.y);started=true;}ctx.fillStyle=ctx.strokeStyle;ctx.globalAlpha=.85;ctx.beginPath();ctx.arc(p.x,p.y,2,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(p.x,p.y);}
      ctx.stroke();ctx.globalAlpha=1;
    }
    const host=can.parentElement;let legend=$('.chart-caption',host.parentElement);if(legend)legend.innerHTML=data.map((x,i)=>`<span style="color:${colors[i%colors.length]}"><i class="legend-dot"></i>${esc(x.s.name)}</span>`).join('');
    if(!can.dataset.bound){can.dataset.bound='1';let down=null;
      can.addEventListener('pointerdown',e=>{down=e.clientX;can.setPointerCapture(e.pointerId);});
      can.addEventListener('pointermove',e=>{if(down==null)return;state.scatterYaw=E.clamp((state.scatterYaw||.61)+(e.clientX-down)*.006,-2,2);down=e.clientX;drawVolume3d();});
      can.addEventListener('pointerup',()=>down=null);can.addEventListener('pointercancel',()=>down=null);
    }
  }
  function drawDailyScatter(){
    const can=$('#daily-scatter');if(!can)return;const {ctx,w,h}=canvasSize(can),date=state.scatterDate||D.sources.market?.latest||D.day;
    const pool=currentPool().filter(s=>!state.scatterGroup||state.scatterGroup!=='watch'||state.watch.has(s.symbol)).filter(s=>['沪深A股','创业板','科创板','ETF'].includes(s.group));
    const rows=pool.flatMap(s=>{const i=s.day.findIndex(b=>b.date===date);if(i<1)return[];const b=s.day[i],p=s.day[i-1],change=b.close/p.close-1,vol=Math.log10(1+b.volume);return [{s,b,change,vol,range:(b.high-b.low)/p.close}];});
    if(!rows.length)return;
    const key=state.scatterAxis||'volume',value=x=>key==='range'?x.range:key==='change'?Math.abs(x.change):x.vol;
    const minX=Math.min(-.03,...rows.map(x=>x.change)),maxX=Math.max(.03,...rows.map(x=>x.change)),minY=Math.min(...rows.map(value)),maxY=Math.max(...rows.map(value)),dx=maxX-minX||1,dy=maxY-minY||1;
    const L=45,R=15,T=15,B=27,ink=getComputedStyle(document.documentElement).getPropertyValue('--chart-line'),muted=getComputedStyle(document.documentElement).getPropertyValue('--muted');ctx.clearRect(0,0,w,h);ctx.font='10px system-ui';
    for(let i=0;i<=4;i++){const y=T+i*(h-T-B)/4;ctx.strokeStyle=ink;ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();const v=maxY-dy*i/4;ctx.fillStyle=muted;ctx.fillText(key==='volume'?v.toFixed(1)+' log':key==='range'?pct(v*100):pct(v*100),3,y+3);}
    const xMap=v=>L+(v-minX)/dx*(w-L-R),yMap=v=>T+(maxY-v)/dy*(h-T-B);const groups=[...new Set(rows.map(r=>r.s.group))];
    const colors=['#ad3445','#315cb2','#128078','#a76d19'];
    rows.forEach(x=>{const color=colors[Math.max(0,groups.indexOf(x.s.group))%colors.length],rad=E.clamp(2.3+Math.log10(Math.max(1,x.b.volume))/4,2.3,5);ctx.fillStyle=color;ctx.globalAlpha=.72;ctx.beginPath();ctx.arc(xMap(x.change),yMap(value(x)),rad,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;});
    $('#scatter-legend').innerHTML=groups.map((g,i)=>`<span style="color:${colors[i%colors.length]}"><i class="legend-dot"></i>${esc(g)}</span>`).join('')+`<span>${rows.length} 个观测</span>`;
    const bins=new Array(7).fill(0),min=Math.min(...rows.map(x=>x.vol)),max=Math.max(...rows.map(x=>x.vol));rows.forEach(x=>bins[Math.min(6,Math.floor((x.vol-min)/(max-min||1)*7))]++);
    $('#volume-bars').innerHTML=`<div class="chart-caption">${bins.map((x,i)=>`<span>${fmt(min+(max-min)*i/7,1)}–${fmt(min+(max-min)*(i+1)/7,1)} <b>${x}</b></span>`).join('')}</div>`;
    if(!can.dataset.bound){can.dataset.bound='1';can.addEventListener('pointermove',ev=>{const rect=can.getBoundingClientRect(),mx=ev.clientX-rect.left,my=ev.clientY-rect.top,nearest=rows.reduce((best,r)=>{const x=L+(r.change-minX)/(maxX-minX||1)*(w-L-R),y=T+(maxY-value(r))/(maxY-minY||1)*(h-T-B),d=(x-mx)**2+(y-my)**2;return d<best.d?{r,d,x,y}:best},{d:Infinity});let t=$('#scatter-tooltip');if(!t){t=document.createElement('div');t.id='scatter-tooltip';t.className='chart-tooltip';can.parentElement.style.position='relative';can.parentElement.append(t);}if(nearest.d>750){t.hidden=true;return;}t.innerHTML=`<strong>${esc(nearest.r.s.name)}</strong>${esc(nearest.r.s.symbol)} · 涨跌 ${pct(nearest.r.change*100)} · 成交量 ${esc(compact(nearest.r.b.volume))}`;t.hidden=false;t.style.left=`${Math.min(can.parentElement.clientWidth-t.offsetWidth-5,Math.max(3,mx+8))}px`;t.style.top=`${Math.max(2,my-23)}px`;},{passive:true});can.addEventListener('pointerleave',()=>{const t=$('#scatter-tooltip');if(t)t.hidden=true;},{passive:true});}
  }
  function drawNotes(){
    const c=$('#draw-notes'),s=getStock();if(!c)return;
    const {ctx,w,h}=canvasSize(c),existing=state.notes.find(v=>v.symbol===s?.symbol&&v.kind==='drawing');
    if(existing?.points?.length>=2){const p=existing.points;ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--brand').trim();ctx.lineWidth=2;ctx.lineJoin='round';ctx.beginPath();p.forEach((v,i)=>i?ctx.lineTo(v[0]*w,v[1]*h):ctx.moveTo(v[0]*w,v[1]*h));ctx.stroke();}
    if(!c.dataset.bound){c.dataset.bound='1';let points=[];const coord=e=>{const r=c.getBoundingClientRect();return [E.clamp((e.clientX-r.left)/r.width,0,1),E.clamp((e.clientY-r.top)/r.height,0,1)];};c.addEventListener('pointerdown',ev=>{points=[coord(ev)];c.setPointerCapture(ev.pointerId);ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--brand').trim();ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(points[0][0]*w,points[0][1]*h);});c.addEventListener('pointermove',ev=>{if(!c.hasPointerCapture(ev.pointerId))return;const p=coord(ev);points.push(p);ctx.lineTo(p[0]*w,p[1]*h);ctx.stroke();});c.addEventListener('pointerup',()=>{if(points.length>2){state.notes=state.notes.filter(v=>v.symbol!==s?.symbol||v.kind!=='drawing');state.notes.unshift({id:`draw-${Date.now()}`,symbol:s?.symbol,date:D.day,kind:'drawing',points:points.slice(-800)});C.persist('notes',state.notes);}});}
  }
  const oldMount=root.CBCharts.mount;root.CBCharts.mount=host=>{oldMount(host);renderExtraCharts();};
  const helpers=root.CB;root.CB.archiveRecord=()=>state.lastBacktest||state.lastResearch||null;
  // Connect chart-grid navigation to the active market symbol with one stable route handler.
})(globalThis);
