const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM,VirtualConsole}=require('jsdom'),{IDBFactory}=require('fake-indexeddb');
const ctx=vm.createContext({console,structuredClone});
for(const s of ['core','core2','core3','sessionflow','seasondata','targetadvice'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/'+s+'.js'),'utf8'),ctx);
const SL=vm.runInContext('SL',ctx),near=(a,b,t)=>assert.ok(Math.abs(a-b)<=t,a+' vs '+b);
const rows=[6,8,10,12,14].map(w=>({tws:w,pts:[[0,0],[42,5+w*.2],[60,6+w*.2],[90,7+w*.2],[120,7+w*.25],[145,4+w*.4],[180,3+w*.35]],tu:[42,5+w*.2],td:[145,4+w*.4]}));
/* Days sailed at a known VMG and angle relative to the polar, with noise that averages out. */
const sail=(P,{days=6,vmg=.93,da=3,skew=0,tws=10,mode='Upwind'}={})=>{const out=[];for(let d=0;d<days;d++)for(const tack of ['Port','Stbd'])for(let i=0;i<24;i++){
 const w=tws-1+(i%5)*.5,t=mode==='Upwind'?P.up(w):P.dn(w),a=t.twa+da+(tack==='Port'?skew/2:-skew/2),v=t.bsp*Math.abs(Math.cos(t.twa*Math.PI/180))*vmg*(1+[-.01,0,.01][i%3]);
 out.push({sessionId:'d'+d,t:d*864e5+(tack==='Port'?0:36e5)+i*40000,dur:30,mode,tack,v:{TWS:w,TWA:tack==='Port'?-a:a,BSP:v/Math.abs(Math.cos(a*Math.PI/180)),Heel:20}});}return out;};
test('the advice finds what was sailed, from a polar that is far off',()=>{
 const P=SL.makePolar(rows,'file');
 for(const mode of ['Upwind','Downwind'])for(const [vmg,da] of [[.88,4],[1.09,-3]]){
  const r=SL.targetAdvice(sail(P,{vmg,da,mode}),P).find(r=>r.mode===mode&&r.tws===10);
  assert.equal(r.level,'good');assert.equal(r.days,6);near(r.vmg/r.now.vmg,vmg,.012);near(r.twa-r.now.twa,da,.4);
 }
});
test('few days stay near the polar and contradicting days are not trusted',()=>{
 const P=SL.makePolar(rows,'file'),at=ps=>SL.targetAdvice(ps,P).find(r=>r.mode==='Upwind'&&r.tws===10);
 const one=at(sail(P,{days:1,vmg:.88})),six=at(sail(P,{days:6,vmg:.88}));assert.equal(one.level,'thin');assert.ok(one.vmg>six.vmg);
 const odd=[...sail(P,{days:1,da:-7}),...sail(P,{days:1,da:7}).map(p=>({...p,sessionId:'x'}))];assert.equal(at(odd).level,'thin');
 near(at(sail(P,{skew:6})).tackGap,6,.2);near(at(sail(P,{skew:6,da:0})).twa,42,.3);
 assert.ok(SL.targetAdvice(sail(P),P).filter(r=>r.tws===14).every(r=>r.level==='none'&&r.twa===r.now.twa));
 assert.equal(SL.targetAdvice([],P).filter(r=>r.days).length,0);
});
test('chosen targets survive export and re-import and leave the rest of the polar alone',()=>{
 const next=SL.applyTargets(rows,[{mode:'Upwind',tws:10,twa:45,bsp:6.4},{mode:'Downwind',tws:12,twa:150,bsp:8.1}]),text=SL.targetPolarText(next),P=SL.makePolar(SL.parsePolar(text),'file');
 near(P.up(10).twa,45,1e-6);near(P.up(10).bsp,6.4,1e-6);near(P.dn(12).twa,150,1e-6);near(P.dn(12).bsp,8.1,1e-6);
 near(P.up(8).twa,42,1e-6);near(P.bsp(10,90),9,1e-6);assert.match(text,/TwaUp\tBspUp/);assert.equal(rows[2].pts.length,7);
 // Without named target columns the best VMG on the curve is the target.
 const plain=rows.map(({tws,pts})=>({tws,pts:pts.slice(1)})),low=SL.applyTargets(plain,[{mode:'Upwind',tws:10,twa:44,bsp:6}]),r=SL.makePolar(low.map(({tws,pts})=>({tws,pts})),'file').rows.find(r=>r.tws===10);
 assert.ok(r.up.vmg<=6*Math.cos(44*Math.PI/180)*1.01);
});
test('the target screen saves to the boat and the previous polar can be restored',async()=>{
 const errors=[],console2=new VirtualConsole();console2.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(fs.readFileSync(path.join(__dirname,'../SailLens.html'),'utf8'),{runScripts:'dangerously',url:'http://localhost/',pretendToBeVisual:true,virtualConsole:console2,beforeParse(w){
  Object.defineProperty(w,'indexedDB',{value:new IDBFactory()});Object.defineProperty(w,'crypto',{value:require('node:crypto').webcrypto});w.structuredClone=structuredClone;w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};w.fetch=async()=>{throw new Error('offline');};
  w.HTMLDialogElement&&(w.HTMLDialogElement.prototype.showModal=function(){this.open=true;});
  const c=new Proxy({},{get:(_,k)=>k==='measureText'?()=>({width:10}):k==='createLinearGradient'?()=>({addColorStop(){}}):()=>{},set:()=>true});w.HTMLCanvasElement.prototype.getContext=()=>c;}});
 const w=dom.window,$=s=>w.document.querySelector(s),wait=async f=>{for(let n=0;n<300;n++){if(await f())return;await new Promise(r=>setTimeout(r,20));}throw new Error('timeout '+$('#banner')?.textContent);};
 try{
  await wait(()=>$('#new-boat-name'));$('#new-boat-name').value='Testboot';$('#new-boat-name').dispatchEvent(new w.Event('input',{bubbles:true}));
  [...w.document.querySelectorAll('button')].find(b=>b.textContent==='Boot toevoegen').click();await wait(()=>w.eval('WF.library.boats.length===1'));
  const P=SL.makePolar(rows,'file'),ps=sail(P,{vmg:.9});w.orcRows=JSON.parse(JSON.stringify(rows));w.sailed=JSON.parse(JSON.stringify(ps.map(p=>({...p,day:'2026-06-0'+(1+ +p.sessionId.slice(1)),boat:'Testboot',sails:'J1',v:{...p.v,'VMG%':90,'BSPpol%':95}}))));
  w.eval("WF.library.boats[0].polar={rows:orcRows,src:'file'};WF.library.boats[0].polarName='orc.txt';A.S.days=[...new Set(sailed.map(p=>p.sessionId))].map((id,i)=>({id,date:'2026-06-0'+(i+1),boat:'Testboot',keys:[],phases:[],mans:[]}));A.SP=sailed;SeasonLab.open('targets')");
  assert.match($('#t-season').textContent,/tegenover orc\.txt, uit 6 dagen/);
  const box=$('[aria-label="BSP aan de wind 10 kn"]');box.value='6.33';box.dispatchEvent(new w.Event('change'));$('#targets-save').click();
  await wait(()=>/opgeslagen in de polar/.test($('#banner').textContent));
  assert.equal(w.eval("SL.makePolar(WF.library.boats[0].polar.rows,'file').up(10).bsp"),6.33);assert.match(w.eval('WF.library.boats[0].polarName'),/^Targets /);
  w.eval("show('boat')");[...w.document.querySelectorAll('button')].find(b=>b.textContent==='Vorige polar terugzetten').click();
  await wait(()=>w.eval("WF.library.boats[0].polarName==='orc.txt'"));assert.equal(w.eval("SL.makePolar(WF.library.boats[0].polar.rows,'file').up(10).bsp"),7);
  await w.eval('WF.persist()');await new Promise(r=>setTimeout(r,400));assert.deepEqual(errors,[]);
 }finally{w.close();}
});
