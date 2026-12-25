/* What a reader sees of a report item. The captured result stays whole; hidden rows, columns and blocks are a view on top of it,
   so they can always be brought back and survive a renewal. */
Object.assign(SL,(()=>{
 const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{},list=v=>Array.isArray(v)?v:[];
 const count=()=>{const seen=new Map();return k=>{const n=seen.get(k)||0;seen.set(k,n+1);return k+'#'+n;};};
 /* A row is known by its leading words, not by its numbers: those change when the report is renewed. */
 const rowKeys=rows=>{const id=count();return rows.slice(1).map(r=>{const k=[String(r[0]??'')];for(let i=1;i<3&&i<r.length;i++){const t=String(r[i]??'');if(/\d/.test(t))break;k.push(t);}return id(k.join('|'));});};
 const colKeys=rows=>{const id=count();return list(rows[0]).map(t=>id(String(t??'')));};
 function blockIds(blocks){
  const id=count();let head='';return blocks.map(b=>{if(b.type==='heading'){head=String(b.text||'').replace(/[\d.,+−-]+/g,'').trim();return '';}if(b.chart?.key)return id(b.chart.key);return b.type==='table'?id('table:'+head):b.type==='image'?id('image:'+head):'';});
 }
 function trimTable(block,view){
  const v=obj(view),cols=new Set(list(v.cols)),rows=new Set(list(v.rows));if(!cols.size&&!rows.size)return block;
  const ck=colKeys(block.rows),rk=rowKeys(block.rows),keep=ck.map((k,i)=>i).filter(i=>!cols.has(ck[i])),lines=block.rows.map((r,i)=>i).filter(i=>!i||!rows.has(rk[i-1]));
  const cut=a=>lines.map(i=>keep.map(j=>list(a[i])[j]??''));return {...block,rows:cut(block.rows),...(block.styles?{styles:cut(block.styles)}:{})};
 }
 function visibleBlocks(item){
  const ids=blockIds(item.blocks),view=obj(item.view),hidden=new Set(list(view.hidden)),tables=obj(view.tables),out=[];
  item.blocks.forEach((b,i)=>{if(ids[i]&&hidden.has(ids[i])){if(out.at(-1)?.block.type==='heading'&&item.blocks[i-1]?.type==='heading')out.pop();return;}out.push({id:ids[i],index:i,block:b.type==='table'?trimTable(b,tables[ids[i]]):b});});
  return out;
 }
 /* Own sections sit where the reader put them, so they belong to the chapter around them. */
 function chapters(items,other){
  const day=items.map((x,i)=>x.day&&!x.front?i:-1).filter(i=>i>=0),last=day.at(-1)??-1;let now='';
  return items.map((x,i)=>{if(x.front)return '';if(x.day)now=x.chapter||other;else if(i>last||!now)return last<0?'':other;return now;});
 }
 /* Renewal keeps the order the user chose; new sections come after the section they normally follow. */
 function mergeOrder(old,next){
  const byDay=new Map(next.map(i=>[i.day,i])),out=old.filter(o=>!o.day||byDay.has(o.day)).map(o=>o.day?byDay.get(o.day):o);
  next.forEach((n,i)=>{if(out.includes(n))return;const at=i?out.indexOf(next[i-1])+1:0;out.splice(at,0,n);});return out;
 }
 /* Cells copied from Excel arrive as lines with tabs. */
 function pasteCells(rows,r,c,text){
  const lines=String(text).replace(/\r/g,'').replace(/\n$/,'').split('\n').map(l=>l.split('\t')),out=rows.map(x=>x.slice()),width=Math.min(20,Math.max(out[0].length,c+Math.max(...lines.map(l=>l.length)))),height=Math.min(200,Math.max(out.length,r+lines.length));
  while(out.length<height)out.push([]);for(const x of out)while(x.length<width)x.push('');lines.forEach((l,i)=>l.forEach((t,j)=>{if(r+i<height&&c+j<width)out[r+i][c+j]=t.trim();}));return out;
 }
 return {rowKeys,colKeys,blockIds,visibleBlocks,chapters,mergeOrder,pasteCells};
})());
