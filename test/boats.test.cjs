const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM,VirtualConsole}=require('jsdom'),{IDBFactory}=require('fake-indexeddb');
const html=fs.readFileSync(path.join(__dirname,'../SailLens.html'),'utf8'),pause=ms=>new Promise(r=>setTimeout(r,ms));
const SL=vm.runInNewContext("const SL={};"+fs.readFileSync(path.join(__dirname,'../src/boatscope.js'),'utf8').replace("'use strict';",'')+';SL',{}),plain=v=>JSON.parse(JSON.stringify(v));

test('names lead to one boat: spelling, earlier names, and a current name first',()=>{
 const a={id:'a',name:'Cape 31',aliases:['CAPE31']},b={id:'b',name:'J/70'},find=SL.boatResolver([a,b]);
 assert.equal(find(' cape 31 '),a);assert.equal(find('cape31'),a);assert.equal(find('Onbekend'),null);
 assert.equal(SL.boatResolver([a,{id:'c',name:'cape31'}])('CAPE31').id,'c');
 const groups=plain(SL.boatGroups({boats:[a,b,{id:'d',name:'cape 31'}],days:[{boat:'CAPE31'},{boat:'Los'},{}],entries:[{boat:'J/70'}]}));
 assert.deepEqual(groups.map(g=>[g.key,g.ids,g.days,g.online]),[['boat',[],1,0],['cape 31',['a','d'],1,0],['j/70',['b'],0,1],['los',[],1,0]]);
 SL.addAlias(b,'Oud');SL.addAlias(b,'oud');SL.addAlias(b,'j/70');assert.deepEqual(plain(b.aliases),['oud']);
 const days=[{boat:'Oud'},{boat:'Los'}];assert.equal(SL.nameDays(days,[a,b]),1);assert.deepEqual(days.map(d=>d.boat),['J/70','Los']);
});

async function app(indexedDB=new IDBFactory()){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const w=new JSDOM(html,{url:'https://saillens.test',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.indexedDB=indexedDB;w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.confirm=()=>true;for(const k of ['Float64Array','Uint8Array','Uint32Array','Int8Array','Int16Array','Int32Array'])w[k]=global[k];
  Object.defineProperty(w,'crypto',{value:crypto});w.matchMedia=()=>({matches:false,addEventListener(){}});
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({measureText:t=>({width:String(t).length*7})},{get:(x,k)=>x[k]||(()=>{}),set:(x,k,v)=>(x[k]=v,true)});
 }}).window,$=s=>w.document.querySelector(s);for(let n=0;n<300&&!$('#t-home')?.children.length;n++)await pause(10);
 const until=async(fn,what)=>{for(let n=0;n<500;n++){if(await fn())return;await pause(10);}throw new Error('Timed out waiting for '+what);};
 const button=t=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===t);
 return {w,$,errors,indexedDB,until,button,run:c=>w.eval(c),close:()=>w.close(),text:s=>$(s).textContent,
  pick:(s,v)=>{const e=typeof s==='string'?$(s):s;e.value=v;e.dispatchEvent(new w.Event('change',{bubbles:true}));}};
}
/* Two boats, each with stored sessions and season days; both sailed on 13 June. */
const seed=`(async()=>{const d=SL.demo();
 for(const [name,shifts] of [['Cape 31',[0,1]],['J/70',[0,3]]]){const b=SL.newBoat(name);WF.library.boats.push(b);
  for(const n of shifts){await WF.create(b.id);const raw={...d.raw,t0:d.raw.t0+n*864e5};Object.assign(A,{raw,events:{...d.events,events:d.events.events.map(e=>({...e,tl:e.tl+n*864e5}))},polar:SL.makePolar(d.polar.rows,'file')});
   A.cfg.evOff=2;A.cfg.dispOff=2;WF.session.name=name+' dag '+n;WF.session.phaseBuild={generated:true};WF.recompute();if(!seasonSync())throw Error('season');await WF.persist();}}
 await WF.switchBoat('cape 31','home');})()`;

