'use strict';
// Reference and race views. No change to a working session until explicit confirmation.
const Workbench=(()=>{
  const button=PrepDesk.button;
  function polarSource(){
    if(A.polar)return A.files?.polar||(A.demo?'Voorbeeldpolar':'Bootpolar');
    return A.D?.polarSrc==='log'?'Logtargets':'Geen polar';
  }
  function polarDialog(boat=null){
    const session=WF.session,active=boat?boat.polar:A.polar;
    const file=h('input',{type:'file',accept:'.pol,.txt,.csv',id:'polar-file','aria-label':'Polarbestand'});
    const preview=h('div',{class:'polar-preview'}),error=h('p',{class:'range-error',role:'alert'});
    const input=button(active?'Ander bestand kiezen':'Polar toevoegen',()=>file.click());
    input.prepend(DeskUI.icon('setup'));
    const area=h('div',{class:'polar-drop'},input,file,h('span',{},'Of sleep hier een .pol, .txt of .csv'));
    const info=h('div',{class:'polar-info'});
    const apply=button(boat?'Opslaan voor nieuwe sessies':'Toepassen op deze sessie',async()=>{
      if(!pending||!dlg.isConnected)return;
      apply.disabled=true;
      try{
        if(boat){
          if(!WF.library.boats.includes(boat))throw Error('Open de boot opnieuw.');
          boat.polar={rows:pending.rows,src:'file'};boat.polarName=pending.name;
          boat.revision++;boat.updated=Date.now();WF.touch();await WF.persist();show('boat');
        }else{
          if(WF.session!==session)throw Error('De actieve sessie is veranderd.');
          await WF.usePolar(pending);
        }
      }catch(e){apply.disabled=false;error.textContent=e.message;}
    },{class:'primary',disabled:true});
    const body=h('div',{class:'polar-manager'},info,area,preview,error,
      h('footer',{},h('span',{},boat?'Geldt alleen voor nieuwe sessies van deze boot.':'Bestaande analyseversies blijven bewaard. De nieuwe polar geldt alleen voor deze sessie.'),apply));
    const dlg=PrepDesk.dialog('Polar & targets · '+(boat?boat.name:session.name),body);
    dlg.classList.add('polar-dialog');
    let pending=null,token=0;
    function inspect(p,name){
      info.replaceChildren(h('b',{},name),h('span',{},pending?'Voorbeeld vóór toepassen':boat?'Bootstandaard':'Actieve bron'));
      preview.replaceChildren();
      if(!p){
        preview.append(h('p',{class:'muted'},!boat&&A.D?.polarSrc==='log'?'De targets komen uit je log. Voeg een polar toe om de volledige tabel en curven te bekijken.':'Kies een Expedition-polar om de curven en upwind- en downwindtargets te controleren.'));
        return;
      }
      const {rows}=SL.makePolar(p.rows,'file');
      const cv=h('canvas',{'aria-label':'Polarcurven per windsnelheid'});
      const grid=table(['TWS kn','Up °','BSP kn','Down °','BSP kn'],rows.map(r=>[r.tws,f1(r.up.twa,1),f1(r.up.bsp,2),f1(r.dn.twa,1),f1(r.dn.bsp,2)]),'num');
      preview.append(h('div',{},cv),grid);
      drawPolar(cv,{rows,ps:[],h:360,w:cv.parentElement.clientWidth||260});
    }
    const original=()=>inspect(active,boat?(boat.polarName||(active?'Bootpolar':'Geen polar')):polarSource());
    original();
    async function read(files){
      const id=++token;
      pending=null;apply.disabled=true;error.textContent='';
      try{
        if(files.length!==1)throw Error('Kies één polarbestand.');
        const text=await files[0].text();
        if(id!==token||!dlg.isConnected)return;
        const rows=SL.parsePolar(text);
        if(rows.some(r=>r.pts.some(([a,u])=>a<0||a>180||u<0||u>200)||!r.pts.some(([,u])=>u>0)))
          throw Error('Controleer de hoeken en snelheden van de polar.');
        pending={rows,name:files[0].name};
        inspect(pending,pending.name);apply.disabled=false;
      }catch(e){
        if(id!==token)return;
        pending=null;original();error.textContent='Bestand niet ingelezen. '+e.message;
      }
    }
    file.onchange=()=>read(file.files);
    dlg.ondragover=e=>{e.preventDefault();e.stopPropagation();};
    dlg.ondrop=e=>{e.preventDefault();e.stopPropagation();document.body.classList.remove('drop');read(e.dataTransfer.files);};
  }

  // Map and strip should always describe the same filtered interval.
  function extent(D,key,viewport){
    const v=D.ch[key],bounds=viewport||[D.i0,D.i1];
    let a=D.i0,b=D.i1;
    if(v){
      while(a<b&&!fin(v[a]))a++;
      while(b>a&&!fin(v[b-1]))b--;
    }
    if(a>=b)return [D.i0,D.i1];
    const lo=Math.max(a,bounds[0]),hi=Math.min(b,bounds[1]);
    if(viewport&&lo<hi&&v?.subarray(lo,hi).some(fin))return [lo,hi];
    return [a,b];
  }
  function openInterval(lo,hi,race=0){
    const s=WF.session;
    s.selections.analysis={start:iT(lo),end:iT(hi)};
    s.viewport=[lo,hi];s.replayRace=race?String(race):'';
    s.deskMap={z:1,x:0,y:0,bearing:s.deskMap?.bearing};
    s.replayPanel='Rakken';s.deskList=false;A.cur=lo;A.ml={};show('replay');
  }
  // VMG% on reaching samples contains a polar-speed ratio in legacy logs.
  function legVMG(D,mask,b,lo=b.lo,hi=b.hi){
    if(b.mode==='Reach')return NaN;
    const values=D.ch['VMG%'];
    let sum=0,n=0;
    for(let i=lo;i<hi;i++)if(!mask[i]&&(D.mode[i]===0||D.mode[i]===3)&&fin(values?.[i])){
      sum+=values[i];n++;
    }
    return n?sum/n:NaN;
  }
  function legOverview(full,filtered,session,threshold){
    const blocks=SL.replayBlocks(full),mask=SL.replayMask(filtered,session.reviews);
    const [start,end]=WF.rangeIndices(),rows=[];
    const fieldPct=v=>fin(v)?h('span',{class:'leg-score',style:'--score:'+Math.max(0,Math.min(100,(v-80)*2.5))+'%;--tone:var('+(v>=100?'--s3':v<threshold?'--s2':'--s1')+')'},f1(v,1)):'–';
    const mean=(key,a,b)=>filtered.ch[key]?SL.mean(filtered.ch[key].subarray(a,b)):NaN;
    for(const [index,b] of blocks.entries()){
      const lo=Math.max(start,b.lo),hi=Math.min(end,b.hi);
      if(hi<=lo)continue;
      const stats=SL.replayStats(filtered,mask,lo,hi),v=stats.values;
      if(!stats.counts.BSP)continue;
      const label=b.race?'R'+b.race+' · '+b.leg:'Blok '+(index+1);
      const pct=mean('BSPpol%',lo,hi);
      const pctVmg=legVMG(filtered,mask,b,lo,hi);
      const open=button('Replay',()=>openInterval(lo,hi,b.race),{'aria-label':'Open '+label+' in Replay',class:'leg-open'});
      open.append(DeskUI.icon('replay'));
      const row=[h('strong',{},label),b.mode,tstr(iT(lo)),dur(stats.counts.BSP),
        f1(v.TWS,1),f1(v.absTWA,1),f1(v.BSP,2),fieldPct(pct),
        f1(v.VMG,2),fieldPct(pctVmg),f1(v.abs_heel,1),open];
      row._attrs={onclick:e=>{if(!e.target.closest('button'))open.click();}};
      rows.push(row);
    }
    const heading=blocks[0]?.race?'Performance per rak':'Performance per vaarblok';
    const content=rows.length?table(['Rak','Koers','Vanaf','Geldig','TWS kn','|TWA| °','BSP kn','Polar %','VMG kn','VMG %','|Heel| °',''],rows,'leg-matrix'):
      h('p',{class:'muted'},blocks.length?'Geen meetwaarden in deze rakken met de gekozen filters.':'Geen vaarblokken van 60 s gevonden. Voeg de rakken toe in Events.');
    const section=card(heading,content,
      h('p',{class:'muted'},'Gemiddelden na filtering · geldig = tijd met BSP · VMG % alleen aan de wind en voor de wind. Replay opent het volledige tijdvak binnen de selectie.'));
    section.classList.add('leg-overview');
    section.querySelector('h3').append(h('span',{class:'leg-count'},rows.length+' '+(blocks[0]?.race?(rows.length===1?'rak':'rakken'):(rows.length===1?'blok':'blokken'))));
    return section;
  }
  return {polarSource,polarDialog,extent,openInterval,legVMG,legOverview};
})();
