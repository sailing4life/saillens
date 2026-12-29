'use strict';
// Workspace navigation is independent of the session data and its saved analysis versions.
const DeskUI=(()=>{
  const paths={
    ...Object.fromEntries(TABS.flatMap(([,items])=>items.map(([id,,path])=>[id,path]))),
    layout:'M1 2h14v12H1zM10 2v12M1 8h9',wide:'M1 2h14v12H1zM10 2v6M1 8h14',
    fit:'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4',
    polar:'M3 14V2m0 12h11M3 4c4 0 10 3 10 6q0 4-10 4M3 14l7-8',
    sessions:'M1 4h6l2 2h6v7H1zM2 3h4',manage:'M2 4h7m3 0h2M2 8h2m3 0h7M2 12h7m3 0h2M10.5 2.5v3M5.5 6.5v3M10.5 10.5v3',boat:'M8 1v10m1-9 5 8H9M6 4l-4 6h4M1 12h14l-2 2H4z',
    search:'M11 6.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0zM10 10l4 4',
    rail:'M1.5 2.5h13v11h-13zM6 3v10',theme:'M14 8a6 6 0 1 1-12 0 6 6 0 1 1 12 0M8 2v12',
    pivot:'M2 4h9M2 8h6M2 12h11M13 2.5v3M10 6.5v3',menu:'M2 4h12M2 8h12M2 12h12',
    replay:'M14.5 8a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M6.5 5l4.5 3-4.5 3z',
    clock:'M14.5 8a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M8 4v4l3 2',
    review:'M2 3v10M14 3v10M5 5h6M5 8h4M5 11h6',pairreview:'M1 3h5v10H1zM10 3h5v10h-5zM6 8h4',
    cal:'M2 4h3m3 0h6M2 8h7m3 0h2M2 12h3m3 0h6M6 2v4m4 0v4m-4 0v4',
    analysis:'M1 2h6v5H1zM10 2h5v5h-5zM1 10h6v4H1zM10 10h5v4h-5z',
    daycharts:'M1 8h3l2-6 4 12 2-6h3',prestart:'M2 2v12M14 2v12M2 8h12',
    dist:'M2 14v-3h3v3M5 14V5h3v9m0 0V2h3v12m0 0V8h3v6',
    setup:'M2 10v4h12v-4M8 2v9M4 6l4-4 4 4',back:'M7 3 2 8l5 5M2 8h12'
  };
  function icon(id){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',paths[id]||paths.analysis);svg.append(path);
    svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('class','ui-icon');
    svg.setAttribute('aria-hidden','true');return svg;
  }
  let commands=[],previewObserver,switching=false;
  const memory={get:k=>{try{return localStorage.getItem('saillens-'+k);}catch(e){return null;}},set:(k,v)=>{try{localStorage.setItem('saillens-'+k,v);}catch(e){/* storage unavailable */}}};
  function fold(on){document.body.classList.toggle('side-folded',on);$('#side-fold').setAttribute('aria-expanded',String(!on));}
  function drawer(on){document.body.classList.toggle('side-open',on);$('#side-open').setAttribute('aria-expanded',String(on));}
  function init(){
    const tools=$('.session-tools'),toggle=()=>{const on=!document.body.classList.contains('side-folded');fold(on);memory.set('side',on?'folded':'');};
    tools.append(h('button',{id:'polar-control',type:'button',hidden:true,onclick:()=>Workbench.polarDialog()},h('span'),h('small')),
      h('button',{id:'session-files-open',type:'button',hidden:true,'data-tab':'setup',onclick:()=>show('setup')},h('span',{},'Gegevens')));
    $('#find-view').prepend(icon('search'));$('#find-view').onclick=search;
    $('#side-fold').append(icon('rail'));$('#side-fold').onclick=toggle;fold(memory.get('side')==='folded');
    $('#side-open').append(icon('menu'));$('#side-open').onclick=()=>drawer(!document.body.classList.contains('side-open'));
    document.addEventListener('pointerdown',e=>{if(document.body.classList.contains('side-open')&&!e.target.closest('#side,#side-open'))drawer(false);});
    document.addEventListener('keydown',e=>{
      if(document.querySelector('dialog[open]')||$('.topbar').inert)return;
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search();return;}
      if(e.metaKey||e.ctrlKey||e.altKey||e.target.matches?.('input,select,textarea,[contenteditable]'))return;
      if(e.key==='[')toggle();
    });
  }
  function theme(value){
    const label='Thema: '+({auto:'systeem',light:'licht',dark:'donker'})[value];
    $('#theme').replaceChildren(icon('theme'),h('span',{},label));$('#theme').title=label;$('#theme').setAttribute('aria-label',label);
  }
  function beforeShow(tab){
    previewObserver?.disconnect();drawer(false);document.querySelector('.note-pop')?.remove();
    if(A.tab!==tab)$('.work main').scrollTop=0;
  }
  function search(){
    const input=h('input',{type:'search','aria-label':'Scherm zoeken',placeholder:'Zoek op scherm, bijv. VMG of polar'});
    const results=h('div',{class:'view-results'});
    function filter(){
      const hits=commands.filter(([id,label])=>(id+' '+label).toLowerCase().includes(input.value.toLowerCase().trim()));
      results.replaceChildren(...hits.map(([id,label,go])=>h('button',{type:'button',onclick:go},icon(id),label)));
      if(!hits.length)results.append('Geen overeenkomende schermen.');
    }
    input.oninput=filter;filter();
    const box=h('div',{class:'view-search'},input,results);
    box.onkeydown=e=>{
      if(e.key==='Enter'&&e.target===input){e.preventDefault();results.firstElementChild?.click();}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();
        const all=[input,...results.children],i=all.indexOf(e.target);
        all[(i+(e.key==='ArrowDown'?1:-1)+all.length)%all.length].focus();
      }
    };
    PrepDesk.dialog('Ga naar',box);input.focus();
  }
  /* Every screen is one click away, in the order of a debrief. */
  const GLOBAL=[['home','Home'],['sessions','Sessies'],['season','Seizoen'],['boat','Bootinstellingen'],['manage','Beheer']];
  const GROUPS=[
    ['Sessie',['analysis','replay','events','review']],
    ['Prestatie',['perf','pivot','xy','polar','sails']],
    ['Race',['prestart','man','wind']],
    ['Data',['summary','daycharts','dist','ml']],
    ['Kalibratie',['cal','pairreview']],
    ['Uitvoer',['report']]];
  const NAME={cal:'Correcties',xy:'XY & correlaties'};
  async function change(id){
    if(switching||!id||id===WF.session?.id)return;switching=true;const tab=A.tab,sheet=Sheets.active,home=GLOBAL_TABS.includes(tab);
    try{await WF.open(id);if(!home&&A.D&&A.tab==='analysis'&&tab!=='analysis'){Sheets.prefer(sheet);await STUDIO.openAnalysis(tab);}}
    catch(e){$('#session-pick').replaceChildren(picker(WF.session));banner(e.message,true);}finally{switching=false;}
  }
  function picker(s){
    const list=Boats.sessions().sort((a,b)=>(b.start??b.created)-(a.start??a.created));
    if(!list.some(x=>x.id===s.id))list.unshift({id:s.id,name:s.name});
    const el=h('select',{id:'session-select','aria-label':'Geopende sessie',title:'Naar een andere dag, op hetzelfde scherm',onchange:e=>change(e.target.value)},list.map(x=>h('option',{value:x.id,selected:x.id===s.id?'':null},x.id===s.id?s.name:x.name)));
    return el;
  }
  /* Choosing a boat changes every screen, so it stands above the menu. */
  async function boatTo(key){
    if(switching||key===Boats.active()?.key){boatPick();return;}switching=true;
    try{await WF.switchBoat(key);}catch(e){banner(e.message,true);show(A.tab);}finally{switching=false;}
  }
  function boatPick(){
    const box=$('#boat-switch'),now=Boats.active(),groups=Boats.list();box.hidden=!now;if(!now){box.replaceChildren();return;}
    const focused=document.activeElement?.id==='boat-select';
    const note=g=>g.ids.length?'':g.days?' · niet gekoppeld':' · alleen online';
    const pick=h('select',{id:'boat-select',onchange:e=>{const key=e.target.value;if(key){boatTo(key);return;}e.target.value=now.key;show('manage');$('#new-boat-name')?.focus();}},
      groups.map(g=>h('option',{value:g.key,selected:g.key===now.key?'':null},g.name+note(g))),h('option',{value:''},'+ Nieuwe boot…'));
    box.replaceChildren(h('label',{for:'boat-select'},'Actieve boot'),pick,
      h('button',{type:'button',title:'Actieve boot: '+now.name,'aria-label':'Actieve boot: '+now.name,onclick:()=>$('#side-fold').click()},now.name.slice(0,2)));
    if(focused)pick.focus();
  }
  function chrome(prep,modules,openAnalysis){
    boatPick();
    const s=WF.session,tab=A.tab,labels=new Map([...GLOBAL,['report','Rapport'],...prep,...modules]);
    const analytical=new Set(modules.map(([id])=>id)),isGlobal=GLOBAL.some(([id])=>id===tab);
    const go=id=>e=>(e?.metaKey||e?.ctrlKey)&&Sheets.MANY.includes(id)&&s?Sheets.add(id):analytical.has(id)?openAnalysis(id):show(id);
    const enabled=id=>GLOBAL.some(([k])=>id===k)||!!s&&(id==='setup'||!!A.D);
    commands=[...GLOBAL,['analysis','Overzicht'],...prep,['report','Rapport'],...modules.slice(1)].filter(([id])=>enabled(id)).map(([id,label])=>[id,label,go(id)])
      .concat((A.SP.length?SeasonLab.VIEWS.slice(1):[]).map(([id,label])=>['season','Seizoen · '+label,()=>SeasonLab.open(id)]))
      .concat(Boats.list().filter(g=>g.key!==Boats.active()?.key).map(g=>['boat','Boot · '+g.name,()=>{document.querySelector('dialog[open]')?.remove();boatTo(g.key);}]));
    $('#scope').hidden=true;$('#title').textContent=labels.get(tab)||TITLE[tab];
    document.title=(isGlobal||!s?labels.get(tab):s.name+' · '+labels.get(tab))+' – SailLens';
    const link=(id,label)=>h('button',{type:'button','data-tab':id,title:label,'aria-current':id===tab?'page':null,disabled:!enabled(id),onclick:go(id)},icon(id),h('span',{},label));
    const views=$('#analysis-tools');
    $('#wf-flow').replaceChildren(...GLOBAL.map(([id,label])=>link(id,label)));

    // The session keeps its place in the menu while you look at the season or another boat.
    $('#session-bar').hidden=$('.session-tools').hidden=!s||isGlobal;$('#session-nav').hidden=!s;
    $('#session-nav').replaceChildren(...(s?GROUPS.map(([name,ids],i)=>h('div',{role:'group','aria-label':name},h('b',{title:i?null:s.name},i?name:s.name),ids.map(id=>{
      const b=link(id,NAME[id]||labels.get(id)),count=id==='report'&&s.reportItems?.length;if(count)b.append(h('small',{},count));return b;}))):[]));
    if(s){const focused=document.activeElement?.id==='session-select',pick=picker(s);$('#session-pick').replaceChildren(pick);if(focused)pick.focus();}
    const files=$('#session-files-open');files.hidden=!s;files.setAttribute('aria-current',tab==='setup'?'page':'false');
    $('#session-time').textContent=A.D?[s?.profile.name,dstr(iT(A.D.i0)).slice(0,10),dur(A.D.i1-A.D.i0)].filter(Boolean).join(' · '):s?.profile.name||'';
    const ref=$('#polar-control');ref.hidden=!s;
    if(s){
      const label=Workbench.polarSource();
      ref.querySelector('span').textContent='Polar';ref.querySelector('small').textContent=label;
      ref.title='Polar & targets · '+label;ref.setAttribute('aria-label',ref.title);
    }
    const seasonal=tab==='season'&&A.SP.length>0;views.hidden=!seasonal;
    views.replaceChildren(...(seasonal?SeasonLab.VIEWS.map(([id,label])=>h('button',{type:'button','data-view':id,'aria-current':SeasonLab.state.view===id?'page':null,onclick:()=>SeasonLab.open(id)},label)):[]));
    if(seasonal)$('#wf-flow [data-tab=season]').after(views);else $('#wf-flow').after(views);
    $('#side [aria-current]')?.scrollIntoView?.({block:'nearest'});
  }
  function observe(el,draw){
    draw();
    if(window.ResizeObserver){previewObserver=new ResizeObserver(draw);previewObserver.observe(el);}
  }
  return {init,theme,icon,beforeShow,chrome,observe};
})();
