const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{execFileSync}=require('node:child_process'),os=require('node:os');
const ctx=vm.createContext({console,structuredClone,TextEncoder,atob});
for(const s of ['core','core2','core3','sessionflow','seasondata','reportdraft','docx'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/'+s+'.js'),'utf8'),ctx);
const SL=vm.runInContext('SL',ctx);
/* A beat with a tack every five minutes; the port side can read a wider apparent angle. */
function beat({gap=0,twd=0}={}){
 const n=3600,ch={};for(const k of ['TWA','AWA','TWD','TWS','BSP'])ch[k]=new Float64Array(n);const mans=[],phases=[];
 for(let i=0;i<n;i++){const port=Math.floor(i/300)%2===0,s=port?-1:1;ch.TWA[i]=s*42;ch.AWA[i]=s*(25+(port?gap/2:-gap/2)+Math.sin(i)*.1);ch.TWD[i]=200+(port?twd/2:-twd/2);ch.TWS[i]=10;ch.BSP[i]=7;}
 for(let i=300;i<n;i+=300)mans.push({i,type:'Tack',before:20,after:46,avg:30});
 for(let i=60;i<n-40;i+=60){const port=Math.floor(i/300)%2===0;phases.push({i,i1:i+30,t:i*1000,dur:30,mode:'Upwind',tack:port?'Port':'Stbd',sails:'J2',v:{TWS:10,TWA:ch.TWA[i],AWA:ch.AWA[i]}});}
 return {ch,mans,phases,legs:[],i0:0,i1:n,n,cfg:{minBsp:1},L:{list:[]},mode:new Int8Array(n)};
}
test('the AWA offset is half the difference over the tacks, and noise gives no advice',()=>{
 const r=SL.awaCheck(beat({gap:2}));assert.equal(r.up.n,11);assert.ok(Math.abs(r.up.m-2)<.05);assert.ok(Math.abs(r.offset-1)<.03);
 assert.equal(SL.awaCheck(beat()).offset,0);
 const text=SL.draftComments(beat({gap:2,twd:6}))['cal-awa'][0];assert.match(text,/2\.0° wider on port.*\+1\.0°.*wind shear/);
 assert.match(SL.draftComments(beat({twd:6}))['cal-twd'][0],/6\.0°.*3\.0° too small/);
 assert.match(SL.draftComments(beat(),{lang:'nl'})['cal-awa'][0],/^Geen duidelijk AWA-verschil/);
});
test('a turn counts only with steady sailing on both sides and no other turn in its windows',()=>{
 const d=beat();d.mans.push({i:640,type:'Tack',before:20,after:46,avg:30});assert.equal(SL.turnPairs(d,'Tack').some(x=>x.i===600),false);
 const out=beat();out.mans[0].excluded='uitgezet';assert.equal(SL.turnPairs(out,'Tack').length,10);
});
test('high and low mode need enough data and a real difference',()=>{
 const make=(n,effect)=>Array.from({length:n},(_,k)=>{const da=(k%5-2)*2.5;return {i:k*200,t:k*200000,dur:30,mode:'Downwind',tack:k%2?'Port':'Stbd',sails:'A2',v:{TWS:10+(k%3)*.3,'ΔTWA':da,absTWA:145+da,'VMG%':98+effect*da+((k*7)%11-5)*.4,'BSP_trg%':99,abs_heel:4}};});
 const m=SL.modeSplit(make(60,.8),'Downwind');assert.ok(m.clear);assert.ok(m.dVmg>4);assert.equal(SL.modeSplit(make(60,0),'Downwind').clear,false);assert.equal(SL.modeSplit(make(9,.8),'Downwind'),null);
});
test('a recalled start gets no race number',()=>{
 const ps=[['1',1],['1',2],['2',1],['3',1],['3',2]].map(([race,leg])=>({race,leg}));const r=SL.reportRaces({phases:ps},null,6);
 assert.equal(JSON.stringify(r),JSON.stringify({races:['1','3'],skipped:['2'],names:{1:6,3:7}}));
});
test('the Word file is a readable package with escaped text, tables, pictures and marked drafts',()=>{
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
 const bytes=SL.docx({title:'A & B <1>',lines:['x'],contents:'Contents',author:'N',draftLabel:'Draft:',items:[{front:true,title:'Notes',blocks:[],note:['One'],draft:true},{chapter:'C',title:'T',note:['Two'],draft:false,blocks:[{type:'image',src:png},{type:'table',num:true,rows:[['a','b'],['1','2']],styles:[['',''],['|b','rgba(0,0,255,0.5)']]}]}]});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sl-docx-'));try{
  const f=path.join(dir,'r.docx');fs.writeFileSync(f,bytes);
  const out=JSON.parse(execFileSync('python3',['-c','import zipfile,json,sys,xml.dom.minidom as m\nz=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None\n[m.parseString(z.read(n)) for n in z.namelist() if n.endswith((".xml",".rels"))]\nprint(json.dumps([z.namelist(),z.read("word/document.xml").decode()]))',f],{encoding:'utf8'}));
  assert.ok(out[0].includes('word/media/image1.png'));assert.match(out[1],/A &amp; B &lt;1&gt;/);assert.match(out[1],/w:fill="8080FF"/);assert.equal(out[1].split('Draft:').length,2);
 }finally{fs.rmSync(dir,{recursive:true});}
});
