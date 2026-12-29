'use strict';
/* The standard day report, in the order of the team's own performance reports: day, distribution, races, upwind, downwind,
   calibration. Graphs and tables are captured like any other report card, so they keep the session version they were made from.
   Every section also gets a draft comment (reportdraft.js) that stays marked as draft until someone has checked it. */
const DayReport=(()=>{
 const S=()=>WF.session;
 let lang='en';
 const T=(en,nl)=>lang==='nl'?nl:en,help=t=>h('p',{class:'muted'},t),h4=t=>h('h4',{},t);
 const tacks=()=>({Port:T('Port','BB'),Stbd:T('Stbd','SB')});
 const modeName=m=>({Upwind:T('Upwind','Aan de wind'),Downwind:T('Downwind','Voor de wind'),Reaching:T('Reaching','Halve wind'),BroadReaching:T('Broad reaching','Ruime wind')}[m]||m);
 const label=k=>({abs_heel:T('Heel (°)','Helling (°)'),absTWA:'TWA (°)',Rudder_norm:T('Rudder (°, normalised per tack)','Roer (°, per boeg genormaliseerd)'),abs_rudder:T('Rudder (°)','Roer (°)'),absAWA:'AWA (°)',Forestay:'Forestay',BSP:'BSP (kn)',TWS:'TWS (kn)','BSP_trg%':T('BSP / target (%)','BSP / target (%)'),'BSPpol%':T('BSP / polar (%)','BSP / polar (%)'),'VMG%':T('VMG / target (%)','VMG / target (%)')}[k]||k);
 const has=k=>!!A.D.ch[k],some=k=>A.D.phases.some(p=>fin(p.v[k])),inMode=mode=>A.D.phases.filter(p=>p.mode===mode),tackLegend=()=>legend([[css('--port'),tacks().Port],[css('--stbd'),tacks().Stbd]]);
 /* Races as numbered in the regatta; a recalled start keeps its data but gets no number. */
 let names={races:[],skipped:[],names:{}};
 const raceName=n=>names.names[n]??n,legName=n=>String(n).replace(/^R(\d+)L/,(all,r)=>names.names[r]!=null?'R'+names.names[r]+'L':T('recall ','herstart ')+'L');
 const raceSpan=n=>{let a=-1,b=-1;for(let i=A.D.i0;i<A.D.i1;i++)if(+A.D.L.race[i]===+n){if(a<0)a=i;b=i;}return a<0?null:[a,b+1];};
 function trend(limit,run){const old=A.trend;A.trend={type:'Local (smooth)',fvar:limit?'VMG%':'',fmin:limit?String(limit):'',hide:false,band:false,resid:false};try{run();}finally{A.trend=old;}}
 /* Every graph has a key and a recipe (axes, colour, trend, filters). The user can change the recipe in the report; a changed
    recipe that has too little data falls back to the standard graph. */
 let view={},failed_=[];
 const recipe=(key,base)=>{const own=view.charts?.[key],s={...base};if(own&&typeof own==='object')for(const k of Object.keys(base))if(own[k]!==undefined)s[k]=own[k];return s;};
 const tag=(cv,key,kind,mode,spec,base)=>{if(cv)cv.dataset.chart=JSON.stringify({key,kind,mode,spec,base});};
 function xy(c,mode,x,y,o={}){
  if(!has(x)||!has(y))return;const key='xy:'+x+'|'+y,t=trendCfg(),base={x,y,color:o.cvar?'v:'+o.cvar:o.by||'Tack',trend:t.type,limit:t.fvar==='VMG%'?t.fmin:'',sails:'',leg:'',tack:'',from:'',to:''},own=recipe(key,base),old=A.trend;
  const num=v=>v===''||v==null?NaN:+v,draw=s=>{
   const same=s.x===x&&s.y===y,cvar=/^v:/.test(s.color)&&has(s.color.slice(2))?s.color.slice(2):undefined,by=cvar?'Tack':['Tack','Sails','Race leg','TWS bin','Day'].includes(s.color)?s.color:'Tack',names=by==='Tack'?tacks():undefined;
   if(!has(s.x)||!has(s.y))return false;const ps=inMode(mode).filter(p=>(!s.sails||p.sails===s.sails)&&(!s.leg||p.raceLeg===s.leg)&&(!s.tack||p.tack===s.tack)&&!(p.v.TWS<num(s.from))&&!(p.v.TWS>num(s.to)));
   const filters=[s.sails,s.leg&&legName(s.leg),s.tack&&tacks()[s.tack],(fin(num(s.from))||fin(num(s.to)))&&'TWS '+(s.from||'')+'–'+(s.to||'')].filter(Boolean).join(', '),delta=/^Δ/.test(s.y);
   const plain=same?o:{h:o.h,...(delta?{zero:0}:{})},title=(same&&o.title)||(same&&o.untitled&&!filters?undefined:label(s.y)+T(' vs ',' tegen ')+label(s.x)+(filters?' · '+filters:''));
   if(by!=='Tack'&&by!==o.by){const ci=catInfo(by);c.append(legend(ci.all.filter(k=>ps.some(p=>ci.key(p)===k)).map(k=>[ci.col(k),by==='Race leg'?legName(k):k])));}
   A.trend={type:SL.TRENDS.includes(s.trend)?s.trend:'Local (smooth)',fvar:s.limit!==''?'VMG%':'',fmin:String(s.limit??''),hide:false,band:false,resid:false};
   const at=c.childNodes.length,done=blkXY(c,{h:205,xl:label(s.x),yl:label(s.y),...plain,x:s.x,y:s.y,ps,mode,by,cvar,names,title});if(!done)while(c.childNodes.length>=at&&c.lastChild&&/Te weinig fases/.test(c.lastChild.textContent))c.lastChild.remove();return !!done;
  };
  const changed=JSON.stringify(own)!==JSON.stringify(base),children=c.childNodes.length;let used=own;
  try{if(!draw(own)){while(c.childNodes.length>children)c.lastChild.remove();if(!changed)return;failed_.push(key);used=base;if(!draw(base))return;}}finally{A.trend=old;}
  tag([...c.querySelectorAll('canvas')].at(-1),key,'xy',mode,used,base);
 }

 function dayTable(c,full){
  const s=full.sum,m=meta(),D=full,pct=(a,b)=>b?f1(a/b*100)+'%':'',row=(name,q,d=1)=>q?[name,f1(q.min,d),{t:f1(q.avg,d),c:'b'},f1(q.max,d)]:null;
  c.append(table([T('Day','Dag'),''],[[T('Boat','Boot'),S().profile.name],[T('Event','Evenement'),[m.desc,place_(m)].filter(Boolean).join(' · ')||'–'],[T('Day type','Soort dag'),m.daytype||'–'],
    [T('Time','Tijd'),dstr(s.t0)+' – '+tstr(s.t1)],[T('Sails up','Zeilen'),s.sails.join(', ')||'–'],['Polar',D.polarSrc==='file'?A.files.polar||T('loaded polar','geladen polar'):D.polarSrc==='log'?T('targets from the log','targets uit het log'):T('none','geen')]],'kv'),
   table([T('Whole day','Hele dag'),'Min',T('Avg','Gem'),'Max'],[row('BSP (kn)',s.BSP,1),row('TWS (kn)',s.TWS,1),row('TWD (°)',s.TWD,0)].filter(Boolean),'num'),
   table([T('Time and distance','Tijd en afstand'),'',T('Share','Aandeel')],[[T('Sailing (BSP > 1 kn)','Vaartijd (BSP > 1 kn)'),dur(s.sailing),''],[T('Above 80% polar','Boven 80% polar'),dur(s.active),pct(s.active,s.sailing)],[T('Racing','Race'),dur(s.racing),pct(s.racing,s.sailing)],
    [T('Distance','Afstand'),f1(s.dist,1)+' nm',''],[T('Tacks / gybes','Overstag / gijpen'),s.tacks+' / '+s.gybes,''],[T('Phases in this report','Fases in dit rapport'),A.D.phases.length+' × '+D.cfg.phaseLen+' s','']],'num'));
  const own=[m.comments,...(S().notes||[]).map(n=>n.text)].map(t=>String(t||'').trim()).filter(Boolean);
  if(own.length)c.append(h4(T('Comments of the day','Opmerkingen van de dag')),...own.map(t=>h('p',{},t)));
 }
 const place_=m=>/^not\s?set$/i.test(m.location||'')?'':m.location;
 function events(c){
  const D=A.D,NAMES={RaceStartGun:T('Start','Start'),RaceMark:T('Mark','Boei'),RaceFinish:'Finish',SailsUp:T('Sails','Zeilen'),ManualEntry:T('Setting','Instelling')},starts=SL.starts(D),list=D.L.list.filter(e=>NAMES[e.type]&&e.i>=D.i0&&e.i<D.i1&&(e.attr||e.comments||/^Race/.test(e.type)));let last='';
  const rows=[];for(const e of list){const st=e.type==='RaceStartGun'&&starts.find(x=>x.i===e.i),n=D.L.race[e.i]||e.attr;let text=e.attr||'';
   if(e.type==='SailsUp'){text=text.replace(/;+/g,';').split(';').filter(Boolean).join(' / ');if(text===last)continue;last=text;}
   if(e.type==='RaceStartGun')text=(names.names[n]!=null?T('Race ','Race ')+names.names[n]:T('Recalled or abandoned','Herstart of afgebroken'))+(st&&fin(st.pct)?T(`, ${f1(st.pct,0)}% of target speed`,`, ${f1(st.pct,0)}% van de targetsnelheid`):'');
   if(e.type==='RaceFinish')text='';
   if(e.type==='ManualEntry')text=text.split(';').join(', ').replace(/=/g,' ');
   rows.push([tstr(iT(e.i)),NAMES[e.type],text,(e.comments||'').trim()]);}
  c.append(table([T('Time','Tijd'),'Event','',T('Comment','Opmerking')],rows.slice(0,80)));
 }
 function bins(c){
  const ps=A.D.phases,near=(arr,v)=>arr.reduce((b,x)=>Math.abs(x-v)<Math.abs(b-v)?x:b),bin={};
  for(const p of ps){if(!fin(p.v.TWS)||!fin(p.v.TWA))continue;const key=Math.max(2,Math.round(p.v.TWS/2)*2)+'|'+near(TWAB,Math.abs(p.v.TWA));(bin[key]||=[]).push(p);}
  const tws=[...new Set(Object.keys(bin).map(k=>+k.split('|')[0]))].sort((a,b)=>b-a),twa=TWAB.filter(a=>tws.some(w=>bin[w+'|'+a]));
  const most=Math.max(...Object.values(bin).map(b=>b.length)),sails=catInfo('Sails');
  const grid=(title,cell)=>c.append(h4(title),table(['TWS \\ TWA',...twa.map(String)],tws.map(w=>[{t:String(w),c:'b'},...twa.map(a=>bin[w+'|'+a]?cell(bin[w+'|'+a]):'')]),'num bins'));
  grid(T('Number of phases','Aantal fases'),b=>({t:b.length,s:'background:'+alpha(css('--seq1'),.08+.5*b.length/most)}));
  grid(T('Sails (most used)','Zeilen (meest gebruikt)'),b=>{const name=SL.mostCommon(b.map(p=>p.sails));return {t:name,s:'background:'+alpha(sails.col(sails.all.includes(name)?name:'Other'),.3)};});
  for(const [k,title]of [['VMG%',T('Average VMG% (reaching: BSP/polar)','Gemiddelde VMG% (halve en ruime wind: BSP/polar)')],['BSPpol%',T('Average BSP/polar (%)','Gemiddelde BSP/polar (%)')]]){
   const col=scale(k,[]);grid(title,b=>{const v=SL.mean(b.map(p=>p.v[k]));return {t:f1(v,0),s:heat(v,col)};});
  }
 }
 function legs(c){
  const D=A.D,extra=['Forestay',...manualKeys()].filter(hasVar),good=scale('VMG%',[]),head=[T('Leg','Rak'),T('Course','Koers')];
  const cols=v=>{const pc=k=>({t:f1(v[k]),s:heat(v[k],good)});return [f1(v.TWS),f1(v.TWD,0),f1(v.BSP,2),pc('BSP_trg%'),f1(v.absTWA),f1(v['ΔTWA']),pc('VMG%'),f1(v.abs_heel),f1(v.Rudder_norm),...extra.map(k=>f1(v[k],2))];};
  const names=['TWS','TWD','BSP','BSP%','TWA','ΔTWA','VMG%',T('Heel','Helling'),T('Rudder','Roer'),...extra.map(k=>k.replace(/_/g,' '))];
  c.append(table([...head,T('Time','Duur'),T('Sails','Zeilen'),T('Phases','Fases'),...names],D.legs.map(l=>[{t:legName(l.name),c:'b'},modeName(l.mode),dur(l.dur),l.sails,l.n,...cols(l.v)]),'num'));
  if(D.phases.some(p=>p.race)){
   const rows=[];for(const l of D.legs)for(const t of ['Port','Stbd']){const ps=D.phases.filter(p=>p.raceLeg===l.name&&p.tack===t&&p.mode===l.mode);if(ps.length<2)continue;const v={};for(const k of ['TWS','TWD','BSP','BSP_trg%','absTWA','ΔTWA','VMG%','abs_heel','Rudder_norm',...extra])v[k]=has(k)||fin(ps[0].v[k])?SL.avgPh(ps,k):NaN;
    rows.push([{t:legName(l.name),c:'b'},modeName(l.mode),{t:tacks()[t],s:'background:'+alpha(css(t==='Port'?'--port':'--stbd'),.18)},ps.length,...cols(v)]);}
   if(rows.length)c.append(h4(T('Per tack','Per boeg')),table([...head,T('Tack','Boeg'),T('Phases','Fases'),...names],rows,'num'));
  }
  c.append(help(T('Averages of the phases used in this report, so without manoeuvres and stops.','Gemiddelde van de gebruikte fases per rak, dus zonder manoeuvres en stilliggen.')));
 }
 function distribution(c,mode){
  const D=A.D,md=SL.MODES.indexOf(mode);c.append(tackLegend());
  for(const k of ['TWS','absTWA','BSP_trg%','VMG%','abs_heel','abs_rudder']){
   const id='hist:'+k,base={v:k==='BSP_trg%'&&!some(k)?'BSPpol%':k},spec=recipe(id,base);if(!has(spec.v)){if(spec.v!==base.v)failed_.push(id);spec.v=base.v;}const key=spec.v;if(!has(key))continue;const P=[],Q=[];
   for(let i=D.i0;i<D.i1;i++)if(D.mode[i]===md&&D.ch.BSP[i]>=D.cfg.minBsp&&fin(D.ch[key][i]))(D.tack[i]<0?P:Q).push(D.ch[key][i]);
   const all=P.concat(Q);if(all.length<60){failed_.push(id);continue;}
   let lo=SL.quant(all,.01),hi=SL.quant(all,.99);if(/%/.test(key)){lo=Math.max(lo,70);hi=Math.min(hi,130);}
   const n=30,w=(hi-lo)/n||1,hist=arr=>{const out=new Array(n).fill(0);for(const v of arr){const b=Math.floor((v-lo)/w);if(b>=0&&b<n)out[b]++;}return out.map(x=>x/all.length*100);};
   const hp=hist(P),hq=hist(Q),cv=h('canvas');c.append(cv);tag(cv,id,'hist',mode,spec,base);
   const p=plot(cv,{xr:[lo,hi],yr:[0,Math.max(...hp,...hq)*1.1||1],h:170,title:label(key),yl:T('% of time','% van tijd')}),bw=Math.max(1,(p.X(lo+w)-p.X(lo))/2-1);
   [[hp,'--port',0],[hq,'--stbd',bw+1]].forEach(([arr,col,off])=>{p.c.fillStyle=css(col);arr.forEach((v,b)=>{if(v)p.c.fillRect(p.X(lo+b*w)+off,p.Y(v),bw,p.Y(0)-p.Y(v));});});
  }
  c.append(help(T('All seconds on this course within the report window, also outside the phases.','Alle seconden op deze koers binnen het rapporttijdvak, ook buiten de fases.')));
 }
 function against(c,mode,by){
  if(by==='Tack')c.append(tackLegend());else{const ci=catInfo(by),ps=inMode(mode);c.append(legend(ci.all.filter(k=>ps.some(p=>ci.key(p)===k)).map(k=>[ci.col(k),k])));}
  for(const [y,notes,ysuf]of [['ΔBSP',[T('Faster','Sneller'),T('Slower','Langzamer')],''],['ΔTWA',[T('Lower','Lager'),T('Higher','Hoger')],'°'],['ΔVMG%',[T('Better','Beter'),T('Worse','Slechter')],'%']])
   xy(c,mode,'TWS',y,{by,zero:0,notes,h:180,ysuf,untitled:true,yl:y,xl:y==='ΔVMG%'?'TWS (kn)':''});
 }
 function averages(rows,first){const col=scale('VMG%',[]),a=(ps,k)=>SL.mean(ps.map(p=>p.v[k]).filter(fin));return table([first,T('Phases','Fases'),'TWS','TWA','BSP%','VMG%',T('Heel','Helling')],rows.map(([n,ps,count])=>[{t:n,c:'b'},count??ps.length,f1(a(ps,'TWS')),f1(a(ps,'absTWA')),f1(a(ps,'BSP_trg%')),{t:f1(a(ps,'VMG%')),s:heat(a(ps,'VMG%'),col)},f1(a(ps,'abs_heel'))]),'num');}
 const sailsOf=mode=>{const by={};for(const p of inMode(mode))if(p.sails&&p.sails!=='-'&&!/ only$/.test(p.sails))(by[p.sails]||=[]).push(p);return Object.entries(by).filter(x=>x[1].length>=6).sort((a,b)=>b[1].length-a[1].length);};
 function modes(c,mode){
  const m=SL.modeSplit(A.D.phases,mode),n=g=>g.reduce((s,x)=>s+x.n,0);c.append(averages([[T('Higher third','Hoogste derde'),m.high,n(m.high)],[T('Lower third','Laagste derde'),m.low,n(m.low)]],'Mode'));
  trend(0,()=>xy(c,mode,'ΔTWA','VMG%',{h:250,xl:T('TWA relative to target (°, right is lower)','TWA ten opzichte van target (°, rechts is lager)')}));
  c.append(help(T('Phases sorted by angle relative to other phases in the same wind; the outer thirds are compared.','Fases gesorteerd op hoek ten opzichte van andere fases in dezelfde wind; het hoogste en laagste derde worden vergeleken.')));
 }
 function trim(c,mode){
  const up=mode==='Upwind',limit=up?100:98,rows=SL.goodSetup(A.D.phases,mode,limit),fs=up&&rows.some(r=>fin(r.forestay));
  if(rows.length)c.append(h4(T(`Median while VMG was ${limit}% or better`,`Mediaan bij minstens ${limit}% VMG`)),table(['TWS',T('Phases','Fases'),'BSP','TWA','AWA',T('Heel','Helling'),T('Rudder port','Roer BB'),T('Rudder stbd','Roer SB'),...(fs?['Forestay']:[])],rows.map(r=>[{t:String(r.tws),c:'b'},r.n,f1(r.bsp,2),f1(r.twa),f1(r.awa),f1(r.heel),f1(r.rudderP),f1(r.rudderS),...(fs?[f1(r.forestay,1)]:[])]),'num'));
  trend(limit,()=>{for(const y of ['abs_heel','Rudder_norm',up?'Forestay':'absAWA','BSP'])if(some(y))xy(c,mode,'TWS',y,{cvar:'VMG%',h:230});});
  c.append(help(T(`Colour is VMG%. The trend only uses phases with ${limit}% VMG or more; the others are faded.`,`Kleur is VMG%. De trend loopt alleen door fases met minstens ${limit}% VMG; de rest staat vaag.`)));
 }
 function calBsp(c){
  const D=all,cols=[['TWS',1],['TWA',1],['Heel',1],['BSP',2],['SOG',2],['BSP-SOG',2],['BSP/SOG%',1],['HDG',0],['COG',0],['HDG-COG',1],['CUR_DIR',0],['CUR_RATE',2]],rows=[];
  // Same definition as RaceReplay: GPS minus BSP along the heading. Leeway stays in the figure, which is what makes it swing from tack to tack.
  const current=(mode,tack)=>{const r=Math.PI/180,mv=D.magVar||0,e=[],n=[];for(const p of D.phases)if(p.mode===mode&&p.tack===tack&&[p.v.SOG,p.v.COG,p.v.BSP,p.v.HDG].every(fin)){e.push(p.v.SOG*Math.sin(p.v.COG*r)-p.v.BSP*Math.sin((p.v.HDG+mv)*r));n.push(p.v.SOG*Math.cos(p.v.COG*r)-p.v.BSP*Math.cos((p.v.HDG+mv)*r));}
   return e.length?{CUR_RATE:Math.hypot(SL.mean(e),SL.mean(n)),CUR_DIR:SL.w360(Math.atan2(SL.mean(e),SL.mean(n))/r)}:{};};
  for(const g of SL.calTable(D)){
   const pair=g.rows.map(r=>({...r,...current(g.mode,r.tack)}));
   for(const r of pair)rows.push([{t:modeName(g.mode),c:'b'},{t:tacks()[r.tack],s:'background:'+alpha(css(r.tack==='Port'?'--port':'--stbd'),.18)},r.n,...cols.map(([k,d])=>f1(r[k],d))]);
   if(pair.length===2)rows.push(['',{t:tacks().Port+' − '+tacks().Stbd,c:'b'},'',...cols.map(([k,d])=>({t:['HDG','COG'].includes(k)?'':f1(k==='CUR_DIR'?SL.w180(pair[0][k]-pair[1][k]):pair[0][k]-pair[1][k],d),c:'b'}))]);
  }
  c.append(table([T('Course','Koers'),T('Tack','Boeg'),T('Phases','Fases'),...cols.map(x=>x[0])],rows,'num'),help(T('All phases of the day. Current is GPS minus BSP along the heading, without leeway correction.','Alle fases van de dag. Stroom is GPS min BSP langs de voorliggende koers, zonder leewaycorrectie.')));
 }
 function calAwa(c){
  const {up,dn,offset}=SL.awaCheck(all),off=Math.round(offset*10)/10,rows=(off?SL.awaTable(all,off):SL.awaTable(all,0)).filter(Boolean),n=r=>r.lab.replace(/^Up/,modeName('Upwind')).replace(/^Dn/,modeName('Downwind')).replace(/port$/,tacks().Port).replace(/stbd$/,tacks().Stbd);
  const pair=[];for(const [t,x]of [[T('Upwind, over tacks','Aan de wind, over overstagen'),up],[T('Downwind, over gybes','Voor de wind, over gijpen'),dn]])if(x)pair.push([t,x.n,{t:f1(x.m),c:'b'},'± '+f1(x.se)]);
  if(pair.length)c.append(table([T('AWA port − starboard','AWA BB − SB'),T('Turns','Manoeuvres'),T('Difference (°)','Verschil (°)'),T('Uncertainty','Onzekerheid')],pair,'num'));
  if(rows.length)c.append(h4(off?T(`AWA offset change of ${off>0?'+':''}${f1(off)}°: before and after`,`AWA-offset ${off>0?'+':''}${f1(off)}°: voor en na`):T('Average per tack','Gemiddelde per boeg')),table(['',T('Phases','Fases'),'AWA','TWS','TWA',...(off?[T('New AWA','AWA nieuw'),T('New TWS','TWS nieuw'),T('New TWA','TWA nieuw')]:[])],rows.map(r=>[{t:n(r),c:'b'},r.n,f1(r.oAWA),f1(r.oTWS),f1(r.oTWA),...(off?[{t:f1(r.nAWA),c:'b'},f1(r.nTWS),f1(r.nTWA)]:[])]),'num'));
 }
 function calTwd(c){
  const col=scale('ΔTWD',[8]);
  for(const [type,title]of [['Tack',T('Per tack','Per overstag')],['Gybe',T('Per gybe','Per gijp')]]){
   const r=SL.turnPairs(all,type);c.append(h4(title));if(!r.length){c.append(help(T('No turns with steady sailing on both sides.','Geen manoeuvres met stabiel varen aan beide kanten.')));continue;}
   const m=k=>SL.mean(r.map(x=>x[k])),d=v=>({t:f1(v),s:heat(v,col)}),line=(t,x,P,Q,D2)=>[t,f1(x('tws')),f1(x('awaP')),f1(x('awaS')),d(x('awaP')-x('awaS')),f1(x('twaP')),f1(x('twaS')),d(x('twaP')-x('twaS')),f1(P),f1(Q),d(D2)];
   c.append(table([T('Time','Tijd'),'TWS','AWA P','AWA S','ΔAWA','TWA P','TWA S','ΔTWA','TWD P','TWD S','ΔTWD'],[...r.map(x=>line(tstr(iT(x.i)),k=>x[k],x.P,x.S,x.d)),line({t:T('Average','Gemiddeld'),c:'b'},m,SL.cmean(r.map(x=>x.P)),SL.cmean(r.map(x=>x.S)),m('d'))],'num'));
  }
  const ud=SL.upDownWind(A.D.legs);if(ud.length)c.append(h4(T('TWS upwind against downwind','TWS aan de wind tegen voor de wind')),table([T('Upwind leg','Rak aan de wind'),T('Downwind leg','Rak voor de wind'),T('TWS up','TWS aan'),T('TWS down','TWS voor'),T('Difference','Verschil')],ud.map(x=>[legName(x.up),legName(x.dn),f1(x.twsUp),f1(x.twsDn),{t:f1(x.d),c:'b'}]),'num'));
 }
 function track(c,span){
  const D=A.D,[lo,hi]=span,data={...D,i0:lo,i1:hi},G=mapGeom(D),bx=[Infinity,-Infinity],by=[Infinity,-Infinity];
  for(let i=lo;i<hi;i++)if(fin(G.x[i])){bx[0]=Math.min(bx[0],G.x[i]);bx[1]=Math.max(bx[1],G.x[i]);by[0]=Math.min(by[0],G.y[i]);by[1]=Math.max(by[1],G.y[i]);}
  data._geo=G;const speed=some('BSP_trg%')?'BSP_trg%':'BSPpol%';
  for(const k0 of [speed,'VMG%','TWD']){const id='map:'+k0,base={v:k0},spec=recipe(id,base);if(!has(spec.v)){if(spec.v!==k0)failed_.push(id);spec.v=k0;}const k=spec.v;if(!has(k))continue;const cv=h('canvas');tag(cv,id,'map','',spec,base);c.append(h4(k==='TWD'?'TWD (°)':label(k)),cv);drawMap(cv,{data,v:k,h:340,range:span,bounds:{bx,by},barbs:true});}
 }

 let all=null;
 const both=(group,title,skip,run,min=6)=>mode=>({key:group+'-'+mode.toLowerCase(),group,chapter:modeName(mode)+T(' performance',''),title,skip:()=>inMode(mode).length<min?T(`fewer than ${min} phases`,`minder dan ${min} fases`):skip?.(mode)||'',run:c=>run(c,mode)});
 function performance(){
  const noTarget=()=>some('ΔVMG%')?'':'geen targets of polar';
  return [both('targets',T('Against target, by tack','Ten opzichte van target, per boeg'),noTarget,(c,m)=>{against(c,m,'Tack');c.append(help(T('Each dot is a phase; the zero line is the target.','Elke stip is een fase, de nullijn is de target.')));}),
   both('sails',T('By sail','Per zeil'),m=>noTarget()||(sailsOf(m).length<2?'één zeil gebruikt':''),(c,m)=>{c.append(averages(sailsOf(m),T('Sail','Zeil')));against(c,m,'Sails');}),
   both('modes',T('Higher and lower mode','Hoge en lage mode'),m=>noTarget()||(SL.modeSplit(A.D.phases,m)?'':'te weinig verschil in hoek'),modes),
   both('trim',T('Trim while on target','Trim op target'),noTarget,trim),
   both('xy',T('VMG against heel, angle and rudder','VMG% tegen helling, hoek en roer'),noTarget,(c,m)=>trend(0,()=>{for(const x of ['abs_heel','absTWA','Rudder_norm'])xy(c,m,x,'VMG%');}))];
 }
 function sections(){
  const D=A.D,cal=T('Calibration','Kalibratie'),races=T('Races','Races'),perf=performance();
  const gps=()=>!has('Lat')||!has('Lon')?'geen GPS-positie in het log':'',maps=names.races.map(n=>({key:'race-'+n,group:'race',chapter:races,title:'Race '+raceName(n),skip:()=>gps()||(raceSpan(n)?'':'geen data'),run:c=>track(c,raceSpan(n))}));
  return [
   {key:'notes',group:'notes',chapter:'',front:true,title:T('Notes','Conclusies'),run(){}},
   {key:'day',group:'day',chapter:T('Day summary','Dagoverzicht'),title:T('Day','Dag'),run:(c,full)=>dayTable(c,full)},
   {key:'bins',group:'bins',chapter:T('Day summary','Dagoverzicht'),title:T('Bin report','Bin report'),run:bins},
   ...['Upwind','Downwind'].map(m=>({...both('dist',modeName(m),null,distribution)(m),chapter:T('Data distribution','Verdeling')})),
   {key:'day-events',group:'race',chapter:races,title:T('Race events','Race-events'),skip:()=>D.L.list.some(e=>/^Race/.test(e.type))?'':'geen race-events',run:events},
   ...(maps.length?maps:[{key:'race-all',group:'race',chapter:races,title:'Track',skip:gps,run:c=>track(c,[D.i0,D.i1])}]),
   {key:'legs',group:'legs',chapter:races,title:T('Leg averages','Rakgemiddelden'),skip:()=>D.legs.length?'':'geen rakken in dit tijdvak',run:legs},
   ...['Upwind','Downwind'].flatMap(m=>perf.map(f=>f(m))),
   {key:'cal-bsp',group:'cal',chapter:cal,title:T('BSP, course and current','Snelheid, koers en stroom'),run:calBsp},
   {key:'cal-awa',group:'cal',chapter:cal,title:T('AWA and MHU offset','AWA en MHU-offset'),skip:()=>SL.awaTable(all,0).some(Boolean)?'':'geen AWA aan de wind',run:calAwa},
   {key:'cal-twd',group:'cal',chapter:cal,title:T('TWD, wand offset and upwash','TWD, windvaan en upwash'),run:calTwd}
  ];
 }
 const GROUPS=[['notes','Conclusies vooraan'],['day','Dagoverzicht'],['bins','Bin report'],['dist','Verdelingen per boeg'],['race','Events en tracks per race'],['legs','Rakgemiddelden'],['targets','Ten opzichte van target'],['sails','Per zeil en crossover'],['modes','Hoge en lage mode'],['trim','Trim op target'],['xy','VMG% tegen helling, hoek en roer'],['cal','Kalibratie']],DEFAULT=GROUPS.map(g=>g[0]).filter(g=>g!=='xy');
 /* Only samples in the report window; phases keep the quality filter, seconds do not. */
 function scoped(full,racing){
  const reviews=S().reviews,keep=Uint8Array.from({length:full.n},(_,i)=>SL.sampleMatches(full,i,racing?{scope:'racing'}:{})&&SL.performanceAllowed({start:iT(i),end:iT(i+1)},reviews));
  const ch={};for(const [k,a]of Object.entries(full.ch))ch[k]=Float64Array.from(a,(v,i)=>keep[i]?v:NaN);
  const out={...full,ch,_geo:undefined,_geoLogged:undefined,phases:WF.filteredPhases(full.phases).filter(p=>!racing||p.race),mans:full.mans.filter(m=>keep[m.i])};
  out.legs=SL.buildLegs(out);out.sum=SL.summary(out);return out;
 }
 /* Runs with the page's own filters set aside and in the light theme, so a report looks the same for everyone. */
 function isolated(racing,run){
  const s=S(),full=A.D,root=document.documentElement,saved={D:A.D,filt:A.filt,trend:A.trend,view:A.view,af:s.analysisFilter,range:s.selections.analysis,theme:root.getAttribute('data-theme')};
  const box=h('div',{class:'report day-capture',style:'position:absolute;left:-10000px;top:0;width:1040px;display:block'});document.body.append(box);
  try{
   s.analysisFilter={};s.selections.analysis=null;A.filt={sails:'',leg:'',tack:'',day:''};A.trend=undefined;A.view={z:1,x:0,y:0};root.setAttribute('data-theme','light');_css=null;
   all=scoped(full,false);A.D=racing?scoped(full,true):all;return run(box,full);
  }finally{
   all=null;A.D=saved.D;A.filt=saved.filt;A.trend=saved.trend;A.view=saved.view;s.analysisFilter=saved.af;s.selections.analysis=saved.range;
   if(saved.theme)root.setAttribute('data-theme',saved.theme);else root.removeAttribute('data-theme');_css=null;box.remove();
  }
 }
 const raced=()=>A.D.phases.some(p=>p.race),boat=()=>WF.library.boats.find(b=>b.id===S().boatId);
 /* The last earlier sailing day of this boat in the season, to compare the wind instruments with. */
 function previousDay(){
  const start=A.D.sum.t0,own=SL.boatKey(Boats.nameOf(S().boatId)||meta().boat),d=(A.S.days||[]).filter(d=>SL.boatKey(d.boat)===own&&d.session!==S().id&&d.start<start-6*36e5).sort((a,b)=>b.start-a.start)[0];if(!d)return null;
  const phases=SL.seasonPool({days:[d]}),mhu=phases.map(p=>p.v.MHU_offset).filter(fin).at(-1)??SL.manualSetting(d.recipe?.events?.events,'MHU_offset').at(-1)?.v;return {date:d.date,phases,mhu};
 }
 const options=()=>{const b=boat()?.reportSetup||{},d=S().dayReport||{},valid=(d.groups||b.groups||DEFAULT).filter(g=>GROUPS.some(x=>x[0]===g));return {racing:raced()&&d.racing!==false,groups:valid.length?valid:DEFAULT,lang:d.lang||b.lang||'en',author:d.author??b.author??'',firstRace:d.firstRace||1};};
 const quality=()=>{const t=STUDIO.qualityText(S().phaseBuild?.quality);return lang==='nl'?t:t.replace('geen kwaliteitsfilter','no quality filter').replace(/\bBB\b/,'port').replace(/\bSB\b/,'starboard');};
 function make(o){
  o={...options(),...o};lang=o.lang;const skipped=[];
  const items=isolated(o.racing,(box,full)=>{
   if(!A.D.phases.length)throw new Error(o.racing?'Geen fases binnen de races die aan de kwaliteitsfilters voldoen. Kies de hele sessie of pas de filters aan bij Fases.':'Geen fases die aan de kwaliteitsfilters voldoen. Pas ze aan bij Fases.');
   names=SL.reportRaces(A.D,A.events?.events,o.firstRace);
   const setup=boat()?.reportSetup?.views||{},was=new Map((S().reportItems||[]).filter(i=>i.day).map(i=>[i.day,i.view])),drafts=SL.draftComments(A.D,{lang,calibration:all,events:A.events?.events||[],races:names.races,raceName,previous:previousDay()}),out=[],q=quality();
   for(const x of sections().filter(x=>o.only?x.key===o.only:o.groups.includes(x.group))){
    const why=x.skip?.();if(why){skipped.push([x.chapter,x.title].filter(Boolean).join(', ')+' ('+why+')');continue;}
    const section=h('section',{},h('h3',{},x.title));box.append(section);view=SL.copy((o.only?o.view:was.get(x.key))||setup[x.key]||{});failed_=[];x.run(section,full);
    if(o.strict&&failed_.includes(o.strict))throw new Error('Te weinig fases of geen waarden voor deze keuze.');
    const draft=(drafts[x.key]||[]).join(x.key==='notes'?'\n':' ');
    out.push({...STUDIO.captureBlocks(section),day:x.key,dayRacing:o.racing,lang,view,chapter:x.chapter,...(x.front?{front:true}:{}),title:x.title,phases:A.D.phases.length,quality:q,note:draft,draftText:draft,...(draft?{noteState:'draft'}:{})});section.remove();
   }
   return out;
  });
  return {items,skipped};
 }
 /* A note someone wrote or checked always survives; an unchecked draft follows the new numbers. */
 const ownNote=i=>i.noteState==='checked'||(!i.noteState&&!!(i.note||'').trim());
 function merge(was,next){
  const {history,...state}=was,out={...next,id:was.id,history:[...(history||[]),state].slice(-1)};
  if(ownNote(was)){out.note=was.note;out.noteState='checked';}return out;
 }
 function place(items){
  const s=S(),old=(s.reportItems||[]).filter(i=>i.day),used=new Set();
  const all_=s.reportItems||[],next=items.map(item=>{const was=old.find(o=>o.day===item.day);if(!was)return item;used.add(was);return merge(was,item);});
  // Sections that no longer exist or were switched off: their own text can still be brought back.
  for(const o of old)if(!used.has(o)&&ownNote(o))(s.reportTrash||=[]).push(o);
  s.reportItems=SL.mergeOrder(all_,next);
 }
 const title=()=>{const s=S(),m=meta(),date=dstr(A.D.sum.t0).slice(0,10);return [s.profile.name,date,m.desc].filter(Boolean).join(' · ');};
 function run(o){
  const s=S(),b=boat(),{items,skipped}=make(o),conf={...options(),...o};place(items);s.dayReport={racing:conf.racing,groups:conf.groups,lang:conf.lang,author:conf.author,firstRace:conf.firstRace};s.reportTitle||=title();
  if(b)b.reportSetup={...b.reportSetup,lang:conf.lang,author:conf.author,groups:conf.groups};WF.touch();return {items,skipped};
 }
 /* The first time the report is opened it is already there. After that the user decides when it changes. */
 const failed=new Set();
 function auto(c){
  const s=S(),key=s&&s.id+'|'+(s.analysisVersions?.at(-1)?.number||0);
  if(!A.D||!STUDIO.current()||s.dayReport||s.reportItems?.some(i=>!i.beside)||s.reportTrash?.length||failed.has(key)||!A.D.phases.some(p=>WF.phaseMatches(p)))return false;
  c.append(h('p',{role:'status'},'Dagrapport wordt gemaakt…'));failed.add(key);
  setTimeout(()=>{if(S()!==s||A.tab!=='report')return failed.delete(key);try{run({});}catch(e){banner(e.message,true);}show('report');},30);return true;
 }
 function dialog(){
  const s=S();if(!A.D)return show('setup');
  if(!STUDIO.current())return STUDIO.openAnalysis('report',dialog);
  const o=options(),groups=new Set(o.groups),exists=s.reportItems?.some(i=>i.day),message=h('p',{role:'alert'});
  const scope=sel('day-scope',['race','all'],o.racing?'race':'all',v=>{o.racing=v==='race';info();});scope.options[0].textContent='Alleen tijdens races';scope.options[1].textContent='Hele sessie';scope.options[0].disabled=!raced();
  const language=sel('day-lang',['en','nl'],o.lang,v=>{o.lang=v;});language.options[0].textContent='Engels';language.options[1].textContent='Nederlands';
  const author=h('input',{id:'day-author',value:o.author,oninput:e=>{o.author=e.target.value;}}),first=h('input',{id:'day-first-race',type:'number',min:1,max:99,value:o.firstRace,oninput:e=>{o.firstRace=Math.max(1,Math.min(99,Math.round(+e.target.value)||1));}});author.value=o.author;first.value=o.firstRace;
  const counter=help('');function info(){const n=A.D.phases.filter(p=>WF.phaseMatches(p)&&(!o.racing||p.race)).length;counter.textContent=n+' fases · '+STUDIO.qualityText(s.phaseBuild?.quality);}info();
  const start=h('button',{type:'button',class:'primary',id:'day-report-make',onclick:()=>{
   start.disabled=true;message.textContent='Rapport wordt gemaakt…';
   setTimeout(()=>{try{
    const picked=GROUPS.map(g=>g[0]).filter(g=>groups.has(g));if(!picked.length)throw new Error('Kies minstens één onderdeel.');
    const {items,skipped}=run({...o,groups:picked});d.remove();show('report');banner('Dagrapport gemaakt met '+items.length+' onderdelen.'+(skipped.length?' Overgeslagen: '+skipped.join('; ')+'.':''));
   }catch(e){message.textContent=e.message;start.disabled=false;}},20);}},exists?'Dagrapport vernieuwen':'Dagrapport maken');
  const d=PrepDesk.dialog('Dagrapport',h('div',{},bar(field('Tijdvak',scope),field('Taal van het rapport',language),field('Auteur',author),raced()?field('Eerste race is nummer',first):null),counter,
   h('fieldset',{class:'day-sections'},h('legend',{},'Onderdelen'),GROUPS.map(([k,t])=>h('label',{},h('input',{type:'checkbox',value:k,checked:groups.has(k),onchange:e=>e.target.checked?groups.add(k):groups.delete(k)}),' '+t))),
   help(exists?'Vernieuwen houdt de tekst die je hebt geschreven of goedgekeurd. Concepten die je nog niet hebt nagekeken volgen de nieuwe cijfers.':'De app schrijft bij elk onderdeel een concepttekst die je nakijkt.'),bar(start),message));
 }
 function refresh(item,strict){
  const o={...options(),racing:item.dayRacing},found=isolated(o.racing,()=>{lang=o.lang;names=SL.reportRaces(A.D,A.events?.events,o.firstRace);return sections().find(q=>q.key===item.day);});
  if(!found)throw new Error('Dit onderdeel bestaat niet meer. Maak het dagrapport opnieuw.');
  const {items,skipped}=make({...o,only:item.day,view:item.view||{},strict}),next=items.find(i=>i.day===item.day);if(!next)throw new Error(skipped[0]||'Geen gegevens voor dit onderdeel.');return merge(item,next);
 }
 /* What the cover, the page and the Word file all show. */
 function cover(){
  const s=S(),o=options(),m=A.events?.meta||{},en=o.lang!=='nl',n=A.D?SL.reportRaces(A.D,A.events?.events,o.firstRace).races.length:0;
  const title=s.reportTitle||s.name,date=A.D?dstr(A.D.sum.t0).slice(0,10):'';
  return {title,lines:[[m.desc,place_(m)].filter(t=>t&&!title.includes(t)).join(' · '),[date&&!title.includes(date)?date:'',n?n+(en?n===1?' race':' races':n===1?' race':' races'):''].filter(Boolean).join(' · '),o.author],author:o.author,contents:en?'Contents':'Inhoud',draftLabel:en?'Draft, not checked:':'Concept, niet nagekeken:',other:en?'Added':'Toegevoegd'};
 }
 const word=()=>wordFile(S().reportItems,cover());
 function wordFile(list,c){
  const names=SL.chapters(list,c.other),items=list.map((i,k)=>({front:i.front,chapter:names[k]||c.other,title:i.title,blocks:SL.visibleBlocks(i).map(x=>x.block),note:String(i.note||'').split('\n').map(t=>t.trim()).filter(Boolean),draft:i.noteState==='draft'}));
  return SL.docx({...c,items});
 }
 /* Another report over other phases (a regatta) uses the same graphs, tables and wording. */
 function borrow(o,run){const old=[lang,view,names,failed_];lang=o.lang;view=o.view||{};names=o.names||{races:[],skipped:[],names:{}};failed_=[];try{return run(failed_);}finally{[lang,view,names,failed_]=old;}}
 return {dialog,make,run,auto,refresh,merge,place,cover,word,wordFile,ownNote,GROUPS,borrow,tools:{T,label,modeName,tacks,performance,against,xy,tackLegend,help,h4}};
})();
