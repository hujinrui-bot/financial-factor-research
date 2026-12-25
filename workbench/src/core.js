(function(root){
  'use strict';
  const E=root.CBEngine,D=root.CBData;
  const $=(q,ctx=document)=>ctx.querySelector(q), $$=(q,ctx=document)=>[...ctx.querySelectorAll(q)];
  const esc=(x='')=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const a=esc, icons={
    quotes:'<path d="M4 5h16v14H4zM4 10h16M4 14h16M10 5v14M15 10v9"/>',candles:'<path d="M6 3v4m0 7v6m6-17v8m0 6v4m6-17v3m0 6v8"/><path d="M4.5 7h3v7h-3zm6 4h3v6h-3zm6-4h3v6h-3z"/>',
    filter:'<path d="M4 5h16l-6 7v5l-4 2v-7z"/>',code:'<path d="m8 6-5 6 5 6m8-12 5 6-5 6m-2-15-4 18"/>',layers:'<path d="m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
    spark:'<path d="m12 2 1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2zm6 14v6m-3-3h6M4 3v4M2 5h4"/>',chat:'<path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm2 5h10m-10 4h7"/>',news:'<path d="M4 4h13v15H6a2 2 0 0 1-2-2zm13 4h3v9a2 2 0 0 1-2 2h-1M7 8h7m-7 4h7m-7 4h4"/>',
    chart:'<path d="M4 4v16h16M7 15l4-5 4 2 5-6"/>',python:'<path d="M11 4h5a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-5m2 8H8a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h5M6 15H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h9m5 2h2a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-9"/>',bot:'<rect x="4" y="7" width="16" height="13" rx="3"/><path d="M12 3v4m-4 5h1m6 0h1m-6 4h4m-12-4v4m20-4v4"/>',
    search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>', upload:'<path d="M4 16v4h16v-4M12 16V4m-5 5 5-5 5 5"/>', download:'<path d="M4 16v4h16v-4M12 4v12m-5-5 5 5 5-5"/>',
    moon:'<path d="M20 14A8 8 0 0 1 10 4a8.2 8.2 0 1 0 10 10Z"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/>',
    star:'<path d="m12 3 2.6 5.9 6.4.7-4.8 4.3 1.3 6.3-5.5-3.2-5.5 3.2 1.3-6.3L3 9.6l6.4-.7z"/>',arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',right:'<path d="m9 5 7 7-7 7"/>',left:'<path d="m15 5-7 7 7 7"/>',plus:'<path d="M12 5v14M5 12h14"/>',x:'<path d="m6 6 12 12m0-12L6 18"/>',check:'<path d="m4 12 5 5L20 6"/>',
    file:'<path d="M6 3h8l4 4v14H6zm8 0v5h4M9 12h6m-6 4h6"/>',activity:'<path d="M3 12h4l3-6 4 12 3-6h4"/>',clock:'<circle cx="12" cy="12" r="8"/><path d="M12 8v5l3 2"/>',settings:'<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="1.5" fill="currentColor"/><circle cx="15" cy="12" r="1.5" fill="currentColor"/><circle cx="10" cy="17" r="1.5" fill="currentColor"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
    database:'<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v13c0 1.6 3.3 3 7.5 3s7.5-1.4 7.5-3v-13m-15 6.5c0 1.6 3.3 3 7.5 3s7.5-1.4 7.5-3"/>',link:'<path d="M13 4h7v7m0-7-9 9m7 1v6H4V6h6"/>',calendar:'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4m8-4v4m-7 7h1m4 0h1"/>',
    play:'<path d="m7 4 13 8-13 8z"/>',copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8v.01"/>',retry:'<path d="M20 10a8 8 0 1 0-1.6 7.8M20 5v5h-5"/>',save:'<path d="M5 4h12l3 3v13H4V4zm2 0v6h9V4m-9 16v-6h10v6"/>',
    upper:'<path d="m6 15 6-6 6 6"/>',lower:'<path d="m6 9 6 6 6-6"/>',cube:'<path d="m12 3 8 5v8l-8 5-8-5V8zm0 9 8-4m-8 4-8-4m8 4v9"/>',note:'<path d="M7 21H4V4h13v5m-9 3 8-8 4 4-8 8-5 1z"/>',trash:'<path d="M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14m-8 4v6m4-6v6"/>'
  };
  const icon=(name,cls='')=>`<svg aria-hidden="true" class="icon ${esc(cls)}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]||icons.file}</svg>`;
  const nav=[['科学 AI 研究', [['overview','研究总览','layers'],['science','科学 AI 方法','spark'],['data','原始数据浏览','database']]],
    ['证据与验证', [['annual','财报与原始证据','file'],['definitions','研报定义定位','search'],['experiment','跨批复验','activity'],['forecast','模型训练对照','chart'],['lab','文档提取与复核','code']]],
    ['市场', [['quotes','行情报价','quotes','行情'],['candles','行情 K 线','candles'],['charts','图表工坊','cube'],['news','市场资讯','news']]],
    ['策略研究',[['screen','选股与回测','filter'],['formula','公式 IDE','code'],['factors','研报因子','layers'],['analysis','AI 智能分析','spark']]],
    ['投研协作',[['chat','投研对话','chat'],['bots','投研机器人','bot'],['python','Python 环境','python']]]];
  const routeNames=Object.fromEntries(nav.flatMap(([,links])=>links.map(([key,label])=>[key,label])));
  const handlers={}, forms={}, pages={};
  const token=$('meta[name="cowbuddy-session"]')?.content||'';
  const load=(key,defaultValue)=>{try{const v=localStorage.getItem('cowbuddy-workbench-'+key);return v?JSON.parse(v):defaultValue;}catch{return defaultValue;}};
  const save=(key,v)=>{try{localStorage.setItem('cowbuddy-workbench-'+key,JSON.stringify(v));return true;}catch{return false;}};
  const state={route:'quotes',selected:D.initialWatch[0]||D.market[0]?.symbol,group:'沪深A股',period:'D',focusPeriod:'D',chartPeriod:'D',
    chartOptions:{ma:true,vol:true,macd:true},watch:new Set(load('watch',D.initialWatch)),theme:load('theme','light'),sort:{key:'base',dir:1},
    customFormulas:load('formulas',[]),factorBook:new Set(load('factors',[])),reports:load('reports',[]),notes:load('notes',[]),
    calendarEvents:load('events',[]),team:load('team',[]),imported:{},session:!!token,runtime:null,
    analysisMode:'agent',sessions:load('sessions',[]),activeSession:'',botResults:load('bot-results',[]),followUps:[],study:'spread',screenMode:'strategy',screenResult:null,screenDirty:false,
    screenCode:D.formulas.find(x=>x.id==='trend').code,screenFormula:'trend',screenGroup:'',stockMode:'snapshot',
    formula:{id:'ma20',name:D.formulas[0].name,code:D.formulas[0].code,type:'主图',systemFilter:'all',search:'',prompt:'',result:null},
    focusReport:'spread',factorFilter:'reports',factorQuery:'',factorSelected:null,uploadCandidates:[],
    newsMode:'brief',chartsMode:'stock',botMode:'single',bot:'brief',botSteps:load('bot-steps',['overview','spread','factor'])};

  function fmt(value,digits=2) {return E.num(value)?value.toLocaleString('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:digits}):'—';}
  function plain(value,digits=2){return E.num(value)?value.toFixed(digits):'—';}
  function signed(value,digits=2,unit=''){return E.num(value)?`${value>0?'+':''}${fmt(value,digits)}${unit}`:'—';}
  function pct(value,digits=2){return signed(value,digits,'%');}
  function compact(v){if(!E.num(v))return '—';return Math.abs(v)>=1e8?fmt(v/1e8,2)+'亿':Math.abs(v)>=1e4?fmt(v/1e4,2)+'万':fmt(v,0);}
  const cls=v=>!E.num(v)||v===0?'neutral':v>0?'up':'down';
  const dateText=d=>d?String(d).slice(0,10):'—';
  const quoteCode=s=>s?.computed?'样本板块':String(s?.symbol||'').toUpperCase();
  const btn=(title,act,data='',style='secondary',ico='')=>`<button class="button ${style}" type="button" data-action="${a(act)}" ${data!==''?`data-value="${a(data)}"`:''}>${ico?icon(ico):''}${esc(title)}</button>`;
  const iconButton=(title,act,ico,data='',extra='')=>`<button class="icon-button ${a(extra)}" type="button" aria-label="${a(title)}" title="${a(title)}" data-action="${a(act)}" data-value="${a(data)}">${icon(ico)}</button>`;
  const pill=(text,tone='')=>`<span class="pill ${a(tone)}">${esc(text)}</span>`;
  const goButton=(label,to,style='secondary',ico='arrow')=>btn(label,'go',to,style,ico);
  const empty=(title,detail='',ico='file')=>`<div class="empty">${icon(ico)}<strong>${esc(title)}</strong>${detail?`<span>${esc(detail)}</span>`:''}</div>`;
  const panel=(title,body,{sub='',actions='',foot='',className='',headClass='',plainBody=false}={})=>`<section class="panel ${a(className)}"><div class="panel-head ${a(headClass)}"><div><h2>${esc(title)}</h2>${sub?`<p>${esc(sub)}</p>`:''}</div>${actions?`<div class="row-actions end">${actions}</div>`:''}</div>${plainBody?body:`<div class="panel-body">${body}</div>`}${foot?`<div class="panel-foot">${foot}</div>`:''}</section>`;
  const pageHead=(key,title,detail,actions='')=>`<header class="page-head"><div><div class="eyebrow">${esc(key)}</div><h1>${esc(title)}</h1><p>${esc(detail)}</p></div>${actions?`<div class="page-actions">${actions}</div>`:''}</header>`;
  const tabs=(items,current,action,options={})=>`<div class="${options.compact?'segmented':'tabs'} ${options.free?'free':''}" role="group" aria-label="${a(options.label||'切换视图')}">${items.map(x=>{const [k,v]=typeof x==='string'?[x,x]:x;return `<button type="button" class="tab" aria-pressed="${k===current}" data-action="${a(action)}" data-value="${a(k)}">${esc(v)}</button>`;}).join('')}</div>`;
  const metrics=entries=>`<div class="metrics">${entries.map(([key,val,sub,tone])=>`<div class="metric"><span class="metric-key">${esc(key)}</span><strong class="${a(tone||'')}">${esc(val)}</strong>${sub?`<small>${esc(sub)}</small>`:''}</div>`).join('')}</div>`;
  const label=(name,id,inside)=>`<label${id?` for="${a(id)}"`:''}><span class="group-label">${esc(name)}</span>${inside}</label>`;
  const field=(name,id,val,attrs='')=>`<input class="field full" id="${a(id)}" name="${a(name)}" value="${a(val)}" ${attrs}>`;
  const select=(name,id,options,active)=>`<select class="field" name="${a(name)}" id="${a(id)}">${options.map(x=>{const[k,v]=Array.isArray(x)?x:[x,x];return `<option value="${a(k)}"${String(k)===String(active)?' selected':''}>${esc(v)}</option>`;}).join('')}</select>`;
  const list=entries=>`<dl class="stat-list">${entries.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
  function http(link){try{const u=new URL(link);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)return u.href;}catch{}return '';}
  function outLink(link,text){const safe=http(link);return safe?`<a href="${a(safe)}" target="_blank" rel="noopener noreferrer">${esc(text)} ${icon('link')}</a>`:esc(text);}
  function sourceReport(id,page,title='原研报'){
    const path=D.paths[id];
    if(!path&&!token){const link=id==='crowd'?'#definitions':'#factors';return `<a href="${link}">${esc(title)} · 研究出处</a>`;}
    const link=path||`/reference/${encodeURIComponent(id)}`;
    return `<a href="${a(link+(page?'#page='+Number(page):''))}" target="_blank" rel="noopener noreferrer">${esc(title)} ${icon('link')}</a>`;
  }
  function currentPool(){return state.stockMode==='import'&&state.imported.stock?state.imported.stock.rows:D.market;}
  function quoteList(){const p=currentPool();return state.stockMode==='snapshot'?[...p,...D.sectors(p)]:p;}
  function getStock(key=state.selected){const p=quoteList();return p.find(s=>s.symbol===key)||p.find(s=>s.group==='沪深A股')||p[0];}
  function qstats(s){const b=s?.day?.at(-1),p=s?.day?.at(-2);return b?{...b,previous:p?.close,chg:p?(b.close/p.close-1)*100:null,abs:p?b.close-p.close:null}:null;}
  function allFormulas(){return [...D.formulas.map(v=>({...v,system:true})),...state.customFormulas];}
  function todayDisplay(){return D.day.replaceAll('-','.');}
  function stamp(){return new Date().toLocaleString('zh-CN',{hour12:false});}
  function persist(key,v){if(!save(key,v))toast('浏览器未能保存到磁盘。本次打开期间的数据仍保留。','error');}
  function toast(text,variant=''){
    const node=document.createElement('div');node.className='toast '+variant;node.textContent=String(text);$('#toasts').append(node);
    while($('#toasts').children.length>3)$('#toasts').firstElementChild.remove();
    root.setTimeout(()=>node.remove(),4200);
  }
  function download(filename,text,type='text/plain;charset=utf-8'){
    const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),e=document.createElement('a');e.href=url;e.download=filename;
    document.body.append(e);e.click();e.remove();root.setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function csvFile(filename,rows){download(filename,'\uFEFF'+E.makeCSV(rows),'text/csv;charset=utf-8');}
  function markdown(filename,text){download(filename,text,'text/markdown;charset=utf-8');}
  function archive(title,body,{type='研究',key=''}={}){
    const id='report-'+Date.now().toString(36)+'-'+Math.floor(Math.random()*100000).toString(36);
    const row={id,title,body,type,key,date:stamp()};state.reports=[row,...state.reports].slice(0,30);persist('reports',state.reports);state.reportId=id;return row;
  }
  function resultMarkdown(title,fields,notes=[]){
    return `# ${title}\n\n${fields.map(([k,v])=>`- **${k}** ${v}`).join('\n')}\n\n${notes.map(v=>`- ${v}`).join('\n')}\n`;
  }
  function setTheme(theme){state.theme=theme==='dark'?'dark':'light';document.documentElement.dataset.theme=state.theme;$('#theme-button').innerHTML=icon(state.theme==='dark'?'sun':'moon')+(state.theme==='dark'?'浅色模式':'深色模式');}
  function menu(open){$('#sidebar').classList.toggle('open',open);$('#mobile-overlay').hidden=!open;$('#mobile-menu').setAttribute('aria-expanded',String(open));}
  function drawNav(){
    $('#language-switch').href=(root.CBEnvironment?.mode==='local'?'workbench-en.html':'en.html')+'#'+state.route;
    $('#navigation').innerHTML=nav.map(([name,links])=>`<div><div class="nav-group-label">${esc(name)}</div>${links.map(([k,l,i,code])=>`<button type="button" class="nav-entry" data-go="${a(k)}" ${state.route===k?'aria-current="page"':''}>${icon(i)}<span>${esc(l)}</span>${code?`<span class="nav-code">${esc(code)}</span>`:''}</button>`).join('')}</div>`).join('');
    $('#crumb').textContent=routeNames[state.route];
    $('#connection-text').textContent=root.CBEnvironment?.mode==='local'?'本机研究服务':'公开研究归档';
    $('#status-button').innerHTML='<span class="status-dot"></span><span>'+(root.CBEnvironment?.mode==='local'?'本机计算':'公开展示')+'</span>';
    const s=currentPool(), d=s.reduce((m,x)=>x.day.at(-1)?.date>m?x.day.at(-1).date:m,'');
    $('#footer-status').textContent=`${state.stockMode==='import'?'已导入行情':'历史快照'}${d?' · '+d:''}`;
    $('#header-import').innerHTML=icon('upload')+'<span>导入数据</span>';
    document.body.dataset.page=state.route;
  }
  function draw(){
    drawNav();const v=pages[state.route];const target=$('#content');
    if(!v)target.innerHTML=pageHead('WORKBENCH',routeNames[state.route]||'工作台','本地研究工作台')+empty('模块正在准备');
    else {
      try{target.innerHTML=v();}
      catch(error){
        console.error('CowBuddy page failed',state.route,error);
        target.innerHTML=pageHead('WORKBENCH',routeNames[state.route]||'本地研究','')+`<div class="callout error" role="alert">此页面当前无法绘制。${esc(error?.message||'请重新载入工作台。')}</div>`;
      }
    }
    root.CBCharts?.mount(target);
  }
  function go(route,options={}){
    if(!routeNames[route])route=root.CBEnvironment?.defaultRoute||'quotes';
    const changed=route!==state.route;state.route=route;menu(false);draw();
    if(options.history!==false&&location.hash!==`#${route}`)history.pushState({},'',`#${route}`);
    if(changed){root.scrollTo(0,0);if(options.focus)$('#content').focus({preventScroll:true});}
  }
  function dialog(title,body,foot=''){
    const node=$('#global-dialog');if(node.open)node.close();
    node.innerHTML=`<header class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${iconButton('关闭','dialog-close','x')}</header><div class="dialog-body">${body}</div>${foot?`<footer class="dialog-foot">${foot}</footer>`:''}`;
    node.showModal();return node;
  }
  function closeDialog(){const v=$('#global-dialog');if(v.open)v.close();}
  function searchHTML(q){
    const query=q.trim().toLowerCase();
    const filtered=[...currentPool().filter(s=>!query||`${s.symbol} ${s.name} ${s.sector}`.toLowerCase().includes(query)).slice(0,query?6:3).map(s=>[s.name,quoteCode(s),'search-stock',s.symbol,'行情']),
      ...D.cards.filter(c=>query&&`${c.title} ${c.type} ${D.reports.find(r=>r.id===c.report).firm}`.toLowerCase().includes(query)).slice(0,6).map(c=>[c.title,c.type,'search-factor',c.id,'因子']),
      ...Object.entries(routeNames).filter(([key,title])=>!query||`${key} ${title}`.toLowerCase().includes(query)).slice(0,query?5:4).map(([key,title])=>[title,'工作台功能','search-route',key,'功能'])];
    return filtered.length?filtered.map(([name,sub,act,value,tag])=>`<button type="button" class="search-row" data-action="${a(act)}" data-value="${a(value)}"><span><strong>${esc(name)}</strong><small>${esc(sub)}</small></span>${pill(tag,'outline')}${icon('right')}</button>`).join(''):empty('没有找到匹配项','可以尝试标的代码、研报机构、因子名称或功能。','search');
  }
  function openSearch(){const node=dialog('搜索工作台',`<input class="field full" id="global-search-box" type="search" placeholder="例如 600519、期限利差、公式" aria-label="搜索关键字" autocomplete="off"><div id="search-results" class="search-list space">${searchHTML('')}</div>`);$('#global-search-box',node).focus();}

  const importKinds={
    stock:{name:'股票 / ETF 日线',columns:'date,symbol,open,high,low,close,volume,name,group,sector',details:'日期 YYYY-MM-DD；价格和成交量须为数字。名称、组别、行业可省略。导入后成为当前行情数据集。'},
    yield:{name:'国债收益率曲线',columns:'date,y03m,y06m,y1,y3,y5,y7,y10,y30',details:'收益率填百分数，例如 1.25，避免写成 0.0125 或 1.25%。须包含要比较的两个期限。'},
    crowd:{name:'国债期货拥挤度',columns:'date,contract,open,close,sc1,sc2',details:'可导入已计算好的两路日度拥挤度，取值 -1 到 1。也可导入已对齐的会员表。'},
    members:{name:'对齐后的期货会员表',columns:'date,contract,member,volume,long,short,delta_long,delta_short,total_volume,total_oi,total_change,open,close',details:'先按报告口径对齐三榜，合并余项，指定每日唯一主力合同。每个日期和会员组合仅一条记录。'},
    attrib:{name:'国开国债归因曲线',columns:'date,cgb10,cdb10,dr007,hs300,supply,funds,dxy,us10',details:'收益率填百分数。supply 为国开累计净发行，funds 为债基合计净值。后两列只在扩展模型里使用。'},
    context:{name:'股票横截面情景因子',columns:'date,realized_on,symbol,feature,alpha_a,alpha_b,forward_return',details:'收益用小数，0.02 表示 2%。realized_on 为收益可见日期，需晚于因子日期。每期两组各需至少 4 个标的。'},
    news:{name:'市场资讯 / 事件',columns:'date,title,source,url,summary,tag',details:'日期 YYYY-MM-DD。标题与来源必填。可选来源链接、简介和分类。所有内容以导入资料标识。'},
  };
  function template(kind){
    const top=importKinds[kind]?.columns;let sample;
    if(kind==='stock')sample=['2026-12-21,SAMPLE,9.8,10.5,9.5,10.2,200000,样例证券,沪深A股,示例','2026-12-22,SAMPLE,10.3,11,10,10.6,240000,样例证券,沪深A股,示例'];
    if(kind==='yield')sample=['2026-12-21,1.00,1.02,1.04,1.13,1.28,1.36,1.53,1.94','2026-12-22,1.01,1.03,1.05,1.15,1.29,1.37,1.54,1.95'];
    if(kind==='crowd')sample=['2026-12-21,T_DEMO,103,103.1,0.05,0.07','2026-12-22,T_DEMO,103.1,102.9,-0.12,-0.08'];
    if(kind==='members')sample=['2026-12-21,T_DEMO,样例会员,120,40,16,2,-1,20000,30000,1200,103,103.1'];
    if(kind==='attrib')sample=['2026-12-21,1.52,1.66,1.45,4000,1200,60000,102,4.12','2026-12-22,1.53,1.67,1.43,4020,1220,60100,101.8,4.13'];
    if(kind==='context')sample=['2026-12-21,2026-12-22,SAMPLE,5.7,0.02,-0.04,0.006','2026-12-21,2026-12-22,SAMPLE2,7.2,-0.02,0.11,-0.003'];
    if(kind==='news')sample=['2026-12-22,样例事件,示例来源,https://www.cffex.com.cn/,此行仅演示列格式,期货'];
    return '\uFEFF'+top+'\r\n'+(sample||[]).join('\r\n')+'\r\n';
  }
  function openImport(kind='stock'){
    if(!importKinds[kind])kind='stock';const k=importKinds[kind];
    dialog('导入本地数据',`<form data-form="import" class="stack"><div class="form-grid">${label('数据类型','import-kind',select('kind','import-kind',Object.entries(importKinds).map(([v,x])=>[v,x.name]),kind))}</div><div class="callout info" id="import-details">${esc(k.details)}</div><code class="formula-chip" id="import-columns">${esc(k.columns)}</code><label><span class="group-label">CSV 文件</span><input class="file-input" name="file" id="csv-file" type="file" accept=".csv,.txt,text/csv" required></label><div class="fine">支持 UTF-8 或 GB18030。文件仅在本机处理，导入数据保留至当前页面关闭。</div><div class="row-actions"><button class="button primary" type="submit">${icon('upload')}导入并校验</button>${btn('下载格式示例','import-template','','secondary','download')}</div><div id="import-error" aria-live="polite"></div></form>`);
  }
  async function decode(file){
    E.check(file&&file.size>0,'请选择非空文件');E.check(file.size<=14*1024*1024,'单个文件最大 14 MB');
    const bytes=await file.arrayBuffer();try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return new TextDecoder('gb18030',{fatal:true}).decode(bytes);}
  }
  async function doImport(form){
    const data=new FormData(form),kind=data.get('kind'),file=data.get('file'),err=$('#import-error');
    try {
      const rows=E.parseCSV(await decode(file)), entry={rows,name:file.name,count:rows.length};
      if(kind==='stock'){entry.rows=E.stockRows(rows);state.stockMode='import';state.group='沪深A股';state.selected=entry.rows[0].symbol;state.screenResult=null;}
      if(kind==='yield'){entry.rows=E.yieldRows(rows);state.researchSpread=null;}
      if(kind==='crowd'||kind==='members'){entry.rows=E.crowdRows(rows);state.researchCrowd=null;}
      if(kind==='context'){entry.rows=E.panelRows(rows);state.researchContext=null;}
      if(kind==='attrib'){E.attribRows(rows);state.researchAttrib=null;}
      if(kind==='news'){entry.rows=rows.map(x=>{E.readDate(x.date);E.check(x.title&&x.source,'资讯标题和来源必填');return {...x,url:http(x.url)};});}
      state.imported[kind==='members'?'crowd':kind]=entry;
      const study={yield:'spread',crowd:'crowd',members:'crowd',attrib:'attrib',context:'context'}[kind];
      closeDialog();
      if(study){state.study=study;state.screenMode='research';go('screen');}
      else if(kind==='news')go('news');
      else if(kind==='stock')go('quotes');
      else draw();
      toast(`已读入 ${rows.length} 条记录 · ${file.name}`);
    } catch(ex){err.innerHTML=`<div class="callout error" role="alert">${esc(ex.message)}</div>`;}
  }
  async function api(path,options={}){
    E.check(token,'离线页面未启用本地助手');
    const response=await fetch(path,{...options,headers:{'X-CowBuddy-Session':token,...options.headers}});
    const v=await response.json();if(!response.ok)throw new Error(v.error||'本地助手返回错误');return v;
  }
  const register=(name,view)=>{pages[name]=view;};
  const action=(name,fn)=>{handlers[name]=fn;};
  const form=(name,fn)=>{forms[name]=fn;};
  function showStock(symbol,to='candles') {state.selected=symbol;go(to);}
  function changeStudy(study){if(!['spread','crowd','attrib','context'].includes(study))throw new Error('未知研究模块。');state.study=study;state.screenMode='research';go('screen');}
  function reportSources(ids){return `<div class="tags">${ids.map(id=>{const r=D.reports.find(x=>x.id===id);return r?sourceReport(id,1,r.firm+' · '+r.name):'';}).join('')}</div>`;}

  action('go',v=>go(v,{focus:true}));action('dialog-close',closeDialog);action('import',v=>openImport(v));
  action('import-template',()=>{const v=$('#import-kind').value;download(`cowbuddy-${v}-template.csv`,template(v),'text/csv;charset=utf-8');});
  action('search-stock',v=>{closeDialog();showStock(v);});action('search-route',v=>{closeDialog();go(v,{focus:true});});
  action('search-factor',v=>{closeDialog();const c=D.cards.find(x=>x.id===v);if(c){state.focusReport=c.report;state.factorFilter='reports';state.factorSelected=v;state.factorQuery='';go('factors');}});
  action('watch',v=>{if(state.watch.has(v))state.watch.delete(v);else state.watch.add(v);persist('watch',[...state.watch]);draw();});
  action('study',changeStudy);
  form('import',doImport);

  function start(){
    setTheme(state.theme);$('#search-icon').innerHTML=icon('search');$('#mobile-menu').innerHTML=icon('menu');
    $('#mobile-menu').addEventListener('click',()=>menu(!$('#sidebar').classList.contains('open')));$('#mobile-overlay').addEventListener('click',()=>menu(false));
    $('#theme-button').addEventListener('click',()=>{setTheme(state.theme==='dark'?'light':'dark');persist('theme',state.theme);draw();});
    $('#search-button').addEventListener('click',openSearch);
    $('#header-import').addEventListener('click',()=>openImport(state.route==='news'?'news':state.route==='screen'&&state.screenMode==='research'?({spread:'yield',crowd:'crowd',attrib:'attrib',context:'context'}[state.study]||'stock'):'stock'));
    document.addEventListener('click',async ev=>{
      const target=ev.target.closest('[data-go],[data-action]');
      if(!target||target.disabled)return;
      if(target.dataset.go){if(target.dataset.value&&quoteList().some(s=>s.symbol===target.dataset.value))state.selected=target.dataset.value;go(target.dataset.go,{focus:true});return;}
      const run=handlers[target.dataset.action];
      if(!run)return;
      try{await run(target.dataset.value??'',target,ev);}catch(ex){toast(ex.message,'error');}
    });
    document.addEventListener('submit',async ev=>{
      const frm=ev.target;if(!frm.dataset.form||!forms[frm.dataset.form])return;
      ev.preventDefault();try{await forms[frm.dataset.form](frm,ev);}catch(ex){toast(ex.message,'error');}
    });
    document.addEventListener('input',ev=>{if(ev.target.id==='global-search-box')$('#search-results').innerHTML=searchHTML(ev.target.value);});
    document.addEventListener('change',ev=>{if(ev.target.id==='import-kind'){const k=importKinds[ev.target.value];$('#import-details').textContent=k.details;$('#import-columns').textContent=k.columns;}});
    document.addEventListener('keydown',ev=>{
      if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='k'){ev.preventDefault();openSearch();}
      else if(ev.key==='Escape')menu(false);
      else if(ev.key==='Enter'&&ev.target.id==='global-search-box'){ev.preventDefault();$('#search-results button')?.click();}
      else if(ev.key==='ArrowDown'&&ev.target.id==='global-search-box'){ev.preventDefault();$('#search-results button')?.focus();}
    });
    $('#global-dialog').addEventListener('click',ev=>{if(ev.target===$('#global-dialog')){const r=ev.target.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)closeDialog();}});
    root.addEventListener('popstate',()=>go(location.hash.slice(1)||root.CBEnvironment?.defaultRoute||'quotes',{history:false}));
    root.addEventListener('hashchange',()=>{const requested=location.hash.slice(1)||root.CBEnvironment?.defaultRoute||'quotes';if(requested!==state.route)go(requested,{history:false});});
    go(location.hash.slice(1)||root.CBEnvironment?.defaultRoute||'quotes',{history:false});
    if(token)api('/api/runtime').then(v=>{state.runtime=v;if(state.route==='python')draw();else drawNav();}).catch(()=>{});
  }
  root.CB={E,D,$,$$,esc,a,icon,nav,routeNames,state,fmt,plain,signed,pct,compact,cls,dateText,quoteCode,
    btn,iconButton,pill,goButton,empty,panel,pageHead,tabs,metrics,label,field,select,list,http,outLink,sourceReport,
    currentPool,quoteList,getStock,qstats,allFormulas,todayDisplay,stamp,persist,toast,download,csvFile,markdown,archive,resultMarkdown,
    draw,go,dialog,closeDialog,openSearch,openImport,decode,api,token,register,action,form,showStock,changeStudy,reportSources,start};
})(globalThis);