test('one active boat decides what every screen shows',async()=>{
 const a=await app();try{
  assert.ok(a.$('#boat-switch').hidden);assert.ok(a.$('#new-boat-name'),'a new user starts with a boat');
  await a.run(seed);assert.equal(a.run('A.S.days.length'),4);
  // Home and the session list
  assert.equal(a.text('.home-head h2'),'Cape 31');assert.equal(a.$('#boat-select').value,'cape 31');assert.match(a.run('WF.session.name'),/^Cape 31/);
  assert.equal(a.w.document.querySelectorAll('.boat-home .session-list tbody tr').length,2);assert.ok(!/J\/70/.test(a.text('#t-home')));
  a.run("show('sessions')");assert.equal(a.w.document.querySelectorAll('.open-session').length,2);assert.ok(!/J\/70/.test(a.text('#t-sessions')));
  // Season
  a.run("show('season')");const one=a.run('A.SP.length');assert.equal(a.run('[...new Set(A.SP.map(p=>p.boat))].join()'),'Cape 31');assert.ok(!/J\/70/.test(a.text('#t-season table')));
  // Switching stays on the screen and brings the other boat's last session along
  a.pick('#boat-select','j/70');await a.until(()=>a.run("WF.session?.name==='J/70 dag 3'"),'the last session of the other boat');
  assert.equal(a.run('A.tab'),'season');assert.equal(a.run('A.SP.length'),one);assert.equal(a.run('A.S.days.length'),4,'no data is dropped');
  a.run("show('analysis')");assert.equal(a.$('#session-select').options.length,2);
  await pause(60);
  // From a screen inside a session one arrives at the home page of the other boat
  a.pick('#boat-select','cape 31');await a.until(()=>a.run("A.tab==='home'&&/^Cape/.test(WF.session?.name||'')"),'home');
  // The choice is remembered
  await a.run('WF.switchBoat("j/70")');const b=await app(a.indexedDB);try{assert.equal(b.run('Boats.name()'),'J/70');assert.match(b.run('WF.session.name'),/^J\/70/);assert.deepEqual(b.errors,[]);}finally{b.close();}
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a second boat on the same day is still missed, and clearing a season leaves the other boat alone',async()=>{
 const a=await app();try{
  await a.run(seed);
  a.run("A.S.days=A.S.days.filter(d=>!(d.boat==='Cape 31'&&d.date==='2026-06-13'));seasonChanged(false)");
  assert.equal(a.run('WF.seasonMissing().length'),1);a.run("show('home')");assert.match(a.text('.home-todo'),/1 sessie staat nog niet in het seizoen/);
  a.button('Toevoegen').click();await a.until(()=>a.run('A.S.days.length')===4&&a.run('A.tab')==='home','the day is back');
  a.run("show('season')");a.button('Seizoen van deze boot wissen').click();a.button('Nogmaals klikken om 2 dagen van Cape 31 te wissen').click();
  assert.deepEqual(plain(a.run('A.S.days.map(d=>d.boat)')),['J/70','J/70']);assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a renamed boat keeps its season, and loose days can be given to a boat',async()=>{
 const a=await app();try{
  await a.run(seed);
  a.run("show('boat')");const input=a.$('#t-boat .form input');input.value='Cape Fear';input.dispatchEvent(new a.w.Event('input',{bubbles:true}));input.dispatchEvent(new a.w.Event('change',{bubbles:true}));
  assert.equal(a.run('Boats.days().length'),2);assert.equal(a.run('Boats.name()'),'Cape Fear');assert.equal(a.$('#boat-select').selectedOptions[0].textContent,'Cape Fear');
  // A later version of the day replaces the stored one
  assert.equal(a.run('seasonSync()'),true);assert.equal(a.run('A.S.days.length'),4);
  // Days from a database that spells the boat differently
  a.run("(()=>{const d=SL.copy(A.S.days[0]),ms=30*864e5;d.id='CF1|x';d.boat='CF1';d.session=undefined;d.start+=ms;d.end+=ms;d.date='2026-07-13';d.phases.forEach(p=>p.t+=ms);SL.seasonMerge(A.S,[d]);seasonChanged(false);show('home');})()");
  assert.equal(a.run('Boats.days().length'),2);assert.ok([...a.$('#boat-select').options].some(o=>o.textContent==='CF1 · niet gekoppeld'));
  assert.match(a.text('.loose-days'),/1 dag van “CF1” hoort nog bij geen boot/);a.button('Koppelen').click();
  assert.equal(a.run('Boats.days().length'),3);assert.equal(a.$('.loose-days'),null);assert.equal(a.run("Boats.canon([{boat:'cf1'}])[0].boat"),'Cape Fear');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a restored backup becomes a separate boat with its own season',async()=>{
 const a=await app();try{
  await a.run(seed);
  a.w.backup=await a.run("(async()=>{const s=[];for(const x of WF.library.sessions)s.push(await SL.createStore(indexedDB).get('session:'+x.id));return SL.encodeProject({app:'SailLens',type:'project',version:1,boats:WF.library.boats,sessions:s,season:A.S,regattas:[]});})()");
  await a.run('WF.importProject(backup)');assert.equal(a.run('A.S.days.length'),8);assert.equal(a.run('Boats.name()'),'Cape 31');assert.equal(a.run('Boats.days().length'),2);
  await a.run("WF.switchBoat('cape 31 (import)')");assert.equal(a.run('Boats.days().length'),2);assert.equal(a.run('WF.seasonMissing().length'),0);
  assert.equal(a.run('seasonSync()'),true);assert.equal(a.run('A.S.days.length'),8,'the original keeps its day');
  // Reports refer to the day by its id, also after the original is gone
  const id=a.run('A.S.days.find(d=>d.session===WF.session.id).id');a.run("A.S.days=A.S.days.filter(d=>/import/.test(d.boat));seasonChanged(false)");
  assert.equal(a.run('seasonSync()'),true);assert.equal(a.run('A.S.days.find(d=>d.session===WF.session.id).id'),id);
  await a.run('WF.importProject(backup)');assert.ok(a.run("Boats.list().some(g=>g.name==='J/70 (import 2)')"));assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('days loaded with an event file of an unknown boat do not end up with the active boat',async()=>{
 const a=await app();try{
  await a.run(seed);
  const stamp=i=>new Date(Date.UTC(2026,7,1,10)+i*1000).toISOString(),file=(name,text)=>({name,text:async()=>text});
  const log=['Time,BSP,TWA,TWS',...Array.from({length:600},(_,i)=>[stamp(i),7,i<300?45:-45,12].join(','))].join('\n');
  const ev=boat=>`<daysail>${boat?`<boat val="${boat}" />`:''}<date val="2026-08-01" /><events><event date="2026-08-01" time="10:01:00" type="RaceStartGun" attribute="1" /></events></daysail>`;
  a.w.batch=[file('log.csv',log),file('dag.xml',ev('Sun Fast'))];await a.run('addDays(batch)');
  assert.equal(a.run('A.S.days.at(-1).boat'),'Sun Fast');assert.equal(a.run('Boats.days().length'),2);assert.match(a.text('#banner'),/Sun Fast horen nog bij geen boot/);
  a.run('A.S.days.pop()');a.w.batch=[file('log.csv',log),file('dag.xml',ev(''))];await a.run('addDays(batch)');
  assert.equal(a.run('A.S.days.at(-1).boat'),'Cape 31');assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
