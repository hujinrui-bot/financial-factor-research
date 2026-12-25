const {test} = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');

const date = n => new Date(Date.UTC(2025, 0, n + 1)).toISOString().slice(0, 10);
const bars = values => values.map((close, i) => ({date:date(i), open:close, high:close+1, low:close-1, close, volume:i+1}));
const approx = (a,b,e=1e-9) => assert.ok(Math.abs(a-b)<e, `Expected ${a} ≈ ${b}`);

test('CSV keeps quoted fields, BOM and multiline values intact', () => {
  const rows=E.parseCSV('\ufeffdate,name,detail\r\n2025-01-01,"债,券","甲\n乙"\r\n2025-01-02,"\"\"成交\"\"",x\r\n');
  assert.deepEqual(rows, [{date:'2025-01-01',name:'债,券',detail:'甲\n乙'},{date:'2025-01-02',name:'"成交"',detail:'x'}]);
});
test('CSV rejects ambiguous columns and malformed records', () => {
  assert.throws(()=>E.parseCSV('date,date\n1,2'), /重复/);
  assert.throws(()=>E.parseCSV('date,close\n1'), /列数/);
  assert.throws(()=>E.parseCSV('date,close\n1,"x'), /引号/);
});
test('dates must exist on the calendar and yield files cannot duplicate dates', () => {
  assert.throws(()=>E.yieldRows([{date:'2025-02-31',y1:1,y3:2}]),/日期/);
  assert.throws(()=>E.yieldRows([{date:date(1),y1:1,y3:2},{date:date(1),y1:2,y3:2}]),/重复/);
  assert.deepEqual(E.yieldRows([{date:date(2),y1:'1',y3:'1.3'},{date:date(1),y1:1,y3:1.2}]).map(x=>x.date),[date(1),date(2)]);
});
test('rolling rank is causal, supports ties, and requires a full window', () => {
  const ranks=E.rollingRank([7,5,5,9,5],3);
  assert.deepEqual(ranks,[null,null,0.25,1,0.25]);
  assert.deepEqual(E.rollingRank([5,5,5],3), [null,null,0.5]);
});
test('spread uses previous signal, next observation, and cost on each leg change', () => {
  const sp=[10,7,4,5,8,9,7].map((v,i)=>({date:date(i),bp:v}));
  const r=E.runSpread(sp,{window:3,direction:'steep',entry:20,exit:80,cost:0.25,take:0,stop:0});
  assert.equal(r.trades.length,1);
  assert.deepEqual([r.trades[0].signalDate,r.trades[0].entryDate,r.trades[0].exitDate],[date(2),date(3),date(5)]);
  approx(r.trades[0].net,3.5);
  approx(r.series[2].equity,0);
  approx(r.series[3].equity,-.25);
  approx(r.total,3.5);
});
test('spread direction and DV01-neutral mark agree as a wide spread narrows', () => {
  const r=E.runSpread([2,5,8,7,5,4].map((v,i)=>({date:date(i),bp:v})),{window:3,direction:'flat',entry:80,exit:20,cost:0,take:0,stop:0});
  assert.equal(r.trades[0].entryDate,date(3));
  assert.equal(r.trades[0].exitDate,date(5));
  approx(r.total,3);
});
test('spread stop is flagged at the breach and executed on the following observation', () => {
  const r=E.runSpread([9,8,7,6,3,4,10].map((v,i)=>({date:date(i),bp:v})),{window:3,direction:'steep',entry:20,exit:100,cost:0,take:0,stop:2});
  assert.equal(r.trades[0].reason,'止损');
  assert.equal(r.trades[0].exitDate,date(5));
  approx(r.trades[0].net,-2);
});
test('a final pending signal does not create a trade or change performance', () => {
  const r=E.runSpread([3,2,1].map((v,i)=>({date:date(i),bp:v})),{window:3,direction:'steep',entry:20,exit:80,cost:0.2,take:0,stop:0});
  assert.equal(r.trades.length,0);assert.equal(r.open,null);assert.equal(r.total,0);
});
test('spread parameter selection never uses the held-out segment', () => {
  let rows=Array.from({length:80},(_,i)=>({date:date(i),bp:10+5*Math.sin(i/3)}));
  const settings={window:5,direction:'steep',entry:20,exit:80,cost:.2,take:0,stop:0};
  const a=E.walkSpread(rows,settings,.65);
  rows=rows.map((r,i)=>i>=52?{...r,bp:1000*Math.cos(i)}:r);
  const b=E.walkSpread(rows,settings,.65);
  assert.ok(a.leaderboard.length>0);
  assert.deepEqual(a.leaderboard,b.leaderboard);
  assert.deepEqual(a.best,b.best);
  assert.notEqual(a.test.total,b.test.total);
});
test('formula applies arithmetic, precedence, MA and noncurrent REF', () => {
  const source=bars([10,11,13,12,9]);
  assert.deepEqual(E.runFormula('CLOSE > MA(CLOSE, 3) AND CLOSE > REF(CLOSE, 1)',source), [null,null,1,0,0]);
  assert.deepEqual(E.runFormula('2 + 3 * 4 - 3',source),[11,11,11,11,11]);
});
test('formula keeps warm-up and division-by-zero missing', () => {
  const source=bars([3,5,6,8]);
  assert.deepEqual(E.runFormula('REF(CLOSE, 2) / (VOL - 3)',source),[null,null,null,5]);
  assert.deepEqual(E.runFormula('CROSS(CLOSE, MA(CLOSE, 2))',bars([2,1,3])),[null,null,1]);
});
test('formula syntax rejects execution, unknown functions, and a forward reference', () => {
  assert.throws(()=>E.compileFormula('fetch("http://example.com")'),/字符|函数/);
  assert.throws(()=>E.compileFormula('BOGUS(CLOSE, 2)'),/函数/);
  assert.throws(()=>E.compileFormula('REF(CLOSE, -1)'),/周期/);
  assert.throws(()=>E.compileFormula('CLOSE.constructor'),/字符/);
});
test('OHLC import rejects impossible bars and retains rows grouped by code', () => {
  const base={date:date(0),symbol:'A',open:'2',high:'3',low:'1',close:'2.5',volume:'200'};
  assert.equal(E.stockRows([{...base},{...base,symbol:'B'}]).length,2);
  assert.throws(()=>E.stockRows([{...base,high:'1'}]),/OHLC/);
  assert.throws(()=>E.stockRows([{...base},{...base}]),/重复/);
  assert.throws(()=>E.stockRows([{...base,volume:' '}]),/volume/);
});
test('selects only real formula matches and excludes index rows', () => {
  const pool=[{symbol:'UP',group:'沪深A股',day:bars([3,4,8])},{symbol:'DOWN',group:'沪深A股',day:bars([8,4,3])},{symbol:'IDX',group:'指数',day:bars([1,3,5])}];
  assert.deepEqual(E.screen(pool,'CLOSE > REF(CLOSE,1)').map(x=>x.symbol),['UP']);
});
test('equity backtest enters on next open and cannot earn the previous gap', () => {
  const data=bars([2,4,9,15]);data[2]={...data[2],open:8};data[3]={...data[3],open:12,low:11};
  const r=E.testEquity([{symbol:'A',group:'沪深A股',day:data}],'CLOSE > REF(CLOSE,1)',{cost:0});
  assert.equal(r.rows[0].equity,1);
  assert.equal(r.rows.find(v=>v.date===date(1)).count,0);
  assert.equal(r.rows.find(v=>v.date===date(2)).count,1);
  approx(r.rows.find(v=>v.date===date(2)).equity,1.5);
});
test('shape distance is insensitive to shift and positive scale', () => {
  approx(E.shapeDistance([1,3,2,4],[11,15,13,17]),0);
  assert.ok(E.shapeDistance([1,3,2,4],[4,2,3,1])>1);
});
test('crowding classifies separately by volume ratio and hedge pressure', () => {
  const base={date:date(0),contract:'T1',open:100,close:101,totalVolume:100,totalOI:100,totalChange:20};
  const r=E.memberCrowding([{...base,member:'A',volume:80,long:30,short:10,deltaLong:26,deltaShort:0},
    {...base,member:'B',volume:20,long:10,short:30,deltaLong:1,deltaShort:1}]);
  approx(r[0].sc1,.5);
  approx(r[0].sc2,-.5);
  assert.equal(r[0].n1,1);assert.equal(r[0].n2,1);
});
test('crowding signals are causal and suppress a cross-contract return', () => {
  const vals=[-.5,.2,.8,.9,.5,.3,.2];
  const rows=vals.map((s,i)=>({date:date(i),contract:i<4?'T1':'T2',open:i<4?100+i:120+i,close:i<4?100+i:120+i,sc1:s,sc2:s}));
  const r=E.runCrowding(rows,{window:3,smooth:1,top:80,bottom:20,cooldown:0,cost:0});
  assert.equal(r.rows[2].signal,-1);
  assert.equal(r.rows[2].position,0);
  assert.equal(r.rows[3].position,-1);
  approx(r.rows[3].daily,0);
  assert.equal(r.rows[4].position,0);
});
test('factor ranking uses average ties and excludes undefined constant correlation', () => {
  approx(E.spearman([1,1,2,3],[4,4,5,7]),1);
  assert.equal(E.spearman([1,1,1],[2,3,4]),null);
});
test('context calibration excludes labels unavailable as of the first test date', () => {
  const panels=[];
  for(let t=0;t<10;t++) for(let i=0;i<8;i++) panels.push({date:date(t),realizedOn:date(t+2),symbol:'S'+i,feature:i,a:i,b:7-i,ret:i/100});
  const a=E.runContext(panels,.6);
  const changed=panels.map(v=>v.date===date(5)?{...v,ret:-10*v.ret}:v);
  const b=E.runContext(changed,.6);
  assert.deepEqual(a.weights,b.weights);
  assert.equal(a.trainEnd,date(3));
  assert.equal(a.testStart,date(6));
  assert.ok(a.rows.length>=3);
});
test('OLS predicts independently calculated values and attributes each driver', () => {
  const xs=[[0,0],[1,0],[0,2],[1,1],[2,3],[3,1]];
  const fit=E.fitOLS(xs,[2,5,0,4,5,10]);
  const out=fit.predict([2,2]);
  approx(out.y,6);approx(out.contributions.reduce((a,b)=>a+b,fit.intercept),6);
  approx(fit.r2,1);
});
test('rolling attribution estimates current drivers with earlier rows only', () => {
  const data=Array.from({length:18},(_,i)=>({date:date(i),y:5+2*i+(i===12?10:0),x:[i]}));
  const a=E.runAttribution(data,8);
  const target=a.rows.find(v=>v.date===date(12));
  approx(target.pred,29);approx(target.actual,39);approx(target.residual,10);
});
test('Markdown/CSV exports retain signs and escape spreadsheet formula text', () => {
  const out=E.makeCSV([['日期','净值'],['2025-01-01',-2],['=oops','有,逗号']]);
  assert.match(out,/2025-01-01,-2/);
  assert.match(out,/'=oops,"有,逗号"/);
});
