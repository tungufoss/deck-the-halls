// Shared rendering of the physical graph, with independent connectivity and priority overlays.
import './coverage.js';
export const palette = {0:'#8050b5',1:'#23844d',2:'#c83f42',3:'#d47c18',preferred:'#2465af'};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
export function reviewSvg(config,mode='connectivity'){
  const graph=globalThis.physicalGraph(config);
  const minX=Math.min(...graph.vertices.map(v=>v.x)),maxX=Math.max(...graph.vertices.map(v=>v.x));
  const maxY=Math.max(...graph.vertices.map(v=>v.y),config.floorY*1000);
  const scale=1000/Math.max(maxX-minX,1), X=x=>35+(x-minX)*scale,Y=y=>34+y*scale;
  const height=Y(maxY)+82;
  const out=[];
  const el=(tag,attrs,body='')=>out.push('<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+esc(v)+'"').join(' ')+'>'+body+'</'+tag+'>');
  const rect=(x,y,w,h,attrs)=>el('rect',{x:X(x),y:Y(y),width:w*scale,height:h*scale,...attrs});
  const line=(a,b,attrs)=>el('line',{x1:X(a.x),y1:Y(a.y),x2:X(b.x),y2:Y(b.y),...attrs});
  const label=(x,y,s,attrs={})=>el('text',{x:X(x),y:Y(y),'text-anchor':'middle','font-size':14,fill:'#354052',...attrs},esc(s));
  const gray='#b9c0c9';
  for(const w of config.windows){
    const l=w.x*1000,r=(w.x+w.width)*1000,b=w.height*1000;
    rect(l,0,r-l,b,{fill:'#f8fafc',stroke:gray,'stroke-width':9});
    for(const p of w.post!=null?[w.post]:w.optionalPosts??[]){
      const half=(w.postWidth??config.postWidth)*500;
      rect(l+p*1000-half,0,2*half,b,{fill:gray});
    }
    // Two rail faces come from the actual graph; fill their body between them.
    const rails=graph.edges.filter(e=>e.window===w.name&&e.kind==='horizontal sash rail').sort((a,b)=>a.from.y-b.from.y);
    for(let i=0;i+1<rails.length;i+=2){
      const a=rails[i],z=rails[i+1];
      rect(Math.min(a.from.x,a.to.x),a.from.y,Math.abs(a.to.x-a.from.x),z.from.y-a.from.y,{fill:gray});
    }
    label((l+r)/2,-155,w.name);
  }
  for(const [index,e] of graph.edges.entries()){
    const socket=e.kind==='socket-link';
    if(mode==='connectivity'&&e.set!==0)continue;
    if(mode==='connectivity'&&!socket&&e.kind!=='window-link')continue;
    const preferred=globalThis.isPreferredMullion(config,e);
    const color=mode==='connectivity'&&!socket?'#87909b':palette[preferred?'preferred':e.set];
    const a={stroke:color,'stroke-width':socket?3.5:2.7,'stroke-linecap':'round','data-edge':index,'data-class':preferred?'J3-prime':'J'+e.set};
    if(e.set===0&&!socket)a['stroke-dasharray']='4 3';
    if(socket&&mode==='connectivity'){
      // Arrows are for checking source vertices; the priorities view shows only J₀ edges.
      a['marker-end']='url(#entry)';
    }else if(socket){
      a['stroke-width']=2.7;
      a['stroke-dasharray']='4 3';
    }
    line(e.from,e.to,a);
  }
  for(const [i,s] of config.outlets.entries()){
    const x=s.x*1000,y=config.floorY*1000;
    el('rect',{x:X(x)-5,y:Y(y)-5,width:10,height:10,rx:2,fill:palette[0],stroke:'#fff','stroke-width':1});
    label(x,y+220,'S'+(i+1));
  }
  const items=mode==='connectivity'?[[palette[0],'Socket connection'],['#87909b','Window connection'],[gray,'Physical frame']]:[[palette[0],'J₀ Connections'],[palette[1],'J₁ Outer frame'],[palette[2],'J₂ Moving sash'],[palette[3],'J₃ Fixed internal'],[palette.preferred,'J₃′ Preferred']];
  items.forEach(([c,t],i)=>{const x=35+i*(1000/items.length);el('line',{x1:x,y1:height-18,x2:x+18,y2:height-18,stroke:c,'stroke-width':3});el('text',{x:x+24,y:height-14,fill:'#354052','font-size':13},esc(t));});
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+(mode==='connectivity'?'Physical frame and socket connections':'Lighting priority overlay')+'" viewBox="0 0 1070 '+height+'" font-family="system-ui,sans-serif"><defs><marker id="entry" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill="'+palette[0]+'"/></marker></defs>'+out.join('')+'</svg>\n';
}
