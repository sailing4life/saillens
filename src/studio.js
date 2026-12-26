'use strict';
/* Preparation workspace, explicit analysis releases and a curated, immutable report. */
const STUDIO=(()=>{
 const prep=[['setup','Gegevens'],['replay','Replay'],['events','Events'],['review','Fases'],['pairreview','Kalibratieparen'],['cal','Kalibratie']];
 const modules=[['analysis','Overzicht'],['daycharts','Tijdgrafieken'],['perf','Snelheid & VMG'],['pivot','Vergelijken'],['xy','XY & correlaties'],['ml','Insights'],['man','Manoeuvres'],['prestart','Prestart'],['dist','Verdelingen'],['wind','Wind'],['summary','Fasetabel'],['polar','Polar'],['sails','Zeilen']];
 const analytical=new Set(modules.map(x=>x[0]));
 const S=()=>WF.session, safe=fn=>async(...a)=>{try{return await fn(...a);}catch(e){banner(e.message,true);}}, button=(text,fn,primary=false,attrs={})=>h('button',{type:'button',class:primary?'primary':'',onclick:fn,...attrs},text), help=t=>h('p',{class:'muted'},t);
 const local=t=>new Date(t+A.cfg.dispOff*36e5).toISOString().slice(0,19), fromLocal=t=>Date.parse(t+'Z')-A.cfg.dispOff*36e5;
 const latest=()=>S()?.analysisVersions?.at(-1), current=()=>!!latest()&&SL.preparationKey(latest().input)===SL.preparationKey(WF.snapshot(false));
 let installing=false;
 function route(tab){if(!S())return tab; if(tab==='analysis'){S().stage='analysis';return tab;}if(analytical.has(tab)){
  if(!current()){if(A.D)setTimeout(()=>openAnalysis(tab),0);return A.tab&&!analytical.has(A.tab)?A.tab:'analysis';}S().stage='analysis';}else if(prep.some(x=>x[0]===tab))S().stage='prepare';return tab;}
 /* Why the numbers cannot be brought up to date without a decision, or null when they can. */
 function blocked(){
  const s=S();
  if(s.calibrationChanged)return {text:'De instrumentinstelling veranderde tijdens deze sessie. Kies één tijdvak met dezelfde instelling.',tab:'setup',action:'Naar Gegevens'};
  if(SL.pendingCalibration(WF.snapshot(false)))return {text:'Er staat een kalibratievoorstel open. Pas het toe of neem de actieve kalibratie over bij Afronden.',tab:'cal',action:'Kalibratie bekijken'};
  if(s.phaseBuild?.generated&&s.phaseBuild.sourceKey!==SL.eventKey(WF.snapshot(false))&&Object.keys(s.reviews).length)
   return {text:'De indeling is gewijzigd nadat je fases hebt beoordeeld. Maak de fases opnieuw om met de juiste tijden te rekenen.',tab:'review',action:'Fases bekijken'};
  return null;
 }
 async function openAnalysis(target='analysis',after=null){
  if(!A.D)return show('setup');
  if(current()){show(target);after?.();return;}
  const why=blocked();
  if(why){
   if(target==='analysis'){show(target);after?.();return;}
   PrepDesk.dialog('Analyse',h('div',{},help(why.text),button(why.action,()=>show(why.tab),true)));return;
  }
  // Nothing for the user to decide: build with the current settings and say what was used.
  const s=S(),old=s.phaseBuild,build=!old?.generated||old.sourceKey!==SL.eventKey(WF.snapshot(false));
  const rules={...SL.phaseDefaults(A.cfg),...(old?.generated?old.rules:null),...s.phaseDraft};
  try{
   if(build)generate(rules,false,true);
   await publish(target);after?.();
   if(build&&target!=='analysis')banner(A.D.phases.length+' fases van '+rules.phaseLen+' s gemaakt. De instellingen wijzig je bij Fases.');
  }catch(error){
   if(target==='analysis'){show(target);after?.();return;}
   PrepDesk.dialog('Analyse',h('div',{},help(error.message),bar(button('Fases bekijken',()=>show('review'),true))));
  }
 }
 const noteBlocked=c=>{const why=blocked();if(why)c.prepend(h('div',{class:'wf-notice bar'},h('span',{},why.text),button(why.action,()=>show(why.tab))));};
 const openView=id=>analytical.has(id)?openAnalysis(id):show(id);
 function chrome(){DeskUI.chrome(prep,modules,openAnalysis);}
 function filteredD(){const D=A.D,f={...(S().analysisFilter||{}),range:S().selections.analysis};const mask=Uint8Array.from({length:D.n},(_,i)=>SL.sampleMatches(D,i,f)&&SL.performanceAllowed({start:iT(i),end:iT(i+1)},S().reviews));const allow=i=>mask[i];const ch={};for(const [k,a]of Object.entries(D.ch))ch[k]=Float64Array.from(a,(v,i)=>allow(i)?v:NaN);const out={...D,ch,_geo:undefined,_geoLogged:undefined,phases:WF.filteredPhases(D.phases),mans:D.mans.filter(m=>allow(m.i))};out.legs=SL.buildLegs(out);out.sum=SL.summary(out);return out;}
 function analysisHeader(c){
  c.querySelectorAll('.wf-selection').forEach(e=>e.remove());
  const s=S(),f=s.analysisFilter||{},r=s.selections.analysis,options=phaseChoices(A.D);
  function apply(next){s.analysisFilter=next;A.view={z:1,x:0,y:0};A.ml={};WF.touch();show(A.tab);}
  const fields=Object.entries(phaseFilterLabels).map(([k,label])=>{
   const values=options[k];
   if(f[k]&&!values.includes(String(f[k])))values.push(String(f[k]));
   const racing=k==='race'&&values.length,value=k==='race'&&f.scope==='racing'?'racing':String(f[k]||'');
   const input=sel('analysis-'+k,['',...(racing?['racing']:[]),...values],value,v=>{const next={...f,[k]:v==='racing'?'':v};if(k==='race'){if(v==='racing')next.scope='racing';else delete next.scope;next.leg='';}if(k==='leg'&&v)next.race='';apply(next);});
   input.options[0].textContent='Alle';if(racing){input.options[1].textContent='Alleen races';values.forEach((v,i)=>input.options[i+2].textContent='Race '+v);}
   if(k==='tack')[...input.options].slice(1).forEach(o=>o.textContent=o.value==='Port'?'BB':o.value==='Stbd'?'SB':o.value);
   if(value)input.classList.add('in-use');
   return field(label,input);
  });
  const time=button(r?tstr(r.start)+' – '+tstr(r.end):'Hele sessie',()=>PrepDesk.dialog('Tijdvak instellen',WF.selectionBar()),false,{class:r?'in-use':'',title:'Kies tijdvak of bewaar als A/B'});
  time.prepend(DeskUI.icon('clock'));
  const wind=(k,label)=>h('input',{type:'number',id:'analysis-'+k,min:0,max:60,step:1,placeholder:label,'aria-label':'TWS '+label,value:f[k]||'',class:f[k]?'in-use':'',onchange:e=>{const v=+e.target.value;apply({...f,[k]:v>0?v:''});}});
  const total=A.D.phases.length,used=WF.filteredPhases(A.D.phases).length,quality=s.phaseBuild?.quality;
  const count=button(used+' van '+total+' fases',()=>{show('review');const box=$('#phase-quality-filters');if(box)box.open=true;},false,{id:'analysis-phase-count',class:quality?'':'in-use',title:'Kwaliteitsfilter: '+qualityText(quality)+'. Klik om te wijzigen.'});
  c.prepend(h('div',{class:'analysis-strip noprint','aria-label':'Analysefilters',role:'group'},
   time,fields,h('span',{class:'field tws-range'},h('span',{},'TWS'),wind('twsMin','van'),wind('twsMax','tot')),count,Sheets.filterButton(),button('Filters wissen',()=>{WF.resetTime();A.filt={sails:'',leg:'',tack:'',day:''};apply({});})));
 }
 async function publish(target='analysis'){const s=WF.snapshot();SL.validatePreparation(s,A.D);const signature=SL.preparationKey(s),versions=S().analysisVersions||(S().analysisVersions=[]),oldStage=S().stage,pushed=!latest()||SL.preparationKey(latest().input)!==signature;
  if(pushed)versions.push({number:(latest()?.number||0)+1,at:Date.now(),signature,input:SL.versionInput(s)});
  S().stage='analysis';WF.touch();try{await WF.persist();}catch(e){if(pushed)versions.pop();S().stage=oldStage;throw e;}if(pushed||!A.S.days.some(d=>d.session===S().id))seasonSync();show(target);
 }
 function phaseChoices(D){
  return {
   race:[...new Set(D.L.race)].filter(Boolean).sort((a,b)=>a-b).map(String),
   leg:D.L.race.some(Boolean)?[...new Set(Array.from(D.L.race,(r,i)=>r?'R'+r+'L'+D.L.leg[i]:''))].filter(Boolean).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})):[],
   sail:[...new Set([...D.L.sailNames,...(D.L.sailSlots||[]).flat()])].filter(Boolean),
   mode:[...SL.MODES], tack:['Port','Stbd']
  };
 }
 const phaseFilterLabels={race:'Race',leg:'Rak',sail:'Zeil',mode:'Koers',tack:'Boeg'};
 const shownFilter=([k,v])=>({scope:'alleen races',twsMin:'TWS vanaf '+v+' kn',twsMax:'TWS tot '+v+' kn'})[k]||(phaseFilterLabels[k]||k)+' '+v;
 function phaseSettings(rules){
  const defaults=SL.phaseDefaults(A.cfg), settings={};
  for(const key of SL.phaseBaseKeys){
   const raw=rules[key] === undefined ? defaults[key] : rules[key];
   const value=raw==null||raw==='' ? NaN : Number(raw);
   if(!Number.isInteger(value) || value<(key==='phaseLen'?2:0))
    throw new Error('Gebruik hele seconden: een faseduur van minstens 2 s en een tussenruimte en manoeuvretijden van minstens 0 s.');
   settings[key]=value;
  }
  const margin=rules.upMargin === undefined ? defaults.upMargin : rules.upMargin;
  if(margin==null||margin===''||!fin(Number(margin))||margin<0||margin>90)
   throw new Error('De upwindmarge moet tussen 0° en 90° liggen.');
  settings.upMargin=Number(margin);
  return settings;
 }
 function phaseResult(rules){
  const settings=phaseSettings(rules),cfg={...A.cfg,...settings};
  const scope=rules.scope ?? (A.cfg.racingOnly?'racing':'all');
  if(!['all','racing','training','selection'].includes(scope))throw new Error('Kies een geldig tijdvak.');
  const r={method:'normalized',...settings,scope};
  if(scope==='selection'){
   const range=S().selections.analysis||rules.range;
   if(!range||!fin(range.start)||!fin(range.end)||range.end<=range.start||range.start>=iT(A.D.i1)||range.end<=iT(A.D.i0))throw new Error('Selecteer eerst een tijdvak binnen de sessie op de kaart of tijdlijn.');
   r.range=SL.copy(range);
  }
  const staged={...WF.snapshot(false),cfg,phaseBuild:{generated:true,rules:r}};
  return {D:WF.process(staged),cfg,rules:r};
 }
 function generate(rules,preview=false,keepSelection=false){
  const {D,cfg,rules:base}=phaseResult(rules);
  if(preview)return D.phases.length;
  const s=S(),build={generated:true,rules:base,ranges:D.phases.map(p=>({start:p.t,end:iT(p.i1)})),diagnostics:D.phaseDiagnostics,at:Date.now()};
  // Regenerating keeps the user's filters, including the choice to have none.
  if(s.phaseBuild?.generated){if(s.phaseBuild.quality)build.quality=SL.copy(s.phaseBuild.quality);}
  else{const quality=startQuality(D);if(Object.keys(quality).length)build.quality=quality;}
  A.cfg=cfg;s.phaseBuild=build;build.sourceKey=SL.eventKey(WF.snapshot(false));s.phaseDraft=SL.copy(base);if(!keepSelection)s.selections.analysis=null;s.reviewPage=0;
  WF.recompute(D);if(keepSelection)return;show('review');
  const used=A.D.phases.filter(WF.phaseMatches).length;
  banner(D.phases.length+' basisfases gemaakt, '+(build.quality?used+' voldoen aan de kwaliteitsfilters en tellen mee in de analyse.':'zonder kwaliteitsfilter.'));
 }
 const startQuality=D=>SL.defaultPhaseQuality(D.phases,S().profile?.phaseQuality||SL.steadyLimits);
 const filterText={minBsp:v=>'BSP ≥ '+v+' kn',sdHdg:v=>'SD HDG ≤ '+v+'°',sdBsp:v=>'SD BSP ≤ '+v+' kn',sdTwa:v=>'SD TWA ≤ '+v+'°',sdTws:v=>'SD TWS ≤ '+v+' kn',
  polMin:v=>'polar ≥ '+v+'%',polMax:v=>'polar ≤ '+v+'%',vmgMin:v=>'VMG ≥ '+v+'%',vmgMax:v=>'VMG ≤ '+v+'%',race:v=>'race '+v,sail:v=>v,mode:v=>v,tack:v=>v==='Port'?'BB':'SB'};
 function qualityText(quality){return Object.entries(quality||{}).filter(([k])=>filterText[k]).map(([k,v])=>filterText[k](v)).join(' · ')||'geen kwaliteitsfilter';}
 function setPhaseQuality(filters){
  const s=S(),build=s.phaseBuild;
  if(!build?.generated)throw new Error('Maak eerst de basisfases.');
  const quality={};
  for(const key of ['race','sail','mode','tack']){
   if(filters[key])quality[key]=String(filters[key]);
  }
  for(const key of ['sdHdg','sdBsp','sdTwa','sdTws','minBsp','polMin','polMax','vmgMin','vmgMax']){
   const raw=filters[key];
   if(raw==null||raw==='')continue;
   const value=Number(raw);
   if(!fin(value)||((key.startsWith('sd')||key==='minBsp')&&value<0))
    throw new Error('Geef een geldig getal op. Een spreiding of minimumsnelheid moet nul of hoger zijn.');
   quality[key]=value;
  }
  for(const [low,high,label] of [['polMin','polMax','Polar-BSP'],['vmgMin','vmgMax','VMG']]){
   if(quality[low]>quality[high])throw new Error(label+': het minimum mag niet hoger zijn dan het maximum.');
  }
  if(Object.keys(quality).length)build.quality=quality;
  else delete build.quality;
  s.reviewPage=0;A.ml={};WF.touch();show('review');
 }
 const reasonLabels={
  scope:'Buiten het tijdvak of op de motor',missing:'Ontbrekende of ongeldige metingen',speed:'BSP onder minimum',manoeuvre:'Afstand tot manoeuvre',
  sail:'Zeilwissel',boundary:'Overgang binnen het venster',stabilityBsp:'Spreiding BSP',stabilityTwa:'Spreiding TWA',
  stabilityTws:'Spreiding TWS',stabilityHdg:'Spreiding HDG',polar:'Buiten polargrenzen',angle:'Onder minimale windhoek'
 };
 const rankedReasons=counts=>Object.entries(counts).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1])
  .map(([key,n])=>[reasonLabels[key]||({masked:'Selectie, data of manoeuvre',stability:'Spreiding',target:'Polar- of hoekgrens'})[key]||key,n]);
 function phaseReport(D,diagnostics){
  const phases=D.phases,seconds=phases.reduce((sum,p)=>sum+p.i1-p.i,0);
  const report=h('div',{class:'phase-report'},h('p',{},h('strong',{},phases.length+' fases'),' · '+dur(seconds)+' in fases'));
  const modes=[...new Set([...SL.MODES,...phases.map(p=>p.mode)])];
  const byMode=modes.map(mode=>{
   const group=phases.filter(p=>p.mode===mode);
   return [mode,group.filter(p=>p.tack==='Port').length,group.filter(p=>p.tack==='Stbd').length,group.length];
  });
  const details=h('details',{},h('summary',{},'Fases per vaarmodus'),table(['Vaarmodus','BB','SB','Totaal'],byMode));
  report.append(details);
  if(diagnostics){
   const counts=diagnostics.reasons||{masked:diagnostics.masked,stability:diagnostics.stability,target:diagnostics.target};
   const reasons=rankedReasons(counts);
   if(reasons.length)details.append(table(['Waarom een venster afviel','Kandidaatstarts'],reasons),
    help('Per start telt de eerste afwijsreden. Kandidaatvensters kunnen overlappen.'));
  }
  return report;
 }
 function qualityControls(D,s){
  const applied=s.phaseBuild?.quality||{}, draft={...applied}, choices=phaseChoices(D);
  for(const [key,property] of [['mode','mode'],['tack','tack']]){
   choices[key]=[...new Set([...choices[key],...D.phases.map(p=>p[property]).filter(Boolean)])];
  }
  const active=Object.values(applied).filter(v=>v!=null&&v!=='').length;
  const feedback=h('p',{id:'phase-quality-preview',class:'muted','aria-live':'polite'});
  function preview(){
   const n=D.phases.filter(p=>SL.phaseMatchesQuality(p,draft)).length;
   feedback.textContent=n+' van '+D.phases.length+' fases voldoen aan deze filters.';
  }
  function update(k,value){
   if(value===''||value==null)delete draft[k];
   else draft[k]=value;
   preview();
  }
  function numeric(k,label){
   return field(label,h('input',{id:'phase-quality-'+k,type:'number',min:k.startsWith('vmg')?null:0,step:'any',placeholder:'Geen grens',value:applied[k]??'',
    oninput:e=>update(k,e.target.value===''?null:e.target.valueAsNumber)}));
  }
  function category(k){
   const value=String(applied[k]||''),extra=value&&!choices[k].includes(value);
   const select=sel('phase-quality-'+k,['',...choices[k],...(extra?[value]:[])],value,v=>update(k,v));
   select.options[0].textContent='Alle';
   if(extra)select.selectedOptions[0].textContent=value+' (niet in log)';
   return field(phaseFilterLabels[k],select);
  }
  const numericFields=[
   ['sdHdg','Max. SD heading (°)'],['sdBsp','Max. SD BSP (kn)'],['sdTwa','Max. SD TWA (°)'],['sdTws','Max. SD TWS (kn)'],
   ['polMin','Min. BSP/polar (%)'],['polMax','Max. BSP/polar (%)'],
   ['vmgMin','Min. VMG%'],['vmgMax','Max. VMG%'],['minBsp','Min. gem. BSP (kn)']
  ];
  const form=h('form',{class:'phase-quality-form',onsubmit:e=>{
   e.preventDefault();
   try{setPhaseQuality(draft);}catch(err){feedback.textContent=err.message;}
  }},help('SD is de standaardafwijking binnen één fase. Laat een veld leeg om alle waarden toe te laten.'),
   h('div',{class:'form'},numericFields.map(([k,label])=>numeric(k,label)),Object.keys(phaseFilterLabels).map(category)),
   help('Elk actief meetfilter vereist data voor minstens 95% van de fase. VMG% vergelijkt aan en voor de wind de VMG met de target-VMG. Op een reach gebruikt het BSP ten opzichte van de polar.'),
   feedback,bar(h('button',{type:'submit',class:'primary'},'Filters toepassen'),button('Standaardfilters',()=>setPhaseQuality(startQuality(D)),false,{title:'Alleen stabiel zeilen, met de grenzen van deze boot'}),button('Filters wissen',()=>setPhaseQuality({})),
    button('Bewaar als bootstandaard',()=>{const b=WF.library.boats.find(x=>x.id===s.boatId);b.phaseQuality=SL.copy(s.phaseBuild.quality||{});b.revision++;WF.touch();feedback.textContent='Nieuwe sessies van deze boot starten met: '+qualityText(b.phaseQuality)+'.';},false,{title:'Bewaart de toegepaste filters voor nieuwe sessies'})));
  preview();
  const used=D.phases.filter(WF.phaseMatches).length;
  return h('div',{},h('p',{id:'phase-used',class:active?'':'wf-notice'},h('strong',{},used+' van '+D.phases.length+' fases tellen mee'),' · '+qualityText(applied)),
   h('details',{id:'phase-quality-filters',class:'phase-quality'},h('summary',{},'Kwaliteitsfilters'+(active?' · '+active+' actief':'')),form));
 }
 function phaseControls(){
  const s=S(),c=$('#t-review');if(!A.D)return;
  const rules=s.phaseDraft={...SL.phaseDefaults(A.cfg),scope:A.cfg.racingOnly?'racing':'all',...SL.copy(s.phaseDraft||s.phaseBuild?.rules||{})};
  const feedback=h('div',{role:'status','aria-live':'polite',id:'phase-preview'});
  const selectedRange=h('span',{class:'muted'}),limits=help('');
  function updateHints(){
   const range=s.selections.analysis||rules.range;
   selectedRange.hidden=rules.scope!=='selection';
   selectedRange.textContent=range?dstr(range.start)+' – '+dstr(range.end):'Trek een tijdvak in de tijdgrafiek.';
   limits.textContent='De aandewindse doelhoek komt uit de polar of het log. Bij een ontbrekende doelhoek gebruikt SailLens 45°.'+
    (fin(rules.upMargin)&&rules.upMargin>=0&&rules.upMargin<=90?' Met deze marge ligt de grens dan bij '+Math.min(90,45+rules.upMargin).toLocaleString('nl-NL')+'° absolute TWA.':'');
  }
  function update(k,v){rules[k]=v;feedback.replaceChildren();updateHints();WF.touch();}
  const num=(k,label,step=1)=>field(label,h('input',{id:'phase-'+k,type:'number',min:k==='phaseLen'?2:0,step,value:rules[k],oninput:e=>update(k,e.target.value===''?null:e.target.valueAsNumber)}));
  const scope=sel('phase-scope',['all','racing','training','selection'],rules.scope,v=>update('scope',v));
  [...scope.options].forEach((o,i)=>o.textContent=['Hele sessie','Alleen tijdens races','Alleen tijdens training','Geselecteerd tijdvak'][i]);
  updateHints();
  const attempt=fn=>()=>{try{fn();}catch(e){feedback.textContent=e.message;}};
  const body=card(null,help('Maak vensters van gelijke duur. Kies daarna in de fasetabel welke fases aan je kwaliteitseisen voldoen.'),
   bar(field('Tijdvak',scope),selectedRange),
   h('div',{class:'form'},num('phaseLen','Faseduur (s)'),num('phaseGap','Tijd tussen fases (s)'),num('manBefore','Vrij vóór manoeuvre (s)'),num('manAfter','Vrij na manoeuvre (s)')),
   h('details',{},h('summary',{},'Indeling upwind en reaching'),num('upMargin','Marge boven aandewindse doelhoek (°)',.5),limits),
   bar(button('Bekijk aantal',attempt(()=>{const {D}=phaseResult(rules);feedback.replaceChildren(phaseReport(D,D.phaseDiagnostics));})),
    button('Maak fases',attempt(()=>generate(rules)),true),
    button('Criteria bewaren bij boot',attempt(()=>{const b=WF.library.boats.find(x=>x.id===s.boatId);b.cfg={...b.cfg,...phaseSettings(rules),racingOnly:rules.scope==='racing'};b.revision++;WF.touch();banner('Basisinstellingen bewaard bij deze boot.');}))),feedback);
  const toolbar=c.querySelector('.desk-side > .bar');
  toolbar.append(button('Fases maken',()=>PrepDesk.dialog('Fases maken',body),true));
  if(s.phaseBuild?.generated||A.D.phases.length){
   const report=phaseReport(A.D,s.phaseBuild?.diagnostics);
   toolbar.after(report,s.phaseBuild?.generated?qualityControls(A.D,s):help('Kies Fases maken om kwaliteitsfilters op deze sessie toe te passen.'));
   if(s.phaseBuild?.generated&&s.phaseBuild.sourceKey!==SL.eventKey(WF.snapshot(false)))toolbar.after(help('Events of broninstellingen gewijzigd. Maak de fases opnieuw.'));
  }
 }
 function pairs(){const c=pane('pairreview'),s=S(),D=A.D;if(!D)return;const type=s.pairType||'Alle';
  const list=D.mans.filter(m=>(type==='Alle'||m.type===type)&&(!s.pairRaceOnly||D.L.race[m.i]>0));
  function filters(toolbar){
    const refresh=()=>{s.selections.analysis=null;WF.touch();show('pairreview');};
    toolbar.append(field('Type',sel('pair-type',['Alle','Tack','Gybe'],type,v=>{s.pairType=v;refresh();})),
      h('label',{},h('input',{type:'checkbox',id:'pair-racing',checked:!!s.pairRaceOnly,onchange:e=>{s.pairRaceOnly=e.target.checked;refresh();}}),' Alleen tijdens races'));
  }
  if(!list.length){const {side,toolbar}=PrepDesk.mount(c,'Manoeuvres');filters(toolbar);side.append(help(s.pairRaceOnly?'Geen manoeuvres in deze selectie tussen een startschot en finish. Controleer de race-events of zet het filter uit.':'Geen manoeuvres van dit type gevonden.'),button('Naar events',()=>show('events')),button('Verder naar kalibratie',()=>show('cal')));return;}
  let idx=list.findIndex(m=>SL.pairKey(D,m)===s.activePairKey);if(idx<0){idx=0;A.cur=list[0].i;s.viewport=[Math.max(D.i0,list[0].i-150),Math.min(D.i1,list[0].i+150)];}const m=list[idx],key=SL.pairKey(D,m);const pair=WF.pairForReview(D,m);s.activePairKey=key;const check=SL.inspectPair(D,pair,s.phaseBuild?.rules||D.cfg);
  const go=n=>{
    const next=list[Math.max(0,Math.min(list.length-1,n))];
    s.activePairKey=SL.pairKey(D,next);s.deskMap={...s.deskMap,z:1,x:0,y:0};A.cur=next.i;
    s.viewport=null;s.selections.analysis=null;show('pairreview');
  };
  if(!s.viewport||s.viewportPairKey!==key){
    const t=(v)=>Math.round((v-D.raw.t0)/1000);
    s.viewport=s.pairCloseup?[Math.max(D.i0,m.i-30),Math.min(D.i1,m.i+31)]:
      [Math.max(D.i0,Math.min(m.i-100,t(pair.before.start)-10)),Math.min(D.i1,Math.max(m.i+101,t(pair.after.end)+10))];
    s.viewportPairKey=key;A.cur=m.i;
  }
  const race=D.L.race[m.i],label=m.type+' '+(idx+1)+' / '+list.length+' · '+tstr(iT(m.i))+(race?' · R'+race:'');
  const {side,toolbar}=PrepDesk.mount(c,label,{pair});
  filters(toolbar);
  const reason=h('input',{id:'pair-reason',value:pair.reason||'',placeholder:'Optioneel, bijvoorbeeld windshift'});
  const last=idx===list.length-1;
  const decide=approved=>{
    const previous=Object.fromEntries(['approved','rejected','validation','reason','reviewedAt'].map(k=>[k,pair[k]]));
    Object.assign(pair,{approved,rejected:!approved,validation:false,reason:reason.value.trim(),reviewedAt:Date.now()});
    s.lastPairDecision={key,previous};WF.touch();go(last?idx:idx+1);
  };
  const verdict=q=>q?.validation?'Controlepaar':q?.approved?'Goedgekeurd':q?.rejected||q?.reason?'Afgewezen'+(q.reason?' · '+q.reason:''):'Te beoordelen';
  const undo=()=>{const prev=s.lastPairDecision;Object.assign(s.manoeuvrePairs[prev.key],prev.previous);s.activePairKey=prev.key;delete s.lastPairDecision;const index=list.findIndex(x=>SL.pairKey(D,x)===prev.key);WF.touch();if(index>=0)go(index);else show('pairreview');};
  side.append(bar(button(last?'Goedkeuren':'Goedkeuren & volgende',()=>decide(true),true),button(last?'Afwijzen':'Afwijzen & volgende',()=>decide(false)),button('Besluit herstellen',undo,false,{disabled:!s.lastPairDecision})));
  side.append(card(null,bar(button('Vorige manoeuvre',()=>go(idx-1),false,{disabled:idx===0}),button('Volgende manoeuvre',()=>go(idx+1),false,{disabled:idx===list.length-1}),button(s.pairCloseup?'Beide vensters':'Draaipunt ±30 s',()=>{s.pairCloseup=!s.pairCloseup;go(idx);}),h('b',{},verdict(pair))),help('Blauw is vóór de manoeuvre, groen is erna. Sleep een vensterrand om de selectie bij te stellen.')));
  const vmg=h('input',{type:'checkbox',id:'pair-vmg',checked:pair.vmgToVmg!==false,
    onchange:e=>{pair.vmgToVmg=e.target.checked;WF.touch();}});
  side.append(h('label',{},vmg,' VMG vóór en na de manoeuvre'),help('Vink uit bij een tactische in- of uitvaart. Een goedgekeurd paar telt dan alleen voor de TWD-sprong in de windkalibratie.'));
  const extended=h('details',{},h('summary',{},'Controlepaar en brondata'));RaceTools.review(extended,pair,check,true);const form=h('div',{class:'form'}),inputs={};for(const side of ['before','after'])for(const edge of ['start','end']){const id='pair-'+side+'-'+edge;inputs[id]=h('input',{id,type:'datetime-local',step:1,value:local(pair[side][edge])});form.append(field((side==='before'?'Vóór':'Na')+' · '+(edge==='start'?'begin':'einde'),inputs[id]));}
  const update=()=>{const next={...pair,before:{start:fromLocal(inputs['pair-before-start'].value),end:fromLocal(inputs['pair-before-end'].value)},after:{start:fromLocal(inputs['pair-after-start'].value),end:fromLocal(inputs['pair-after-end'].value)},approved:false,validation:false};if(!SL.windowPhase(D,next.before)||!SL.windowPhase(D,next.after))throw new Error('Kies twee geldige vensters van minimaal 5 seconden binnen het log.');s.manoeuvrePairs[key]=next;WF.touch();show('pairreview');};
  const setRange=side=>{if(!s.selections.analysis)throw new Error('Maak eerst een tijdselectie.');pair[side]=SL.copy(s.selections.analysis);pair.approved=false;pair.validation=false;WF.touch();show('pairreview');};
  side.append(card('Kalibratievensters',h('details',{},h('summary',{},'Tijden precies instellen'),form,bar(button('Vensters bijwerken',safe(update),true),button('Selectie als vóór',safe(()=>setRange('before'))),button('Selectie als na',safe(()=>setRange('after'))))),
   !check.valid&&help(check.usable?'Je kunt dit paar ondanks de waarschuwing goedkeuren voor kalibratie.':'Je beoordeling blijft bewaard. Voor kalibratie moeten de vensters aan de onderstaande voorwaarden voldoen.'),check.valid?help('Beide vensters voldoen aan de ingestelde stabiliteit en datadekking. Controleer ook visueel of de omstandigheden vergelijkbaar zijn.'):h('ul',{class:'wf-notice'},check.errors.map(t=>h('li',{},t))),field('Reden / notitie',reason),button('Opnieuw beoordelen',()=>{Object.assign(pair,{approved:false,validation:false,rejected:false,reason:''});delete pair.reviewedAt;delete s.lastPairDecision;WF.touch();show('pairreview');},false,{disabled:!pair.approved&&!pair.rejected&&!pair.reason})),
   table(['Kanaal','Vóór ± σ','Na ± σ','Δ na − vóór'],['BSP','AWA','TWA','TWD','TWS','HDG','Heel'].filter(k=>D.ch[k]).map(k=>{const a=check.before,b=check.after,v=(a&&b)?((SL.ANG.test(k)||['TWA','AWA'].includes(k))?SL.w180(b.v[k]-a.v[k]):b.v[k]-a.v[k]):NaN;return [k,a?f1(a.v[k],2)+' ± '+f1(a.spread[k],2):'—',b?f1(b.v[k],2)+' ± '+f1(b.spread[k],2):'—',f1(v,2)];})),
   extended,card('Voortgang',help(`${SL.approvedPairs(D,s).length} bruikbare goedgekeurde paren. Overslaan heeft geen invloed op de manoeuvre-performanceanalyse.`),table(['Tijd','Manoeuvre','Beoordeling',''],list.map((x,i)=>{const q=s.manoeuvrePairs[SL.pairKey(D,x)];return [tstr(iT(x.i)),x.type,verdict(q),button('Open manoeuvre',()=>go(i))];}))));
 }
 function daycharts(){
  const c=pane('daycharts'),D=A.D,[lo,hi]=Workbench.extent(D,'BSP',WF.rangeIndices()),vars=varList();
  WF.timePanel(c);
  const channels=S().dayChannels||=['BSP','TWA','TWD'].filter(k=>D.ch[k]);
  channels.forEach((k,j)=>{
    const cv=h('canvas'),choices=vars.includes(k)?vars:[k,...vars];
    const section=card('Tijdreeks · '+k,bar(
      field('Kanaal '+(j+1),sel('day-channel-'+j,choices,k,v=>{channels[j]=v;show('daycharts');})),
      button('Verwijder grafiek',()=>{channels.splice(j,1);show('daycharts');},false,{'aria-label':'Verwijder grafiek '+(j+1)})),cv);
    c.append(section);
    const trace=SL.timeTrace(D,k,lo,hi);
    const p=plot(cv,{xr:[lo,hi],yr:trace.yr,h:200,yl:k,xfmt:i=>tstr(iT(i)),xTickGap:110});
    if(fin(trace.min))p.line(trace.pts,SER(j),1.5);
    else p.note(D.ch[k]?'Geen geldige waarden in dit tijdvak':'Kanaal ontbreekt. Kies een ander kanaal.',true);
  });
  c.append(button('Extra tijdgrafiek',()=>{channels.push(vars.find(v=>!channels.includes(v))||'BSP');show('daycharts');}));
 }
 function distributions(){const c=pane('dist'),s=S(),key=A.D.ch[s.distVariable]?s.distVariable:'BSP',basis=s.distBasis||'seconds';const controls=[field('Variabele',sel('dist-variable',varList(),key,v=>{s.distVariable=v;show('dist');})),field('Basis',sel('dist-basis',['seconds','phases'],basis,v=>{s.distBasis=v;show('dist');})),help(basis==='seconds'?'Alle geldige meetseconden binnen je selectie, inclusief minder goed gevaren stukken.':'Verdeling van de gemiddelden van je fases.')];
  const D=A.D,values=basis==='phases'?WF.filteredPhases(D.phases).map(p=>p.v[key]):Array.from(D.ch[key].subarray(...WF.rangeIndices())),v=values.filter(fin);if(!v.length){c.append(Link.lab('Verdeling · '+key,[controls],help('Geen geldige waarden voor deze selectie.')));return;}const lo=SL.quant(v,0),hi=SL.quant(v,1),width=(hi-lo||1)/20,bins=Array.from({length:20},(_,i)=>({lo:lo+i*width,n:0}));v.forEach(x=>bins[Math.min(19,Math.floor((x-lo)/width))].n++);const cv=h('canvas');c.append(Link.lab('Verdeling · '+key,[controls],h('div',{class:'kpis'},kpi('Waarden',v.length),kpi('Mediaan',f1(SL.median(v),2)),kpi('10–90%',f1(SL.quant(v,.1),2)+' – '+f1(SL.quant(v,.9),2))),cv));const p=plot(cv,{xr:[lo,hi===lo?lo+1:hi],yr:[0,Math.max(...bins.map(b=>b.n))/v.length*100*1.1],h:Link.height(280,1,130,false),xl:key,yl:'% van geldige waarden'});p.c.fillStyle=css('--s1');for(const b of bins)p.c.fillRect(p.X(b.lo),p.Y(b.n/v.length*100),Math.max(1,p.X(b.lo+width)-p.X(b.lo)-2),p.Y(0)-p.Y(b.n/v.length*100));
 }
 /* Phases taken out of the analysis by hand carry this mark, so one click can bring them back. */
 const OUT='Uitgesloten in de grafiek';
 function link(c,id){
  const s=S(),out=Object.values(s.reviews).filter(r=>r.performance===false&&r.reason===OUT),again=()=>{WF.touch();A.ml={};openAnalysis(id);};
  Link.mount(c,{full:id==='summary',phases:id==='summary'?WF.filteredPhases(filteredD().phases):phases(),channels:id==='xy'?[A.xst?.x,A.xst?.y]:id==='pivot'?[A.pvst?.value]:[],excluded:out.length,
   exclude:ps=>{for(const p of ps){const range=SL.objectRange(A.D,p,'phase'),k=SL.reviewKey(range),old=s.reviews[k]||{...range,calibration:false,invalid:false};s.reviews[k]={...old,performance:false,reason:OUT,updated:Date.now()};}Link.state.picked.clear();again();},
   restore:()=>{for(const r of out){r.performance=true;r.reason='';}again();}});
 }
 function prestart(){const c=pane('prestart'),D=A.D,filter=S().analysisFilter||{},range=S().selections.analysis,starts=SL.starts(D).filter(x=>(!filter.race||String(x.race)===filter.race)&&(!range||(iT(x.i)>=range.start&&iT(x.i)<range.end))&&SL.sampleMatches(D,x.i,{...filter,race:''}));c.append(help('De filters bepalen welke startschoten je ziet. De grafiek loopt van vijf minuten voor tot één minuut na het schot.'));if(!starts.length){c.append(help('Geen bruikbare startschoten in deze selectie. Voeg een startschot toe bij Events; minimaal 60 seconden data na het schot zijn nodig.'));return;}
  let index=starts.findIndex(x=>x.i===S().startIndex);if(index<0)index=0;const x=starts[index];c.append(card('Starts',table(['Race','Tijd','BSP bij schot','Target %','Laatste 20 s %','Eerste 30 s %','95% bereikt',''],starts.map(a=>['R'+a.race,tstr(iT(a.i)),f1(a.bsp,2),f1(a.pct),f1(a.pre),f1(a.post),fin(a.t95)?a.t95+' s':'Niet binnen 3 min',button('Analyseer start',()=>{S().startIndex=a.i;show('prestart');})]))));
  RaceTools.startLine(c,D,x);const cv=h('canvas'),lo=Math.max(D.i0,x.i-300),hi=Math.min(D.i1,x.i+60);c.append(card('Race '+x.race+' · bootsnelheid rond het startschot',cv,help('T=0 is het startschot. Zonder gelogde startlijngegevens doen we geen uitspraak over afstand tot de lijn of OCS.')));const vals=Array.from(D.ch.BSP.subarray(lo,hi)).filter(fin),p=plot(cv,{xr:[lo-x.i,hi-x.i],yr:[0,(SL.quant(vals,1)||1)*1.15],h:300,xl:'Seconden ten opzichte van het schot',yl:'BSP kn'});p.line(Array.from({length:hi-lo},(_,j)=>[lo+j-x.i,D.ch.BSP[lo+j]]),css('--s1'));p.c.strokeStyle=css('--s2');p.c.beginPath();p.c.moveTo(p.X(0),p.pt);p.c.lineTo(p.X(0),p.H-p.pb);p.c.stroke();
 }
 /* The linked table fills the screen here; the export carries every channel of a phase. */
 function tables(){const c=pane('summary');c.append(bar(button('Fases exporteren',()=>dl('SailLens-fases.csv',phasesCsv(WF.filteredPhases(A.D.phases))))));}
 const safeColour=/^(rgba?\([\d.,\s%/]+\)|#[0-9a-f]{3,8})$/i;
 /* Charts that stand in a grid on the screen go to the report as that same grid, in one picture. */
 function gridImage(grid){
  const cs=[...grid.querySelectorAll('canvas:not(.over)')],cols=cs.length>1?2:1,w=Math.max(...cs.map(c=>c.width)),hs=[];cs.forEach((c,i)=>{const r=Math.floor(i/cols);hs[r]=Math.max(hs[r]||0,c.height);});
  const out=h('canvas');out.width=w*cols;out.height=hs.reduce((a,b)=>a+b,0);const x=out.getContext('2d');x.fillStyle=css('--surface');x.fillRect(0,0,out.width,out.height);
  cs.forEach((c,i)=>{const r=Math.floor(i/cols);x.drawImage(c,(i%cols)*w,hs.slice(0,r).reduce((a,b)=>a+b,0));});return out.toDataURL('image/png');
 }
 function sectionBlocks(section){const clone=section.cloneNode(true);clone.querySelectorAll('.bar,.noprint,button,input,select,textarea').forEach(n=>n.remove());const originals=[...section.querySelectorAll('canvas:not(.over)')];let canvas=0;const blocks=[];
  for(const n of clone.querySelectorAll('h3,h4,p,table,canvas,.kpi')){if(n.closest('table')&&n.tagName!=='TABLE')continue;if(n.tagName==='CANVAS'){const source=originals[canvas++];const grid=source?.closest('.perf-grid');if(grid){if(grid.querySelector('canvas')===source)blocks.push({type:'image',src:gridImage(grid)});}else if(source)blocks.push({type:'image',src:source.toDataURL('image/png'),...(source.dataset.chart?{chart:JSON.parse(source.dataset.chart)}:{})});}else if(n.tagName==='TABLE'){const rows=[...n.rows],styles=rows.map(r=>[...r.cells].map(c=>{const bg=c.style.backgroundColor;return (safeColour.test(bg)?bg:'')+(c.classList.contains('b')?'|b':'');})),block={type:'table',rows:rows.map(r=>[...r.cells].map(c=>c.textContent))};if(styles.some(r=>r.some(Boolean)))block.styles=styles;if(n.classList.contains('num'))block.num=true;blocks.push(block);}else blocks.push({type:/^H/.test(n.tagName)?'heading':'text',text:n.classList.contains('kpi')?[...n.children].map(x=>x.textContent).join(' · '):n.textContent});}
  return blocks;
 }
 function captureBlocks(section){if(!current())throw new Error('Sla de bijgewerkte sessie eerst op als analyseversie.');return {id:SL.uid(),at:Date.now(),note:'',version:latest().number,signature:latest().signature,filters:{},range:null,blocks:sectionBlocks(section).filter((b,i)=>i||b.type!=='heading')};}
 function capture(section,tab,index){if(!current())throw new Error('Sla de bijgewerkte sessie eerst op als analyseversie.');const blocks=sectionBlocks(section);
  return {id:SL.uid(),at:Date.now(),title:section.querySelector('h3')?.textContent||TITLE[tab],note:'',tab,cardIndex:index,version:latest().number,signature:latest().signature,filters:SL.copy(S().analysisFilter||{}),range:SL.copy(S().selections.analysis),settings:SL.copy({...WF.snapshot().ui,sheets:undefined,trend:A.trend,viewport:S().viewport,view:A.view,cur:A.cur,distVariable:S().distVariable,distBasis:S().distBasis,dayChannels:S().dayChannels,plotVariable:S().plotVariable,startLines:S().startLines,startIndex:S().startIndex,slowThreshold:S().slowThreshold,selections:S().selections}),blocks};
 }
 function reportButtons(c){const sections=[...c.querySelectorAll('.card')].filter(n=>!n.parentElement.closest('.card')&&n.querySelector('h3')?.textContent!=='Selectie voor alle analyses');sections.forEach((section,index)=>{section.dataset.reportCard=String(index);section.append(button('Voeg toe aan rapport',safe(()=>{const item=inLight(()=>{const again=section.isConnected?section:document.querySelector(`#t-${A.tab} [data-report-card="${index}"]`);return {...capture(again,A.tab,index),beside:true};});(S().reportItems||=[]).push(item);WF.touch();chrome();noteFor(item);}),false,{class:'report-add noprint'}));});}
 /* Reports are light, so a chart from the dark screen is drawn again in the light colours first. */
 function inLight(run){
  const root=document.documentElement;if(css('--surface')==='#ffffff')return run();
  const theme=root.getAttribute('data-theme'),scroll=()=>$('#t-'+A.tab+' .lab-view')||$('.work main'),top=scroll()?.scrollTop||0;
  try{root.setAttribute('data-theme','light');_css=null;show(A.tab);return run();}
  finally{if(theme)root.setAttribute('data-theme',theme);else root.removeAttribute('data-theme');_css=null;show(A.tab);const box=scroll();if(box)box.scrollTop=top;}
 }
 /* Write the conclusion while the chart is still in view. */
 function noteFor(item){
  document.querySelector('.note-pop')?.remove();const text=h('textarea',{rows:3,'aria-label':'Conclusie bij '+item.title,placeholder:'Conclusie bij deze grafiek (mag ook later)',oninput:e=>{item.note=e.target.value;WF.touch();}}),close=()=>pop.remove();
  const pop=h('div',{class:'note-pop noprint',role:'dialog','aria-label':'Toegevoegd aan rapport',onkeydown:e=>{if(e.key==='Escape'||e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.stopPropagation();close();}}},h('b',{},'Toegevoegd aan rapport: '+item.title),text,bar(button('Klaar',close,true),button('Naar rapport',()=>{close();show('report');}),button('Ongedaan maken',()=>{const items=S().reportItems,i=items.indexOf(item);if(i>=0)items.splice(i,1);WF.touch();chrome();close();})));
  document.body.append(pop);text.focus({preventScroll:true});
 }
 function renderBlocks(container,blocks){for(const b of blocks||[]){if(b.type==='image'&&/^data:image\/(png|jpeg);base64,/.test(b.src||''))container.append(h('img',{src:b.src,alt:'Vastgelegde grafiek',class:'report-image'}));else if(b.type==='table'&&Array.isArray(b.rows)){const cell=(v,style)=>{const [bg,bold]=String(style||'').split('|');return {t:v,s:safeColour.test(bg)?'background:'+bg:'',c:bold?'b':''};};container.append(table(b.rows[0]||[],b.rows.slice(1).map((r,i)=>b.styles?r.map((v,j)=>cell(v,b.styles[i+1]?.[j])):r),b.num?'num':''));}else if(['heading','text'].includes(b.type))container.append(h(b.type==='heading'?'h4':'p',{},b.text));}}
 function restoreSettings(item,exact=false){const settings=item.settings||{};S().analysisFilter=SL.copy(item.filters||{});S().selections.analysis=SL.copy(item.range||null);if(settings.selections)S().selections=SL.copy(settings.selections);for(const k of ['filt','cst','xst','st','fst','pvst','mnst','rst','est','pol','trend','view','cur'])if(settings[k]!==undefined)A[k]=SL.copy(settings[k]);for(const k of ['distVariable','distBasis','dayChannels','plotVariable','startIndex','startLines','viewport','slowThreshold'])if(settings[k]!==undefined)S()[k]=SL.copy(settings[k]);else delete S()[k];A.ml={};}
 function reportState(item){const {history,...state}=SL.copy(item);return state;}
 function restoreReport(item){if(!item.history?.length)return;const previous=item.history.pop(),history=item.history;Object.assign(item,previous,{id:item.id,note:item.note,history});WF.touch();show('report');}
 /* Report items made before the screens were in Dutch still refer to their old title. */
 const RENAMED={'Performance against targets':'Prestatie t.o.v. de targets','Through the tack':'Verloop van de tack','Through the gybe':'Verloop van de gijp','Loss against how it was sailed':'Verlies en draaisnelheid','All tacks':'Alle tacks','All gybes':'Alle gijpen','Direction and speed through the day':'Richting en snelheid','Where the wind sat':'Windverdeling','Sail chart':'Crossoverkaart','Sailed off the chart':'Afwijkingen van de kaart','Performance drivers model':'Wat bepaalt de prestatie model','Targets learned from your best sailing':'Targets uit je beste fases','Sensor spikes':'Uitschieters per sensor'};
 function refreshReport(item){if(!current())throw new Error('Sla eerst een nieuwe analyseversie op.');
  if(item.day){const next=DayReport.refresh(item);for(const k of ['noteState','front'])delete item[k];Object.assign(item,next);WF.touch();show('report');return;}
  const saved={filters:SL.copy(S().analysisFilter),range:SL.copy(S().selections.analysis),settings:SL.copy({...WF.snapshot().ui,sheets:undefined,trend:A.trend,view:A.view,cur:A.cur,viewport:S().viewport,slowThreshold:S().slowThreshold,selections:S().selections,distVariable:S().distVariable,distBasis:S().distBasis,dayChannels:S().dayChannels,plotVariable:S().plotVariable,startLines:S().startLines,startIndex:S().startIndex})};
  Sheets.hold(()=>{try{restoreSettings(item);show(item.tab);const cards=[...$('#t-'+item.tab).querySelectorAll('[data-report-card]')];let section=cards.find(c=>c.querySelector('h3')?.textContent===item.title);if(!section)section=cards.find(c=>c.querySelector('h3')?.textContent===RENAMED[item.title.trim()]);if(!section)throw new Error('Dit onderdeel is veranderd of niet beschikbaar. Voeg het gewenste analyseonderdeel opnieuw toe.');const next=capture(section,item.tab,+section.dataset.reportCard),history=[...(item.history||[]),reportState(item)];Object.assign(item,next,{id:item.id,note:item.note,history});WF.touch();}
  finally{restoreSettings(saved,true);A.tab='report';}});
 }
 function readiness(c){
  const s=WF.snapshot(false),pairs=SL.approvedPairs(A.D,s),pending=SL.pendingCalibration(s);
  let phaseStatus='Nog niet gegenereerd';
  if(s.phaseBuild?.generated){
   phaseStatus=s.phaseBuild.quality ? A.D.phases.filter(WF.phaseMatches).length+' van '+A.D.phases.length+' fases voldoen aan de filters' : A.D.phases.length+' fases';
   if(s.phaseBuild.sourceKey!==SL.eventKey(s))phaseStatus='Indeling gewijzigd — genereer opnieuw';
  }
  c.prepend(card('Klaar voor analyse?',table(['Controle','Status'],[
   ['Fases',phaseStatus],['Kalibratieparen',pairs.length+' bruikbare paren'],
   ['Kalibratievoorstel',pending?'Nog niet toegepast':'Actieve correcties worden opgeslagen'],
   ['Instrumentinstelling',s.calibrationChanged?'Sessies splitsen op instrumentinstelling':'Constante instelling']
  ]),help('Alleen goedgekeurde referenties voeden de kalibratiemodellen. Ook overgeslagen manoeuvres blijven beschikbaar in de performanceanalyse.'),
   pending?button('Actieve kalibratie overnemen',()=>{S().draft=SL.copy(A.calib);S().preview=false;WF.touch();show('cal');}):null));
 }
 const dayText=item=>{const nl=item.lang==='nl'||!item.lang;return (item.dayRacing?(nl?'Alleen tijdens races':'Racing only'):(nl?'Hele sessie':'Whole session'))+' · '+item.phases+(nl?' fases · ':' phases · ')+(item.quality||'')+' · '+(nl?'sessieversie ':'session version ')+item.version;};
 const REPORT_CSS='body{font:15px system-ui;max-width:1100px;margin:40px auto;padding:20px}img{max-width:100%}table{border-collapse:collapse;width:100%;font-size:12px;margin:8px 0}.num td{text-align:right}.num td:first-child{text-align:left}.b{font-weight:600}td,th{padding:6px;border-bottom:1px solid #ddd;text-align:left}section{margin:30px 0;break-inside:avoid}.muted{color:#526274}.report-note{white-space:pre-line;font-size:16px;max-width:75ch}.draft-mark{color:#b45309;font-weight:600}.report-chapter{border-bottom:2px solid #12283e;padding-bottom:4px;margin-top:48px}';
 function saveFile(name,data,type){const a=h('a',{href:URL.createObjectURL(new Blob([data],{type})),download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);}
 const fileName=(title,ext)=>(title||'SailLens').replace(/[^\p{L}\p{N} _-]+/gu,'').replace(/\s+/g,' ').trim().slice(0,80)+ext;
 function report(){
  const c=pane('report'),s=S();if(!s){c.append(help('Open eerst een sessie.'));return;}s.reportItems||=[];
  if(DayReport.auto(c))return;
  const items=s.reportItems,again=()=>{WF.touch();const y=window.scrollY;show('report');window.scrollTo(0,y);};
  if(!items.length){c.append(h('article',{class:'report studio-report'},h('h1',{},'Rapport'),help('Nog geen onderdelen. Het dagrapport vult zich met grafieken, tabellen en conceptteksten die je alleen hoeft na te kijken.'),bar(button('Dagrapport maken',()=>DayReport.dialog(),true,{id:'day-report-open'}),button('Zelf onderdelen kiezen',()=>openAnalysis('perf')),button('Verwijderd onderdeel herstellen',()=>{items.push(s.reportTrash.pop());again();},false,{disabled:!s.reportTrash?.length}))));versions(c);return;}
  const dayItems=items.filter(i=>i.day);
  sheet(c,{items,trash:s.reportTrash||=[],cover:DayReport.cover(),setTitle:t=>{s.reportTitle=t;},title:()=>s.reportTitle||s.name,touch:()=>WF.touch(),again,about:dayItems.length?dayText(dayItems[0]):'',
   renewLabel:dayItems.length?'Dagrapport vernieuwen…':'Dagrapport maken…',renew:()=>DayReport.dialog(),old:item=>!item.own&&(item.signature!==latest()?.signature||!current()),stale:'De sessie is veranderd sinds dit rapport. De grafieken tonen nog het eerdere resultaat.',
   detail:item=>'Sessieversie '+item.version+' · '+(item.range?dstr(item.range.start)+' – '+dstr(item.range.end):'hele sessie')+Object.entries(item.filters||{}).filter(([,v])=>v).map(e=>' · '+shownFilter(e)).join(''),
   refreshLabel:'Vernieuwen met huidige sessieversie',canRefresh:current(),refresh:item=>inLight(()=>refreshReport(item)),restore:item=>restoreReport(item)});
  versions(c);
 }
 /* A report on the page: texts to check, tables and graphs to change, and the files to take away. doc says where it is kept. */
 function sheet(c,doc){
  const {items,trash,cover,again,old}=doc,dayItems=items.filter(i=>i.day),report=h('article',{class:'report studio-report'}),title=h('input',{value:cover.title,'aria-label':'Rapporttitel',oninput:e=>{doc.setTitle(e.target.value);report.querySelector('h1').textContent=e.target.value;doc.touch();}});title.value=cover.title;ReportEdit.use(doc.edit);
  const word=button('Word-bestand',safe(()=>saveFile(fileName(doc.title(),'.docx'),DayReport.wordFile(items,{...cover,title:doc.title()}),'application/vnd.openxmlformats-officedocument.wordprocessingml.document')),true,{id:'report-word'});
  const html=()=>{const out=report.cloneNode(true);out.querySelectorAll('.noprint,button,input,textarea').forEach(n=>n.remove());out.querySelectorAll('[contenteditable]').forEach(n=>n.removeAttribute('contenteditable'));const head=h('title',{},doc.title());saveFile(fileName(doc.title(),'.html'),'<!doctype html><meta charset="utf-8">'+head.outerHTML+'<style>'+REPORT_CSS+'</style>'+out.outerHTML,'text/html');};
  c.append(bar(field('Rapporttitel',title),button(doc.renewLabel,()=>doc.renew(),false,{id:'day-report-open'}),word,button('Eigen tabel',()=>ReportEdit.add(items,again),false,{id:'report-own-table'}),button('Print / PDF',()=>window.print()),button('HTML',html),button('Verwijderd onderdeel herstellen',()=>{items.push(trash.pop());again();},false,{disabled:!trash.length})));
  const drafts=()=>items.filter(i=>i.noteState==='draft'),total=items.filter(i=>i.draftText||i.noteState).length,state=h('div',{class:'report-check noprint',role:'status'});
  const next=()=>{const i=items.indexOf(drafts()[0]);report.querySelector('[data-item="'+i+'"] .report-note-edit')?.scrollIntoView({block:'center'});};
  const progress=()=>{const n=drafts().length;state.replaceChildren(h('span',{},h('b',{},n?(total-n)+' van '+total+' teksten nagekeken':'Alle teksten nagekeken'),n?' · concepten komen gemarkeerd in het bestand':''),...(n?[button('Naar volgende',next),button('Alles akkoord',()=>{drafts().forEach(i=>{i.noteState='checked';});again();})]:[]));};
  if(total){progress();c.append(state);}
  if(items.some(old)){const stale=dayItems.some(old);c.append(h('div',{class:'wf-notice noprint report-stale'},h('span',{},doc.stale),...(stale?[button(doc.renewLabel,()=>doc.renew())]:[])));}
  const outline=h('nav',{class:'report-outline noprint','aria-label':'Inhoud van het rapport'}),links=[];
  c.append(h('div',{class:'report-desk'},outline,report));
  report.append(h('header',{class:'report-cover'},h('h1',{},cover.title),...cover.lines.filter(Boolean).map(t=>h('p',{},t)),...(dayItems.length?[help(doc.about)]:[])));
  let chapter=null;const names=SL.chapters(items,cover.other);
  items.forEach((item,i)=>{
   const name=names[i];if(name&&name!==chapter){report.append(h('h2',{class:'report-chapter'},name));outline.append(h('b',{},name));}chapter=name;
   const link=h('button',{type:'button',onclick:()=>sec.scrollIntoView({block:'start'})},h('span',{},item.title));links.push(link);outline.append(link);
   const sec=h('section',{class:'rsec studio-report-item','data-item':String(i)}),mark=h('span',{class:'draft-mark'},cover.draftLabel+' '),shown=h('span',{}),text=h('p',{class:'report-note'},mark,shown),tag=h('span',{class:'draft-tag'}),ok=button('Klopt',()=>{item.noteState='checked';doc.touch();sync();}),reset=button('Concept terugzetten',()=>{item.note=item.draftText;item.noteState='draft';note.value=item.note;doc.touch();sync();fit();});
   const note=h('textarea',{class:'note',rows:2,placeholder:'Conclusie en actiepunt','aria-label':'Toelichting bij '+item.title,oninput:e=>{item.note=e.target.value;item.noteState='checked';doc.touch();sync();fit();}});note.value=item.note||'';
   const fit=()=>{note.style.height='auto';if(note.scrollHeight)note.style.height=Math.min(760,note.scrollHeight+4)+'px';};
   const sync=()=>{const draft=item.noteState==='draft';shown.textContent=item.note||'';mark.hidden=!draft;text.hidden=!item.note;tag.textContent=draft?'Concept, nakijken':item.draftText?'Nagekeken':'';tag.className='draft-tag'+(draft?' open':'');ok.hidden=!draft;reset.hidden=!item.draftText||item.note===item.draftText;sec.classList.toggle('is-draft',draft);link.dataset.state=draft?'draft':item.note?'done':'';link.title=draft?'Concepttekst, nog nakijken':item.note?'Tekst nagekeken':'Zonder tekst';progress();};
   const edit=h('div',{class:'report-note-edit noprint'},note,h('div',{class:'report-note-actions'},tag,ok,reset));
   const heading=h('h3',{},item.title);if(item.own){const name=h('input',{class:'noprint own-title','aria-label':'Titel van de tabel',oninput:e=>{item.title=e.target.value||'Tabel';heading.textContent=item.title;doc.touch();}});name.value=item.title;heading.classList.add('print-only');sec.append(name);}
   sec.append(heading,...(item.day||item.own?[]:[help(doc.detail(item))]));
   ReportEdit.blocks(sec,item,renderBlocks,again);
   sec.append(text,edit,h('details',{class:'report-tools noprint'},h('summary',{},'Onderdeel aanpassen'),bar(button('Omhoog',()=>{[items[i-1],items[i]]=[item,items[i-1]];again();},false,{disabled:i===0}),button('Omlaag',()=>{[items[i+1],items[i]]=[item,items[i+1]];again();},false,{disabled:i===items.length-1}),button(doc.refreshLabel,safe(()=>doc.refresh(item)),false,{disabled:!doc.canRefresh||!!item.own}),button('Vorige versie herstellen',()=>doc.restore(item),false,{disabled:!item.history?.length}),button('Verwijder onderdeel',()=>{trash.push(items.splice(i,1)[0]);again();}))));
   report.append(sec);sync();requestAnimationFrame(fit);
  });
  if(window.IntersectionObserver){const seen=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){links.forEach(l=>l.removeAttribute('aria-current'));const l=links[+e.target.dataset.item];l?.setAttribute('aria-current','true');}},{root:$('.work main'),rootMargin:'-10% 0px -75% 0px'});report.querySelectorAll('[data-item]').forEach(n=>seen.observe(n));}
 }
 function versions(c){const s=S();if(s.analysisVersions?.length)c.append(h('div',{class:'noprint'},h('details',{class:'card'},h('summary',{},'Opgeslagen sessieversies'),table(['Versie','Opgeslagen','Fases','Kalibratieversie',''],s.analysisVersions.map(v=>[v.number,new Date(v.at).toLocaleString('nl-NL'),v.input.phaseBuild?.ranges?.length||0,v.input.calibrationHistory.length,button('Open als aparte sessie',safe(()=>WF.openVersion(v.number)))])))));}
 function init(){if(installing)return;installing=true;for(const [id,title]of [['pairreview','Kalibratieparen'],['daycharts','Tijdgrafieken'],['dist','Verdelingen'],['prestart','Prestart'],['replay','Replay']]){TITLE[id]=title;DAYONLY.add(id);if(!$('#t-'+id))$('#panes').append(h('div',{class:'tabpane',id:'t-'+id,hidden:''}));}
  R.replay=Replay.render;R.events=EventDesk.render;R.pairreview=pairs;R.daycharts=daycharts;R.dist=distributions;R.prestart=prestart;R.summary=tables;R.report=report;TITLE.review='Fases';TITLE.ml='Insights';TITLE.report='Rapport';TITLE.setup='Gegevens';
  const cal=R.cal;R.cal=()=>{cal();if(A.D&&S().calibrationStep==='Afronden')readiness($('#t-cal'));};
  const review=R.review;R.review=()=>{review();phaseControls();};
  for(const [id]of modules){const render=R[id];R[id]=()=>{const full=A.D;if(!full)return;try{if(id!=='prestart')A.D=filteredD();if(id==='analysis')render(full);else render();}finally{A.D=full;}const c=$('#t-'+id);if(id==='analysis'&&!current())noteBlocked(c);else{analysisHeader(c);reportButtons(c);if(LABS.has(id)||id==='summary')link(c,id);}Sheets.drawn();};}
 }
 return {init,route,chrome,openView,publish,generate,setPhaseQuality,qualityText,captureBlocks,openAnalysis,blocked,current,pairs,report,sheet,capture,refreshReport,restoreReport,sectionBlocks};
})();
