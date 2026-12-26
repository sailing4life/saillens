'use strict';
/* Changing tables and graphs inside the report. A graph is drawn again from the session; numbers are never typed over. */
const ReportEdit=(()=>{
 const button=(t,on,attrs={})=>h('button',{type:'button',onclick:on,...attrs},t),help=t=>h('p',{class:'muted'},t);
 const viewOf=item=>{const v=item.view&&typeof item.view==='object'?SL.copy(item.view):{};return {tables:{...(v.tables||{})},charts:{...(v.charts||{})},hidden:Array.isArray(v.hidden)?v.hidden:[]};};
 /* The report being shown: of the open session, or of a regatta without one. */
 const session={boat:()=>WF.library.boats.find(b=>b.id===WF.session.boatId),touch:()=>WF.touch(),phases:mode=>A.D.phases.filter(p=>p.mode===mode),vars:()=>varList(),has:k=>hasVar(k),colors:[],
  refresh:(item,key)=>DayReport.refresh(item,key),ready:()=>STUDIO.current(),lang:()=>WF.session.dayReport?.lang||session.boat()?.reportSetup?.lang||'en',stamp:()=>{const v=WF.session.analysisVersions?.at(-1);return {version:v?.number||0,signature:v?.signature||''};}};
 let cx=session;const use=x=>{cx=x||session;},boat=()=>cx.boat();
 /* What a boat always wants to see: columns and graph axes, never a filter on one sail or race. */
 function remember(item,kind,id,value){const b=boat();if(!b||!item.day)return;const all=(b.reportSetup||={}).views||={},v=all[item.day]||={};if(value)(v[kind]||={})[id]=value;else if(v[kind])delete v[kind][id];}
 const remembered=(item,kind,id)=>!!boat()?.reportSetup?.views?.[item.day]?.[kind]?.[id];
 function tableDialog(item,id,block,again){
  const view=viewOf(item),now=view.tables[id]||{},cols=new Set(now.cols||[]),rows=new Set(now.rows||[]),ck=SL.colKeys(block.rows),rk=SL.rowKeys(block.rows),message=h('p',{role:'alert'});let always=remembered(item,'tables',id);
  const box=(set,key,label)=>h('label',{},h('input',{type:'checkbox',value:key,checked:!set.has(key),onchange:e=>e.target.checked?set.delete(key):set.add(key)}),' '+label);
  const rowLabel=r=>r.slice(0,3).filter(Boolean).join(' · ')||'(zonder naam)',average=block.rows.slice(1).some(r=>/^(average|gemiddeld)/i.test(r[0]||''));
  const d=PrepDesk.dialog('Tabel aanpassen',h('div',{},h('fieldset',{class:'day-sections'},h('legend',{},'Kolommen'),ck.map((k,i)=>box(cols,k,block.rows[0][i]||'(kolom '+(i+1)+')'))),
   h('fieldset',{class:'day-sections report-rows'},h('legend',{},'Rijen'),rk.map((k,i)=>box(rows,k,rowLabel(block.rows[i+1])))),
   ...(average?[help('Een rij verbergen verandert de gemiddelden in deze tabel niet.')]:[]),
   ...(item.day?[h('label',{class:'report-always'},h('input',{type:'checkbox',id:'report-always',checked:always,onchange:e=>{always=e.target.checked;}}),' Deze kolommen ook in volgende rapporten van deze boot')]:[]),
   bar(button('Toepassen',()=>{if(cols.size>=ck.length||rk.length&&rows.size>=rk.length){message.textContent='Laat minstens één kolom en één rij staan, of verberg de hele tabel.';return;}
    view.tables[id]={cols:[...cols],rows:[...rows]};item.view=view;if(item.day)remember(item,'tables',id,always?{cols:[...cols]}:null);d.remove();again();},{class:'primary',id:'report-apply'}),button('Alles tonen',()=>{delete view.tables[id];item.view=view;remember(item,'tables',id,null);d.remove();again();})),message));
 }
 function chartDialog(item,id,block,again){
  const {key,kind,mode,spec,base}=block.chart,s={...spec},vars=cx.vars(),ps=cx.phases(mode),uniq=k=>[...new Set(ps.map(p=>p[k]).filter(v=>v&&v!=='-'))].sort(),message=h('p',{role:'alert'});let always=remembered(item,'charts',key);
  const pick=(name,label,options,names={})=>{const list=options.includes(s[name])?options:[s[name],...options],e=sel('chart-'+name,list,s[name],v=>{s[name]=v;});[...e.options].forEach(o=>{if(names[o.value])o.textContent=names[o.value];});return field(label,e);};
  const number=(name,label)=>{const e=h('input',{id:'chart-'+name,type:'number',step:'any',placeholder:'geen',oninput:x=>{s[name]=x.target.value;}});e.value=s[name]??'';return field(label,e);};
  const parts=kind==='xy'?[bar(pick('x','Horizontaal',vars),pick('y','Verticaal',vars),pick('color','Kleur',['Tack','Sails','Race leg','TWS bin',...cx.colors,'v:VMG%','v:BSP_trg%','v:abs_heel'].filter(c=>!/^v:/.test(c)||cx.has(c.slice(2))),{Day:'Dag','v:VMG%':'VMG%','v:BSP_trg%':'BSP / target','v:abs_heel':'Helling'})),
    bar(pick('trend','Trendlijn',SL.TRENDS),number('limit','Trend vanaf VMG%')),h('h4',{},'Alleen deze fases'),
    bar(pick('sails','Zeilen',['',...uniq('sails')]),pick('leg','Rak',['',...uniq('raceLeg')]),pick('tack','Boeg',['','Port','Stbd'],{Port:'Bakboord',Stbd:'Stuurboord'}),number('from','TWS vanaf'),number('to','TWS tot'))]
   :[bar(pick('v',kind==='map'?'Kleur van de track':'Waarde',vars))];
  const apply=(value,store)=>{message.textContent='Grafiek wordt gemaakt…';setTimeout(()=>{try{
    const view=viewOf(item);if(value)view.charts[key]=value;else delete view.charts[key];
    const next=cx.refresh({...item,view},key);for(const k of ['noteState','front'])delete item[k];Object.assign(item,next);
    remember(item,'charts',key,store&&value?Object.fromEntries(Object.entries(value).filter(([k])=>!['sails','leg','tack','from','to'].includes(k))):null);d.remove();again();
   }catch(e){message.textContent=e.message;}},20);};
  const d=PrepDesk.dialog('Grafiek aanpassen',h('div',{},...parts,h('label',{class:'report-always'},h('input',{type:'checkbox',id:'report-always',checked:always,onchange:e=>{always=e.target.checked;}}),' Ook in volgende rapporten van deze boot'+(kind==='xy'?', zonder de fasefilters':'')),
   bar(button('Toepassen',()=>apply(s,always),{class:'primary',id:'report-apply'}),button('Standaardgrafiek',()=>apply(null,false),{disabled:JSON.stringify(spec)===JSON.stringify(base)})),message));
 }
 const hide=(item,id,again)=>{const v=viewOf(item);if(!v.hidden.includes(id))v.hidden.push(id);item.view=v;again();};
 /* ---- tables the user fills in ---- */
 const PRESETS=()=>{const en=cx.lang()!=='nl';return {
  leeg:['Lege tabel',en?'Table':'Tabel',[['','',''],['','',''],['','','']]],
  weer:['Weersverwachting',en?'Forecast':'Weersverwachting',[en?['Time','TWD','TWS','Gust','Comment']:['Tijd','TWD','TWS','Vlagen','Opmerking'],...Array.from({length:4},()=>['','','','',''])]],
  uitslag:['Uitslag',en?'Results':'Uitslag',[en?['Race','Position','Points','Comment']:['Race','Plaats','Punten','Opmerking'],...Array.from({length:3},(_,i)=>[String(i+1),'','',''])]]};};
 function add(items,again){
  const p=PRESETS(),last=items.filter(i=>['day','reg-days'].includes(i.day))[0],make=k=>{const [,title,rows]=p[k],item={id:SL.uid(),at:Date.now(),own:true,title,note:'',...cx.stamp(),blocks:[{type:'table',rows}]};items.splice(last?items.indexOf(last)+1:items.length,0,item);d.remove();again();document.querySelector('[data-item="'+items.indexOf(item)+'"]')?.scrollIntoView?.({block:'center'});};
  const d=PrepDesk.dialog('Eigen tabel toevoegen',h('div',{},help('Je vult de tabel in het rapport zelf in. Je kunt ook cellen uit Excel plakken.'),bar(Object.entries(p).map(([k,x])=>button(x[0],()=>make(k))))));
 }
 function ownTable(item,again){
  const b=item.blocks[0],save=()=>cx.touch(),cell=(r,c)=>{const e=h(r?'td':'th',{contenteditable:'true',spellcheck:'false','aria-label':'Rij '+(r+1)+', kolom '+(c+1),oninput:()=>{b.rows[r][c]=e.textContent;save();},
    onkeydown:x=>{if(x.key==='Enter'){x.preventDefault();e.closest('table').rows[r+1]?.cells[c]?.focus();}},
    onpaste:x=>{x.preventDefault();const t=x.clipboardData?.getData('text/plain')||'';if(/[\t\n]/.test(t.trim())){b.rows=SL.pasteCells(b.rows,r,c,t);save();again();}else{const q=getSelection();if(q.rangeCount){const g=q.getRangeAt(0);g.deleteContents();g.insertNode(document.createTextNode(t));q.collapseToEnd();}else e.textContent+=t;b.rows[r][c]=e.textContent;save();}}},b.rows[r][c]??'');return e;};
  const t=h('table',{class:'tbl own-table'},h('thead',{},h('tr',{},b.rows[0].map((_,c)=>cell(0,c)))),h('tbody',{},b.rows.slice(1).map((row,r)=>h('tr',{},row.map((_,c)=>cell(r+1,c)))))),n=b.rows[0].length;
  const change=f=>()=>{f();save();again();};
  return [h('div',{class:'scroll'},t),h('div',{class:'report-block-tools noprint'},button('+ Rij',change(()=>b.rows.push(Array(n).fill(''))),{disabled:b.rows.length>=200}),button('+ Kolom',change(()=>b.rows.forEach(r=>r.push(''))),{disabled:n>=20}),button('− Laatste rij',change(()=>b.rows.pop()),{disabled:b.rows.length<3||b.rows.at(-1).some(Boolean),title:'Maak de rij eerst leeg'}),button('− Laatste kolom',change(()=>b.rows.forEach(r=>r.pop())),{disabled:n<2||b.rows.some(r=>r.at(-1)),title:'Maak de kolom eerst leeg'}))];
 }
 function blocks(sec,item,render,again){
  if(item.own&&item.blocks[0]?.type==='table'&&item.blocks[0].rows?.[0]){sec.append(...ownTable(item,again));return;}
  for(const {id,index,block} of SL.visibleBlocks(item)){
   if(!id||!['image','table'].includes(block.type)){render(sec,[block]);continue;}
   const box=h('div',{class:'report-block'}),full=item.blocks[index],graph=block.type==='image';render(box,[block]);
   box.append(h('div',{class:'report-block-tools noprint'},...(graph&&!full.chart?[]:[button(graph?'Grafiek aanpassen':'Tabel aanpassen',()=>graph?chartDialog(item,id,full,again):tableDialog(item,id,full,again),graph?{disabled:!cx.ready(),title:cx.ready()?'':'Sla de sessie eerst op bij Analyse'}:{})]),button('Verberg',()=>hide(item,id,again))));sec.append(box);
  }
  const v=viewOf(item),ids=SL.blockIds(item.blocks),n=v.hidden.filter(x=>ids.includes(x)).length;
  if(n)sec.append(h('div',{class:'noprint report-hidden'},help(n+(n===1?' onderdeel is':' onderdelen zijn')+' verborgen.'),button('Weer tonen',()=>{v.hidden=[];item.view=v;again();})));
 }
 return {blocks,add,use};
})();
