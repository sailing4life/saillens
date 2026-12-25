'use strict';
const Replay=(()=>{
  const button=PrepDesk.button;
  const labels={BSP:'BSP',SOG:'SOG',VMG:'VMG','BSP_trg%':'BSP / target','VMG%':'VMG / target',TWS:'TWS',TWD:'TWD',absTWA:'|TWA|',abs_heel:'|Heel|',abs_rudder:'|Rudder|'};
  const unit=replayUnit;
  const display=(v,k)=>fin(v)?f1(v,unit(k)==='kn'?2:1):'–';
  const time=(lo,hi)=>tstr(iT(lo))+' – '+tstr(iT(hi));
  const note=text=>h('p',{class:'replay-note'},text);
  const range=(lo,hi)=>({start:iT(lo),end:iT(hi)});
  function render(){
    const D=A.D,s=WF.session,c=pane('replay'),mask=SL.replayMask(D,s.reviews);
    const blocks=SL.replayBlocks(D),hasRaces=!!blocks[0]?.race;
    const races=[...new Set(blocks.map(x=>x.race).filter(Boolean))].map(String);
    if(!races.includes(s.replayRace))s.replayRace='';
    const inside=([lo,hi])=>lo>=D.i0&&hi<=D.i1&&lo<hi;
    if(!s.viewport||!inside(s.viewport)||s.viewportPairKey){
      s.viewport=null;s.viewportPairKey=null;
    }
    if(!inside(WF.rangeIndices()))s.selections.analysis=null;
    if(s.viewport && s.selections.analysis){
      const [a,b]=WF.rangeIndices();
      if(a<s.viewport[0]||b>s.viewport[1])s.viewport=null;
    }
    const [start,end]=s.viewport||[D.i0,D.i1];
    if(A.cur<start||A.cur>=end)A.cur=start;
    const stats=(a,b)=>SL.replayStats(D,mask,a,b);
    const summary=h('section',{class:'replay-summary'}),list=h('div',{class:'replay-list'});
    const modes=['Rakken','Metingen','XY-plot','Manoeuvres','A/B'];
    const panel=modes.includes(s.replayPanel)?s.replayPanel:modes[0];
    const keys=varList().filter(k=>D.ch[k]);
    const channels=Array.isArray(s.replayChannels)?s.replayChannels:['BSP','TWS','TWA'];
    const traces=[...new Set(channels.filter(k=>keys.includes(k)))].slice(0,4);
    if(!traces.length)traces.push('BSP');
    const change=(k,v)=>{s[k]=v;show('replay');};
    const choose=(lo,hi,focus=lo)=>{
      s.selections.analysis=range(lo,hi);s.viewport=[lo,hi];A.cur=focus;
      s.deskMap={z:1,x:0,y:0,bearing:s.deskMap?.bearing};
      s.deskList=false;A.ml={};show('replay');
    };
    function clear(){
      s.selections.analysis=null;s.viewport=null;s.replayRace='';
      s.deskMap={z:1,x:0,y:0,bearing:s.deskMap?.bearing};A.ml={};show('replay');
    }
    function settings(){
      const picks=Array.from({length:4},(_,j)=>field('Grafiek '+(j+1),sel('replay-channel-'+(j+1),j?['',...keys]:keys,traces[j]||'',()=>{})));
      for(const field of picks.slice(1))field.querySelector('option').textContent='Geen';
      PrepDesk.dialog('Tijdgrafieken',h('div',{class:'desk-form'},picks,
        button('Toepassen',()=>change('replayChannels',[...new Set(picks.map(x=>x.querySelector('select').value).filter(Boolean))]),{class:'primary'})));
    }
    const presets={
      'Basis':['BSP','TWS','TWA'],
      'Snelheid':['BSP','BSPpol%','VMG%','absTWA'],
      'Wind':['TWS','TWD','TWA','HDG'],
      'Trim':['BSP','Heel','Rudder','TWA']
    };
    for(const name in presets)presets[name]=presets[name].filter(k=>keys.includes(k)&&D.ch[k].some(fin));
    const active=Object.keys(presets).find(k=>presets[k].join()===traces.join());
    const profile=sel('trace-profile',[...Object.keys(presets).filter(k=>presets[k].length),'Eigen…'],active||'Eigen…',name=>{
      if(name==='Eigen…'){profile.value=active||'Eigen…';settings();return;}
      change('replayChannels',presets[name]);
    });
    profile.setAttribute('aria-label','Grafiekset');
    let xy,comparison,readValues;

    // Keep the entire race day in view while the main plots are zoomed to one leg.
    const marker=h('i',{'aria-hidden':'true'});
    const pos=i=>100*(i-D.i0)/Math.max(1,D.i1-D.i0)+'%';
    const desk=PrepDesk.mount(c,'Analysepanelen',{
      channels:traces,settings,profile,addEvent:EventDesk.add,onRange:update,
      onCursor:i=>{marker.style.left=pos(i);xy?.cursor(i);comparison?.cursor(i);readValues?.(i);},onLeave:()=>{xy?.destroy();comparison?.destroy();}
    });
    const {side,toolbar}=desk;
    if(panel==='XY-plot'||panel==='A/B')desk.desk.classList.add('xy-open');
    toolbar.replaceChildren(...modes.map(m=>button(m,()=>change('replayPanel',m),{'aria-pressed':String(m===panel)})));
    if(hasRaces&&blocks.length<=120){
      const band=h('div',{class:'day-band'});
      for(const b of blocks){
        const label='R'+b.race+'.'+b.leg;
        const segment=button(label,()=>{
          s.replayRace=String(b.race);choose(b.lo,b.hi);
        },{title:label+' · '+b.mode+' · '+time(b.lo,b.hi),'aria-label':label+' '+b.mode,
          'aria-pressed':String(start===b.lo&&end===b.hi),
          'data-mode':b.mode,style:'left:'+pos(b.lo)+';width:'+(100*(b.hi-b.lo)/Math.max(1,D.i1-D.i0))+'%'});
        if((b.hi-b.lo)/(D.i1-D.i0)<.045)segment.classList.add('short');
        band.append(segment);
      }
      band.append(marker);
      const overview=h('nav',{class:'day-overview','aria-label':'Alle rakken'},
        button('Alle rakken',clear,{title:'Volledige sessie en alle races'}),band);
      desk.desk.querySelector('.desk-stripbox').before(overview);
      marker.style.left=pos(A.cur);
    }
    if(panel==='XY-plot'){
      xy=ReplayXY.mount(desk,{D,s,keys,mask,start,end,clear,change});
      return;
    }
    side.append(summary,list);
    function save(k){
      const [lo,hi]=WF.rangeIndices();s.selections[k]=range(lo,hi);
      change('replayPanel','A/B');
    }
    function update(){
      if(panel==='XY-plot'){xy?.selection();return;}
      const [lo,hi]=WF.rangeIndices(),v=stats(lo,hi);
      const active=!!s.selections.analysis;
      const block=blocks.find(b=>b.lo===lo&&b.hi===hi);
      const title=block?.race?'R'+block.race+' · rak '+block.leg:active?'Selectie':'Hele sessie';
      const visible=(start!==D.i0||end!==D.i1)&&(start!==lo||end!==hi);
      const zoom=visible?button('Gebruik beeld',()=>choose(start,end,A.cur),{title:'Gebruik het zichtbare tijdvak voor de statistieken'}):null;
      summary.replaceChildren(...[
        h('div',{class:'replay-range'},h('strong',{},title),h('span',{},time(lo,hi)),button('Reset',clear,{disabled:!active&&!s.viewport&&!s.replayRace})),
        visible?h('div',{class:'visible-interval'},'In beeld '+time(start,end),zoom):null,
        h('div',{class:'replay-values'},['BSP','VMG','TWS','absTWA'].map(k=>h('div',{title:v.counts[k]+' geldige seconden'},
          h('span',{},'Ø '+labels[k]+' · '+unit(k)),h('b',{},display(v.values[k],k))))),
        h('div',{class:'replay-actions'},h('span',{},dur(v.counts.BSP||0)+' geldig · BSP'),
          ...['A','B'].map(k=>button('Bewaar '+k,()=>save(k),{class:s.selections[k]?'slot-filled':'',title:s.selections[k]?'Vervang '+k+' · '+tstr(s.selections[k].start)+' – '+tstr(s.selections[k].end):'Bewaar dit tijdvak als '+k})))].filter(Boolean));
      comparison?.destroy();comparison=null;list.replaceChildren();
      if(panel==='A/B')compare();
      else if(panel==='Rakken')legs(lo,hi);
      else if(panel==='Metingen')measurements(lo,hi);
      else turns();
    }
    function measurements(lo,hi){
      const meters=[],channels=[...new Set([...traces,'BSP','SOG','VMG','BSPpol%','VMG%','TWS','TWD','TWA','AWA','AWS','Heel','Rudder','HDG','COG',...keys])];
      const input=h('input',{type:'search',placeholder:'Zoek kanaal','aria-label':'Meetkanaal zoeken'});
      const rows=[];
      for(const k of channels){
        if(!keys.includes(k))continue;
        const data=D.ch[k],formula=s.profile.formulas.find(f=>f.name===k);
        const signed=['TWA','AWA','MWA'].includes(k);
        const circular=signed||SL.ANG.test(k)||formula?.type==='angle';
        const {n,avg,sd}=SL.channelStats(data,mask,lo,hi,circular,signed);
        const now=h('b'),delta=h('span'),u=formula?.unit||unit(k);
        const fmt=v=>fin(v)?f1(v,u==='°'?1:2):'–';
        const selected=traces.indexOf(k);
        const toggle=button(k,()=>{
          const next=selected<0?[...traces.slice(0,3),k]:traces.filter(t=>t!==k);
          if(next.length)change('replayChannels',next);
        },{'aria-pressed':String(selected>=0),class:'replay-link',
          title:k+' · '+(selected>=0?'Uit tijdgrafiek verwijderen':traces.length===4?'Vervang vierde tijdgrafiek':'In tijdgrafiek tonen'),
          disabled:selected===0&&traces.length===1});
        if(selected>=0)toggle.style.borderLeft='3px solid '+SER(selected);
        rows.push([h('span',{},toggle,' ',h('small',{},k.endsWith('%')?'':u)),now,fmt(avg),delta,fmt(sd),n]);
        meters.push(i=>{
          const v=data[i],d=circular?SL.w180(v-avg):v-avg;
          now.textContent=fmt(v);delta.textContent=(d>0?'+':'')+fmt(d);
        });
      }
      const grid=table(['Kanaal','Cursor','Ø','Δ t.o.v. Ø','σ','n'],rows,'num meter-grid');
      const body=grid.querySelector('tbody');
      input.oninput=()=>{for(const r of body.rows)r.hidden=!r.cells[0].textContent.toLowerCase().includes(input.value.toLowerCase().trim());};
      const stamp=h('span');
      readValues=i=>{
        stamp.textContent=tstr(iT(i))+(mask[i]?' · uitgesloten':i<lo||i>=hi?' · buiten selectie':'');
        for(const update of meters)update(i);
      };
      list.append(bar(input,stamp),grid,note('Klik op een kanaal om de grafiek te wisselen. Ø, spreiding σ en aantal n gelden voor het geselecteerde tijdvak. Δ is de cursorwaarde min het gemiddelde.'));
      readValues(A.cur);
    }
    function racePicker(){
      if(!hasRaces)return;
      const picker=sel('replay-race',['',...races],s.replayRace,value=>{
        s.replayRace=value;
        if(!value)return clear();
        const subset=blocks.filter(b=>String(b.race)===value);
        choose(subset[0].lo,subset.at(-1).hi);
      });
      for(const o of picker.options)o.textContent=o.value?'Race '+o.value:'Alle races';
      picker.setAttribute('aria-label','Race kiezen');return picker;
    }
    function legs(lo,hi){
      const rows=[];
      blocks.forEach((b,j)=>{
        if(s.replayRace&&String(b.race)!==s.replayRace)return;
        const v=stats(b.lo,b.hi).values,title=b.race?'R'+b.race+' · '+b.leg:'Blok '+(j+1);
        const pct=Workbench.legVMG(D,mask,b);
        const row=[button(title,()=>choose(b.lo,b.hi),{class:'replay-link',title:time(b.lo,b.hi)}),
          h('span',{'data-course':b.mode},b.mode),dur(b.hi-b.lo),f1(v.BSP,2),
          h('span',{class:'vmg-cell',style:fin(pct)?'--value:'+Math.max(0,Math.min(100,(pct-80)*2.5))+'%;--tone:var('+(pct>=100?'--s3':'--s1')+')':''},f1(pct,1))];
        row._attrs={'aria-selected':String(lo===b.lo&&hi===b.hi),onclick:e=>{if(!e.target.closest('button'))choose(b.lo,b.hi);}};
        rows.push(row);
      });
      if(hasRaces)list.append(bar(racePicker(),button('Events bewerken',()=>show('events'))));
      else list.append(note('Geen race-events. Suggesties vanaf 60 s op basis van |TWA| en BSP boven 1 kn.'),button('Race markeren in Events',()=>show('events')));
      if(rows.length)list.append(table([hasRaces?'Race · rak':'Suggestie','Koers','Duur','BSP kn','VMG %'],rows));
      else list.append(note('Sleep op de tijdgrafiek om zelf een tijdvak te kiezen.'));
    }
    function turns(){
      const type=s.replayType||'',order=s.replayOrder||'Tijd';
      const pick=sel('turn-type',['','Tack','Gybe'],type,v=>change('replayType',v));
      pick.options[0].textContent='Alle types';pick.setAttribute('aria-label','Manoeuvretype');
      const sort=sel('turn-sort',['Tijd','Meeste verlies','Minste verlies'],order,v=>change('replayOrder',v));
      sort.setAttribute('aria-label','Volgorde');
      list.append(bar(racePicker(),pick,sort));
      const turns=D.mans.filter(m=>m.i>=D.i0&&m.i<D.i1&&!mask[m.i]&&(!type||type===m.type)&&(!s.replayRace||String(D.L.race[m.i])===s.replayRace));
      if(order!=='Tijd')turns.sort((a,b)=>!fin(a.loss)?Number(fin(b.loss)):!fin(b.loss)?-1:(order==='Meeste verlies'?-1:1)*(a.loss-b.loss));
      const rows=turns.map(m=>{
        const pick=()=>choose(Math.max(D.i0,m.i-30),Math.min(D.i1,m.i+61),m.i);
        const row=[button(tstr(iT(m.i)),pick,{class:'replay-link'}),m.type,m.to,fin(m.loss)?f1(m.loss,1):h('span',{class:'muted',title:m.excluded||'Geen referentie'},m.excluded||'–')];
        row._attrs={onclick:e=>{if(!e.target.closest('button'))pick();},'aria-selected':String(A.cur===m.i)};
        return row;
      });
      if(rows.length)list.append(table(['Tijd','Type','Naar','Verlies m'],rows),note('Klik voor 30 s vóór tot 60 s na de draai. Verlies op de windas uit BSP en heading. Bij een afgekeurde manoeuvre staat de reden.'));
      else list.append(note('Geen manoeuvres gevonden voor deze filters.'));
    }
    function compare(){
      const pair=['A','B'].map(k=>{
        const r=s.selections[k];if(!r||r.start<iT(D.i0)||r.end>iT(D.i1))return null;
        const [a,b]=WF.rangeIndices(r);return inside([a,b])?stats(a,b):null;
      });
      pair.forEach((v,j)=>{
        const k=j?'B':'A';
        list.append(bar(h('b',{style:'color:'+SER(j)},k),v?button(time(v.lo,v.hi),()=>choose(v.lo,v.hi),{class:'replay-link'}):'Kies een tijdvak en klik op Bewaar '+k,
          v?button('Wis',()=>{s.selections[k]=null;WF.touch();update();},{'aria-label':'Wis '+k}):null));
      });
      desk.highlight(pair.flatMap((v,j)=>v?[{i:v.lo,i1:v.hi,color:SER(j)}]:[]));
      if(!pair.some(Boolean))return;
      if(pair.every(Boolean)&&pair.some(p=>p.lo<start||p.hi>end)){
        list.append(button('Toon beide op de kaart',()=>{
          s.viewport=[Math.min(...pair.map(p=>p.lo)),Math.max(...pair.map(p=>p.hi))];
          s.deskMap={z:1,x:0,y:0,bearing:s.deskMap?.bearing};
          s.selections.analysis={...s.selections.A};s.deskList=false;A.cur=pair[0].lo;A.ml={};show('replay');
        }));
      }
      if(pair.every(Boolean))comparison=ReplayComparison.mount(list,desk,D,s,mask,pair,keys);
      const rows=SL.replayMetrics.filter(k=>pair.some(v=>v?.counts[k])).map(k=>{
        const [a,b]=pair.map(v=>v?.values[k]),diff=k==='TWD'?SL.w180(b-a):b-a;
        return [labels[k]+' '+unit(k),display(a,k),display(b,k),(diff>0?'+':'')+display(diff,k)];
      });
      list.append(table(['Gemiddeld','A','B','B − A'],[['BSP-tijd',...pair.map(v=>v?dur(v.counts.BSP):'–'),''],...rows]));
      if(pair.every(Boolean)){
        const [a,b]=pair.map(v=>v.values);
        if(Math.abs(b.absTWA-a.absTWA)>10||Math.abs(b.TWS-a.TWS)>2)list.append(note('Let op, de wind verschilt meer dan 2 kn of de vaarhoek meer dan 10°.'));
      }
    }
    update();
    if(Object.values(s.analysisFilter||{}).some(Boolean)){
      side.append(note('Extra filters in Analyse gelden alleen daar.'),
        button('Analysefilters wissen',()=>{s.analysisFilter={};A.ml={};show('replay');}));
    }
    side.append(note('Gemiddelden per kanaal op 1 Hz, zonder motor en uitgesloten metingen. De track en grafieken tonen ook die perioden.'));
  }
  return {render};
})();
