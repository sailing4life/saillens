/* Target advice: what this boat sails upwind and downwind, set against the polar it started with.
   Every phase is expressed relative to the polar at its own wind speed, so a wide wind band can be used
   without mixing wind strengths. Neighbouring phases are joined into runs of about two minutes: a single
   30 s phase often looks fast through leftover speed from bearing away or a lull in the wind reading.
   Each day counts as one opinion, both tacks weigh the same, and few days keep the advice close to the polar. */
Object.assign(SL,(()=>{
 const D2R=Math.PI/180,fin=Number.isFinite,mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
 const OPT={band:2,runMs:120000,gapMs:60000,top:1/3,minRuns:3,prior:.5};
 const vmgOf=(twa,bsp)=>Math.abs(bsp*Math.cos(twa*D2R));
 const targetOf=(P,mode,w)=>{const t=mode==='Upwind'?P.up(w):P.dn(w);return {twa:t.twa,bsp:t.bsp,vmg:vmgOf(t.twa,t.bsp)};};
 /* Not every log has a forestay sensor. */
 const known=(a,k)=>{const v=a.map(x=>x[k]).filter(fin);return v.length?mean(v):NaN;};
 function runs(phases,P,mode,o){
  const list=[];
  for(const p of phases){
   if(p.mode!==mode)continue;const w=p.v.TWS,twa=Math.abs(p.v.TWA),bsp=p.v.BSP;
   if(!fin(w)||!fin(twa)||!fin(bsp)||!(w>0)||!(bsp>0))continue;const t=targetOf(P,mode,w);if(!(t.vmg>0))continue;
   list.push({day:String(p.sessionId??p.day??''),tack:p.tack,t:p.t??0,ms:(p.dur||30)*1000,w,ratio:vmgOf(twa,bsp)/t.vmg,da:twa-t.twa,heel:Math.abs(p.v.Heel),forestay:p.v.Forestay});
  }
  list.sort((a,b)=>a.day<b.day?-1:a.day>b.day?1:a.t-b.t);
  const out=[];let cur=null;
  for(const p of list){
   if(!cur||cur.day!==p.day||cur.tack!==p.tack||p.t-cur.end>o.gapMs||p.t+p.ms-cur.t>o.runMs+p.ms/2)out.push(cur={day:p.day,tack:p.tack,t:p.t,all:[]});
   cur.all.push(p);cur.end=p.t+p.ms;
  }
  return out.map(r=>({day:r.day,tack:r.tack,n:r.all.length,...Object.fromEntries(['w','ratio','da','heel'].map(k=>[k,mean(r.all.map(p=>p[k]))])),forestay:known(r.all,'forestay')}));
 }
 /* One day at one wind speed: the best third of the runs on each tack. */
 function dayLevel(rs,w,o){
  const near=rs.filter(r=>Math.abs(r.w-w)<=o.band),sides=[];
  for(const tack of ['Port','Stbd']){
   const g=near.filter(r=>r.tack===tack);if(g.length<o.minRuns)continue;
   const top=g.sort((a,b)=>b.ratio-a.ratio).slice(0,Math.max(2,Math.round(g.length*o.top)));
   sides.push({tack,ratio:mean(top.map(r=>r.ratio)),da:mean(top.map(r=>r.da)),heel:mean(top.map(r=>r.heel)),forestay:known(top,'forestay')});
  }
  if(!sides.length)return null;
  // Runs close to this wind speed say more about it than runs at the edge of the band.
  const weight=Math.min(1,near.reduce((n,r)=>n+1-Math.abs(r.w-w)/(o.band+1),0)/6);
  return {ratio:mean(sides.map(s=>s.ratio)),da:mean(sides.map(s=>s.da)),heel:mean(sides.map(s=>s.heel)),forestay:known(sides,'forestay'),weight,runs:near.length,phases:near.reduce((n,r)=>n+r.n,0),
   both:sides.length===2,gap:sides.length===2?sides[0].da-sides[1].da:NaN};
 }
 function targetAdvice(phases,P,opt){
  const o={...OPT,...opt},out=[];
  for(const mode of ['Upwind','Downwind']){
   const days=new Map();for(const r of runs(phases,P,mode,o)){if(!days.has(r.day))days.set(r.day,[]);days.get(r.day).push(r);}
   const lo=Math.min(...[...days.values()].flat().map(r=>r.w)),hi=Math.max(...[...days.values()].flat().map(r=>r.w)),rows=[];
   for(const w of o.at||P.rows.map(r=>r.tws)){
    const now=targetOf(P,mode,w),row={mode,tws:w,now,twa:now.twa,bsp:now.bsp,vmg:now.vmg,days:0,runs:0,phases:0,level:'none',points:[]};rows.push(row);
    if(!(w>=lo-.5&&w<=hi+.5))continue;
    const ds=[];for(const [day,rs] of days){const d=dayLevel(rs,w,o);if(d)ds.push({day,...d});}
    if(!ds.length)continue;
    const sum=ds.reduce((n,d)=>n+d.weight,0),avg=k=>ds.reduce((n,d)=>n+d.weight*d[k],0)/sum,spread=k=>{const m=avg(k);return ds.length>1?Math.sqrt(ds.reduce((n,d)=>n+d.weight*(d[k]-m)**2,0)/sum*ds.length/(ds.length-1)):NaN;};
    const trust=sum/(sum+o.prior),gaps=ds.filter(d=>fin(d.gap)).map(d=>d.gap);
    row.sailed={twa:now.twa+avg('da'),vmg:now.vmg*avg('ratio')};row.sailed.bsp=row.sailed.vmg/Math.abs(Math.cos(row.sailed.twa*D2R));
    row.twa=now.twa+trust*avg('da');row.vmg=now.vmg*(1+trust*(avg('ratio')-1));row.trust=trust;
    row.sdPct=spread('ratio')*100;row.sdTwa=spread('da');row.heel=avg('heel');row.forestay=known(ds,'forestay');row.tackGap=gaps.length?mean(gaps):NaN;
    row.days=ds.length;row.runs=ds.reduce((n,d)=>n+d.runs,0);row.phases=ds.reduce((n,d)=>n+d.phases,0);
    row.level=ds.length>=4&&ds.filter(d=>d.both).length>=3&&row.sdPct<=6&&row.sdTwa<=4?'good':ds.length>=2&&row.sdPct<=9&&row.sdTwa<=5?'fair':'thin';
    row.points=ds.map(d=>({day:d.day,twa:now.twa+d.da,vmg:now.vmg*d.ratio}));
   }
   // More wind never lowers a target. Only sailed wind speeds count: an optimistic polar must not pull them up.
   let below=null;
   for(const r of rows){if(!r.days)continue;if(below&&r.vmg<below.vmg&&r.now.vmg>=below.now.vmg)r.vmg=below.vmg;if(r.level!=='thin')below=r;}
   for(const r of rows){r.bsp=r.vmg/Math.abs(Math.cos(r.twa*D2R));r.gain=(r.vmg/r.now.vmg-1)*100;}
   out.push(...rows);
  }
  return out;
 }
 /* Put chosen targets into a copy of the polar. The rest of the curve stays as it was. */
 function applyTargets(polarRows,picks){
  const P=SL.makePolar(polarRows,'file');
  return P.rows.map(r=>{
   const row={...r,pts:r.pts.map(p=>p.slice())};delete row.up;delete row.dn;
   for(const [mode,key,old] of [['Upwind','tu',r.up],['Downwind','td',r.dn]]){
    const t=picks.find(p=>p.mode===mode&&p.tws===r.tws);if(!t)continue;
    const best=vmgOf(t.twa,t.bsp),side=a=>mode==='Upwind'?a<90:a>90;
    // The old optimum makes way for the new one; no other point may beat the target.
    row.pts=row.pts.filter(p=>Math.abs(p[0]-old.twa)>.26&&Math.abs(p[0]-t.twa)>1).map(p=>side(p[0])&&vmgOf(p[0],p[1])>best?[p[0],best/Math.abs(Math.cos(p[0]*D2R))]:p);
    row.pts.push([t.twa,t.bsp]);row.pts.sort((a,b)=>a[0]-b[0]);row[key]=[t.twa,t.bsp];
   }
   return row;
  });
 }
 /* Expedition text with named target columns, so Expedition and SailLens read back exactly these targets. */
 function targetPolarText(polarRows){
  const rows=SL.makePolar(polarRows,'file').rows,at=(r,t)=>t?r.pts.findIndex(p=>Math.abs(p[0]-t[0])<1e-6):-1;
  const up=at(rows[0],rows[0].tu),dn=at(rows[0],rows[0].td),n=rows[0].pts.length;
  const num=x=>String(+x.toFixed(2)),line=r=>[r.tws,...r.pts.flatMap(p=>[num(p[0]),num(p[1])])].join('\t');
  if(up<0||dn<0||rows.some(r=>r.pts.length!==n||at(r,r.tu)!==up||at(r,r.td)!==dn))return rows.map(line).join('\r\n')+'\r\n';
  let k=0;const head=rows[0].pts.map((_,i)=>i===up?'Up':i===dn?'Dn':k++).flatMap(x=>['Twa'+x,'Bsp'+x]);
  return ['\t'+head.join('\t'),...rows.map(line)].join('\r\n')+'\r\n';
 }
 return {targetAdvice,applyTargets,targetPolarText,targetRuns:(ps,P,mode,o)=>runs(ps,P,mode,{...OPT,...o})};
})());
