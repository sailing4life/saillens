'use strict';
// Replay uses half-open 1 Hz ranges, including the seconds between generated phases.
(() => {
  function replayBlocks(D) {
    const {i0,i1,L,ch}=D, blocks=[];
    const name=a=>a<70?'Upwind':a>115?'Downwind':'Reach';
    function add(lo,hi,race=0,leg=0) {
      const angle=SL.mean(ch.absTWA.subarray(lo,hi));
      blocks.push({lo,hi,race,leg,mode:Number.isFinite(angle)?name(angle):'Onbekend'});
    }
    // Preserve event boundaries even if two successive legs have the same mode.
    for(let i=i0;i<i1;){
      const start=i,r=L.race[i],l=L.leg[i];
      while(++i<i1 && L.race[i]===r && L.leg[i]===l){}
      if(r>0)add(start,i,r,l);
    }
    if(blocks.length)return blocks;
    // Without marks, suggest sustained sailing modes. Never write inferred events.
    let start=i0,mode=null,next=null,since=i0;
    for(let i=i0;i<=i1;i++){
      const current=i===i1||L.motor[i]||!(ch.BSP[i]>1)||!Number.isFinite(ch.absTWA[i])?null:name(ch.absTWA[i]);
      if(!current){
        if(mode && i-start>=60)add(start,i);
        mode=next=null;
      }else if(!mode){
        start=i;mode=current;
      }else if(current===mode)next=null;
      else if(next!==current){next=current;since=i;}
      else if(i-since>=29){
        if(since-start>=60)add(start,since);
        start=since;mode=current;next=null;
      }
    }
    return blocks;
  }
  // Compute exclusions once per render. Re-evaluate the mask when reviews change.
  function replayMask(D,reviews){
    const mask=new Uint8Array(D.n);
    for(const r of Object.values(reviews||{})){
      if(!r.invalid && r.performance!==false)continue;
      const start=Math.floor((r.start-D.raw.t0)/1000),end=Math.ceil((r.end-D.raw.t0)/1000);
      if(end>0 && start<D.n)mask.fill(1,Math.max(0,start),Math.min(D.n,end));
    }
    for(let i=D.i0;i<D.i1;i++)if(D.L.motor[i])mask[i]=1;
    return mask;
  }
  const metrics=['BSP','SOG','VMG','BSP_trg%','VMG%','TWS','TWD','absTWA','abs_heel','abs_rudder'];
  function replayStats(D,mask,lo,hi){
    const out={lo,hi,values:{},counts:{}};
    for(const k of metrics){
      const a=D.ch[k];if(!a)continue;
      let sum=0,sin=0,n=0;
      for(let i=lo;i<hi;i++){
        if(mask[i]||!Number.isFinite(a[i]))continue;
        if(k==='TWD'){sum+=Math.cos(a[i]*SL.D2R);sin+=Math.sin(a[i]*SL.D2R);}
        else sum+=a[i];
        n++;
      }
      out.counts[k]=n;
      out.values[k]=!n?NaN:k!=='TWD'?sum/n:Math.hypot(sum,sin)<1e-8?NaN:SL.w360(Math.atan2(sin,sum)*SL.R2D);
    }
    return out;
  }
  // Linear sample deviation for ordinary channels. For bearings and signed wind
  // angles use residuals in [-180,180) around the circular centre.
  function channelStats(data,mask,lo,hi,circular=false,signed=false){
    let n=0,x=0,y=0;
    for(let i=lo;i<hi;i++){
      const v=data[i];if(mask[i]||!Number.isFinite(v))continue;
      if(circular){x+=Math.cos(v*SL.D2R);y+=Math.sin(v*SL.D2R);}else x+=v;
      n++;
    }
    const avg=!n?NaN:!circular?x/n:Math.hypot(x,y)<1e-8?NaN:
      (signed?SL.w180:SL.w360)(Math.atan2(y,x)*SL.R2D);
    let sum=0;
    for(let i=lo;i<hi;i++){
      if(mask[i]||!Number.isFinite(data[i]))continue;
      const d=data[i]-avg;
      sum+=(circular?SL.w180(d):d)**2;
    }
    return {avg,sd:n>1?Math.sqrt(sum/(n-1)):NaN,n};
  }
  // Preserve the first, last and both extremes of each uninterrupted bucket.
  // Compute bearing extrema after wrapping around the visible mean.
  function timeTrace(D,key,lo,hi,buckets=1800){
    const data=D.ch[key],pts=[];
    const angular=SL.ANG.test(key)||D.formulaAngles?.includes(key);
    const ref=angular&&data?SL.cmean(data.subarray(lo,hi)):NaN;
    const value=v=>Number.isFinite(ref)?ref+SL.w180(v-ref):v;
    let min=Infinity,max=-Infinity;
    if(data){
      const step=Math.max(1,Math.ceil((hi-lo)/Math.max(1,buckets)));
      for(let start=lo;start<hi;start+=step){
        const end=Math.min(start+step,hi);
        for(let i=start;i<end;){
          if(!Number.isFinite(data[i])){
            if(pts.length&&Number.isFinite(pts.at(-1)[1]))pts.push([i,NaN]);
            i++;continue;
          }
          const first=i;
          let low=i,high=i,bottom=Infinity,top=-Infinity;
          while(i<end&&Number.isFinite(data[i])){
            const v=value(data[i]);
            if(v<bottom){bottom=v;low=i;}
            if(v>top){top=v;high=i;}
            i++;
          }
          min=Math.min(min,bottom);max=Math.max(max,top);
          pts.push([first,value(data[first])]);
          if(i-first>2){
            const a=Math.min(low,high),b=Math.max(low,high);
            if(a>first&&a<i-1)pts.push([a,value(data[a])]);
            if(b>a&&b<i-1)pts.push([b,value(data[b])]);
          }
          if(i-1!==first)pts.push([i-1,value(data[i-1])]);
        }
      }
    }
    const pad=(max-min)*.08||.5;
    return {pts,ref,min,max,yr:Number.isFinite(min)?[min-pad,max+pad]:[0,1]};
  }
  Object.assign(SL,{timeTrace,channelStats,replayBlocks,replayMask,replayStats,replayMetrics:metrics});
})();

