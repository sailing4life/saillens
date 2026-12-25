'use strict';
/* Season-wide phase selection and target recalculation. No DOM, no session state. */
(() => {
  const fin=Number.isFinite, D2R=Math.PI/180;
  /* The averages a season keeps, checked against the same limits a new session starts with. Spread is not stored per day.
     A value that was never recorded cannot disqualify a phase: imported databases miss some channels. */
  function steadyAverage(p,limits=SL.steadyLimits){
    const within=(v,lo,hi)=>!fin(v)||((lo==null||v>=lo)&&(hi==null||v<=hi));
    return within(p.v.BSP,limits.minBsp)&&within(p.v['BSPpol%'],limits.polMin,limits.polMax)&&within(p.v['VMG%'],limits.vmgMin);
  }
  function seasonSelect(phases,f={}){
    return phases.filter(p=>(!f.boat||(p.boat||'Boat')===f.boat)&&(!f.from||p.day>=f.from)&&(!f.to||p.day<=f.to)&&(!f.race||p.race)&&
      (!f.sails||p.sails===f.sails)&&(!f.tack||p.tack===f.tack)&&(f.twsMin==null||p.v.TWS>=f.twsMin)&&(f.twsMax==null||p.v.TWS<=f.twsMax)&&(!f.steady||steadyAverage(p)));
  }
  /* Targets and percentages against one polar, from the phase averages. Sailing mode stays as it was sailed that day. */
  function retarget(phases,polar){
    return phases.map(p=>{
      const v={...p.v},w=v.TWS,a=Math.abs(v.TWA),b=v.BSP,out={...p,v};
      const keys=['Polar_BSP','Target_TWA','Target_BSP','BSPpol%','BSP_trg%','VMG%','ΔBSP','ΔTWA','ΔVMG','ΔVMG%'];
      for(const k of keys)v[k]=NaN;
      if(![w,a,b].every(fin))return out;
      const vmg=fin(v.VMG)?Math.abs(v.VMG):Math.abs(b*Math.cos(a*D2R)),t=a<90?polar.up(w):polar.dn(w),pb=polar.bsp(w,a),tv=t.bsp*Math.abs(Math.cos(t.twa*D2R));
      v.VMG=vmg;v.Polar_BSP=pb;v.Target_TWA=t.twa;v.Target_BSP=t.bsp;
      if(pb>.5)v['BSPpol%']=b/pb*100;
      if(t.bsp>.5)v['BSP_trg%']=b/t.bsp*100;
      v['ΔBSP']=b-t.bsp;v['ΔTWA']=a-t.twa;v['ΔVMG']=vmg-tv;
      v['VMG%']=['Upwind','Downwind'].includes(p.mode)?(tv>.3?vmg/tv*100:NaN):v['BSPpol%'];v['ΔVMG%']=v['VMG%']-100;
      return out;
    });
  }
  /* Correlation after removing each day's own average: what holds within a day, not what differs between days. */
  function withinDayCorr(phases,fx,fy){
    const days=new Map();
    for(const p of phases){const x=fx(p),y=fy(p);if(!fin(x)||!fin(y))continue;const k=p.sessionId||p.day;if(!days.has(k))days.set(k,[]);days.get(k).push([x,y]);}
    const X=[],Y=[];let used=0;
    for(const rows of days.values()){if(rows.length<5)continue;used++;const mx=SL.mean(rows.map(r=>r[0])),my=SL.mean(rows.map(r=>r[1]));for(const [x,y]of rows){X.push(x-mx);Y.push(y-my);}}
    return {r:used>1?SL.corr(X,Y):NaN,days:used,n:X.length};
  }
  /* Same curves, same polar: ignore values derived when a file is loaded. */
  const polarKey=rows=>JSON.stringify(rows.map(r=>[r.tws,r.pts.map(p=>[p[0],p[1]]).sort((a,b)=>a[0]-b[0]),r.tu||null,r.td||null]).sort((a,b)=>a[0]-b[0]));
  /* Which polars the stored percentages rest on. */
  function dayPolars(days){
    const names=new Set(),rows=new Set();
    for(const d of days){names.add(d.polar||'onbekend');if(d.recipe?.polarRows)rows.add(polarKey(d.recipe.polarRows));}
    return {names:[...names],mixed:names.size>1||rows.size>1};
  }
  Object.assign(SL,{steadyAverage,seasonSelect,retarget,withinDayCorr,polarKey,dayPolars});
})();
