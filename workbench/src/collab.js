(function(root){
  'use strict';
  const C=root.CB,{E,D,state,$,$$,esc,icon,iconButton,btn,pill,panel,pageHead,tabs,metrics,fmt,plain,signed,pct,cls,dateText,currentPool,getStock,empty,download,csvFile,markdown,archive,toast,register,action,form}=C;
  const availableBots=D.bots;
  function chatSessions(){return Array.isArray(state.sessions)?state.sessions:[];}
  function activeSession(){
    let id=state.activeSession,session=chatSessions().find(x=>x.id===id);
    if(!session){session={id:`chat-${Date.now().toString(36)}`,title:'新的本地研究',messages:[],date:new Date().toISOString()};state.sessions=[session,...chatSessions()].slice(0,14);state.activeSession=session.id;}
    return session;
  }
  function newChat(){const s={id:`chat-${Date.now().toString(36)}`,title:'新的本地研究',messages:[],date:new Date().toISOString()};state.sessions=[s,...chatSessions()].slice(0,14);state.activeSession=s.id;C.persist('sessions',state.sessions);C.draw();$('#chat-input')?.focus();}
  function assembleAnswer(question){
    const q=question.toLowerCase(),s=getStock(),b=s?.day||[],r=b.length?b.at(-1):null,prev=b.length>1?b.at(-2):null;
    if(/国开|归因|美元|中美|资金利率|dr007/i.test(question)){
      const source=state.imported.attrib?.name?'导入归因样本':'示例所需变量说明（内置归因面板序列是合成演示）';
      return `【任务类型】国开债与国债利差归因。\n【方法来源】德邦证券研究专题《从归因分析角度看国开国债利差》（2022-11-02）。\n【模型结构】收益率利差先取差分。报告讨论 DR007、沪深 300、国开债净发行、债基净值及 250 交易日滚动 OLS，历史片段中另检查美元指数和中美 10 年利差。原报告还对差分序列应用 HP 滤波、Z-score。\n【当前输入】${source}。${state.imported.attrib?`实际 CSV ${state.imported.attrib.rows.length} 行，已按 date 升序并验证。`:'未接入真实 DR007、国开净发行和债基历史，不能伪报模型估计值。'}\n【交互】打开屏幕左侧「选股与回测 → 研究演示」，选择归因观察并导入相应字段。\n【解读边界】因子系数是随样本和预处理变化的历史回归，不是政策因果效应。`;
    }
    if(/拥挤|期货|持仓|投机|中金所/i.test(question)){
      return `【任务类型】十年期国债期货会员成交 / 持仓拥挤度。\n【报告出处】中信期货专题《多空拥挤度指标用于国债期货择时》（2022-12-30）。\n【报告参数】最近一周平滑，243 个交易日滚动分位，基线常用 80 / 20。投机会员分别按成交持仓比、对冲压力比识别；报告另外讨论趋势过滤、移仓换月和信号滞后。\n【本地数据】${state.imported.crowd?`当前导入 ${state.imported.crowd.rows.length} 条真实字段。`:state.imported.members?`当前导入 ${state.imported.members.rows.length} 条用户提供的日度对齐记录。`:'本地内置期货演示是合成路径，不是真实主力 T 合约或中金所持仓。'}\n【操作】打开「选股与回测 → 研究演示 → 拥挤度择时」。报告年化收益数据为当时特定样本回测，不应与本地样本混淆。`;
    }
    if(/期限利差|曲线|做平|做陡|国债收益/i.test(question)){
      const y=state.imported.yield?.rows||D.yields,last=y.at(-1),bp=last?(last.y3-last.y1)*100:null;
      return `【观察对象】华福证券《期限利差量化策略：寻找最优交易机会》（2023-05-11）。\n【方法】对同曲线国债期限差计算近 360 交易日滚动分位。做陡在利差偏低位置入场、较高分位退出。做平规则相反。报告还测试不同样本期与止盈 / 止损。\n【可核验数据】${state.imported.yield?'用户导入的收益率序列':'中债国债收益率历史序列'} 截至 ${dateText(last?.date)}，当前 3Y−1Y ${fmt(bp)} bp。最近观测的分位不表示下一笔可执行交易。\n【操作】在「选股与回测 → 研究演示 → 期限利差」试验参数。\n【边界】历史收益率差只做相对 DV01 收益近似。当前没有券久期、票息、做空可借、真实券商成本和执行价格。`;
    }
    if(/非线性|情景|市值|流动性|质量|因子|ic|分组/i.test(question)){
      return `【研究来源】中金公司《量化多因子系列（2）：非线性假设下的情景分析因子模型》（2021-02-28）。\n【方法】让股票池情景特征影响组内因子预测能力。按照同一截面的情景特征分组后，在训练期确定差异权重，并将已实现收益较早的日期和留出期分开。\n【扫描说明】原 PDF 是扫描件。已用中文 OCR 提取并人工核对核心章节和数值。全文文本、公司财报和研报原生结构标签没有自动获取。\n【输入边界】本地 A 股行情来自有限历史股票样本。真实横截面策略还需供应商历史成分、市值、流动性、基本面、因子日期和收益可见日。\n【操作】打开研究演示 → 情景因子。未导入专用横截面文件时，页面把价格构造的 Alpha 明确标为示范。`;
    }
    if(/走势|均线|价格|行情|成交量|涨跌/i.test(question)){
      if(!r)return '当前没有已选的本地行情序列。打开行情报价后选一只标的，再用选定历史 K 线重试。';
      const change=prev?100*(r.close/prev.close-1):null,ma5=E.moving(b.map(x=>x.close),5).at(-1),ma20=E.moving(b.map(x=>x.close),20).at(-1);
      return `【可观测到的历史数据】${s.name}（${s.symbol}），公开日线最后记录 ${dateText(r.date)}。\n• 收盘 ${fmt(r.close)}，最近两个日线观测变化 ${pct(change)}\n• 五日均线 ${fmt(ma5)}；二十日均线 ${fmt(ma20)}\n• 供应商原始成交量 ${C.compact(r.volume)}，成交方向未知\n\n【数据范围】截至 ${D.sources.market?.latest||r.date} 的 ${s.day.length} 个日线观测。本地报价不是实时行情。\n【不根据此样本作出】股票目标价、买卖建议、资金净流入、机构持仓或个股未来收益预测。`;
    }
    if(/相似|形态|回测|收益|胜率|回撤/i.test(question)){
      return `【本地计算入口】把研究问题对应到可复算的模块：\n1. 选股模块逐股校验后次日开盘估算执行，逐日加成本。\n2. 期债拥挤模型需要主力合约会员表和换月日期。\n3. 期限利差回测使用同一收益率曲线和分段留出。\n4. K 线形态搜索用标准化欧氏距离，只比较历史价格几何形状，不推断方向。\n\n当前行情包括 ${D.market.length} 个有限样本标的，涵盖 ${D.sources.market?.latest||D.day}。导入完整点时数据后再比较样本内外。`;
    }
    return `【本地 CowBuddy 研究桌】收到：${question.slice(0,450)}。\n\n这里是工作区任务索引，不会假装已经运行互联网上的人工智能。可执行的核心入口包括：\n• 查看近期历史行情：已选 ${s?.name||'默认标的'}。\n• 重跑期限利差回测：选股与回测 → 研究演示。\n• 查看研报因子卡：研报因子。\n• 运行公式和安全选股：公式 IDE / 选股与回测。\n• 导入点时市场和会员数据：右上角导入数据。\n\n报告、联网智能体、MCP 和授权数据源需用户配置真实接口后使用。`;
  }
  function chatView(){
    const session=activeSession(),messages=session.messages||[],character=state.analysisMode||'agent';
    const work=[['所有功能','问哪些模块可以运行'],['期限利差','把当前利差研究方法与可核验数据分开总结'],['研报因子','概括情景分组因子卡和输入条件'],['国开归因','列出滚动 OLS 所需真实数据及对照方法']];
    const content=messages.length?`<div class="message-list">${messages.map(x=>x.role==='user'?`<div class="user-msg"><strong>你</strong><br>${esc(x.text)}</div>`:`<div class="answer-block"><div class="answer-label">${icon('spark')}${esc(x.role==='assistant'?'本地研究助手':'本地记录')}</div><p class="report-paper">${esc(x.text)}</p><div class="panel-foot"><span>${esc(x.source||'本地工作区与引用范围')}</span><span>${esc(x.time||'')}</span></div>${x.citations?.length?`<div class="tags">${x.citations.map(id=>{const r=D.reports.find(t=>t.id===id);return r?C.sourceReport(r.id,1,r.firm+' · '+r.name):''}).join('')}</div>`:''}</div>`).join('')}</div>`:`<div class="empty">${icon('chat')}<strong>用自然语言连接行情与研究</strong><span>选择当前标的，核对历史日线或了解已有研报的公式方法。</span></div><div class="grid2">${work.map(([name,query])=>`<button class="preset-tile" type="button" data-action="chat-example" data-value="${esc(query)}"><strong>${esc(name)}</strong><p>${esc(query)}</p></button>`).join('')}</div>`;
    return `<div class="layout-two"><div class="stack">${panel('投研对话',`${content}<form data-form="chat" class="stack space"><label><span class="group-label">你的问题</span><textarea id="chat-input" name="prompt" class="field full" maxlength="500" rows="3" placeholder="例如 请列出期限利差策略的实际数据来源和限制"></textarea></label><div class="row-actions"><button class="button primary" type="submit">${icon('arrow')}运行本地研究</button>${btn('新对话','chat-new','','secondary','plus')}${btn('导出 Markdown','chat-export','','secondary','download')}</div></form>`,{sub:`${esc(session.title)} · 本地研究摘要 · 不连接在线模型`,actions:tabs([['agent','研究助手'],['expert','主题方法'],['workflow','多步核查']],character,'chat-mode',{compact:true,label:'问题解答样式'})})}</div>
      <div class="stack">${panel('选择研究身份',`${[['agent','研究助手','在四篇已导入研报和本地资料内归纳'],['expert','固收/量化方法专家','把研究设计、限制和复现数据要求分开'],['workflow','工作流调度模式','按行情 → 因子 → 研究结论整理']].map(([k,name,desc])=>`<button class="quick-link" data-action="chat-mode" data-value="${k}" type="button"><span class="step-no">${k===character?icon('check'):icon('chat')}</span><span><strong>${esc(name)}</strong><small>${esc(desc)}</small></span></button>`).join('')}`,{sub:'以离线规则模板回复，暂无 LangChain、LLM 或实际专家团队'})}${panel('可用工具',`${C.list([['历史行情',`${D.market.length} 只公开样本，截至 ${D.sources.market?.latest||D.day}`],['债券利差',`${D.yields.length} 日公开中债收益率历史`],['研报卡片',`${D.cards.length} 张四份附件方法卡`],['用户上传','当前标签页内 CSV'],['MCP /知识库','需要真实客户端授权']])}${btn('打开研报卡片','go','factors','secondary','layers')}`)}${panel('相关研究',D.reports.map(r=>`<button class="quick-link" data-action="chat-report" data-value="${r.id}" type="button"><span class="cover-dot ${r.id==='spread'?'':r.id==='attrib'?'teal':r.id==='crowd'?'amber':'blue'}">${esc(r.letter)}</span><span><strong>${esc(r.firm)} · ${esc(r.name)}</strong><small>${r.date} · ${r.pages} 页</small></span>${icon('right')}</button>`).join(''))}</div></div>`;
  }
  register('chat',chatView);
  action('chat-mode',v=>{state.analysisMode=v;C.draw();});
  action('chat-example',v=>{$('#chat-input').value=v;$('#chat-input').focus();});
  action('chat-report',v=>{const r=D.reports.find(x=>x.id===v);state.analysisMode=state.analysisMode||'agent';$('#chat-input')&&( $('#chat-input').value=`总结 ${r?.full} 的关键公式、所需数据和能否复现`);C.draw();if($('#chat-input'))$('#chat-input').value=`总结 ${r?.full} 的关键公式、所需数据和能否复现`;});
  action('chat-new',newChat);
  action('chat-export',()=>{const s=activeSession();if(!s.messages.length){toast('当前对话还没有内容','error');return;}C.markdown('cowbuddy-research-dialogue.md',`# ${s.title}\n\n${s.messages.map(x=>`## ${x.role==='user'?'用户':x.role==='assistant'?'本地助手':'系统'}\n\n${x.text}`).join('\n\n')}`);});
  form('chat',f=>{
    const p=String(new FormData(f).get('prompt')||'').trim();E.check(p.length>0,'请输入想要检验的研究问题');
    const s=activeSession(),answer=assembleAnswer(p),refs=/国开|归因|美元|中美|dr007/i.test(p)?['attrib']:/拥挤|期货|持仓|投机/i.test(p)?['crowd']:/期限|曲线|做平|做陡/i.test(p)?['spread']:/情景|因子|非线性/i.test(p)?['context']:[];
    s.messages.push({role:'user',text:p,time:new Date().toLocaleTimeString('zh-CN',{hour12:false})},{role:'assistant',text:answer,source:'本地数据和研究模板 · 未接入在线模型',time:new Date().toLocaleTimeString('zh-CN',{hour12:false}),citations:refs});
    if(s.title==='新的本地研究')s.title=p.slice(0,34);state.activeSession=s.id;state.sessions=[s,...chatSessions().filter(x=>x.id!==s.id)].slice(0,14);C.persist('sessions',state.sessions);C.draw();toast('已生成有数据边界的研究回答');
  });

  function botRuns(){return Array.isArray(state.botResults)?state.botResults:[];}
  function botPage(){
    const bot=availableBots.find(b=>b.id===state.bot)||availableBots[0],records=state.reports||[],runs=botRuns();
    const enabledModes=[['single','单任务 Bot'],['long','长链 Bot'],['team','团队协作'],['map','工作地图'],['deliveries','交付物'],['reports','报告中心']];
    let body='';
    if(state.botMode==='single')body=`<div class="grid3">${availableBots.map(b=>`<button class="preset-tile ${b.id===bot.id?'active':''}" type="button" data-action="bot-select" data-value="${b.id}"><div class="report-tile-top"><span class="cover-dot ${b.id==='brief'?'blue':b.id==='rates'?'teal':''}">${icon(b.icon)}</span><span><strong>${esc(b.name)}</strong><small>${esc(b.tag)}</small></span></div><p>${esc(b.detail)}</p></button>`).join('')}</div><form data-form="bot-single" class="stack space"><div class="form-grid compact">${C.label('任务名称','bot-title',`<input id="bot-title" class="field full" name="title" maxlength="90" value="${esc(bot.name)}" required>`)}${C.label('指定研究对象','bot-symbol',C.select('symbol','bot-symbol',currentPool().filter(s=>s.group==='沪深A股'||s.group==='ETF').map(s=>[s.symbol,s.name]),state.selected))}${C.label('交付格式','bot-format',C.select('format','bot-format',[['markdown','Markdown 研究纪要'],['csv','CSV 可核验行'],['brief','简明复盘']],'markdown'))}</div>${C.label('单句话任务','bot-prompt',`<textarea class="field full" name="prompt" maxlength="350" placeholder="例如 复核回测窗口、样本来源和信号时序"></textarea>`)}<div class="callout warn">机器人仅组合本地行情、公式及研报卡片；不会上传、登录、自动交易、定时运行或调用未授权服务。</div><button class="button primary" type="submit">${icon('play')}运行选定本地任务</button></form>`;
    if(state.botMode==='long')body=`<form data-form="bot-long" class="stack"><div class="callout info">用可视化安排四个有边界的本地分析节点。任务以本浏览器顺序运行，不会在你关闭页面后继续。</div><ol class="pipeline space">${D.workflowSteps.map((v,i)=>`<li><input type="checkbox" name="steps" value="${v.id}" aria-label="加入${esc(v.name)}" ${state.botSteps.includes(v.id)?'checked':''}><span class="step-no">${i+1}</span><span><strong>${esc(v.name)}</strong><br><small>${esc(v.desc)}</small></span>${icon('right')}</li>`).join('')}</ol><label><span class="group-label">使用事件日期（可选）</span>${C.field('date','bot-date',state.botDate||D.day,'type="date"')}</label><div class="row-actions"><button class="button primary" type="submit">${icon('play')}按序执行并生成报告</button>${btn('保存目前顺序','bot-save-flow','','secondary','save')}</div></form>`;
    if(state.botMode==='team')body=`<div class="callout info">小队协作 UI 本地模拟不同研究角色输出，不创建后台线程或接触外部团队。</div><div class="team-grid space">${[['研究分析员','整理研报卡片和原始出处','blue'],['量化开发','检查公式时序、空值和回测成本','teal'],['数据核验员','回查历史日线区间及样本范围','amber']].map(([name,job,tone],i)=>`<div><span style="display:flex;gap:8px;align-items:center"><span class="mini-avatar">${esc(name.slice(0,2))}</span><span><strong>${esc(name)}</strong><br><small class="fine">${esc(job)}</small></span></span>${pill('本地占位',tone)}</div>`).join('')}</div><form data-form="bot-team" class="stack space">${C.label('协作主题','team-topic',`<input class="field full" name="topic" maxlength="180" placeholder="例如 我应该如何验证这四份研报的回测口径">`)}<button class="button primary" type="submit">${icon('play')}生成本地协作记录</button></form>`;
    if(state.botMode==='map')body=`<ol class="pipeline">${D.workflowSteps.map((x,i)=>`<li><span class="step-no">${i+1}</span><span><strong>${esc(x.name)}</strong><br><small>${esc(x.desc)}</small></span><span>${pill((state.botSteps||[]).includes(x.id)?'已选':'未选',(state.botSteps||[]).includes(x.id)?'green':'outline')}</span>${iconButton('在长链设置中调整','bot-flow-edit','settings')}</li>`).join('')}</ol><div class="callout warn space">当前可以本地执行。要获得计划任务 / 自动触发，还需要真实运行时和安全的用户授权。</div>`;
    if(state.botMode==='deliveries')body=`<div class="stack">${runs.length?runs.map(r=>`<article class="factor-item"><div class="factor-item-head"><h3>${esc(r.title)}</h3><span>${pill(r.format||'研究笔记','blue')} ${pill('当前浏览器','outline')}</span></div><p>${esc(r.date)} · ${esc(r.source)}</p><div class="row-actions">${btn('阅读','delivery-open',r.id,'secondary','file')}${btn('导出 Markdown','delivery-export',r.id,'secondary','download')}${iconButton('删除交付物','delivery-delete','trash',r.id)}</div></article>`).join(''):'<div class="empty">还没有投研任务交付。运行单任务 Bot 或长链工作流后，结果会在当前工作区显示。</div>'}</div>`;
    if(state.botMode==='reports')body=`<div class="stack">${records.length?records.map(r=>`<article class="factor-item"><div class="factor-item-head"><h3>${esc(r.title)}</h3>${pill(r.type,'blue')}</div><div class="fine">${esc(r.date)} · 本机存档</div><div class="report-paper space">${esc(r.body)}</div><div class="row-actions space">${btn('导出 Markdown','report-export',r.id,'secondary','download')}${btn('查看来源研究','report-open',r.id,'secondary','layers')}${iconButton('删除本地归档','report-delete','trash',r.id)}</div></article>`).join(''):'<div class="empty">报告中心尚无存档。回测页可将计算参数、结果和数据说明一起归档。</div>'}</div>`;
    return pageHead('COLLABORATION · RESEARCH AGENT','投研机器人','单任务、可视化串行工作流和本地报告中心',btn('新建单任务','bot-mode','single','primary','plus'))+
      tabs(enabledModes,state.botMode,'bot-mode',{free:true,label:'机器人工作台'})+
      `<div class="layout-two"><div class="stack">${panel(({single:'单任务 Bot',long:'长链工作流',team:'模拟研究小队',map:'机器人工作地图',deliveries:'本地交付物',reports:'报告中心'})[state.botMode]||'投研机器人',body,{sub:'本地可重算内容与样本限制随结果一起保存',actions:state.botMode==='reports'?pill(`${records.length} 条存档`,'outline'):pill('无后台调度','amber')})}${state.botMode!=='reports'?panel('最近任务活动',runs.length?eventRows(runs.slice(0,4)):'<div class="empty">等待提交一项本地研究。</div>'):''}</div><div class="stack">${panel('交付物规则',`${C.list([['保存范围','当前浏览器本地状态'],['数据流出','无；研究文件只在本机读取'],['外部 API / MCP','未连接'],['机器人线程','顺序模板或离线摘要'],['定时和长期触发','未启用'],['策略自动交易','未接入']])}${btn('打开可视化策略流程','go','screen','secondary','filter')}`)}${panel('可用 Bot',availableBots.map(x=>`<button class="quick-link" type="button" data-action="bot-select" data-value="${x.id}"><span class="cover-dot blue">${icon(x.icon)}</span><span><strong>${esc(x.name)}</strong><small>${esc(x.detail)}</small></span>${icon('right')}</button>`).join(''))}</div></div>`;
  }
  function eventRows(rows){return rows.map(x=>`<div class="activity-item"><span class="step-no">${icon('check')}</span><span><strong>${esc(x.title)}</strong><br>${esc(x.date)} · ${esc(x.source)}</span></div>`).join('');}
  function buildSingleResult(formdata){
    const task=String(formdata.get('prompt')||'').trim(),title=String(formdata.get('title')||'本地投研任务').trim(),symbol=String(formdata.get('symbol')||state.selected),fmt0=formdata.get('format')||'markdown';
    E.check(task,'请先填写要运行的研究任务');const selected=currentPool().find(s=>s.symbol===symbol);E.check(selected,'选择一个可用的本地证券');
    let output='';const b=selected.day,last=b.at(-1),prev=b.at(-2);const y=(state.imported.yield?.rows||D.yields).at(-1);
    const categories=availableBots.find(t=>t.id===state.bot)?.id||'brief';
    if(categories==='brief'||/行情|市场|复盘|观察/.test(task))output=`# ${title}\n\n## 可见行情\n\n- 证券 ${selected.name} (${selected.symbol})\n- 最新样本 ${dateText(last.date)} 收盘 ${fmt(last.close)}\n- 与上一观测变化 ${pct(prev?(last.close/prev.close-1)*100:null)}\n- 量 ${C.compact(last.volume)}，方向不可识别\n\n## 明确范围\n\n- 行情来自 ${D.sources.market?.label}，不是实时买卖价。\n- 快照截至 ${D.sources.market?.latest||D.day}，A 股范围是 ${D.market.length} 个代表样本。\n- K 线的复权状态没有独立核验。\n\n## 原始研究请求\n\n${task}`;
    else if(categories==='rates'||/期限|曲线|国债/.test(task))output=`# ${title}\n\n## 收益率概况\n\n- 公开收益率日期 ${dateText(y?.date)}\n- 3Y−1Y ${fmt(y?(y.y3-y.y1)*100:null)} bp\n- 5Y−1Y ${fmt(y?(y.y5-y.y1)*100:null)} bp\n- 10Y−1Y ${fmt(y?(y.y10-y.y1)*100:null)} bp\n\n## 方法出处\n\n华福证券《${D.reports[0].full}》。近 360 个日线观测计算分位并分开测试做陡和做平。需注意点时窗口、交易时点和具体券 DV01。\n\n这是中债同曲线收益率差的回测近似，不是可执行债券收益。用户任务：${task}`;
    else output=assembleForTask(title,task,selected);
    return {id:`delivery-${Date.now().toString(36)}`,title,text:output,format:fmt0,source:'CowBuddy 本地历史样本与研报研究卡',date:new Date().toLocaleString('zh-CN',{hour12:false}),task};
  }
  function assembleForTask(title,task,s){
    const report=D.reports.find(r=>`${r.full} ${r.name} ${r.firm}`.toLowerCase().split(/\s+/).some(x=>x&&task.toLowerCase().includes(x)))||D.reports[1];
    const facts=`## 已加载资源\n\n- 个股候选样本 ${currentPool().length} 个\n- K 线日期 ${dateText(s.day[0]?.date)} – ${dateText(s.day.at(-1)?.date)}\n- 研报 PDF 输入：${D.reports.length} 份，逐份标注出处\n- 当前默认研究 ${report.firm} · ${report.name}\n- 本地可执行公式可参见公式 IDE。\n\n## 待确认数据依赖\n\n${report.firm} 研究要求：${report.cards?report.cards.map(x=>x.inputs).join('；'):D.cards.filter(x=>x.report===report.id).map(x=>x.inputs).join('；')}\n\n${task}`;
    return `# ${title}\n\n${facts}\n\n### 模型边界\n\n1. 原始研究时间、方法和 OCR 状态请查看研报原件。\n2. 用户没有提供上述完整底层字段的部分没有被填充假数据。\n3. 输出仅为工作流程摘要，不代表计算已经用真实数据完成。`;
  }
  register('bots',botPage);
  action('bot-mode',v=>{state.botMode=v;if(v==='long')state.botSteps=state.botSteps||['overview','spread','factor'];C.draw();});
  action('bot-select',v=>{state.bot=v;state.botMode='single';C.draw();});
  action('bot-flow-edit',()=>{state.botMode='long';C.draw();});
  action('bot-save-flow',()=>{C.persist('bot-steps',state.botSteps);toast('已保存工作流顺序');});
  action('delivery-open',v=>{const r=botRuns().find(x=>x.id===v);if(!r)throw new Error('交付物不存在');C.dialog(r.title,`<pre class="report-paper">${esc(r.text)}</pre><div class="panel-foot">${esc(r.source)} · ${esc(r.date)}</div>`);});
  action('delivery-export',v=>{const r=botRuns().find(x=>x.id===v);if(!r)throw new Error('交付物不存在');C.markdown('cowbuddy-research-delivery.md',r.text);});
  action('delivery-delete',v=>{state.botResults=botRuns().filter(x=>x.id!==v);C.persist('bot-results',state.botResults);C.draw();});
  action('report-export',v=>{const r=(state.reports||[]).find(x=>x.id===v);if(!r)throw new Error('报告已删除');C.markdown(`cowbuddy-${r.key||'report'}.md`,r.body);});
  action('report-open',v=>{const r=(state.reports||[]).find(x=>x.id===v);if(!r)throw new Error('报告已删除');if(['spread','attrib','crowd','context','equity','analysis'].includes(r.key)){if(r.key==='equity')C.go('screen');else if(r.key==='analysis')C.go('analysis');else C.changeStudy(r.key);}else C.go('news');});
  action('report-delete',v=>{state.reports=(state.reports||[]).filter(x=>x.id!==v);C.persist('reports',state.reports);C.draw();});
  form('bot-single',f=>{
    const data=buildSingleResult(new FormData(f));state.botResults=[data,...botRuns()].slice(0,50);C.persist('bot-results',state.botResults);
    if(data.format==='csv')csvFile('cowbuddy-bot-observation.csv',[['date','symbol','name','close','source_date'],[getStock(data.symbol)?.day.at(-1)?.date,data.symbol,getStock(data.symbol)?.name,getStock(data.symbol)?.day.at(-1)?.close,D.sources.market?.latest]]);
    if(data.format==='markdown')markdown('cowbuddy-single-task.md',data.text);
    C.draw();toast('任务完成。公开行情边界、研报依赖和数据日期均随交付物记录。');
  });
  form('bot-long',f=>{
    const d=new FormData(f),steps=d.getAll('steps');E.check(steps.length,'至少选择一个节点');const wanted=steps.map(id=>D.workflowSteps.find(x=>x.id===id)).filter(Boolean);
    state.botSteps=steps;state.botDate=String(d.get('date')||D.day);
    const spread=(state.imported.yield?.rows||D.yields).at(-1),indices=currentPool().filter(s=>D.indices.includes(s.symbol));
    const output=wanted.map(s=>{
      const st=s.id==='overview'?`${indices.length} 个代表性指数，快照交易日 ${D.sources.market?.latest||D.day}。未提供实时行情。`:
        s.id==='spread'?`中债国债 3Y−1Y 期限差 ${fmt(spread?(spread.y3-spread.y1)*100:null)} bp，日期 ${dateText(spread?.date)}。`:
        s.id==='factor'?`${D.cards.length} 张本地研报方法卡。情景因子等真实历史标签仍需用户导入。`:`${E.screen(currentPool(),'CLOSE > MA(CLOSE, 20)').length} 个有限证券历史样本当前满足收盘大于 MA20。未等同于全市场筛选。`;
      return `## ${s.name}\n\n${s.desc}\n\n${st}`;
    }).join('\n\n');
    const data={id:`delivery-${Date.now().toString(36)}`,title:`长链复盘 · ${state.botDate}`,text:`# 本地长链研究\n\n${output}\n\n---\n\n无在线新闻、无云端智能体、无自动交易。日历日期以当前载入文件为准。`,source:'浏览器本地顺序执行',format:'Markdown',date:new Date().toLocaleString('zh-CN',{hour12:false}),task:steps.join(' → ')};
    state.botResults=[data,...botRuns()].slice(0,50);C.persist('bot-results',state.botResults);C.markdown('cowbuddy-local-workflow.md',data.text);C.draw();toast(`已完成 ${steps.length} 个节点并导出研究草稿。`);
  });
  form('bot-team',f=>{
    const topic=String(new FormData(f).get('topic')||'').trim();E.check(topic,'需要提供一条研究主题');
    const r=D.reports[3],text=`# 本地模拟研究协作\n\n## 工作主题\n\n${topic}\n\n## 研究分析员\n\n将每条推论绑定到四份原始 PDF、可核实的历史观察或待提供的原始字段。\n\n## 量化核验\n\n公式应限制只读取历史和当期数据，报告信号日、成交日、持有期和费用。\n\n## 数据核验员\n\n会员持仓和历史行情必须按观测日、供应商和合约定义对齐。当前只有有出处的日线价格及样例合成的推论，不将模拟结果标为中金所实际策略回报。\n\n### 相关资料\n\n${D.reports.map(x=>`- ${x.firm}：《${x.full}》`).join('\n')}\n\n本页三个角色为结构化本地步骤，不代表三个 AI 智能体正在协作。`;
    const data={id:`delivery-${Date.now().toString(36)}`,title:`协作核查 · ${topic.slice(0,28)}`,text,format:'Markdown 协作记录',source:'本地角色模板，未连接模型',date:new Date().toLocaleString('zh-CN',{hour12:false}),task:topic};state.botResults=[data,...botRuns()].slice(0,50);C.persist('bot-results',state.botResults);C.draw();toast('已生成标注了真实 / 模拟数据边界的本地协作记录。');
  });
  C.collabHelpers={assembleAnswer,buildSingleResult};
})(globalThis);
