const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const SL=require('../src/core.js');
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/replaydata.js'),'utf8'),{SL});
function data(n=300){
  return {i0:0,i1:n,n,raw:{t0:1000},L:{motor:new Uint8Array(n),race:new Uint8Array(n),leg:new Uint8Array(n)},
    ch:{BSP:new Float64Array(n).fill(5),absTWA:new Float64Array(n).fill(42),TWD:new Float64Array(n).fill(0)}};
}
test('race boundaries have priority over wind, including adjacent races and clipping',()=>{
  const d=data();d.i0=12;d.i1=230;
  d.L.race.fill(1,0,180).fill(2,180,270);d.L.leg.fill(1,0,105).fill(2,105,180).fill(1,180,270);
  assert.deepEqual(Array.from(SL.replayBlocks(d),b=>[b.race,b.leg,b.lo,b.hi]),[[1,1,12,105],[1,2,105,180],[2,1,180,230]]);
});
test('unmarked suggestions tolerate turns, respect motor time and missing samples, leave races intact',()=>{
  const d=data();d.ch.absTWA.fill(120,12,19).fill(145,90,300);d.L.motor.fill(1,160,170);d.ch.BSP[240]=NaN;
  assert.deepEqual(Array.from(SL.replayBlocks(d),b=>[b.mode,b.lo,b.hi]),[['Upwind',0,90],['Downwind',90,160],['Downwind',170,240]]);
  assert.ok(d.L.race.every(r=>!r));d.ch.absTWA.fill(NaN);assert.equal(SL.replayBlocks(d).length,0);
});
test('independent denominators, circular direction, reviews and motor exclusions',()=>{
  const d=data(6);
  d.ch.TWD.set([359,1,NaN,160,140,130]);d.ch.BSP.set([4,6,8,7,9,10]);d.L.motor[3]=1;
  const mask=SL.replayMask(d,{a:{start:5000,end:6000,performance:false},b:{start:6000,end:7000,invalid:true}});
  const v=SL.replayStats(d,mask,0,6);assert.equal(v.values.TWD,0);assert.equal(v.values.BSP,6);
  assert.equal(v.counts.TWD,2);assert.equal(v.counts.BSP,3);
  assert.ok(Number.isNaN(SL.replayStats(d,mask,3,6).values.BSP));
});
test('cursor table uses valid samples, signed wind and circular residuals at north',()=>{
  const mask=Uint8Array.of(0,0,1,0,0);
  const a=SL.channelStats([359,1,180,NaN,120],mask,0,4,true);
  assert.equal(a.n,2);
  assert.ok(Math.abs(SL.w180(a.avg))<1e-8);
  assert.ok(Math.abs(a.sd-Math.sqrt(2))<1e-8);
  const b=SL.channelStats([-178,178],mask,0,2,true,true);
  assert.equal(Math.abs(b.avg),180);
  assert.ok(Math.abs(b.sd-Math.sqrt(8))<1e-8);
  const c=SL.channelStats([1,3,200],mask,0,3);
  assert.equal(c.avg,2);assert.equal(c.sd,Math.sqrt(2));
  assert.ok(Number.isNaN(SL.channelStats([0,180],mask,0,2,true).avg));
  assert.ok(Number.isNaN(SL.channelStats([0,180],mask,0,1).sd));
});
test('time plots preserve brief peaks and missing samples, including a north crossing',()=>{
  const D={ch:{BSP:Float64Array.of(7,7,15,7,NaN,7,2,7,7),TWD:Float64Array.of(359,2,0,358,1)}};
  const speed=SL.timeTrace(D,'BSP',0,9,1);
  assert.deepEqual(Array.from(speed.pts,([i,v])=>[i,v]),[[0,7],[2,15],[3,7],[4,NaN],[5,7],[6,2],[8,7]]);
  assert.ok(speed.yr[0]<2&&speed.yr[1]>15);
  const wind=SL.timeTrace(D,'TWD',0,5,1);
  assert.ok(Math.abs(wind.max-wind.min-4)<1e-8);
  assert.ok(wind.pts.some(([i])=>i===1)&&wind.pts.some(([i])=>i===3));
  assert.equal(SL.timeTrace(D,'unavailable',0,5).pts.length,0);
  assert.equal(SL.timeTrace(D,'BSP',0,2).max,7);
});
