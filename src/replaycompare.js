'use strict';
const ReplayComparison=(()=>{
  function mount(list,desk,D,s,mask,pair,keys){
    const available=keys.filter(k=>pair.some(({lo,hi})=>D.ch[k].subarray(lo,hi).some(fin)));
    if(!available.length)return;
    const k=available.includes(s.compareChannel)?s.compareChannel:available.includes('BSP')?'BSP':available[0];
    const trace=SL.pairedTrace(D,mask,pair,k);
    const picker=sel('ab-channel',available,k,v=>{s.compareChannel=v;show('replay');});
    picker.setAttribute('aria-label','A/B-kanaal');
    const readout=h('span',{}),base=h('canvas',{'aria-hidden':'true'});
    const cv=h('canvas',{class:'xy-canvas',role:'img',tabindex:'0','aria-label':'A en B per verstreken seconde. Gebruik de pijltjes voor de meetwaarden.'});
    const box=h('div',{class:'ab-plot'},base,cv);
    list.append(h('div',{class:'ab-head'},picker,h('b',{style:'color:var(--s1)'},'━ A'),h('b',{style:'color:var(--s2)'},'┄ B'),readout));
    if(!trace.range){list.append(h('p',{class:'replay-note'},'Geen geldige meetpunten.'));return;}
    list.append(box);
    let chart,c,index=0,frame,observer;
    function inspect(i){
      index=Math.max(0,Math.min(trace.length-1,Math.round(i)));
      if(!chart)return;
      const x=chart.X(index),v=trace.series.map(a=>a[index]),diff=trace.difference(index);
      readout.textContent='+'+index+' s   A '+f1(v[0],2)+'   B '+f1(v[1],2)+'   Δ '+(diff>0?'+':'')+f1(diff,2);
      c.clearRect(0,0,chart.W,chart.H);c.fillStyle=css('--muted');c.fillRect(x,chart.pt,1,chart.H-chart.pt-chart.pb);
      v.forEach((value,j)=>{
        if(!fin(value))return;
        c.fillStyle=SER(j);c.beginPath();c.arc(x,chart.Y(trace.unwrap(value)),3.6,0,Math.PI*2);c.fill();
      });
    }
    function draw(){
      if(!box.isConnected)return;
      const w=box.clientWidth||480,h=box.clientHeight||160,dp=window.devicePixelRatio||1;
      chart=plot(base,{w,h,pl:52,xr:[0,Math.max(1,trace.length-1)],yr:trace.range,xfmt:t=>t+' s',pr:22});
      cv.width=w*dp;cv.height=h*dp;c=cv.getContext('2d');c.setTransform(dp,0,0,dp,0,0);
      trace.series.forEach((a,j)=>{
        const ctx=chart.c;ctx.setLineDash(j?[6,3]:[]);ctx.strokeStyle=SER(j);
        ctx.lineWidth=1.8;ctx.beginPath();let line=false;
        for(let i=0;i<a.length;i++){
          if(!fin(a[i])){line=false;continue;}
          const x=chart.X(i),y=chart.Y(trace.unwrap(a[i]));
          if(line)ctx.lineTo(x,y);else ctx.moveTo(x,y);
          line=true;
        }
        ctx.stroke();
      });
      inspect(index);
    }
    function cursor(i){
      const p=pair.find(x=>x.lo<=i&&i<x.hi);
      if(p)inspect(i-p.lo);
    }
    cv.onpointermove=e=>{if(chart)inspect((e.offsetX-chart.pl)/(chart.W-chart.pl-chart.pr)*(trace.length-1));};
    cv.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();inspect(index+(e.key==='ArrowRight'?1:-1)*(e.shiftKey?10:1));
    };
    draw();cursor(A.cur);
    if(window.ResizeObserver){
      observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);});
      observer.observe(box);
    }
    return {cursor,destroy(){cancelAnimationFrame(frame);observer?.disconnect();}};
  }
  return {mount};
})();
