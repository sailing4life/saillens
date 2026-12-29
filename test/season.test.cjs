const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM,VirtualConsole}=require('jsdom'),{IDBFactory}=require('fake-indexeddb');
const ctx=vm.createContext({console,structuredClone});
for(const s of ['core','core2','core3','sessionflow','seasondata'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/'+s+'.js'),'utf8'),ctx);
const SL=vm.runInContext('SL',ctx),near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b);
const phase=(o={},v={})=>({day:'2026-06-01',sessionId:'a',boat:'Een',mode:'Upwind',tack:'Port',sails:'J2',race:1,...o,v:{TWS:10,TWA:-42,BSP:7,'BSPpol%':100,'VMG%':100,...v}});

test('season selection: boat, period, race, wind and steady sailing',()=>{
 const ps=[phase(),phase({day:'2026-06-03',boat:'Twee',race:0},{TWS:14}),phase({day:'2026-06-05'},{'VMG%':40}),phase({day:'2026-06-06'},{'VMG%':NaN,'BSPpol%':NaN})];
 const n=f=>SL.seasonSelect(ps,f).length;
 assert.equal(n(),4);assert.equal(n({boat:'Twee'}),1);assert.equal(n({from:'2026-06-03',to:'2026-06-05'}),2);assert.equal(n({race:true}),3);assert.equal(n({twsMin:12}),1);assert.equal(n({twsMax:12}),3);
 assert.equal(n({steady:true}),3,'a slow phase drops out, a phase without targets stays');
});
test('retargeting reproduces targets the day analysis computed with the same polar',()=>{
 const d=SL.demo(),D=SL.analyse(d.raw,{events:d.events,polar:d.polar,cfg:{evOff:2}}),out=SL.retarget(D.phases,SL.makePolar(d.polar.rows,'file'));
 for(const [k,tol]of [['Target_TWA',.6],['Target_BSP',.08],['ΔBSP',.08],['VMG%',1.5]]){
  const diff=D.phases.map((p,i)=>Math.abs(p.v[k]-out[i].v[k])).filter(Number.isFinite);assert.ok(diff.length>50,k);assert.ok(SL.mean(diff)<tol,k+' '+SL.mean(diff));
 }
 const faster=SL.makePolar(d.polar.rows.map(r=>({tws:r.tws,pts:r.pts.map(([a,b])=>[a,b*1.1])})),'file'),plain=SL.makePolar(d.polar.rows.map(r=>({tws:r.tws,pts:r.pts})),'file');
 const up=D.phases.filter(p=>p.mode==='Upwind'),a=SL.retarget(up,plain),b=SL.retarget(up,faster);near(b[0].v['VMG%']*1.1,a[0].v['VMG%'],1e-6);
 assert.equal(up[0].v['VMG%'],D.phases.find(p=>p.mode==='Upwind').v['VMG%'],'stored phases stay untouched');
 const missing=SL.retarget([phase({}, {TWS:NaN})],plain)[0];assert.ok(Number.isNaN(missing.v['VMG%']));
});
test('a link that only exists between days disappears within days',()=>{
 const ps=[];for(let d=0;d<4;d++)for(let i=0;i<20;i++)ps.push(phase({sessionId:'d'+d},{X:d*10+(i%5),Y:d*10+((i*3)%7)}));
 const x=p=>p.v.X,y=p=>p.v.Y;assert.ok(SL.corr(ps.map(x),ps.map(y))>.9);assert.ok(Math.abs(SL.withinDayCorr(ps,x,y).r)<.25);assert.equal(SL.withinDayCorr(ps,x,y).days,4);
 assert.ok(Number.isNaN(SL.withinDayCorr(ps.slice(0,20),x,y).r),'one day has no between-day effect to remove');
});
test('identical polars count once, different ones are reported',()=>{
 const rows=[{tws:10,pts:[[40,7],[90,8]]}],loaded=SL.makePolar(rows,'file').rows;
 assert.equal(SL.polarKey(rows),SL.polarKey(loaded));
 assert.equal(SL.dayPolars([{polar:'a',recipe:{polarRows:rows}},{polar:'a',recipe:{polarRows:loaded}}]).mixed,false);
 assert.equal(SL.dayPolars([{polar:'a'},{polar:'b'}]).mixed,true);
});

const html=fs.readFileSync(path.join(__dirname,'../SailLens.html'),'utf8'),pause=ms=>new Promise(r=>setTimeout(r,ms));
async function app(){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const w=new JSDOM(html,{url:'https://saillens.test',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.indexedDB=new IDBFactory();w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;for(const k of ['Float64Array','Uint8Array','Uint32Array','Int8Array','Int16Array','Int32Array'])w[k]=global[k];
  Object.defineProperty(w,'crypto',{value:crypto});w.matchMedia=()=>({matches:false,addEventListener(){}});
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({measureText:t=>({width:String(t).length*7})},{get:(x,k)=>x[k]||(()=>{}),set:(x,k,v)=>(x[k]=v,true)});
 }}).window,$=s=>w.document.querySelector(s);for(let n=0;n<200&&!$('#new-boat-name');n++)await pause(10);
 return {w,$,errors,run:c=>w.eval(c),pick:(s,v)=>{$(s).value=v;$(s).dispatchEvent(new w.Event('change',{bubbles:true}));},close:()=>w.close()};
}
const seed=`(()=>{const d=SL.demo(),D=SL.analyse(d.raw,{events:d.events,polar:d.polar,cfg:{evOff:2}});const shift=(rec,days,polar)=>{const ms=days*864e5;rec.id+=days;rec.start+=ms;rec.end+=ms;rec.date=new Date(rec.start).toISOString().slice(0,10);rec.phases.forEach(p=>p.t+=ms);rec.polar=polar;return rec;};
 const make=boat=>SL.dayRecord(D,{boat},{});SL.seasonMerge(A.S,[shift(make('Een'),0,'p1'),shift(make('Een'),1,'p2'),shift(make('Twee'),2,'p1')]);seasonChanged(false);Boats.choose('twee');const per=A.SP.length;Boats.choose('een');show('season');return per;})()`;
