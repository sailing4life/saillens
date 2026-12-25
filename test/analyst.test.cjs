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
test('one selection of phases is shared by the charts and the table, and can be left out and put back',async()=>{
 const a=await app();try{
  a.go('perf');const total=a.count();assert.ok(total>20);
  const rows=()=>a.all('.dock tbody tr');rows()[0].click();
  rows()[3].dispatchEvent(new a.w.MouseEvent('click',{bubbles:true,shiftKey:true}));
  assert.match(a.$('.dock-count').textContent,/· 4 geselecteerd/);
  assert.equal(a.all('.dock tr.stat').length,3,'all, selection and the difference');
  const keys=a.run('Link.chosen().map(p=>p.i).join()');
  a.go('xy');assert.equal(a.run('Link.chosen().map(p=>p.i).join()'),keys,'the selection follows to the next chart');
  a.button('Alleen selectie').click();assert.equal(rows().length,4);
  const xy=a.count();a.$('#phases-exclude').click();
  await a.until(()=>a.$('#phases-restore'));
  assert.equal(a.count(),xy-4);assert.equal(a.run('WF.session.phaseCuts?.length??0')>=0,true);
  assert.equal(a.run('A.tab'),'xy','the screen stays open');
  a.$('#phases-restore').click();await a.until(()=>!a.$('#phases-restore'));assert.equal(a.count(),xy);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('the averages under the selection are those of the selected phases',async()=>{
 const a=await app();try{
  a.go('perf');a.all('.dock tbody tr')[1].click();a.all('.dock tbody tr')[2].dispatchEvent(new a.w.MouseEvent('click',{bubbles:true,ctrlKey:true}));
  assert.equal(a.run('Link.chosen().length'),2);
  const at=a.all('.dock thead tr:first-child th').findIndex(th=>th.textContent.startsWith('BSP'));
  const shown=+a.$('.dock tr.stat.sel').cells[at-4].textContent,want=a.run("SL.mean(Link.chosen().map(p=>p.v.BSP))");
  assert.ok(Math.abs(shown-want)<.006,shown+' '+want);
  const diff=+a.$('.dock tr.stat.diff').cells[at-4].textContent,rest=a.run("SL.mean(Link.phases.filter(p=>!Link.chosen().includes(p)).map(p=>p.v.BSP))");
  assert.ok(Math.abs(diff-(want-rest))<.006);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('leg and wind strength filters hold for every chart and are cleared together',async()=>{
 const a=await app();try{
  a.go('perf');const total=a.count(),leg=a.run("A.D.phases.find(p=>p.raceLeg!=='-'&&p.mode==='Upwind').raceLeg");
  a.fill('#analysis-leg',leg);assert.ok(a.count()<total);assert.ok(a.run(`Link.phases.every(p=>p.raceLeg==='${leg}')`));
  a.fill('#analysis-leg','');const mid=a.run('SL.quant(Link.phases.map(p=>p.v.TWS),.5)').toFixed(1);
  a.fill('#analysis-twsMin',mid);const above=a.count();assert.ok(a.run(`Link.phases.every(p=>p.v.TWS>=${mid})`));
  a.fill('#analysis-twsMin','');a.fill('#analysis-twsMax',mid);assert.ok(a.run(`Link.phases.every(p=>p.v.TWS<=${mid})`));assert.ok(above+a.count()>=total);
  a.button('Filters wissen').click();assert.equal(a.count(),total);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('compare groups: counts add up, a split gives the difference, and a group selects its phases',async()=>{
 const a=await app();try{
  a.go('pivot');a.fill('#pivot-by','TWS bin');a.fill('#pivot-min','1');
  const body=()=>a.all('.pivot-table table')[0].tBodies[0].rows,n=r=>+r.cells[1].textContent,rows=[...body()];
  assert.equal(rows.slice(0,-1).reduce((s,r)=>s+n(r),0),n(rows.at(-1)));
  const want=n(body()[0]);body()[0].click();assert.equal(a.run('Link.chosen().length'),want);
  a.fill('#pivot-split','Tack');const heads=a.all('.pivot-table table')[1].tHead.textContent;assert.match(heads,/BB − SB/);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a chart goes to the report together with the conclusion that was typed beside it',async()=>{
 const a=await app();try{
  a.go('pivot');a.$('#t-pivot .report-add').click();await a.until(()=>a.$('.note-pop textarea'));
  a.$('.note-pop textarea').value='J2 beter boven 12 kn';a.$('.note-pop textarea').dispatchEvent(new a.w.Event('input',{bubbles:true}));a.$('.note-pop textarea').dispatchEvent(new a.w.Event('change',{bubbles:true}));
  a.button('Klaar','.note-pop').click();assert.equal(a.$('.note-pop'),null);
  assert.equal(a.run('WF.session.reportItems.at(-1).note'),'J2 beter boven 12 kn');
  a.$('#t-pivot .report-add').click();await a.until(()=>a.$('.note-pop'));a.button('Ongedaan maken','.note-pop').click();
  assert.equal(a.run('WF.session.reportItems.length'),1);
  a.go('report');await a.until(()=>a.run('WF.session.reportItems.some(i=>i.day)'));
  assert.equal(a.run("WF.session.reportItems.filter(i=>!i.day).map(i=>i.note).join()"),'J2 beter boven 12 kn','the day report joins the chart that was added first');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a chart added from the dark screen is drawn in the light colours, and the screen stays dark',async()=>{
 const a=await app();try{
  const root=a.w.document.documentElement,seen=[];a.w.HTMLCanvasElement.prototype.toDataURL=()=>{seen.push(root.dataset.theme);return 'data:image/png;base64,dGVzdA==';};
  a.go('perf');for(let n=0;n<3&&root.dataset.theme!=='dark';n++)a.$('#theme').click();assert.equal(root.dataset.theme,'dark');
  a.$('#t-perf .report-add').click();await a.until(()=>a.$('.note-pop'));
  assert.equal(seen.length,1,'the four charts are one picture');assert.ok(seen.every(t=>t==='light'),seen.join());assert.equal(root.dataset.theme,'dark');assert.equal(a.run('A.tab'),'perf');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
