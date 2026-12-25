'use strict';
// Workspace navigation is independent of the session data and its saved analysis versions.
const DeskUI=(()=>{
  const paths={
    ...Object.fromEntries(TABS.flatMap(([,items])=>items.map(([id,,path])=>[id,path]))),
    layout:'M1 2h14v12H1zM10 2v12M1 8h9',wide:'M1 2h14v12H1zM10 2v6M1 8h14',
    fit:'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4',
    polar:'M3 14V2m0 12h11M3 4c4 0 10 3 10 6q0 4-10 4M3 14l7-8',
    home:'M1 4h6l2 2h6v7H1zM2 3h4',boat:'M8 1v10m1-9 5 8H9M6 4l-4 6h4M1 12h14l-2 2H4z',
    search:'M11 6.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0zM10 10l4 4',
    rail:'M1.5 2.5h13v11h-13zM6 3v10',theme:'M14 8a6 6 0 1 1-12 0 6 6 0 1 1 12 0M8 2v12',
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
  let commands=[],previewObserver,lastModule='perf',lastModuleSession=null;
  function init(){
    const tools=$('.session-tools');
    tools.append(h('button',{id:'polar-control',type:'button',hidden:true,onclick:()=>Workbench.polarDialog()},icon('polar'),h('span'),h('small')),
      h('button',{id:'session-files-open',type:'button','data-tab':'setup',onclick:()=>show('setup')},icon('setup'),h('span',{},'Gegevens')));
    $('#find-view').prepend(icon('search'));$('#find-view').onclick=search;
    document.addEventListener('keydown',e=>{
      if(document.querySelector('dialog[open]')||$('.topbar').inert)return;
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search();}
    });
  }
  function theme(value){
    const label='Thema: '+({auto:'systeem',light:'licht',dark:'donker'})[value];
    $('#theme').replaceChildren(icon('theme'));$('#theme').title=label;$('#theme').setAttribute('aria-label',label);
  }
  function beforeShow(tab){
    previewObserver?.disconnect();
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
  /* Two levels. The top bar holds what goes beyond one day; the session bar follows the order of a debrief. */
  const GLOBAL=[['home','Sessies'],['season','Seizoen'],['boat','Boten']];
  const ANALYSIS=[['Race',['prestart','man','wind']],['Snelheid',['perf','polar','sails','ml']],['Data',['daycharts','xy','dist','summary']]];
  const STAGES=[
    {id:'analysis',label:'Overzicht',tabs:['analysis']},
    {id:'replay',label:'Replay',tabs:['replay','events','review']},
    {id:'perf',label:'Analyse',tabs:ANALYSIS.flatMap(([,ids])=>ids)},
    {id:'cal',label:'Kalibratie',tabs:['cal','pairreview']},
    {id:'report',label:'Rapport',tabs:['report']}];
  const SUBNAME={replay:'Kaart en grafieken',cal:'Correcties'};
  function chrome(prep,modules,openAnalysis){
    const s=WF.session,tab=A.tab,labels=new Map([...GLOBAL,['report','Rapport'],...prep,...modules]);
    const analytical=new Set(modules.map(([id])=>id)),isGlobal=GLOBAL.some(([id])=>id===tab);
    const go=id=>()=>analytical.has(id)?openAnalysis(id):show(id);
    const enabled=id=>GLOBAL.some(([k])=>id===k)||!!s&&(id==='setup'||!!A.D);
    if(lastModuleSession!==s?.id){lastModuleSession=s?.id;lastModule='perf';}
    if(STAGES[2].tabs.includes(tab))lastModule=tab;
    commands=[...GLOBAL,['analysis','Overzicht'],...prep,['report','Rapport'],...modules.slice(1)].filter(([id])=>enabled(id)).map(([id,label])=>[id,label,go(id)])
      .concat((A.SP.length?SeasonLab.VIEWS.slice(1):[]).map(([id,label])=>['season','Seizoen · '+label,()=>SeasonLab.open(id)]));
    $('#scope').hidden=true;$('#title').textContent=labels.get(tab)||TITLE[tab];
    document.title=(isGlobal||!s?labels.get(tab):s.name+' · '+labels.get(tab))+' – SailLens';
    const link=(id,label,on,current)=>h('button',{type:'button','data-tab':id,'aria-current':current,disabled:!enabled(id),onclick:on},label);
    $('#wf-flow').replaceChildren(...GLOBAL.map(([id,label])=>link(id,label,go(id),id===tab?'page':null)));

    // The open session stays one click away from the pages above it.
    $('#session-bar').hidden=!s||isGlobal;
    if(s&&isGlobal)$('#wf-flow').append(h('button',{type:'button',class:'back-to-session',title:'Terug naar '+s.name,onclick:()=>A.D?openAnalysis('analysis'):show('setup')},icon('replay'),h('span',{},s.name)));
    const stage=STAGES.find(x=>x.tabs.includes(tab));
    $('#session-nav').replaceChildren(...STAGES.map(x=>{
      const count=x.id==='report'&&s?.reportItems?.length,b=link(x.id,x.label,go(x.id==='perf'?lastModule:x.id),x===stage?(x.tabs.length>1&&tab!==x.id?'location':'page'):null);
      b.dataset.stage=x.id;if(count)b.append(h('small',{},count));return b;
    }));
    $('#session-files-open').setAttribute('aria-current',tab==='setup'?'page':'false');
    $('#session-time').textContent=A.D?[s?.profile.name,dstr(iT(A.D.i0)).slice(0,10),dur(A.D.i1-A.D.i0)].filter(Boolean).join(' · '):s?.profile.name||'';
    const ref=$('#polar-control');ref.hidden=!s;
    if(s){
      const label=Workbench.polarSource();
      ref.querySelector('span').textContent='Polar';ref.querySelector('small').textContent=label;
      ref.title='Polar & targets · '+label;ref.setAttribute('aria-label',ref.title);
    }

    let tools=$('#analysis-tools');
    if(!tools){tools=h('nav',{id:'analysis-tools',class:'noprint','aria-label':'Weergaven'});$('#session-bar').after(tools);}
    tools.replaceChildren();
    const part=(name,buttons)=>tools.append(h('div',{role:'group','aria-label':name},buttons));
    if(tab==='season'&&A.SP.length)part('Seizoen',SeasonLab.VIEWS.map(([id,label])=>h('button',{type:'button','data-view':id,'aria-current':SeasonLab.state.view===id?'page':null,onclick:()=>SeasonLab.open(id)},label)));
    else if(s&&stage?.tabs.length>1){
      const groups=stage.id==='perf'?ANALYSIS:[[stage.label,stage.tabs]];
      for(const [name,ids] of groups)part(name,ids.map(id=>link(id,SUBNAME[id]||labels.get(id),go(id),id===tab?'page':null)));
    }
    tools.hidden=!tools.children.length;
    tools.querySelector('[aria-current]')?.scrollIntoView?.({inline:'nearest',block:'nearest'});
    $('#session-nav [aria-current]')?.scrollIntoView?.({inline:'nearest',block:'nearest'});
  }
  function observe(el,draw){
    draw();
    if(window.ResizeObserver){previewObserver=new ResizeObserver(draw);previewObserver.observe(el);}
  }
  return {init,theme,icon,beforeShow,chrome,observe};
})();
