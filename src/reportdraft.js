/* Draft comments for the day report. Every sentence states what the numbers of that section show, with the size of the
   effect; it only names a difference when it is larger than the scatter between phases explains. The sailor decides what it
   means: a draft stays marked as draft until someone has checked it. */
Object.assign(SL,(()=>{
 const fin=Number.isFinite,mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN,sd=a=>{const m=mean(a);return a.length>1?Math.sqrt(a.reduce((n,x)=>n+(x-m)**2,0)/(a.length-1)):NaN;};
 const val=(ps,k)=>ps.map(p=>p.v[k]).filter(fin),avg=(ps,k)=>mean(val(ps,k)),f=(x,d=1)=>{const s=x.toFixed(d);return /^-0(\.0+)?$/.test(s)?s.slice(1):s;},f0=x=>f(x,0),sg=(x,d=1)=>(x>=0?'+':'−')+f(Math.abs(x),d);
 const share=(a,test)=>a.length?a.filter(test).length/a.length*100:NaN;
 /* Neighbouring phases resemble each other, so three of them count as about one independent look. */
 const differs=(a,b,min)=>{if(a.length<6||b.length<6)return false;const d=mean(a)-mean(b),se=Math.sqrt(sd(a)**2/(a.length/3)+sd(b)**2/(b.length/3));return Math.abs(d)>=min&&Math.abs(d)>1.6*se;};
 const residual=(ps,k)=>{const out=new Map();for(const p of ps){const near=ps.filter(q=>Math.abs(q.v.TWS-p.v.TWS)<=1.5&&fin(q.v[k])).map(q=>q.v[k]);if(fin(p.v[k])&&near.length>=6)out.set(p,p.v[k]-SL.median(near));}return out;};
 /* About two minutes on one tack as one observation: a passing shift moves the angle and VMG of a single phase together. */
 function joined(ps){
  const out=[];let cur=null;
  for(const p of [...ps].sort((a,b)=>a.t-b.t)){const same=cur&&cur.tack===p.tack&&cur.sails===p.sails&&cur.n<3&&p.t-cur.end<60000;if(!same)out.push(cur={tack:p.tack,sails:p.sails,n:0,list:[]});cur.list.push(p);cur.n++;cur.end=p.t+(p.dur||30)*1000;}
  return out.map(r=>({tack:r.tack,sails:r.sails,n:r.n,v:Object.fromEntries(['TWS','ΔTWA','VMG%','BSP_trg%','abs_heel','absTWA'].map(k=>[k,avg(r.list,k)]))}));
 }
 /* High against low: the outer thirds of the angle to target, compared at the same wind speed. */
 function modeSplit(phases,mode){
  const ps=joined(phases.filter(p=>p.mode===mode&&fin(p.v['ΔTWA'])&&fin(p.v['VMG%'])&&fin(p.v.TWS))),rs=residual(ps,'ΔTWA'),list=[...rs].sort((a,b)=>a[1]-b[1]);
  if(list.length<15)return null;const n=Math.floor(list.length/3),high=list.slice(0,n).map(x=>x[0]),low=list.slice(-n).map(x=>x[0]);
  const gap=avg(low,'absTWA')-avg(high,'absTWA');if(!(gap>=3))return null;const a=val(low,'VMG%'),b=val(high,'VMG%'),dVmg=mean(a)-mean(b);
  return {high,low,gap,dBsp:avg(low,'BSP_trg%')-avg(high,'BSP_trg%'),dVmg,dHeel:avg(low,'abs_heel')-avg(high,'abs_heel'),clear:Math.abs(dVmg)>=1&&Math.abs(dVmg)>2*Math.sqrt(sd(a)**2/a.length+sd(b)**2/b.length)};
 }
 /* Apparent wind angle on both tacks around each turn, so both sides are measured in the same wind. */
 function awaAcross(phases,mode){
  const ps=phases.filter(p=>p.mode===mode&&fin(p.v.AWA)&&fin(p.t)).sort((a,b)=>a.t-b.t),out=[];
  for(let i=1;i<ps.length;i++){const a=ps[i-1],b=ps[i];if(a.tack===b.tack||b.t-a.t>240000)continue;
   const m=(t,lo,hi)=>mean(ps.filter(p=>p.tack===t&&p.t>=lo&&p.t<=hi).map(p=>Math.abs(p.v.AWA))),x=m(a.tack,a.t-180000,a.t),y=m(b.tack,b.t,b.t+180000);out.push(a.tack==='Port'?x-y:y-x);}
  return out;
 }
 /* Both sides of every turn, averaged over the windows RaceReplay uses: 30 s that end 20 s before and 46 s after it,
    or the windows set for that turn. A turn counts when both sides were sailed near the target angle. */
 function turnPairs(D,type){
  const out=[],up=type==='Tack',c=D.ch;
  for(const m of D.mans){
   if(m.type!==type||m.excluded)continue;const w={before:m.before??20,after:m.after??46,avg:m.avg??30};
   const b=[m.i-w.before-w.avg,m.i-w.before],a=[m.i+w.after-w.avg,m.i+w.after];if(b[0]<D.i0||a[1]>D.i1)continue;
   const get=(k,[x,y],ang)=>{const v=c[k]?Array.from(c[k].subarray(x,y)).filter(fin):[];return v.length<w.avg*.7?NaN:ang?SL.cmean(v):mean(v.map(Math.abs));};
   if(D.mans.some(n=>n!==m&&n.i>b[0]&&n.i<a[1]))continue;
   const side=z=>({t:get('TWA',z),a:get('AWA',z),d:get('TWD',z,true),w:get('TWS',z),s:SL.median(Array.from(c.TWA.subarray(...z)).filter(fin))}),x=side(b),y=side(a);
   if(![x.t,y.t,x.w,y.w].every(fin)||Math.sign(x.s)===Math.sign(y.s))continue;
   const tws=(x.w+y.w)/2,tg=SL.median(D.phases.filter(p=>p.mode===(up?'Upwind':'Downwind')&&Math.abs(p.v.TWS-tws)<=2).map(p=>Math.abs(p.v.TWA)).filter(fin));
   if([x,y].some(q=>up?q.t>=75:q.t<=105)||fin(tg)&&[x,y].some(q=>Math.abs(q.t-tg)>15))continue;
   const [P,S]=x.s<0?[x,y]:[y,x];out.push({i:m.i,tws,awaP:P.a,awaS:S.a,twaP:P.t,twaS:S.t,P:P.d,S:S.d,d:SL.w180(P.d-S.d)});
  }
  return out;
 }
 const look=d=>{d=d.filter(fin);return d.length>=3?{m:mean(d),se:sd(d)/Math.sqrt(d.length),n:d.length}:null;};
 /* AWA port minus starboard over the turns, and the MHU offset that would make the upwind side equal. */
 function awaCheck(D){
  const of=type=>look(turnPairs(D,type).map(x=>x.awaP-x.awaS)),up=of('Tack'),dn=of('Gybe'),clear=x=>!!x&&Math.abs(x.m)>=.8&&Math.abs(x.m)>1.6*x.se;
  return {up,dn,clear,offset:clear(up)?up.m/2:0};
 }
 /* Races as the report counts them: a start without a finish and with at most one leg was recalled or abandoned. */
 function reportRaces(D,events,first=1){
  const all=[...new Set(D.phases.map(p=>p.race).filter(Boolean))],legs=n=>new Set(D.phases.filter(p=>p.race===n).map(p=>p.leg)).size;
  const full=all.filter(n=>legs(n)>1||all.length===1);let k=first;return {races:full,skipped:all.filter(n=>!full.includes(n)),names:Object.fromEntries(full.map(n=>[n,k++]))};
 }
 /* What the boat looked like while the target was reached, per 2 kn of wind. */
 function goodSetup(phases,mode,limit){
  const good=phases.filter(p=>p.mode===mode&&p.v['VMG%']>=limit),bins=new Map();for(const p of good){const w=Math.round(p.v.TWS/2)*2;if(!bins.has(w))bins.set(w,[]);bins.get(w).push(p);}
  const med=(ps,k)=>{const v=val(ps,k);return v.length>=3?SL.median(v):NaN;};
  return [...bins].filter(([,ps])=>ps.length>=4).sort((a,b)=>a[0]-b[0]).map(([tws,ps])=>({tws,n:ps.length,heel:med(ps,'abs_heel'),forestay:med(ps,'Forestay'),awa:med(ps,'absAWA'),twa:med(ps,'absTWA'),bsp:med(ps,'BSP'),rudderP:med(ps.filter(p=>p.tack==='Port'),'Rudder_norm'),rudderS:med(ps.filter(p=>p.tack==='Stbd'),'Rudder_norm')}));
 }
 /* Wind strength on neighbouring upwind and downwind legs; a steady gap points at the instrument, not at the weather. */
 function upDownWind(legs){
  const out=[],race=n=>String(n).split('L')[0];
  for(let i=1;i<legs.length;i++){const a=legs[i-1],b=legs[i];if(race(a.name)!==race(b.name))continue;const up=a.mode==='Upwind'?a:b.mode==='Upwind'?b:null,dn=a.mode==='Downwind'?a:b.mode==='Downwind'?b:null;if(up&&dn)out.push({up:up.name,dn:dn.name,twsUp:up.v.TWS,twsDn:dn.v.TWS,d:dn.v.TWS-up.v.TWS});}
  return out;
 }
 /* Change of wind direction over a leg: the first against the last quarter, on phases, so a tack does not count as a shift. */
 function legShift(D,name){
  const ps=D.phases.filter(p=>p.raceLeg===name&&fin(p.v.TWD));if(ps.length<8)return NaN;const n=Math.max(3,Math.floor(ps.length/4));
  const bal=g=>{const s=['Port','Stbd'].map(t=>g.filter(p=>p.tack===t)).filter(x=>x.length).map(x=>SL.cmean(x.map(p=>p.v.TWD)));return SL.cmean(s);};
  return SL.w180(bal(ps.slice(-n))-bal(ps.slice(0,n)));
 }
 const setting=(events,key)=>{const out=[];for(const e of events||[]){if(e.type!=='ManualEntry')continue;const m=String(e.attr||'').match(new RegExp('(?:^|;)\\s*'+key+'\\s*=\\s*(-?[\\d.]+)'));if(m&&(!out.length||out.at(-1).v!==+m[1]))out.push({t:e.tl,v:+m[1]});}return out;};
 /* previous: {date, phases, events?} of the last sailing day of the same boat. raceName(n) gives the number used in the report. */
 function draftComments(D,{lang='en',previous=null,events=[],raceName=n=>n,races=null,calibration=D,regatta=false}={}){
  const T=(en,nl)=>lang==='nl'?nl:en,tack=t=>t==='Port'?T('port','bakboord'):T('starboard','stuurboord'),Cap=s=>s[0].toUpperCase()+s.slice(1);
  const out={},add=(k,...lines)=>{const l=lines.filter(Boolean);if(l.length)(out[k]||=[]).push(...l);};
  const of=(mode,t)=>D.phases.filter(p=>p.mode===mode&&(!t||p.tack===t)),legName=n=>String(n).replace(/^R(\d+)/,(_,r)=>'R'+raceName(+r));
  for(const mode of ['Upwind','Downwind']){
   const ps=of(mode),key=mode.toLowerCase(),up=mode==='Upwind',where=T(up?'Upwind':'Downwind',up?'Aan de wind':'Voor de wind');if(ps.length<6)continue;
   const vmg=val(ps,'VMG%'),bsp=val(ps,'BSP_trg%'),da=val(ps,'ΔTWA'),db=val(ps,'ΔBSP');
   if(vmg.length>=6){
    /* --- distribution: per second, as in the graphs --- */
    const md=SL.MODES.indexOf(mode),sec=k=>{const a=D.ch[k],o=[];if(a)for(let i=D.i0;i<D.i1;i++)if(D.mode[i]===md&&D.ch.BSP[i]>=D.cfg.minBsp&&fin(a[i]))o.push(a[i]);return o;};
    const sb=sec('BSP_trg%'),sv=sec('VMG%'),line=(name,a)=>a.length<120?'':T(`${name} is centred on ${f0(SL.median(a))}% (${f0(share(a,x=>x>=95&&x<=105))}% of the time within 5% of target, ${f0(share(a,x=>x<95))}% below 95%).`,`${name} ligt rond ${f0(SL.median(a))}% (${f0(share(a,x=>x>=95&&x<=105))}% van de tijd binnen 5% van de target, ${f0(share(a,x=>x<95))}% onder 95%).`);
    const spread=sv.length>=120?SL.quant(sv,.9)-SL.quant(sv,.1):NaN,tws=mean(sec('TWS'));
    add('dist-'+key,line('BSP',sb),line('VMG',sv),spread>=22?(tws<9?T(`The VMG distribution is flat, which is common in light wind (${f(tws)} kn on average): the targets move quickly.`,`De VMG-verdeling is vlak. Dat is gewoon bij weinig wind (gemiddeld ${f(tws)} kn): de targets verschuiven dan snel.`):T('The VMG distribution is wide for this wind strength.','De VMG-verdeling is breed voor deze windsterkte.')):'');
    /* --- against target --- */
    const angle=Math.abs(mean(da))<1?T('on the target angle','op de targethoek'):T(`${f(Math.abs(mean(da)))}° ${mean(da)>0?'lower':'higher'} than target`,`${f(Math.abs(mean(da)))}° ${mean(da)>0?'lager':'hoger'} dan de target`);
    add('targets-'+key,T(`${where} VMG averaged ${f(mean(vmg))}% of target over ${vmg.length} phases, with BSP ${sg(mean(db),2)} kn and ${angle}.`,`${where} was de VMG gemiddeld ${f(mean(vmg))}% van de target over ${vmg.length} fases, met BSP ${sg(mean(db),2)} kn en ${angle}.`));
    const P=val(of(mode,'Port'),'VMG%'),S=val(of(mode,'Stbd'),'VMG%');
    if(differs(P,S,1.5)){const best=mean(P)>mean(S)?'Port':'Stbd',other=best==='Port'?'Stbd':'Port',d=(k,t)=>avg(of(mode,t),k),aD=d('absTWA',best)-d('absTWA',other),bD=d('BSP',best)-d('BSP',other);
     add('targets-'+key,T(`${Cap(tack(best))} was ${f(Math.abs(mean(P)-mean(S)))}% better in VMG than ${tack(other)} (BSP ${sg(bD,2)} kn, TWA ${sg(aD)}°).`+(Math.abs(aD)>=2?' Check the wind calibration before reading this as performance.':''),`${Cap(tack(best))} was ${f(Math.abs(mean(P)-mean(S)))}% beter in VMG dan ${tack(other)} (BSP ${sg(bD,2)} kn, TWA ${sg(aD)}°).`+(Math.abs(aD)>=2?' Controleer eerst de windkalibratie voordat je dit als prestatie leest.':'')));}
    else if(P.length>=6&&S.length>=6)add('targets-'+key,T('No clear difference between the tacks.','Geen duidelijk verschil tussen de boegen.'));
    const wind=val(ps,'TWS'),mid=SL.median(wind),lo=val(ps.filter(p=>p.v.TWS<=mid),'VMG%'),hi=val(ps.filter(p=>p.v.TWS>mid),'VMG%');
    if(differs(lo,hi,2))add('targets-'+key,T(`Below ${f(mid)} kn VMG was ${f(mean(lo))}%, above it ${f(mean(hi))}%.`,`Onder ${f(mid)} kn was de VMG ${f(mean(lo))}%, daarboven ${f(mean(hi))}%.`));
    if(mean(bsp)>=99&&(up?mean(da)>=2.5:mean(da)<=-2.5))add('targets-'+key,T('Boat speed is reached but the angle is not. The target angle may be too demanding at this wind strength.','De bootsnelheid wordt gehaald, de hoek niet. Mogelijk is de targethoek bij deze wind te scherp.'));
    /* --- sails --- */
    const sails=[...new Set(ps.map(p=>p.sails).filter(s=>s&&s!=='-'&&!/ only$/.test(s)))].map(s=>[s,ps.filter(p=>p.sails===s&&fin(p.v['VMG%']))]).filter(x=>x[1].length>=6).sort((a,b)=>b[1].length-a[1].length);
    if(sails.length>1){
     for(const [s,g] of sails.slice(0,3))add('sails-'+key,T(`${s}: ${f(avg(g,'VMG%'))}% VMG over ${g.length} phases in ${f(SL.quant(val(g,'TWS'),.1))}–${f(SL.quant(val(g,'TWS'),.9))} kn.`,`${s}: ${f(avg(g,'VMG%'))}% VMG over ${g.length} fases in ${f(SL.quant(val(g,'TWS'),.1))}–${f(SL.quant(val(g,'TWS'),.9))} kn.`));
     const co=SL.crossover?.(ps,mode,'VMG%');if(co?.cross?.length)for(const x of co.cross.slice(0,2))add('sails-'+key,T(`Based on ${regatta?'these days':'this day'} the crossover between ${x.below} and ${x.above} is around ${f(x.tws)} kn.`,`Op basis van deze ${regatta?'dagen':'dag'} ligt de crossover tussen ${x.below} en ${x.above} rond ${f(x.tws)} kn.`));
     else{const [a,b]=sails.slice(0,2).map(x=>x[0]).sort((x,y)=>avg(ps.filter(p=>p.sails===x),'TWS')-avg(ps.filter(p=>p.sails===y),'TWS')),hiA=SL.quant(val(ps.filter(p=>p.sails===a),'TWS'),.9),loB=SL.quant(val(ps.filter(p=>p.sails===b),'TWS'),.1);
      add('sails-'+key,T((hiA<=loB?`You changed between ${a} and ${b} around ${f((hiA+loB)/2)} kn. `:'')+`${a} and ${b} were not sailed in enough of the same wind to say where the crossover should be.`,(hiA<=loB?`De wissel tussen ${a} en ${b} lag rond ${f((hiA+loB)/2)} kn. `:'')+`${a} en ${b} zijn te weinig in dezelfde wind gevaren om te zeggen waar de crossover hoort te liggen.`));}
    }
    /* --- high and low --- */
    const m=modeSplit(D.phases,mode);
    if(m){const slow=m.dBsp<-.5?T(`${f(-m.dBsp)}% slower`,`${f(-m.dBsp)}% langzamer`):m.dBsp>.5?T(`${f(m.dBsp)}% faster`,`${f(m.dBsp)}% sneller`):T('equally fast','even snel');
     add('modes-'+key,m.clear?T(`The lower mode (${f(m.gap)}° lower at the same wind) was ${slow} against target, and about ${f0(Math.abs(m.dVmg))}% ${m.dVmg>0?'better':'worse'} in VMG.`,`De lagere mode (${f(m.gap)}° lager bij dezelfde wind) was ${slow} ten opzichte van de target en ongeveer ${f0(Math.abs(m.dVmg))}% ${m.dVmg>0?'beter':'slechter'} in VMG.`)
      :T(`The lower mode (${f(m.gap)}° lower at the same wind) was ${slow} against target. In VMG there was no clear difference with the higher mode.`,`De lagere mode (${f(m.gap)}° lager bij dezelfde wind) was ${slow} ten opzichte van de target. In VMG was er geen duidelijk verschil met de hogere mode.`),
      Math.abs(m.dHeel)>=1?T(`It went with ${f(Math.abs(m.dHeel))}° ${m.dHeel<0?'less':'more'} heel (${f(avg(m.low,'abs_heel'))}° against ${f(avg(m.high,'abs_heel'))}°).`,`Daar hoorde ${f(Math.abs(m.dHeel))}° ${m.dHeel<0?'minder':'meer'} helling bij (${f(avg(m.low,'abs_heel'))}° tegen ${f(avg(m.high,'abs_heel'))}°).`):'',
      m.clear?T('Part of the VMG gap comes from wind shifts, which change the measured angle and VMG together.','Een deel van het VMG-verschil komt door windshifts, die de gemeten hoek en de VMG tegelijk veranderen.'):'');}
    /* --- setup while on target --- */
    const limit=up?100:98,good=goodSetup(D.phases,mode,limit);
    for(const g of good.slice(0,4)){const parts=[fin(g.heel)&&T('heel ','helling ')+f0(g.heel)+'°',up&&fin(g.forestay)&&'forestay '+f(g.forestay,1),!up&&fin(g.awa)&&'AWA '+f0(g.awa)+'°'].filter(Boolean);if(parts.length)add('trim-'+key,T(`At ${g.tws} kn, phases with ${limit}%+ VMG had ${parts.join(', ')} (${g.n} phases).`,`Bij ${g.tws} kn hadden fases met minstens ${limit}% VMG ${parts.join(', ')} (${g.n} fases).`));}
    if(up){const gap=m=>{const a=val(of(m,'Port'),'Rudder_norm'),b=val(of(m,'Stbd'),'Rudder_norm');return differs(a,b,1)?mean(a)-mean(b):NaN;},u=gap('Upwind'),d=gap('Downwind');
     if(fin(u))add('trim-'+key,T(`Rudder differs ${f(Math.abs(u))}° between the tacks.`,`Het roer verschilt ${f(Math.abs(u))}° tussen de boegen.`)+(fin(d)&&Math.abs(u-d)<=1?T(` Downwind shows the same difference (${f(Math.abs(d))}°), so the sensor is probably about ${f(Math.abs(u+d)/4)}° off centre.`,` Voor de wind is het verschil net zo groot (${f(Math.abs(d))}°), dus de sensor staat waarschijnlijk ongeveer ${f(Math.abs(u+d)/4)}° uit het midden.`):''));}
   }
  }
  /* --- races --- */
  const starts=SL.starts?SL.starts(D):[];
  for(const race of races||[...new Set(D.phases.map(p=>p.race).filter(Boolean))]){
   const k='race-'+race,legs=D.legs.filter(l=>new RegExp('^R'+race+'L').test(l.name)),st=starts.find(s=>+s.race===+race);
   if(st&&fin(st.pct))add(k,T(`Start at ${f0(st.pct)}% of target speed`,`Start op ${f0(st.pct)}% van de targetsnelheid`)+(fin(st.post)?T(`, ${f0(st.post)}% over the first 30 seconds.`,`, ${f0(st.post)}% over de eerste 30 seconden.`):'.'));
   for(const mode of ['Upwind','Downwind']){const own=legs.filter(l=>l.mode===mode&&fin(l.v['VMG%']));if(!own.length)continue;const up=mode==='Upwind';
    add(k,T(`${up?'Upwind':'Downwind'}: `,`${up?'Aan de wind':'Voor de wind'}: `)+own.map(l=>`${legName(l.name)} ${f0(l.v['VMG%'])}% VMG${fin(l.v['BSP_trg%'])?', '+f0(l.v['BSP_trg%'])+'% BSP':''}`).join('; ')+'.');
    if(own.length>1){const d=own.at(-1).v['VMG%']-own[0].v['VMG%'];if(Math.abs(d)>=2)add(k,T(`The last ${up?'upwind':'downwind'} was ${f0(Math.abs(d))}% ${d>0?'better':'worse'} than the first.`,`Het laatste ${up?'aan-de-windse':'voor-de-windse'} rak was ${f0(Math.abs(d))}% ${d>0?'beter':'slechter'} dan het eerste.`));}}
   for(const l of legs){const d=legShift(D,l.name);if(Math.abs(d)>=6)add(k,T(`During ${legName(l.name)} the wind went ${d<0?'left':'right'} by about ${f0(Math.abs(d))}°.`,`Tijdens ${legName(l.name)} draaide de wind ongeveer ${f0(Math.abs(d))}° naar ${d<0?'links':'rechts'}.`));}
  }
  /* --- calibration: every phase of the day, also outside the races --- */
  const C=calibration,cal=(m,t)=>C.phases.filter(p=>p.mode===m&&p.tack===t);
  const flow=(m,t)=>{const r=Math.PI/180,mv=C.magVar||0,e=[],n=[];for(const p of cal(m,t))if([p.v.SOG,p.v.COG,p.v.BSP,p.v.HDG].every(fin)){e.push(p.v.SOG*Math.sin(p.v.COG*r)-p.v.BSP*Math.sin((p.v.HDG+mv)*r));n.push(p.v.SOG*Math.cos(p.v.COG*r)-p.v.BSP*Math.cos((p.v.HDG+mv)*r));}return e.length<4?null:{e:mean(e),n:mean(n),dir:SL.w360(Math.atan2(mean(e),mean(n))/r)};};
  let tested=false,ok=true;
  for(const m of ['Upwind','Downwind']){const w=m==='Upwind'?T('upwind','aan de wind'):T('downwind','voor de wind'),a=flow(m,'Port'),b=flow(m,'Stbd');if(!a||!b)continue;tested=true;
   const gap=Math.hypot(a.e-b.e,a.n-b.n),turn=Math.abs(SL.w180(a.dir-b.dir));
   if(gap>=.3){ok=false;add('cal-bsp',T(`The calculated current changes ${f(gap)} kn from tack to tack ${w} (${f0(a.dir)}° on port, ${f0(b.dir)}° on starboard).`+(m==='Upwind'&&turn>=30?' Some leeway correction may be needed.':' Look at compass and BSP.'),`De berekende stroom verandert ${w} ${f(gap)} kn van boeg tot boeg (${f0(a.dir)}° op bakboord, ${f0(b.dir)}° op stuurboord).`+(m==='Upwind'&&turn>=30?' Mogelijk is een leewaycorrectie nodig.':' Kijk naar kompas en BSP.')));}}
  if(tested&&ok)add('cal-bsp',T('BSP looks good: the calculated current is nearly the same on both tacks.','BSP ziet er goed uit: de berekende stroom is op beide boegen vrijwel gelijk.'));
  const {up,dn,clear}=awaCheck(C),turns=type=>turnPairs(C,type);
  if(up){const n=T(`${up.n} tacks`,`${up.n} overstagen`);
   add('cal-awa',clear(up)?T(`Upwind AWA is ${f(Math.abs(up.m))}° ${up.m>0?'wider':'narrower'} on port than on starboard, over ${n}. An MHU offset change of ${sg(up.m/2)}° would make them equal, but wind shear gives the same picture.`,`Aan de wind is de AWA op bakboord ${f(Math.abs(up.m))}° ${up.m>0?'ruimer':'scherper'} dan op stuurboord, over ${n}. Een aanpassing van de MHU-offset met ${sg(up.m/2)}° maakt ze gelijk, maar windshear geeft hetzelfde beeld.`)
    :T(`No clear upwind AWA difference between the tacks: ${sg(up.m)}° on average over ${n}, with ±${f(up.se)}° uncertainty.`,`Geen duidelijk AWA-verschil tussen de boegen aan de wind: gemiddeld ${sg(up.m)}° over ${n}, met ±${f(up.se)}° onzekerheid.`));
   if(dn&&Math.abs(dn.m)>=3&&clear(dn))add('cal-awa',T(`Downwind the difference is ${sg(dn.m)}° over ${dn.n} gybes.`,`Voor de wind is het verschil ${sg(dn.m)}° over ${dn.n} gijpen.`));
   const was=previous&&look(awaAcross(previous.phases,'Upwind')),mhu=setting(events,'MHU_offset').at(-1)?.v,mhuWas=previous?.mhu;
   if(was&&Math.abs(was.m-up.m)>=.8&&Math.abs(was.m-up.m)>1.6*Math.hypot(was.se,up.se))add('cal-awa',T(`On ${previous.date} it was ${sg(was.m)}°.`,`Op ${previous.date} was dat ${sg(was.m)}°.`)+(fin(mhu)&&mhu===mhuWas?T(' The MHU offset was not changed, so this points to wind shear.',' De MHU-offset is niet veranderd, dus dat wijst op windshear.'):''));
   if(fin(mhu)&&fin(mhuWas)&&mhu!==mhuWas)add('cal-awa',T(`The logged MHU offset went from ${mhuWas} on ${previous.date} to ${mhu}.`,`De genoteerde MHU-offset ging van ${mhuWas} op ${previous.date} naar ${mhu}.`));
  }
  for(const [type,name] of [['Tack',T('Upwind','Aan de wind')],['Gybe',T('Downwind','Voor de wind')]]){
   const d=turns(type).map(x=>x.d).filter(fin);if(d.length<3)continue;const m=mean(d),se=sd(d)/Math.sqrt(d.length);
   const n=type==='Tack'?T(d.length+' tacks',d.length+' overstagen'):T(d.length+' gybes',d.length+' gijpen');
   // TWD reads higher on port when the true wind angle is logged too small on both tacks.
   if(Math.abs(m)>=1.5&&Math.abs(m)>1.6*se)add('cal-twd',T(`${name} TWD changes ${f(Math.abs(m))}° from tack to tack (${n}). TWA reads about ${f(Math.abs(m)/2)}° too ${m>0?'small':'large'}.`,`${name} verandert de TWD ${f(Math.abs(m))}° van boeg tot boeg (${n}). De TWA staat ongeveer ${f(Math.abs(m)/2)}° te ${m>0?'klein':'groot'}.`));
   else add('cal-twd',T(`${name} TWD is steady from tack to tack: ${sg(m)}° on average over ${n}.`,`${name} blijft de TWD gelijk van boeg tot boeg: gemiddeld ${sg(m)}° over ${n}.`));
  }
  const ud=upDownWind(D.legs),udm=mean(ud.map(x=>x.d));
  if(ud.length>=3&&Math.abs(udm)>=1&&ud.filter(x=>Math.sign(x.d)===Math.sign(udm)).length>=ud.length*.8)add('cal-twd',T(`TWS reads ${f(Math.abs(udm))} kn ${udm<0?'less':'more'} downwind than on the neighbouring upwind legs, in ${ud.length} comparisons. Keep an eye on this over more days.`,`De TWS is voor de wind ${f(Math.abs(udm))} kn ${udm<0?'lager':'hoger'} dan op de aangrenzende rakken aan de wind, in ${ud.length} vergelijkingen. Houd dit over meer dagen in de gaten.`));
  /* --- what stands out, for the first page --- */
  const first=k=>out[k]?.[0];
  const modeNote=['downwind','upwind'].map(k=>{const x=(out['modes-'+k]||[]).find(t=>/(better|worse) in VMG|(beter|slechter) in VMG/.test(t));return x&&(k==='downwind'?T('Downwind, t','Voor de wind: '):T('Upwind, t','Aan de wind: '))+(lang==='nl'?x[0].toLowerCase()+x.slice(1):x.slice(1));}).find(Boolean);
  add('notes',first('targets-upwind'),first('targets-downwind'),(out['sails-upwind']||[]).concat(out['sails-downwind']||[]).find(x=>/crossover (between|tussen)/.test(x)),modeNote,
   (out['cal-bsp']||[]).find(x=>/changes|verandert/.test(x)),(out['cal-awa']||[]).find(x=>/MHU offset change|MHU-offset met/.test(x)),(out['cal-twd']||[]).find(x=>/reads|staat/.test(x)));
  return out;
 }
 return {draftComments,reportRaces,turnPairs,awaCheck,awaAcross,modeSplit,goodSetup,upDownWind,legShift,manualSetting:setting};
})());
