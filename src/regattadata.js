/* The numbers and draft texts of a regatta report: several stored days of one boat, counted as one event. No DOM.
   As in the day report, a sentence only names a difference when it is larger than the scatter between phases explains. */
Object.assign(SL,(()=>{
 const fin=Number.isFinite,mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN,sd=a=>{const m=mean(a);return a.length>1?Math.sqrt(a.reduce((n,x)=>n+(x-m)**2,0)/(a.length-1)):NaN;};
 const val=(ps,k)=>ps.map(p=>p.v[k]).filter(fin),avg=(ps,k)=>mean(val(ps,k)),f=(x,d=1)=>{const s=x.toFixed(d);return /^-0(\.0+)?$/.test(s)?s.slice(1):s;};
 const band=p=>Math.round(p.v.TWS/2)*2,DAY=864e5;
 const cleanText=t=>String(t||'').replace(/&#\d+;/g,' ').replace(/\s+/g,' ').trim(),dayPlace=d=>/^not\s?set$/i.test(d.location||'')?'':cleanText(d.location);
 const raceDay=d=>d.phases.some(p=>p.r)&&!(/train/i.test(d.dayType||'')&&!/rac/i.test(d.dayType||''));
 const shortDay=(date,lang)=>new Date(date+'T00:00:00Z').toLocaleDateString(lang==='nl'?'nl-NL':'en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
 /* The name the days have in common: the longest run of words that returns on more than one day. */
 const LOOSE=/^(day|dag|races?|racing|practi[cs]e|training|and|en|first|last|the|de|het|of|area|\d+(st|nd|rd|th|e)?)$/i,SMALL=/^(del|della|dei|di|de|da|du|la|le|of|van|the)$/i;
 function commonName(texts){
  const seen=new Map();
  for(const t of texts){
   const own=new Set();let run=[];
   for(const w of [...cleanText(t).split(/[\s,.;:/()–-]+/),'day']){
    if(w&&!LOOSE.test(w)){run.push(w);continue;}
    for(let i=0;i<run.length;i++)for(let j=i+1;j<=run.length;j++){const words=run.slice(i,j);if(SMALL.test(words[0])||SMALL.test(words.at(-1)))continue;own.add(words.join(' ').toLowerCase());}
    run=[];
   }
   for(const k of own)seen.set(k,(seen.get(k)||0)+1);
  }
  const best=[...seen].filter(([k,n])=>n>1&&k.length>3).sort((a,b)=>b[0].split(' ').length-a[0].split(' ').length||b[1]-a[1])[0]?.[0];
  return best?best.split(' ').map((w,i)=>i&&SMALL.test(w)?w:w[0].toUpperCase()+w.slice(1)).join(' '):'';
 }
 function regattaName(days){
  const list=days.filter(raceDay),use=list.length?list:days,year=use[0]?.date.slice(0,4)||'',name=commonName(days.map(d=>d.desc)),places=use.map(dayPlace).filter(Boolean),place=places.length?SL.mostCommon(places):'';
  if(name)return name+(name.includes(year)?'':' '+year);
  return (place?place+' ':'')+(use.length?use[0].date+(use.length>1?' – '+use.at(-1).date:''):'');
 }
 /* Days of one boat with at most two days without sailing in between belong to one event. */
 function regattaGroups(days,least=2){
  const boats=new Map();for(const d of days){const b=d.boat||'Boat';if(!boats.has(b))boats.set(b,[]);boats.get(b).push(d);}
  const out=[];
  for(const [boat,list]of boats){
   let run=[];const end=()=>{if(run.filter(raceDay).length>=least)out.push({boat,days:run.map(d=>d.id),raceDays:run.filter(raceDay).map(d=>d.id),from:run[0].date,to:run.at(-1).date,name:regattaName(run)});run=[];};
   for(const d of [...list].sort((a,b)=>a.date.localeCompare(b.date)||(a.start||0)-(b.start||0))){if(run.length&&Date.parse(d.date)-Date.parse(run.at(-1).date)>3*DAY)end();run.push(d);}
   end();
  }
  return out.sort((a,b)=>b.to.localeCompare(a.to));
 }
 /* Races numbered through the whole event. "Race 4 and 5" in the description of a day sets the number, unless the user did. */
 function regattaRaces(days,firsts={}){
  let next=1;const out=[];
  for(const d of days){
   const ps=SL.seasonPool({days:[d]}).filter(p=>p.race),named=+(cleanText(d.desc).match(/\braces?\s*(\d{1,2})\b/i)?.[1]||0),own=+firsts[d.id];
   let no=own>0?own:named>=next?named:next;
   for(const race of SL.reportRaces({phases:ps}).races.slice().sort((a,b)=>a-b))out.push({day:d.id,date:d.date,race,no:no++});
   next=no;
  }
  return out;
 }
 /* One list of phases for all days, with the race numbers of the event. */
 function regattaPool(days,races,{racing=true,model=null}={}){
  const no=new Map(races.map(r=>[r.day+'|'+r.race,r.no]));let ps=SL.seasonSelect(SL.seasonPool({days}),{steady:true,race:racing});if(model)ps=SL.retarget(ps,model);
  return ps.map(p=>{const n=no.get(p.sessionId+'|'+p.race);return {...p,sailedRace:p.race,race:p.race?n??p.race:0,raceLeg:p.race&&n!=null?'R'+n+'L'+p.leg:'-'};});
 }
 /* The difference between two groups in the same wind: per 2 kn, weighted by the smaller group. Three neighbouring phases count as one. */
 function sameWind(a,b,key,least=5){
  const bins=ps=>{const m=new Map();for(const p of ps)if(fin(p.v[key])&&fin(p.v.TWS)){const w=band(p);if(!m.has(w))m.set(w,[]);m.get(w).push(p.v[key]);}return m;},A=bins(a),B=bins(b);let sum=0,w=0,vr=0,n=0;const bands=[];
  for(const [tws,x]of A){const y=B.get(tws);if(!y||x.length<least||y.length<least)continue;const k=Math.min(x.length,y.length);sum+=k*(mean(x)-mean(y));w+=k;vr+=k*k*(sd(x)**2/(x.length/3)+sd(y)**2/(y.length/3));n+=x.length;bands.push(tws);}
  if(!w)return null;const d=sum/w,se=Math.sqrt(vr)/w;return {d,se,n,bands:bands.sort((p,q)=>p-q),clear:Math.abs(d)>2*se};
 }
 const windBands=(ps,least=5)=>{const m=new Map();for(const p of ps)if(fin(p.v.TWS)){const w=band(p);if(!m.has(w))m.set(w,[]);m.get(w).push(p);}return [...m].filter(([,g])=>g.length>=least).sort((a,b)=>a[0]-b[0]);};
 /* Port minus starboard on each day. The same sign day after day points at the instruments before it points at the sailing. */
 function tackDays(days,ps,key='VMG%',least=6){
  const out=[];for(const d of days){const q=ps.filter(p=>p.sessionId===d.id),a=val(q.filter(p=>p.tack==='Port'),key),b=val(q.filter(p=>p.tack==='Stbd'),key);if(a.length>=least&&b.length>=least)out.push({day:d.id,date:d.date,d:mean(a)-mean(b),n:a.length+b.length});}
  const all=out.map(x=>x.d);return {rows:out,mean:mean(all),steady:out.length>1&&Math.abs(mean(all))>=1.5&&all.every(x=>Math.sign(x)===Math.sign(all[0])&&Math.abs(x)>=.5)};
 }
 /* Manoeuvres inside the races; outside them a turn is often practice. */
 function regattaTurns(days,pool,racing){
  const out=[];for(const d of days){const spans=new Map();for(const p of pool)if(p.sessionId===d.id&&p.race){const s=spans.get(p.race)||[Infinity,-Infinity];spans.set(p.race,[Math.min(s[0],p.t),Math.max(s[1],p.t+p.dur*1000)]);}
   for(const m of d.mans||[]){const race=[...spans].find(([,[a,b]])=>m.t>=a-6e4&&m.t<=b+6e4)?.[0];if(racing&&race==null)continue;out.push({...m,day:d.id,date:d.date,off:d.off,race:race??0});}}
  return out;
 }
 /* Speed around the gun as a percentage of the target of this polar, from the stored seconds. */
 function startAgainst(s,model){
  const [bsp,twa,tws]=Array.isArray(s.trace)?s.trace:[],at=k=>{const b=bsp?.[k+20],a=Math.abs(twa?.[k+20]),w=tws?.[k+20],ref=fin(b)&&fin(a)&&fin(w)?a<70?model.up(w).bsp:model.bsp(w,a):NaN;return ref>.5?b/ref*100:NaN;},some=(a,b)=>mean(Array.from({length:b-a},(v,i)=>at(a+i)).filter(fin));
  let t95=NaN;for(let k=0;k<120&&!fin(t95);k++)if([0,1,2,3,4].every(j=>at(k+j)>=95))t95=k;
  return {pct:some(-1,2),pre:some(-20,0),post:some(0,30),t95};
 }
 function regattaStarts(days,races,model){
  const out=[];for(const d of days)for(const s of Array.isArray(d.starts)?d.starts:[]){const r=races.find(r=>r.day===d.id&&r.race===+s?.race);if(r)out.push({...s,...(model?startAgainst(s,model):{}),no:r.no,date:d.date,off:d.off});}
  return out;
 }
 /* R: {days, pool, races, starts, turns, before:{name,phases}|null}. comparable: percentages rest on one polar. */
 function regattaDraft(R,{lang='en',comparable=true}={}){
  const T=(en,nl)=>lang==='nl'?nl:en,out={},add=(k,...l)=>{if(l.length)(out[k]||=[]).push(...l);},of=m=>R.pool.filter(p=>p.mode===m),day=d=>shortDay(d,lang),tack=t=>t==='Port'?T('port','bakboord'):T('starboard','stuurboord');
  const days=R.days.filter(d=>R.pool.some(p=>p.sessionId===d.id)),wind=val(R.pool,'TWS'),raced=R.races.filter(r=>R.pool.some(p=>p.race===r.no&&p.sessionId===r.day)),count=(n,en,ens,nl,nls)=>n+' '+T(n===1?en:ens,n===1?nl:nls);
  if(wind.length)add('reg-days',T(`${count(days.length,'day','days')} with ${count(raced.length,'race','races')}, mostly in ${f(SL.quant(wind,.1),0)} to ${f(SL.quant(wind,.9),0)} kn of wind.`,`${count(days.length,'','','dag','dagen')} met ${count(raced.length,'','','race','races')}, meestal in ${f(SL.quant(wind,.1),0)} tot ${f(SL.quant(wind,.9),0)} kn wind.`));
  const front=[],todo=[];
  for(const mode of ['Upwind','Downwind']){
   const ps=of(mode),up=mode==='Upwind',key=mode.toLowerCase(),where=T(up?'Upwind':'Downwind',up?'Aan de wind':'Voor de wind'),low=where[0].toLowerCase()+where.slice(1),v=val(ps,'VMG%');if(v.length<12)continue;
   const perDay=days.map(d=>[d,ps.filter(p=>p.sessionId===d.id&&fin(p.v['VMG%']))]).filter(x=>x[1].length>=6);
   front.push(T(`${where} VMG averaged ${f(mean(v))}% of target over ${v.length} phases, sailing ${f(Math.abs(avg(ps,'ΔTWA')))}° ${avg(ps,'ΔTWA')>0?'lower':'higher'} than the target angle.`,`${where} was de VMG gemiddeld ${f(mean(v))}% van de target over ${v.length} fases, ${f(Math.abs(avg(ps,'ΔTWA')))}° ${avg(ps,'ΔTWA')>0?'lager':'hoger'} dan de targethoek.`));
   if(perDay.length>1){
    if(comparable){const s=[...perDay].sort((a,b)=>avg(b[1],'VMG%')-avg(a[1],'VMG%')),[a,b]=[s[0],s.at(-1)];
     if(avg(a[1],'VMG%')-avg(b[1],'VMG%')>=1)add('reg-perday-'+key,T(`Best day ${low}: ${day(a[0].date)} (${f(avg(a[1],'VMG%'))}% VMG in ${f(avg(a[1],'TWS'))} kn). Lowest: ${day(b[0].date)} (${f(avg(b[1],'VMG%'))}% in ${f(avg(b[1],'TWS'))} kn).`,`Beste dag ${low}: ${day(a[0].date)} (${f(avg(a[1],'VMG%'))}% VMG bij ${f(avg(a[1],'TWS'))} kn). Laagste: ${day(b[0].date)} (${f(avg(b[1],'VMG%'))}% bij ${f(avg(b[1],'TWS'))} kn).`));}
    const cut=Math.floor(perDay.length/2),x=comparable&&sameWind(perDay.slice(-cut).flatMap(x=>x[1]),perDay.slice(0,cut).flatMap(x=>x[1]),'VMG%');
    if(x){const name=l=>l.length===1?day(l[0][0].date):day(l[0][0].date)+' – '+day(l.at(-1)[0].date),late=name(perDay.slice(-cut)),early=name(perDay.slice(0,cut)),line=x.clear&&Math.abs(x.d)>=1.5
      ?T(`In the same wind, ${low} VMG was ${f(Math.abs(x.d))}% ${x.d>0?'better':'worse'} on ${late} than on ${early}. Sea state and calibration can also differ between days.`,`In dezelfde wind was de VMG ${low} op ${late} ${f(Math.abs(x.d))}% ${x.d>0?'beter':'slechter'} dan op ${early}. Golven en kalibratie kunnen ook per dag verschillen.`)
      :T(`In the same wind there is no clear change between ${early} and ${late}.`,`In dezelfde wind is er geen duidelijk verschil tussen ${early} en ${late}.`);add('reg-perday-'+key,line);if(x.clear&&Math.abs(x.d)>=1.5)front.push(line);}
    else if(comparable)add('reg-perday-'+key,T('The first and last days were not sailed in the same wind, so they say nothing about progress.','De eerste en de laatste dagen zijn niet in dezelfde wind gevaren, dus over vooruitgang zeggen ze niets.'));
   }
   const bands=windBands(ps.filter(p=>fin(p.v['VMG%'])),8);
   if(bands.length>1){const s=[...bands].sort((a,b)=>avg(b[1],'VMG%')-avg(a[1],'VMG%')),[a,b]=[s[0],s.at(-1)],x=val(a[1],'VMG%'),y=val(b[1],'VMG%'),gap=mean(x)-mean(y),se=Math.sqrt(sd(x)**2/(x.length/3)+sd(y)**2/(y.length/3));
    if(gap>=2&&gap>2*se){const lead=avg(b[1],'BSP_trg%')<98?T('mostly boat speed','vooral bootsnelheid'):Math.abs(avg(b[1],'ΔTWA'))>=2?T('mostly the angle','vooral de hoek'):'',line=T(`${where} the most is lost around ${b[0]} kn: ${f(mean(y))}% VMG, against ${f(mean(x))}% around ${a[0]} kn.`,`${where} ligt het meeste verlies rond ${b[0]} kn: ${f(mean(y))}% VMG, tegen ${f(mean(x))}% rond ${a[0]} kn.`)+(lead?T(` It is ${lead} (${f(avg(b[1],'BSP_trg%'))}% BSP, ${f(avg(b[1],'ΔTWA'))}° TWA).`,` Dat is ${lead} (${f(avg(b[1],'BSP_trg%'))}% BSP, ${f(avg(b[1],'ΔTWA'))}° TWA).`):'');add('reg-wind-'+key,line);front.push(line);todo.push(T(`${where} around ${b[0]} kn: work on ${lead?lead.replace('mostly ',''):'speed and angle'}.`,`${where} rond ${b[0]} kn: werk aan ${lead?lead.replace('vooral ',''):'snelheid en hoek'}.`));}
    else add('reg-wind-'+key,T('No clear difference between the wind strengths.','Geen duidelijk verschil tussen de windsterktes.'));}
   const td=tackDays(days,ps);
   if(td.steady){const best=td.mean>0?'Port':'Stbd',n=td.rows.length,line=T(`${where} ${tack(best)} was better on ${n===2?'both':'each of the '+n} days, ${f(Math.abs(td.mean))}% VMG on average.`,`${where} was ${tack(best)} op ${n===2?'beide':'alle '+n} dagen beter, gemiddeld ${f(Math.abs(td.mean))}% VMG.`);add('reg-tack-'+key,line,T('A difference that returns every day usually comes from the wind calibration, so check that first.','Een verschil dat elke dag terugkomt komt meestal door de windkalibratie, dus controleer die eerst.'));front.push(line);
    todo.push(T(`Check the wind angle calibration before the first race: ${low} ${tack(best)} looks ${f(Math.abs(td.mean))}% better every day.`,`Controleer de windhoekkalibratie voor de eerste race: ${low} lijkt ${tack(best)} elke dag ${f(Math.abs(td.mean))}% beter.`));}
   else if(td.rows.length>1)add('reg-tack-'+key,T('The difference between the tacks changes from day to day, so it does not point at the instruments or at one good tack.','Het verschil tussen de boegen wisselt per dag. Het wijst dus niet op de instrumenten of op één goede boeg.'));
   if(R.before){const old=R.before.phases.filter(p=>p.mode===mode),x=sameWind(ps,old,'VMG');
    if(x){const big=y=>y.clear&&Math.abs(y.d)>=.05,part=x.bands.map(w=>[w,sameWind(ps.filter(p=>band(p)===w),old,'VMG')]).filter(([,y])=>y&&big(y)),
     line=big(x)?T(`In the same wind, ${low} VMG was ${f(Math.abs(x.d),2)} kn ${x.d>0?'higher':'lower'} than at ${R.before.name}.`,`In dezelfde wind was de VMG ${low} ${f(Math.abs(x.d),2)} kn ${x.d>0?'hoger':'lager'} dan bij ${R.before.name}.`)
      :part.length?T(`Compared with ${R.before.name}, ${low} VMG only differs clearly around ${part.map(([w,y])=>`${w} kn (${y.d>0?'+':''}${f(y.d,2)} kn, against ${old.filter(p=>band(p)===w).length} phases then)`).join(' and ')}.`,`Vergeleken met ${R.before.name} verschilt de VMG ${low} alleen duidelijk rond ${part.map(([w,y])=>`${w} kn (${y.d>0?'+':''}${f(y.d,2)} kn, tegen ${old.filter(p=>band(p)===w).length} fases toen)`).join(' en ')}.`)
      :T(`In the same wind there is no clear difference in ${low} VMG with ${R.before.name}.`,`In dezelfde wind is er geen duidelijk verschil in VMG ${low} met ${R.before.name}.`);add('reg-before',line);front.push(line);}}
  }
  const rated=raced.map(r=>[r,R.pool.filter(p=>p.race===r.no&&p.sessionId===r.day&&['Upwind','Downwind'].includes(p.mode)&&fin(p.v['VMG%']))]).filter(x=>x[1].length>=8);
  if(rated.length>1&&comparable){const s=[...rated].sort((a,b)=>avg(b[1],'VMG%')-avg(a[1],'VMG%')),[a,b]=[s[0],s.at(-1)],gap=avg(a[1],'VMG%')-avg(b[1],'VMG%');add('reg-races',gap<1?T('All races were about equally close to target.','Alle races lagen ongeveer even dicht bij de target.'):T(`Closest to target in race ${a[0].no} (${f(avg(a[1],'VMG%'))}% VMG), furthest off in race ${b[0].no} (${f(avg(b[1],'VMG%'))}%).`,`Het dichtst bij de target in race ${a[0].no} (${f(avg(a[1],'VMG%'))}% VMG), het verst ervan af in race ${b[0].no} (${f(avg(b[1],'VMG%'))}%).`));}
  const st=R.starts.filter(s=>fin(s.pct));
  if(st.length){const slow=st.filter(s=>s.pct<90),line=T(`Speed at the gun averaged ${f(mean(st.map(s=>s.pct)),0)}% of target over ${count(st.length,'start','starts')}`,`Bij het startschot was de snelheid gemiddeld ${f(mean(st.map(s=>s.pct)),0)}% van de target over ${count(st.length,'','','start','starts')}`)+(slow.length&&slow.length<st.length?T(`; below 90% in race ${slow.map(s=>s.no).join(', ')}.`,`; onder 90% in race ${slow.map(s=>s.no).join(', ')}.`):'.');add('reg-starts',line);front.push(line);if(slow.length*2>=st.length)todo.push(T('Starts: accelerate earlier. At least half of the starts were below 90% of target speed at the gun.','Starts: eerder versnellen. Minstens de helft van de starts lag bij het schot onder 90% van de targetsnelheid.'));}
  for(const [type,en,nl]of [['Tack','tacks','overstagen'],['Gybe','gybes','gijpen']]){const g=R.turns.filter(m=>m.type===type&&fin(m.loss));if(g.length<5)continue;const med=SL.median(g.map(m=>m.loss)),per=days.map(d=>[d,g.filter(m=>m.day===d.id).map(m=>m.loss)]).filter(x=>x[1].length>=4).map(([d,l])=>[d,SL.median(l)]).sort((a,b)=>a[1]-b[1]);
   add('reg-turns',T(`${g.length} ${en} with a median loss of ${f(med,0)} m`,`${g.length} ${nl} met een mediaan verlies van ${f(med,0)} m`)+(per.length>1&&per.at(-1)[1]-per[0][1]>=3?T(`: best on ${day(per[0][0].date)} (${f(per[0][1],0)} m), most on ${day(per.at(-1)[0].date)} (${f(per.at(-1)[1],0)} m).`,`: het minst op ${day(per[0][0].date)} (${f(per[0][1],0)} m), het meest op ${day(per.at(-1)[0].date)} (${f(per.at(-1)[1],0)} m).`):'.'));}
  if(out['reg-turns'])front.push(...out['reg-turns']);
  const set=SL.goodSetup(R.pool,'Upwind',100).filter(g=>g.n>=6&&(fin(g.forestay)||fin(g.heel)));
  if(comparable&&set.length)todo.push(T('Upwind settings that reached target: ','Afstelling aan de wind die de target haalde: ')+set.map(g=>g.tws+' kn '+[fin(g.forestay)&&'forestay '+f(g.forestay),fin(g.heel)&&T('heel ','helling ')+f(g.heel,0)+'°'].filter(Boolean).join(', ')).join('; ')+'.');
  if(front.length)out['reg-notes']=[...front,...(todo.length?['',T('For the next regatta:','Voor de volgende regatta:'),...todo.map(t=>'- '+t)]:[])];
  return out;
 }
 /* A stored or imported report, or null when it is not one. */
 function regattaDoc(d){
  if(!d||typeof d!=='object'||typeof d.id!=='string'||!Array.isArray(d.items)||!Array.isArray(d.days)||d.days.some(x=>typeof x!=='string'))return null;const items=l=>(Array.isArray(l)?l:[]).filter(i=>i&&typeof i==='object'&&Array.isArray(i.blocks)),obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
  return {id:d.id,title:String(d.title||'Regatta').slice(0,200),boat:String(d.boat||''),from:String(d.from||''),to:String(d.to||''),place:String(d.place||''),races:+d.races||0,days:d.days,firsts:obj(d.firsts),opts:obj(d.opts),items:items(d.items),trash:items(d.trash),stamp:String(d.stamp||''),updated:+d.updated||0};
 }
 return {regattaDoc,cleanText,dayPlace,raceDay,shortDay,regattaName,regattaGroups,regattaRaces,regattaPool,sameWind,windBands,tackDays,regattaTurns,regattaStarts,regattaDraft};
})());
