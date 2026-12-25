(function(root){
  'use strict';
  const C=root.CB,{E,state,$,esc,icon}=C;
  const palette=['var(--brand)','var(--blue)','var(--teal)','var(--amber)','var(--purple-line)'];
  function range(a){return a.filter(E.num);}
  function colorFor(i){return palette[i%palette.length];}
  function chartSvg(lines,{height=196,labels=6,right=false,zero=false,fill=false,area=[]}={}){
    const W=780,H=height,L=48,R=right?53:13,T=12,B=25,iw=W-L-R,ih=H-T-B;
    const all=lines.flatMap(s=>range(s.data.map(v=>v.value)));
    if(!all.length)return '<div class="chart-empty">选中标的或日期段没有足够数据。</div>';
    let min=Math.min(...all),max=Math.max(...all);
    if(zero){min=Math.min(0,min);max=Math.max(0,max);}
    const span=Math.max(max-min,Math.abs(max)*.0008,1e-7);min-=span*.09;max+=span*.12;
    const n=Math.max(...lines.map(s=>s.data.length)),low=Math.min(...lines.map(s=>s.data.length));
    const x=i=>L+(n<=1?0:i/(n-1)*iw),y=v=>T+(max-v)/(max-min)*ih;
    const format=v=>E.num(v)?Math.abs(v)>=100?C.fmt(v,0):Math.abs(v)>=1?C.fmt(v,2):C.fmt(v,4):'—';
    const graph=lines.map((s,j)=>{
      const active=s.active!==false,valid=[];s.data.forEach((v,i)=>{if(E.num(v.value))valid.push({i,v});});
      if(!valid.length)return '';
      const segs=[];let last=-2,seg=[];
      valid.forEach(p=>{if(p.i>last+1){if(seg.length)segs.push(seg);seg=[];}seg.push(p);last=p.i;});if(seg.length)segs.push(seg);
      const pathFor=items=>items.map((p,k)=>(k?'L':'M')+x(p.i).toFixed(2)+' '+y(p.v.value).toFixed(2)).join(' ');
      const p=segs.map(pathFor).join(' ');
      let extra='';
      if(fill&&j===0&&valid.length>1){const a0=valid[0],a1=valid.at(-1);extra=`<path d="${pathFor(valid)} L${x(a1.i)} ${y(min)} L${x(a0.i)} ${y(min)}Z" fill="${colorFor(j)}" opacity=".07"/>`;}
      if(area.includes(j))extra+=valid.map(v=>{const zeroY=y(0);return `<rect x="${x(v.i)-Math.max(1,iw/n/2)}" y="${Math.min(zeroY,y(v.v.value))}" width="${Math.max(1,iw/n*.72)}" height="${Math.max(1,Math.abs(zeroY-y(v.v.value)))}" fill="${v.v.value>=0?'var(--up)':'var(--down)'}" opacity=".45"/>`;}).join('');
      const width=s.kind==='hist'?0:.85;
      if(width)extra+=segs.map(points=>`<path d="${pathFor(points)}" fill="none" stroke="${colorFor(j)}" stroke-width="${s.kind==='line'?'1.7':1.2}" stroke-linejoin="round" stroke-linecap="round" opacity="${active?'.94':'.17'}" vector-effect="non-scaling-stroke"/>`).join('');
      else if(!area.includes(j))extra+=valid.map(v=>`<rect x="${x(v.i)-Math.max(1,iw/n/2)}" y="${Math.min(y(v.v.value),y(0))}" width="${Math.max(1,iw/n*.72)}" height="${Math.max(1,Math.abs(y(v.v.value)-y(0)))}" fill="${v.v.value>=0?'var(--up)':'var(--down)'}" opacity="${active?'.47':'.13'}"/>`).join('');
      return `<g>${extra}${valid.length&&s.kind!=='hist'?`<circle class="chart-marker" data-point="${j}" cx="${x(valid.at(-1).i)}" cy="${y(valid.at(-1).v.value)}" r="2.4" fill="${colorFor(j)}"/>`:''}</g>`;
    }).join('');
    const ty=Array.from({length:5},(_,i)=>min+(max-min)*(4-i)/4);
    const grid=ty.map(v=>`<g><line class="chart-grid" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text class="chart-axis" x="${L-6}" y="${y(v)+3}" text-anchor="end">${format(v)}</text></g>`).join('');
    const xTicks=Array.from({length:labels},(_,i)=>Math.round((low-1)*i/Math.max(1,labels-1)));
    const xt=[...new Set(xTicks)].map(i=>{const d=lines.find(l=>l.data[i])?.data[i]?.date||'';let t=d.slice(2,10).replace('T',' ');if(t.length>8)t=t.slice(0,8);return `<text class="chart-axis" x="${x(i)}" y="${H-5}" text-anchor="${i===0?'start':i===low-1?'end':'middle'}">${esc(t)}</text>`;}).join('');
    const zeroPath=zero&&min<0&&max>0?`<line class="zero-line" x1="${L}" x2="${W-R}" y1="${y(0)}" y2="${y(0)}"/>`:'';
    const scale=right?`<line class="chart-grid" x1="${W-R}" x2="${W-R}" y1="${T}" y2="${T+ih}"/>${ty.map(v=>`<text class="chart-axis" x="${W-R+5}" y="${y(v)+3}">${format(v)}</text>`).join('')}`:'';
    const clipId='chart-clip-'+Math.random().toString(36).slice(2);
    return `<svg class="data-svg" role="img" aria-label="历史行情趋势图" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><clipPath id="${clipId}"><rect x="${L}" y="${T}" width="${iw}" height="${ih}"/></clipPath></defs>${grid}${zeroPath}${scale}<g clip-path="url(#${clipId})">${graph}</g>${xt}</svg>`;
  }
  function lineChart(host,lines,opts={}){
    const svg=chartSvg(lines,opts);host.innerHTML=svg;
    const s=$('svg',host);if(!s?.classList.contains('data-svg'))return;
    const W=780,H=opts.height||196,L=48,R=opts.right?53:13,T=12,B=25,iw=W-L-R,ih=H-T-B;
    const nums=lines.flatMap(l=>range(l.data.map(v=>v.value)));if(!nums.length)return;
    let min=Math.min(...nums),max=Math.max(...nums);if(opts.zero){min=Math.min(0,min);max=Math.max(0,max);}const span=Math.max(max-min,Math.abs(max)*.0008,1e-7);min-=span*.09;max+=span*.12;
    const dataN=Math.max(...lines.map(l=>l.data.length));let dates=lines.find(l=>l.data.length)?.data||[];
    const frame=host.closest('.chart-frame')||host;
    let tip=$('.chart-tooltip',frame);if(!tip){tip=document.createElement('div');tip.className='chart-tooltip';tip.hidden=true;frame.append(tip);}
    let cross=$('.chart-cross',s);if(!cross){cross=document.createElementNS('http://www.w3.org/2000/svg','line');cross.setAttribute('class','chart-cross');cross.setAttribute('y1',String(T));cross.setAttribute('y2',String(H-B));cross.setAttribute('visibility','hidden');s.append(cross);}
    s.style.touchAction='pan-y';
    function move(ev){
      const r=s.getBoundingClientRect(),px=(ev.clientX-r.left)/r.width*W,index=Math.round((px-L)/iw*(dataN-1));
      if(px<L||px>W-R||index<0||index>=dataN){tip.hidden=true;cross.setAttribute('visibility','hidden');return;}
      const date=lines.find(l=>l.data[index]?.date)?.data[index]?.date||'';cross.setAttribute('x1',String(L+index/(Math.max(1,dataN-1))*iw));cross.setAttribute('x2',String(L+index/(Math.max(1,dataN-1))*iw));cross.setAttribute('visibility','visible');
      const items=lines.map((l,j)=>({l,j,v:l.data[index]})).filter(x=>x.v&&E.num(x.v.value));
      tip.innerHTML=`<strong>${esc(date)}</strong>`+items.map(({l,j,v})=>`<div style="color:${colorFor(j)}">${esc(l.name)} ${esc(C.fmt(v.value,Math.abs(v.value)<1?4:2))}${esc(l.unit||'')}</div>`).join('');
      tip.hidden=false;const maxx=Math.max(0,frame.clientWidth-tip.offsetWidth-6),left=Math.max(3,Math.min(maxx,(px/W)*s.clientWidth+8));tip.style.left=left+'px';tip.style.top='6px';
    }
    const schedule=()=>{if(root.requestAnimationFrame)root.requestAnimationFrame(()=>{})};schedule();
    s.addEventListener('pointermove',move,{passive:true});s.addEventListener('pointerleave',()=>{tip.hidden=true;cross.setAttribute('visibility','hidden')},{passive:true});
    s.addEventListener('click',move,{passive:true});
  }
  function priceSeries(bars){
    const avg=(n,key='close')=>bars.map((_,i)=>({date:bars[i].date,value:i+1<n?null:E.avg(bars.slice(i-n+1,i+1).map(b=>b[key]))}));
    return [{name:'成交量',data:bars.map(b=>({date:b.date,value:b.volume})),kind:'hist',unit:''},...bars.map(b=>({date:b.date,body:b.close-b.open,high:b.high,low:b.low}))]
      .map(x=>x).concat([avg(5).map((v,i)=>({...v,kind:'line'})),avg(10).map(v=>({...v,kind:'line'})),avg(20).map(v=>({...v,kind:'line'}))]);
  }
  function drawCandles(host,bars,options={}){
    if(!bars.length){host.innerHTML='<div class="chart-empty">此标的目前没有可显示数据。</div>';return;}
    const W=780,H=options.height||328,L=51,R=64,T=18,B=23,iw=W-L-R,ih=H-T-B;
    const all=bars.flatMap(b=>[b.high,b.low]),min=Math.min(...all),max=Math.max(...all),pad=(max-min)||max*.01,lo=min-pad*.08,hi=max+pad*.09;
    const x=i=>L+(i+.5)/bars.length*iw,py=v=>T+(hi-v)/(hi-lo)*ih,step=iw/bars.length,cw=Math.max(1,Math.min(9,step*.56));
    const volumeMax=Math.max(...bars.map(b=>b.volume||0),1),volTop=H-60,volHeight=32;
    const vals=[
      ['MA5',5,'var(--brand)'],['MA10',10,'var(--yellow-line)'],['MA20',20,'var(--purple-line)']
    ].filter(([name])=>name==='MA5'?options.ma5!==false:name==='MA10'?options.ma10!==false:options.ma20!==false);
    const avg=n=>bars.map((b,i)=>i+1<n?null:E.avg(bars.slice(i-n+1,i+1).map(x=>x.close)));
    const series=vals.map(([,n,color])=>({n,color,v:avg(n)}));
    const body=bars.map((b,i)=>{const bullish=b.close>=b.open,color=bullish?'var(--up)':'var(--down)',top=py(Math.max(b.open,b.close)),bottom=py(Math.min(b.open,b.close));return `<g><line x1="${x(i)}" y1="${py(b.high)}" x2="${x(i)}" y2="${py(b.low)}" stroke="${color}" stroke-width="1"/><rect x="${x(i)-cw/2}" y="${top}" width="${cw}" height="${Math.max(1,bottom-top)}" fill="${bullish?'var(--surface)':'var(--down)'}" stroke="${color}" stroke-width="${bullish?1.1:.65}"/></g>`;}).join('');
    const grid=Array.from({length:5},(_,i)=>{const v=lo+(hi-lo)*(4-i)/4;return `<g><line class="chart-grid" x1="${L}" x2="${W-R}" y1="${py(v)}" y2="${py(v)}"/><text class="chart-axis" x="${L-6}" y="${py(v)+3}" text-anchor="end">${esc(C.fmt(v,v<10?2:0))}</text></g>`;}).join('');
    const averages=series.map(s=>{const d=s.v.map(v=>E.num(v)?v:null);let previous=-2,path='',parts=[];d.forEach((v,i)=>{if(v==null){if(path)parts.push(`<path d="${path}" fill="none" stroke="${s.color}" stroke-width="1.05" vector-effect="non-scaling-stroke"/>`);path='';previous=-2;}else{path+=`${i>previous+1?'M':'L'}${x(i).toFixed(2)} ${py(v).toFixed(2)} `;previous=i;}});if(path)parts.push(`<path d="${path}" fill="none" stroke="${s.color}" stroke-width="1.05" vector-effect="non-scaling-stroke"/>`);return parts.join('');}).join('');
    const volumes=options.volume===false?'':`<line class="chart-grid" x1="${L}" x2="${W-R}" y1="${volTop+volHeight}" y2="${volTop+volHeight}"/>`+bars.map((b,i)=>`<rect x="${x(i)-cw/2}" y="${volTop+volHeight-Math.max(1,(b.volume/volumeMax)*volHeight)}" width="${cw}" height="${Math.max(1,(b.volume/volumeMax)*volHeight)}" fill="${b.close>=b.open?'var(--up)':'var(--down)'}" opacity=".47"/>`).join('');
    const ticks=[0,.25,.5,.75,1].map(t=>{const i=Math.round((bars.length-1)*t),d=bars[i]?.date||'';return `<text class="chart-axis" x="${x(i)}" y="${H-6}" text-anchor="middle">${esc(d.slice(2,10))}</text>`;}).join('');
    host.innerHTML=`<svg class="ohlc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="K 线、移动均线和成交量图">${grid}<g>${body}${averages}${volumes}</g>${ticks}</svg>`;
    const frame=host.closest('.chart-frame')||host;let tip=$('.chart-tooltip',frame);if(!tip){tip=document.createElement('div');tip.className='chart-tooltip';tip.hidden=true;frame.append(tip);}
    const svg=$('svg',host);svg.addEventListener('pointermove',ev=>{const r=svg.getBoundingClientRect(),i=Math.max(0,Math.min(bars.length-1,Math.round(((ev.clientX-r.left)/r.width*W-L)/iw*bars.length)));const b=bars[i];if(!b)return;tip.innerHTML=`<strong>${esc(b.date)}</strong><div>开 ${C.fmt(b.open)}　高 ${C.fmt(b.high)}</div><div>低 ${C.fmt(b.low)}　收 ${C.fmt(b.close)}</div><div>量 ${esc(C.compact(b.volume))}</div>`;tip.hidden=false;tip.style.left=`${Math.max(2,Math.min(frame.clientWidth-tip.offsetWidth-3,ev.clientX-r.left+9))}px`;tip.style.top='5px';},{passive:true});
    svg.addEventListener('pointerleave',()=>tip.hidden=true,{passive:true});
  }
  function mount(host){
    $$tmp(host,'.chart-shell').forEach(el=>{
      const fn=el.dataset.chartFn;if(fn==='series'){
        const id=el.dataset.id,own=C.chartCatalog?.get(id),dynamic=id==='screen-equity'?C.archiveRecord?.():null;
        const equityRows=dynamic?.test?.rows||dynamic?.rows||[];
        const data=own||C.marketSeries?.get(id)||(equityRows.length?{lines:[{name:'策略净值',data:equityRows.map(r=>({date:r.end||r.date,value:r.equity})),kind:'line'}]}:null);
        if(data)lineChart(el,data.lines,{height:Number(el.dataset.height)||196,zero:el.dataset.zero==='true'||data.zero});
      }else if(fn==='kline'){
        const s=C.getStock();if(!s)return;
        const period=el.dataset.period||state.period,raw=['M5','M15','M30','M60','INTRA'].includes(period)?s.intraday:s.day,bars=E.aggregate(raw,period==='INTRA'?'M5':period);
        drawCandles(el,bars,{height:Number(el.dataset.height)||345,ma5:state.chartOptions.ma,ma10:state.chartOptions.ma,ma20:state.chartOptions.ma,volume:state.chartOptions.vol});
      }else if(fn==='equity'){
        const rec=C.archiveRecord?.();const rows=rec?.rows||[];
        lineChart(el,[{name:'策略净值',data:rows.map(r=>({date:r.end||r.date,value:r.equity}))}],{height:Number(el.dataset.height)||190});
      }
    });
  }
  function $$tmp(host,selector){return [...host.querySelectorAll(selector)];}
  root.CBCharts={lineChart,drawCandles,mount,colorFor};
})(globalThis);
