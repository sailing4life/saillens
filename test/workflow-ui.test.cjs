const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const {IDBFactory}=require('fake-indexeddb');
const html=fs.readFileSync(require('node:path').join(__dirname,'../SailLens.html'),'utf8');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function app(indexedDB=new IDBFactory()){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
 const dom=new JSDOM(html,{url:'https://saillens.test',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.indexedDB=indexedDB;w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;
  for(const k of ['Float64Array','Uint8Array','Uint32Array','Int8Array','Int16Array','Int32Array'])w[k]=global[k];
  Object.defineProperty(w,'crypto',{value:crypto});
  w.matchMedia=()=>({matches:false,addEventListener(){}});w.scrollTo=()=>{};
  w.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/png;base64,dGVzdA==';
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({measureText:t=>({width:String(t).length*7})},{get:(x,k)=>x[k]||(()=>{}),set:(x,k,v)=>(x[k]=v,true)});
 }});
 const w=dom.window;const $=s=>w.document.querySelector(s);for(let n=0;n<200&&!$('#t-home')?.children.length;n++)await pause(10);assert.ok($('#t-home').children.length,'workspace initialized');
 const click=async name=>{const buttons=[...w.document.querySelectorAll('button')];const b=buttons.find(b=>b.textContent===name&&!b.closest('[hidden]'));assert.ok(b,'Button: '+name);b.click();await pause(30);if(name==='Bekijk voorbeeld')for(let n=0;n<200&&w.eval('A.tab')!=='replay';n++)await pause(10);};
 const fill=(s,value)=>{$(s).value=value;$(s).dispatchEvent(new w.Event('input',{bubbles:true}));$(s).dispatchEvent(new w.Event('change',{bubbles:true}));};
 return {dom,w,$,click,fill,errors,indexedDB,run:code=>w.eval(code),close:()=>w.close()};
}
test('complete demo workflow: review, draft/apply/revert, formulas, notes, reload and boat isolation',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');assert.equal(a.run('A.tab'),'replay');assert.equal(a.run('A.D.phases.length'),0);a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');assert.ok(a.run('A.D.phases.length')>100);
  a.run("show('review')");a.$('#approve-phases').click();await pause(30);assert.equal(a.run('SL.calibrationPhases(A.D,WF.session.reviews,WF.session.phaseBuild.quality).length'),a.run('A.D.phases.filter(WF.phaseMatches).length'));
  a.run("WF.session.selections.analysis={start:A.raw.t0+100000,end:A.raw.t0+500000};A.view={z:2,x:4,y:7};show('cal')");
  const before=a.run('A.D.ch.BSP[200]');a.fill('#draft-bspK','1.05');assert.equal(a.run('A.D.ch.BSP[200]'),before);
  await a.click('Voorstel vergelijken');assert.equal(a.run('A.D.ch.BSP[200]'),before);
  await a.click('Voorstel toepassen');assert.ok(Math.abs(a.run('A.D.ch.BSP[200]')/before-1.05)<1e-9);
  assert.equal(a.run('A.view.z'),2);assert.equal(a.run('WF.session.selections.analysis.start'),a.run('A.raw.t0+100000'));
  await a.click('Afronden');await a.click('Terug naar gelogd');assert.equal(a.run('A.D.ch.BSP[200]'),before);
  a.run("show('boat')");a.fill('#formula-name','SignedVMG');a.fill('#formula-expression','BSP * cosD(TWA)');a.fill('#formula-unit','kn');
  await a.click('Voorbeeld berekenen');assert.match(a.$('#formula-preview').textContent,/geldige waarden/);
  await a.click('Formule opslaan bij boot');assert.equal(a.run('WF.session.profile.formulas.length'),0);
  await a.click('Profiel toepassen op deze sessie');assert.ok(a.run('A.D.ch.SignedVMG.length')>100);
  await a.run("STUDIO.publish()");a.fill('#debrief-note','Controleer herstel na de tack');await a.click('Notitie bewaren bij selectie');
  const id=a.run('WF.session.id');await a.run('WF.persist()');
  assert.equal(a.errors.length,0,a.errors.map(e=>e.message).join('\n'));
  const b=await app(a.indexedDB);try{
    assert.equal(b.run('WF.session.id'),id);assert.equal(b.run('WF.session.notes[0].text'),'Controleer herstel na de tack');assert.ok(b.run('A.D.ch.SignedVMG.length')>100);
    b.run("show('boat')");b.fill('input[value="Voorbeeldboot"]','Voorbeeld hernoemd');await b.run('WF.persist()');
    b.fill('input[value="Voorbeeldboot"]','Tweede naam');await b.run('WF.persist()');assert.equal(b.run('WF.library.boats[0].name'),'Tweede naam');
    assert.deepEqual([...b.run('WF.library.boats[0].aliases')],['Voorbeeldboot','Voorbeeld hernoemd']);
    b.run("show('manage')");b.fill('#new-boat-name','J/109');await b.click('Boot toevoegen');assert.equal(b.run('WF.session.profile.name'),'J/109');assert.equal(b.run('WF.session.profile.formulas.length'),0);assert.equal(b.run('A.calib.bspK'),1);assert.equal(b.run('A.raw'),null);
    assert.equal(b.errors.length,0,b.errors.map(e=>e.message).join('\n'));
  }finally{b.close();}
 }finally{a.close();}
});
test('all specialist views remain reachable and missing wind does not break navigation',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');await a.run('STUDIO.publish()');
  for(const tab of ['setup','review','cal','analysis','daycharts','dist','prestart','perf','xy','man','wind','summary','polar','sails','report','events','boat','season']){a.run(`show('${tab}')`);assert.equal(a.run('A.tab'),tab);}
  assert.equal(a.errors.length,0,a.errors.map(e=>e.message).join('\n'));
  a.run('delete A.raw.ch.TWA;delete A.raw.ch.TWS;delete A.raw.ch.AWA;delete A.raw.ch.AWS;recompute()');
  for(const tab of ['setup','review','cal','analysis','perf','xy','man','summary','report'])a.run(`show('${tab}')`);
  assert.equal(a.errors.length,0,a.errors.map(e=>e.message).join('\n'));
 }finally{a.close();}
});
test('phase preview, saved counts and upwind breakdown match across pages and scope changes',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run("show('review')");await a.click('Fases maken');
  const preview=async()=>{await a.click('Bekijk aantal');return Number(a.$('#phase-preview strong')?.textContent.split(' ')[0]);};
  const total=await preview();assert.ok(total>80);
  const snapshotRows=()=>Array.from(a.$('#phase-preview table').tBodies[0].rows,r=>Array.from(r.cells,c=>c.textContent));
  const rows=snapshotRows();assert.equal(rows.length,4);assert.ok(Number(rows[0][3])>0);
  assert.equal(a.$('dialog #phase-sdHdg'),null,'quality thresholds are applied to generated phases');
  assert.equal(rows.reduce((sum,r)=>sum+Number(r[3]),0),total);
  await a.click('Maak fases');assert.equal(a.run('A.D.phases.length'),total);
  const used=a.run('A.D.phases.filter(WF.phaseMatches).length');assert.ok(used>40&&used<total);
  assert.equal(a.$('#phase-page-count').textContent,'1–40 van '+used);
  const list=[...a.w.document.querySelectorAll('#t-review .card')].find(e=>e.querySelector('h3')?.textContent==='Fasetabel');
  assert.match(list.textContent,/Vaarmodus/);assert.equal(list.querySelectorAll('tbody tr').length,40);
  assert.equal(list.querySelector('tbody tr').cells[1].textContent,a.run('A.D.phases.find(WF.phaseMatches).mode'));
  a.$('#approve-phases').click();await pause(30);assert.ok(a.$('#t-review').textContent.includes(used+' fases goedgekeurd'),'approval covers every page');
  [...list.querySelectorAll('button')].find(b=>b.textContent==='Volgende').click();
  assert.equal(a.$('#phase-page-count').textContent,'41–80 van '+used);
  const applied=JSON.parse(a.run("JSON.stringify(SL.MODES.map(m=>{const p=A.D.phases.filter(w=>w.mode===m);return [m,p.filter(w=>w.tack==='Port').length,p.filter(w=>w.tack==='Stbd').length,p.length].map(String)}))"));
  assert.deepEqual(rows,applied);
  // A first sample near a mode boundary can differ from the mode of its whole phase.
  assert.equal(a.run(`(()=>{const p=A.D.phases[0],old=WF.session.analysisFilter;WF.session.analysisFilter={mode:p.mode};const first=A.D.mode[p.i];A.D.mode[p.i]=(SL.MODES.indexOf(p.mode)+1)%SL.MODES.length;try{return WF.filteredPhases([p]).length}finally{A.D.mode[p.i]=first;WF.session.analysisFilter=old}})()`),1);
  // A saved old sail criterion does not restrict the new base generator.
  a.run("A.cfg.racingOnly=true;WF.session.phaseDraft={...WF.session.phaseDraft,scope:'all',sail:'sail removed from events'};show('review')");
  await a.click('Fases maken');
  assert.equal(await preview(),total);
  a.fill('#phase-scope','selection');a.run('WF.session.selections.analysis={start:A.raw.t0,end:A.raw.t0+900000}');
  a.fill('#phase-phaseLen','4');const short=await preview();assert.ok(short>0);
  await a.click('Maak fases');assert.equal(a.run('A.D.phases.length'),short);
  await a.click('Fases maken');assert.equal(await preview(),short);
  assert.equal(a.run('WF.session.phaseBuild.ranges.every(r=>r.end-r.start===4000)'),true);
  assert.equal(a.errors.length,0,a.errors.map(e=>e.message).join('\n'));
 }finally{a.close();}
});
test('editable upwind margin classifies both tacks and old phase builds retain their saved session margin',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  a.run(`const n=480,series=fn=>Float64Array.from({length:n},(_,i)=>fn(i));
    A.raw={n,t0:A.raw.t0,ch:{BSP:series(()=>6),TWS:series(()=>12),'Targ Twa':series(()=>45),
      TWA:series(i=>[-58,58,-50,50][Math.floor(i/120)])}};
    A.events=null;A.polar=null;WF.recompute();show('review');`);
  await a.click('Fases maken');
  const modeCounts=async()=>{
    await a.click('Bekijk aantal');
    return Array.from(a.$('#phase-preview table').tBodies[0].rows,r=>Array.from(r.cells).slice(1).map(c=>Number(c.textContent)));
  };
  assert.equal(a.$('#phase-upMargin').value,'10');
  const narrow=await modeCounts();assert.ok(narrow[0][0]&&narrow[0][1]&&narrow[1][0]&&narrow[1][1]);
  a.fill('#phase-upMargin','15');const wide=await modeCounts();
  assert.ok(wide[0][0]>narrow[0][0]&&wide[0][1]>narrow[0][1]);assert.equal(wide[1][2],0);
  assert.match(a.$('dialog').textContent,/60° absolute TWA/);
  await a.click('Criteria bewaren bij boot');assert.equal(a.run('WF.library.boats[0].cfg.upMargin'),15);
  await a.click('Maak fases');assert.equal(a.run('WF.session.phaseBuild.rules.upMargin'),15);
  assert.equal(a.run("A.D.phases.every(p=>p.mode==='Upwind')"),true);
  assert.equal(a.run(`(()=>{const old=WF.snapshot();delete old.phaseBuild.rules.upMargin;old.cfg.upMargin=10;
    const D=WF.process(old);return D.cfg.upMargin===10&&D.phases.some(p=>p.mode==='Reaching')})()`),true);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('post-generation quality filters keep phase boundaries, approvals and the published release intact',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  a.run(`const n=240,series=fn=>Float64Array.from({length:n},(_,i)=>fn(i));
    A.raw={n,t0:A.raw.t0,ch:{BSP:series(i=>i<120?6:5+2*(i%2)),TWS:series(()=>12),
      TWA:series(i=>i<120?40:80),HDG:series(i=>i<120?(i%2?359:1):i%2?40:65)}};
    A.events=null;A.polar=null;WF.recompute();show('review');`);
  await a.click('Fases maken');
  a.fill('#phase-phaseLen','30');a.fill('#phase-phaseGap','0');await a.click('Maak fases');
  const ranges=a.run('JSON.stringify(WF.session.phaseBuild.ranges)');
  assert.equal(a.run('A.D.phases.length'),8);
  // New sessions start with steady-sailing limits; channels missing from the log get no limit.
  assert.equal(a.$('#phase-quality-sdBsp').value,'0.6');
  assert.match(a.$('#phase-used').textContent,/4 van 8 fases tellen mee/);
  await a.click('Filters wissen');
  assert.equal(a.$('#phase-quality-sdBsp').value,'');
  assert.equal(a.$('#phase-quality-polMin').value,'');
  const filterCount=()=>a.$('#phase-match-count').textContent;
  const apply=async()=>a.click('Filters toepassen');
  assert.match(filterCount(),/8 van 8/);
  a.fill('#phase-quality-sdBsp','0.5');a.fill('#phase-quality-sdHdg','2');await apply();
  assert.match(filterCount(),/4 van 8/);
  assert.equal(a.run('JSON.stringify(WF.session.phaseBuild.ranges)'),ranges);
  a.$('#approve-phases').click();await pause(30);
  assert.equal(a.run('SL.calibrationReferences(A.D,WF.session).stablePhases.length'),4);
  await a.run('STUDIO.publish()');
  const published=a.run('JSON.stringify(WF.session.analysisVersions[0].input.phaseBuild)');
  a.run("show('review')");a.fill('#phase-quality-polMin','90');await apply();
  assert.match(filterCount(),/0 van 8/,'an active polar criterion cannot qualify missing targets');
  assert.equal(a.run('SL.calibrationReferences(A.D,WF.session).stablePhases.length'),0);
  await a.run('WF.persist()');
  const b=await app(a.indexedDB);try{
   b.run("show('review')");
   assert.match(b.$('#phase-match-count').textContent,/0 van 8/);
   await b.click('Filters wissen');assert.match(b.$('#phase-match-count').textContent,/8 van 8/);
   assert.equal(b.run('SL.calibrationReferences(A.D,WF.session).stablePhases.length'),4);
   assert.equal(b.run('JSON.stringify(WF.session.phaseBuild.ranges)'),ranges);
   assert.equal(b.run('JSON.stringify(WF.session.analysisVersions[0].input.phaseBuild)'),published);
   assert.deepEqual(b.errors,[]);
  }finally{b.close();}
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a new session analyses steady sailing only, and regenerating keeps a cleared filter',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  // Half an hour of drifting head to wind: at a small angle BSP/polar looks fine, VMG% does not.
  a.run(`for(let i=0;i<1800;i++){A.raw.ch.BSP[i]=2.2;A.raw.ch.TWA[i]=14;A.raw.ch.TWS[i]=9;}WF.recompute();STUDIO.generate(SL.phaseDefaults(A.cfg))`);
  const drifting=a.run('A.D.phases.filter(p=>p.i<1700).length');assert.ok(drifting>30);
  assert.equal(a.run('A.D.phases.filter(p=>p.i<1700&&WF.phaseMatches(p)).length'),0);
  assert.ok(a.run('A.D.phases.filter(WF.phaseMatches).length')>80);
  await a.run('STUDIO.publish()');
  assert.equal(a.$('#analysis-phase-count').textContent,a.run('WF.filteredPhases(A.D.phases).length')+' van '+a.run('A.D.phases.length')+' fases');
  a.run('STUDIO.setPhaseQuality({});STUDIO.generate(SL.phaseDefaults(A.cfg))');
  assert.equal(a.run('WF.session.phaseBuild.quality'),undefined);
  assert.equal(a.run('A.D.phases.filter(WF.phaseMatches).length'),a.run('A.D.phases.length'));
  await a.click('Standaardfilters');assert.equal(a.run('A.D.phases.filter(p=>p.i<1700&&WF.phaseMatches(p)).length'),0);
  await a.click('Bewaar als bootstandaard');assert.equal(a.run('WF.library.boats[0].phaseQuality.vmgMin'),70);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('the day report fills itself, keeps notes on refresh and leaves filters, theme and own items alone',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');await a.run('STUDIO.publish()');
  a.run("show('dist')");await a.click('Voeg toe aan rapport');
  a.run("WF.session.analysisFilter={tack:'Port'};show('analysis')");await a.click('Dagrapport maken');
  assert.equal(a.$('#day-scope').value,'race');a.$('#day-report-make').click();await pause(120);
  assert.equal(a.run('A.tab'),'report');
  const items=()=>JSON.parse(a.run('JSON.stringify(WF.session.reportItems.map(i=>({id:i.id,day:i.day,note:i.note,title:i.title,types:i.blocks.map(b=>b.type)})))'));
  const first=items(),keys=first.map(i=>i.day);
  for(const k of ['day','bins','dist-upwind','dist-downwind','race-1','legs','targets-upwind','trim-downwind','cal-bsp','cal-twd'])assert.ok(keys.includes(k),k);
  assert.equal(first.at(-1).day,undefined,'own items follow the day report');
  assert.ok(first.every(i=>i.types.length||i.day==='notes'));
  const bins=JSON.parse(a.run("JSON.stringify(WF.session.reportItems.find(i=>i.day==='bins').blocks.filter(b=>b.type==='table')[0])"));
  const counted=bins.rows.slice(1).flatMap(r=>r.slice(1)).reduce((n,v)=>n+Number(v||0),0);
  assert.equal(counted,a.run("A.D.phases.filter(p=>WF.phaseMatches(p)&&p.race).length"),'both tacks, races only, quality filter applied');
  assert.equal(a.run('WF.session.analysisFilter.tack'),'Port');assert.equal(a.run('A.D.phases.length'),a.run('WF.session.phaseBuild.ranges.length'));
  assert.equal(a.w.document.querySelector('.day-capture'),null);assert.ok(a.run('STUDIO.current()'));
  a.run("WF.session.reportItems.find(i=>i.day==='legs').note='Rak 2 te hoog gevaren';show('report')");
  a.$('#day-report-open').click();await pause(20);a.$('#day-report-make').click();await pause(120);
  const again=items();assert.equal(again.length,first.length);assert.equal(again.find(i=>i.day==='legs').note,'Rak 2 te hoog gevaren');
  assert.equal(again.find(i=>i.day==='legs').id,first.find(i=>i.day==='legs').id);
  a.run("STUDIO.refreshReport(WF.session.reportItems.find(i=>i.day==='bins'))");assert.equal(items().length,first.length);
  a.run('SL.validateSession(WF.snapshot())');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('the report is ready on first opening, drafts wait for a check and checked text survives a renewal',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');await a.run('STUDIO.publish()');a.run("show('report')");await pause(300);
  const item=k=>JSON.parse(a.run("JSON.stringify(WF.session.reportItems.find(i=>i.day==='"+k+"')||null)")),open=()=>a.run("WF.session.reportItems.filter(i=>i.noteState==='draft').length");
  assert.equal(a.run('WF.session.reportItems[0].day'),'notes');assert.match(item('targets-upwind').note,/^Upwind VMG averaged \d/);assert.equal(item('targets-upwind').noteState,'draft');
  assert.doesNotMatch(a.$('.studio-report').textContent,/null|NaN|undefined/);
  const n=open(),sec=a.$('.studio-report-item.is-draft');assert.ok(n>5);assert.ok(sec.querySelector('.draft-mark:not([hidden])'));
  [...sec.querySelectorAll('button')].find(b=>b.textContent==='Klopt').click();assert.equal(open(),n-1);assert.ok(!sec.classList.contains('is-draft'));
  a.fill('[aria-label="Toelichting bij Leg averages"]','Second beat too high');assert.equal(item('legs').noteState,'checked');
  // Renewed in Dutch: own text stays, unchecked drafts follow, a section that is switched off can be brought back.
  a.run("DayReport.run({lang:'nl',author:'Navigator',groups:['targets','cal']});show('report')");
  assert.match(item('targets-upwind').note,/^Aan de wind was de VMG/);assert.equal(item('legs'),null);assert.ok(a.run("WF.session.reportTrash.some(i=>i.note==='Second beat too high')"));
  assert.equal(a.run('WF.library.boats[0].reportSetup.lang'),'nl');assert.match(a.$('.report-cover').textContent,/Navigator/);
  a.run('SL.validateSession(WF.snapshot())');
  // An emptied report stays empty.
  a.run("WF.session.reportItems=[];show('report')");await pause(80);assert.equal(a.run('WF.session.reportItems.length'),0);assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('tables and graphs can be changed in the report and stay changed after a renewal',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');await a.run('STUDIO.publish()');a.run("DayReport.run({groups:['day','legs','trim','targets']});show('report')");
  const sec=k=>a.$('[data-item="'+a.run("WF.session.reportItems.findIndex(i=>i.day==='"+k+"')")+'"]'),tool=(k,name,n=0)=>[...sec(k).querySelectorAll('.report-block-tools button')].filter(b=>b.textContent===name)[n].click();
  const heads=()=>[...sec('legs').querySelector('table').querySelectorAll('th')].map(x=>x.textContent),rows=()=>sec('legs').querySelector('table').querySelectorAll('tbody tr').length,before=heads(),count=rows();
  tool('legs','Tabel aanpassen');const box=t=>[...a.w.document.querySelectorAll('.desk-dialog label')].find(l=>l.textContent.trim()===t).querySelector('input');
  box('TWD').click();a.$('.desk-dialog .report-rows input').click();a.$('#report-always').click();a.$('#report-apply').click();
  assert.deepEqual(heads(),before.filter(x=>x!=='TWD'));assert.equal(rows(),count-1);assert.ok(a.run("WF.session.reportItems.find(i=>i.day==='legs').blocks[0].rows[0].includes('TWD')"),'nothing is thrown away');
  // A graph gets another axis, colour and wind range; the recipe is stored with the picture.
  const graph=()=>JSON.parse(a.run("JSON.stringify(WF.session.reportItems.find(i=>i.day==='trim-upwind').blocks.find(b=>b.chart).chart)")),old=graph();
  tool('trim-upwind','Grafiek aanpassen');a.fill('#chart-y','absTWA');a.fill('#chart-color','Sails');a.fill('#chart-from','5');a.$('#report-always').click();a.$('#report-apply').click();await pause(150);
  assert.equal(a.$('.desk-dialog'),null);assert.equal(graph().key,old.key);assert.equal(graph().spec.y,'absTWA');assert.equal(graph().spec.from,'5');assert.equal(a.run('A.D.phases.length'),a.run('WF.session.phaseBuild.ranges.length'));
  // No data for the choice: say so and leave the graph as it was.
  tool('trim-upwind','Grafiek aanpassen');a.fill('#chart-from','60');a.$('#report-apply').click();await pause(150);assert.match(a.$('.desk-dialog [role=alert]').textContent,/Te weinig/);a.$('.desk-dialog').remove();assert.equal(graph().spec.from,'5');
  const images=()=>sec('targets-upwind').querySelectorAll('img').length,n=images();tool('targets-upwind','Verberg');assert.equal(images(),n-1);
  // Own table, filled by hand and by paste, exported without edit attributes.
  a.$('#report-own-table').click();await a.click('Weersverwachting');const own=a.$('.own-table');own.querySelector('tbody td').textContent='12:00';own.querySelector('tbody td').dispatchEvent(new a.w.Event('input',{bubbles:true}));
  const paste=new a.w.Event('paste',{bubbles:true,cancelable:true});paste.clipboardData={getData:()=> '210\t12\n215\t14'};a.$('.own-table tbody tr td:nth-child(2)').dispatchEvent(paste);
  assert.equal(a.run("JSON.stringify(WF.session.reportItems.find(i=>i.own).blocks[0].rows.slice(1,3))"),'[["12:00","210","12","",""],["","215","14","",""]]');
  const place=a.run('WF.session.reportItems.findIndex(i=>i.own)');
  a.run("DayReport.run({});show('report')");
  assert.deepEqual(heads(),before.filter(x=>x!=='TWD'));assert.equal(graph().spec.y,'absTWA');assert.equal(images(),n-1);assert.equal(a.run('WF.session.reportItems.findIndex(i=>i.own)'),place);
  a.run("WF.session.reportItems.forEach(i=>i.blocks.forEach(b=>{if(b.type==='image')b.src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';}))");
  assert.ok(a.run('DayReport.word().length')>1000);a.run('SL.validateSession(WF.snapshot())');
  // The next report of this boat starts with the same columns and axes, but not with the wind filter.
  a.run("WF.session.reportItems=[];DayReport.run({});show('report')");assert.deepEqual(heads(),before.filter(x=>x!=='TWD'));assert.equal(rows(),count);assert.equal(graph().spec.y,'absTWA');assert.equal(graph().spec.from,'');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a day without phases is not added to the season',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('A.demo=false;addDay()');
  assert.equal(a.run('A.S.days.length'),0);assert.match(a.$('#banner').textContent,/nog geen fases/);
  a.run('STUDIO.generate(SL.phaseDefaults(A.cfg));addDay()');
  assert.equal(a.run('A.S.days[0].phases.length'),a.run('A.D.phases.filter(WF.phaseMatches).length'));
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('multi-file imports, duplicate detection, failed import rollback and project restore',async()=>{
 const a=await app();try{
  a.fill('#new-boat-name','Import boat');await a.click('Boot toevoegen');
  const t=Date.UTC(2026,10,17,10),csv=(start,n,bsp=7)=>['Time,BSP,TWA,TWS',...Array.from({length:n},(_,i)=>[new Date(t+(start+i)*1000).toISOString(),bsp,45,12].join(','))].join('\n');
  a.w.testFiles=[{name:'one.csv',text:async()=>csv(0,120)},{name:'two.csv',text:async()=>csv(180,120)}];
  await a.run('WF.importFiles(testFiles)');assert.equal(a.run('A.raw.n'),300);assert.equal(a.run('WF.session.sources.length'),2);
  await a.run('WF.importFiles([testFiles[0]])');assert.equal(a.run('WF.session.sources.length'),2);
  a.w.badFile={name:'conflict.csv',text:async()=>csv(60,120,9)};
  await a.run('WF.importFiles([badFile])');assert.equal(a.run('A.raw.n'),300);assert.equal(a.run('WF.session.sources.length'),2);assert.match(a.$('#banner').textContent,/overlappende/);
  const backup=a.run("SL.encodeProject({app:'SailLens',type:'project',version:1,boats:WF.library.boats,sessions:[WF.snapshot()],season:A.S})");
  a.w.backupFile={name:'project.json',text:async()=>backup};await a.run('WF.importFiles([backupFile])');
  assert.equal(a.run('WF.library.boats.length'),2);assert.equal(a.run('WF.library.sessions.length'),2);
  assert.equal(a.errors.length,0,a.errors.map(e=>e.message).join('\n'));
 }finally{a.close();}
});
test('invalid measurement can be restored after its generated phase disappears',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');a.run("show('review')");a.$('.phase-results .phase-open').click();a.fill('#review-reason','Sensor dropout');await a.click('Meting ongeldig');
  assert.ok(a.run('A.D.invalid.some(Boolean)'));assert.ok(a.$('#t-review').textContent.includes('Bewaarde uitsluitingen'));
  await a.click('Uitsluiting herstellen');assert.equal(a.run('A.D.invalid.some(Boolean)'),false);assert.equal(a.errors.length,0);
 }finally{a.close();}
});
test('unblurred edits survive saving, calibration comparison and reload',async()=>{
 const a=await app();try{
  const type=(selector,value)=>{a.$(selector).value=value;a.$(selector).dispatchEvent(new a.w.Event('input',{bubbles:true}));};
  await a.click('Bekijk voorbeeld');
  a.run("show('setup')");type('#session-name','Invoer zonder blur');await a.run('WF.persist()');
  a.run("show('cal')");await a.click('AWA / MHU');type('#draft-awaOff','1.5');
  await a.run('WF.persist()');await a.click('Voorstel vergelijken');
  assert.equal(a.$('#draft-awaOff').value,'1.5');assert.equal(a.run('A.calib.awaOff'),0);
  assert.equal(a.run('WF.session.draft.awaOff'),1.5);
  await a.run('WF.persist()');
  await a.click('Sessies');await a.run('WF.persist()');
  const b=await app(a.indexedDB);try{
   b.$('.open-session').click();for(let n=0;n<100&&b.run('A.tab')!=='analysis';n++)await pause(10);
   assert.equal(b.run('A.tab'),'analysis');assert.match(b.$('#t-analysis .wf-notice').textContent,/kalibratievoorstel/);await b.click('Kalibratie bekijken');assert.equal(b.run('A.tab'),'cal');
   assert.equal(b.run('WF.session.name'),'Invoer zonder blur');
   assert.equal(b.run('WF.session.draft.awaOff'),1.5);
   assert.equal(b.errors.length,0);
  }finally{b.close();}
 }finally{a.close();}
});
test('explicit phases, pair review, immutable reports and new saved versions',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');assert.equal(a.run('A.D.phases.length'),0);
  a.run("show('analysis')");assert.equal(a.run('A.tab'),'analysis');assert.equal(a.run('WF.session.analysisVersions?.length||0'),0);
  a.run("show('events')");await a.click('+ Event');assert.ok(a.$('#event-time'));a.fill('#event-kind','MiscEvent');a.fill('#event-note','Controle moment');await a.click('Event toevoegen');
  assert.ok(a.run("A.events.events.some(e=>e.comments==='Controle moment')"));
  a.run("STUDIO.generate({...SL.phaseDefaults(A.cfg),scope:'racing'})");
  assert.ok(a.run('A.D.phases.length')>0);assert.equal(a.run('A.D.phases.every(p=>p.race>0)'),true);
  const ranges=a.run('JSON.stringify(WF.session.phaseBuild.ranges)');
  a.run("show('pairreview')");assert.ok(a.$('#pair-before-start'));assert.ok(a.run('Object.keys(WF.session.manoeuvrePairs).length')>0);
  a.run("show('cal')");a.fill('#draft-bspK','1.02');await a.click('Voorstel toepassen');assert.equal(a.run('JSON.stringify(WF.session.phaseBuild.ranges)'),ranges);
  await a.run('STUDIO.publish()');assert.equal(a.run('A.tab'),'analysis');assert.equal(a.run('WF.session.analysisVersions.length'),1);
  a.run("show('dist')");await a.click('Voeg toe aan rapport');a.run('delete WF.session.reportItems[0].beside')/* a report from before the day report joined it */;const frozen=a.run('JSON.stringify(WF.session.reportItems[0])');
  a.run("show('report')");a.fill('[aria-label^="Toelichting bij"]','Snelheid verder onderzoeken');a.fill('[aria-label="Rapporttitel"]','Debrief race 1');assert.equal(a.$('.studio-report h1').textContent,'Debrief race 1');
  a.run("show('cal')");a.fill('#draft-bspK','1.04');await a.click('Voorstel toepassen');assert.equal(a.run('STUDIO.current()'),false);
  assert.equal(a.run('JSON.stringify(WF.session.reportItems[0].blocks)'),JSON.stringify(JSON.parse(frozen).blocks));
  await a.run('STUDIO.publish()');assert.equal(a.run('WF.session.analysisVersions.length'),2);
  a.run("show('report')");await a.click('Vernieuwen met huidige sessieversie');assert.equal(a.run('WF.session.reportItems[0].version'),2);assert.equal(a.run('WF.session.reportItems[0].note'),'Snelheid verder onderzoeken');assert.equal(a.run('WF.session.reportItems[0].history.length'),1);
  await a.run('WF.persist()');const b=await app(a.indexedDB);try{assert.equal(b.run('WF.session.analysisVersions.length'),2);assert.equal(b.run('WF.session.reportItems[0].version'),2);assert.equal(b.run('STUDIO.current()'),true);}finally{b.close();}
  a.run("show('events')");await a.click('+ Event');a.fill('#event-kind','MiscEvent');a.fill('#event-note','Nieuwe notitie');await a.click('Event toevoegen');await a.run('STUDIO.publish()');assert.equal(a.run('A.tab'),'analysis');a.run("show('events')");await a.click('+ Event');a.fill('#event-kind','MotorStart');await a.click('Event toevoegen');await assert.rejects(a.run('STUDIO.publish()'),/Maak de fases opnieuw/);
  assert.equal(a.errors.length,0,a.errors.map(e=>e.message).join('\n'));
 }finally{a.close();}
});
test('pair windows use circular angles and explicit calibration exclusions',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  a.run(`STUDIO.generate({...SL.phaseDefaults(A.cfg),sdBsp:10,sdTwa:180,sdTws:20,sdHdg:180});
    window.validPair=A.D.mans.map(m=>SL.defaultPair(A.D,m)).find(p=>SL.inspectPair(A.D,p,WF.session.phaseBuild.rules).valid);`);
  assert.ok(a.w.validPair,a.run("JSON.stringify(A.D.mans.slice(0,5).map(m=>SL.inspectPair(A.D,SL.defaultPair(A.D,m),WF.session.phaseBuild.rules).errors))"));a.run('validPair.approved=true;WF.session.manoeuvrePairs[validPair.key]=validPair');assert.equal(a.run('SL.approvedPairs(A.D,WF.session).length'),1);
  a.run("WF.session.reviews.veto={kind:'interval',...validPair.before,calibration:false}");assert.equal(a.run('SL.approvedPairs(A.D,WF.session).length'),0);
  a.run("delete WF.session.reviews.veto;window.old=validPair.before.end;validPair.before.end=validPair.anchor");assert.equal(a.run('SL.inspectPair(A.D,validPair,WF.session.phaseBuild.rules).valid'),false);
  a.run("validPair.before.end=old;const i=Math.round((validPair.before.start-A.raw.t0)/1000);A.D.ch.HDG.fill(359,i,i+25);A.D.ch.HDG.fill(1,i+25,i+50)");assert.ok(a.run('SL.windowPhase(A.D,validPair.before).spread.HDG')<2);
 }finally{a.close();}
});
test('pending calibration cannot be silently published and a failed save does not add versions',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');a.run("show('cal')");await a.click('AWA / MHU');a.fill('#draft-awaOff','1.5');
  await assert.rejects(a.run('STUDIO.publish()'),/niet-toegepast/);assert.equal(a.run('WF.session.analysisVersions.length'),0);
  a.run("show('cal')");await a.click('Afronden');await a.click('Actieve kalibratie overnemen');assert.equal(a.run('WF.session.draft.awaOff'),0);
  a.run("window.persistOriginal=WF.persist;WF.persist=async()=>{throw new Error('disk unavailable')}");await assert.rejects(a.run('STUDIO.publish()'),/disk unavailable/);assert.equal(a.run('WF.session.analysisVersions.length'),0);assert.equal(a.run('WF.session.stage'),'prepare');
  a.run('WF.persist=persistOriginal');await a.run('STUDIO.publish()');assert.equal(a.run('WF.session.analysisVersions.length'),1);
  a.run("show('cal');WF.persist=async()=>{throw new Error('disk unavailable')}");await assert.rejects(a.run('STUDIO.publish()'),/disk unavailable/);assert.equal(a.run('WF.session.analysisVersions.length'),1);a.run('WF.persist=persistOriginal');
 }finally{a.close();}
});
test('report refresh restores analysis context, handles legacy settings and supports undo',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');await a.run('STUDIO.publish()');a.run("show('dist')");await a.click('Voeg toe aan rapport');a.run('delete WF.session.reportItems[0].beside');
  a.run("window.item=WF.session.reportItems[0];delete item.settings.view;delete item.settings.cur;WF.session.analysisFilter={race:'2'};WF.session.slowThreshold=90;WF.session.distVariable='TWA';window.oldBlocks=JSON.stringify(item.blocks);STUDIO.refreshReport(item)");
  assert.equal(a.run('WF.session.analysisFilter.race'),'2');assert.equal(a.run('WF.session.distVariable'),'TWA');assert.equal(a.run('WF.session.slowThreshold'),90);assert.ok(a.run('A.view.z')>0);assert.ok(Number.isFinite(a.run('A.cur')));
  assert.equal(a.run('item.history.length'),1);await a.click('Vorige versie herstellen');assert.equal(a.run('JSON.stringify(item.blocks)'),a.run('oldBlocks'));assert.equal(a.run('item.history.length'),0);
  a.run("item.title='No longer present'");assert.throws(()=>a.run('STUDIO.refreshReport(item)'),/veranderd/);assert.equal(a.run('A.tab'),'report');assert.equal(a.run('WF.session.analysisFilter.race'),'2');
  a.run("window.backup=SL.encodeProject({app:'SailLens',type:'project',version:1,boats:WF.library.boats,sessions:[WF.snapshot()]})");assert.equal(a.run('SL.decodeProject(backup).sessions[0].analysisVersions.length'),1);
  a.w.projectFile={name:'saved.json',text:async()=>a.run('backup')};await a.run('WF.importFiles([projectFile])');await a.run('WF.open(WF.library.sessions.at(-1).id)');assert.equal(a.run('STUDIO.current()'),true);
  assert.throws(()=>a.run("const bad=WF.snapshot();bad.reportItems={};SL.decodeProject(SL.encodeProject({app:'SailLens',type:'project',version:1,boats:WF.library.boats,sessions:[bad]}))"),/reportItems/);
  assert.equal(a.errors.length,0,a.errors.map(e=>e.message).join('\n'));
 }finally{a.close();}
});
test('race-day tools keep held-out samples independent and reopen a frozen version separately',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');
  a.run("window.p=A.D.mans.map(m=>RaceTools.suggest(A.D,m,WF.session)).find(p=>p.suggested);WF.session.manoeuvrePairs[p.key]=Object.assign(p,{approved:true,validation:true});");
  assert.ok(a.run('SL.approvedPairs(A.D,WF.session).length'));assert.equal(a.run('SL.calibrationReferences(A.D,WF.session).pairs.length'),0);
  a.run("show('cal')");await a.click('TWA / TWD');await a.click('Toets voorstel op aparte manoeuvres');assert.match(a.$('#t-cal').textContent,/Controlepaar/);
  await a.run('STUDIO.publish()');const id=a.run('WF.session.id');
  a.run("show('report')");await a.run('WF.openVersion(1)');assert.notEqual(a.run('WF.session.id'),id);assert.equal(a.run('A.tab'),'analysis');assert.equal(a.run('STUDIO.current()'),true);
  a.run("show('events');A.cur=100");await a.click('Tack toevoegen');assert.ok(a.run('A.D.mans.some(m=>m.manual&&m.i===100)'));await a.click('Laatste draaipuntwijziging herstellen');assert.equal(a.run('A.D.mans.some(m=>m.manual&&m.i===100)'),false);
  assert.equal(a.errors.length,0,a.errors.map(e=>e.message).join('\n'));
 }finally{a.close();}
});
test('native strip and prestart geometry retain fractional time and respect pin ends',async()=>{
 const a=await app();try{
  assert.equal(a.run("SL.parseLog('Time,BSP\\n2026-01-01T00:00:00.040Z,6\\n2026-01-01T00:00:00.080Z,7',{start:0,end:Infinity,channel:'BSP'}).map(x=>x[0]%1000).join(',')"),'40,80');
  assert.ok(a.run("RaceTools.geometry([0,0,0,.01],-.001,.005,0,10).eta")>20);
  assert.ok(Number.isNaN(a.run("RaceTools.geometry([0,0,0,.01],-.001,.02,0,10).eta")));
 }finally{a.close();}
});
test('investigating a slow interval finds a faster comparable phase and opens its track',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');await a.run('STUDIO.publish()');
  a.run("window.candidate=A.D.phases.find(p=>p.sails!=='-');window.src={start:candidate.t,end:A.raw.t0+candidate.i1*1000};A.D.ch.BSP.fill(2,candidate.i,candidate.i1);A.D.ch['BSPpol%'].fill(50,candidate.i,candidate.i1);RaceTools.compareSlow(src)");
  assert.equal(a.run('WF.session.selections.A.start'),a.run('src.start'));assert.ok(a.run('WF.session.selections.B'));await a.click('Bekijk B');assert.equal(a.run('A.raw.t0+A.cur*1000'),a.run('WF.session.selections.B.start'));assert.equal(a.errors.length,0);
 }finally{a.close();}
});

