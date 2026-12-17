'use strict';
const ReplayXY=(()=>{
  const btn=PrepDesk.button;
  const validTargets=new Set(['BSPpol%','BSP_trg%','VMG%']);
  const unit=replayUnit;
  const clock=p=>tstr(iT(p.i))+'–'+tstr(iT(p.i1));
  const label=k=>({absTWA:'|TWA|',abs_heel:'|Heel|',abs_rudder:'|Rudder|'}[k]||k);
  const title=(k,s)=>[label(k),unit(k)||s.profile.formulas?.find(x=>x.name===k)?.unit].filter(Boolean).join(' · ');
  function mount(desk,{D,s,keys,mask,start,end,clear,change}){
    const {side}=desk;
    const available=keys.filter(k=>D.ch[k].some(fin));
    const has=k=>available.includes(k);
    const defaults={x:has('TWS')?'TWS':has('SOG')?'SOG':available[0],
      y:has('VMG%')?'VMG%':has('BSP')?'BSP':available[1],period:'30',filters:{},excludeTurns:true};
    const opt={...defaults,...s.xyReplay};
    if(!has(opt.x))opt.x=defaults.x;
    if(!has(opt.y))opt.y=defaults.y;
    if(opt.x===opt.y&&available.length>1)opt.y=available.find(k=>k!==opt.x);
    if(!['10','30','60','saved'].includes(opt.period))opt.period='30';
    const fresh=s.phaseBuild?.generated&&s.phaseBuild.sourceKey===SL.eventKey(WF.snapshot(false));
    if(opt.period==='saved'&&!fresh)opt.period='30';
    const filters=opt.filters||{};
    const set=patch=>change('xyReplay',{...opt,...patch});
    const message=t=>h('p',{class:'replay-note'},t);
    if(available.length<2||!opt.x||!opt.y){
      side.append(message('Voor een XY-plot zijn twee gemeten kanalen nodig. Controleer het tijdvak en de kanaaltoewijzing.'),btn('Hele sessie',clear));
      return;
    }
    const all=SL.xyWindows(D,mask,opt,s.phaseBuild?.quality);
    const pool=SL.xyFilter(all,filters,D.i0,D.i1),ps=pool.filter(p=>p.i>=start&&p.i1<=end);
    const filtered=Object.values(filters).filter(v=>v!=null&&v!=='').length;
    const axis=k=>field(k.toUpperCase(),sel('xy-'+k,available,opt[k],v=>{const other=k==='x'?'y':'x';set(v===opt[other]?{[k]:v,[other]:opt[k]}:{[k]:v});}));
    const duration=sel('xy-duration',['10','30','60',...(fresh?['saved']:[])],opt.period,period=>set({period}));
    for(const o of duration.options)o.textContent=o.value==='saved'?'Uit Fases':o.value+' s';
    function configure(){
      const menu=(k,name,values)=>{
        const select=sel('xy-'+k,['',...values],filters[k]||'',()=>{});
        select.options[0].textContent='Alle';return field(name,select);
      };
      const num=(k,name)=>field(name,h('input',{id:'xy-'+k,type:'number',step:'any',min:0,value:filters[k]??''}));
      const form=h('form',{class:'xy-filter-form'},h('div',{class:'form'},
        menu('mode','Vaarmodus',SL.MODES),menu('tack','Boeg',['Port','Stbd']),
        menu('sail','Zeilcombinatie',D.L.sailNames),num('minBsp','Min. BSP (kn)'),
        num('minWind','Min. TWS (kn)'),num('maxWind','Max. TWS (kn)'),
        num('sdHdg','Max. σ HDG (°)'),num('sdBsp','Max. σ BSP (kn)'),
        num('sdTwa','Max. σ TWA (°)'),num('sdTws','Max. σ TWS (kn)')),
        opt.period!=='saved'?h('label',{},h('input',{id:'xy-turns',type:'checkbox',checked:opt.excludeTurns}),
          ' Manoeuvres uitsluiten (−'+D.cfg.manBefore+' s / +'+D.cfg.manAfter+' s)'):null,
        message(opt.period==='saved'?'De vaste tijdvakken en kwaliteitsfilters uit Fases blijven gelden.':'De tijdelijke fases sluiten op elkaar aan. Ze veranderen de opgeslagen fases niet.'),
        message('Elke fase vereist volledige dekking op beide assen. Motor, ongeldige en uitgesloten intervallen vallen weg. σ is de standaardafwijking binnen de fase.'),
        h('span',{role:'alert'}),bar(h('button',{class:'primary',type:'submit'},'Filters toepassen'),btn('Alles wissen',()=>set({filters:{},excludeTurns:true}))));
      form.onsubmit=e=>{
        e.preventDefault();const next={};
        for(const node of form.querySelectorAll('select,input[type=number]'))if(node.value!=='')next[node.id.slice(3)]=node.type==='number'?Number(node.value):node.value;
        if(next.minWind>next.maxWind){form.querySelector('[role=alert]').textContent='De ondergrens voor TWS ligt boven de bovengrens.';return;}
        set({filters:next,excludeTurns:form.querySelector('#xy-turns')?.checked??opt.excludeTurns});
      };
      PrepDesk.dialog('Filters voor XY-plot',form);
    }
    const tools=h('div',{class:'xy-tools'},axis('x'),axis('y'),field('Fase',duration),
      btn(filtered?'Filters ('+filtered+')':'Filters',configure,{id:'xy-filters','aria-pressed':String(!!filtered)}));
    const context=h('div',{class:'xy-context'});
    if([opt.x,opt.y].includes('VMG%')&&ps.some(p=>['Reaching','BroadReaching'].includes(p.mode))){
      tools.append(h('span',{class:'xy-vmg-note'},'Op reach toont VMG% de polaire BSP%.'));
    }
    side.append(tools,context);
    const titles={minBsp:'BSP ≥',minWind:'TWS ≥',maxWind:'TWS ≤',sdHdg:'σ HDG ≤',sdBsp:'σ BSP ≤',sdTwa:'σ TWA ≤',sdTws:'σ TWS ≤'};
    const active=Object.entries(filters).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>titles[k]?titles[k]+' '+v+(['sdHdg','sdTwa'].includes(k)?'°':' kn'):String(v));
    if(opt.excludeTurns&&opt.period!=='saved')active.push('Zonder manoeuvres');
    if(active.length)side.append(h('div',{class:'xy-applied'},active.join(' · ')));
    const base=h('canvas',{'aria-hidden':'true'}),cv=h('canvas',{class:'xy-canvas',tabindex:'0',role:'img',
      'aria-label':label(opt.y)+' tegen '+label(opt.x)+'. Pijltjes kiezen een fase, Enter selecteert, Escape wist de markering.'});
    const box=h('div',{class:'xy-box'},base,cv);
    const line=h('div',{class:'xy-line'}),info=h('div',{class:'xy-info'}),actions=h('div',{class:'xy-actions'});
    const overview=btn('Hele sessie',clear);
    function summary(){
      context.replaceChildren(h('b',{},ps.length+' fases'),h('span',{},tstr(iT(start))+' – '+tstr(iT(end))),
        h('span',{class:'xy-port'},'● Port'),h('span',{class:'xy-stbd'},'▲ Stbd'));
      if(ps.some(p=>p.tack==='Onbekend'))context.append(h('span',{},'● Onbekend'));
      if(s.viewport||s.selections.analysis)context.append(overview);
    }
    summary();
    if(!ps.length){
      side.append(message('Geen volledige fases in dit beeld. Probeer 10 s, verruim de filters of bekijk de hele sessie.'),
        btn('Standaardwaarden',()=>set(defaults)));
      return;
    }
    const hint=h('span',{class:'xy-hint'},'Klik op een punt of sleep een kader');
    side.append(box,line,info,actions);
    const X=SL.xyAxis(D,opt.x,ps),Y=SL.xyAxis(D,opt.y,ps);
    const color=p=>css(p.tack==='Port'?'--port':p.tack==='Stbd'?'--stbd':'--muted');
    const target=validTargets.has(opt.y)?100:opt.y.startsWith('Δ')?0:null;
    if(target!=null){
      Y.range[0]=Math.min(Y.range[0],target-0.1);
      Y.range[1]=Math.max(Y.range[1],target+0.1);
    }
    let coords=[],drag=null,hover=null,current=SL.xyAt(ps,A.cur),brush=null,boxFrame=0;
    let selection=null,ctx,width,height,observer;
    const nfmt=(k,v)=>f1(v,unit(k)==='kn'?2:1);
    const value=(p,k)=>label(k)+' '+nfmt(k,p.v[k]);
    const preview=p=>{hover=p;desk.preview(p);overlay();};
    function spatial(){
      const selected=brush?new Set(brush):null;
      for(const {p,x,y} of coords){
        if(selected?!selected.has(p):(!selection||p.i<selection[0]||p.i1>selection[1]))continue;
        ctx.strokeStyle=selected?.has(p)?css('--s4'):css('--accent');
        ctx.lineWidth=1.6;ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.stroke();
      }
    }
    function overlay(){
      if(!ctx)return;
      ctx.clearRect(0,0,width,height);
      if(brush||selection)spatial();
      const p=hover||current;
      if(p){
        const hit=coords.find(q=>q.p===p);
        if(hit){
          ctx.lineWidth=2;ctx.strokeStyle=css('--ink');ctx.beginPath();ctx.arc(hit.x,hit.y,8,0,Math.PI*2);ctx.stroke();
        }
      }
      if(drag){
        const {x,y,u,v}=drag;
        ctx.fillStyle=alpha(css('--accent'),.12);ctx.fillRect(x,y,u-x,v-y);
        ctx.strokeStyle=css('--accent');ctx.lineWidth=1;ctx.strokeRect(x,y,u-x,v-y);
      }
      line.textContent=p?[clock(p),p.tack,p.sails,value(p,opt.x),value(p,opt.y)].join('  ·  '):
        'Klik op een fase of sleep een kader om meerdere fases.';
    }
    function draw(){
      if(!box.isConnected)return;
      width=box.clientWidth||550;height=box.clientHeight||260;
      if(width<120||height<100)return;
      const dp=window.devicePixelRatio||1;
      cv.width=width*dp;cv.height=height*dp;ctx=cv.getContext('2d');ctx.setTransform(dp,0,0,dp,0,0);
      const chart=plot(base,{w:width,h:height,xr:X.range,yr:Y.range,xl:title(opt.x,s),yl:title(opt.y,s),pl:63,pr:21,pb:36,xTickGap:86});
      if(target!=null){
        chart.c.setLineDash([5,4]);chart.zero(target);chart.c.setLineDash([]);
      }
      coords=ps.map(p=>{
        const x=X.get(p),y=Y.get(p);
        chart.dot(x,y,color(p),null,null,p.tack==='Stbd',ps.length>1400?2.3:3.7);
        return {p,x:chart.X(x),y:chart.Y(y)};
      });
      overlay();
    }
    function cursor(i){
      const p=SL.xyAt(ps,i);
      if(current!==p){current=p;overlay();}
    }
    function mark(points){
      brush=points?.length?points:null;desk.highlight(brush||[]);preview(null);footer();
    }
    function select(p){
      if(!p)return;
      hover=null;desk.select(p);
    }
    function selectionChanged(){
      selection=s.selections.analysis?WF.rangeIndices():null;
      if(selection&&selection[0]===start&&selection[1]===end)selection=null;
      summary();mark(null);
    }
    function nearest(x,y,r=12){
      let point=null,best=r*r;
      for(const q of coords){
        const d=(x-q.x)**2+(y-q.y)**2;
        if(d<=best){point=q.p;best=d;}
      }
      return point;
    }
    cv.onpointerdown=e=>{
      if(e.button>0)return;
      desk.stop();cv.setPointerCapture?.(e.pointerId);
      drag={x:e.offsetX,y:e.offsetY,u:e.offsetX,v:e.offsetY};
    };
    cv.onpointermove=e=>{
      if(drag){drag.u=e.offsetX;drag.v=e.offsetY;overlay();return;}
      const p=nearest(e.offsetX,e.offsetY);
      if(p!==hover)preview(p);
    };
    cv.onpointerleave=()=>{if(!drag)preview(null);};
    cv.onpointercancel=()=>{drag=null;preview(null);};
    cv.onpointerup=e=>{
      if(!drag)return;
      const {x,y}=drag,u=e.offsetX,v=e.offsetY;drag=null;
      if(Math.hypot(u-x,v-y)<5){
        const p=nearest(u,v,e.pointerType==='touch'?20:12);
        if(p)select(p);else mark(null);
      }else mark(coords.filter(q=>q.x>=Math.min(x,u)&&q.x<=Math.max(x,u)&&q.y>=Math.min(y,v)&&q.y<=Math.max(y,v)).map(q=>q.p));
    };
    cv.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight','Enter','Escape'].includes(e.key))return;
      e.preventDefault();
      if(e.key==='Escape'){drag=null;mark(null);return;}
      if(e.key==='Enter'){select(hover||current);return;}
      const j=ps.indexOf(hover||current);
      preview(ps[Math.min(ps.length-1,Math.max(0,j+(e.key==='ArrowRight'?1:-1)))]);
    };
    cv.onblur=()=>preview(null);
    const selected=()=>brush||(!selection?ps:ps.filter(p=>p.i>=selection[0]&&p.i1<=selection[1]));
    function exportData(rows){
      const metrics=[...new Set([opt.x,opt.y,'BSP','VMG','VMG%','TWS','absTWA','abs_heel','abs_rudder'])];
      const safe=v=>typeof v==='string'&&/^[\s]*[=+@-]/.test(v)?"'"+v:v;
      const lines=[['Start','Einde (exclusief)','Duur (s)','Race','Rak','Boeg','Zeil','Modus',...metrics.map(k=>title(k,s))]];
      for(const p of rows)lines.push([dstr(iT(p.i)),dstr(iT(p.i1)),p.i1-p.i,p.race||'',p.leg||'',p.tack,p.sails,p.mode,
        ...metrics.map(k=>fin(p.v[k])?+p.v[k].toFixed(4):'')]);
      dl('SailLens-XY.csv',lines.map(row=>csvRow(row.map(safe))).join('\r\n'));
    }
    function tableView(rows){
      let page=0,sortKey='time',descending=false,sorted=[...rows];
      const content=h('div'),fields=[...new Set([opt.x,opt.y,'BSP','VMG','TWS','absTWA'])];
      const toggle=k=>{
        descending=k===sortKey?!descending:k!=='time';sortKey=k;page=0;
        const get=p=>k==='time'?p.i:p.v[k];
        sorted.sort((a,b)=>!fin(get(a))?Number(fin(get(b))):!fin(get(b))?-1:(descending?-1:1)*(get(a)-get(b)));
        showRows();
      };
      function showRows(){
        const head=k=>btn((k==='time'?'Tijd':label(k))+(sortKey===k?(descending?' ↓':' ↑'):''),()=>toggle(k));
        const items=sorted.slice(page*40,page*40+40).map(p=>[
          btn(tstr(iT(p.i)),()=>{dialog.remove();select(p);},{title:clock(p)}),p.tack,p.sails,...fields.map(k=>nfmt(k,p.v[k]))]);
        content.replaceChildren(table([head('time'),'Boeg','Zeil',...fields.map(head)],items),
          bar(btn('Vorige',()=>{page--;showRows();},{disabled:page===0}),
            h('span',{},(page+1)+' / '+Math.ceil(rows.length/40)),
            btn('Volgende',()=>{page++;showRows();},{disabled:(page+1)*40>=rows.length}),
            btn('CSV downloaden',()=>exportData(sorted))));
      }
      const dialog=PrepDesk.dialog('Fases · '+rows.length,content);
      dialog.classList.add('xy-table');showRows();
    }
    function reference(a){
      const metric=sel('xy-metric',['BSP','VMG'],['Upwind','Downwind'].includes(a.mode)?'VMG':'BSP',render);
      const content=h('div');
      function render(){
        const b=SL.xyReference(pool,a,metric.value);
        if(!b){content.replaceChildren(message('Geen snellere, passende fase gevonden. Controleer zeilregistratie en winddekking of kies een andere fase. VMG wordt alleen aan de wind en voor de wind vergeleken.'));return;}
        const factors=[...new Set([metric.value,'BSP','VMG','TWS','absTWA','abs_heel','abs_rudder'])];
        content.replaceChildren(message([a.mode,a.tack,a.sails].join(' · ')),
          table(['Gemiddelde','A · '+tstr(a.t),'B · '+tstr(b.t),'B − A'],factors.map(k=>{
            const diff=b.v[k]-a.v[k];return [title(k,s),nfmt(k,a.v[k]),nfmt(k,b.v[k]),(diff>0?'+':'')+nfmt(k,diff)];
          })),
          message('Controleer ook stroming en golven. Dit verschil bewijst geen trimeffect.'),
          btn(s.selections.A||s.selections.B?'Vervang A en B en vergelijk':'Vergelijk als A en B',()=>{
            for(const [key,p] of [['A',a],['B',b]])s.selections[key]={start:iT(p.i),end:iT(p.i1)};
            s.viewport=[Math.min(a.i,b.i),Math.max(a.i1,b.i1)];
            s.deskMap={z:1,x:0,y:0,bearing:s.deskMap?.bearing};
            s.replayRace='';s.selections.analysis={...s.selections.A};A.cur=a.i;A.ml={};change('replayPanel','A/B');
          },{class:'primary'}));
      }
      render();
      PrepDesk.dialog('Snellere referentie',h('div',{},field('Vergelijk op',metric),
        message('Zoekt in de hele sessie met de huidige XY-filters. Dezelfde boeg, zeilen, vaarmodus en duur. Maximaal 1 kn verschil in TWS en 3° in |TWA|. De beste overeenkomst in wind en hoek komt eerst.'),content));
    }
    function contrast(rows){
      const metrics=['BSP','VMG','BSPpol%','TWS','absTWA','abs_heel','abs_rudder'];
      const stats=SL.xyContrast(ps,rows,metrics);
      const lines=stats.map(({k,focus,other})=>{
        const diff=focus.mean-other.mean;
        return [title(k,s),nfmt(k,focus.mean),nfmt(k,other.mean),(diff>0?'+':'')+nfmt(k,diff),focus.n+' / '+other.n];
      });
      const group=brush?'Kader':'Tijdvak';
      const distribution=items=>['Port','Stbd','Onbekend'].map(t=>items.filter(p=>p.tack===t).length+' '+t).join(' · ');
      const chosen=new Set(rows);
      PrepDesk.dialog(group+' tegenover overige fases',h('div',{},
        message(group+' · '+distribution(rows)),message('Overig · '+distribution(ps.filter(p=>!chosen.has(p)))),
        table(['Kanaal',group,'Overig','Δ','Aantal'],lines,'num'),
        message('Δ is de selectie min de overige zichtbare punten. Elke volledig gemeten fase telt even zwaar. Controleer wind, boeg en zeilen voordat je een verschil aan trim toeschrijft.')));
    }
    function footer(){
      const rows=selected();
      info.replaceChildren(h('b',{},(brush?'Kader':selection?'Tijdvak':'Beeld')+' · '+rows.length),
        h('span',{},dur(rows.reduce((n,p)=>n+p.i1-p.i,0))));
      for(const [k,axis] of [[opt.x,X],[opt.y,Y]]){
        const avg=axis.angle?SL.cmean(rows.map(p=>p.v[k])):SL.mean(rows.map(p=>p.v[k]));
        const center=['TWA','AWA','MWA'].includes(k)?SL.w180(avg):avg;
        info.append(h('span',{},'Ø '+label(k)+' '+nfmt(k,center)));
      }
      const reset=()=>{
        if(brush)return mark(null);
        s.selections.analysis=s.viewport?{start:iT(start),end:iT(end)}:null;
        A.ml={};selectionChanged();desk.draw();WF.touch();
      };
      actions.replaceChildren(btn('Tabel',()=>tableView(rows),{disabled:!rows.length}),
        btn('CSV',()=>exportData(rows),{disabled:!rows.length}),
        ...(rows.length>1&&rows.length<ps.length?[btn('Vergelijk met rest',()=>contrast(rows))]:
          [btn('Snellere referentie',()=>reference(rows[0]),{disabled:rows.length!==1,title:'Selecteer één fase om een snellere referentie te zoeken.'})]),
        ...(brush||selection?[btn(brush?'Wis kader':'Wis tijdvak',reset)]:[]));
      if(!selection&&!brush)actions.append(hint);
      if(!rows.length)info.replaceChildren(h('b',{},'Geen hele fase in dit tijdvak'));
    }
    selectionChanged();draw();
    if(window.ResizeObserver){
      observer=new ResizeObserver(()=>{cancelAnimationFrame(boxFrame);boxFrame=requestAnimationFrame(draw);});
      observer.observe(box);
    }
    return {cursor,selection:selectionChanged,destroy(){observer?.disconnect();cancelAnimationFrame(boxFrame);}};
  }
  return {mount};
})();
