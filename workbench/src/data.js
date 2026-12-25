(function(root){
  'use strict';
  const E=root.CBEngine,S=root.CBSnapshot||{},fallbackDay='2026-12-22';
  const market=(S.market||[]).map(s=>({...s,day:s.day.map(bar),intraday:s.intraday.map(bar)}));
  function bar(a){return {date:a[0],open:a[1],high:a[2],low:a[3],close:a[4],volume:a[5]};}
  const yields=S.yieldCSV?E.yieldRows(E.parseCSV(S.yieldCSV)):[];
  const day=S.sources?.market?.latest??fallbackDay;
  const reports=[
    {id:'spread',firm:'华福证券',name:'期限利差量化策略',full:'寻找最优交易机会——期限利差量化策略',date:'2023-05-11',pages:28,category:'固定收益',letter:'曲',tone:'wine',summary:'以近 360 日利差分位识别曲线位置，分别检验做陡与做平，以及不同样本期的参数稳定性。',method:'期限收益率 → 利差 → 滚动分位 → 入场与退出 → DV01 中性近似',fields:'同曲线各期限的收益率、执行时点、交易成本与可交易券信息。',coverage:'本地样机用中债国债收益率历史重跑信号；附带研究近似口径。'},
    {id:'context',firm:'中金公司',name:'非线性多因子',full:'量化多因子系列（2）：非线性假设下的情景分析因子模型',date:'2021-02-28',pages:24,category:'量化选股',letter:'因',tone:'blue',summary:'不同风格的股票池可采用不同 Alpha 因子权重。研报比较规模、流动性、估值等分组的因子表现。',method:'确定 Alpha → 选择情景特征 → 高低分组 → 检验组内 IC → 分组加权',fields:'每个截面的点时股票池、流动性或市值、Alpha、收益及收益可见日期。',coverage:'附件为扫描件，使用本地 OCR 并核读关键页。样机用小样本历史价量演示流程。'},
    {id:'attrib',firm:'德邦证券',name:'国开—国债利差归因',full:'从归因分析角度看国开国债利差',date:'2022-11-02',pages:12,category:'固定收益',letter:'归',tone:'teal',summary:'以资金利率、股指、供给和需求解释国开债与国债利差变动，并考察美元指数及中美利差的补充作用。',method:'国开－国债 → 预处理 → 基准四因子 → 250 日滚动回归 → 扩展变量比较',fields:'国开与国债收益率、DR007、沪深300、国开累计净发行、债基净值、美元指数与美债收益率。',coverage:'样机提供滚动差分 OLS 与 CSV 接口。内置数据为模拟，原报告用了 HP 滤波。'},
    {id:'crowd',firm:'中信期货',name:'国债期货拥挤度',full:'多空拥挤度指标用于国债期货择时',date:'2022-12-30',pages:15,category:'期货择时',letter:'仓',tone:'amber',summary:'根据中金所主力合约会员成交与持仓排名识别偏投机席位，以两类拥挤度反向择时。',method:'会员三榜对齐 → 判断偏投机席位 → 净持仓比例 → 平滑和分位 → 滞后执行',fields:'主力合约映射、会员成交/买持/卖持及变化、合约总成交与总持仓、开盘收盘价。',coverage:'样机可读已对齐的会员数据或日度拥挤度。默认演示用合成数据。'},
  ];
  const cards=[
    ['curve-31','spread','3Y−1Y 国债期限利差','曲线水平',13,15,'100 ×（3年国债收益率 − 1年国债收益率）','比较不同期限的同一国债收益率曲线。收益率输入为百分数，输出为 bp。','中债国债 3Y、1Y 日收益率','spread','3|1'],
    ['curve-51','spread','5Y−1Y 国债期限利差','曲线水平',12,16,'100 ×（5年国债收益率 − 1年国债收益率）','报告认为此组合的部分参数在所比较的样本期中较稳定。样机保留参数与日期供单独核对。','中债国债 5Y、1Y 日收益率','spread','5|1'],
    ['curve-101','spread','10Y−1Y 国债期限利差','曲线水平',12,16,'100 ×（10年国债收益率 − 1年国债收益率）','观察长端相对短端的曲线斜率。利差变化不能直接当作某只债券的收益率。','中债国债 10Y、1Y 日收益率','spread','10|1'],
    ['curve-rank','spread','利差滚动分位','交易规则',13,15,'RankPct(利差, 360)','做平在高位入、低位退；做陡在低位入、高位退。样机用当前及历史观测，下个观测执行。','期限利差日序列；报告另设 +5 / −3 bp 止盈止损','spread'],
    ['context-split','context','情景特征高低分组','横截面因子',5,6,'高组 = Feature > 当日横截面中位数','在同一天按情景特征切分股票池。规模、流动性和估值各有不同的数据定义。','点时市值、换手或估值，历史成分与可交易性','context'],
    ['context-ic','context','组内 Rank IC','因子检验',6,7,'Spearman(Alpha, 后续收益)，按情景组分别计算','报告同时讨论组间 IC 检验、分组组合收益及 Fama–MacBeth 回归。检验要按日或月记录。','每期 Alpha、组别、未来收益和标签可见日','context'],
    ['context-weight','context','按情景分配 Alpha 权重','组合构建',7,9,'Score = Σ w(情景,因子) × 标准化 Alpha','报告讨论分组的最优 IR 权重。样机为便于追溯，采用训练期组内平均 Rank IC 作为简化权重。','分组因子历史表现、前视约束、组合风控与成本','context'],
    ['cdb-spread','attrib','10Y 国开−国债利差','利差归因',3,4,'100 ×（10Y 国开收益率 − 10Y 国债收益率）','在相同期限下观察两类利率债的相对定价。归因结果只解释统计关系。','国开债 10Y 与国债 10Y 日收益率','attrib'],
    ['attrib-four','attrib','国开利差基准四因子','滚动回归',7,8,'Δ利差 ~ ΔDR007均值 + Δ股指 + Δ净发行 + Δ债基净值','报告对一阶差分使用 HP 滤波及 Z-score，并对过去 250 个交易日滚动 OLS。样机省略双边 HP，供因果时序验证。','DR007、沪深300、国开债净发行、债基总净值','attrib'],
    ['attrib-fx','attrib','外部利率与美元扩展','滚动回归',9,10,'在四因子回归中加入 Δ美元指数与 Δ中美10Y利差','报告指出特定历史期间加入海外变量改善拟合。样机可切换模型并比较留出解释度。','美元指数、中美 10Y 国债收益率及基准四因子','attrib'],
    ['crowd-turn','crowd','会员成交持仓比','期货因子',4,5,'TV / OI > 主力合约成交持仓比','成交持仓比高于合约基准的席位归入偏投机组。分母与单、双边口径需用同供应商数据核对。','已对齐的会员成交量、买卖持仓和合约总数据','crowd'],
    ['crowd-pressure','crowd','会员对冲压力比','期货因子',4,5,'|ΔOI / TV| < |合约 ΔOI / TV|','在报告的定义下，压力比绝对值越接近零，行为越偏短期投机。需要处理零成交量。','会员及合约净持仓变化、成交量','crowd'],
    ['crowd-pos','crowd','投机性多空拥挤度','期货因子',5,5,'(Σ多仓 − Σ空仓) / (Σ多仓 + Σ空仓)','按成交持仓比和对冲压力比各构建一个指标。计算分母时只纳入该分类的偏投机席位。','偏投机会员的买持与卖持','crowd'],
    ['crowd-timing','crowd','拥挤度反转择时','交易规则',5,7,'5 日均值 → 243 日滚动分位 → 80% / 20% 信号','报告加入连续两日涨跌及换月过滤。样机取已知换月后的冷却期，下一观察日开盘到收盘计算近似。','双拥挤度、主力合约、开盘/收盘、费用与换月表','crowd'],
  ].map(([id,report,title,type,from,to,formula,meaning,inputs,study,pair])=>({id,report,title,type,from,to,formula,meaning,inputs,study,pair}));

  const formulas=[
    {id:'ma20',name:'20 日均线',type:'主图',code:'MA(CLOSE, 20)',description:'计算最近 20 个观测的收盘均值。'},
    {id:'ema12',name:'12 日指数均线',type:'主图',code:'EMA(CLOSE, 12)',description:'以简单均线为初始值，递推指数均线。'},
    {id:'moment',name:'20 日相对动量',type:'副图',code:'ROC(CLOSE, 20)',description:'当前收盘相对 20 个观测前的变化百分比。'},
    {id:'rsi14',name:'RSI 14',type:'副图',code:'RSI(CLOSE, 14)',description:'Wilder 平滑相对强弱指标。'},
    {id:'macd',name:'MACD 柱',type:'副图',code:'MACD(CLOSE)',description:'(DIF − DEA) × 2，均线参数 12、26、9。'},
    {id:'trend',name:'均线上行',type:'选股',code:'CLOSE > MA(CLOSE, 20) AND MA(CLOSE, 5) > MA(CLOSE, 20)',description:'股价站上 20 日均线且短期均线高于中期均线。'},
    {id:'vol',name:'放量突破',type:'选股',code:'CLOSE > REF(HHV(HIGH, 20), 1) AND VOL > MA(VOL, 5) * 1.25',description:'收盘超过前 20 日最高且成交量超过近期均量。'},
    {id:'reverse',name:'回撤观察',type:'选股',code:'RSI(CLOSE, 14) < 40 AND CLOSE > REF(CLOSE, 1)',description:'偏弱区间中出现收盘回升。'},
  ];
  const groups=['自选','沪深A股','创业板','科创板','ETF','指数','板块'];
  const indices=['sh000001','sz399001','sz399006','sh000300'];
  const initialWatch=['sh600519','sz300750','sh600036','sh688981','sh510300'];
  const officialFeeds=[
    {name:'中债收益率',tag:'固收数据',url:'https://yield.chinabond.com.cn/cbweb-pbc-web/pbc/more?locale=zh_CN',note:'国债收益率曲线公开页面'},
    {name:'中国人民银行',tag:'政策',url:'https://www.pbc.gov.cn/',note:'货币政策和公开市场信息'},
    {name:'中国金融期货交易所',tag:'期货数据',url:'https://www.cffex.com.cn/ccpm/',note:'会员成交与持仓排名'},
    {name:'上海证券交易所',tag:'市场公告',url:'https://www.sse.com.cn/',note:'市场公告与交易规则'},
    {name:'深圳证券交易所',tag:'市场公告',url:'https://www.szse.cn/',note:'市场公告与交易规则'},
    {name:'新浪财经',tag:'历史行情',url:'https://finance.sina.com.cn/stock/',note:'本地股票 K 线快照来源'},
  ];
  const workflowSteps=[{id:'overview',name:'行情切片',desc:'汇总快照日期、沪深指数变化和数据范围。'},
    {id:'spread',name:'期限利差',desc:'计算 3Y−1Y，中债历史，记录参数和区间。'},
    {id:'factor',name:'研报摘要',desc:'从本地已核对卡片中检索来源和研究口径。'},
    {id:'screen',name:'条件筛选',desc:'用当前默认公式筛查离线候选池。'}];
  const bots=[{id:'brief',name:'市场复盘',tag:'行情',icon:'activity',detail:'汇总本地历史行情、观察指标和来源日期。',steps:['overview','screen']},
    {id:'rates',name:'固收观察',tag:'固定收益',icon:'chart',detail:'运行期限利差观察并附上方法出处。',steps:['spread','factor']},
    {id:'papers',name:'研报助手',tag:'研究',icon:'layers',detail:'整理研报因子与数据依赖，输出结构化纪要。',steps:['factor']}];

  const periodLabels={INTRA:'分时',M5:'5分',M15:'15分',M30:'30分',M60:'60分',D:'日K',W:'周K',M:'月K',Q:'季K',Y:'年K'};
  function seeded(seed) {return ()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
  function businessDays(n,end=day){
    const out=[],d=new Date(end+'T00:00:00Z');
    while(out.length<n){if(d.getUTCDay()!==0&&d.getUTCDay()!==6)out.push(d.toISOString().slice(0,10));d.setUTCDate(d.getUTCDate()-1);}
    return out.reverse();
  }
  const obs = yields.length>510?yields.slice(-510).map(r=>r.date):businessDays(510);
  function simulatedYields(){
    const rng=seeded(907);
    return businessDays(680).map((date,i)=>{
      const y1=2.3-(i/700)*1.1+.15*Math.sin(i/23)+(rng()-.5)*.08;
      return {date,y03m:y1-.08,y06m:y1-.04,y1,y3:y1+.20+.12*Math.sin(i/14),y5:y1+.29+.15*Math.sin(i/18),y7:y1+.38+.12*Math.sin(i/23),y10:y1+.50+.20*Math.cos(i/30),y30:y1+.8};
    });
  }
  function syntheticCrowding(){
    const rng=seeded(20221230);let close=100;
    return obs.map((date,i)=>{
      const contract='样例T'+Math.floor(i/86), rot=Math.sin(i/10)+.25*Math.cos(i/3);
      const sc1=.28*rot+(rng()-.5)*.06,sc2=.23*Math.sin((i+3)/11)+(rng()-.5)*.10;
      const open=close+(rng()-.5)*.15;
      close=open+.065*Math.cos(i/10)+.055*Math.sin(i/3)+(rng()-.5)*.46;
      if(i%86===0)close+=.3;
      return {date,contract,open,close,sc1,sc2};
    });
  }
  function syntheticAttribution(){
    const rng=seeded(20221102);let dr007=1.87,hs300=3630,supply=1200,funds=51000,dxy=101,us10=4.6,cgb10=2.68,spread=24;
    return obs.map((date,i)=>{
      const dx=Array.from({length:9},()=>rng()-.5);
      const rate=dx[0]*.03+.015*Math.sin(i/23),index=dx[1]*56,issuance=dx[2]*42+12,fund=dx[3]*47+10,usd=dx[4]*.42,us=dx[5]*.045;
      dr007=Math.max(.7,dr007+rate);hs300+=index;supply+=issuance;funds+=fund;dxy+=usd;us10+=us;cgb10+=dx[6]*.025-.0012;
      spread=E.clamp(spread*.992+.27+rate*5+index*.007+issuance*.005-fund*.004+usd*.42+us*2+dx[7]*.58,7,66);
      return {date,cgb10,cdb10:cgb10+spread/100,dr007,hs300,supply,funds,dxy,us10};
    });
  }
  function pricePanel(pool=market){
    const map=new Map();
    for(const s of pool.filter(s=>['沪深A股','创业板','科创板'].includes(s.group))) {
      const b=s.day;
      for(let i=22;i<b.length-5;i+=5) {
        const p=b[i],future=b[i+5];
        const amount=E.avg(b.slice(i-19,i+1).map(r=>r.close*r.volume));
        if(!amount||!b[i-20].close||!b[i-5].close)continue;
        const row={date:p.date,realizedOn:future.date,symbol:s.symbol,feature:Math.log(amount),
          a:p.close/b[i-20].close-1,b:1-p.close/b[i-5].close,ret:future.close/p.close-1};
        if(!map.has(p.date))map.set(p.date,[]);map.get(p.date).push(row);
      }
    }
    return [...map.values()].filter(g=>g.length>=8).flat();
  }
  function syntheticPanel(){
    const rng=seeded(20210228),dates=businessDays(87);
    return dates.slice(0,-2).flatMap((d,i)=>Array.from({length:24},(_,j)=>{
      const feature=j+(rng()-.5)*4,a=rng()-.5,b=rng()-.5;
      return {date:d,realizedOn:dates[i+2],symbol:`DEMO${j+1}`,feature,a,b,ret:(feature>=12?a*.048+b*.002:a*.004+b*.035)+(rng()-.5)*.032};
    }));
  }
  function sectors(pool=market){
    const groups=new Map();
    for(const s of pool.filter(s=>['沪深A股','创业板','科创板'].includes(s.group))) {
      if(!groups.has(s.sector))groups.set(s.sector,[]);groups.get(s.sector).push(s);
    }
    return [...groups].map(([name,stocks],i)=>{
      const shared=stocks[0].day.map(r=>r.date).filter(d=>stocks.every(x=>x.day.some(b=>b.date===d)));
      const maps=stocks.map(s=>new Map(s.day.map(b=>[b.date,b])));
      const base=maps.map(m=>m.get(shared[0])?.close);
      const day=shared.map(date=>{
        const values=maps.map(m=>m.get(date));const get=k=>100*E.avg(values.map((b,j)=>b[k]/base[j]));
        return {date,open:get('open'),high:get('high'),low:get('low'),close:get('close'),volume:E.sum(values.map(b=>b.volume))};
      });
      return {symbol:`sector${i+1}`,name,group:'板块',sector:`${stocks.length} 个样本`,day,intraday:[],computed:true};
    }).filter(s=>s.day.length>1);
  }

  root.CBData={market,yields,day,obs,reports,cards,formulas,groups,indices,initialWatch,officialFeeds,workflowSteps,bots,periodLabels,
    sources:S.sources||{},paths:S.paths||{},businessDays,sectors,simulatedYields,syntheticCrowding,syntheticAttribution,pricePanel,syntheticPanel};
})(globalThis);