test('late RaceLogger import maps clock, full sail state and race boundaries to the log',async()=>{
 const a=await app();try{
  a.fill('#new-boat-name','Testboot');await a.click('Boot toevoegen');
  const base=Date.UTC(2026,7,3,12),rows=['Time,BSP,TWA,TWS,HDG'];
  for(let i=0;i<360;i++)rows.push(new Date(base+i*1000).toISOString()+',7,44,12,50');
  const tag=(time,type,attribute)=>'<event date="2026-08-03" time="'+time+'" type="'+type+'" attribute="'+attribute+'" comments="" labelalign="Top" />';
  const xml='<daysail><utc_offset><event_file hours="2"/><log_file hours="0"/></utc_offset><saillist><item name="J&amp;2" sailtype="Jib" sailgroup="H" weight="12" /></saillist><events utc_offset_hours="2">'+[
    tag('13:59:55','RaceStartGun','4'),tag('13:59:56','SailsUp','M1;J&amp;2;;'),tag('14:02:00','RaceMark','1'),tag('14:03:00','SailsUp','M1(1);;SS;A2'),tag('14:05:00','RaceFinish','4')
  ].join('')+'</events><annotations><item custom="keep" /></annotations></daysail>';
  a.w.logFile={name:'training.csv',text:async()=>rows.join('\n')};a.w.evFile={name:'training.ev.xml',text:async()=>xml};
  await a.run('WF.importFiles([logFile])');assert.equal(a.run('A.tab'),'analysis');await a.click('Events toevoegen');await a.click('+ Event');a.fill('#event-note','Before import');await a.click('Event toevoegen');
  await a.run('WF.importFiles([evFile])');
  assert.equal(a.run("A.D.L.list.find(e=>e.comments==='Before import').i"),0);
  assert.equal(a.run('A.D.L.race[0]'),4);assert.equal(a.run('A.D.L.leg[119]'),1);assert.equal(a.run('A.D.L.leg[120]'),2);
  assert.equal(a.run('A.D.L.race[299]'),4);assert.equal(a.run('A.D.L.race[300]'),0);
  a.run('A.cur=190');await a.click('Zeilwissel');
  assert.deepEqual([0,1,2,3].map(i=>a.$('#event-slot-'+i).value),['M1','','SS','A2']);assert.equal(a.$('#event-reef').value,'1');
  a.fill('#event-slot-3','A4');await a.click('Event toevoegen');const saved=a.run('SL.eventsXml(A.events)');
  assert.match(saved,/M1\(1\);;SS;A4/);assert.match(saved,/weight="12"/);assert.match(saved,/custom="keep"/);
  await a.click('Ongedaan maken');assert.equal(a.run('A.events.events.length'),6);
  a.run('A.cur=30');await a.click('Boeironding');await a.click('Event toevoegen');
  assert.equal(a.run("A.events.events.filter(e=>e.type==='RaceMark').map(e=>e.attr).join(',')"),'1,2');
  await a.click('Ongedaan maken');a.run('A.cur=325');await a.click('Finish');await a.click('Event toevoegen');
  assert.ok(a.$('.event-error').textContent);assert.equal(a.run('A.events.events.length'),6);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});

test('race-only manoeuvre queue rejects in one click, restores decision, and handles an empty selection',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run("show('pairreview')");a.$('#pair-racing').click();
  const keys=a.run("A.D.mans.filter(m=>A.D.L.race[m.i]>0).map(m=>SL.pairKey(A.D,m))");
  const first=a.run('WF.session.activePairKey'),position=keys.indexOf(first);assert.ok(position>=0);
  await a.click('Afwijzen & volgende');
  assert.equal(a.run('WF.session.activePairKey'),keys[position+1]);a.w.firstKey=first;
  assert.ok(a.run('WF.session.manoeuvrePairs[firstKey].rejected'));assert.equal(a.run('WF.session.manoeuvrePairs[firstKey].approved'),false);
  await a.click('Besluit herstellen');assert.equal(a.run('WF.session.activePairKey'),first);
  assert.equal(a.run('!!WF.session.manoeuvrePairs[firstKey].rejected'),false);
  a.fill('#pair-type','Gybe');assert.ok(a.run("A.D.mans.filter(m=>m.type==='Gybe'&&A.D.L.race[m.i]>0).some(m=>SL.pairKey(A.D,m)===WF.session.activePairKey)"));
  a.run("A.D.L.race.fill(0);show('pairreview')");assert.match(a.$('#t-pairreview').textContent,/Geen manoeuvres in deze selectie/);a.$('#pair-racing').click();assert.ok(a.$('#pair-reason'));
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('strip retains fractional timestamps, original peaks and channel mapping across viewport changes',async()=>{
 const a=await app();try{
  const traces=a.run(`(()=>{
    const t=Date.UTC(2026,10,19,12);
    const csv='Time,Sensor,AWA\\n2026-11-19T12:00:00.040Z,2,-25\\n2026-11-19T12:00:00.080Z,18,-31\\n2026-11-19T12:00:03.100Z,4,28';
    const session={profile:{channels:[{source:'Sensor',target:'BSP',factor:.5,offset:1}]},sources:[{kind:'log',text:csv,channels:['Sensor','AWA']}]};
    const read=(a,b)=>Object.fromEntries(PrepDesk.loggedTraces(session,['BSP','AWA','TWD'],t,a,b));
    return JSON.stringify([read(0,1),read(1,4),SL.parseLog(csv).ch.Sensor[0]]);
  })()`);
  const [first,last,mean]=JSON.parse(traces);
  assert.deepEqual(first.BSP,[[.04,2],[.08,10]]);assert.deepEqual(first.AWA,[[.04,-25],[.08,-31]]);assert.equal(first.TWD,undefined);
  assert.deepEqual(last.BSP,[[3.1,3]]);assert.equal(mean,10);
 }finally{a.close();}
});
test('wind pair corrections keep the same sign in either direction, cross north and separate gybes and validation',async()=>{
 const a=await app();try{
  const result=a.run(`(()=>{
    const window=(tack,awa,twa,twd,tws)=>({tack,v:{AWA:awa,TWA:twa,TWD:twd,TWS:tws},coverage:{AWA:1,TWD:1,TWS:1}});
    const p=window('Port',-27,-44,2,12),s=window('Stbd',33,48,358,13);
    const g=window('Port',-134,-150,352,12),h=window('Stbd',140,150,358,13);
    const pair=(type,before,after,validation=false)=>({pair:{type,validation},before,after});
    const missing={...p,coverage:{AWA:0,TWD:0,TWS:1}};
    return JSON.stringify([SL.windPairEvidence([pair('Tack',p,s),pair('Tack',s,p),pair('Gybe',h,g),pair('Tack',p,s,true),pair('Tack',missing,s)]),
      SL.addTableResidual([{tws:8,up:1,dn:2},{tws:12,up:3,dn:6}],10,'up',1.5)]);
  })()`);
  const [calc,rows]=JSON.parse(result);
  assert.deepEqual(calc.alignment,[-3,-3]);assert.deepEqual(calc.bands.find(b=>b.mode==='up').errors,[4,4]);assert.deepEqual(calc.bands.find(b=>b.mode==='dn').errors,[-6]);
  assert.deepEqual(rows[1],{tws:10,up:3.5,dn:4});
 }finally{a.close();}
});
test('paired MHU action recomputes the draft on fixed windows and leaves active calibration alone',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  a.run(`A.raw.ch.AWA=Float64Array.from(A.raw.ch.AWA,v=>v+3);WF.recompute();
    for(const m of A.D.mans.filter(m=>m.type==='Tack')){
      const pair=RaceTools.suggest(A.D,m,WF.session);
      if(!pair.suggested)continue;
      WF.session.manoeuvrePairs[pair.key]={...pair,approved:true};
      if(Object.keys(WF.session.manoeuvrePairs).length===5)break;
    }
    show('cal');`);
  await a.click('AWA / MHU');
  const eligible=a.run('SL.windPairEvidence(SL.calibrationReferences(A.D,WF.session).pairs).alignment');
  assert.ok(eligible.length>=3);
  const expected=Math.round(a.run('SL.median(SL.windPairEvidence(SL.calibrationReferences(A.D,WF.session).pairs).alignment)')*10)/10;
  await a.click('MHU-restfout naar voorstel');assert.equal(a.run('WF.session.draft.awaOff'),expected);assert.equal(a.run('A.calib.awaOff'),0);
  assert.match(a.$('#t-cal').textContent,/Meetwaarden per manoeuvrepaar/);
  const selectWind=()=>a.$('#windplot-mhu-series').value;
  assert.equal(selectWind(),'proposed');
  const row=()=>a.$('#windplot-mhu .windplot-row');
  const tipBefore=row().getAttribute('title');
  a.fill('#draft-awaOff',String(expected+1));await pause(300);
  assert.notEqual(row().getAttribute('title'),tipBefore);assert.equal(a.run('A.calib.awaOff'),0);
  await a.click('TWA / TWD');
  assert.ok(a.$('#windplot-twa .windplot-row'));
  const firstTwd=a.$('#windplot-twa .windplot-row').getAttribute('title');
  await a.click('TWA-rij toevoegen');
  const cells=[...a.w.document.querySelectorAll('[aria-label^="TWA up bij "]')];
  for(const cell of cells){cell.value='1';cell.dispatchEvent(new a.w.Event('input',{bubbles:true}));}
  await pause(300);
  assert.notEqual(a.$('#windplot-twa .windplot-row').getAttribute('title'),firstTwd);
  await a.click('Voorstel vergelijken');assert.ok(a.$('#t-cal').textContent.includes('Gelogd · actief · voorstel'));
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('a BSP draft updates wind diagnostics on approved windows and becomes the active wind on apply',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  a.run("STUDIO.generate(SL.phaseDefaults(A.cfg));show('review')");
  a.$('#approve-phases').click();await pause(30);
  a.run(`const pair=A.D.mans.filter(m=>m.type==='Tack').map(m=>RaceTools.suggest(A.D,m,WF.session)).find(p=>p.suggested);
    WF.session.manoeuvrePairs[pair.key]={...pair,approved:true};show('cal');`);
  const ranges=()=>a.run('JSON.stringify([WF.session.phaseBuild.ranges,WF.session.manoeuvrePairs])');
  const windows=ranges();
  const readTable=(name)=>{
    const section=[...a.w.document.querySelectorAll('#windplot-twa details')].find(d=>d.querySelector('summary').textContent.startsWith(name));
    assert.ok(section,name);
    section.open=true;section.dispatchEvent(new a.w.Event('toggle'));
    const table=section.querySelector('table'),heads=[...table.tHead.rows[0].cells].map(cell=>cell.textContent);
    return [...table.tBodies[0].rows].map(row=>Object.fromEntries([...row.cells].map((cell,i)=>[heads[i],cell.textContent])));
  };
  await a.click('TWA / TWD');
  const initialPair=readTable('Meetwaarden per manoeuvrepaar')[0];
  const initialPhase=readTable('Meetwaarden per fase')[0];
  const getPair=()=>readTable('Meetwaarden per manoeuvrepaar').find(row=>row.Tijd===initialPair.Tijd);
  const getPhase=()=>readTable('Meetwaarden per fase').find(row=>row.Tijd===initialPhase.Tijd);
  await a.click('BSP-sensoren');a.fill('#draft-bspK','1.08');
  await a.click('AWA / MHU');await a.click('TWA / TWD');
  assert.equal(a.$('#windplot-twa-series').value,'proposed');
  const proposedPair=getPair(),proposedPhase=getPhase();
  for(const heading of ['TWD BB','TWD SB']){
    assert.notEqual(proposedPair[heading],initialPair[heading],heading);
  }
  for(const [active,draft] of [['TWS actief (kn)','TWS voorstel (kn)'],['|TWA| actief','|TWA| voorstel']]){
    assert.equal(proposedPhase[active],initialPhase[active]);
    assert.ok(parseFloat(proposedPhase[draft])>=0,draft);
    assert.notEqual(proposedPhase[draft],proposedPhase[active],draft);
  }
  a.fill('#windplot-twa-series','active');
  for(const heading of ['TWD BB','TWD SB'])assert.equal(getPair()[heading],initialPair[heading]);
  assert.equal(a.run('A.calib.bspK'),1);
  await a.click('Voorstel toepassen');
  assert.equal(a.run('A.calib.bspK'),1.08);
  assert.equal(ranges(),windows);
  const appliedPair=getPair(),appliedPhase=getPhase();
  for(const heading of ['TWD BB','TWD SB'])assert.equal(appliedPair[heading],proposedPair[heading],heading);
  assert.equal(appliedPhase['|TWA| actief'],proposedPhase['|TWA| voorstel']);
  assert.equal(appliedPhase['TWS actief (kn)'],proposedPhase['TWS voorstel (kn)']);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('reviewed tack angles follow the TWA and leeway draft on fixed windows, and open the reviewed tack',async()=>{
 const a=await app();try{
  a.fill('#new-boat-name','Tacktest');await a.click('Boot toevoegen');
  const start=Date.UTC(2026,10,8,10),csv=['Time,BSP,SOG,TWA,TWS,TWD,HDG,Course,COG,Leeway,Targ Twa'];
  for(let i=0;i<800;i++){
    const port=Math.floor(i/200)%2===0;
    csv.push([new Date(start+i*1000).toISOString(),7,7,port?-44:44,12,0,
      port?40:320,port?44:316,port?46:314,port?4:-4,39].join(','));
  }
  a.w.logFile={name:'tacks.csv',text:async()=>csv.join('\n')};
  await a.run('WF.importFiles([logFile])');
  a.run("show('pairreview')");
  const approved=a.run('WF.session.activePairKey');
  await a.click('Goedkeuren & volgende');await a.click('Afwijzen & volgende');
  const reviews=a.run('JSON.stringify(WF.session.manoeuvrePairs)');
  a.run("show('cal')");await a.click('TWA / TWD');
  assert.equal(a.$('#tack-angle-check').hidden,true);
  a.fill('#windplot-twa-method','angles');
  assert.equal(a.$('#tack-angle-check').hidden,false);

  const summary=(source,label)=>{
    const tbl=a.$('#tack-angle-check table'),idx=[...tbl.tHead.rows[0].cells].findIndex(c=>c.textContent===label);
    assert.ok(idx>=0,label);
    const row=[...tbl.tBodies[0].rows].find(r=>r.cells[0].textContent.startsWith(source));
    return parseFloat(row.cells[idx].textContent.replace('−','-').replace(',','.'));
  };
  assert.equal(summary('HDG','Paren'),1);
  assert.equal(summary('HDG','Overstaghoek'),80);
  assert.equal(summary('Course','Overstaghoek'),88);
  assert.equal(summary('COG','Overstaghoek'),92);
  assert.equal(summary('Course','TWD-sluitfout'),0);
  assert.equal(summary('Course','Target |TWA|'),39);
  await a.click('Kompas & leeway');a.fill('#draft-leewayGain','1.5');
  await a.click('TWA / TWD');await a.click('TWA-rij toevoegen');
  a.fill('[aria-label^="TWA up bij "]','3');await pause(300);
  assert.equal(a.$('#windplot-twa-series').value,'proposed');
  assert.equal(summary('HDG','Overstaghoek'),80);
  assert.equal(summary('Course','Overstaghoek'),92);
  assert.equal(summary('COG','Overstaghoek'),92);
  assert.equal(summary('HDG','Δ per boeg'),-7);
  assert.equal(summary('Course','Δ per boeg'),-1);
  a.fill('#windplot-twa-series','active');
  assert.equal(summary('Course','Overstaghoek'),88);
  assert.equal(summary('HDG','Δ per boeg'),-4);
  assert.equal(a.run('A.calib.leewayGain'),1);
  assert.equal(a.run('A.calib.twa.length'),0);
  a.fill('#windplot-twa-min','13');assert.equal(a.$('#tack-angle-check table'),null);
  a.fill('#windplot-twa-min','');
  const details=a.$('#tack-angle-check details');details.open=true;
  const button=details.querySelector('button[aria-label^="Open tack "]');assert.ok(button);
  button.click();
  assert.equal(a.run('A.tab'),'pairreview');assert.equal(a.run('WF.session.activePairKey'),approved);
  assert.equal(a.run('JSON.stringify(WF.session.manoeuvrePairs)'),reviews);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('Mercator map keeps the track continuous across the dateline and registers rotated tiles',async()=>{
 const a=await app();try{
  const result=JSON.parse(a.run(`(()=>{const g=TrackMap.geometry({ch:{Lat:Float64Array.of(0,0,NaN),Lon:Float64Array.of(179,-179,NaN)},i0:0,i1:3,n:3});
  const transform={W:512,H:512,cx:0,cy:0,sc:1024/360,k:1,ox:256,oy:256};
  const tile=(co,si,key)=>TrackMap.visibleTiles({...transform,co,si}).find(t=>t.key===key);
  return JSON.stringify([Array.from(g.x),tile(1,0,'2/2/2'),tile(0,1,'2/3/2')]);})()`));
  assert.deepEqual(result[0],[179,181,null]);assert.equal(result[1].left,256);assert.equal(result[1].top,256);assert.equal(result[2].left,256);assert.equal(result[2].top,0);
 }finally{a.close();}
});
test('scrubbing moves the shared cursor without creating a time selection',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');assert.equal(a.$('#map-tiles').checked,false);
  a.run('STUDIO.generate(SL.phaseDefaults(A.cfg));show("review")');
  assert.equal(a.$('#map-phases').checked,true);assert.match(a.$('#t-review').textContent,/F1 · /);
  const i=a.run('A.D.phases[0].i');a.fill('#desk-scrubber',String(i));assert.equal(a.run('A.cur'),i);
  assert.match(a.$('.desk-phase-readout').textContent,/1/);assert.equal(a.run('WF.session.selections.analysis'),null);
  a.$('#map-phases').click();assert.equal(a.run('WF.session.mapPhases'),false);
  await a.click('Afspelen');await a.click('Pauze');assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});

test('per-sensor proposal and boat layout survive step navigation and explicit application',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run(`A.raw.ch['BSP active']=new Float64Array(A.raw.n).fill(1);
    A.raw.ch['BSP Bsp']=A.raw.ch.BSP.slice();A.raw.ch['BSP Sb']=A.raw.ch.BSP.slice();
    WF.recompute();show('cal')`);
  const before=a.run('A.D.ch.BSP[200]');
  const mode=[...a.w.document.querySelectorAll('#t-cal label')].find(l=>l.textContent.includes('Gebruik twee BSP-sensoren')).querySelector('input');
  mode.click();a.fill('#draft-portK','1.04');await a.click('Kanaalkeuze bij boot bewaren');
  await a.click('Volgende');assert.ok(a.$('#draft-leewayGain'));await a.click('Vorige');
  assert.equal(a.$('#draft-portK').value,'1.04');assert.equal(a.run('A.D.ch.BSP[200]'),before);
  await a.click('Voorstel toepassen');assert.ok(Math.abs(a.run('A.D.ch.BSP[200]')-before*1.04)<1e-8);
  assert.equal(a.run("WF.library.boats[0].speedoLayout.port"),'BSP Bsp');
  await a.run('WF.persist()');assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});

test('BSP means use the selected tack, physical sensor, current and draft',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  // The active sensor is deliberately opposite the tack. GPS has a fixed offset per tack.
  a.run(`const ch=A.raw.ch;
    ch['BSP active']=Float64Array.from(ch.TWA,v=>v<0?2:1);
    ch.BSP=Float64Array.from(ch.TWA,v=>v<0?5:10);
    ch.SOG=Float64Array.from(ch.TWA,v=>v<0?5.5:9.5);
    ch.COG.fill(90);
    ch['BSP Bsp']=ch.BSP.slice();ch['BSP Sb']=ch.BSP.slice();
    WF.recompute();STUDIO.generate({...SL.phaseDefaults(A.cfg),polMin:0,polMax:300});STUDIO.setPhaseQuality({sdBsp:.1});show('review');`);
  a.$('#approve-phases').click();await pause(30);
  a.run("show('cal')");
  a.fill('#cal-current-source','manual');a.fill('#cal-current-set','90');a.fill('#cal-current-drift','0.5');
  const box='#cal-delta-speed', summary='#cal-bsp-means';
  const row=group=>summary+' [data-group="'+group+'"]';
  const cell=(group,series,metric)=>a.$(row(group)+' [data-series="'+series+'"][data-metric="'+metric+'"]');
  const value=(group,series,metric)=>parseFloat(cell(group,series,metric).textContent.replace(',','.'));
  const select=(label,v)=>a.fill(box+' select[aria-label="'+label+'"]',v);
  const seriesToggle=series=>a.$(box+' input[data-series="'+series+'"]');
  for(const [group,raw,rawPct,corrected,correctedPct] of [['BB',.5,10,0,0],['SB',-.5,-5,-1,-10]]){
    assert.ok(value(group,'raw','count')>0);
    assert.equal(value(group,'corrected','count'),value(group,'raw','count'));
    assert.equal(value(group,'raw','delta'),raw);assert.equal(value(group,'raw','pct'),rawPct);
    assert.equal(value(group,'corrected','delta'),corrected);assert.equal(value(group,'corrected','pct'),correctedPct);
  }
  assert.equal(value('difference','raw','delta'),1);
  assert.equal(value('difference','raw','pct'),15);assert.match(cell('difference','raw','pct').textContent,/pp/);
  select('Boeg','BB');
  assert.equal(value('BB','raw','pct'),10);assert.equal(a.$(row('difference')),null);
  select('Boeg','');
  select('Groeperen op','sensor');
  assert.equal(value('BB','raw','pct'),-5);assert.equal(value('SB','raw','pct'),10);
  select('BSP-sensor','Bakboord');assert.equal(a.$(row('difference')),null);
  seriesToggle('corrected').click();assert.equal(cell('BB','corrected','delta'),null);
  assert.equal(value('BB','raw','pct'),-5);
  seriesToggle('corrected').click();
  a.fill('#draft-bspK','1.10');await pause(300);
  assert.equal(value('BB','raw','delta'),-1.5);assert.equal(value('BB','raw','pct'),-13.64);
  assert.equal(value('BB','corrected','delta'),-2);assert.equal(a.run('A.calib.bspK'),1);
  assert.equal(a.errors.length,0,a.errors.map(e=>e.message).join('\n'));
 }finally{a.close();}
});

test('current diagnostics share the session current, sensor mapping and a reversible draft plot',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  a.run(`A.raw.ch['BSP active']=new Float64Array(A.raw.n).fill(1);
    A.raw.ch['BSP Bsp']=A.raw.ch.BSP.slice();A.raw.ch['BSP Sb']=A.raw.ch.BSP.slice();
    WF.recompute();STUDIO.generate(SL.phaseDefaults(A.cfg));show('review');`);
  a.$('#approve-phases').click();await pause(30);
  a.run("show('cal')");
  const box='#cal-delta-speed', sel=name=>a.$(box+' select[aria-label="'+name+'"]');
  assert.equal(sel('Horizontale as').value,'bsp');
  assert.match(sel('BSP-sensor').textContent,/Bakboord/);
  a.fill('#cal-current-source','manual');a.fill('#cal-current-set','90');a.fill('#cal-current-drift','0.7');
  assert.ok(a.$(box+' input[data-series="corrected"]').checked);
  const base=a.run('A.D.ch.BSP[200]');
  const readSpeed=async()=>{
    const det=a.$(box+' details');det.open=true;det.dispatchEvent(new a.w.Event('toggle'));
    const cells=det.querySelector('tbody tr').cells;
    return Number(cells[cells.length-2].textContent.replace(',','.'));
  };
  const originalDelta=await readSpeed();
  a.fill('#draft-bspK','1.05');await pause(300);
  assert.ok(await readSpeed()<originalDelta-.10);
  assert.ok(a.$(box+' canvas[data-axis="bsp"]'));assert.ok(a.$(box+' canvas[data-axis="heel"]'));
  assert.match(a.$('#t-cal').textContent,/Grafiek met voorstel/);
  assert.equal(a.run('A.D.ch.BSP[200]'),base);
  a.fill('#draft-bspK','1.03');
  assert.match(a.$('#t-cal').textContent,/Voorstel gewijzigd/);
  await a.click('Kompas & leeway');
  assert.equal(a.$('#cal-delta-heading select[aria-label="Horizontale as"]').value,'heading');
  assert.equal(a.$('#cal-current-source').value,'manual');assert.equal(a.$('#cal-current-set').value,'90');
  assert.equal(a.$('#cal-current-drift').value,'0.7');
  a.fill('#cal-current-drift','');assert.equal(a.$('#cal-delta-heading input[data-series="corrected"]').disabled,true);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});

test('bulk TWA suggestions require reviewed local pairs and cannot stack on a draft',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  a.run(`const n=1600,side=i=>Math.floor(i/200)%2?1:-1,seq=fn=>Float64Array.from({length:n},(_,i)=>fn(i));
    const twd=i=>side(i)<0?4:356;
    A.raw={n,t0:A.raw.t0,ch:{BSP:seq(()=>6),TWS:seq(()=>12.5),TWA:seq(i=>43*side(i)),
      TWD:seq(twd),HDG:seq(i=>SL.w360(twd(i)-43*side(i)))}};
    A.events=null;A.polar=null;WF.recompute();
    WF.applyCalibration({...SL.CAL0,twa:[{tws:10,up:1,dn:7},{tws:15,up:1,dn:5}]});
    STUDIO.generate(SL.phaseDefaults(A.cfg));show('review');`);
  a.$('#approve-phases').click();await pause(30);
  a.run("show('cal')");
  const read=()=>JSON.parse(a.run('JSON.stringify(WF.session.draft.twa)'));
  const original=read();
  await a.click('Modelsuggesties naar voorstel');assert.deepEqual(read(),original);
  a.run(`for(const m of A.D.mans.filter(m=>m.type==='Tack')){
    const p=SL.defaultPair(A.D,m);WF.session.manoeuvrePairs[p.key]={...p,approved:true};
   }show('cal');`);
  assert.ok(a.run('SL.calibrationReferences(A.D,WF.session).pairs.length>=3'));
  await a.click('Modelsuggesties naar voorstel');
  const proposed=read();assert.deepEqual(proposed,[original[0],{tws:12.5,up:4,dn:6},original[1]]);
  await a.click('Modelsuggesties naar voorstel');assert.deepEqual(read(),proposed);
  await a.click('Voorstel toepassen');
  const angles=JSON.parse(a.run('JSON.stringify([A.D.ch.TWA[100],A.D.ch.TWA[300],A.D.ch.TWD[100],A.D.ch.TWD[300]])'));
  assert.deepEqual(angles,[-47,47,0,0]);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});

test('replay opens before phase generation, compares legs and carries selection into saved analysis',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  assert.equal(a.run('A.tab'),'replay');
  assert.equal(a.run('A.D.phases.length'),0);
  await a.click('R1 · 1');
  const r1=a.run('JSON.stringify(WF.session.selections.analysis)');
  assert.equal(a.run('WF.rangeIndices()[0]'),300);
  assert.equal(a.run('A.cur'),300);
  await a.click('Bewaar A');await a.click('Rakken');await a.click('R1 · 3');await a.click('Bewaar B');
  assert.equal(a.run('JSON.stringify(WF.session.selections.A)'),r1);
  assert.match(a.$('.replay-list').textContent,/B − A/);
  const expectedA=a.$('.replay-list tbody tr:nth-child(2) td:nth-child(2)').textContent;
  const r3=a.run('JSON.stringify(WF.session.selections.B)');
  assert.notEqual(r3,r1);
  await a.click('Grafieken');a.fill('#replay-channel-3','Heel');await a.click('Toepassen');
  assert.equal(a.run('WF.session.replayChannels.join()'),'BSP,TWS,Heel');
  await a.click('Overzicht');
  for(let n=0;n<100&&a.run('A.tab')!=='analysis';n++)await pause(10);
  assert.equal(a.run('A.tab'),'analysis');
  assert.equal(a.run('JSON.stringify(WF.session.selections.analysis)'),r3);
  assert.equal(a.$('.compare-reference tbody tr td:nth-child(2)').textContent,expectedA);
  assert.equal(a.run('WF.session.analysisVersions.length'),1);
  assert.ok(a.run('A.D.phases.length')>100);
  await a.click('Replay');await a.click('Reset');[...a.w.document.querySelectorAll('#t-replay button')].find(b=>b.textContent==='Manoeuvres').click();await pause(30);
  a.fill('#turn-sort','Meeste verlies');a.fill('#turn-type','Tack');
  const first=a.$('.replay-list tbody tr');assert.match(first.textContent,/Tack/);
  first.querySelector('button').click();
  assert.equal(a.run('WF.rangeIndices()[1]-WF.rangeIndices()[0]'),91);
  assert.equal(a.run('A.cur-WF.rangeIndices()[0]'),30);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('replay: single cursor click preserves the selected leg, dragging selects a smaller interval',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');await a.click('R1 · 1');
  const strip=a.$('.desk-strip'),before=a.run('JSON.stringify(WF.session.selections.analysis)');
  strip.onpointerdown({offsetX:240});strip.onpointerup({offsetX:240});
  assert.equal(a.run('JSON.stringify(WF.session.selections.analysis)'),before);
  strip.onpointerdown({offsetX:240});strip.onpointermove({offsetX:450});strip.onpointerup({offsetX:450});
  assert.notEqual(a.run('JSON.stringify(WF.session.selections.analysis)'),before);
  assert.match(a.$('.replay-range').textContent,/Selectie/);
  await a.click('Reset');assert.equal(a.run('WF.session.selections.analysis'),null);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('two reversed map clicks select the inclusive sample range and replay follows the saved session',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');await a.click('R1 · 1');
  const map=a.$('.desk-map');
  const loc=i=>a.run('(()=>{const geo=drawMap(document.createElement("canvas"),{w:700,h:320,view:WF.session.deskMap,range:WF.rangeIndices(),bounds:(()=>{const g=mapGeom(A.D),[lo,hi]=WF.rangeIndices(),b=v=>[Math.min(...v.slice(lo,hi)),Math.max(...v.slice(lo,hi))];return {bx:b(g.x),by:b(g.y)}})()});return {offsetX:geo.X('+i+'),offsetY:geo.Y('+i+')}})()');
  await a.click('Selecteer op track');
  for(const i of [525,435]){const pt=loc(i);map.onpointerdown(pt);map.onpointerup(pt);}
  assert.deepEqual(Array.from(a.run('WF.rangeIndices()')),[435,526]);
  assert.equal(a.$('#replay-track-select').getAttribute('aria-pressed'),'false');
  await a.run('WF.persist()');a.run("show('sessions')");await a.click('Replay');
  for(let n=0;n<100&&a.run('A.tab')!=='replay';n++)await pause(10);
  assert.equal(a.run('A.tab'),'replay');
  assert.deepEqual(Array.from(a.run('WF.rangeIndices()')),[435,526]);assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});

test('linked XY on a leg: brush, table, time selection, matched A/B traces and saved layout',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');await a.click('R1 · 1');await a.click('XY-plot');
  assert.match(a.$('.xy-context').textContent,/21 fases/);
  const before=a.run('JSON.stringify(WF.session.selections.analysis)');
  const canvas=a.$('.xy-canvas');
  canvas.onpointerdown({offsetX:0,offsetY:0});
  canvas.onpointermove({offsetX:550,offsetY:260});canvas.onpointerup({offsetX:550,offsetY:260});
  assert.match(a.$('.xy-info').textContent,/Kader · 21/);
  assert.equal(a.run('JSON.stringify(WF.session.selections.analysis)'),before);
  await a.click('Wis kader');await a.click('Tabel');
  a.$('.xy-table tbody button').click();
  assert.deepEqual(Array.from(a.run('WF.rangeIndices()')),[300,330]);
  assert.equal(a.run('A.cur'),314);
  await a.click('Snellere referentie');assert.match(a.$('dialog').textContent,/VMG/);
  assert.equal(a.run('WF.session.selections.A'),null);
  await a.click('Vergelijk als A en B');
  assert.equal(a.run('WF.session.replayPanel'),'A/B');
  assert.equal(a.run('WF.session.selections.A.start'),a.run('iT(300)'));
  assert.ok(a.run('WF.session.selections.B.start>iT(330)'));
  a.fill('#ab-channel','Heel');assert.equal(a.$('#ab-channel').value,'Heel');
  a.$('.ab-plot .xy-canvas').dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  assert.match(a.$('.ab-head span').textContent,/\+1 s/);
  a.$('.divider-y').dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}));
  assert.equal(a.run('WF.session.replayLayout.strip'),39);
  assert.equal(a.run('A.D.phases.length'),0);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('linked XY filters can be reset and saved phase mode leaves approved phases untouched',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run("STUDIO.generate(SL.phaseDefaults(A.cfg));show('replay')");
  const before=a.run('JSON.stringify(WF.session.phaseBuild)');
  await a.click('XY-plot');a.fill('#xy-duration','saved');assert.equal(a.$('#xy-duration').value,'saved');
  a.fill('#xy-x','abs_heel');a.fill('#xy-y','BSP');
  await a.click('Filters');a.fill('#xy-minWind','45');a.fill('#xy-maxWind','10');
  await a.click('Filters toepassen');assert.match(a.$('dialog [role=alert]').textContent,/ondergrens/);
  a.fill('#xy-maxWind','50');await a.click('Filters toepassen');
  assert.match(a.$('.desk-side').textContent,/Geen volledige fases/);
  await a.click('Standaardwaarden');assert.ok(a.$('.xy-canvas'));
  assert.equal(a.run('JSON.stringify(WF.session.phaseBuild)'),before);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('XY brushing compares a subset and exports only its phases, then cursor keys select one interval',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');await a.click('R1 · 1');await a.click('XY-plot');
  const cv=a.$('.xy-canvas');
  cv.onpointerdown({offsetX:0,offsetY:0});cv.onpointerup({offsetX:310,offsetY:260});
  const n=Number(a.$('.xy-info b').textContent.split(' · ')[1]);assert.ok(n>1&&n<21);
  await a.click('Vergelijk met rest');assert.match(a.$('dialog').textContent,/Overig/);await a.click('Sluiten');
  a.run('window.exported=null;dl=(name,data)=>{window.exported=data}');
  await a.click('CSV');assert.equal(a.w.exported.split('\r\n').length,n+1);
  assert.match(a.w.exported,/TWS · kn/);
  const key=k=>cv.dispatchEvent(new a.w.KeyboardEvent('keydown',{key:k,bubbles:true}));
  key('Escape');key('ArrowRight');key('Enter');
  assert.deepEqual(Array.from(a.run('WF.rangeIndices()')),[330,360]);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});

