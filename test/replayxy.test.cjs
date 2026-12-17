const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const context=vm.createContext({});
for(const file of ['core','core2','core3','sessionflow','replaydata']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',file+'.js'),'utf8'),context,{filename:file});
}
const SL=vm.runInContext('SL',context);
function make(n=150){
  const ch={};for(const [k,v] of Object.entries({BSP:6,TWA:43,TWS:12,HDG:200,SOG:6,Heel:17}))ch[k]=new Float64Array(n).fill(v);
  return SL.analyse({t0:10000,n,ch},{skipPhases:true});
}
const opt={x:'TWS',y:'BSP',period:'30',excludeTurns:true};
test('exploratory phases have stable boundaries, require simultaneous samples, respect exclusions, and do not write to the reviewed list',()=>{
  const D=make();D.ch.TWS[8]=NaN;D.ch.BSP[42]=NaN;D.L.motor.fill(1,60,90);
  const mask=SL.replayMask(D,{a:{start:102000,end:103000,performance:false}});
  const ps=SL.xyWindows(D,mask,opt);
  assert.deepEqual(Array.from(ps,p=>p.i),[120]);assert.equal(D.phases.length,0);
  assert.equal(SL.xyAt(ps,120).i,120);assert.equal(SL.xyAt(ps,150),null);
  const other=SL.xyWindows(D,mask,{...opt,x:'HDG',y:'Heel'});
  assert.deepEqual(Array.from(other,p=>p.i),[0,30,120]);
  assert.equal(SL.xyFilter(other,{minWind:13},0,150).length,0);
  assert.equal(SL.xyFilter(other,{tack:'Stbd'},10,150).length,2);
});
test('temporary windows skip turns and stop at sail and leg boundaries',()=>{
  const D=make(240),mask=SL.replayMask(D,{});D.mans=[{i:60}];
  D.L.sailState=new Int32Array(240).fill(1,155);
  D.L.leg.fill(2,201);
  const ps=SL.xyWindows(D,mask,opt);
  assert.deepEqual(Array.from(ps,p=>[p.i,p.i1]),[[0,30],[105,135],[155,185],[201,231]]);
  assert.ok(SL.xyWindows(D,mask,{...opt,excludeTurns:false}).some(p=>p.i===60));
});
test('stored windows honour phase quality and keep their original timestamps',()=>{
 const D=make(),mask=SL.replayMask(D,{});
 D.phases=SL.xyWindows(D,mask,opt);const original=JSON.stringify(D.phases);
 assert.equal(SL.xyWindows(D,mask,{...opt,period:'saved'},{minBsp:7}).length,0);
 assert.equal(SL.xyWindows(D,mask,{...opt,period:'saved'},{minBsp:5}).length,5);
 assert.equal(JSON.stringify(D.phases),original);
});
test('reference requires equal full sail state and boeg, time independence, coverage and matching conditions',()=>{
  const D=make(270);const ps=SL.xyWindows(D,SL.replayMask(D,{}),opt);
  for(const p of ps){p.sails='J2';p.sailConfig='Main;J2;;';p.v.BSP=7;}
  const a=ps[0];a.v.BSP=6;
  ps[1].sailConfig='Other;J2;;';ps[2].tack='Port';ps[3].v.TWS=13.1;ps[4].v.absTWA=39;
  ps[5].i=1;ps[5].i1=31;ps[6].coverage.BSP=.99;ps[7].v.TWS=12.8;ps[8].v.TWS=12.2;
  assert.equal(SL.xyReference(ps,a,'BSP'),ps[8]);
  a.sails='None';assert.equal(SL.xyReference(ps,a,'BSP'),null);
});
test('A/B time alignment does not stretch gaps or the shorter trace and uses shortest angular difference',()=>{
 const D=make(20);D.ch.HDG.fill(359,0,10).fill(1,10);
 const mask=SL.replayMask(D,{});mask[12]=1;
 const trace=SL.pairedTrace(D,mask,[{lo:0,hi:10},{lo:10,hi:17}],'HDG');
 assert.equal(trace.length,10);assert.equal(trace.series[1].length,7);
 assert.equal(trace.difference(0),2);assert.ok(trace.range[1]-trace.range[0]<3);
 assert.ok(Number.isNaN(trace.difference(2)));assert.ok(Number.isNaN(trace.difference(8)));
 const axis=SL.xyAxis(D,'HDG',[{v:{HDG:1}},{v:{HDG:359}}]);
 assert.ok(axis.range[1]-axis.range[0]<3);
});
test('heading stability works without HDG on either axis and group means use only complete phases',()=>{
  const D=make(120);D.ch.HDG[0]+=60;D.ch.TWS[70]=NaN;
  const ps=SL.xyWindows(D,SL.replayMask(D,{}),{...opt,x:'absTWA'});
  assert.deepEqual(Array.from(SL.xyFilter(ps,{sdHdg:5},0,120),p=>p.i),[30,60,90]);
  const [a,b]=SL.xyContrast(ps,ps.slice(0,2),['TWS','BSP']);
  assert.deepEqual([a.focus.n,a.other.n,b.focus.n,b.other.n],[2,1,2,2]);
});