test('season graphs work without a loaded log, follow their filters and leave the day alone',async()=>{
 const a=await app();try{
  const per=a.run(seed);assert.equal(a.run('A.D'),null);
  const tabs=()=>[...a.w.document.querySelectorAll('#analysis-tools button')];assert.equal(tabs().length,7);
  for(const [i,sel]of [[1,'#t-season canvas'],[2,'.pivot-table tbody tr'],[3,'#t-season .lab canvas'],[4,'.target-table'],[5,'.corr']]){tabs()[i].click();assert.ok(a.$(sel),sel);assert.equal(tabs()[i].getAttribute('aria-current'),'page');assert.equal(a.run('A.scope'),'day');assert.equal(a.run('A.SP.length'),per*2);}
  tabs()[1].click();assert.equal(a.$('#season-boat'),null,'the season holds one boat');
  const shown=()=>Number(a.$('#season-count strong').textContent.split(' ')[0]);const both=shown();assert.ok(both>0&&both<=per*2);
  assert.ok(a.$('#season-polar-note'),'different polars are pointed out');
  const dayRows=()=>a.$('#t-season tr.click');dayRows().click();assert.equal(a.run('SeasonLab.state.filter.from'),a.run('SeasonLab.state.filter.to'));assert.ok(shown()<both);assert.equal(a.$('#season-polar-note'),null);
  assert.ok(a.$('#season-polar').options.length>=2);a.pick('#season-polar','0');assert.notEqual(a.run('SeasonLab.state.polar'),'day');
  a.pick('#season-twsMin','99');assert.equal(shown(),0);assert.match(a.$('#t-season').textContent,/Geen fases binnen deze filters/);
  tabs()[5].click();a.run("SeasonLab.state.filter={steady:true};show('season')");a.pick('#xy-by','Day');a.pick('#xy-mode','Downwind');assert.ok(a.$('#t-season canvas'));
  assert.equal(a.run('A.xst'),undefined,'season settings are separate from the day graph');
  tabs()[0].click();assert.match(a.$('#t-season').textContent,/Seizoensbestand/);
  a.run("A.S=SL.newSeason();SeasonLab.state.view='xy';seasonChanged(false);show('season')");assert.match(a.$('#t-season').textContent,/Seizoensbestand/);assert.ok(a.$('#analysis-tools').hidden);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
