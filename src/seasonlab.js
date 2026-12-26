'use strict';
/* Season analysis: the graphs of a single day, over every day in the season. */
const SeasonLab=(()=>{
 const VIEWS=[['overview','Overzicht'],['perf','Snelheid & VMG'],['pivot','Vergelijken'],['polar','Polar'],['targets','Targets'],['xy','XY & correlaties'],['report','Regattarapport']],NAME={Upwind:'Aan de wind',Downwind:'Voor de wind',Reaching:'Halve en ruime wind'},L={Port:'BB',Stbd:'SB'};
 const state=A.slab={view:'overview',filter:{steady:true},polar:'day',perf:{mode:'Upwind',by:'Tack'},pivot:null,xy:{x:'abs_heel',y:'VMG%',mode:'Upwind',by:'Tack'},pol:{hide:{}}};
 const help=t=>h('p',{class:'muted'},t),redraw=()=>show('season'),uniq=a=>[...new Set(a)].sort();
 const activeDays=()=>A.S.days.filter(d=>!A.sOff.has(d.id));
 function open(view){state.view=view;show('season');}
 /* Every polar the user could mean: the open session's, each boat's, and the ones stored with the days. */
 function polars(){
  const out=[],seen=new Set(),add=(name,rows)=>{if(!rows?.length)return;const key=SL.polarKey(rows);if(seen.has(key))return;seen.add(key);out.push({id:String(out.length),name:out.some(o=>o.name===name)?name+' ('+(out.length+1)+')':name,rows,key});};
  if(A.polar&&!A.demo)add(A.files.polar||'Polar van deze sessie',A.polar.rows);
  for(const b of WF.library?.boats||[])add(b.polarName||'Polar '+b.name,b.polar?.rows);
  for(const d of A.S.days)add(d.polar||'Polar '+d.date,d.recipe?.polarRows);
  return out;
 }
 function selection(){
  const boats=uniq(A.SP.map(p=>p.boat||'Boat')),f=state.filter,own=WF.session?.profile?.name;
  // Two boats in one trend say nothing about either; start with the boat that is open.
  if(f.boat===undefined||(f.boat&&!boats.includes(f.boat)))f.boat=boats.length<2?'':boats.includes(own)?own:boats.at(-1);
  for(const [k,values]of [['sails',A.SP.map(p=>p.sails)],['from',A.SP.map(p=>p.day)],['to',A.SP.map(p=>p.day)]])if(f[k]&&!values.includes(f[k]))f[k]='';
  const choices=polars(),chosen=choices.find(p=>p.key===state.polar);if(!chosen)state.polar='day';
  const model=chosen&&SL.makePolar(chosen.rows,'file'),pool=model?SL.retarget(A.SP,model):A.SP,ps=SL.seasonSelect(pool,f);
  return {boats,choices,chosen,model,ps,total:SL.seasonSelect(pool,{...f,steady:false}).length,days:activeDays().filter(d=>ps.some(p=>p.sessionId===d.id))};
 }
 /* The shared graph code reads its phases from the season pool; hand it exactly this selection and put everything back. */
 function scoped(ps,run){
  const saved={scope:A.scope,SP:A.SP,filt:A.filt,ml:A.ml};
  try{A.scope='season';A.SP=ps;A.filt={sails:'',leg:'',tack:'',day:''};return run();}finally{Object.assign(A,saved);}
 }
 function filters(sel0){
  const f=state.filter,all=A.SP.filter(p=>!f.boat||(p.boat||'Boat')===f.boat),days=uniq(all.map(p=>p.day)),set=(k,v)=>{f[k]=v;redraw();};
  const pick=(k,label,values,text,names)=>{const s=sel('season-'+k,['',...values],f[k]||'',v=>set(k,v));s.options[0].textContent=text;if(names)[...s.options].slice(1).forEach((o,i)=>o.textContent=names[i]);if(f[k])s.classList.add('in-use');return field(label,s);};
  const num=(k,label)=>field(label,h('input',{type:'number',id:'season-'+k,min:0,step:1,style:'width:62px',value:f[k]??'',class:f[k]!=null?'in-use':'',onchange:e=>set(k,e.target.value===''||!fin(+e.target.value)?null:+e.target.value)}));
  const race=sel('season-race',['','race'],f.race?'race':'',v=>set('race',!!v));race.options[0].textContent='Alles';race.options[1].textContent='Alleen races';if(f.race)race.classList.add('in-use');
  const polar=sel('season-polar',['day',...sel0.choices.map(p=>p.id)],sel0.chosen?.id||'day',v=>{state.polar=sel0.choices.find(p=>p.id===v)?.key||'day';redraw();});polar.options[0].textContent='Zoals per dag opgeslagen';sel0.choices.forEach((p,i)=>polar.options[i+1].textContent=p.name);if(sel0.chosen)polar.classList.add('in-use');
  return h('div',{class:'analysis-strip season-strip noprint',role:'group','aria-label':'Seizoensfilters'},
   sel0.boats.length>1&&pick('boat','Boot',sel0.boats,'Alle'),pick('from','Van',days,'Begin'),pick('to','T/m',days,'Einde'),field('Tijd',race),
   pick('sails','Zeil',uniq(all.map(p=>p.sails)),'Alle'),pick('tack','Boeg',['Port','Stbd'],'Alle',['BB','SB']),num('twsMin','TWS van'),num('twsMax','tot'),field('Polar',polar),
   field('Alleen stabiel',h('input',{type:'checkbox',id:'season-steady',checked:f.steady,onchange:e=>set('steady',e.target.checked)})),
   h('button',{type:'button',onclick:()=>{state.filter={steady:true};redraw();}},'Filters wissen'));
 }
 function csv(ps){
  const keys=['TWS','TWA','TWD','BSP','BSPpol%','BSP_trg%','VMG','VMG%','ΔBSP','ΔTWA','ΔVMG','ΔVMG%','Heel','Rudder','AWA','AWS','SOG','Forestay','Mast_Base'].filter(k=>ps.some(p=>fin(p.v[k])));
  dl('seizoen-fases.csv',[csvRow(['Dag','Tijd','Boot','Koers','Boeg','Zeilen','Rak','Duur_s',...keys])].concat(ps.map(p=>csvRow([p.day,new Date(p.t+(p.off||0)*36e5).toISOString().slice(11,19),p.boat||'',p.mode,p.tack,p.sails,p.raceLeg,p.dur,...keys.map(k=>fin(p.v[k])?+p.v[k].toFixed(3):'')]))).join('\r\n'));
 }
 function perf(c,s){
  const st=state.perf,mode=st.mode,bys=['Tack','Sails','Day','TWS bin'],box=h('div'),ps=phases(mode);
  const modeSel=sel('season-mode',Object.keys(NAME),mode,v=>{st.mode=v;redraw();});[...modeSel.options].forEach(o=>o.textContent=NAME[o.value]);
  const by=sel('season-by',bys,st.by,v=>{st.by=v;redraw();});[...by.options].forEach((o,i)=>o.textContent=['Boeg','Zeilen','Dag','Windsterkte'][i]);
  c.append(Link.lab('Snelheid en VMG ten opzichte van target',[[field('Koers',modeSel),field('Kleur op',by)],trendControls(redraw)],box));
  if(ps.length<3||!ps.some(p=>fin(p.v['ΔVMG%'])))box.append(help(ps.length<3?'Te weinig fases op deze koers binnen de filters.':'Deze dagen hebben geen targets. Kies boven een polar.'));
  else{
   const ci=catInfo(st.by);box.append(legend(ci.all.filter(k=>ps.some(p=>ci.key(p)===k)).map(k=>[ci.col(k),L[k]||(k==='Other'?'Overig':k),k==='Stbd'?'tri':k==='Port'?'dot':'']).concat(st.by==='Tack'?[]:[[css('--muted'),'BB','dot'],[css('--muted'),'SB','tri']])));
   if(mode==='Reaching')blkXY(box,{ps,x:'absTWA',y:'BSPpol%',xl:'|TWA| (°)',yl:'BSP/polar',by:st.by,zero:100,h:Link.height(340,1,130),ysuf:'%',names:L});
   else{const grid=h('div',{class:'perf-grid'});box.append(grid);for(const [y,notes,ysuf]of [['ΔBSP',['Sneller','Langzamer'],''],['ΔTWA',['Lager','Hoger'],'°'],['ΔVMG',['Beter','Slechter'],''],['ΔVMG%',['Beter','Slechter'],'%']])blkXY(grid,{ps,x:'TWS',y,by:st.by,zero:0,notes,h:Link.height(190,2,130),ysuf,names:L,xl:/VMG/.test(y)?'TWS (kn)':''});}
   box.append(help('Elke stip is een fase. '+(mode==='Reaching'?'100% is polarsnelheid.':'De nullijn is de target.')));
  }
  perDay(c,s,ps,mode);
 }
 function perDay(c,s,ps,mode){
  const key=mode==='Reaching'?'BSPpol%':'VMG%',rows=[],col=scale('VMG%',[]),dcol=scale('ΔTWD',[6]);
  const avg=(q,k)=>SL.mean(q.map(p=>p.v[k]).filter(fin));
  for(const d of s.days){
   const q=ps.filter(p=>p.sessionId===d.id);if(!q.length)continue;const bb=q.filter(p=>p.tack==='Port'),sb=q.filter(p=>p.tack==='Stbd'),pct=v=>({t:f1(v),s:heat(v,col)}),a=avg(bb,key),b=avg(sb,key);
   const row=[{t:d.date,c:'b'},d.desc||'',q.length,f1(avg(q,'TWS')),pct(avg(q,key)),...(mode==='Reaching'?[]:[f1(avg(q,'ΔBSP'),2),f1(avg(q,'ΔTWA'))]),pct(a),pct(b),{t:f1(a-b),s:heat(a-b,dcol)},bb.length+' / '+sb.length];
   row._attrs={class:'click',title:'Alleen deze dag tonen',onclick:()=>{Object.assign(state.filter,{from:d.date,to:d.date});redraw();}};rows.push(row);
  }
  c.append(card('Per dag · '+NAME[mode].toLowerCase(),rows.length?table(['Dag','Omschrijving','Fases','TWS',mode==='Reaching'?'BSP/polar %':'VMG%',...(mode==='Reaching'?[]:['ΔBSP','ΔTWA']),'BB %','SB %','BB − SB','Fases BB / SB'],rows,'num'):help('Geen fases.'),
   help('Klik op een dag om alleen die te tonen. Blijft het verschil tussen BB en SB dag na dag hetzelfde, controleer dan eerst de kalibratie.')));
 }
 function polar(c,s){
  const rows=s.model?s.model.rows:SL.learnPolar(s.ps,.7),st=state.pol,cv=h('canvas'),leg=h('div',{class:'legend noprint'}),hideAll=v=>{rows.forEach(r=>st.hide[r.tws]=v);draw();};
  if(!rows.length){c.append(card('Polar en gevaren fases',help('Te weinig fases voor een curve. Kies boven een polar of verruim de filters.')));return;}
  c.append(Link.lab('Polar en gevaren fases',[[h('button',{type:'button',onclick:()=>hideAll(false)},'Alles tonen'),h('button',{type:'button',onclick:()=>hideAll(true)},'Alles verbergen'),h('button',{type:'button',class:'primary',onclick:()=>open('targets')},'Targetvoorstel bekijken')],
   help((s.chosen?s.chosen.name:'Curves geschat uit de fases zelf. Kies boven een polar om daarmee te vergelijken')+'. Cirkel is BB, driehoek is SB, vierkant is target. Klik op een windsnelheid om die te tonen of te verbergen.')],leg,h('div',{},cv)));
  // Start with the wind speeds that were sailed; the rest of the polar is one click away.
  const near=w=>rows.reduce((b,r)=>Math.abs(r.tws-w)<Math.abs(b-w)?r.tws:b,rows[0].tws),sailed=new Set(s.ps.map(p=>near(p.v.TWS)));
  for(const r of rows)st.hide[r.tws]??=!sailed.has(r.tws);
  function draw(){const r=drawPolar(cv,{hide:st.hide,rows,ps:s.ps,h:Link.height(640,1,124)});Link.refresh(cv);leg.replaceChildren(...r.tw.map(w=>h('button',{type:'button',class:'lg'+(st.hide[w]?' off':''),'aria-pressed':String(!st.hide[w]),onclick:()=>{st.hide[w]=!st.hide[w];draw();}},h('i',{style:'background:'+r.col(w)}),'TWS '+w)));}
  draw();
 }

 /* ---- targets: what this boat sails, set against the polar it started with ---- */
 const LEVEL={good:['Sterk','ok'],fair:['Redelijk',''],thin:['Dun','low'],none:['Geen data','muted']};
 function basePolar(s){
  if(s.chosen)return {name:s.chosen.name,rows:s.chosen.rows};
  const b=WF.library.boats.find(b=>b.name===(state.filter.boat||s.boats[0]));if(b?.polar)return {name:b.polarName||'Bootpolar',rows:b.polar.rows};
  const d=s.days.filter(d=>d.recipe?.polarRows?.length).at(-1);return d?{name:d.polar||'Polar '+d.date,rows:d.recipe.polarRows}:null;
 }
 function targets(c,s){
  const base=basePolar(s);
  if(!base){c.append(card('Targetvoorstel',help('Er is nog geen polar om mee te beginnen. Een ORC-polar is genoeg: voeg die toe bij je boot, dan zie je hier wat jullie echt varen.'),bar(h('button',{type:'button',class:'primary',onclick:()=>show('boat')},'Naar de boot'))));return;}
  if(s.boats.length>1&&!state.filter.boat){c.append(card('Targetvoorstel',help('Kies eerst één boot bij Boot. Targets van verschillende boten horen niet in één tabel.')));return;}
  const P=SL.makePolar(base.rows,'file'),rows=SL.targetAdvice(s.ps,P),boatName=state.filter.boat||s.boats[0],owner=WF.library.boats.find(b=>b.name===boatName);
  const key=SL.polarKey(base.rows)+'|'+JSON.stringify(state.filter)+'|'+s.ps.length+'|'+s.days.map(d=>d.id).join();
  if(state.tg?.key!==key)state.tg={key,rows:{}};
  const id=r=>r.mode+r.tws,edits=state.tg.rows,vmg=(a,b)=>Math.abs(b*Math.cos(a*Math.PI/180)),r1=(v,d)=>+v.toFixed(d);
  // Take over what several days agree on; a single day is shown but waits for a decision.
  const pickOf=r=>edits[id(r)]??={use:(r.level==='good'||r.level==='fair')&&(Math.abs(r.gain)>=.5||Math.abs(r.twa-r.now.twa)>=.5),twa:r1(r.twa,1),bsp:r1(r.bsp,2)};
  const sailed=rows.filter(r=>r.days),days=new Set(sailed.flatMap(r=>r.points.map(p=>p.day))).size;
  if(!sailed.length){c.append(card('Targetvoorstel',help('Nog te weinig stabiele fases aan of voor de wind. Per windsterkte zijn minstens drie rustige stukken op dezelfde boeg op één dag nodig.')));return;}
  const count=h('strong'),err=h('p',{class:'range-error',role:'alert'}),picks=()=>rows.filter(r=>r.days&&pickOf(r).use).map(r=>({mode:r.mode,tws:r.tws,twa:pickOf(r).twa,bsp:pickOf(r).bsp}));
  const make=()=>SL.applyTargets(base.rows,picks()),stamp=()=>new Date().toISOString().slice(0,10),fileName=()=>'targets-'+boatName.replace(/[^\w-]+/g,'_')+'-'+stamp()+'.txt';
  const save=h('button',{type:'button',class:'primary',id:'targets-save',onclick:async()=>{
   err.textContent='';save.disabled=true;
   try{
    const next=make(),n=picks().length;
    owner.polarHistory=[...(owner.polarHistory||[]),...(owner.polar?[{name:owner.polarName||'Bootpolar',rows:SL.copy(owner.polar.rows),until:Date.now()}]:[])].slice(-10);
    owner.polar={rows:next,src:'file'};owner.polarName='Targets '+stamp();owner.revision++;owner.updated=Date.now();
    WF.touch();await WF.persist();state.polar='day';show('season');banner(n+' targets opgeslagen in de polar van '+boatName+'. Nieuwe sessies gebruiken die. De vorige polar kun je bij Boten terugzetten.');
   }catch(e){err.textContent='Opslaan mislukt: '+e.message;save.disabled=false;}
  }},'Opslaan als bootpolar');
  const out=h('button',{type:'button',id:'targets-export',onclick:()=>dl(fileName(),SL.targetPolarText(make()))},'Exporteren voor Expedition');
  const refresh=()=>{const n=picks().length;count.textContent=n+(n===1?' target gekozen':' targets gekozen');save.disabled=!n||!owner;out.disabled=!n;};
  c.append(card('Targetvoorstel',help('Wat jullie zelf halen tegenover '+base.name+', uit '+days+(days===1?' dag':' dagen')+'. Per dag telt het beste derde van de stukken van ongeveer twee minuten. Beide boegen wegen even zwaar, en elke dag met genoeg data ook.'),
   days<3?h('p',{class:'wf-notice'},'Dit is nog weinig data. Met drie of meer dagen in dezelfde wind wordt het voorstel een stuk betrouwbaarder.'):null,
   bar(count,save,out),err));
  const skew=sailed.filter(r=>r.days>=2&&Math.abs(r.tackGap)>=4);
  if(skew.length)c.append(h('p',{class:'wf-notice',id:'targets-skew'},'Bij '+skew.map(r=>NAME[r.mode].toLowerCase()+' '+r.tws+' kn').join(', ')+' verschilt de windhoek tussen BB en SB 4° of meer. Dat wijst op de windkalibratie of op golven. Controleer die voordat je de hoek overneemt.'));
  for(const mode of ['Upwind','Downwind']){
   const all=rows.filter(r=>r.mode===mode),own=all.filter(r=>r.days);if(!own.length)continue;
   const lo=own[0].tws,hi=own.at(-1).tws,shown=all.filter(r=>r.tws>=lo-2&&r.tws<=hi+2),cells=[h('canvas',{'aria-label':'Windhoek per windsterkte'}),h('canvas',{'aria-label':'VMG ten opzichte van de polar per windsterkte'})];
   const dayValue=(r,p,k)=>k==='pct'?p.vmg/r.now.vmg*100:p[k];
   const draw=()=>[['twa','TWA (°)',r=>r.now.twa,r=>pickOf(r).twa,1],['pct','VMG t.o.v. polar (%)',()=>100,r=>vmg(pickOf(r).twa,pickOf(r).bsp)/r.now.vmg*100,1]].forEach(([k,yl,now,next,d],i)=>{
    const ys=shown.flatMap(r=>[now(r),...(r.days?[next(r)]:[]),...r.points.map(p=>dayValue(r,p,k))]),pad=(Math.max(...ys)-Math.min(...ys))*.08||1;
    const g=plot(cells[i],{xr:[shown[0].tws-.5,shown.at(-1).tws+.5],yr:[Math.min(...ys)-pad,Math.max(...ys)+pad],xl:'TWS (kn)',yl,h:230});
    g.line(shown.map(r=>[r.tws,now(r)]),css('--muted'),2);g.line(own.map(r=>[r.tws,next(r)]),css('--s1'),2.5);
    for(const r of own){for(const p of r.points)g.dot(r.tws,dayValue(r,p,k),alpha(css('--s2'),.7),s.days.find(x=>x.id===p.day)?.date+' · '+f1(dayValue(r,p,k),d),null,false,3);g.dot(r.tws,next(r),css('--s1'),'Voorstel '+f1(next(r),d),null,false,5);}
   });
   const stay=mode==='Upwind'&&own.some(r=>fin(r.forestay));
   const line=r=>{
    const e=pickOf(r),change=h('td'),show1=()=>{const v=(vmg(e.twa,e.bsp)/r.now.vmg-1)*100;change.textContent=(v>=0?'+':'')+f1(v,1)+'%';};show1();
    const input=(k,min,max,step,label)=>h('input',{type:'number',min,max,step,value:e[k],'aria-label':label+' '+NAME[mode].toLowerCase()+' '+r.tws+' kn',onchange:ev=>{const v=+ev.target.value;if(ev.target.value===''||!(v>=min&&v<=max)){ev.target.value=e[k];return;}e[k]=v;e.use=true;box.checked=true;show1();draw();refresh();}});
    const box=h('input',{type:'checkbox',checked:e.use?'':null,'aria-label':'Overnemen '+NAME[mode].toLowerCase()+' '+r.tws+' kn',onchange:ev=>{e.use=ev.target.checked;refresh();}});
    const [name,cls]=LEVEL[r.level];
    return h('tr',{},h('td',{},box),h('td',{class:'b'},r.tws),h('td',{},f1(r.now.twa,1)),h('td',{},input('twa',mode==='Upwind'?25:95,mode==='Upwind'?85:180,.5,'TWA')),h('td',{},f1(r.now.bsp,2)),h('td',{},input('bsp',.5,40,.05,'BSP')),change,h('td',{},f1(r.heel,0)),...(stay?[h('td',{},f1(r.forestay,1))]:[]),h('td',{},r.days),h('td',{class:cls,title:r.phases+' fases, spreiding tussen dagen '+(fin(r.sdPct)?f1(r.sdPct,1)+'% VMG en '+f1(r.sdTwa,1)+'°':'onbekend')},name));
   };
   const t=table(['Overnemen','TWS','TWA nu','TWA voorstel','BSP nu','BSP voorstel','VMG','Helling',...(stay?['Forestay']:[]),'Dagen','Zekerheid'],[],'num');t.querySelector('tbody').append(...own.map(line));
   c.append(card(NAME[mode],legend([[css('--muted'),'Polar nu'],[css('--s1'),'Voorstel'],[css('--s2'),'Per dag']]),h('div',{class:'grid2 target-charts'},...cells.map(x=>h('div',{},x))),h('div',{class:'target-table'},t)));draw();
  }
  refresh();
  c.append(card('Hoe lees je dit',help('Sterk: minstens vier dagen die elkaar bevestigen. Redelijk: twee of drie dagen, of dagen die nogal verschillen. Dun: één dag, of dagen die elkaar tegenspreken; die staan standaard uit. Hoe minder dagen, hoe dichter het voorstel bij de huidige polar blijft.'),
   help('Een voorstel laat zien wat jullie halen, niet wat de boot maximaal kan. Als jullie steeds te hoog of te laag varen, ziet de app dat niet. Probeer daarom af en toe bewust een andere hoek en kijk of de VMG beter wordt.'),
   help('De snelheid is door het water. Een fout in de snelheids- of windkalibratie komt dus ook in de targets terecht.')));
 }
 function render(overview){
  const c=pane('season'),empty=!A.SP.length;$('#t-season').classList.toggle('has-report',!empty&&state.view==='report');
  if(!empty&&state.view==='report'){Regatta.render(c);return;}
  if(state.view==='overview'||empty){state.view='overview';overview();return;}
  const s=selection(),linked=LABS.has(state.view),frame=$('#t-season');if(linked)c.before(filters(s));else c.append(filters(s));
  c.append(h('p',{id:'season-count'},h('strong',{},s.ps.length+' van '+s.total+' fases'),' · '+s.days.length+(s.days.length===1?' dag':' dagen')+(state.filter.boat?' · '+state.filter.boat:s.boats.length>1?' · alle boten samen':'')+' ',h('button',{type:'button',class:'mini noprint',disabled:!s.ps.length,onclick:()=>csv(s.ps)},'Fases als CSV')));
  const polarsUsed=SL.dayPolars(s.days);
  if(!s.chosen&&polarsUsed.mixed)c.append(h('p',{class:'wf-notice',id:'season-polar-note'},'Deze dagen zijn met verschillende polars berekend ('+polarsUsed.names.join(', ')+'). Percentages zijn dan niet vergelijkbaar tussen dagen. Kies bij Polar één polar voor alle dagen.'));
  if(s.chosen)c.append(help('Targets, VMG% en BSP/polar zijn voor alle dagen opnieuw berekend met '+s.chosen.name+', uit het gemiddelde van elke fase.'));
  if(!s.ps.length){c.append(card(null,help('Geen fases binnen deze filters.')));return;}
  scoped(s.ps,()=>{
   if(state.view==='perf')perf(c,s);
   else if(state.view==='polar')polar(c,s);
   else if(state.view==='pivot')Pivot.render(c,state.pivot||={...Pivot.fresh(),by:'Day'},redraw);
   else if(state.view==='targets')targets(c,s);
   else xyView(c,state.xy,redraw,{filters:[],title:'XY-grafiek · seizoen',names:L});
   if(state.view==='xy')for(const [id,names]of [['xy-mode',{All:'Alle',Upwind:NAME.Upwind,Downwind:NAME.Downwind,Reaching:NAME.Reaching}],['xy-by',{Tack:'Boeg',Sails:'Zeilen','Race leg':'Rak',Mode:'Koers','TWS bin':'Windsterkte',Day:'Dag'}]])for(const o of $('#'+id).options)o.textContent=names[o.value]||o.textContent;
   if(linked)Link.mount(frame,{phases:s.ps,channels:state.view==='xy'?[state.xy.x,state.xy.y]:state.view==='pivot'?[state.pivot.value]:[]});
  });
 }
 function init(){const overview=R.season;R.season=()=>render(overview);}
 return {VIEWS,state,open,init,selection,polars};
})();
