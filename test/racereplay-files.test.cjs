const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib');
const ctx=vm.createContext({console,structuredClone,Response,Blob,DecompressionStream,TextDecoder});
for(const s of ['core','core2','core3','sessionflow','seasondata','phasetable'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/'+s+'.js'),'utf8'),ctx);
const SL=vm.runInContext('SL',ctx);

const HEAD=['Type','Tack','StartTime','Duration','Sails','RaceLeg','TWS','TWA','Perf','Vmg%','tgBsp%','Pol%','BSP','COG','HEEL','HDG','SOG'];
const ROWS=[
 ['Race','Port/Up','2025-05-02 12:00:00','00:30','J2','R1L1','12.0','40.0','','95.0','98.0','97.0','7.50','50','-20','50','7.4'],
 ['Race','Stbd/Dn','2025-05-02 12:10:00','00:40','A2','R1L2','14.0','150.0','','99.0','101.0','100.0','9.00','190','-5','190','9.1'],
 ['Race','Stbd/Dn','2025-05-02 12:10:00','00:40','A2','R1L2','14.0','150.0','','99.0','101.0','100.0','9.00','190','-5','190','9.1'],
 ['PortStbd','Port/Up','2025-05-02 12:00:00','10:00','J2','R1L1','12.0','40.0','','95.0','98.0','97.0','7.50','50','-20','50','7.4'],
 ['Race','Port/Rch','2025-05-03 12:00:00','00:30','J2','none','12.0','90.0','','','','97.0','8.00','50','-20','50','7.9'],
];
const tsv=rows=>rows.map(r=>r.join('\t')).join('\n')+'\n';
const check=days=>{
 assert.equal(days.length,2);assert.equal(days.reduce((n,d)=>n+d.phases.length,0),3,'the duplicate and the both-tack average are left out');
 const season=SL.newSeason();SL.seasonMerge(season,days);const pool=SL.seasonPool(season),[a,b]=pool.filter(p=>p.day==='2025-05-02').sort((x,y)=>x.v.TWS-y.v.TWS);
 assert.deepEqual([a.mode,a.tack,a.race,a.sails],['Upwind','Port',1,'J2']);assert.equal(a.v['VMG%'],95);assert.equal(Math.sign(a.v.TWA),-1);
 assert.deepEqual([b.mode,b.tack],['Downwind','Stbd']);assert.equal(b.v.TWA,150);
 assert.equal(pool.find(p=>p.day==='2025-05-03').mode,'Reaching');
};
test('the RaceReplay phase table becomes season days',()=>{
 const csv=SL.seasonCsv(tsv([HEAD,...ROWS]),'Testboot');check(SL.seasonFromPhaseCsv(csv));assert.match(csv,/Testboot/);
 for(const other of ['{"app":"SailLens"}','StartDateTime,TWS\n1,2\n','Utc,BSP\n1,2\n'])assert.equal(SL.seasonCsv(other,'x'),other,'other files pass through');
});
function zip(files){
 const parts=[],dir=[];let at=0;
 for(const [name,text]of files){const n=Buffer.from(name),raw=Buffer.from(text),z=zlib.deflateRawSync(raw),h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(8,8);h.writeUInt32LE(z.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(n.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(8,10);c.writeUInt32LE(z.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(at,42);
  parts.push(h,n,z);dir.push(c,n);at+=30+n.length+z.length;}
 const d=Buffer.concat(dir),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(files.length,10);e.writeUInt32LE(d.length,12);e.writeUInt32LE(at,16);return Buffer.concat([...parts,d,e]);
}
test('the same table opens straight from Excel',async()=>{
 const shared=[],col=i=>String.fromCharCode(65+i),cell=(v,r,i)=>v===''?'':/^-?[\d.]+$/.test(v)?`<c r="${col(i)}${r}"><v>${v}</v></c>`:`<c r="${col(i)}${r}" t="s"><v>${shared.push(v)-1}</v></c>`;
 const sheet='<worksheet><sheetData>'+[HEAD,...ROWS].map((r,k)=>`<row r="${k+1}">${r.map((v,i)=>cell(v,k+1,i)).join('')}</row>`).join('')+'</sheetData></worksheet>';
 const data=zip([['xl/worksheets/sheet1.xml',sheet],['xl/sharedStrings.xml','<sst>'+shared.map(s=>`<si><t>${s}</t></si>`).join('')+'</sst>']]);
 const file=(name,b)=>({name,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length),text:async()=>b.toString()});
 check(SL.seasonFromPhaseCsv(await SL.readSeasonFile(file('fases.xlsx',data),'Testboot')));
 await assert.rejects(SL.readSeasonFile(file('leeg.xlsx',zip([['xl/worksheets/sheet1.xml','<worksheet/>']])),'x'),/geen fasetabel/);
 await assert.rejects(SL.readSeasonFile(file('stuk.xlsx',Buffer.from('geen zip')),'x'),/geen leesbaar Excel/);
});

const demo=(extra='')=>{const d=SL.demo(),ev={...d.events,xml:'<daysail>'+extra+'</daysail>'};return SL.analyse(d.raw,{events:ev,polar:d.polar,cfg:{evOff:2}});};
const stamp=(D,i,s=0)=>new Date(D.raw.t0+(i+s)*1000+2*36e5).toISOString().slice(0,19);
test('manoeuvres follow the windows and rejections saved in the event file',()=>{
 const D=demo(),usable=D.mans.filter(m=>Number.isFinite(m.loss)),[a,b]=usable;assert.ok(usable.length>3);
 const turn=(m,o)=>`<tackjibe datetime="${stamp(D,m.i)}" istack="${m.type==='Tack'?'True':'False'}" isvalidcalib="True" isvalidperf="${o.valid}" timebefore="${o.before??20}" timeafter="${o.after??46}" avgtime="30" isdeleted="False" errcode="0" errmsg="${o.msg||''}"/>`;
 const E=demo('<tackjibes utc_offset_hours="2">'+turn(a,{valid:'True',before:25,after:55})+turn(b,{valid:'False',msg:'Unselected by user'})+'</tackjibes>');
 const at=m=>E.mans.find(x=>x.i===m.i);
 assert.deepEqual([at(a).before,at(a).after,at(a).fromFile],[25,55,true]);assert.ok(Number.isFinite(at(a).loss));
 assert.ok(!Number.isFinite(at(b).loss));assert.equal(at(b).excluded,'uitgezet in RaceReplay');
 assert.equal(E.mans.length,D.mans.length,'a rejected manoeuvre stays in the list');
 for(const m of usable.slice(2))assert.equal(at(m).loss,m.loss,'others are unaffected');
});

test('an Expedition log without its line of channel numbers is refused instead of misread',()=>{
  const head='!Boat,Utc,BSP,AWA,AWS,TWA,TWS,TWD,HDG',ids='!boat,0,1,2,3,4,5,6,13';
  const rows=Array.from({length:30},(_,i)=>`0,${(46000.5+i/86400).toFixed(7)},1,7.5,4,40,5,12,6,200,13,160`).join('\n');
  assert.equal(SL.parseLog([head,ids,rows].join('\n')).ch.HDG[5],160);
  assert.throws(()=>SL.parseLog([head,rows].join('\n')),/kanaalnummers/);
});

test('an offset mark stays inside the leg its top mark started',()=>{
  const raw={t0:Date.UTC(2026,5,1,10),n:900,ch:{}};for(const [k,v] of [['BSP',7],['TWA',42],['TWS',12],['TWD',200],['HDG',158]])raw.ch[k]=new Float64Array(900).fill(v);
  const at=(s,type,attr)=>({type,attr,tl:raw.t0+s*1000});
  const D=SL.analyse(raw,{polar:SL.demo().polar,events:{events:[at(0,'RaceStartGun','1'),at(300,'RaceMark','1'),at(350,'RaceMark','1dog'),at(600,'RaceMark','2'),at(850,'RaceFinish','1')]},cfg:{evOff:0,logOff:0}});
  assert.deepEqual([100,320,400,700].map(i=>D.L.leg[i]),[1,2,2,3]);
});

test('Expedition logs that change time notation or channels after a restart are read whole',()=>{
  const day=46000.5,ft=t=>String(BigInt(Math.round(t)+11644473600000)*10000n),t0=Date.UTC(2025,11,9,12);
  assert.equal((day-25569)*864e5,t0);
  const row=(stamp,id,v)=>`0,${stamp},1,7.5,${id},${v}`;
  const text=['!Boat,Utc,BSP,HDG','!boat,0,1,13',...Array.from({length:20},(_,i)=>row(ft(t0-60000+i*1000),13,150)),
    '!Boat,Utc,BSP,TWS','!boat,0,1,5',...Array.from({length:20},(_,i)=>row((day+i/86400).toFixed(9),5,12))].join('\n');
  const raw=SL.parseLog(text);
  assert.equal(raw.t0,t0-60000);assert.equal(raw.n,80);assert.equal(raw.timeBasis,'floating');
  assert.equal(raw.ch.HDG[5],150);assert.equal(raw.ch.TWS[65],12);
});

test('times in scientific notation are read, and refused once Excel has rounded them',()=>{
  const csv=f=>['Utc,BSP',...Array.from({length:30},(_,i)=>f(1343015323091220+i*100000)+',7')].join('\n');
  const good=SL.parseLog(csv(v=>`${(v/1e15).toFixed(14)}E+17`));
  assert.equal(good.n,30);assert.equal(new Date(good.t0).toISOString().slice(0,10),'2026-08-02');
  assert.throws(()=>SL.parseLog(csv(()=>'1.34302E+17')),/Excel/);
  assert.throws(()=>SL.parseLog('!boat,0,1,2\n0,1.34305E+17,1,7'),/kanaalnamen/);
});

test('rows of other boats in an Expedition log do not enter the own track',()=>{
  const rows=Array.from({length:10},(_,i)=>{const t=(46000.5+i/86400).toFixed(9);return `0,${t},1,7.5,48,39.4864,49,2.6912\n7,${t},48,39.5012,49,2.7070,51,5.1`;});
  const raw=SL.parseLog(['!Boat,Utc,BSP,Lat,Lon,SOG','!boat,0,1,48,49,51',...rows].join('\n'));
  assert.equal(+raw.ch.Lat[4].toFixed(4),39.4864);assert.equal(raw.ch.SOG,undefined);
});

test('long log text is stored outside the session value and comes back unchanged',async()=>{
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/storage.js'),'utf8'),ctx);
  const text='0,46000.5,1,7.5\n'.repeat(3e5),session={id:'a',raw:{ch:{BSP:new Float64Array(3)}},sources:[{kind:'log',text},{kind:'ev',text:'short'}]};
  const packed=SL.packText(session);
  assert.equal(session.sources[0].text,text);assert.equal(packed.raw,session.raw);assert.equal(packed.sources[1],session.sources[1]);
  assert.notEqual(typeof packed.sources[0].text,'string');
  const back=await SL.unpackText(packed);assert.equal(back.sources[0].text,text);assert.equal(back.sources[1].text,'short');
});
const TURNS=[400,900,1500,2300,2900,3700];
const clockLog=()=>{let side=1,k=0;const rows=['Utc,BSP,TWA'];for(let i=0;i<4500;i++){if(i===TURNS[k]){side=-side;k++;}rows.push(stampLog(i)+',7,'+42*side);}return rows.join('\n');};
const stampLog=(i,h=0)=>new Date(Date.UTC(2026,4,14,9)+(i+h*3600)*1000).toISOString().slice(0,19).replace('T',' ');
const clockEvents=(h,log='')=>`<daysail><utc_offset><event_file hours="2" />${log}</utc_offset><events><event date="2026-05-14" time="${stampLog(100,h).slice(11)}" type="RaceStartGun" attribute="1" /></events><tackjibes>`+
 TURNS.map(i=>`<tackjibe datetime="${stampLog(i,h)}" istack="true" isvalidcalib="true" isvalidperf="true" />`).join('')+'</tackjibes></daysail>';
test('the stored turns correct an event clock that does not fit the log',()=>{
 const raw=SL.parseLog(clockLog()),pick=(h,log)=>{const x=clockEvents(h,log),ev=SL.parseEvents(x);ev.xml=x;return SL.eventLogOffset(raw,ev);};
 assert.equal(pick(2),0,'events in local time, as stated');
 assert.equal(pick(0),2,'events already in the clock of the log');
 assert.equal(pick(0,'<log_file hours="2" />'),2,'a stated clock that fits is kept');
 const bare=SL.parseEvents(clockEvents(0));assert.equal(SL.eventLogOffset(raw,bare),0,'without turns the stated clock stays');
 const x=clockEvents(0),few=x.replace(/(<tackjibe [^>]*>){3}<\/tackjibes>/,'</tackjibes>'),ev=SL.parseEvents(few);ev.xml=few;
 assert.equal(SL.fileTurns(ev).length,3);assert.equal(SL.eventLogOffset(raw,ev),0,'three turns are not enough to overrule the file');
});
