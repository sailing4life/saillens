'use strict';
/* The regatta report: several days of one boat in one report, from the days kept in the season. It is written once with draft
   texts, and after that behaves like the day report: check the texts, change tables and graphs, renew, export. */
const Regatta=(()=>{
 const {T,label,modeName,tacks,help,h4}=DayReport.tools,NL=t=>h('p',{class:'muted'},t),button=(t,on,primary=false,attrs={})=>h('button',{type:'button',class:primary?'primary':'',onclick:on,...attrs},t);
 const state={id:null,doc:null,busy:''};let timer=null;
 const GROUPS=[['notes','Conclusies vooraan'],['days','Dagen en races'],['before','Vergelijking met een eerder evenement'],['perday','Per dag'],['wind','Per windsterkte'],['tack','Per boeg'],['sails','Per zeil'],['modes','Hoge en lage mode'],['trim','Trim op target'],['starts','Starts'],['turns','Manoeuvres'],['cal','Kalibratie per dag']];
 const boatOf=name=>SL.boatResolver(WF.library.boats)(name),daysOf=ids=>ids.map(id=>A.S.days.find(d=>d.id===id)).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date)||(a.start||0)-(b.start||0));
 const redraw=()=>show('season'),clock=(t,off)=>new Date(t+(off||0)*36e5).toISOString().slice(11,16);

 /* ---- keeping it ---- */
 async function flush(){clearTimeout(timer);timer=null;const doc=state.doc;if(!doc)return;try{await WF.regattas.save(doc);}catch(e){banner('Het regattarapport is niet opgeslagen: '+e.message,true);}}
 function touch(){if(state.doc)state.doc.updated=Date.now();clearTimeout(timer);timer=setTimeout(flush,400);}
 async function open(id){if(timer)await flush();state.id=id;state.doc=null;if(id){const doc=SL.regattaDoc(await WF.regattas.read(id));if(state.id!==id)return;if(!doc){state.id=null;banner('Dit rapport staat niet meer in deze browser.',true);}state.doc=doc;}redraw();$('.work main')?.scrollTo?.(0,0);}
 /* The report as another computer left it, or null when it was removed. Not while it has changes that are still to be kept. */
 function adopt(id,doc){if(state.id!==id)return true;if(timer||state.busy)return false;if(doc)state.doc=doc;else leave();return true;}
 /* Changes when the phases of one of the days change, not when a day is only stored again. */
 const marks=new WeakMap();
 function mark(d){if(!marks.has(d)){let x=5381;const s=JSON.stringify(d.phases);for(let i=0;i<s.length;i++)x=(x*33^s.charCodeAt(i))|0;marks.set(d,d.id+':'+x);}return marks.get(d);}
 const stamp=ids=>daysOf(ids).map(mark).join('|');

 /* ---- sections ---- */
 let R=null;
 const avg=(ps,k)=>SL.mean(ps.map(p=>p.v[k]).filter(fin)),margin=(ps,k)=>{const v=ps.map(p=>p.v[k]).filter(fin);return v.length<6?NaN:1.645*SL.sd(v)/Math.sqrt(v.length/3);},of=(mode,d)=>R.pool.filter(p=>p.mode===mode&&(!d||p.sessionId===d.id)),day=d=>SL.shortDay(d.date||d,R.lang);
 function perfTable(first,rows){
  const col=scale('VMG%',[]),stay=rows.some(([,ps])=>ps.some(p=>fin(p.v.Forestay)));
  return table([first,T('Phases','Fases'),'TWS','BSP%','TWA','ΔTWA','VMG%','±',T('Heel','Helling'),T('Rudder','Roer'),...(stay?['Forestay']:[])],rows.map(([name,ps])=>{const v=avg(ps,'VMG%'),b=avg(ps,'BSP_trg%'),m=margin(ps,'VMG%');
   return [{t:name,c:'b'},ps.length,f1(avg(ps,'TWS')),{t:f1(b),s:heat(b,col)},f1(avg(ps,'absTWA')),f1(avg(ps,'ΔTWA')),{t:f1(v),s:heat(v,col)},fin(m)?f1(m):'',f1(avg(ps,'abs_heel')),f1(avg(ps,'Rudder_norm')),...(stay?[f1(avg(ps,'Forestay'))]:[])];}),'num');
 }
 const marginNote=()=>help(T('± is the 90% margin of the average, counting three neighbouring phases as one observation.','± is de 90%-marge van het gemiddelde; drie fases na elkaar tellen als één waarneming.'));
 function daysTable(c){
  const rows=R.days.map(d=>{const ps=R.pool.filter(p=>p.sessionId===d.id),w=ps.map(p=>p.v.TWS).filter(fin),nos=R.races.filter(r=>r.day===d.id).map(r=>r.no),s=d.sum||{},twd=ps.map(p=>p.v.TWD).filter(fin);
   return [{t:day(d),c:'b'},SL.cleanText(d.desc),nos.join(', '),w.length?f1(SL.quant(w,.1),0)+'–'+f1(SL.quant(w,.9),0):'',twd.length?f1(SL.cmean(twd),0):'',(s.sails||[]).join(', '),ps.length,s.racing?dur(s.racing):'',fin(s.dist)?f1(s.dist):''];});
  c.append(table([T('Day','Dag'),T('Description','Omschrijving'),'Races','TWS','TWD',T('Sails up','Zeilen'),T('Phases','Fases'),T('Racing','Racetijd'),T('Distance (nm)','Afstand (nm)')],rows,'num'));
 }
 function trendChart(c){
  const xs=R.days,modes=['Upwind','Downwind'].map((m,i)=>({m,col:css(i?'--s2':'--s1'),off:i?.08:-.08,rows:xs.map((d,x)=>{const ps=of(m,d);return {x,n:ps.filter(p=>fin(p.v['VMG%'])).length,v:avg(ps,'VMG%'),e:margin(ps,'VMG%')};}).filter(r=>r.n>=6)})).filter(m=>m.rows.length);
  c.append(legend(modes.map(m=>[m.col,modeName(m.m)])));const cv=h('canvas');c.append(h('div',{},cv));
  const ys=modes.flatMap(m=>m.rows.flatMap(r=>[r.v-r.e,r.v+r.e])),p=plot(cv,{xr:[-.5,xs.length-.5],yr:[Math.min(94,...ys)-1,Math.max(102,...ys)+1],h:250,yl:'VMG (%)',ysuf:'%',xTickGap:Math.max(60,900/xs.length/1.2),xfmt:v=>Number.isInteger(v)&&xs[v]?day(xs[v]):''});p.zero(100);
  for(const m of modes){p.line(m.rows.map(r=>[r.x+m.off,r.v]),alpha(m.col,.45),1.5);for(const r of m.rows){p.line([[r.x+m.off,r.v-r.e],[r.x+m.off,r.v+r.e]],m.col,2);p.dot(r.x+m.off,r.v,m.col,'',null,false,4.5);}}
  for(const m of modes){const [a,b]=m.rows;p.label(modeName(m.m),b?(a.x+b.x)/2+m.off:a.x+m.off,b?(a.v+b.v)/2:a.v+a.e,m.col,'center');}
  c.append(help(T('Average VMG against target per day, with the 90% margin. 100% is the target.','Gemiddelde VMG ten opzichte van de target per dag, met de 90%-marge. 100% is de target.')));
 }
 function raceTable(c){
  const col=scale('VMG%',[]),pct=v=>({t:f1(v),s:heat(v,col)});
  c.append(table(['Race',T('Day','Dag'),T('Start','Start'),T('Phases','Fases'),'TWS','TWD',T('VMG% upwind','VMG% aan de wind'),T('VMG% downwind','VMG% voor de wind'),T('Sails','Zeilen'),T('Speed at gun','Snelheid bij schot'),T('Tacks / gybes','Overstag / gijpen'),T('Loss (m)','Verlies (m)')],R.races.map(r=>{
   const ps=R.pool.filter(p=>p.sessionId===r.day&&p.race===r.no),d=R.days.find(d=>d.id===r.day),st=R.starts.find(s=>s.no===r.no&&s.date===r.date),turns=R.turns.filter(m=>m.day===r.day&&m.race===r.no),loss=turns.map(m=>m.loss).filter(fin),twd=ps.map(p=>p.v.TWD).filter(fin),t=st?.t??Math.min(...ps.map(p=>p.t));
   return [{t:String(r.no),c:'b'},day(r),fin(t)?clock(t,d.off):'',ps.length,f1(avg(ps,'TWS')),twd.length?f1(SL.cmean(twd),0):'',pct(avg(ps.filter(p=>p.mode==='Upwind'),'VMG%')),pct(avg(ps.filter(p=>p.mode==='Downwind'),'VMG%')),[...new Set(ps.map(p=>p.sails).filter(s=>s&&s!=='-'&&!/ only$/.test(s)))].join(', '),fin(st?.pct)?f1(st.pct,0)+'%':'',turns.filter(m=>m.type==='Tack').length+' / '+turns.filter(m=>m.type==='Gybe').length,loss.length?f1(SL.sum?SL.sum(loss):loss.reduce((a,b)=>a+b,0),0):''];}),'num'),
   help(T('Loss is the sum over the tacks and gybes that could be measured.','Verlies is de som van de overstagen en gijpen die te meten waren.')));
 }
 function before(c){
  const b=R.before,rows=[];
  for(const mode of ['Upwind','Downwind']){const now=new Map(SL.windBands(of(mode))),old=new Map(SL.windBands(b.phases.filter(p=>p.mode===mode)));
   for(const [w,ps]of now){const q=old.get(w);if(!q)continue;const pair=(k,d)=>f1(avg(ps,k),d)+' / '+f1(avg(q,k),d),dv=avg(ps,'VMG')-avg(q,'VMG'),clear=SL.sameWind(ps,q,'VMG')?.clear,stay=ps.concat(q).some(p=>fin(p.v.Forestay));
    rows.push([modeName(mode),{t:String(w),c:'b'},ps.length+' / '+q.length,pair('VMG',2),clear?{t:(dv>=0?'+':'')+f1(dv,2),c:'b'}:(dv>=0?'+':'')+f1(dv,2),pair('BSP',2),pair('absTWA',1),pair('abs_heel',1),stay?pair('Forestay',1):'']);}}
  c.append(table([T('Course','Koers'),'TWS',T('Phases','Fases'),'VMG (kn)',T('Difference','Verschil'),'BSP','TWA',T('Heel','Helling'),'Forestay'],rows,'num'),help(T(`This event / ${b.name}, per 2 kn of wind. Speeds in knots, so the polar plays no part; sea state and calibration do. A bold difference is larger than the scatter between phases explains.`,`Dit evenement / ${b.name}, per 2 kn wind. Snelheden in knopen, dus de polar speelt geen rol; golven en kalibratie wel. Een vet verschil is groter dan de spreiding tussen fases verklaart.`)));
 }
 const dayRows=mode=>R.days.map(d=>[day(d),of(mode,d)]).filter(x=>x[1].length>=3);
 function windTable(c,mode){c.append(perfTable('TWS',SL.windBands(of(mode)).map(([w,ps])=>[String(w),ps])),marginNote());}
 function tackTable(c,mode){
  const {rows}=SL.tackDays(R.days,of(mode)),col=scale('ΔTWD',[6]);if(!rows.length)return;const L=tacks();
  c.append(table([T('Day','Dag'),T('Phases','Fases'),'VMG% '+L.Port,'VMG% '+L.Stbd,L.Port+' − '+L.Stbd,'TWA '+L.Port,'TWA '+L.Stbd],rows.map(r=>{const ps=of(mode).filter(p=>p.sessionId===r.day),a=ps.filter(p=>p.tack==='Port'),b=ps.filter(p=>p.tack==='Stbd');return [{t:day(r),c:'b'},a.length+' / '+b.length,f1(avg(a,'VMG%')),f1(avg(b,'VMG%')),{t:f1(r.d),s:heat(r.d,col)},f1(avg(a,'absTWA')),f1(avg(b,'absTWA'))];}),'num'));
 }
 function startTable(c){
  const some=k=>R.starts.some(s=>fin(s[k]));
  c.append(table(['Race',T('Day','Dag'),T('Time','Tijd'),'TWS',T('BSP at gun','BSP bij schot'),T('% of target','% van target'),...(some('pre')?[T('Last 20 s %','Laatste 20 s %')]:[]),...(some('post')?[T('First 30 s %','Eerste 30 s %')]:[]),...(some('t95')?[T('95% after','95% na')]:[])],
   R.starts.map(s=>[{t:String(s.no),c:'b'},day(s),clock(s.t,s.off),f1(s.tws),f1(s.bsp,2),{t:f1(s.pct,0),s:heat(s.pct,scale('VMG%',[]))},...(some('pre')?[f1(s.pre,0)]:[]),...(some('post')?[f1(s.post,0)]:[]),...(some('t95')?[fin(s.t95)?s.t95+' s':'']:[])]),'num'));
 }
 function turnTable(c){
  for(const [type,title]of [['Tack',T('Tacks','Overstagen')],['Gybe',T('Gybes','Gijpen')]]){
   const g=R.turns.filter(m=>m.type===type&&fin(m.loss)&&fin(m.tws));if(g.length<3)continue;c.append(h4(title));const med=l=>SL.median(l.filter(fin));
   const row=(name,l)=>[{t:name,c:'b'},l.length,f1(med(l.map(m=>m.tws))),{t:f1(med(l.map(m=>m.loss)),0),c:'b'},f1(med(l.map(m=>m.rate)),0),f1(med(l.map(m=>m.angle)),0),f1(med(l.map(m=>m.bspIn)),2),f1(med(l.map(m=>m.bspMin)),2)];
   c.append(table([T('Day','Dag'),T('Number','Aantal'),'TWS',T('Loss (m)','Verlies (m)'),T('Turn rate (°/s)','Draaisnelheid (°/s)'),T('Angle','Hoek'),T('BSP in','BSP in'),T('Lowest BSP','Laagste BSP')],[...R.days.map(d=>[day(d),g.filter(m=>m.day===d.id)]).filter(x=>x[1].length).map(x=>row(...x)),row(T('All','Alle'),g)],'num'));
   const cv=h('canvas');c.append(h('div',{},cv));const loss=g.map(m=>m.loss),ws=g.map(m=>m.tws),hi=SL.quant(loss,.97),p=plot(cv,{xr:[Math.min(...ws)-.5,Math.max(...ws)+.5],yr:[Math.min(0,SL.quant(loss,.03)),hi*1.1||1],h:210,xl:'TWS (kn)',yl:T('Loss (m)','Verlies (m)')});
   for(const m of g)p.dot(m.tws,m.loss,css(m.to==='Port'?'--port':'--stbd'),'',null,m.to!=='Port',3.5);const fit=g.length>=10?SL.fitTrend(ws,loss,'Local (smooth)',30):[];if(fit.length)p.line(fit,css('--ink'),2);
   c.append(legend([[css('--port'),T('to port','naar BB'),'dot'],[css('--stbd'),T('to starboard','naar SB'),'tri']]));
  }
  c.append(help(T('Median per day. Loss is against steady sailing before and after the turn.','Mediaan per dag. Verlies is ten opzichte van stabiel varen voor en na de manoeuvre.')));
 }
 function calTable(c){
  const sc=scale('ΔTWD',[3]),mhu=d=>{const v=R.all.filter(p=>p.sessionId===d.id).map(p=>p.v.MHU_offset).filter(fin);return v.length?v.at(-1):SL.manualSetting(d.recipe?.events?.events,'MHU_offset').at(-1)?.v;};
  c.append(table([T('Day','Dag'),T('BSP factor','BSP-factor'),T('Compass (°)','Kompas (°)'),T('Masthead (°)','Masttop (°)'),T('TWA upwind (°)','TWA aan de wind (°)'),T('TWA downwind (°)','TWA voor de wind (°)'),T('TWS downwind (%)','TWS voor de wind (%)'),T('MHU offset set','MHU-offset ingesteld')],R.days.map(d=>{const r=dayCal(d),wb=m=>r.wind.err?NaN:SL.mean(r.wind.bins.filter(b=>b.mode===m).map(b=>b.e)),deg=(v,k=1)=>fin(v)?{t:f1(v),s:heat(v*k,sc)}:'–';
   return [{t:day(d),c:'b'},r.bsp.err?'–':r.bsp.k.toFixed(3),r.bsp.err?'–':deg(r.bsp.delta),r.awa.err?'–':deg(r.awa.read,2),deg(wb('Upwind')),deg(wb('Downwind')),r.wind.err||!r.wind.twsDn?'–':f1(r.wind.twsDn.pct),fin(mhu(d))?f1(mhu(d)):''];}),'num'),
   help(T('The correction each day asks for, from all phases of that day. The same value every day points at an offset, a changing value at wind gradient, current or noise.','De correctie die elke dag vraagt, uit alle fases van die dag. Elke dag dezelfde waarde wijst op een offset, een wisselende waarde op windgradiënt, stroom of ruis.')));
 }
 function sections(){
  const ov=T('Overview','Overzicht'),craft=T('Starts and manoeuvres','Starts en manoeuvres'),pct=()=>R.pool.some(p=>fin(p.v['VMG%']))?'':'geen targets of polar',few=(mode,n=6)=>of(mode).length<n?'minder dan '+n+' fases':'';
  const own=mode=>{const key=mode.toLowerCase(),chapter=modeName(mode)+T(' performance',''),lent=DayReport.tools.performance().map(f=>f(mode)),from=(group,title,first)=>{const x=lent.find(x=>x.group===group);return {key:'reg-'+group+'-'+key,draft:group+'-'+key,group,chapter,title:title||x.title,skip:x.skip,run:c=>{first?.(c);x.run(c);}};};
   return [
    {key:'reg-perday-'+key,group:'perday',chapter,title:T('By day','Per dag'),skip:()=>few(mode)||pct(),run:c=>{c.append(perfTable(T('Day','Dag'),dayRows(mode)),marginNote());DayReport.tools.against(c,mode,'Day');}},
    {key:'reg-wind-'+key,group:'wind',chapter,title:T('By wind strength','Per windsterkte'),skip:()=>few(mode)||pct(),run:c=>windTable(c,mode)},
    {...from('targets',T('By tack','Per boeg'),c=>tackTable(c,mode)),key:'reg-tack-'+key,group:'tack',draft:''},from('sails'),from('modes'),from('trim')];};
  return [
   {key:'reg-notes',group:'notes',chapter:'',front:true,title:T('Conclusions','Conclusies'),run(){}},
   {key:'reg-days',group:'days',chapter:ov,title:T('Days','Dagen'),run:daysTable},
   {key:'reg-trend',group:'days',chapter:ov,title:T('VMG per day','VMG per dag'),skip:()=>pct()||(R.days.length<2?'één dag':''),run:trendChart},
   {key:'reg-races',group:'days',chapter:ov,title:'Races',skip:()=>R.races.length?'':'geen races',run:raceTable},
   {key:'reg-before',group:'before',chapter:ov,title:T('Against ','Tegenover ')+(R.before?.name||T('an earlier event','een eerder evenement')),skip:()=>!R.before?'geen eerder evenement gekozen':['Upwind','Downwind'].some(m=>{const old=new Set(SL.windBands(R.before.phases.filter(p=>p.mode===m)).map(x=>x[0]));return SL.windBands(of(m)).some(x=>old.has(x[0]));})?'':'geen overlap in windsterkte',run:before},
   ...own('Upwind'),...own('Downwind'),
   {key:'reg-starts',group:'starts',chapter:craft,title:'Starts',skip:()=>R.starts.length?'':'geen startgegevens bij deze dagen',run:startTable},
   {key:'reg-turns',group:'turns',chapter:craft,title:T('Tacks and gybes','Overstagen en gijpen'),skip:()=>R.turns.filter(m=>fin(m.loss)).length<3?'te weinig gemeten manoeuvres':'',run:turnTable},
   {key:'reg-cal',group:'cal',chapter:T('Calibration','Kalibratie'),title:T('Instruments per day','Instrumenten per dag'),run:calTable}
  ];
 }

 /* ---- making ---- */
 function gather(doc){
  const o=doc.opts,days=daysOf(doc.days);if(!days.length)throw new Error('De dagen van dit rapport staan niet meer in het seizoen.');
  const model=o.polar?.rows?SL.makePolar(o.polar.rows,'file'):null,races=SL.regattaRaces(days,doc.firsts),pool=SL.regattaPool(days,races,{racing:o.racing,model}).map(p=>({...p,day:SL.shortDay(days.find(d=>d.id===p.sessionId).date,o.lang)})),old=o.before?.days?daysOf(o.before.days):[];
  if(!pool.length)throw new Error(o.racing?'Geen fases binnen de races van deze dagen. Neem de hele dagen mee, of voeg eerst race-events toe.':'Geen stabiele fases op deze dagen.');
  return {lang:o.lang,days,races,pool,model,all:SL.seasonPool({days}),starts:SL.regattaStarts(days,races,model),turns:SL.regattaTurns(days,pool,o.racing),before:old.length?{name:o.before.name,phases:SL.regattaPool(old,SL.regattaRaces(old),{racing:o.racing,model})}:null,comparable:!!model||!SL.dayPolars(days).mixed};
 }
 /* The day report's graphs draw from A.D and the season pool. Lend them these phases, in the light theme, and put everything back. */
 function isolated(doc,run){
  const root=document.documentElement,saved={D:A.D,SP:A.SP,SK:A.SK,scope:A.scope,filt:A.filt,trend:A.trend,ml:A.ml,theme:root.getAttribute('data-theme')},box=h('div',{class:'report day-capture',style:'position:absolute;left:-10000px;top:0;width:1040px;display:block'}),was=R;document.body.append(box);
  try{
   R=gather(doc);const keys=new Set();for(const p of R.pool)for(const k in p.v)if(!keys.has(k)&&fin(p.v[k]))keys.add(k);
   A.scope='season';A.SP=R.pool;A.SK=keys;A.filt={sails:'',leg:'',tack:'',day:''};A.trend=undefined;A.ml={};root.setAttribute('data-theme','light');_css=null;
   A.D={phases:R.pool,ch:Object.fromEntries([...keys].map(k=>[k,new Float64Array(0)])),i0:0,i1:0,n:0,legs:[],mans:[],mode:[],tack:[],magVar:0,cfg:{minBsp:0},L:{list:[],race:[],manual:{}}};
   return run(box);
  }finally{Object.assign(A,{D:saved.D,SP:saved.SP,SK:saved.SK,scope:saved.scope,filt:saved.filt,trend:saved.trend,ml:saved.ml});if(saved.theme)root.setAttribute('data-theme',saved.theme);else root.removeAttribute('data-theme');_css=null;box.remove();R=was;}
 }
 const names=()=>({races:[],skipped:[],names:Object.fromEntries(R.races.map(r=>[r.no,r.no]))});
 function make(doc,{only='',view=null,strict=''}={}){
  const o=doc.opts,was=new Map(doc.items.filter(i=>i.day).map(i=>[i.day,i.view])),setup=boatOf(doc.boat)?.reportSetup?.views||{},skipped=[];
  return isolated(doc,box=>{
   const lent=SL.draftComments(A.D,{lang:o.lang,races:[],regatta:true}),drafts=SL.regattaDraft(R,{lang:o.lang,comparable:R.comparable}),items=[];
   for(const x of DayReport.borrow({lang:o.lang},()=>sections()).filter(x=>only?x.key===only:o.groups.includes(x.group))){
    const v=SL.copy((only?view:was.get(x.key))||setup[x.key]||{});
    DayReport.borrow({lang:o.lang,view:v,names:names()},failed=>{
     const why=x.skip?.();if(why){if(x.group!=='before'||o.before)skipped.push([x.chapter,x.title].filter(Boolean).join(', ')+' ('+why+')');return;}
     const section=h('section',{},h('h3',{},x.title));box.append(section);x.run(section);
     if(strict&&failed.includes(strict))throw new Error('Te weinig fases of geen waarden voor deze keuze.');
     const draft=[...(drafts[x.key]||[]),...(x.draft&&lent[x.draft]||[])].join(x.front?'\n':' ');
     items.push({id:SL.uid(),at:Date.now(),blocks:STUDIO.sectionBlocks(section).filter((b,i)=>i||b.type!=='heading'),day:x.key,lang:o.lang,view:v,chapter:x.chapter,...(x.front?{front:true}:{}),title:x.title,phases:R.pool.length,note:draft,draftText:draft,...(draft?{noteState:'draft'}:{})});section.remove();
    });
   }
   return {items,skipped,races:R.races.length,phases:R.pool.length};
  });
 }
 function build(doc){
  const {items,skipped,races,phases}=make(doc),old=doc.items.filter(i=>i.day),used=new Set();
  const next=items.map(item=>{const was=old.find(o=>o.day===item.day);if(!was)return item;used.add(was);return DayReport.merge(was,item);});
  for(const o of old)if(!used.has(o)&&DayReport.ownNote(o))doc.trash.push(o);
  const days=daysOf(doc.days);Object.assign(doc,{items:SL.mergeOrder(doc.items,next),races,from:days[0].date,to:days.at(-1).date,place:(p=>p.length?SL.mostCommon(p):'')(days.map(SL.dayPlace).filter(Boolean)),stamp:stamp(doc.days),updated:Date.now()});doc.opts.phases=phases;return skipped;
 }
 function refresh(doc,item,strict){const {items,skipped}=make(doc,{only:item.day,view:item.view||{},strict}),next=items[0];if(!next)throw new Error(skipped[0]||'Geen gegevens voor dit onderdeel.');return DayReport.merge(item,next);}
 /* Days stored before the season kept starts: work them out from their session, once. */
 async function fillStarts(days,tell){
  let n=0;for(const d of days){if(d.starts||!d.session)continue;tell('Starts van '+d.date+' opzoeken…');await new Promise(r=>setTimeout(r));try{const s=await WF.regattas.starts(d.session);if(s){d.starts=s;n++;}}catch{/* a day whose session cannot be read has no starts */}}
  if(n)seasonChanged();
 }

 /* ---- choosing the days ---- */
 function defaultPolar(days,choices){
  const mixed=SL.dayPolars(days).mixed,bare=days.some(d=>{const i=d.keys.indexOf('VMG%');return i<0||!d.phases.some(p=>fin(p.v[i]));});if(!mixed&&!bare)return 'day';
  const own=boatOf(days[0]?.boat)?.polar?.rows,rows=own?.length?own:days.filter(d=>d.recipe?.polarRows?.length).at(-1)?.recipe.polarRows;if(!rows)return 'day';const key=SL.polarKey(rows);return choices.find(p=>p.key===key)?.id??'day';
 }
 function dialog(group,doc=null){
  const boat=Boats.name()||'Boat',own=Boats.days(),list=daysOf(own.map(d=>d.id)),setup=boatOf(boat)?.reportSetup||{},groups=SL.regattaGroups(own,1),choices=SeasonLab.polars();
  const o=SL.copy(doc?.opts||{racing:true,lang:setup.lang||'en',author:setup.author||'',groups:GROUPS.map(g=>g[0])}),picked=new Set(doc?.days||group?.raceDays||[]),firsts={...(doc?.firsts||{})},sectionsOn=new Set(o.groups),message=h('p',{role:'alert'}),numbers=new Map();
  let named=!!doc,polarSet=!!doc,beforeSet=!!doc,polar=doc?(o.polar?choices.find(p=>p.key===SL.polarKey(o.polar.rows))?.id??'kept':'day'):'day',beforeKey=o.before?.days?.join()||'';
  const title=h('input',{id:'regatta-title',maxlength:200,oninput:e=>{named=!!e.target.value.trim();}});title.value=doc?.title||group?.name||'';
  let earlier=[];const polarNote=h('p',{class:'wf-notice',id:'regatta-polar-note',hidden:true});
  const chosen=()=>list.filter(d=>picked.has(d.id)),polarBox=h('span'),beforeBox=h('span');
  const update=()=>{const days=chosen(),races=SL.regattaRaces(days,firsts);
   for(const [id,node]of numbers){const nos=races.filter(r=>r.day===id).map(r=>r.no),f=firsts[id];node.input.disabled=!nos.length;node.input.placeholder=nos[0]||'';node.input.value=f||'';node.text.textContent=nos.length>1?'t/m '+nos.at(-1):'';}
   if(!named)title.value=days.length?SL.regattaName(days):'';
   if(!polarSet)polar=defaultPolar(days,choices);const ps=sel('regatta-polar',['day',...(polar==='kept'?['kept']:[]),...choices.map(p=>p.id)],polar,v=>{polar=v;polarSet=true;update();});[...ps.options].forEach(x=>{x.textContent=x.value==='day'?'Zoals per dag opgeslagen':x.value==='kept'?o.polar.name:choices.find(p=>p.id===x.value).name;});polarBox.replaceChildren(ps);
   earlier=groups.filter(g=>days.length&&g.to<days[0].date&&!g.days.some(id=>picked.has(id))).map(g=>({name:g.name,days:g.raceDays}));if(earlier.length>1)earlier.push({name:o.lang==='nl'?'alle eerdere racedagen':'all earlier race days',days:earlier.flatMap(g=>g.days),all:true});
   if(o.before&&!earlier.some(g=>g.days.join()===o.before.days.join()))earlier.push(o.before);
   const bare=days.filter(d=>{const i=d.keys.indexOf('VMG%');return i<0||!d.phases.some(p=>fin(p.v[i]));});polarNote.hidden=polar!=='day'||!bare.length;polarNote.textContent='Zonder targets: '+bare.map(d=>SL.shortDay(d.date,'nl')).join(', ')+'. Deze dagen ontbreken dan in alle vergelijkingen met de target. '+(choices.length?'Kies hierboven één polar voor alle dagen.':'Laad eerst een polar bij Bootinstellingen; daarna kun je die hier kiezen.');
if(!beforeSet)beforeKey=earlier[0]?.days.join()||'';
   const bs=sel('regatta-before',['',...earlier.map(g=>g.days.join())],earlier.some(g=>g.days.join()===beforeKey)?beforeKey:'',v=>{beforeKey=v;beforeSet=true;});[...bs.options].forEach(x=>{x.textContent=earlier.find(g=>g.days.join()===x.value)?.name||'Niet vergelijken';});beforeBox.replaceChildren(bs);};
  const rows=list.map(d=>{const text=h('span',{class:'muted'}),input=h('input',{type:'number',min:1,max:99,'aria-label':'Nummer van de eerste race op '+d.date,style:'width:58px',onchange:e=>{const v=Math.round(+e.target.value);if(v>0&&v<100)firsts[d.id]=v;else delete firsts[d.id];update();}});numbers.set(d.id,{input,text});
   return [h('input',{type:'checkbox',value:d.id,'aria-label':'Neem '+d.date+' mee',checked:picked.has(d.id)?'':null,onchange:e=>{e.target.checked?picked.add(d.id):picked.delete(d.id);update();}}),{t:SL.shortDay(d.date,'nl')+' '+d.date.slice(0,4),c:'b'},SL.cleanText(d.desc)||(/train/i.test(d.dayType)?'Training':''),d.phases.length,h('span',{class:'regatta-no'},input,text)];});
  const scope=sel('regatta-scope',['race','all'],o.racing?'race':'all',v=>{o.racing=v==='race';});scope.options[0].textContent='Alleen tijdens races';scope.options[1].textContent='Hele dagen';
  const lang=sel('regatta-lang',['en','nl'],o.lang,v=>{o.lang=v;});lang.options[0].textContent='Engels';lang.options[1].textContent='Nederlands';const author=h('input',{id:'regatta-author',oninput:e=>{o.author=e.target.value;}});author.value=o.author||'';
  const start=button(doc?'Rapport vernieuwen':'Rapport maken',async()=>{
   start.disabled=true;message.textContent='Rapport wordt gemaakt…';
   try{
    const days=chosen();if(!days.length)throw new Error('Kies minstens één dag.');const on=GROUPS.map(g=>g[0]).filter(g=>sectionsOn.has(g));if(!on.length)throw new Error('Kies minstens één onderdeel.');
    await fillStarts(days,t=>{message.textContent=t;});message.textContent='Rapport wordt gemaakt…';await new Promise(r=>setTimeout(r,20));
    const p=choices.find(p=>p.id===polar),b=earlier.find(g=>beforeKey&&g.days.join()===beforeKey),next=SL.regattaDoc({id:doc?.id||SL.uid(),items:doc?.items||[],trash:doc?.trash||[],title:title.value.trim()||SL.regattaName(days),boat,days:days.map(d=>d.id),firsts:Object.fromEntries(Object.entries(firsts).filter(([id])=>picked.has(id))),
     opts:{racing:o.racing,lang:o.lang,author:o.author||'',groups:on,polar:p?{name:p.name,rows:SL.copy(p.rows)}:polar==='kept'?o.polar:null,before:b?{name:b.name,days:b.days}:null}});
    const skipped=build(next),owner=Boats.profile();if(owner){owner.reportSetup={...owner.reportSetup,lang:o.lang,author:o.author||''};WF.touch();}
    await WF.regattas.save(next);state.id=next.id;state.doc=next;d.remove();SeasonLab.open('report');$('.work main')?.scrollTo?.(0,0);banner('Regattarapport gemaakt met '+next.items.length+' onderdelen.'+(skipped.length?' Overgeslagen: '+skipped.join('; ')+'.':''));
   }catch(e){message.textContent=e.message;start.disabled=false;}
  },true,{id:'regatta-make'});
  update();
  const d=PrepDesk.dialog(doc?'Regattarapport vernieuwen':'Regattarapport',h('div',{class:'regatta-form'},bar(field('Naam',title)),h('div',{class:'regatta-days'},table(['','Dag','Omschrijving','Fases','Races'],rows)),
   NL('Bij Races kun je het nummer van de eerste race van die dag invullen. De volgende dagen tellen door.'),
   bar(field('Tijdvak',scope),field('Polar voor alle dagen',polarBox),field('Vergelijk met',beforeBox)),polarNote,bar(field('Taal van het rapport',lang),field('Auteur',author)),
   h('details',{},h('summary',{},'Onderdelen kiezen'),h('fieldset',{class:'day-sections'},GROUPS.map(([k,t])=>h('label',{},h('input',{type:'checkbox',value:k,checked:sectionsOn.has(k)?'':null,onchange:e=>e.target.checked?sectionsOn.add(k):sectionsOn.delete(k)}),' '+t)))),
   doc?NL('Vernieuwen houdt de tekst die je hebt geschreven of goedgekeurd.'):null,bar(start),message));
 }

 /* ---- the screen ---- */
 function cover(doc){
  const o=doc.opts,nl=o.lang==='nl',t=(en,n)=>nl?n:en,n=doc.days.length,span=SL.shortDay(doc.from,o.lang)+(doc.to!==doc.from?' – '+SL.shortDay(doc.to,o.lang):'')+' '+doc.to.slice(0,4);
  return {title:doc.title,lines:[[doc.boat,doc.place].filter(x=>x&&!doc.title.includes(x)).join(' · '),span+' · '+n+' '+t(n===1?'day':'days',n===1?'dag':'dagen')+' · '+doc.races+' '+t(doc.races===1?'race':'races',doc.races===1?'race':'races'),o.author].filter(Boolean),author:o.author,contents:t('Contents','Inhoud'),draftLabel:t('Draft, not checked:','Concept, niet nagekeken:'),other:t('Added','Toegevoegd')};
 }
 function page(c,doc){
  const o=doc.opts,nl=o.lang==='nl',there=daysOf(doc.days),whole=there.length===doc.days.length,changed=whole&&stamp(doc.days)!==doc.stamp,again=()=>{touch();const m=$('.work main'),y=m?.scrollTop||0;redraw();if(m)m.scrollTop=y;};
  STUDIO.sheet(c,{items:doc.items,trash:doc.trash,cover:cover(doc),setTitle:t=>{doc.title=t;},title:()=>doc.title,touch,again,renewLabel:'Dagen en vernieuwen…',renew:()=>dialog(null,doc),
   about:(o.racing?(nl?'Alleen tijdens races':'Racing only'):(nl?'Hele dagen':'Whole days'))+' · '+(o.phases||0)+(nl?' fases':' phases')+' · '+(o.polar?(nl?'alle dagen tegen ':'all days against ')+o.polar.name:(nl?'polar zoals per dag opgeslagen':'polar as stored per day')),
   old:item=>!item.own&&(changed||!whole),stale:whole?'Een van deze dagen is veranderd sinds dit rapport. Het rapport toont nog het eerdere resultaat.':'Niet alle dagen van dit rapport staan nog in het seizoen. Het rapport blijft leesbaar, maar vernieuwen kan alleen met de dagen die er nog zijn.',
   detail:()=>'',refreshLabel:'Alleen dit onderdeel vernieuwen',canRefresh:whole,refresh:item=>{const next=refresh(doc,item);for(const k of ['noteState','front'])delete item[k];Object.assign(item,next);again();},
   restore:item=>{const last=item.history?.pop();if(!last)return;const {id,note,noteState,history}=item;Object.assign(item,last,{id,note,noteState,history});again();},
   edit:{boat:()=>boatOf(doc.boat),touch,colors:['Day'],phases:mode=>{const days=daysOf(doc.days);return SL.regattaPool(days,SL.regattaRaces(days,doc.firsts),{racing:o.racing}).filter(p=>p.mode===mode);},vars:()=>withScope('season',varList),has:k=>A.SK.has(k),refresh:(item,key)=>refresh(doc,item,key),ready:()=>whole,lang:()=>o.lang,stamp:()=>({})}});
  const first=c.querySelector('.bar');first?.prepend(button('Alle rapporten',()=>open(null),false,{id:'regatta-back'}));
 }
 /* Events of this boat without a report. */
 const todo=()=>{const made=Boats.reports();return SL.regattaGroups(Boats.days()).filter(g=>!made.some(r=>r.from<=g.to&&r.to>=g.from));};
 function leave(){if(timer)flush();state.id=null;state.doc=null;}
 function render(c){
  if(state.id){if(state.doc)page(c,state.doc);else c.append(h('p',{role:'status'},'Rapport openen…'));return;}
  const reports=Boats.reports(),groups=todo();
  c.append(h('div',{class:'page-head'},h('h2',{},'Regattarapport'),button('Zelf dagen kiezen…',()=>dialog(null),false,{id:'regatta-new'})));
  const span=(a,b)=>SL.shortDay(a,'nl')+(a!==b?' t/m '+SL.shortDay(b,'nl'):'')+' '+b.slice(0,4);
  if(reports.length)c.append(card('Gemaakt',table(['Naam','Periode','Races','Bijgewerkt',''],[...reports].sort((a,b)=>b.updated-a.updated).map(r=>[{t:r.title,c:'b'},span(r.from,r.to),r.races,new Date(r.updated).toLocaleDateString('nl-NL'),h('span',{class:'bar'},button('Openen',()=>open(r.id),true),button('Verwijderen',()=>{
   const d=PrepDesk.dialog('Rapport verwijderen',h('div',{},h('p',{},h('strong',{},r.title),' verdwijnt met alle teksten '+(WF.synced()?'van al je computers':'uit deze browser')+'. De dagen zelf blijven staan.'),bar(button('Rapport verwijderen',async()=>{await WF.regattas.remove(r.id);d.remove();redraw();},false,{class:'danger'}))));},false,{class:'danger'}))]))));
  c.append(card('Voorstel',NL('Racedagen die dicht bij elkaar liggen horen bij één evenement. Je kunt de dagen en de naam nog aanpassen.'),groups.length?table(['Evenement','Periode','Racedagen',''],groups.map(g=>[{t:g.name,c:'b'},span(g.from,g.to),g.raceDays.length,button('Rapport maken…',()=>dialog(g),true)])):NL(reports.length?'Voor alle evenementen in het seizoen is al een rapport.':'Nog geen evenement gevonden: daarvoor zijn minstens twee racedagen van één boot nodig, met races in het eventbestand.')));
 }
 window.addEventListener('pagehide',()=>{if(timer)flush();});
 return {render,open,adopt,todo,leave,dialog,make,build,refresh,state,GROUPS};
})();