// Linked XY view. Point membership is independent of cursor, zoom and axis filters.
(()=>{
  const finite=Number.isFinite;
  function xyWindows(D,mask,opt,quality){
    const duration=Number(opt.period),saved=opt.period==='saved';
    if(!saved && ![10,30,60].includes(duration))throw new Error('Ongeldige faseduur');
    const keys=new Set(['BSP','SOG','HDG','TWA','absTWA','TWS','VMG','VMG%','BSPpol%','abs_heel','abs_rudder',opt.x,opt.y]);
    const ch=Object.fromEntries([...keys].filter(k=>D.ch[k]).map(k=>[k,D.ch[k]]));
    const ps=saved?D.phases:SL.replayWindows(D,duration,ch,opt.excludeTurns);
    const rows=[];
    for(const p of ps){
      if(saved&&!SL.phaseMatchesQuality(p,quality))continue;
      if(p.i<D.i0||p.i1>D.i1||p.i1<=p.i)continue;
      if(mask.subarray(p.i,p.i1).some(Boolean))continue;
      // Both axes must represent exactly the same seconds.
      const complete=k=>finite(p.v[k])&&(p.coverage?.[k]===1||
        (p.coverage?.[k]==null&&D.ch[k]?.subarray(p.i,p.i1).every(finite)));
      if(!complete(opt.x)||!complete(opt.y))continue;
      // A shortened headsail label can hide a different main or a reef.
      const sailConfig=D.L.sailConfigs?.[D.L.sailState?.[p.i]];
      const sameTack=D.ch.TWA.subarray(p.i,p.i1).every(a=>finite(a)&&(a>=0?'Stbd':'Port')===p.tack);
      rows.push({...p,sailConfig,sameTack});
    }
    return rows.sort((a,b)=>a.i-b.i);
  }
  function xyFilter(ps,filters,lo,hi){
    return ps.filter(p=>p.i>=lo&&p.i1<=hi&&SL.phaseMatchesQuality(p,filters)&&
      ((filters.minWind==null&&filters.maxWind==null)||
       (finite(p.v.TWS)&&p.coverage?.TWS>=.95&&
        p.v.TWS>=(filters.minWind??-Infinity)&&p.v.TWS<=(filters.maxWind??Infinity))));
  }
  // VMG here is the magnitude along the wind axis. Comparing reaches by
  // that quantity would favour sailing away from a beam reach.
  function xyReference(ps,a,metric){
    const known=p=>p&&p.sameTack&&p.sails&&p.sails!=='-'&&p.sails!=='None'&&['Port','Stbd'].includes(p.tack)&&
      ['Upwind','Downwind','Reaching','BroadReaching'].includes(p.mode)&&
      ['TWS','absTWA','BSP',metric].every(k=>finite(p.v[k])&&p.coverage?.[k]===1);
    if(!known(a)||!['VMG','BSP'].includes(metric)||
       (metric==='VMG'&&!['Upwind','Downwind'].includes(a.mode)))return null;
    let best=null,score=Infinity;
    for(const p of ps){
      if(!known(p)||p.tack!==a.tack||p.sails!==a.sails||p.sailConfig!==a.sailConfig||p.mode!==a.mode||
        (p.i<a.i1&&p.i1>a.i)||p.i1-p.i!==a.i1-a.i||p.v[metric]<=a.v[metric])continue;
      const wind=Math.abs(p.v.TWS-a.v.TWS),angle=Math.abs(p.v.absTWA-a.v.absTWA);
      if(wind>1||angle>3)continue;
      const distance=wind**2+(angle/3)**2;
      if(distance<score||(distance===score&&p.v[metric]>best.v[metric])){
        best=p;score=distance;
      }
    }
    return best;
  }
  function xyAt(ps,i){
    let lo=0,hi=ps.length;
    while(lo<hi){const j=(lo+hi)>>1;if(ps[j].i<=i)lo=j+1;else hi=j;}
    return lo&&i<ps[lo-1].i1?ps[lo-1]:null;
  }
  // Unwrap bearings around the circular centre. Keep the original value in the tooltip and CSV.
  function xyAxis(D,key,ps){
    const angle=SL.ANG.test(key)||D.formulaAngles?.includes(key)||['TWA','AWA','MWA'].includes(key);
    const centre=angle?SL.cmean(ps.map(p=>p.v[key])):0;
    const ref=angle&&['TWA','AWA','MWA'].includes(key)?SL.w180(centre):centre;
    const get=p=>angle?ref+SL.w180(p.v[key]-ref):p.v[key];
    let low=Infinity,high=-Infinity;
    for(const p of ps){const value=get(p);low=Math.min(low,value);high=Math.max(high,value);}
    const padding=(high-low)*.07||Math.abs(low)*.02||1;
    return {get,range:[low-padding,high+padding],angle};
  }
  function xyContrast(ps,selected,metrics){
    const set=new Set(selected),rest=ps.filter(p=>!set.has(p));
    return metrics.map(k=>{
      const stats=group=>{
        const values=group.filter(p=>finite(p.v[k])&&p.coverage?.[k]===1).map(p=>p.v[k]);
        return {mean:SL.mean(values),n:values.length};
      };
      return {k,focus:stats(selected),other:stats(rest)};
    }).filter(row=>row.focus.n||row.other.n);
  }
  Object.assign(SL,{xyWindows,xyFilter,xyReference,xyAt,xyAxis,xyContrast});
})();

