'use strict';
/* The tabs of a session. Every tab keeps its own settings, scroll position and, if wanted, its own filter.
   Two charts can stand side by side: one of the two is active, and its settings are the ones in A and in the session. */
const Sheets=(()=>{
 const VIEWS=['analysis','replay','events','review','perf','pivot','xy','polar','sails','prestart','man','wind','summary','daycharts','dist','ml','cal','pairreview','report'];
 const MANY=['xy','perf','pivot','polar','man','wind','dist','daycharts','prestart','ml'],SPLIT=new Set(MANY.filter(v=>v!=='ml'));
 /* Where a view keeps its settings: on A, or on the session. */
 const ON_A={perf:['fst','trend'],xy:['xst','trend'],pivot:['pvst'],polar:['pol'],man:['mnst'],ml:['mst']},ON_S={dist:['distVariable','distBasis'],daycharts:['dayChannels'],prestart:['startIndex']};
 const LABEL={analysis:'Overzicht',replay:'Replay',events:'Events',review:'Fases',perf:'Snelheid & VMG',pivot:'Vergelijken',xy:'XY-grafiek',polar:'Polar',sails:'Zeilen',prestart:'Prestart',man:'Manoeuvres',wind:'Wind',summary:'Fasetabel',daycharts:'Tijdgrafieken',dist:'Verdeling',ml:'Insights',cal:'Correcties',pairreview:'Kalibratieparen',report:'Rapport'};
 const COURSE={Upwind:'aan de wind',Downwind:'voor de wind',Reaching:'halve wind',All:'alle koersen'};
 const blank=()=>({list:[],active:null,pair:null,closed:[],ratio:.5});
 let doc=blank(),loaded=null,shared=null,other=null,want=null,held=false,clock=0,last='';
 const S=()=>WF.session,get=id=>doc.list.find(s=>s.id===id),cur=()=>get(doc.active),el=v=>$('#t-'+v);
 const state=()=>({filter:S().analysisFilter,range:S().selections.analysis});
 const apply=f=>{S().analysisFilter=f?.filter||{};S().selections.analysis=f?.range||null;};

 /* ---- settings of the active tab ---- */
 function stash(){
  const sh=get(loaded);if(!sh||!S())return;
  for(const k of ON_A[sh.view]||[])sh.set[k]=A[k];for(const k of ON_S[sh.view]||[])sh.set[k]=S()[k];
  if(sh.own)sh.own=state();
 }
 function leave(){const sh=get(loaded);stash();if(sh?.own&&S())apply(shared);loaded=null;}
 function arrive(sh){
  for(const k of ON_A[sh.view]||[])A[k]=sh.set[k];
  for(const k of ON_S[sh.view]||[]){if(sh.set[k]===undefined)delete S()[k];else S()[k]=sh.set[k];}
  if(sh.own){shared=state();apply(sh.own);}
  loaded=doc.active=sh.id;sh.used=++clock;
 }
 function create(view,{set,own=null,name='',fresh=false}={}){
  if(!set){set={};if(!fresh&&!doc.list.some(s=>s.view===view)){for(const k of ON_A[view]||[])if(A[k])set[k]=SL.copy(A[k]);for(const k of ON_S[view]||[])if(S()[k]!==undefined)set[k]=SL.copy(S()[k]);}}
  const sh={id:SL.uid(),view,name,set,own,y:0,used:++clock};doc.list.splice(doc.list.findIndex(s=>s.id===doc.active)+1||doc.list.length,0,sh);return sh;
 }
 const scroller=e=>e?.querySelector('.lab-view')||(e?.parentElement?.classList.contains('split')?e:$('.work main'));
 function mark(){const sh=get(loaded);if(sh&&A.tab===sh.view)sh.y=scroller(el(sh.view))?.scrollTop||0;if(other)other.sheet.y=scroller(other.el)?.scrollTop||0;}
 function settle(){if(held)return;const sh=get(loaded),put=(s,e)=>{const box=scroller(e);if(box&&s.y)box.scrollTop=s.y;};if(sh&&A.tab===sh.view)put(sh,el(sh.view));if(other)put(other.sheet,other.el);draw();}
 /* Called by show() before anything is drawn: which tab does this screen belong to? */
 function enter(tab){
  if(held)return;mark();
  if(!S()||!A.D||!VIEWS.includes(tab)){leave();return;}
  let sh=cur();const wished=get(want);if(wished?.view===tab){sh=wished;want=null;}
  if(sh?.view!==tab)sh=doc.list.filter(s=>s.view===tab).sort((a,b)=>b.used-a.used)[0]||create(tab);
  if(loaded!==sh.id){leave();arrive(sh);}
 }

 /* ---- two next to each other ---- */
 const pair=()=>doc.pair?.includes(loaded)&&doc.pair.every(get)&&window.innerWidth>=1000?doc.pair:null;
 function park(e){e.removeAttribute('id');e.classList.add('beside');for(const n of e.querySelectorAll('[id]')){n.dataset.id=n.id;n.removeAttribute('id');}}
 function wake(e,v){el(v)?.remove();e.id='t-'+v;e.classList.remove('beside');for(const n of e.querySelectorAll('[data-id]')){n.id=n.dataset.id;delete n.dataset.id;}}
 /* Back to one pane per screen; called before show() hides and empties them. */
 function reset(){
  const box=$('#panes');box.querySelectorAll('.beside,.split-top,.split-grip,:scope>.dock').forEach(n=>n.remove());other=null;Link.beside(false);
  for(const v of VIEWS)if(!el(v)&&R[v])box.append(h('div',{class:'tabpane',id:'t-'+v,hidden:''}));
  for(const e of box.children){e.style.gridColumn='';e.classList.remove('side-shown');}box.classList.remove('split');box.style.gridTemplateColumns='';
 }
 /* The frame has to stand before the first chart measures its width. */
 function frame(){
  const p=!held&&pair();if(!p)return;const box=$('#panes'),sh=cur(),to=get(p.find(id=>id!==sh.id)),e=h('div',{class:'tabpane beside'}),mine=el(sh.view);
  other={sheet:to,el:e};box.classList.add('split');columns();
  const place=(n,id,s)=>{n.style.gridColumn=p.indexOf(id)?'3':'1';n.classList.toggle('side-shown',!!s.side);};place(mine,sh.id,sh);place(e,to.id,to);
  const grip=h('div',{class:'split-grip',role:'separator',tabindex:0,'aria-orientation':'vertical','aria-label':'Breedte van de twee grafieken',title:'Sleep om de verdeling te veranderen'});
  const set=r=>{doc.ratio=Math.min(.75,Math.max(.25,r));columns();};
  grip.onpointerdown=d=>{d.preventDefault();grip.setPointerCapture?.(d.pointerId);const r=box.getBoundingClientRect();grip.onpointermove=m=>set((m.clientX-r.left)/r.width);grip.onpointerup=()=>{grip.onpointermove=grip.onpointerup=null;show(A.tab);};};
  grip.onkeydown=k=>{const d={ArrowLeft:-.05,ArrowRight:.05}[k.key];if(!d)return;k.preventDefault();set(doc.ratio+d);show(A.tab);$('.split-grip')?.focus();};
  box.append(h('div',{class:'split-top noprint'}),e,grip);
 }
 function columns(){const r=doc.ratio||.5;$('#panes').style.gridTemplateColumns=`minmax(0,${r}fr) 5px minmax(0,${1-r}fr)`;}
 /* The filters and the phase table of the active chart serve both, so they span the full width. */
 function gather(){
  if(!other)return;const box=$('#panes'),e=el(A.tab),strip=e.querySelector(':scope>.analysis-strip'),dock=e.querySelector(':scope>.dock');
  if(strip)$('.split-top').replaceChildren(strip);
  if(dock){box.querySelectorAll(':scope>.dock').forEach(n=>n.remove());box.append(dock);Link.size();}
  const lab=e.querySelector('.lab'),sh=cur();
  if(lab?.querySelector('.lab-side')&&!lab.querySelector('.side-toggle'))lab.append(h('button',{type:'button',class:'side-toggle noprint','aria-pressed':String(!!sh.side),onclick:()=>{sh.side=!sh.side;show(A.tab);}},'Instellingen'));
 }
 function swap(){
  const from=cur(),mine=el(from.view),to=other,strip=$('.split-top')?.firstElementChild||null;
  leave();park(mine);wake(to.el,to.sheet.view);arrive(to.sheet);A.tab=to.sheet.view;
  if(to.strip)$('.split-top').replaceChildren(to.strip);else strip?.remove();
  const link=Link.beside(to.link);other={sheet:from,el:mine,strip,link};
 }
 /* Called by show() after the active chart: draw the one next to it with its own settings. */
 function second(){
  if(!other)return;swap();
  try{_css=null;R[A.tab]();}finally{swap();}
 }
 function focus(e){
  if(!other||!other.el.contains(e.target))return;swap();S().tab=A.tab;STUDIO.chrome();draw();WF.touch();
 }
 /* A chart drew itself again without show(), for example after another axis was chosen. */
 function drawn(){gather();if(held)return;stash();const now=doc.list.map(title).join('|');if(now!==last){draw();WF.touch();}}

 /* ---- the row of tabs ---- */
 function words(sh){
  const f=(sh.id===loaded?S()?.analysisFilter:sh.own?.filter)||{};
  return [f.leg||(f.race?'R'+f.race:f.scope==='racing'?'races':''),f.sail,f.mode&&COURSE[f.mode],f.tack==='Port'?'BB':f.tack==='Stbd'?'SB':f.tack,f.twsMin||f.twsMax?(f.twsMin||0)+'–'+(f.twsMax||'')+' kn':''].filter(Boolean).join(', ');
 }
 /* Two tabs that would read the same get a number. */
 function title(sh){const t=plain(sh),same=doc.list.filter(s=>plain(s)===t),n=same.indexOf(sh);return n>0?t+' ('+(n+1)+')':t;}
 function plain(sh){
  const s=sh.set,on=m=>m&&m!=='Upwind'?' · '+(COURSE[m]||m):'';let t=sh.name;
  if(!t)t=sh.view==='xy'&&s.xst?chName(s.xst.y)+' tegen '+chName(s.xst.x)+on(s.xst.mode):sh.view==='perf'&&s.fst?LABEL.perf+on(s.fst.mode):sh.view==='pivot'&&s.pvst?chName(s.pvst.value)+' per '+(Pivot.BY[s.pvst.by]?.[0]||'').toLowerCase()+on(s.pvst.mode):
   sh.view==='dist'?LABEL.dist+' '+chName(s.distVariable||'BSP'):sh.view==='man'&&s.mnst?.type==='Gybe'?'Gijpen':sh.view==='man'?'Tacks':LABEL[sh.view];
  const w=sh.own&&!sh.name?words(sh):'';return t+(w?' · '+w:'');
 }
 const open=id=>{const sh=get(id);if(!sh)return;want=id;return STUDIO.openView(sh.view);};
 function add(view,o={fresh:true}){stash();const sh=(MANY.includes(view)||!doc.list.some(s=>s.view===view))?create(view,o):doc.list.find(s=>s.view===view);open(sh.id);return sh;}
 const twin=sh=>{stash();return {set:SL.copy(sh.set),own:sh.own&&SL.copy(sh.own),name:sh.name};};
 function close(id){
  const i=doc.list.findIndex(s=>s.id===id);if(i<0)return;const active=doc.active===id;if(active)leave();else stash();
  const [sh]=doc.list.splice(i,1);doc.closed=[sh,...doc.closed].slice(0,10);if(doc.pair?.includes(id))doc.pair=null;
  if(!doc.list.length)doc.list.push(create0('analysis'));
  const next=active?doc.list[Math.min(i,doc.list.length-1)].id:VIEWS.includes(A.tab)?doc.active:null;WF.touch();
  if(next)open(next);else draw();
 }
 const create0=view=>({id:SL.uid(),view,name:'',set:{},own:null,y:0,used:++clock});
 function beside(id){const sh=cur();if(!sh||!id||id===sh.id)return;doc.pair=[sh.id,id];const i=doc.list.findIndex(s=>s.id===id),[t]=doc.list.splice(i,1);doc.list.splice(doc.list.indexOf(sh)+1,0,t);show(A.tab);}
 function apart(){doc.pair=null;show(A.tab);}
 function rename(sh,node){
  const input=h('input',{class:'sheet-name',value:title(sh),'aria-label':'Naam van het tabblad',maxlength:60});let done=false;
  const end=keep=>{if(done)return;done=true;if(keep&&input.value.trim()!==title(sh)){sh.name=input.value.trim();WF.touch();}draw();};
  input.onblur=()=>end(true);input.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')end(true);if(e.key==='Escape')end(false);};
  node.replaceChildren(input);node.draggable=false;input.focus();input.select();
 }
 function menu(anchor,rows){
  const old=$('.sheet-menu');old?.remove();if(old?.anchor===anchor)return;
  const r=anchor.getBoundingClientRect(),box=h('div',{class:'sheet-menu',role:'menu'},rows.filter(Boolean).map(x=>typeof x==='string'?h('b',{},x):h('button',{type:'button',role:'menuitem',onclick:()=>{box.remove();x[1]();}},x[2]?DeskUI.icon(x[2]):null,h('span',{},x[0]))));
  box.anchor=anchor;document.body.append(box);const w=box.offsetWidth||220;box.style.left=Math.max(8,Math.min(r.left,window.innerWidth-w-8))+'px';box.style.top=r.bottom+4+'px';
  box.onkeydown=e=>{const all=[...box.querySelectorAll('button')],i=all.indexOf(document.activeElement);if(e.key==='Escape'){e.stopPropagation();box.remove();anchor.focus();}if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();all[(i+(e.key==='ArrowDown'?1:-1)+all.length)%all.length].focus();}};
  box.querySelector('button')?.focus();
 }
 function plus(e){
  const sh=cur(),others=doc.list.length>1;
  menu(e.currentTarget,['Nieuw tabblad',...MANY.map(v=>[LABEL[v],()=>add(v),v]),(MANY.includes(sh?.view)||doc.closed.length||others)&&'Tabbladen',
   MANY.includes(sh?.view)&&['Kopie van '+title(sh),()=>add(sh.view,twin(sh))],
   ...doc.closed.slice(0,3).map(c=>['Heropen '+title(c),()=>{doc.closed=doc.closed.filter(x=>x!==c);const at=doc.list.findIndex(s=>s.id===doc.active);doc.list.splice(at+1,0,c);open(c.id);}]),
   others&&sh&&['Sluit alle andere',()=>{const rest=doc.list.filter(s=>s!==sh);doc.list=[sh];doc.pair=null;doc.closed=[...rest,...doc.closed].slice(0,10);show(A.tab);}]]);
 }
 function sideBySide(e){
  const sh=cur(),can=doc.list.filter(s=>s!==sh&&SPLIT.has(s.view)),fresh=v=>()=>{const n=create(v,v===sh.view?twin(sh):{fresh:true});beside(n.id);};
  menu(e.currentTarget,['Naast '+title(sh),['Kopie van dit tabblad',fresh(sh.view),sh.view],...can.map(s=>[title(s),()=>beside(s.id),s.view]),'Nieuw',...MANY.filter(v=>SPLIT.has(v)&&v!==sh.view).map(v=>[LABEL[v],fresh(v),v])]);
 }
 let dragged=null;
 function draw(){
  const nav=$('#sheets'),on=!!S()&&!!A.D&&(VIEWS.includes(A.tab)||A.tab==='setup')&&doc.list.length>0;nav.hidden=!on;if(!on)return;
  stash();last=doc.list.map(title).join('|');const here=VIEWS.includes(A.tab)?cur():null,p=doc.pair?.every(get)?doc.pair:null;
  nav.querySelector('.sheet-list').replaceChildren(...doc.list.map(sh=>{
   const t=title(sh),active=sh===here,node=h('div',{class:'sheet'+(active?' on':'')+(p?.includes(sh.id)?' paired':'')+(p?.[0]===sh.id?' first':''),draggable:'true','data-sheet':sh.id,
    onauxclick:e=>{if(e.button===1){e.preventDefault();close(sh.id);}},ondragstart:e=>{dragged=sh.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',t);},ondragend:()=>{dragged=null;$('#panes').classList.remove('drop-right');}},
    h('button',{type:'button',class:'sheet-open','aria-current':active?'page':null,title:t+(sh.own?' (eigen filter)':'')+' · dubbelklik om de naam te wijzigen',onclick:()=>{if(!active)open(sh.id);},ondblclick:()=>rename(sh,node)},DeskUI.icon(sh.view),h('span',{},t)),
    doc.list.length>1?h('button',{type:'button',class:'sheet-close','aria-label':'Sluit tabblad '+t,title:'Sluit tabblad',onclick:()=>close(sh.id)},'×'):null);return node;}));
  const side=$('#sheets-split'),can=here&&SPLIT.has(here.view),both=can&&p?.includes(here.id);side.hidden=window.innerWidth<1000;side.disabled=!can;side.setAttribute('aria-pressed',String(!!both));side.lastChild.textContent=both?'Weer apart':'Naast elkaar';
  side.title=can?both?'Toon weer één grafiek tegelijk':'Zet een tweede grafiek naast deze':'Dit kan met de grafieken onder Prestatie, Race en Data';side.onclick=both?apart:sideBySide;
  nav.querySelector('.on')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
 }
 /* Filters count for every tab, until a tab is given its own. */
 function filterButton(){
  const sh=cur();if(held||!sh||sh.id!==loaded||!MANY.includes(sh.view))return null;
  return h('button',{type:'button',id:'sheet-filter','aria-pressed':String(!!sh.own),class:sh.own?'in-use':'',title:sh.own?'Deze filters gelden alleen voor dit tabblad. Klik om de gewone filters weer te volgen.':'Filters gelden nu voor alle tabbladen. Klik om dit tabblad een eigen filter te geven.',
   onclick:()=>{if(sh.own){sh.own=null;apply(shared);}else{shared=SL.copy(state());sh.own=state();}A.ml={};show(A.tab);}},sh.own?'Eigen filter':'Alle tabs');
 }
 function init(){
  const nav=$('#sheets');nav.append(h('div',{class:'sheet-list'}),h('button',{type:'button',id:'sheets-add','aria-label':'Nieuw tabblad',title:'Nieuw tabblad, kopie of gesloten tabblad terughalen',onclick:plus},'+'),h('span',{class:'sp'}),h('button',{type:'button',id:'sheets-split','aria-pressed':'false'},DeskUI.icon('pairreview'),h('span',{},'Naast elkaar')));
  const box=$('#panes'),right=e=>{const r=box.getBoundingClientRect();return e.clientX>r.left+r.width*.5;};
  box.addEventListener('pointerdown',focus,true);box.addEventListener('focusin',focus,true);
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('.sheet-menu,#sheets-add,#sheets-split'))$('.sheet-menu')?.remove();});
  // Drag a tab to another place in the row, or onto the right half of the chart to put it beside the open one.
  nav.addEventListener('dragover',e=>{if(!dragged)return;e.preventDefault();e.stopPropagation();});
  nav.addEventListener('drop',e=>{if(!dragged)return;e.preventDefault();e.stopPropagation();const over=e.target.closest('.sheet');if(!over||over.dataset.sheet===dragged)return;const r=over.getBoundingClientRect(),from=doc.list.findIndex(s=>s.id===dragged),[sh]=doc.list.splice(from,1);doc.list.splice(doc.list.findIndex(s=>s.id===over.dataset.sheet)+(e.clientX>r.left+r.width/2?1:0),0,sh);WF.touch();draw();});
  const fits=()=>dragged&&dragged!==doc.active&&VIEWS.includes(A.tab)&&SPLIT.has(cur()?.view)&&SPLIT.has(get(dragged)?.view)&&window.innerWidth>=1000;
  box.addEventListener('dragover',e=>{if(!dragged)return;e.stopPropagation();if(!fits())return;e.preventDefault();box.classList.toggle('drop-right',right(e));});
  box.addEventListener('dragleave',e=>{if(!box.contains(e.relatedTarget))box.classList.remove('drop-right');});
  box.addEventListener('drop',e=>{if(!dragged)return;e.preventDefault();e.stopPropagation();box.classList.remove('drop-right');if(fits()&&right(e))beside(dragged);});
  document.addEventListener('keydown',e=>{if(!e.altKey||e.metaKey||e.ctrlKey||nav.hidden||document.querySelector('dialog[open]')||e.target.matches?.('input,select,textarea'))return;const n=/^Digit([1-9])$/.exec(e.code)?.[1];if(n&&doc.list[n-1]){e.preventDefault();open(doc.list[n-1].id);}});
 }

 /* ---- saving and opening ---- */
 const dump=()=>{stash();const {list,active,pair:p,closed,ratio}=doc;return {list,active,pair:p,closed,ratio};};
 /* While a tab with its own filter is open, the session still stores the filter of all the others. */
 const common=()=>get(loaded)?.own?shared:null;
 function valid(d){
  if(!d||!Array.isArray(d.list))return null;const seen=new Set(),ok=s=>s&&typeof s.id==='string'&&!seen.has(s.id)&&VIEWS.includes(s.view)&&seen.add(s.id),clean=s=>({id:s.id,view:s.view,name:String(s.name||'').slice(0,60),set:s.set&&typeof s.set==='object'?s.set:{},own:s.own&&typeof s.own==='object'?s.own:null,y:+s.y||0,used:+s.used||0,side:!!s.side});
  const list=d.list.filter(ok).slice(0,40).map(clean);if(!list.length)return null;clock=Math.max(clock,...list.map(s=>s.used));
  return {list,active:seen.has(d.active)?d.active:list[0].id,pair:Array.isArray(d.pair)&&d.pair.length===2&&d.pair[0]!==d.pair[1]&&d.pair.every(id=>list.some(s=>s.id===id&&SPLIT.has(s.view)))?d.pair.slice():null,closed:(Array.isArray(d.closed)?d.closed:[]).filter(ok).slice(0,10).map(clean),ratio:Math.min(.75,Math.max(.25,+d.ratio||.5))};
 }
 /* A day without tabs of its own starts with those of the day you came from, without what belongs to that day only. */
 function carry(d){
  const next=valid(SL.copy(d));if(!next)return null;
  for(const s of [...next.list,...next.closed]){delete s.set.startIndex;s.y=0;if(s.own){const {race,leg,scope,...filter}=s.own.filter||{};s.own=Object.values(filter).some(Boolean)?{filter,range:null}:null;}}
  return next;
 }
 const before=()=>{leave();};
 function load(saved){const previous=doc;loaded=shared=other=want=null;const own=valid(saved&&SL.copy(saved)),used=own&&(own.closed.length||own.list.some(s=>s.view!=='analysis'));doc=used?own:carry(previous)||own||blank();}
 /* Drawing a chart for the report uses its stored settings and must leave the tabs alone. */
 function hold(run){if(held)return run();mark();leave();held=true;try{return run();}finally{held=false;show(A.tab);}}
 return {init,enter,reset,frame,second,settle,drawn,draw,dump,common,before,load,hold,add,open,close,beside,apart,filterButton,MANY,prefer:id=>{if(get(id))want=id;},get doc(){return doc;},get active(){return doc.active;},title:id=>title(get(id)),get split(){return !!other;}};
})();
