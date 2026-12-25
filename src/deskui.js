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
  const mobile=()=>window.matchMedia('(max-width:850px)').matches;
  let compact=false,commands=[],previewObserver;
  function rail(open=false){
    const small=mobile(),button=$('#toggle-rail');
    document.body.classList.toggle('compact',compact&&!small);
    document.body.classList.toggle('rail-open',small&&open);
    $('.work').inert=small&&open;
    button.setAttribute('aria-expanded',String(small?open:!compact));
    button.title=small?'Menu':compact?'Zijbalk uitklappen':'Zijbalk inklappen';
  }
  function init(){
    try{compact=(localStorage.getItem('saillens-compact')??(innerWidth<1100?'1':'0'))==='1';}catch{}
    const button=$('#toggle-rail');
    button.append(icon('rail'));rail();
    const ref=h('button',{id:'polar-control',type:'button',hidden:true,onclick:()=>Workbench.polarDialog()},icon('polar'),h('span'),h('small'));
    $('.topbar .sp').after(ref);
    button.onclick=()=>{
      if(mobile()){rail(true);$('#find-view').focus();return;}
      compact=!compact;rail();
      try{localStorage.setItem('saillens-compact',compact?'1':'0');}catch{}
    };
    window.matchMedia('(max-width:850px)').addEventListener('change',()=>rail());
    $('#veil').onclick=()=>{rail();button.focus();};
    $('#find-view').prepend(icon('search'));$('#find-view').onclick=search;
    document.addEventListener('keydown',e=>{
      if(document.querySelector('dialog[open]')||$('#rail').inert)return;
      if(e.key==='Escape'&&document.body.classList.contains('rail-open')){rail();button.focus();}
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search();}
    });
  }
  function theme(value){
    const label='Thema · '+({auto:'systeem',light:'licht',dark:'donker'})[value];
    $('#theme').replaceChildren(icon('theme'),h('span',{},label));$('#theme').title=label;
  }
  function beforeShow(tab){
    previewObserver?.disconnect();rail();
    if(A.tab!==tab)$('.work main').scrollTop=0;
  }
  function search(){
    if(document.body.classList.contains('rail-open'))rail();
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
  function chrome(prep,modules,openAnalysis,version){
    const s=WF.session,flow=$('#wf-flow'),tab=A.tab,inside=modules.some(([key])=>key===tab);
    const library=[['home','Boten & sessies'],['boat','Bootinstellingen'],['season','Seizoen']];
    const analysis=[['analysis','Analyse'],['report','Rapport']];
    const workspace=library.some(([id])=>id===tab);
    const labels=new Map([...library,...prep,...analysis,...modules]);
    const go=id=>()=>{if(modules.some(([k])=>k===id))openAnalysis(id);else show(id);};
    const seasonViews=A.SP.length?SeasonLab.VIEWS.slice(1):[];
    const enabled=id=>library.some(([k])=>id===k)||!!s&&(id==='setup'||!!A.D);
    commands=[...library,...prep,...analysis,...modules.slice(1)].filter(([id])=>enabled(id)).map(([id,label])=>[id,label,go(id)]).concat(seasonViews.map(([id,label])=>['season','Seizoen · '+label,()=>SeasonLab.open(id)]));
    $('#scope').hidden=true;
    const root=$('#t-'+tab);
    const lab=tab==='season'&&SeasonLab.state.view!=='overview';
    if(['boat','season'].includes(tab)&&!lab&&!root.querySelector('.section-index')){
      const cards=[...root.querySelectorAll(':scope > .card')].filter(n=>n.querySelector('h3'));
      if(cards.length>2){
        const index=h('nav',{class:'section-index noprint','aria-label':'Onderdelen'},cards.map(section=>{
          const name=section.querySelector('h3').textContent;
          return h('button',{type:'button',onclick:()=>section.scrollIntoView({block:'start'})},name);
        }));
        root.prepend(index);
      }
    }
    $('#title').textContent=labels.get(tab)||TITLE[tab];
    const ref=$('#polar-control');
    ref.hidden=!s||['boat','season'].includes(tab);
    if(s){
      const label=Workbench.polarSource();
      ref.querySelector('span').textContent='Polar & targets';
      ref.querySelector('small').textContent=label;
      ref.title='Polar & targets · '+label+' · '+s.name;
      ref.setAttribute('aria-label',ref.title);
    }
    $('#status').hidden=workspace;
    $('#status').title=$('#status').textContent;
    $('#session-time').textContent=!workspace&&A.D?dstr(iT(A.D.i0)).split(' ')[0]+' · '+dur(A.D.i1-A.D.i0):'';
    const old=flow.scrollTop;flow.replaceChildren();
    let tools=$('#analysis-tools');
    if(!tools){
      tools=h('nav',{id:'analysis-tools',class:'noprint','aria-label':'Analyseweergaven'});
      $('.topbar').after(tools);
    }
    const seasonTools=tab==='season'&&A.SP.length>0;
    tools.hidden=!inside&&!seasonTools;tools.replaceChildren();
    if(seasonTools)tools.append(h('div',{'aria-label':'Seizoen',role:'group'},SeasonLab.VIEWS.map(([id,label])=>h('button',{type:'button','data-view':id,'aria-current':SeasonLab.state.view===id?'page':null,onclick:()=>SeasonLab.open(id)},label))));
    function group(name,items){
      const section=h('section',{'aria-label':name},h('h6',{},name));
      for(const [id,label] of items){
        const count=id==='report'&&s?.reportItems?.length;
        section.append(h('button',{type:'button','data-tab':id,title:label,'aria-label':label,
          'aria-current':id===tab?'page':null,disabled:!enabled(id),onclick:go(id)},
          icon(id),h('span',{},label),count?h('small',{},count):null));
      }
      flow.append(section);
    }
    group('Werkruimte',library);
    if(s){
      group('Sessie',[prep[0],prep[1],prep[2],prep[3]]);
      group('Instrumenten',prep.slice(4));
      group('Debrief',analysis);
      if(inside){
        flow.querySelector('[data-tab=analysis]').setAttribute('aria-current','location');
        const byId=new Map(modules);
        for(const [group,ids] of [['Race',['analysis','prestart','man','wind']],['Performance',['perf','polar','sails','ml']],['Data',['daycharts','xy','dist','summary']]]){
          const part=h('div',{'aria-label':group,role:'group'});
          for(const id of ids){
            const name=byId.get(id);
            part.append(h('button',{type:'button','data-tab':id,title:name,'aria-label':name,
              'aria-current':id===tab?'page':null,onclick:go(id)},name));
          }
          tools.append(part);
        }
        if(version)flow.querySelector('[data-tab=analysis]').append(h('small',{},'v'+version));
        tools.querySelector('[aria-current]')?.scrollIntoView?.({inline:'nearest',block:'nearest'});
      }
    }
    flow.scrollTop=old;
    const active=flow.querySelector('[aria-current]');
    if(active&&flow.clientHeight){
      const a=active.getBoundingClientRect(),r=flow.getBoundingClientRect();
      if(a.top<r.top||a.bottom>r.bottom)flow.scrollTop+=a.top-r.top-30;
    }
  }
  function observe(el,draw){
    draw();
    if(window.ResizeObserver){previewObserver=new ResizeObserver(draw);previewObserver.observe(el);}
  }
  return {init,theme,icon,beforeShow,chrome,observe};
})();