// Elapsed seconds are aligned at the two starts. Never stretch a shorter interval.
(()=>{
  function pairedTrace(D,mask,pair,key){
    const channel=D.ch[key];
    const angular=SL.ANG.test(key)||D.formulaAngles?.includes(key)||['TWA','AWA','MWA'].includes(key);
    const length=Math.max(...pair.map(p=>p.hi-p.lo));
    const series=pair.map(({lo,hi})=>Float64Array.from(channel.subarray(lo,hi),(v,i)=>mask[i+lo]?NaN:v));
    let centre=0;
    if(angular){
      let x=0,y=0;
      for(const row of series)for(const v of row)if(Number.isFinite(v)){x+=Math.cos(v*SL.D2R);y+=Math.sin(v*SL.D2R);}
      centre=Math.atan2(y,x)*SL.R2D;
      if(SL.ANG.test(key)||D.formulaAngles?.includes(key))centre=SL.w360(centre);
    }
    const unwrap=v=>angular?centre+SL.w180(v-centre):v;
    let low=Infinity,high=-Infinity;
    for(const row of series)for(const v of row)if(Number.isFinite(v)){
      const a=unwrap(v);low=Math.min(low,a);high=Math.max(high,a);
    }
    const margin=(high-low)*.10||.1;
    return {length,series,unwrap,range:Number.isFinite(low)?[low-margin,high+margin]:null,
      difference:i=>angular?SL.w180(series[1][i]-series[0][i]):series[1][i]-series[0][i]};
  }
  SL.pairedTrace=pairedTrace;
})();
