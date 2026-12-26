const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM,VirtualConsole}=require('jsdom'),{IDBFactory}=require('fake-indexeddb');
const ctx=vm.createContext({console,structuredClone});
for(const s of ['core','core2','core3','sessionflow','seasondata','reportdraft','regattadata'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/'+s+'.js'),'utf8'),ctx);
const SL=vm.runInContext('SL',ctx),same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const KEYS=['TWS','TWA','BSP','VMG','VMG%','BSP_trg%','ΔTWA','ΔBSP','ΔVMG','ΔVMG%','abs_heel','Forestay'];
/* One day: phases on alternating tacks in groups of five, VMG% = level + wave + side on port. */
function day(date,{desc='',type='Racing',races=[1],tws=10,level=100,side=0,n=30,boat='Een',m=0}={}){
 const t0=Date.parse(date+'T10:00:00Z'),phases=[];
 for(const r of races)for(let i=0;i<n;i++){const port=Math.floor(i/5)%2===0,w=tws+(i%4)*.2,v=level+Math.sin(i*2.4)*1.2+(port?side/2:-side/2);
  phases.push({t:t0+(r*100+i)*60000,d:30,m,k:port?0:1,s:'J2',r:String(r),l:i<n/2?1:2,x:0,v:[w,port?-42:42,7*v/100,5.2*v/100,v,v,0,0,0,v-100,20,30]});}
 return {id:boat+date,boat,date,desc,location:'NotSet',dayType:type,polar:'p',keys:KEYS,sum:{},phases,mans:[],start:phases[0]?.t,end:phases.at(-1)?.t};
}
test('race days close together are one event, named by what the days have in common',()=>{
 const g=SL.regattaGroups([day('2026-08-03',{desc:'Practice race copa del rey area bravo',type:'Training'}),day('2026-08-06',{desc:'Race 4 and 5&#13;&#10;',races:[1,2]}),day('2026-08-07',{desc:'day 4 Copa del Rey',races:[1,3]}),day('2026-08-08',{desc:'Copa Del Rey day 5'}),day('2026-05-11'),day('2026-08-07',{boat:'Twee'})]);
 assert.equal(g.length,1);assert.equal(g[0].name,'Copa del Rey 2026');same(g[0].raceDays,['Een2026-08-06','Een2026-08-07','Een2026-08-08']);assert.equal(g[0].days.length,4,'the training day belongs to it, but is not ticked');
 assert.equal(SL.regattaGroups([day('2026-05-11')]).length,0);assert.equal(SL.regattaGroups([day('2026-05-11')],1)[0].name,'2026-05-11','an unset location is not a place');
});
test('races are numbered through the event, by the description or by hand',()=>{
 const days=[day('2026-08-06',{desc:'Race 4 and 5',races:[1,2]}),day('2026-08-07',{races:[1,3]}),day('2026-08-08')],no=f=>SL.regattaRaces(days,f).map(r=>r.no);
 same(no(),[4,5,6,7,8]);same(no({[days[1].id]:9}),[4,5,9,10,11]);
 const pool=SL.regattaPool(days,SL.regattaRaces(days));same([...new Set(pool.map(p=>p.raceLeg))],['R4L1','R4L2','R5L1','R5L2','R6L1','R6L2','R7L1','R7L2','R8L1','R8L2']);
});
test('a difference counts only in the same wind and above the scatter',()=>{
 const pool=(...days)=>SL.seasonPool({days}),a=pool(day('2026-08-06',{level:103})),b=pool(day('2026-08-07'));
 const x=SL.sameWind(a,b,'VMG%');assert.ok(Math.abs(x.d-3)<.01);assert.ok(x.clear);assert.equal(SL.sameWind(b,pool(day('2026-08-08',{level:100.2})),'VMG%').clear,false);
 assert.equal(SL.sameWind(a,pool(day('2026-08-08',{tws:16})),'VMG%'),null,'no shared wind, no comparison');
});
const report=(days,o={})=>{const races=SL.regattaRaces(days),pool=SL.regattaPool(days,races);return SL.regattaDraft({days,races,pool,starts:SL.regattaStarts(days,races),turns:SL.regattaTurns(days,pool,true),before:o.before||null},o);};
test('the draft names a side that returns every day, and leaves a changing one alone',()=>{
 const every=report([day('2026-08-06',{side:-4}),day('2026-08-07',{side:-5}),day('2026-08-08',{side:-3})]);
 assert.match(every['reg-tack-upwind'][0],/starboard was better on each of the 3 days, 4\.\d% VMG/);assert.match(every['reg-notes'].join('\n'),/For the next regatta:\n- Check the wind angle calibration/);
 const mixed=report([day('2026-08-06',{side:-4}),day('2026-08-07',{side:4})]);assert.match(mixed['reg-tack-upwind'][0],/changes from day to day/);
 assert.match(report([day('2026-08-06',{side:-4}),day('2026-08-07',{side:-5})],{lang:'nl'})['reg-tack-upwind'][0],/stuurboord op beide dagen beter/);
});
test('progress is only claimed in the same wind and with one polar',()=>{
 const better=[day('2026-08-06',{level:96}),day('2026-08-07',{level:100})];
 assert.match(report(better)['reg-perday-upwind'].join(' '),/4\.0% better on 7 Aug than on 6 Aug/);assert.equal(report(better,{comparable:false})['reg-perday-upwind'],undefined);
 assert.match(report([better[0],day('2026-08-07',{tws:16})])['reg-perday-upwind'].join(' '),/not sailed in the same wind/);
 const old={name:'Mei',phases:SL.seasonPool({days:[day('2026-05-11',{level:90})]})};assert.match(report(better,{before:old})['reg-before'][0],/kn higher than at Mei/);
 const two=[day('2026-08-06',{races:[1]}),day('2026-08-07',{tws:14,level:112})],flat={name:'Mei',phases:SL.seasonPool({days:[day('2026-05-11',{level:112}),day('2026-05-12',{tws:14})]})};
 assert.match(report(two,{before:flat})['reg-before'][0],/only differs clearly around 10 kn \(-0\.62 kn, against 30 phases then\) and 14 kn \(\+0\.62/);
});
test('stored starts can be measured against another polar',()=>{
 const d=SL.demo(),D=SL.analyse(d.raw,{events:d.events,polar:d.polar,cfg:{evOff:2}}),rec=SL.dayRecord(D,{boat:'Een'},{});assert.ok(rec.starts.length);
 const races=SL.regattaRaces([rec]),own=SL.regattaStarts([rec],races),again=SL.regattaStarts([rec],races,SL.makePolar(d.polar.rows,'file')),fast=SL.regattaStarts([rec],races,SL.makePolar(d.polar.rows.map(r=>({tws:r.tws,pts:r.pts.map(([a,b])=>[a,b*1.25])})),'file'));
 for(const [i,s]of own.entries()){for(const k of ['pct','pre','post'])if(Number.isFinite(s[k])){assert.ok(Math.abs(s[k]-again[i][k])<3,k+' '+s[k]+' '+again[i][k]);assert.ok(Math.abs(again[i][k]/1.25-fast[i][k])<.5);}}
 const S=SL.newSeason();SL.seasonMerge(S,[rec]);assert.equal(SL.seasonMerge(S,[{...structuredClone(rec),starts:undefined}]).same,1,'an older backup without starts is the same day');
});
test('a stored report that is not one is refused',()=>{
 assert.equal(SL.regattaDoc({id:'x'}),null);assert.equal(SL.regattaDoc(null),null);assert.equal(SL.regattaDoc({id:'x',days:[1],items:[]}),null);
 const doc=SL.regattaDoc({id:'x',days:['a'],items:[{blocks:[]},'nee'],opts:[],title:7});assert.equal(doc.items.length,1);assert.equal(doc.title,'7');same(doc.opts,{});
});

const html=fs.readFileSync(path.join(__dirname,'../SailLens.html'),'utf8'),pause=ms=>new Promise(r=>setTimeout(r,ms));
async function app(idb=new IDBFactory()){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const w=new JSDOM(html,{url:'https://saillens.test',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.indexedDB=idb;w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;for(const k of ['Float64Array','Uint8Array','Uint32Array','Int8Array','Int16Array','Int32Array'])w[k]=global[k];
  Object.defineProperty(w,'crypto',{value:crypto});w.matchMedia=()=>({matches:false,addEventListener(){}});
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({measureText:t=>({width:String(t).length*7})},{get:(x,k)=>x[k]||(()=>{}),set:(x,k,v)=>(x[k]=v,true)});w.HTMLCanvasElement.prototype.toDataURL=()=>'data:image/png;base64,AA==';
 }}).window,$=s=>w.document.querySelector(s);for(let n=0;n<200&&!$('#new-boat-name');n++)await pause(10);
 const until=async f=>{for(let n=0;n<300;n++){if(f())return;await pause(20);}throw new Error('timeout '+f);};
 return {w,$,errors,until,run:c=>w.eval(c),button:t=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===t),close:()=>w.close()};
}
test('from season to report: make, check a text, renew, reopen and remove',async()=>{
 const a=await app();try{
  a.w.days=[day('2026-08-06',{desc:'Race 4 and 5',races:[1,2],side:-4}),day('2026-08-07',{desc:'Testcup dag 2',side:-4}),day('2026-08-08',{desc:'Testcup dag 3',side:-4}),day('2026-05-11',{level:92})];
  a.run("SL.seasonMerge(A.S,window.days);seasonChanged(false);SeasonLab.open('report')");assert.match(a.$('#t-season').textContent,/Testcup 2026/);
  const before=a.run('JSON.stringify([A.D,A.scope,A.SP.length,A.filt])');
  a.button('Rapport maken…').click();assert.equal(a.w.document.querySelectorAll('.regatta-days input:checked').length,3);assert.equal(a.$('#regatta-before').value,'Een2026-05-11','the event before it is offered');
  a.$('#regatta-make').click();await a.until(()=>a.run('Regatta.state.doc'));
  const keys=()=>a.run('Regatta.state.doc.items.map(i=>i.day)');assert.equal(keys()[0],'reg-notes');for(const k of ['reg-days','reg-trend','reg-races','reg-before','reg-perday-upwind','reg-wind-upwind','reg-tack-upwind'])assert.ok(keys().includes(k),k);
  assert.equal(a.run('JSON.stringify([A.D,A.scope,A.SP.length,A.filt])'),before,'making a report leaves the screens alone');
  assert.match(a.$('.studio-report h1').textContent,/Testcup 2026/);assert.match(a.$('.studio-report').textContent,/3 days · 4 races/);
  a.button('Klopt').click();assert.equal(a.run("Regatta.state.doc.items[0].noteState==='draft'"),false);
  a.run("Object.assign(Regatta.state.doc.items.find(i=>i.day==='reg-races'),{note:'Eigen tekst',noteState:'checked'});Regatta.build(Regatta.state.doc)");assert.equal(a.run("Regatta.state.doc.items.find(i=>i.day==='reg-races').note"),'Eigen tekst');
  await a.run("WF.regattas.save(Regatta.state.doc)");a.run("A.S.days.find(d=>d.id==='Een2026-08-08').phases.pop();A.S.days=A.S.days.map(d=>({...d}));seasonChanged(false);show('season')");assert.match(a.$('#t-season').textContent,/Een van deze dagen is veranderd/);
  await a.run('Regatta.open(null)');assert.match(a.$('#t-season').textContent,/Gemaakt.*Testcup 2026/);a.button('Openen').click();await a.until(()=>a.run('Regatta.state.doc'));assert.equal(a.run("Regatta.state.doc.items.find(i=>i.day==='reg-races').note"),'Eigen tekst');
  a.w.backup=a.run("SL.encodeProject({app:'SailLens',type:'project',version:1,exported:'',boats:WF.library.boats,sessions:[],season:A.S,regattas:[Regatta.state.doc]})");await a.run('WF.importProject(window.backup)');assert.equal(a.run('WF.regattas.list().length'),2,'a backup brings the report back as a copy');
  assert.equal(await a.run("WF.regattas.read(WF.regattas.list()[1].id).then(d=>d.items.length===Regatta.state.doc.items.length)"),true);await a.run('WF.regattas.remove(WF.regattas.list()[1].id)');a.run("SeasonLab.open('report')");
  await a.run('Regatta.open(null)');a.button('Verwijderen').click();a.button('Rapport verwijderen').click();await a.until(()=>/Rapport maken/.test(a.$('#t-season').textContent));assert.equal(a.run('WF.regattas.list().length'),0);assert.equal(a.run('A.S.days.length'),4);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
