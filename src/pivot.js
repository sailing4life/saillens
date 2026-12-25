'use strict';
/* Compare groups of phases: sails, tacks, legs, wind bands or days, on any channel. */
const Pivot=(()=>{
 const BY={Sails:['Zeil',p=>p.sails],Tack:['Boeg',p=>p.tack==='Port'?'BB':'SB'],'Race leg':['Rak',p=>p.raceLeg==='-'?'Buiten race':p.raceLeg],Race:['Race',p=>p.race?'Race '+p.race:'Buiten race'],Mode:['Koers',p=>p.mode],'TWS bin':['Windband',p=>{const w=Math.floor(p.v.TWS/2)*2;return fin(w)?pad2(w)+'–'+pad2(w+2)+' kn':'–';}],Day:['Dag',p=>p.day||'Deze dag']};
 const START=['TWS','absTWA','BSP','BSPpol%','VMG%','ΔTWA','abs_heel','abs_rudder'],NAME={absTWA:'TWA',abs_heel:'Heel',abs_rudder:'Roer','BSPpol%':'Polar %','VMG%':'VMG %'},label=k=>NAME[k]||k;
 const fresh=()=>({by:'Sails',split:'',value:'VMG%',mode:'Upwind',min:3,shown:START.slice(),sort:'',dir:-1});
 const stats=(ps,k)=>{const v=ps.map(p=>p.v[k]).filter(fin),m=SL.mean(v),s=v.length>1?SL.sd(v):NaN;return {n:v.length,m,e:fin(s)?1.645*s/Math.sqrt(v.length):NaN};};
 const group=(ps,by)=>{const m=new Map();for(const p of ps){const k=BY[by][1](p);if(!m.has(k))m.set(k,[]);m.get(k).push(p);}return m;};
 const digits=k=>/^(BSP|VMG|SOG|ΔBSP|ΔVMG)$/.test(k)?2:1;
 /* One line per group: the mean as a mark, its margin as a bar. */
 function draw(cv,rows,series,k,H){
  const W=cv.parentElement.clientWidth||700,d=window.devicePixelRatio||1,left=Math.min(170,W*.3),right=18,top=8,foot=34,step=Math.min(46,Math.max(18,(H-top-foot)/rows.length));H=Math.max(rows.length*18,Math.min(H,Math.round(step*rows.length)))+top+foot;
  cv.width=W*d;cv.height=H*d;cv.style.height=H+'px';const c=cv.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,W,H);cv._hits=[];
  const marks=rows.flatMap(r=>r.parts).filter(q=>fin(q.s.m)),lo0=Math.min(...marks.map(q=>q.s.m-(q.s.e||0))),hi0=Math.max(...marks.map(q=>q.s.m+(q.s.e||0))),pad=(hi0-lo0)*.06||1,lo=lo0-pad,hi=hi0+pad,X=v=>left+(v-lo)/(hi-lo)*(W-left-right),bottom=H-foot,tx=ticks(lo,hi,Math.max(3,Math.floor((W-left)/90)));
  c.font='11px '+css('--font');c.strokeStyle=css('--grid');c.fillStyle=css('--muted');c.textAlign='center';c.textBaseline='top';
  for(const v of tx.out){c.beginPath();c.moveTo(X(v),top);c.lineTo(X(v),bottom);c.stroke();c.fillText(v.toFixed(tx.dec),X(v),bottom+5);}
  c.fillStyle=css('--ink2');c.fillText(label(k)+(replayUnit(k)&&!k.endsWith('%')?' ('+replayUnit(k)+')':''),left+(W-left-right)/2,H-13);
  rows.forEach((r,i)=>{const y0=top+(i+.5)*(bottom-top)/rows.length;c.textAlign='right';c.textBaseline='middle';c.fillStyle=css('--ink');let t=r.name;while(t.length>3&&c.measureText(t).width>left-16)t=t.slice(0,-2);c.fillText(t===r.name?t:t+'…',left-10,y0);
   r.parts.forEach(q=>{if(!fin(q.s.m))return;const j=series.indexOf(q.series),y=y0+(j-(series.length-1)/2)*Math.min(11,(bottom-top)/rows.length/(series.length+.6)),col=q.color;
    if(fin(q.s.e)){c.strokeStyle=col;c.lineWidth=2;c.beginPath();c.moveTo(X(q.s.m-q.s.e),y);c.lineTo(X(q.s.m+q.s.e),y);c.stroke();}
    c.fillStyle=col;c.strokeStyle=css('--surface');c.lineWidth=1.5;c.beginPath();c.arc(X(q.s.m),y,4.5,0,7);c.fill();c.stroke();
    cv._hits.push([X(q.s.m),y,`${r.name}${q.series?' · '+q.series:''}<br>${label(k)} ${f1(q.s.m,digits(k))}${fin(q.s.e)?' ± '+f1(q.s.e,digits(k)):''} · ${q.s.n} fases`,{list:q.ps}]);});});
  cv._phases=rows.flatMap(r=>r.ps);
 }
 function render(c,st,redraw){
  Object.assign(st,{...fresh(),...st});const vars=varList(),shared=!season()&&WF.session?.analysisFilter?.mode,mode=shared||st.mode;
  if(!vars.includes(st.value))st.value=vars.includes('VMG%')?'VMG%':'BSP';
  const allBy=Object.keys(BY).filter(k=>k!=='Day'||season()),opt=(id,values,val,on,names)=>{const s=sel(id,values,val,on);[...s.options].forEach((o,i)=>o.textContent=names[i]);return s;};
  if(!allBy.includes(st.by))st.by='Sails';if(!allBy.includes(st.split)||st.split===st.by)st.split='';
  const set=k=>v=>{st[k]=v;redraw();},ps=phases(mode),shown=st.shown.filter(k=>vars.includes(k)),box=h('div'),under=h('div',{class:'pivot-table'});
  const controls=[[field('Vergelijk',opt('pivot-by',allBy,st.by,set('by'),allBy.map(k=>BY[k][0]))),field('Splits op',opt('pivot-split',['',...allBy.filter(k=>k!==st.by)],st.split,set('split'),['Niet',...allBy.filter(k=>k!==st.by).map(k=>BY[k][0])])),field('Waarde',opt('pivot-value',vars,st.value,set('value'),vars.map(label))),
    shared?null:field('Koers',opt('pivot-mode',['Upwind','Downwind','Reaching','All'],st.mode,set('mode'),['Aan de wind','Voor de wind','Halve wind','Alle'])),field('Minstens',h('input',{type:'number',id:'pivot-min',min:1,max:99,value:st.min,title:'Groepen met minder fases blijven weg',onchange:e=>{st.min=Math.max(1,Math.min(99,Math.round(+e.target.value)||3));redraw();}}))],
   [h('b',{},'Kolommen'),h('div',{class:'chips'},shown.map(k=>h('button',{type:'button',title:'Kolom verwijderen','aria-label':'Kolom '+label(k)+' verwijderen',onclick:()=>{st.shown=st.shown.filter(x=>x!==k);redraw();}},label(k)+' ×'))),(()=>{const rest=vars.filter(k=>!shown.includes(k)),s=opt('pivot-add',['',...rest],'',v=>{if(v){st.shown=[...shown,v];redraw();}},['Kolom toevoegen',...rest.map(label)]);s.setAttribute('aria-label','Kolom toevoegen');return s;})()]];
  c.append(Link.lab(label(st.value)+' per '+BY[st.by][0].toLowerCase(),controls,box,under));
  const splits=st.split?[...group(ps,st.split).keys()].sort().slice(0,6):[''],color=(name,i)=>st.split==='Tack'?css(name==='BB'?'--port':'--stbd'):st.by==='Tack'&&!st.split?null:SER(i);
  const all=[...group(ps,st.by)].map(([name,q])=>({name,ps:q,parts:splits.map((x,i)=>{const own=st.split?q.filter(p=>BY[st.split][1](p)===x):q;return {series:x,ps:own,s:stats(own,st.value),color:color(x,i)||css(name==='BB'?'--port':'--stbd')};}).filter(x=>x.s.n>=(st.split?Math.min(st.min,3):st.min))})),rows=all.filter(r=>r.ps.length>=st.min&&r.parts.length),left=all.length-rows.length;
  const sortVal=r=>st.sort==='n'?r.ps.length:st.sort?stats(r.ps,st.sort).m:NaN;
  rows.sort((a,b)=>st.sort?((sortVal(a)||0)-(sortVal(b)||0))*st.dir:a.name.localeCompare(b.name,'nl',{numeric:true}));
  if(!rows.length){box.append(h('p',{class:'muted'},ps.length?'Geen groep met minstens '+st.min+' fases en een waarde voor '+label(st.value)+'.':'Geen fases binnen deze filters.'));return;}
  if(st.split)box.append(legend(splits.map((x,i)=>[color(x,i),x])));
  const cv=h('canvas',{'aria-label':label(st.value)+' per '+BY[st.by][0].toLowerCase()});box.append(h('div',{},cv));
  draw(cv,rows,splits,st.value,Link.height(300,1,150+Math.min(rows.length,7)*25));
  const sorter=(k,t)=>h('button',{type:'button',class:'sort',onclick:()=>{st.dir=st.sort===k?-st.dir:-1;st.sort=k;redraw();}},t,st.sort===k?(st.dir>0?' ↑':' ↓'):''),best=k=>{const v=rows.map(r=>stats(r.ps,k).m).filter(fin);return v.length>1?Math.max(...v):NaN;};
  const heads=[h('button',{type:'button',class:'sort',onclick:()=>{st.sort='';redraw();}},BY[st.by][0]),sorter('n','Fases'),...shown.map(k=>sorter(k,label(k)))],good=Object.fromEntries(['BSPpol%','VMG%','VMG'].map(k=>[k,best(k)]));
  const line=(name,q,attrs)=>{const r=[{t:name,c:'b'},q.length,...shown.map(k=>{const s=stats(q,k);return {t:f1(s.m,digits(k)),c:attrs&&fin(good[k])&&s.m===good[k]?'top':''};})];if(attrs)r._attrs=attrs;return r;};
  under.append(table(heads,rows.map(r=>line(r.name,r.ps,{class:'click',title:'Selecteer deze fases',onclick:e=>Link.select(r.ps,e.shiftKey?'add':false)})).concat([line('Alles',ps)]),'num'));
  if(st.split&&splits.length>1)under.append(h('h4',{},label(st.value)+' per '+BY[st.split][0].toLowerCase()),table([BY[st.by][0],...splits,...(splits.length===2?[splits[0]+' − '+splits[1]]:[])],rows.map(r=>{const at=x=>r.parts.find(q=>q.series===x)?.s;return [{t:r.name,c:'b'},...splits.map(x=>f1(at(x)?.m,digits(st.value))+(at(x)?' ('+at(x).n+')':'')),...(splits.length===2?[{t:at(splits[0])&&at(splits[1])?f1(at(splits[0]).m-at(splits[1]).m,digits(st.value)):'–',c:'b'}]:[])];}),'num'));
  under.append(h('p',{class:'muted'},'Streep: 90%-marge van het gemiddelde. Fases vlak na elkaar lijken op elkaar, dus de echte onzekerheid is groter.'+(left?' '+left+(left===1?' groep':' groepen')+' met te weinig fases niet getoond.':'')));
 }
 return {render,fresh,BY,group,stats};
})();
R.pivot=()=>{A.pvst=A.pvst||Pivot.fresh();Pivot.render(pane('pivot'),A.pvst,()=>R.pivot());};
