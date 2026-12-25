const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const {IDBFactory}=require('fake-indexeddb');
const html=fs.readFileSync(require('node:path').join(__dirname,'../SailLens.html'),'utf8');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
/* The demo day with phases, on a given screen. */
async function app(){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const w=new JSDOM(html,{url:'https://saillens.test',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.indexedDB=new IDBFactory();w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;for(const k of ['Float64Array','Uint8Array','Uint32Array','Int8Array','Int16Array','Int32Array'])w[k]=global[k];
  Object.defineProperty(w,'crypto',{value:crypto});w.matchMedia=()=>({matches:false,addEventListener(){}});w.scrollTo=()=>{};
  w.HTMLCanvasElement.prototype.toDataURL=()=>'data:image/png;base64,dGVzdA==';
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({measureText:t=>({width:String(t).length*7})},{get:(x,k)=>x[k]||(()=>{}),set:(x,k,v)=>(x[k]=v,true)});
 }}).window,$=s=>w.document.querySelector(s),all=s=>[...w.document.querySelectorAll(s)],run=c=>w.eval(c);
 const until=async f=>{for(let n=0;n<300&&!f();n++)await pause(10);assert.ok(f(),String(f));};
 await until(()=>$('#new-boat-name'));
 all('button').find(b=>b.textContent==='Bekijk voorbeeld').click();await until(()=>run('A.tab')==='replay');
 run('STUDIO.generate(SL.phaseDefaults(A.cfg),false,true)');await run('STUDIO.publish()');
 const button=(name,inside='body')=>{const b=all(inside+' button').find(b=>b.textContent===name&&!b.closest('[hidden]'));assert.ok(b,'Button: '+name);return b;};
 const fill=(s,v)=>{$(s).value=v;$(s).dispatchEvent(new w.Event('change',{bubbles:true}));};
 return {w,$,all,run,errors,until,button,fill,go:t=>$(`#session-nav [data-tab="${t}"]`).click(),count:()=>parseInt($('.dock-count').textContent),close:()=>w.close()};
}

