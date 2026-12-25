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
