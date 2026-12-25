'use strict';
/* One selection of phases, shared by every chart on the screen and by the table below it. */
const Link=(()=>{
 const LIMIT=400,store=(k,v)=>{try{if(v===undefined)return localStorage.getItem('saillens-'+k);localStorage.setItem('saillens-'+k,v);}catch(e){return null;}};
 const state={picked:new Set(),hover:null,sort:'t',dir:1,only:false,owner:null};
 let root,list=[],charts=[],opts={},body,rowOf=new Map(),peer=null;
 /* Two charts side by side: one set is active, the other keeps its marks. Hands over the set that was active. */
 function beside(next){
  const mine=root&&charts.some(x=>x.cv.isConnected)?{root,list,charts,opts,body,rowOf}:null;
  if(next===false){peer=null;return null;}
  if(next){const box=root?.parentElement;({root,list,charts,opts,body,rowOf}=next);if(box&&mine&&root!==mine.root){mine.root.replaceWith(root);}size();drawDock();}
  peer=mine;paint();return mine;
 }
 /* In a split screen the table is as high as a share of the whole, in pixels. */
 function size(){const box=root?.parentElement;if(box?.classList.contains('split'))root.style.height=open()?Math.round(share()*box.clientHeight)+'px':'';}
 const key=p=>(p.sessionId||'')+'|'+p.t+'|'+p.tack;
 const open=()=>store('dock')!=='closed',share=()=>Math.min(.7,Math.max(.12,+store('dock-size')||.3));
 const chosen=()=>list.filter(p=>state.picked.has(key(p)));
 /* Height for the charts of a screen that fills the window; without a layout (tests, print) the caller's own height. */
 function height(fallback,rows=1,used=78,dock=true){
  const main=$('.work main')?.clientHeight||0;if(!main||window.innerWidth<850)return fallback;
  const room=main-36-(!dock?0:open()?Math.round(main*share()):31)-used;return Math.max(170,Math.floor(room/rows));
 }
 /* A chart with its settings beside it instead of above it. */
 function lab(title,controls,...content){
  return h('section',{class:'card lab'},h('h3',{},title),h('div',{class:'lab-main'},content),h('aside',{class:'lab-side noprint','aria-label':'Instellingen van de grafiek'},controls.filter(Boolean).map(x=>Array.isArray(x)?h('div',{class:'lab-group'},x):x)));
 }
 function columns(){
  const has=k=>list.some(p=>fin(p.v[k])),v=(k,label,d)=>({id:k,label,get:p=>p.v[k],text:p=>f1(p.v[k],d),num:true});
  const season=list.some(p=>p.day&&p.i==null),base=[['TWS','TWS',1],['absTWA','TWA',1],['BSP','BSP',2],['BSPpol%','Polar %',1],['VMG','VMG',2],['VMG%','VMG %',1],['ΔBSP','ΔBSP',2],['ΔTWA','ΔTWA',1],['abs_heel','Heel',1],['abs_rudder','Roer',1],['Forestay','Forestay',1]];
  const extra=(opts.channels||[]).filter(k=>k&&!base.some(b=>b[0]===k)).map(k=>[k,k,2]);
  return [{id:'t',label:season?'Dag en tijd':'Tijd',get:p=>p.t,text:ptime},{id:'raceLeg',label:'Rak',get:p=>p.raceLeg,text:p=>p.raceLeg==='-'?'':p.raceLeg},{id:'sails',label:'Zeil',get:p=>p.sails,text:p=>p.sails},{id:'mode',label:'Koers',get:p=>p.mode,text:p=>p.mode},{id:'tack',label:'Boeg',get:p=>p.tack,text:p=>p.tack==='Port'?'BB':'SB'},...base.concat(extra).filter(b=>has(b[0])).map(b=>v(...b))];
 }
 const avg=(ps,c)=>SL.mean(ps.map(c.get).filter(fin)),digits=c=>/^(BSP|VMG|ΔBSP|ΔVMG)$/.test(c.id)?2:1;
 function paint(){
  const many=state.picked.size>15;for(const {cv,over} of [...charts,...(peer?.charts||[])]){
   const W=cv.clientWidth||cv.width,H=parseFloat(cv.style.height)||cv.height,d=window.devicePixelRatio||1;over.width=W*d;over.height=H*d;over.style.height=H+'px';
   const c=over.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,W,H);
   for(const [x,y,,p] of cv._hits||[]){
    if(!p||p.list)continue;const k=key(p),hot=state.hover===k;if(!hot&&!state.picked.has(k))continue;
    c.beginPath();c.arc(x,y,hot?8:many?4.5:6,0,7);c.lineWidth=many&&!hot?2.5:3.5;c.strokeStyle=css('--surface');c.stroke();c.lineWidth=hot?2.5:many?1.25:1.75;c.strokeStyle=css('--ink');c.stroke();
   }
  }
 }
 function hover(k,scroll){
  if(k===state.hover)return;rowOf.get(state.hover)?.classList.remove('hot');state.hover=k;const row=rowOf.get(k);
  if(row){row.classList.add('hot');if(scroll)row.scrollIntoView?.({block:'nearest'});}paint();
 }
 function select(ps,add){
  if(!add)state.picked.clear();for(const p of ps){const k=key(p);if(add==='toggle'&&state.picked.has(k))state.picked.delete(k);else state.picked.add(k);}
  if(!state.picked.size)state.only=false;drawDock();paint();
 }
 function replay(p){
  if(!p||p.i==null||!A.D)return;const s=WF.session;if(s){s.viewport=[Math.max(A.D.i0,p.i-120),Math.min(A.D.i1,(p.i1||p.i)+120)];s.deskMap={z:1,x:0,y:0,bearing:s.deskMap?.bearing};}
  A.cur=p.i;show('replay');
 }
 function csv(){const cs=columns(),ps=chosen().length?chosen():list;dl('fases.csv',[csvRow(cs.map(c=>c.label))].concat(ps.map(p=>csvRow(cs.map(c=>c.num?(fin(c.get(p))?+c.get(p).toFixed(3):''):c.text(p))))).join('\r\n'));}
 function head(cs){
  const sorts=h('tr',{},cs.map(c=>{const on=state.sort===c.id;return h('th',{class:c.num?'n':'','aria-sort':on?(state.dir>0?'ascending':'descending'):null},h('button',{type:'button',class:'sort',onclick:()=>{state.dir=on?-state.dir:c.num?-1:1;state.sort=c.id;drawDock();}},c.label,on?(state.dir>0?' ↑':' ↓'):''));}));
  const stat=(label,value,cls)=>h('tr',{class:'stat '+(cls||'')},h('td',{colspan:5},label),cs.slice(5).map(c=>h('td',{class:'n'},value(c))));
  const sel=chosen(),rest=list.filter(p=>!state.picked.has(key(p))),rows=[sorts,stat('Gemiddelde van '+list.length,c=>f1(avg(list,c),digits(c)))];
  if(sel.length)rows.push(stat('Selectie van '+sel.length,c=>f1(avg(sel,c),digits(c)),'sel'));
  if(sel.length&&rest.length)rows.push(stat('Selectie min de rest',c=>{const v=avg(sel,c)-avg(rest,c);return (v>0?'+':'')+f1(v,digits(c));},'diff'));
  return h('thead',{},rows);
 }
 function drawDock(){
  if(!body)return;const cs=columns(),sel=chosen(),col=cs.find(c=>c.id===state.sort)||cs[0],n=root.querySelector('.dock-count'),act=root.querySelector('.dock-actions');
  n.textContent=list.length+(list.length===1?' fase':' fases')+(sel.length?' · '+sel.length+' geselecteerd':'');
  const b=(t,fn,a={})=>h('button',{type:'button',onclick:fn,...a},t),day=list.some(p=>p.i!=null);
  act.replaceChildren(...(sel.length?[b(state.only?'Alle tonen':'Alleen selectie',()=>{state.only=!state.only;drawDock();},{'aria-pressed':String(state.only)}),day&&b('In Replay',()=>replay(sel[0])),day&&opts.exclude&&b('Buiten analyse houden',()=>opts.exclude(sel),{id:'phases-exclude'}),b('Selectie wissen',()=>select([]))]:[h('span',{class:'muted'},charts.length?'Klik of sleep in de grafiek om fases te selecteren':'Klik op een rij; met shift kies je een reeks')]).filter(Boolean),...(opts.excluded?[b(opts.excluded+' uitgesloten · herstellen',opts.restore,{id:'phases-restore'})]:[]),b('CSV',csv));
  if(!open()){body.replaceChildren();rowOf=new Map();return;}
  const ps=(state.only&&sel.length?sel:list).slice().sort((p,q)=>{const x=col.get(p),y=col.get(q);if(col.num&&(!fin(x)||!fin(y)))return fin(x)?-1:fin(y)?1:0;return (x>y?1:x<y?-1:0)*state.dir;});
  rowOf=new Map();const top=body.scrollTop,rows=ps.slice(0,LIMIT).map(p=>{const k=key(p),r=h('tr',{class:state.picked.has(k)?'on':'','aria-selected':String(state.picked.has(k)),onclick:e=>{if(e.shiftKey&&state.last&&state.last!==k){const a=ps.findIndex(q=>key(q)===state.last),b=ps.indexOf(p);if(a>=0)return select(ps.slice(Math.min(a,b),Math.max(a,b)+1),'add');}state.last=k;select([p],e.shiftKey||e.metaKey||e.ctrlKey||state.picked.has(k)?'toggle':false);},ondblclick:()=>replay(p),onmouseenter:()=>hover(k),onmouseleave:()=>hover(null)},cs.map(c=>h('td',{class:c.num?'n':''},c.id==='tack'?h('i',{class:'tk '+p.tack}):null,c.text(p))));rowOf.set(k,r);return r;});
  body.replaceChildren(h('table',{class:'tbl grid'},head(cs),h('tbody',{},rows)),...(ps.length>LIMIT?[h('p',{class:'muted'},'De eerste '+LIMIT+' van '+ps.length+' fases. Sorteer of filter om de rest te zien; de gemiddelden en CSV gaan over alles.')]:[]));body.scrollTop=top;
 }
 function brush(cv){
  let from=null,box=null;const at=e=>{const r=cv.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
  const nearest=(x,y)=>{let b=null,bd=170;for(const q of cv._hits||[]){const d=(q[0]-x)**2+(q[1]-y)**2;if(q[3]&&d<bd){bd=d;b=q;}}return b;};
  const pick=(d,e)=>d.list?select(d.list,e.shiftKey?'add':false):select([d],e.shiftKey||e.metaKey||e.ctrlKey||state.picked.has(key(d))?'toggle':false);
  cv.addEventListener('pointermove',e=>{const [x,y]=at(e);
   if(!from){const q=nearest(x,y);hover(q&&!q[3].list?key(q[3]):null,true);return;}
   if(!box&&Math.abs(x-from[0])+Math.abs(y-from[1])>6){box=h('div',{class:'brush'});cv.parentElement.append(box);}
   if(box)box.style.cssText=`left:${cv.offsetLeft+Math.min(x,from[0])}px;top:${cv.offsetTop+Math.min(y,from[1])}px;width:${Math.abs(x-from[0])}px;height:${Math.abs(y-from[1])}px`;});
  cv.addEventListener('pointerleave',()=>{if(!from)hover(null);});
  cv.addEventListener('pointerdown',e=>{if(e.button)return;from=at(e);cv.setPointerCapture?.(e.pointerId);});
  cv.addEventListener('pointercancel',()=>{from=null;box?.remove();box=null;});
  cv.addEventListener('pointerup',e=>{if(!from)return;const [x,y]=at(e),[a,b]=from,dragged=box;from=null;box?.remove();box=null;
   if(dragged){const got=new Map();for(const q of cv._hits||[])if(q[3]&&q[0]>=Math.min(a,x)&&q[0]<=Math.max(a,x)&&q[1]>=Math.min(b,y)&&q[1]<=Math.max(b,y))for(const p of q[3].list||[q[3]])got.set(key(p),p);select([...got.values()],e.shiftKey?'add':false);return;}
   const q=nearest(x,y);if(q)pick(q[3],e);else if(!e.shiftKey)select([]);});
  cv.addEventListener('dblclick',e=>{const q=nearest(...at(e));if(q&&!q[3].list)replay(q[3]);});
 }
 /* Called after a screen has drawn itself: find its charts, collect their phases and put the table below. */
 function mount(c,o={}){
  const owner=(WF.session?.id||'')+'|'+A.scope+'|'+(A.tab==='season');if(owner!==state.owner){state.owner=owner;state.picked.clear();state.only=false;}
  opts=o;charts=[...c.querySelectorAll('canvas')].filter(cv=>cv._phases&&!cv.classList.contains('over')).map(cv=>{const over=h('canvas',{class:'over','aria-hidden':'true'});cv.parentElement.classList.add('plot');cv.parentElement.append(over);cv.classList.add('pickable');brush(cv);return {cv,over};});
  list=[...new Map((charts.length?charts.flatMap(x=>x.cv._phases):o.phases||[]).map(p=>[key(p),p])).values()];state.hover=null;
  body=h('div',{class:'dock-body'});
  const grip=h('div',{class:'dock-grip',role:'separator',tabindex:0,'aria-label':'Hoogte van de fasetabel','aria-orientation':'horizontal','aria-valuenow':Math.round(share()*100),title:'Sleep om de tabel hoger of lager te maken'});
  root=h('section',{class:'dock noprint'+(open()?'':' closed'),'aria-label':'Fasetabel',style:open()?'height:'+Math.round(share()*100)+'%':''},grip,h('div',{class:'dock-bar'},h('button',{type:'button',class:'dock-toggle','aria-expanded':String(open()),'aria-label':open()?'Fasetabel inklappen':'Fasetabel uitklappen',onclick:()=>{store('dock',open()?'closed':'open');show(A.tab);}},h('b',{class:'dock-count'})),h('div',{class:'dock-actions'})),body);
  const set=v=>{store('dock-size',String(Math.min(.7,Math.max(.12,v))));show(A.tab);};
  grip.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();set(share()+(e.key==='ArrowUp'?.05:-.05));$('.dock-grip')?.focus();}};
  grip.onpointerdown=e=>{if(!open())return;grip.setPointerCapture?.(e.pointerId);const box=root.parentElement.getBoundingClientRect(),own=root;let v=share();grip.onpointermove=m=>{v=Math.min(.7,Math.max(.12,(box.bottom-m.clientY)/box.height));own.style.height=Math.round(v*box.height)+'px';};grip.onpointerup=()=>{grip.onpointermove=grip.onpointerup=null;set(v);};};
  c.append(root);drawDock();paint();
 }
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&state.picked.size&&root?.isConnected&&!document.querySelector('dialog[open]')&&!e.target.matches?.('input,select,textarea'))select([]);});
 /* A chart that redraws itself outside a full render (hiding a curve) keeps its marks and its table. */
 function refresh(cv){if(!charts.some(x=>x.cv===cv)||!cv.isConnected)return;list=[...new Map(charts.flatMap(x=>x.cv._phases).map(p=>[key(p),p])).values()];drawDock();paint();}
 return {beside,size,mount,refresh,select,chosen,lab,height,key,state,get phases(){return list;}};
})();