const tabs=a=>a.all('.sheet').map(s=>(s.classList.contains('on')?'*':'')+s.querySelector('.sheet-open span').textContent);
const sheet=(a,name)=>{const s=a.all('.sheet-open').find(b=>b.textContent===name);assert.ok(s,name+' in '+tabs(a));return s;};
const plus=(a,name)=>{a.$('#sheets-add').click();a.button(name,'.sheet-menu').click();};
async function twoXY(){
 const a=await app();a.go('xy');plus(a,'XY-grafiek');
 a.fill('#xy-x','absTWA');a.fill('#xy-y','BSP');return a;
}
test('every XY tab keeps its own axes when switching, also past other screens',async()=>{
 const a=await twoXY();try{
  assert.equal(tabs(a).at(-1),'*BSP tegen |TWA|');
  sheet(a,'VMG % tegen |Heel|').click();assert.equal(a.$('#xy-x').value,'abs_heel');
  a.go('polar');a.go('replay');a.go('report');
  sheet(a,'BSP tegen |TWA|').click();assert.deepEqual([a.$('#xy-x').value,a.$('#xy-y').value],['absTWA','BSP']);
  a.go('perf');a.go('xy');assert.equal(a.$('#xy-x').value,'absTWA','the menu returns to the XY tab used last');
  assert.equal(tabs(a).filter(t=>/tegen/.test(t)).length,2,'and opens no third one');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a closed tab comes back with its settings, and a copy stands on its own',async()=>{
 const a=await twoXY();try{
  a.$('.sheet.on .sheet-close').click();assert.ok(!tabs(a).some(t=>/BSP tegen/.test(t)));assert.equal(a.$('#xy-x').value,'abs_heel');
  plus(a,'Heropen BSP tegen |TWA|');assert.equal(a.$('#xy-x').value,'absTWA');
  plus(a,'Kopie van BSP tegen |TWA|');assert.equal(tabs(a).find(t=>t[0]==='*'),'*BSP tegen |TWA| (2)');
  a.fill('#xy-y','VMG%');sheet(a,'BSP tegen |TWA|').click();assert.equal(a.$('#xy-y').value,'BSP','the original did not change');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a filter holds for all tabs, unless a tab has its own',async()=>{
 const a=await twoXY();try{
  const total=a.count();a.fill('#analysis-tack','Port');const port=a.count();assert.ok(port<total);
  sheet(a,'VMG % tegen |Heel|').click();assert.equal(a.count(),port,'shared');
  a.$('#sheet-filter').click();a.fill('#analysis-tack','Stbd');const stbd=a.count();assert.equal(port+stbd,total);
  sheet(a,'BSP tegen |TWA|').click();assert.equal(a.$('#analysis-tack').value,'Port');assert.equal(a.count(),port);
  sheet(a,'VMG % tegen |Heel| · SB').click();assert.equal(a.count(),stbd);
  assert.equal(a.run('WF.snapshot().analysisFilter.tack'),'Port','saved as the filter of the session');
  a.go('replay');assert.equal(a.run('WF.session.analysisFilter.tack'),'Port','other screens do not get the filter of one tab');
  sheet(a,'VMG % tegen |Heel| · SB').click();a.$('#sheet-filter').click();assert.equal(a.count(),port,'follows the others again');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('two tabs side by side share the selection and keep their own settings',async()=>{
 const a=await twoXY();try{
  a.$('#sheets-split').click();a.button('VMG % tegen |Heel|','.sheet-menu').click();
  const panes=()=>a.all('#panes.split>.tabpane').filter(p=>!p.hidden);
  assert.equal(panes().length,2);assert.equal(a.all('#t-xy').length,1,'only the active one has the ids');assert.equal(a.all('.dock').length,1);assert.equal(a.all('.analysis-strip').length,1);
  assert.equal(new Set(a.all('[id]').map(e=>e.id)).size,a.all('[id]').length,'no double ids');
  const other=a.$('.beside');other.dispatchEvent(new a.w.MouseEvent('pointerdown',{bubbles:true}));
  assert.equal(a.$('#t-xy'),other);assert.equal(a.$('#xy-x').value,'abs_heel');assert.equal(a.run('A.xst.x'),'abs_heel');
  a.fill('#xy-y','BSPpol%');assert.equal(panes().length,2);
  a.$('.beside').dispatchEvent(new a.w.MouseEvent('pointerdown',{bubbles:true}));assert.deepEqual([a.$('#xy-x').value,a.$('#xy-y').value],['absTWA','BSP']);
  a.all('.dock tbody tr')[1].click();assert.equal(a.run('Link.chosen().length'),1);
  a.$('.beside').dispatchEvent(new a.w.MouseEvent('pointerdown',{bubbles:true}));assert.match(a.$('.dock-count').textContent,/· 1 geselecteerd/);
  a.go('polar');assert.equal(panes().length,0,'another tab has the full width');
  sheet(a,'BSP tegen |TWA|').click();assert.equal(panes().length,2,'and the pair is still there');
  a.$('#sheets-split').click();assert.equal(panes().length,0);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a chart in the report is redrawn without touching the tabs',async()=>{
 const a=await twoXY();try{
  a.$('#t-xy .report-add').click();a.fill('#xy-y','VMG');sheet(a,'VMG % tegen |Heel|').click();const before=tabs(a).slice();
  a.go('report');await a.until(()=>a.run("WF.session.reportItems.some(i=>i.day)"));
  const item="WF.session.reportItems.find(i=>i.tab==='xy')";assert.equal(a.run(item+'.settings.sheets'),undefined,'the tabs are not copied into the report');
  a.run(`STUDIO.refreshReport(${item})`);assert.equal(a.run('A.tab'),'report');assert.equal(a.run(item+'.history.length'),1);assert.equal(a.run(item+'.settings.xst.y'),'BSP','redrawn as it was added');
  assert.deepEqual(tabs(a).filter(t=>/tegen/.test(t)).map(t=>t.replace('*','')),before.filter(t=>/tegen/.test(t)).map(t=>t.replace('*','')));
  sheet(a,'VMG tegen |TWA|').click();assert.equal(a.$('#xy-y').value,'VMG');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('tabs are saved with the session, checked when read, and carried to a day without tabs',async()=>{
 const a=await twoXY();try{
  a.$('.sheet.on .sheet-open').dispatchEvent(new a.w.MouseEvent('dblclick',{bubbles:true}));const input=a.$('.sheet-name');input.value='Mijn grafiek';input.dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  assert.ok(tabs(a).includes('*Mijn grafiek'));
  a.$('#sheet-filter').click();a.fill('#analysis-tack','Port');
  const saved=a.run('JSON.stringify(WF.snapshot().ui.sheets)');
  a.run(`Sheets.before();Sheets.load(${saved})`);a.run("show('xy')");assert.ok(tabs(a).includes('*Mijn grafiek'));assert.equal(a.$('#xy-x').value,'absTWA');assert.equal(a.$('#analysis-tack').value,'Port');
  a.run("Sheets.before();Sheets.load(undefined)");a.run("show('xy')");assert.ok(tabs(a).includes('*Mijn grafiek'),'carried to the next day');
  a.run("Sheets.before();Sheets.load({list:[{id:'x',view:'nope'},{id:'y',view:'xy',set:null},{id:'y',view:'perf'}],active:'z',pair:['y','q']})");a.run("show('xy')");
  assert.equal(tabs(a).length,1);assert.equal(a.run('Sheets.doc.pair'),null);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