test('home preview has no side effects and the workspace keeps the selected leg between panels',async()=>{
 const a=await app();try{
  assert.ok(a.$('.session-preview canvas'));assert.equal(a.run('WF.library.sessions.length'),0);
  assert.equal(a.run('A.D==null'),true);
  assert.equal(a.$('#wf-flow [aria-current]').dataset.tab,'home');
  await a.click('Bekijk voorbeeld');await a.click('R1 · 1');
  const range=a.run('JSON.stringify(WF.session.selections.analysis)');
  a.fill('#trace-profile','Wind');assert.equal(a.run('WF.session.replayChannels.join()'),'TWS,TWD,TWA,HDG');
  await a.click('Metingen');
  const first=a.$('.meter-grid tbody tr'),avg=first.cells[2].textContent;
  assert.match(first.cells[0].textContent,/TWS/);
  const slider=a.$('#desk-scrubber');
  a.fill('#desk-scrubber',String(+slider.value+19));
  assert.equal(first.cells[1].textContent,a.run('f1(A.D.ch.TWS[A.cur],2)'));
  assert.equal(first.cells[2].textContent,avg);
  a.fill('.replay-list input[type=search]','Heel');assert.ok(first.hidden);
  await a.click('Heel');
  assert.equal(a.run('WF.session.replayChannels.join()'),'TWS,TWD,TWA,Heel');
  await a.click('Fases');
  assert.ok(a.$('#review-reason'));
  assert.equal(a.run('JSON.stringify(WF.session.selections.analysis)'),range);
  assert.ok(a.$('#t-review .divider-x'));
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('jump to a specialist view via search, keep preparation checks and reset filters',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');await a.click('R1 · 1');
  a.w.document.dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'k',metaKey:true,bubbles:true}));
  a.fill('.view-search input','VMG');
  a.$('.view-results button').click();
  for(let n=0;n<100&&a.run('A.tab')!=='perf';n++)await pause(10);
  assert.equal(a.run('A.tab'),'perf');assert.equal(a.$('dialog[open]'),null);assert.match(a.$('#banner').textContent,/fases van 30 s gemaakt/);
  assert.equal(a.$('#session-nav [aria-current]').dataset.tab,'perf');
  a.fill('#analysis-tack','Port');
  assert.equal(a.$('.analysis-strip #analysis-tack.in-use').value,'Port');
  await a.click('Prestart');assert.equal(a.$('#analysis-tack').value,'Port');
  await a.click('Filters wissen');
  assert.equal(a.run('WF.session.selections.analysis'),null);
  assert.equal(a.$('.analysis-strip .in-use'),null);
  assert.equal(a.run('WF.session.analysisVersions.length'),1);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('day overview navigates between races independently of the inspector and keeps map labels',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');await a.click('Metingen');
  a.fill('#map-numbers','60');
  a.$('.day-band button[aria-label^="R2.1 "]').click();
  assert.equal(a.run('WF.session.replayRace'),'2');
  assert.equal(a.run('WF.session.replayPanel'),'Metingen');
  assert.equal(a.$('#map-numbers').value,'60');
  assert.equal(a.$('.day-band button[aria-pressed=true]').textContent,'R2.1');
  await a.click('Alle rakken');assert.equal(a.run('WF.session.viewport'),null);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('first session accepts a log together with the boat name',async()=>{
 const a=await app();try{
  const log=['Time,BSP,TWA,TWS',...Array.from({length:120},(_,i)=>new Date(Date.UTC(2026,1,1,10,0,i)).toISOString()+',6,45,12')].join('\n');
  const picker=a.$('#first-files');
  Object.defineProperty(picker,'files',{value:[{name:'first.csv',text:async()=>log}]});
  picker.dispatchEvent(new a.w.Event('change',{bubbles:true}));
  a.fill('#new-boat-name','Trial 1');await a.click('Boot toevoegen');
  for(let n=0;n<100&&a.run('A.tab')!=='analysis';n++)await pause(10);
  assert.equal(a.run('A.tab'),'analysis');assert.equal(a.run('A.raw.n'),120);
  assert.equal(a.run('WF.session.profile.name'),'Trial 1');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});

test('time dialog saves edited times directly, handles invalid ranges inline and resets zoom',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');await a.click('R1 · 1');
  const local=i=>a.run('dstr(iT('+i+')).replace(" ","T")');
  const before=a.run('JSON.stringify(WF.session.selections.analysis)');
  for(const [letter,start] of [['A',410],['B',510]]){
    await a.click('Tijdvak');
    a.fill('#range-from',local(start));a.fill('#range-to',local(start-1));
    await a.click('Bewaar als '+letter);
    assert.ok(a.$('dialog .range-error').textContent);assert.equal(a.run('WF.session.selections.'+letter),null);
    a.fill('#range-to',local(start+60));await a.click('Bewaar als '+letter);
    assert.equal(a.run('WF.session.selections.'+letter+'.start'),a.run('iT('+start+')'));
    assert.equal(a.run('WF.session.selections.'+letter+'.end'),a.run('iT('+(start+60)+')'));
    assert.equal(a.run('JSON.stringify(WF.session.selections.analysis)'),before);
  }
  await a.click('Tijdvak');await a.click('Hele sessie');
  assert.equal(a.run('WF.session.viewport'),null);
  assert.equal(a.run('WF.session.selections.analysis'),null);
  assert.equal(a.run('WF.session.selections.B.start'),a.run('iT(510)'));
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('shared mode wins over local modes, and clearing filters restores the whole graph',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');await a.click('R1 · 1');
  a.run('STUDIO.generate(SL.phaseDefaults(A.cfg),false,true)');await a.run('STUDIO.publish()');
  await a.click('Filters wissen');
  assert.equal(a.run('WF.session.viewport'),null);
  await a.click('Snelheid & VMG');
  assert.equal(a.run('A.tab'),'perf');assert.ok(a.$('#pf-mode'));
  a.fill('#analysis-mode','Downwind');
  assert.equal(a.$('#pf-mode'),null);
  assert.ok(a.$('#t-perf canvas'));
  await a.click('XY & correlaties');
  assert.equal(a.$('#xy-mode'),null);
  assert.match(a.$('#t-xy').textContent,/downwind/);
  await a.click('Filters wissen');assert.ok(a.$('#xy-mode'));
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('viewing calibration suggestions keeps the saved analysis current until an actual decision',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');await a.run('STUDIO.publish()');
  await a.click('Kalibratieparen');
  assert.ok(a.$('#pair-before-start'));
  await a.click('Volgende manoeuvre');
  assert.ok(a.run('STUDIO.current()'));
  await a.click('Overzicht');
  assert.equal(a.run('A.tab'),'analysis');assert.equal(a.run('WF.session.viewport'),null);
  assert.equal(a.run('WF.session.analysisVersions.length'),1);
  await a.click('Kalibratieparen');await a.click('Afwijzen & volgende');
  assert.equal(a.run('STUDIO.current()'),false);
  assert.equal(a.run('Object.values(WF.snapshot().manoeuvrePairs).filter(p=>p.rejected).length'),1);
  await a.click('Besluit herstellen');assert.equal(a.run('STUDIO.current()'),true);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('saved comparison counts valid samples, wraps TWD deltas and tolerates missing graph channels',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');await a.run('STUDIO.publish()');
  a.run(`WF.session.selections.A={start:iT(400),end:iT(410)};
         WF.session.selections.B={start:iT(500),end:iT(510)};
         A.D.ch.TWD.fill(359,400,410);A.D.ch.TWD.fill(1,500,510);
         A.D.ch.TWD[403]=NaN;show('analysis')`);
  const twd=[...a.w.document.querySelectorAll('.compare-reference tbody tr')].find(row=>row.cells[0].textContent.startsWith('TWD'));
  assert.deepEqual([...twd.cells].slice(1).map(cell=>cell.textContent),['359.00','1.00','+2.00','9','10']);
  a.run("WF.session.dayChannels=['UnknownChannel'];show('daycharts')");
  assert.ok(a.$('#day-channel-0'));a.fill('#day-channel-0','BSP');
  assert.equal(a.run('WF.session.dayChannels[0]'),'BSP');
  await a.click('Verwijder grafiek');assert.equal(a.run('WF.session.dayChannels.length'),0);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('resizing keeps the debrief draft',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');await a.run('STUDIO.publish()');
  a.run("show('analysis')");
  a.fill('#debrief-note','Tack 3 opnieuw bekijken');
  const work=a.$('.work');
  Object.defineProperty(work,'clientWidth',{value:600});
  a.w.dispatchEvent(new a.w.Event('resize'));await pause(240);
  assert.equal(a.$('#debrief-note').value,'Tack 3 opnieuw bekijken');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('filtered race overview ignores unrelated replay zoom and opens the right leg',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');
  a.run('STUDIO.generate(SL.phaseDefaults(A.cfg))');await a.run('STUDIO.publish()');
  a.run("WF.session.viewport=[0,90];A.cur=12;show('analysis')");
  a.fill('#analysis-race','2');
  const blocks=JSON.parse(a.run("JSON.stringify(SL.replayBlocks(A.D).filter(b=>b.race===2))"));
  assert.ok(blocks.length);
  assert.equal(+a.$('#t-analysis input[aria-label="Tijdcursor"]').min,blocks[0].lo);
  assert.equal(a.run('A.cur'),blocks[0].lo);
  assert.equal(a.$('.leg-matrix tbody').rows.length,blocks.length);
  assert.ok(a.$('#analysis-tools').hidden);
  assert.equal(a.$('#session-nav [aria-current]').dataset.tab,'analysis');assert.ok(a.$('#session-files-open'));
  a.$('.leg-matrix .leg-open').click();
  assert.equal(a.run('A.tab'),'replay');
  assert.deepEqual(Array.from(a.run('WF.rangeIndices()')),[blocks[0].lo,blocks[0].hi]);
  assert.equal(a.run('WF.session.replayRace'),'2');
  assert.equal(a.$('#session-nav [aria-current]').dataset.tab,'replay');
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('replay keeps independent chart and polar controls and supports a session shortcut',async()=>{
 const a=await app();try{
  await a.click('Bekijk voorbeeld');await a.click('Home');
  a.$('.home-legs button').click();
  assert.equal(a.run('WF.rangeIndices()[0]'),300);
  const selected=a.run('JSON.stringify(WF.session.selections)');
  a.$('.layout-choice').click();assert.ok(a.$('.prep-desk.wide-timeline'));
  a.$('.polar-trace').click();
  await a.click('Metingen');
  assert.equal(a.$('.polar-trace').getAttribute('aria-pressed'),'false');
  assert.ok(a.$('.prep-desk.wide-timeline'));
  assert.equal(a.run('JSON.stringify(WF.session.selections)'),selected);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('polar preview, validation, session override and future boat default are independent',async()=>{
 const a=await app();try{
  const load=async(text,name)=>{
    const upload=a.$('#polar-file');
    Object.defineProperty(upload,'files',{value:[{name,text:async()=>text}],configurable:true});
    await upload.onchange();
  };
  await a.click('Bekijk voorbeeld');
  const original=a.run('A.D.ch.Target_BSP[400]');
  assert.equal(a.$('#polar-control span').textContent,'Polar');
  a.$('#polar-control').click();assert.ok(a.$('.polar-preview canvas'));
  await load('nonsense','bad.pol');
  assert.ok(a.$('.polar-manager footer button').disabled);
  assert.equal(a.run('A.D.ch.Target_BSP[400]'),original);
  await load('6 40 4 100 5 150 4\n18 40 6 100 7 150 6','custom.pol');
  assert.equal(a.$('.polar-preview tbody').rows.length,2);
  assert.equal(a.run('A.D.ch.Target_BSP[400]'),original);
  await a.click('Toepassen op deze sessie');
  const after=a.run('A.D.ch.Target_BSP[400]');
  assert.notEqual(after,original);assert.equal(a.run('A.files.polar'),'custom.pol');
  assert.equal(a.run('WF.library.boats[0].polar'),null);
  await a.click('Bootinstellingen');await a.click('Polar toevoegen');
  await load('6 40 5 100 6 150 5\n18 40 7 100 8 150 7','default.pol');
  await a.click('Opslaan voor nieuwe sessies');
  assert.equal(a.run('A.D.ch.Target_BSP[400]'),after);
  await a.run('WF.create(WF.library.boats[0].id)');
  assert.equal(a.run('A.files.polar'),'default.pol');
  assert.equal(a.run('A.polar.rows[0].pts[0][1]'),5);
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('an event file whose clock does not fit the log is placed by its turns, in any import order',async()=>{
 const turns=[400,900,1500,2300,2900,3700],stamp=i=>new Date(Date.UTC(2026,4,14,9)+i*1000).toISOString().slice(0,19).replace('T',' ');
 let side=1,k=0;const rows=['Utc,BSP,TWA'];for(let i=0;i<4500;i++){if(i===turns[k]){side=-side;k++;}rows.push(stamp(i)+',7,'+42*side);}
 const part=(name,gun,list)=>({name,text:async()=>`<daysail><utc_offset><event_file hours="2" /></utc_offset><events><event date="2026-05-14" time="${stamp(gun).slice(11)}" type="RaceStartGun" attribute="1" /></events><tackjibes>`+list.map(i=>`<tackjibe datetime="${stamp(i)}" istack="true" isvalidcalib="true" isvalidperf="true" />`).join('')+'</tackjibes></daysail>'});
 const log={name:'log.csv',text:async()=>rows.join('\n')},ev=part('dag.ev.xml',100,turns),more=part('meer.ev.xml',200,turns);
 for(const order of [[[log,ev]],[[ev,log]],[[ev],[log]],[[log],[ev]],[[ev,more,log]],[[log,ev],[more]]]){
  const a=await app();try{
   a.fill('#new-boat-name','Klokboot');await a.click('Boot toevoegen');
   for(const files of order){a.w.files=files;await a.run('WF.importFiles(files)');}
   assert.equal(a.run('A.cfg.logOff'),2,JSON.stringify(order.map(f=>f.map(x=>x.name))));assert.equal(a.run('A.cfg.dispOff'),0);
   const starts=JSON.parse(a.run("JSON.stringify(A.events.events.filter(e=>e.type==='RaceStartGun').map(e=>(e.tl+(A.cfg.logOff-A.cfg.evOff)*36e5-A.raw.t0)/1000))"));
   assert.deepEqual(starts,order.flat().includes(more)?[100,200]:[100]);
   if(!order.flat().includes(more))assert.match(a.$('#banner').textContent,/2 uur later gezet/);
   assert.deepEqual(a.errors,[]);
  }finally{a.close();}
 }
});

/* A day of sailing with a start, a tack and a mark, as Expedition and RaceReplay would write it. */
const dayFiles=(day,{polar='',name}={})=>{
 const base=Date.UTC(2026,4,day,10),rows=['Time,BSP,TWA,TWS,HDG'];
 for(let i=0;i<900;i++)rows.push(new Date(base+i*1000).toISOString()+','+(7+Math.sin(i/40)/5).toFixed(2)+','+(i<450?-44:44)+',12,'+(i<450?94:6));
 const d='2026-05-'+String(day).padStart(2,'0'),tag=(time,type,attribute)=>`<event date="${d}" time="${time}" type="${type}" attribute="${attribute}" comments="" />`;
 const xml=`<daysail><utc_offset><event_file hours="0"/><log_file hours="0"/></utc_offset><date val="${d}"/><boat val="Testboot"/><events utc_offset_hours="0">`+tag('10:01:00','RaceStartGun','1')+tag('10:14:00','RaceMark','1')+'</events></daysail>';
 const file=(n,t)=>({name:n,size:t.length,text:async()=>t});
 return {log:file(name||'log-2026May'+String(day).padStart(2,'0')+'.csv',rows.join('\n')),ev:file(day+'.ev.xml',xml)};
};
const until=async(fn,what)=>{for(let n=0;n<600;n++){if(await fn())return;await pause(20);}throw new Error('Timed out waiting for '+what);};
test('a folder becomes one session per day, prepared and in the season, and is not loaded twice',async()=>{
 const a=await app();try{
  const one=dayFiles(11),two=dayFiles(12),copy=dayFiles(12,{name:'log-2026May12_test.csv'}),loose=dayFiles(13,{name:'log_extra.csv'});
  a.w.folder=[one.log,one.ev,two.log,two.ev,copy.log,loose.log];
  a.run('FolderImport.review(folder)');await until(()=>a.$('.folder-days table'),'the plan');
  assert.equal(a.$('.folder-days tbody').rows.length,2);assert.match(a.$('.folder-dialog').textContent,/1 logs zonder datum/);
  a.fill('#folder-boat','Testboot');await a.click('2 dagen laden');
  await until(()=>/^2 dagen geladen/.test(a.$('.folder-dialog [role=status]').textContent),'both days');
  await a.click('Sluiten');
  assert.equal(a.run('WF.library.sessions.length'),2);assert.equal(a.run('WF.library.boats.length'),1);
  assert.equal(a.run('A.S.days.map(d=>d.date).join()'),'2026-05-11,2026-05-12');
  assert.equal(a.run('new Set(A.S.days.map(d=>d.session)).size'),2);
  a.run('FolderImport.review(folder)');await until(()=>a.$('.folder-days table'),'the plan again');
  assert.equal(a.$('.folder-days tbody').querySelectorAll('input:checked').length,0);
  await a.click('Sluiten');assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
test('the season follows a session, respects a removed day and forgets a deleted session',async()=>{
 const a=await app();try{
  const one=dayFiles(11);a.w.day=[one.log,one.ev];
  a.fill('#new-boat-name','Testboot');await a.click('Boot toevoegen');await a.run('WF.importFiles(day)');
  assert.equal(a.run('A.tab'),'analysis');assert.equal(a.run('A.S.days.length'),1);assert.equal(a.run('STUDIO.current()'),true);
  // A changed race start is worked into the phases and the season without a question.
  const before=a.run('A.S.days[0].phases.length');
  a.run("A.events.events[0].tl+=300000;WF.recompute();WF.touch()");await a.run("STUDIO.openAnalysis('analysis')");
  assert.equal(a.run('STUDIO.current()'),true);assert.equal(a.run('A.S.days.length'),1);assert.ok(before>0);
  a.run("show('season')");await a.click('Verwijderen');assert.equal(a.run('A.S.days.length'),0);
  a.run('seasonSync()');assert.equal(a.run('A.S.days.length'),0);assert.equal(a.run('WF.seasonMissing().length'),0);
  a.run('WF.library.seasonSkip=[];');a.run("show('season')");await a.click('Toevoegen');await until(()=>a.run('A.S.days.length')===1&&a.run('A.tab')==='season','the day back in the season');
  a.run("show('setup')");await a.click('Sessie verwijderen…');assert.equal(a.run('WF.library.sessions.length'),1);
  await a.click('Sessie verwijderen');await until(()=>a.run('WF.library.sessions.length')===0,'removal');
  assert.equal(a.run('A.S.days.length'),0);assert.equal(a.run('A.tab'),'home');
  const b=await app(a.indexedDB);try{assert.equal(b.run('WF.library.sessions.length'),0);assert.deepEqual(b.errors,[]);}finally{b.close();}
  assert.deepEqual(a.errors,[]);
 }finally{a.close();}
});
