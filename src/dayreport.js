'use strict';
/* The standard day report: a fixed set of sections in the order of the team's own performance reports.
   Sections are captured like any other report card, so they keep the session version they were made from. */
const DayReport=(()=>{
 const S=()=>WF.session,L={Port:'BB',Stbd:'SB'},LABEL={abs_heel:'|Heel| (°)',absTWA:'|TWA| (°)',Rudder_norm:'Roer (°, per boeg genormaliseerd)',absAWA:'|AWA| (°)',BSP:'BSP (kn)',TWS:'TWS (kn)'},NAME={Upwind:'Aan de wind',Downwind:'Voor de wind',Reaching:'Halve wind',BroadReaching:'Ruime wind'};
 const help=t=>h('p',{class:'muted'},t);
 const has=k=>!!A.D.ch[k], count=mode=>A.D.phases.filter(p=>p.mode===mode).length;
 const both=(title,why,run,min=5)=>['Upwind','Downwind'].map(mode=>({key:title.key+'-'+mode.toLowerCase(),title:NAME[mode]+' · '+title.text,group:title.key,
  skip:()=>count(mode)<min?'minder dan '+min+' fases '+NAME[mode].toLowerCase():why?.(mode)||'',run:c=>run(c,mode)}));
 const xy=(c,mode,x,y,o={})=>has(x)&&has(y)&&blkXY(c,{x,y,mode,by:'Tack',h:205,names:L,xl:LABEL[x]||x,yl:LABEL[y]||y,title:(LABEL[y]||y)+' tegen '+(LABEL[x]||x),...o});
 function dayTable(c,full){
  const s=full.sum,m=meta(),D=full,pct=(a,b)=>b?f1(a/b*100)+'%':'',phases=A.D.phases;
  const row=(name,q,d=1)=>q?[name,f1(q.min,d),{t:f1(q.avg,d),c:'b'},f1(q.max,d)]:null;
  c.append(table(['Dag',''],[['Boot',S().profile.name],['Evenement',[m.desc,m.location].filter(Boolean).join(' · ')||'–'],['Soort dag',m.daytype||'–'],
    ['Tijd',dstr(s.t0)+' – '+tstr(s.t1)],['Zeilen',s.sails.join(', ')||'–'],['Polar',D.polarSrc==='file'?A.files.polar||'geladen polar':D.polarSrc==='log'?'targets uit het log':'geen']],'kv'),
   table(['Hele dag','Min','Gem','Max'],[row('BSP (kn)',s.BSP,1),row('TWS (kn)',s.TWS,1),row('TWD (°)',s.TWD,0)].filter(Boolean),'num'),
   table(['Tijd en afstand','','Aandeel'],[['Vaartijd (BSP > 1 kn)',dur(s.sailing),''],['Boven 80% polar',dur(s.active),pct(s.active,s.sailing)],['Race',dur(s.racing),pct(s.racing,s.sailing)],
    ['Afstand',f1(s.dist,1)+' nm',''],['Overstag / gijpen',s.tacks+' / '+s.gybes,''],['Fases in dit rapport',phases.length+' × '+D.cfg.phaseLen+' s','']],'num'));
 }
 function bins(c){
  const ps=A.D.phases,near=(arr,v)=>arr.reduce((b,x)=>Math.abs(x-v)<Math.abs(b-v)?x:b),bin={};
  for(const p of ps){if(!fin(p.v.TWS)||!fin(p.v.TWA))continue;const key=Math.max(2,Math.round(p.v.TWS/2)*2)+'|'+near(TWAB,Math.abs(p.v.TWA));(bin[key]||=[]).push(p);}
  const tws=[...new Set(Object.keys(bin).map(k=>+k.split('|')[0]))].sort((a,b)=>b-a),twa=TWAB.filter(a=>tws.some(w=>bin[w+'|'+a]));
  const most=Math.max(...Object.values(bin).map(b=>b.length)),sails=catInfo('Sails');
  const grid=(title,cell)=>c.append(h('h4',{},title),table(['TWS \\ TWA',...twa.map(String)],tws.map(w=>[{t:String(w),c:'b'},...twa.map(a=>bin[w+'|'+a]?cell(bin[w+'|'+a]):'')]),'num bins'));
  grid('Aantal fases',b=>({t:b.length,s:'background:'+alpha(css('--seq1'),.08+.5*b.length/most)}));
  grid('Zeilen (meest gebruikt)',b=>{const name=SL.mostCommon(b.map(p=>p.sails));return {t:name,s:'background:'+alpha(sails.col(sails.all.includes(name)?name:'Other'),.3)};});
  for(const [k,title]of [['VMG%','Gemiddelde VMG% (halve en ruime wind: BSP/polar)'],['BSPpol%','Gemiddelde BSP/polar (%)']]){
   const col=scale(k,[]);grid(title,b=>{const v=SL.mean(b.map(p=>p.v[k]));return {t:f1(v,0),s:heat(v,col)};});
  }
 }
 function legs(c){
  const D=A.D,extra=['Forestay',...manualKeys()].filter(hasVar),good=scale('VMG%',[]);
  c.append(table(['Rak','Koers','Duur','Zeilen','Fases','TWS','BSP','BSP/target %','BSP/polar %','|TWA|','ΔTWA','VMG','VMG%','|Heel|','Roer',...extra],
   D.legs.map(l=>{const v=l.v,pc=k=>({t:f1(v[k]),s:heat(v[k],good)});
    return [{t:l.name,c:'b'},NAME[l.mode]||l.mode,dur(l.dur),l.sails,l.n,f1(v.TWS),f1(v.BSP,2),pc('BSP_trg%'),pc('BSPpol%'),f1(v.absTWA),f1(v['ΔTWA']),f1(v.VMG,2),pc('VMG%'),f1(v.abs_heel),f1(v.Rudder_norm),...extra.map(k=>f1(v[k],2))];}),'num'),
   help('Gemiddelde van de gebruikte fases per rak, dus zonder manoeuvres en stilliggen. Roer is per boeg genormaliseerd.'));
 }
 function distribution(c,mode){
  const D=A.D,md=SL.MODES.indexOf(mode);
  c.append(legend([[css('--port'),'BB'],[css('--stbd'),'SB']]));
  for(const [k,label]of [['TWS','TWS (kn)'],['absTWA','|TWA| (°)'],['BSPpol%','BSP/polar (%)'],['VMG%','VMG%'],['abs_heel','|Heel| (°)'],['abs_rudder','|Roer| (°)']]){
   if(!has(k))continue;const P=[],Q=[];
   for(let i=D.i0;i<D.i1;i++)if(D.mode[i]===md&&D.ch.BSP[i]>=D.cfg.minBsp&&fin(D.ch[k][i]))(D.tack[i]<0?P:Q).push(D.ch[k][i]);
   const all=P.concat(Q);if(all.length<60)continue;
   let lo=SL.quant(all,.01),hi=SL.quant(all,.99);if(/%/.test(k)){lo=Math.max(lo,70);hi=Math.min(hi,130);}
   const n=30,w=(hi-lo)/n||1,hist=arr=>{const out=new Array(n).fill(0);for(const v of arr){const b=Math.floor((v-lo)/w);if(b>=0&&b<n)out[b]++;}return out.map(x=>x/all.length*100);};
   const hp=hist(P),hq=hist(Q),cv=h('canvas');c.append(cv);
   const p=plot(cv,{xr:[lo,hi],yr:[0,Math.max(...hp,...hq)*1.1||1],h:170,title:label,yl:'% van tijd'}),bw=Math.max(1,(p.X(lo+w)-p.X(lo))/2-1);
   [[hp,'--port',0],[hq,'--stbd',bw+1]].forEach(([arr,col,off])=>{p.c.fillStyle=css(col);arr.forEach((v,b)=>{if(v)p.c.fillRect(p.X(lo+b*w)+off,p.Y(v),bw,p.Y(0)-p.Y(v));});});
  }
  c.append(help('Alle seconden op deze koers binnen het rapporttijdvak, ook buiten de fases.'));
 }
 function targets(c,mode){
  c.append(legend([[css('--port'),'BB'],[css('--stbd'),'SB']]));
  for(const [y,notes,ysuf]of [['ΔBSP',['Sneller','Langzamer'],''],['ΔTWA',['Lager','Hoger'],'°'],['ΔVMG',['Beter','Slechter'],''],['ΔVMG%',['Beter','Slechter'],'%']])
   blkXY(c,{x:'TWS',y,mode,by:'Tack',zero:0,notes,h:158,ysuf,names:L,xl:y==='ΔVMG%'?'TWS (kn)':''});
  c.append(help('Elke stip is een fase, de nullijn is de target.'));
 }
 function quality(c,mode){
  const old=A.trend;A.trend={type:'Local (smooth)',fvar:'VMG%',fmin:'98',hide:false,band:false,resid:false};
  try{for(const y of ['absAWA','BSP'])xy(c,mode,'TWS',y,{cvar:'VMG%',h:250});}finally{A.trend=old;}
  c.append(help('Kleur is VMG%. De trend loopt alleen door fases met minstens 98% VMG; de rest staat vaag.'));
 }
 function calibration(c){
  const D=A.D,cols=[['TWS',1],['TWA',1],['Heel',1],['BSP',2],['SOG',2],['BSP-SOG',2],['BSP/SOG%',1],['HDG',0],['COG',0],['HDG-COG',1],['CUR_DIR',0],['CUR_RATE',2]],rows=[];
  // Same definition as RaceReplay: GPS minus BSP along the heading. Leeway stays in the figure, which is what makes it swing from tack to tack.
  const current=(mode,tack)=>{const r=Math.PI/180,mv=D.magVar||0,e=[],n=[];for(const p of D.phases)if(p.mode===mode&&p.tack===tack&&[p.v.SOG,p.v.COG,p.v.BSP,p.v.HDG].every(fin)){e.push(p.v.SOG*Math.sin(p.v.COG*r)-p.v.BSP*Math.sin((p.v.HDG+mv)*r));n.push(p.v.SOG*Math.cos(p.v.COG*r)-p.v.BSP*Math.cos((p.v.HDG+mv)*r));}
   return e.length?{CUR_RATE:Math.hypot(SL.mean(e),SL.mean(n)),CUR_DIR:SL.w360(Math.atan2(SL.mean(e),SL.mean(n))/r)}:{};};
  for(const g of SL.calTable(D)){
   const pair=g.rows.map(r=>({...r,...current(g.mode,r.tack)}));
   for(const r of pair)rows.push([{t:NAME[g.mode]||g.mode,c:'b'},{t:L[r.tack],s:'background:'+alpha(css(r.tack==='Port'?'--port':'--stbd'),.18)},r.n,...cols.map(([k,d])=>f1(r[k],d))]);
   if(pair.length===2)rows.push(['',{t:'BB − SB',c:'b'},'',...cols.map(([k,d])=>({t:['HDG','COG'].includes(k)?'':f1(k==='CUR_DIR'?SL.w180(pair[0][k]-pair[1][k]):pair[0][k]-pair[1][k],d),c:'b'}))]);
  }
  c.append(h('h4',{},'Snelheid, koers en stroom per boeg'),table(['Koers','Boeg','Fases',...cols.map(x=>x[0])],rows,'num'),help('Stroom is GPS min BSP langs de voorliggende koers, zonder leewaycorrectie, zoals in RaceReplay. Zwaait hij van boeg tot boeg, kijk dan naar leeway, kompas of BSP.'));
  const col=scale('ΔTWD',[8]);
  for(const [type,title]of [['Tack','Per overstag'],['Gybe','Per gijp']]){
   // Bearing away onto a run also crosses the wind; only close-hauled tacks and square gybes say something about the vane.
   const r=SL.twdPairs(D,type,null).filter(x=>type==='Tack'?x.twaP<70&&x.twaS<70:x.twaP>110&&x.twaS>110);c.append(h('h4',{},title+': windvaan en upwash'));
   if(!r.length){c.append(help('Geen manoeuvres met bruikbare fases aan beide kanten.'));continue;}
   const m=k=>SL.mean(r.map(x=>x[k])),d=v=>({t:f1(v),s:heat(v,col)}),line=(t,x,P,Q,D2)=>[t,f1(x('tws')),f1(x('awaP')),f1(x('awaS')),d(x('awaP')-x('awaS')),f1(x('twaP')),f1(x('twaS')),d(x('twaP')-x('twaS')),f1(P),f1(Q),d(D2)];
   c.append(table(['Tijd','TWS','AWA BB','AWA SB','ΔAWA','TWA BB','TWA SB','ΔTWA','TWD BB','TWD SB','ΔTWD'],[...r.map(x=>line(tstr(iT(x.i)),k=>x[k],x.P,x.S,x.d)),line({t:'Gemiddeld',c:'b'},m,SL.cmean(r.map(x=>x.P)),SL.cmean(r.map(x=>x.S)),m('d'))],'num'));
  }
 }
 const track=(key,k,title)=>({key,title,group:'track',skip:()=>!has('Lat')||!has('Lon')?'geen GPS-positie in het log':!has(k)?k+' ontbreekt':'',run:c=>{const cv=h('canvas');c.append(cv);drawMap(cv,{v:k,h:560,barbs:true});}});
 const SECTIONS=[
  {key:'day',title:'Dagoverzicht',group:'day',run:(c,full)=>dayTable(c,full)},
  {key:'bins',title:'Bin report',group:'bins',run:bins},
  ...both({key:'dist',text:'verdeling'},null,distribution),
  track('track-target','BSP_trg%','Track · BSP ten opzichte van target'),track('track-polar','BSPpol%','Track · BSP ten opzichte van polar'),track('track-twd','TWD','Track · windrichting'),
  {key:'legs',title:'Rakgemiddelden',group:'legs',skip:()=>A.D.legs.length?'':'geen rakken in dit tijdvak',run:legs},
  ...both({key:'targets',text:'ten opzichte van target'},()=>A.D.phases.some(p=>fin(p.v['ΔVMG%']))?'':'geen targets of polar',targets),
  ...both({key:'xy',text:'VMG% tegen helling, hoek en roer'},()=>A.D.phases.some(p=>fin(p.v['VMG%']))?'':'geen targets of polar',(c,mode)=>{for(const x of ['abs_heel','absTWA','Rudder_norm'])xy(c,mode,x,'VMG%');}),
  ...both({key:'best',text:'wat werkte bij 98% VMG en hoger'},()=>A.D.phases.some(p=>fin(p.v['VMG%']))?'':'geen targets of polar',quality),
  {key:'cal',title:'Kalibratie',group:'cal',run:calibration}
 ];
 const GROUPS=[['day','Dagoverzicht'],['bins','Bin report'],['dist','Verdelingen per boeg'],['track','Tracks'],['legs','Rakgemiddelden'],['targets','Ten opzichte van target'],['xy','VMG% tegen helling, hoek en roer'],['best','Beste fases (VMG ≥ 98%)'],['cal','Kalibratie']];
 /* Only samples in the report window; phases keep the quality filter, seconds do not. */
 function scoped(full,racing){
  const reviews=S().reviews,keep=Uint8Array.from({length:full.n},(_,i)=>SL.sampleMatches(full,i,racing?{scope:'racing'}:{})&&SL.performanceAllowed({start:iT(i),end:iT(i+1)},reviews));
  const ch={};for(const [k,a]of Object.entries(full.ch))ch[k]=Float64Array.from(a,(v,i)=>keep[i]?v:NaN);
  const out={...full,ch,_geo:undefined,_geoLogged:undefined,phases:WF.filteredPhases(full.phases).filter(p=>!racing||p.race),mans:full.mans.filter(m=>keep[m.i])};
  out.legs=SL.buildLegs(out);out.sum=SL.summary(out);return out;
 }
 /* Runs with the page's own filters set aside and in the light theme, so a report looks the same for everyone. */
 function isolated(racing,run){
  const s=S(),full=A.D,root=document.documentElement,saved={D:A.D,filt:A.filt,trend:A.trend,view:A.view,af:s.analysisFilter,range:s.selections.analysis,theme:root.getAttribute('data-theme')};
  const box=h('div',{class:'report day-capture',style:'position:absolute;left:-10000px;top:0;width:1040px;display:block'});document.body.append(box);
  try{
   s.analysisFilter={};s.selections.analysis=null;A.filt={sails:'',leg:'',tack:'',day:''};A.trend=undefined;A.view={z:1,x:0,y:0};root.setAttribute('data-theme','light');_css=null;
   A.D=scoped(full,racing);return run(box,full);
  }finally{
   A.D=saved.D;A.filt=saved.filt;A.trend=saved.trend;A.view=saved.view;s.analysisFilter=saved.af;s.selections.analysis=saved.range;
   if(saved.theme)root.setAttribute('data-theme',saved.theme);else root.removeAttribute('data-theme');_css=null;box.remove();
  }
 }
 const raced=()=>A.D.phases.some(p=>p.race);
 function make({racing,groups}){
  const chosen=SECTIONS.filter(x=>groups.includes(x.group)),skipped=[];
  const items=isolated(racing,(box,full)=>{
   if(!A.D.phases.length)throw new Error(racing?'Geen fases binnen de races die aan de kwaliteitsfilters voldoen. Kies de hele sessie of pas de filters aan bij Fases.':'Geen fases die aan de kwaliteitsfilters voldoen. Pas ze aan bij Fases.');
   const out=[];
   for(const x of chosen){
    const why=x.skip?.();if(why){skipped.push(x.title+' ('+why+')');continue;}
    const section=h('section',{},h('h3',{},x.title));box.append(section);x.run(section,full);
    out.push({...STUDIO.captureBlocks(section),day:x.key,dayRacing:racing,title:x.title,phases:A.D.phases.length,quality:STUDIO.qualityText(S().phaseBuild?.quality)});section.remove();
   }
   return out;
  });
  return {items,skipped};
 }
 function place(items){
  const s=S(),old=(s.reportItems||[]).filter(i=>i.day),rest=(s.reportItems||[]).filter(i=>!i.day);
  for(const item of items){const was=old.find(o=>o.day===item.day);if(was){const {history,...state}=was;Object.assign(item,{id:was.id,note:was.note,history:[...(history||[]),state].slice(-1)});}}
  s.reportItems=[...items,...rest];
  const m=meta(),date=dstr(A.D.sum.t0).slice(0,10);s.reportTitle||=[s.profile.name,date,m.desc].filter(Boolean).join(' · ');
 }
 function dialog(){
  const s=S();if(!A.D)return show('setup');
  if(!STUDIO.current())return STUDIO.openAnalysis('report',dialog);
  const pref=s.dayReport||{},used=WF.library.boats.find(b=>b.id===s.boatId)?.dayReportGroups,groups=new Set(pref.groups||used||GROUPS.map(g=>g[0]));
  let racing=raced()&&pref.racing!==false;const message=h('p',{role:'alert'});
  const scope=sel('day-scope',['race','all'],racing?'race':'all',v=>{racing=v==='race';info();});scope.options[0].textContent='Alleen tijdens races';scope.options[1].textContent='Hele sessie';scope.options[0].disabled=!raced();
  const counter=help('');function info(){const n=A.D.phases.filter(p=>WF.phaseMatches(p)&&(!racing||p.race)).length;counter.textContent=n+' fases · '+STUDIO.qualityText(s.phaseBuild?.quality);}info();
  const start=h('button',{type:'button',class:'primary',id:'day-report-make',onclick:()=>{
   start.disabled=true;message.textContent='Rapport wordt gemaakt…';
   setTimeout(()=>{try{
    const picked=GROUPS.map(g=>g[0]).filter(g=>groups.has(g));if(!picked.length)throw new Error('Kies minstens één onderdeel.');
    const {items,skipped}=make({racing,groups:picked});place(items);s.dayReport={racing,groups:picked};
    const boat=WF.library.boats.find(b=>b.id===s.boatId);if(boat)boat.dayReportGroups=picked;
    WF.touch();d.remove();show('report');banner('Dagrapport gemaakt met '+items.length+' onderdelen.'+(skipped.length?' Overgeslagen: '+skipped.join('; ')+'.':''));
   }catch(e){message.textContent=e.message;start.disabled=false;}},20);}},s.reportItems?.some(i=>i.day)?'Dagrapport vernieuwen':'Dagrapport maken');
  const d=PrepDesk.dialog('Dagrapport',h('div',{},bar(field('Tijdvak',scope),counter),
   h('fieldset',{class:'day-sections'},h('legend',{},'Onderdelen'),GROUPS.map(([k,t])=>h('label',{},h('input',{type:'checkbox',value:k,checked:groups.has(k),onchange:e=>e.target.checked?groups.add(k):groups.delete(k)}),' '+t))),
   help(s.reportItems?.some(i=>i.day)?'Vernieuwen houdt je notities. Onderdelen die je zelf hebt toegevoegd blijven staan.':'Onderdelen die je zelf toevoegt komen na het dagrapport.'),bar(start),message));
 }
 function refresh(item){const x=SECTIONS.find(q=>q.key===item.day);if(!x)throw new Error('Dit onderdeel bestaat niet meer.');const {items,skipped}=make({racing:item.dayRacing,groups:[x.group]}),next=items.find(i=>i.day===item.day);if(!next)throw new Error(skipped[0]||'Geen gegevens voor dit onderdeel.');return next;}
 return {dialog,make,refresh,place,SECTIONS,GROUPS};
})();
