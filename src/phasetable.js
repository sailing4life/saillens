'use strict';
/* RaceReplay's phase table as shown on screen or saved to Excel: one row per phase, a whole season in one sheet. No DOM. */
(() => {
  const fin=Number.isFinite;
  const isPhaseTable=header=>['Tack','StartTime','Duration','TWS','TWA','BSP'].every(k=>header.includes(k));
  function seconds(v){
    const s=String(v??'').trim(),p=s.split(':').map(Number);
    if(p.length===2&&p.every(fin))return p[0]*60+p[1];
    if(p.length===3&&p.every(fin))return p[0]*3600+p[1]*60+p[2];
    const x=SL.csvNumber(s);if(!fin(x)||x<=0)return NaN;
    // Excel turns 00:30 into a fraction of a day, read as hours:minutes or as minutes:seconds.
    if(x<1){const d=x*86400;return Math.round(d<=900?d:x*1440);}
    return x;
  }
  const quote=v=>{const s=v==null?'':String(v);return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const toCsv=rows=>rows.map(r=>r.map(quote).join(',')).join('\n')+'\n';
  /* Rewrites the table as the T_Phase export, so there is one route into the season. */
  function phaseTableCsv(rows,boat){
    const at=rows.findIndex(r=>isPhaseTable(r.map(x=>String(x??'').trim())));if(at<0)return null;
    const head=rows[at].map(x=>String(x??'').trim()),out=[['StartDateTime','Duration','BoatName','PhaseTypeStr','SailingModeStr','PhaseTackStr','RaceNum','RaceLegNum','Headsail','TWS','TWA','TWD','BSP','SOG','COG','HDG','HEEL','VMG','BSPpol%','BSP_trg%','BSP_trg','VMG%']],seen=new Set();
    for(const r of rows.slice(at+1)){
      const g=k=>{const i=head.indexOf(k);return i<0?'':r[i];},n=k=>SL.csvNumber(g(k)),tack=String(g('Tack')||''),dur=seconds(g('Duration')),start=String(g('StartTime')??'').trim();
      if(!start||!fin(SL.parseTime(start))||!(dur>0))continue;
      const key=start+'|'+dur+'|'+tack;if(seen.has(key))continue;seen.add(key);
      const twa=Math.abs(n('TWA')),bsp=n('BSP'),hdg=n('HDG'),port=/port/i.test(tack),leg=/^R(\d+)L(\d+)$/i.exec(String(g('RaceLeg')||'').trim());
      const mode=/\/up/i.test(tack)?'Upwind':/\/dn/i.test(tack)?'Downwind':/\/r/i.test(tack)?(twa<100?'Reaching':'BroadReaching'):'';
      const ratio=n('tgBsp%'),v=x=>fin(x)?x:'';
      out.push([start,dur,boat||'Boat',String(g('Type')||''),mode,port?'Port':'Stbd',leg?leg[1]:0,leg?leg[2]:0,g('Sails')||'',v(n('TWS')),v(twa),v(SL.w360(hdg+(port?-twa:twa))),v(bsp),v(n('SOG')),v(n('COG')),v(hdg),v(n('HEEL')),v(Math.abs(bsp*Math.cos(twa*Math.PI/180))),v(n('Pol%')),v(ratio),ratio>0?v(bsp/ratio*100):'',v(n('Vmg%'))]);
    }
    return out.length>1?toCsv(out):null;
  }
  /* A sheet copied from Excel, a CSV of it, or the text as it came: anything that is not a phase table passes through untouched. */
  function seasonCsv(text,boat){
    if(/^\s*\{/.test(text.replace(/^\uFEFF/,'')))return text;
    const top=text.slice(0,20000);if(!/StartTime/.test(top)||/StartDateTime/.test(top))return text;
    const from=text.split(/\r?\n/).findIndex(l=>/StartTime/.test(l)),body=text.split(/\r?\n/).slice(from).join('\n');
    return phaseTableCsv([...SL.csvRows(body)],boat)||text;
  }
  async function inflate(bytes){return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());}
  async function unzip(buffer,want){
    const b=new Uint8Array(buffer),d=new DataView(b.buffer,b.byteOffset,b.byteLength),out={};let e=b.length-22;
    while(e>=0&&d.getUint32(e,true)!==0x06054b50)e--;
    if(e<0)throw new Error('Dit is geen leesbaar Excel-bestand (.xlsx).');
    let p=d.getUint32(e+16,true);
    for(let k=d.getUint16(e+10,true);k>0;k--){
      if(d.getUint32(p,true)!==0x02014b50)throw new Error('Het Excel-bestand is beschadigd.');
      const method=d.getUint16(p+10,true),size=d.getUint32(p+20,true),full=d.getUint32(p+24,true),nl=d.getUint16(p+28,true),at=d.getUint32(p+42,true),name=new TextDecoder().decode(b.subarray(p+46,p+46+nl));
      p+=46+nl+d.getUint16(p+30,true)+d.getUint16(p+32,true);
      if(!want(name))continue;
      if(full>200e6)throw new Error('Het Excel-bestand is te groot.');
      const from=at+30+d.getUint16(at+26,true)+d.getUint16(at+28,true),raw=b.subarray(from,from+size);
      if(method!==0&&method!==8)throw new Error('Het Excel-bestand gebruikt een onbekende compressie.');
      out[name]=new TextDecoder().decode(method?await inflate(raw):raw);
    }
    return out;
  }
  const xmlText=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(x?)([0-9a-f]+);/gi,(m,x,c)=>String.fromCodePoint(parseInt(c,x?16:10))).replace(/&amp;/g,'&');
  const runs=s=>[...s.replace(/<rPh[\s\S]*?<\/rPh>/g,'').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>xmlText(m[1])).join('');
  /* Every sheet as rows of plain values; dates stay Excel serial numbers. */
  async function xlsxSheets(buffer){
    const f=await unzip(buffer,n=>/^xl\/(sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n)),shared=[...(f['xl/sharedStrings.xml']||'').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m=>runs(m[1]));
    return Object.keys(f).filter(n=>/worksheets/.test(n)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).map(n=>[...f[n].matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)].map(m=>{
      const row=[];
      for(const c of m[1].matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)){
        const ref=/\br="([A-Z]+)/.exec(c[1]||''),type=(/\bt="(\w+)"/.exec(c[1]||'')||[])[1],i=ref?[...ref[1]].reduce((a,x)=>a*26+x.charCodeAt(0)-64,0)-1:row.length,raw=(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(c[2]||'')||[])[1];
        if(i>16383)continue;
        row[i]=type==='s'?shared[+raw]??'':type==='inlineStr'?runs(c[2]||''):raw==null?'':xmlText(raw);
      }
      return Array.from(row,x=>x??'');
    }));
  }
  async function readSeasonFile(file,boat){
    if(!/\.xlsx$/i.test(file.name))return seasonCsv(await file.text(),boat);
    for(const rows of await xlsxSheets(await file.arrayBuffer())){const csv=phaseTableCsv(rows,boat);if(csv)return csv;}
    throw new Error(file.name+': geen fasetabel gevonden. Nodig zijn de kolommen Tack, StartTime, Duration, TWS, TWA en BSP.');
  }
  Object.assign(SL,{phaseTableCsv,seasonCsv,xlsxSheets,readSeasonFile});
})();
