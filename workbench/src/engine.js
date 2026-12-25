(function (root, factory) {
  const engine = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = engine;
  else root.CBEngine = engine;
})(globalThis, function () {
  'use strict';

  const num = x => typeof x === 'number' && Number.isFinite(x);
  const avg = a => a.length ? a.reduce((u,v) => u+v,0)/a.length : null;
  const sum = a => a.reduce((u,v) => u+v,0);
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const equityGroups = new Set(['沪深A股','创业板','科创板','ETF']);

  function check(condition, message) { if (!condition) throw new Error(message); }
  function readNumber(value, key, min=-Infinity, max=Infinity) {
    check((typeof value==='number'||typeof value==='string'&&value.trim()!=='')&&Number.isFinite(Number(value)),`字段 ${key} 需要有效数字`);
    const v=Number(value);
    check(v>=min&&v<=max,`字段 ${key} 超出允许范围`);
    return v;
  }
  function integer(value, key, min, max) {
    const n=readNumber(value,key,min,max); check(Number.isInteger(n),`${key} 需要整数`); return n;
  }
  function readDate(text) {
    check(typeof text==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(text),`日期 ${text} 应使用 YYYY-MM-DD`);
    const d=new Date(text+'T00:00:00Z');
    check(Number.isFinite(+d)&&d.toISOString().slice(0,10)===text,`日期 ${text} 无效`);
    return text;
  }
  function median(list) {
    if (!list.length) return null;
    const s=[...list].sort((a,b)=>a-b), i=Math.floor(s.length/2);
    return s.length%2?s[i]:(s[i-1]+s[i])/2;
  }
  function parseCSV(text, limit=120000) {
    check(typeof text==='string','CSV 文本无效');
    text=text.replace(/^\uFEFF/,'');
    const rows=[]; let row=[], field='', state='plain';
    const endField=()=>{row.push(field.trim());field='';state='plain';};
    const endRow=()=>{endField();if(row.some(Boolean)) rows.push(row);row=[];check(rows.length<=limit+1,`CSV 最多 ${limit} 条记录`);};
    for(let i=0;i<text.length;i++) {
      const ch=text[i];
      if (state==='quoted') {
        if (ch==='"'&&text[i+1]==='"') { field+='"';i++; }
        else if (ch==='"') state='closed';
        else field+=ch;
      } else if(ch===',') endField();
      else if(ch==='\n'||ch==='\r') {if(ch==='\r'&&text[i+1]==='\n')i++;endRow();}
      else if(state==='closed') {check(/\s/.test(ch),'CSV 引号后出现非法字符');}
      else if(ch==='"') {check(!field.trim(),'CSV 引号位置不正确');field='';state='quoted';}
      else field+=ch;
    }
    check(state!=='quoted','CSV 引号未闭合');
    if(row.length||field||state==='closed') endRow();
    check(rows.length>=2,'CSV 需要表头和至少一条数据');
    const heads=rows.shift().map(h=>h.toLowerCase());
    check(heads.every(h=>h&&h!=='__proto__'&&h!=='constructor'&&h!=='prototype'),'CSV 表头无效');
    check(new Set(heads).size===heads.length,'CSV 表头含有重复列');
    return rows.map((r,i)=>{check(r.length===heads.length,`第 ${i+2} 条记录的列数与表头不符`);return Object.fromEntries(heads.map((h,j)=>[h,r[j]]));});
  }
  function makeCSV(rows) {
    const value = v => {
      let s = v==null ? '' : String(v);
      if (typeof v==='string' && /^[\s]*[=+\-@\t\r]/.test(s)) s="'"+s;
      return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
    };
    return rows.map(r=>r.map(value).join(',')).join('\r\n')+'\r\n';
  }
  function uniqueSorted(rows,key='date') {
    const seen=new Set();
    for (const r of rows) {check(!seen.has(r[key]),`发现重复 ${key} 值 ${r[key]}`);seen.add(r[key]);}
    return rows.sort((a,b)=>a[key].localeCompare(b[key]));
  }
  function yieldRows(rows) {
    const keys=['y03m','y06m','y1','y3','y5','y7','y10','y30'];
    return uniqueSorted(rows.map(r=>{
      const out={date:readDate(r.date)};
      keys.forEach(k=>{if(r[k]!=null&&r[k]!=='') out[k]=readNumber(r[k],k,-20,100);});
      check(Object.keys(out).length>=3,'收益率每一行需要至少两个有效期限，单位为百分数');
      return out;
    }));
  }
  function yieldSpreads(rows,long='y3',short='y1') {
    check(long!==short,'两个期限不能相同');
    check(rows.every(r=>num(r[long])&&num(r[short])),`收益率数据缺少 ${long} 或 ${short}，请补齐观测值`);
    return rows.map(r=>({...r,bp:(r[long]-r[short])*100}));
  }
  function rollingRank(values, win) {
    check(Number.isInteger(win)&&win>=2,'分位窗口至少为 2');
    return values.map((x,i)=>{
      if(i<win-1||!num(x))return null;
      let less=0,equal=0;
      for(let j=i-win+1;j<=i;j++) {
        if(!num(values[j])) return null;
        if(values[j]<x)less++; else if(values[j]===x)equal++;
      }
      return (less+.5*(equal-1))/(win-1);
    });
  }
  function moving(values,n) {
    let total=0,missing=0;
    return values.map((v,i)=>{
      if(num(v))total+=v;else missing++;
      if(i>=n) {const past=values[i-n];if(num(past))total-=past;else missing--;}
      return i+1>=n&&missing===0?total/n:null;
    });
  }
  function ema(values,n) {
    let last=null, seeded=0, total=0;
    return values.map(v=>{
      if(!num(v)){last=null;seeded=0;total=0;return null;}
      if(last==null){total+=v;seeded++;if(seeded<n)return null;last=total/n;}
      else last+=2*(v-last)/(n+1);
      return last;
    });
  }
  function rsi(values,n) {
    let up=0, down=0, seen=0;
    return values.map((v,i)=>{
      if(!i||!num(v)||!num(values[i-1])){up=down=seen=0;return null;}
      const d=v-values[i-1],u=Math.max(0,d),l=Math.max(0,-d);seen++;
      if(seen<=n){up+=u/n;down+=l/n;} else {up=(up*(n-1)+u)/n;down=(down*(n-1)+l)/n;}
      return seen<n?null:down===0?(up===0?50:100):100*up/(up+down);
    });
  }
  function macd(values) {
    const fast=ema(values,12), slow=ema(values,26);
    const dif=fast.map((v,i)=>num(v)&&num(slow[i])?v-slow[i]:null);
    const dea=ema(dif,9);
    return {dif,dea,hist:dif.map((v,i)=>num(v)&&num(dea[i])?2*(v-dea[i]):null)};
  }
  function spreadSettings(input={}) {
    const s={window:360,direction:'steep',entry:50,exit:95,cost:.2,take:5,stop:3,...input};
    s.window=integer(s.window,'滚动窗口',2,2000);
    for(const k of ['entry','exit'])s[k]=readNumber(s[k],k,0,100);
    for(const k of ['cost','take','stop'])s[k]=readNumber(s[k],k,0,10000);
    check(['flat','steep'].includes(s.direction),'请选择做陡或做平');
    const gap=s.direction==='steep'?s.exit-s.entry:s.entry-s.exit;
    check(gap>0,s.direction==='steep'?'做陡的退出分位必须高于入场分位':'做平的退出分位必须低于入场分位');
    return s;
  }
  function simulateSpread(rows,s,ranks,start=0,detailed=true) {
    const signed=s.direction==='steep'?1:-1, series=[], trades=[];
    let equity=0, peak=0, maxDrawdown=0, position=null, executable=null, winners=0, closed=0, realized=0;
    for(let i=start;i<rows.length;i++) {
      const {date,bp}=rows[i], q=ranks[i]; let event='';
      if(position&&i>0)equity+=signed*(bp-rows[i-1].bp);
      if(executable?.type==='entry') {
        equity-=s.cost;position={entryDate:date,entryBP:bp,signalDate:executable.date};event='入场';
      } else if(executable?.type==='exit'&&position) {
        equity-=s.cost;const net=signed*(bp-position.entryBP)-2*s.cost;
        const t={...position,exitDate:date,exitBP:bp,exitSignalDate:executable.date,net,reason:executable.reason};
        closed++;if(net>0)winners++;realized+=net;
        if(detailed)trades.push(t);
        position=null;event='退出';
      }
      executable=null;
      if(position) {
        const mark=signed*(bp-position.entryBP);
        let reason='';
        if(s.stop>0&&mark<=-s.stop)reason='止损';
        else if(s.take>0&&mark>=s.take)reason='止盈';
        else if(num(q)&&(signed===1?q>=s.exit/100:q<=s.exit/100))reason='分位退出';
        if(reason)executable={type:'exit',date,reason};
      } else if(event!=='退出'&&num(q)&&(signed===1?q<=s.entry/100:q>=s.entry/100)) {
        executable={type:'entry',date};
      }
      peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,peak-equity);
      if(detailed)series.push({date,bp,q,equity,event,signal:executable?.type??'',holding:position?signed:0});
    }
    return {series,trades,open:position,pending:executable,total:equity,realized,maxDrawdown,closed,wins:winners,winRate:closed?winners/closed:null,settings:s};
  }
  function runSpread(rows, options={}) {
    const s=spreadSettings(options);
    check(rows.length>=s.window,`本数据有 ${rows.length} 条观测，滚动窗口需要 ${s.window} 条`);
    check(rows.every(r=>num(r.bp)),'利差序列存在缺失值');
    return simulateSpread(rows,s,rollingRank(rows.map(r=>r.bp),s.window));
  }
  function walkSpread(rows, options={}, ratio=.7) {
    const s=spreadSettings(options);
    const split=Math.floor(rows.length*readNumber(ratio,'训练比例',.5,.85));
    check(split>s.window+4&&rows.length-split>=4,'训练段在滚动窗口之后至少需要 5 条观测，留出段至少需要 4 条');
    const ranks=rollingRank(rows.map(r=>r.bp),s.window), train=rows.slice(0,split), board=[];
    const entries=s.direction==='steep'?[5,10,20,30,37,40,50]:[50,60,70,80,90,95];
    const exits=[5,10,20,30,40,50,60,70,80,90,95];
    for(const en of entries)for(const ex of exits) {
      if (s.direction==='steep'?ex-en<20:en-ex<20)continue;
      const t=simulateSpread(train,{...s,entry:en,exit:ex},ranks,0,false);
      if(t.closed>=2)board.push({entry:en,exit:ex,realized:t.realized,closed:t.closed,drawdown:t.maxDrawdown});
    }
    board.sort((a,b)=>b.realized-a.realized||a.drawdown-b.drawdown||a.entry-b.entry||a.exit-b.exit);
    const best=board.length?{entry:board[0].entry,exit:board[0].exit}:null;
    const picked={...s,...best};
    return {leaderboard:board,best,trainEnd:rows[split-1].date,testStart:rows[split].date,
      train:simulateSpread(train,picked,ranks),test:simulateSpread(rows,picked,ranks,split)};
  }

  const funcs={MA:[2,1,1],EMA:[2,1,1],REF:[2,1,0],RSI:[2,1,2],ROC:[2,1,1],HHV:[2,1,1],LLV:[2,1,1],
    ABS:[1],CROSS:[2],MACD:[1],DIF:[1],DEA:[1]};
  const vars={OPEN:'open',HIGH:'high',LOW:'low',CLOSE:'close',VOL:'volume',VOLUME:'volume',O:'open',H:'high',L:'low',C:'close',V:'volume'};
  const levels={OR:1,AND:2,'=':3,'==':3,'!=':3,'<>':3,'>':4,'<':4,'>=':4,'<=':4,'+':5,'-':5,'*':6,'/':6};
  const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
  function compileFormula(source) {
    check(typeof source==='string'&&source.trim().length>0,'请输入公式');
    check(source.length<=800,'公式最多 800 个字符');
    source=source.toUpperCase().trim().replace(/；/g,';').replace(/；|;$/,'').trim();
    const tokens=[];let rest=source;
    while(rest) {
      const m=/^\s*(\d+(?:\.\d+)?|\.\d+|[A-Z_][A-Z_0-9]*|>=|<=|!=|<>|==|[+=()*/\-,<>])/.exec(rest);
      check(m,`无法识别字符 ${rest.trim().slice(0,10)}`);
      tokens.push(m[1]);rest=rest.slice(m[0].length);
    }
    check(tokens.length<=220,'公式结构过长');
    let at=0;
    const need=t=>{check(tokens[at]===t,`这里需要 ${t}`);at++;};
    const unary=()=>{
      const t=tokens[at++];check(t,'公式不完整');
      if(t==='('){const v=expr(1);need(')');return v;}
      if(['+','-','NOT'].includes(t))return {type:'u',op:t,v:unary()};
      if(/^\d|^\.\d/.test(t))return {type:'n',v:Number(t)};
      if(tokens[at]==='(') {
        check(own(funcs,t),`未知函数 ${t}`);at++;
        const a=[];if(tokens[at]!==')'){a.push(expr(1));while(tokens[at]===','){at++;a.push(expr(1));}}
        need(')');const [count,p,min]=funcs[t];check(a.length===count,`函数 ${t} 需要 ${count} 个参数`);
        if(p!=null)check(a[p].type==='n'&&Number.isInteger(a[p].v)&&a[p].v>=min&&a[p].v<=500,`函数 ${t} 的周期必须是 ${min} 到 500 的整数`);
        return {type:'f',op:t,a};
      }
      check(own(vars,t),`未知字段 ${t}`);return {type:'v',v:vars[t]};
    };
    const expr=min=>{
      let lhs=unary();
      while(own(levels,tokens[at])&&levels[tokens[at]]>=min) {
        const op=tokens[at++],rhs=expr(levels[op]+1);lhs={type:'b',op,l:lhs,r:rhs};
      }
      return lhs;
    };
    const tree=expr(1);check(at===tokens.length,`公式末尾有多余内容 ${tokens[at]??''}`);
    return tree;
  }
  function runFormula(input,bars) {
    const tree=typeof input==='string'?compileFormula(input):input;
    const apply=(op,a,b)=>{
      if(!num(a)||!num(b))return null;
      switch(op){
        case '+':return a+b;case '-':return a-b;case '*':return a*b;case '/':return b===0?null:a/b;
        case '=':case '==':return +(a===b);case '!=':case '<>':return +(a!==b);
        case '>':return +(a>b);case '<':return +(a<b);case '>=':return +(a>=b);case '<=':return +(a<=b);
        case 'AND':return +(a!==0&&b!==0);case 'OR':return +(a!==0||b!==0);
      }
    };
    const calc=n=>{
      switch(n.type) {
        case 'n':return bars.map(()=>n.v);
        case 'v':return bars.map(r=>num(r[n.v])?r[n.v]:null);
        case 'u':return calc(n.v).map(x=>num(x)?n.op==='-'?-x:n.op==='NOT'?+(x===0):x:null);
        case 'b':{const a=calc(n.l),b=calc(n.r);return a.map((v,i)=>apply(n.op,v,b[i]));}
        case 'f':{
          const x=calc(n.a[0]),p=n.a[1]?.v;
          switch(n.op){
            case 'MA':return moving(x,p);case 'EMA':return ema(x,p);case 'RSI':return rsi(x,p);
            case 'REF':return x.map((v,i)=>i>=p?x[i-p]:null);
            case 'ABS':return x.map(v=>num(v)?Math.abs(v):null);
            case 'ROC':return x.map((v,i)=>num(v)&&num(x[i-p])&&x[i-p]!==0?(v/x[i-p]-1)*100:null);
            case 'HHV':case 'LLV':return x.map((v,i)=>{const w=x.slice(Math.max(i-p+1,0),i+1);return w.length===p&&w.every(num)?Math[n.op==='HHV'?'max':'min'](...w):null;});
            case 'CROSS':{const y=calc(n.a[1]);return x.map((v,i)=>[v,x[i-1],y[i],y[i-1]].every(num)?+(v>y[i]&&x[i-1]<=y[i-1]):null);}
            case 'MACD':return macd(x).hist;case 'DIF':return macd(x).dif;case 'DEA':return macd(x).dea;
          }
        }
      }
      throw new Error('公式无法解析');
    };
    return calc(tree).map(v=>num(v)?v:null);
  }
  function stockRows(rows) {
    const groups=new Map();
    check(rows.length>0,'行情 CSV 没有记录');
    for(const r of rows) {
      const symbol=String(r.symbol??'').trim().toUpperCase(),date=readDate(r.date);
      check(/^[a-zA-Z0-9.\-_]{1,24}$/.test(symbol),'symbol 需要 1 至 24 个字母、数字或 .-_');
      const b={date};for(const k of ['open','high','low','close','volume'])b[k]=readNumber(r[k],k,k==='volume'?0:1e-12);
      check(b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close),`OHLC 不一致 ${symbol} ${date}`);
      const group=equityGroups.has(r.group)||r.group==='指数'?r.group:'沪深A股', sector=String(r.sector||'自定义').slice(0,32);
      if(!groups.has(symbol))groups.set(symbol,{symbol,name:String(r.name||symbol).slice(0,32),group,sector,day:[],intraday:[],imported:true});
      groups.get(symbol).day.push(b);
    }
    return [...groups.values()].map(s=>({...s,day:uniqueSorted(s.day)}));
  }
  function aggregate(bars, period) {
    if(period==='D'||period==='M5')return bars;
    const buckets=new Map();
    for(const b of bars) {
      const date=b.date.slice(0,10);let key=date;
      if(period==='W') {
        const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));key=d.toISOString().slice(0,10);
      } else if(period==='M')key=date.slice(0,7);
      else if(period==='Q')key=date.slice(0,4)+'Q'+Math.ceil(Number(date.slice(5,7))/3);
      else if(period==='Y')key=date.slice(0,4);
      else if(period==='M15'||period==='M30'||period==='M60') {
        const size=Number(period.slice(1)), parts=date===b.date?null:b.date.slice(11,16).split(':').map(Number);
        if(!parts||!parts.every(Number.isFinite))continue;
        const minute=parts[0]*60+parts[1], begin=minute<720?570:780;
        key=date+':'+begin+':'+Math.ceil((minute-begin)/size);
      }
      if(!buckets.has(key))buckets.set(key,{...b});
      else {const p=buckets.get(key);p.date=b.date;p.high=Math.max(p.high,b.high);p.low=Math.min(p.low,b.low);p.close=b.close;p.volume+=b.volume;}
    }
    return [...buckets.values()];
  }
  function screen(pool, formula, options={}) {
    const f=compileFormula(formula), latest=options.date||pool.reduce((out,s)=>s.day.at(-1)?.date>out?s.day.at(-1).date:out,'');
    return pool.filter(s=>equityGroups.has(s.group)&&(!options.group||s.group===options.group)).flatMap(s=>{
      const b=s.day.filter(r=>r.date<=latest);
      if(b.at(-1)?.date!==latest)return [];
      const v=runFormula(f,b).at(-1);return num(v)&&v!==0?[{...s,value:v,bar:b.at(-1),change:b.length>1?(b.at(-1).close/b.at(-2).close-1)*100:null}]:[];
    }).sort((a,b)=>b.value-a.value||a.symbol.localeCompare(b.symbol));
  }
  function testEquity(pool, formula, options={}) {
    const ast=compileFormula(formula), cost=readNumber(options.cost??5,'交易成本 bp',0,500)/10000;
    const universe=pool.filter(s=>equityGroups.has(s.group)&&(!options.group||s.group===options.group)&&s.day.length>=3);
    check(universe.length>0,'没有可用于回测的股票或 ETF');
    const prepared=universe.map(s=>({symbol:s.symbol,b:new Map(s.day.map((r,i)=>[r.date,{...r,i}])),f:runFormula(ast,s.day)}));
    const dates=[...new Set(universe.flatMap(s=>s.day.map(r=>r.date)))].sort();
    let value=1,peak=1,drawdown=0,weights=new Map(), rows=[];
    for(let i=0;i<dates.length-1;i++) {
      const d=dates[i],dn=dates[i+1],previous=dates[i-1];
      const chosen=prepared.filter(s=>s.b.has(d)&&s.b.has(previous)&&num(s.f[s.b.get(previous).i])&&s.f[s.b.get(previous).i]!==0);
      const frozen=prepared.filter(s=>weights.has(s.symbol)&&!s.b.has(d));
      const locked=sum(frozen.map(s=>weights.get(s.symbol))),remaining=Math.max(0,1-locked);
      const next=new Map(frozen.map(s=>[s.symbol,weights.get(s.symbol)]));
      for(const s of chosen)next.set(s.symbol,remaining/chosen.length);
      const union=new Set([...weights.keys(),...next.keys()]);
      const turnover=sum([...union].map(s=>Math.abs((weights.get(s)||0)-(next.get(s)||0))));
      let gross=0;const growth=new Map();
      for(const s of prepared)if(next.has(s.symbol)) {
        const cur=s.b.get(d), nxt=s.b.get(dn);
        const ret=cur&&nxt?nxt.open/cur.open-1:0;
        gross+=next.get(s.symbol)*ret;growth.set(s.symbol,1+ret);
      }
      const daily=gross-cost*turnover;value*=1+daily;
      weights=new Map([...next].map(([s,w])=>[s,w*(growth.get(s)||1)/(1+gross)]));
      peak=Math.max(peak,value);drawdown=Math.max(drawdown,1-value/peak);
      rows.push({date:d,end:dn,equity:value,count:next.size,turnover,daily});
    }
    return {rows,total:value-1,drawdown,universe:universe.length,cost:cost*10000};
  }
  function shapeDistance(a,b) {
    if(a.length!==b.length||a.length<3||!a.every(num)||!b.every(num))return Infinity;
    const norm=x=>{const m=avg(x),s=Math.sqrt(avg(x.map(v=>(v-m)**2)));return s>1e-12?x.map(v=>(v-m)/s):null;};
    const x=norm(a),y=norm(b);
    return x&&y?Math.sqrt(avg(x.map((v,i)=>(v-y[i])**2))):Infinity;
  }
  function findShapes(pool,pattern,until,instrument='') {
    const n=pattern.length;check(n>=5&&n<=60,'形态长度需要 5 到 60 个观测值');
    return pool.filter(s=>equityGroups.has(s.group)).flatMap(s=>{
      let best=null;
      const eligible=s.day.filter(b=>!until||b.date<=until);
      for(let i=n-1;i<eligible.length;i++) {
        if(s.symbol===instrument&&i>eligible.length-n-1)continue;
        const sample=eligible.slice(i-n+1,i+1), d=shapeDistance(pattern,sample.map(b=>b.close));
        if(Number.isFinite(d)&&(!best||d<best.distance))best={symbol:s.symbol,name:s.name,date:sample.at(-1).date,start:sample[0].date,distance:d,values:sample.map(b=>b.close)};
      }
      return best?[best]:[];
    }).sort((a,b)=>a.distance-b.distance).slice(0,12);
  }

  function memberCrowding(rows) {
    const byDay=new Map();
    for(const r of rows) {
      const d=readDate(r.date),contract=String(r.contract||'').trim(),member=String(r.member||'').trim();
      check(contract&&member,'需要合约代码和已对齐的会员名');
      const base={date:d,contract,open:readNumber(r.open,'open',1e-12),close:readNumber(r.close,'close',1e-12),
        totalVolume:readNumber(r.totalVolume??r.total_volume,'total_volume',1),totalOI:readNumber(r.totalOI??r.total_oi,'total_oi',1),
        totalChange:readNumber(r.totalChange??r.total_change,'total_change')};
      if(!byDay.has(d))byDay.set(d,{base,members:new Map()});
      const day=byDay.get(d);
      check(day.base.contract===contract,`同日存在多个合约 ${d}，请先确定主力合约`);
      for(const k of ['open','close','totalVolume','totalOI','totalChange'])check(day.base[k]===base[k],`同一合约日 ${d} 的 ${k} 不一致`);
      check(!day.members.has(member),`会员 ${member} 在 ${d} 重复`);
      day.members.set(member,{volume:readNumber(r.volume,'volume',0),long:readNumber(r.long,'long',0),short:readNumber(r.short,'short',0),
        deltaLong:readNumber(r.deltaLong??r.delta_long,'delta_long'),deltaShort:readNumber(r.deltaShort??r.delta_short,'delta_short')});
    }
    const calc=pool=>{const l=sum(pool.map(r=>r.long)),s=sum(pool.map(r=>r.short));return l+s>0?(l-s)/(l+s):null;};
    return [...byDay.values()].map(({base,members})=>{
      const pool=[...members.values()];
      const p1=pool.filter(m=>m.long+m.short>0&&m.volume/(m.long+m.short)>base.totalVolume/base.totalOI);
      const p2=pool.filter(m=>m.volume>0&&Math.abs(m.deltaLong+m.deltaShort)/m.volume<Math.abs(base.totalChange)/base.totalVolume);
      return {...base,sc1:calc(p1),sc2:calc(p2),n1:p1.length,n2:p2.length,totalMembers:pool.length};
    }).sort((a,b)=>a.date.localeCompare(b.date));
  }
  function crowdRows(rows) {
    if(rows.length&&rows[0].member!=null)return memberCrowding(rows);
    return uniqueSorted(rows.map(r=>{
      const contract=String(r.contract||'').trim();check(contract,'拥挤度数据需要 contract');
      return {date:readDate(r.date),contract,open:readNumber(r.open,'open',1e-12),close:readNumber(r.close,'close',1e-12),
        sc1:r.sc1===''||r.sc1==null?null:readNumber(r.sc1,'sc1',-1,1),sc2:r.sc2===''||r.sc2==null?null:readNumber(r.sc2,'sc2',-1,1)};
    }));
  }
  function runCrowding(data,options={}) {
    const s={window:243,smooth:5,top:80,bottom:20,cooldown:5,cost:1,...options};
    s.window=integer(s.window,'滚动窗口',2,1500);s.smooth=integer(s.smooth,'平滑窗口',1,30);
    s.cooldown=integer(s.cooldown,'换月冷却',0,30);s.cost=readNumber(s.cost,'换手成本',0,200);
    s.top=readNumber(s.top,'上分位',50,100);s.bottom=readNumber(s.bottom,'下分位',0,50);
    check(s.top>s.bottom,'上分位必须高于下分位');
    check(data.length>=s.window+s.smooth-1,`至少需要 ${s.window+s.smooth-1} 条观测`);
    const sm1=moving(data.map(r=>r.sc1),s.smooth),sm2=moving(data.map(r=>r.sc2),s.smooth);
    const q1=rollingRank(sm1,s.window),q2=rollingRank(sm2,s.window);
    let value=1,peak=1,drawdown=0,roll=-1,count=0,cost=s.cost/10000;
    const rows=data.map((r,i)=>{
      const p=data[i-1],pp=data[i-2];
      if(p&&p.contract!==r.contract)roll=i;
      const valid=p&&pp&&r.contract===p.contract&&p.contract===pp.contract&&(roll<0||i-roll>=s.cooldown);
      const up=valid&&r.close>p.close&&p.close>pp.close,down=valid&&r.close<p.close&&p.close<pp.close;
      const side=q=>!num(q)?0:up&&q>=s.top/100?-1:down&&q<=s.bottom/100?1:0;
      const signal=(side(q1[i])+side(q2[i]))/2;
      return {...r,sc1:sm1[i],sc2:sm2[i],q1:q1[i],q2:q2[i],signal};
    });
    for(let i=0;i<rows.length;i++) {
      const r=rows[i],p=rows[i-1];
      const position=p&&r.contract===p.contract?p.signal:0;
      const daily=position*(r.close/r.open-1)-2*cost*Math.abs(position);
      value*=1+daily;if(position)count++;peak=Math.max(peak,value);drawdown=Math.max(drawdown,1-value/peak);
      Object.assign(r,{position,daily,equity:value});
    }
    return {rows,total:value-1,drawdown,count,options:s};
  }

  function ranks(values) {
    const pairs=values.map((v,i)=>({v,i})).sort((a,b)=>a.v-b.v), result=Array(values.length);
    for(let i=0;i<pairs.length;) {
      let j=i+1;while(j<pairs.length&&pairs[j].v===pairs[i].v)j++;
      for(let k=i;k<j;k++)result[pairs[k].i]=(i+j-1)/2;
      i=j;
    }
    return result;
  }
  function spearman(a,b) {
    if(a.length!==b.length||a.length<3||!a.every(num)||!b.every(num))return null;
    const x=ranks(a),y=ranks(b),mx=avg(x),my=avg(y),xx=x.map(v=>v-mx),yy=y.map(v=>v-my);
    const denom=Math.sqrt(sum(xx.map(v=>v*v))*sum(yy.map(v=>v*v)));
    return denom>0?sum(xx.map((v,i)=>v*yy[i]))/denom:null;
  }
  function panelRows(rows) {
    const keys=new Set();
    return rows.map(r=>{
      const date=readDate(r.date), realizedOn=readDate(r.realizedOn??r.realized_on),symbol=String(r.symbol||'').trim();
      check(realizedOn>date,'收益可见日 realized_on 必须晚于因子日期');
      check(symbol&&!keys.has(`${date}|${symbol}`),`情景数据缺少标的或标的日期重复 ${date} ${symbol}`);keys.add(`${date}|${symbol}`);
      return {date,realizedOn,symbol,feature:readNumber(r.feature,'feature'),a:readNumber(r.a??r.alpha_a,'alpha_a'),
        b:readNumber(r.b??r.alpha_b,'alpha_b'),ret:readNumber(r.ret??r.forward_return,'forward_return',-1,100)};
    });
  }
  function groupsOf(panel) {
    const med=median(panel.map(x=>x.feature));
    return {high:panel.filter(x=>x.feature>med),low:panel.filter(x=>x.feature<=med),all:panel,med};
  }
  function inferWeights(data, key) {
    const ics=[[],[]];
    for(const p of data) {
      const g=groupsOf(p)[key];
      if(g.length<4)continue;
      const returns=g.map(v=>v.ret);
      [spearman(g.map(v=>v.a),returns),spearman(g.map(v=>v.b),returns)].forEach((v,i)=>{if(num(v))ics[i].push(v);});
    }
    const mean=ics.map(v=>avg(v)??0), amp=sum(mean.map(Math.abs));
    return {w:amp>1e-12?mean.map(v=>v/amp):[.5,.5],ic:mean,observations:ics.map(v=>v.length)};
  }
  function contextScores(group,w) {
    const rA=ranks(group.map(r=>r.a)),rB=ranks(group.map(r=>r.b));
    return group.map((r,i)=>({...r,score:group.length>1?(rA[i]/(group.length-1)-.5)*w[0]+(rB[i]/(group.length-1)-.5)*w[1]:0}));
  }
  function runContext(input,ratio=.7) {
    const rows=panelRows(input),dated=new Map();
    for(const r of rows){if(!dated.has(r.date))dated.set(r.date,[]);dated.get(r.date).push(r);}
    const dates=[...dated.keys()].sort(),split=Math.floor(dates.length*readNumber(ratio,'训练比例',.5,.85));
    check(dates.length>=8&&split<dates.length,'至少需要 8 个横截面日期');
    const testStart=dates[split];
    const trainDates=dates.slice(0,split).filter(d=>dated.get(d).every(r=>r.realizedOn<testStart));
    const training=trainDates.map(d=>dated.get(d));check(training.length>=2,'留出期开始前没有足够的已实现收益用于训练');
    const weights=Object.fromEntries(['all','low','high'].map(k=>[k,inferWeights(training,k)]));
    const checks=dates.slice(split).flatMap(d=>{
      const p=dated.get(d),g=groupsOf(p);if(g.high.length<4||g.low.length<4)return [];
      const contextual=[...contextScores(g.high,weights.high.w),...contextScores(g.low,weights.low.w)], base=contextScores(g.all,weights.all.w);
      const ic=z=>spearman(z.map(r=>r.score),z.map(r=>r.ret));
      const ls=z=>{const sorted=[...z].sort((a,b)=>b.score-a.score||a.symbol.localeCompare(b.symbol));const n=Math.floor(z.length/4);return avg(sorted.slice(0,n).map(r=>r.ret))-avg(sorted.slice(-n).map(r=>r.ret));};
      return [{date:d,contextIC:ic(contextual),baseIC:ic(base),contextLS:ls(contextual),baseLS:ls(base),high:g.high.length,low:g.low.length}];
    });
    check(checks.length,'留出期没有满足每组至少 4 个标的的横截面');
    return {weights,rows:checks,trainEnd:trainDates.at(-1),testStart,testEnd:checks.at(-1).date,
      ic:avg(checks.map(v=>v.contextIC).filter(num)),baseIC:avg(checks.map(v=>v.baseIC).filter(num)),
      ls:avg(checks.map(v=>v.contextLS)),baseLS:avg(checks.map(v=>v.baseLS)),count:rows.length};
  }

  function solve(matrix,rhs) {
    const n=rhs.length,a=matrix.map((row,i)=>[...row,rhs[i]]);
    for(let j=0;j<n;j++) {
      let p=j;for(let i=j+1;i<n;i++)if(Math.abs(a[i][j])>Math.abs(a[p][j]))p=i;
      check(Math.abs(a[p][j])>1e-10,'回归矩阵欠秩，检查常量列或完全共线的因子');
      [a[p],a[j]]=[a[j],a[p]];const v=a[j][j];for(let k=j;k<=n;k++)a[j][k]/=v;
      for(let i=0;i<n;i++)if(i!==j){const factor=a[i][j];for(let k=j;k<=n;k++)a[i][k]-=factor*a[j][k];}
    }
    return a.map(r=>r[n]);
  }
  function fitOLS(x,y) {
    const width=x[0]?.length;
    check(width>0&&x.length===y.length&&x.length>width+1&&y.every(num)&&x.every(r=>r.length===width&&r.every(num)),'回归样本不足或包含缺失值');
    const mean=Array.from({length:width},(_,j)=>avg(x.map(r=>r[j])));
    const deviation=mean.map((m,j)=>Math.sqrt(avg(x.map(r=>(r[j]-m)**2))));
    check(deviation.every(v=>v>1e-12),'回归窗口有常量因子');
    const z=x.map(r=>r.map((v,j)=>(v-mean[j])/deviation[j])), ym=avg(y);
    const matrix=mean.map((_,j)=>mean.map((_,k)=>sum(z.map(r=>r[j]*r[k]))));
    const rhs=mean.map((_,j)=>sum(z.map((r,i)=>r[j]*(y[i]-ym))));
    const standard=solve(matrix,rhs), coefficients=standard.map((b,j)=>b/deviation[j]);
    const intercept=ym-sum(mean.map((m,j)=>m*coefficients[j]));
    const predict=r=>{
      check(r.length===width&&r.every(num),'回归输入不完整');
      const contributions=r.map((v,j)=>v*coefficients[j]);return {contributions,y:intercept+sum(contributions)};
    };
    const err=sum(x.map((r,i)=>(y[i]-predict(r).y)**2)), variance=sum(y.map(v=>(v-ym)**2));
    return {coefficients,standard,intercept,predict,r2:variance>0?1-err/variance:null};
  }
  function attribRows(raw,extended=false) {
    const key=['cgb10','cdb10','dr007','hs300','supply','funds',...(extended?['dxy','us10']:[])];
    const data=uniqueSorted(raw.map(r=>({...Object.fromEntries(key.map(k=>[k,readNumber(r[k],k)])),date:readDate(r.date)})));
    const spread=data.map(r=>100*(r.cdb10-r.cgb10));
    const columns=[moving(data.map(r=>r.dr007),10),data.map(r=>r.hs300),moving(data.map(r=>r.supply),20),moving(data.map(r=>r.funds),20)];
    if(extended)columns.push(data.map(r=>r.dxy),data.map(r=>r.cgb10-r.us10));
    const names=['DR007 10日均值','沪深300','国开净发行累计 20日均值','债基净值 20日均值',...(extended?['美元指数','中美10年利差']:[])];
    const rows=data.flatMap((r,i)=>i>0&&columns.every(c=>num(c[i])&&num(c[i-1]))?[{date:r.date,spread:spread[i],y:spread[i]-spread[i-1],x:columns.map(c=>c[i]-c[i-1])}]:[]);
    return {rows,names};
  }
  function runAttribution(data,win=250) {
    const width=data[0]?.x.length??0;win=integer(win,'OLS 训练窗口',width+2,1500);
    check(data.length>win,`预处理后 ${data.length} 条观测，需要多于 ${win} 条`);
    let errors=0;
    const rows=data.flatMap((r,i)=>{
      if(i<win)return [];
      const previous=data.slice(i-win,i);
      try {
        const fit=fitOLS(previous.map(v=>v.x),previous.map(v=>v.y)),p=fit.predict(r.x);
        return [{date:r.date,actual:r.y,pred:p.y,residual:r.y-p.y,trainingR2:fit.r2,contributions:p.contributions,intercept:fit.intercept,standard:fit.standard,trainEnd:previous.at(-1).date}];
      } catch(err) {
        if(!/常量|欠秩/.test(err.message))throw err;
        errors++;return [];
      }
    });
    check(rows.length,'所有滚动窗口均无法拟合，请检查共线或常量因子');
    const m=avg(rows.map(r=>r.actual)),sse=sum(rows.map(r=>r.residual**2)),sst=sum(rows.map(r=>(r.actual-m)**2));
    return {rows,errors,rmse:Math.sqrt(sse/rows.length),r2:sst>0?1-sse/sst:null,last:rows.at(-1)};
  }

  return {num,avg,sum,clamp,check,readNumber,integer,readDate,median,parseCSV,makeCSV,yieldRows,yieldSpreads,
    rollingRank,moving,ema,rsi,macd,runSpread,walkSpread,compileFormula,runFormula,stockRows,aggregate,screen,testEquity,shapeDistance,findShapes,
    memberCrowding,crowdRows,runCrowding,spearman,panelRows,runContext,fitOLS,attribRows,runAttribution};
});
