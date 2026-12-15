// Shared rendering of the physical graph, with independent connectivity and priority overlays.
import './coverage.js';
import { openingSashCorners, renderOpeningMarker } from './opening-marker-geometry.mjs';
export const palette = {0:'#8050b5',1:'#23844d',2:'#c83f42',3:'#d47c18',preferred:'#2465af'};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
export function renderWindowFigure(config,annotations={}){
  if(annotations.symmetry)return renderSymmetryFigure(config.symmetry);
  const mode=annotations.vertices?'vertices':annotations.measurements?'measurements':annotations.connections?'connections':annotations.priorities?'priorities':annotations.routes?'routes':'base';
  const graph=globalThis.physicalGraph(config);
  const minX=Math.min(...graph.vertices.map(v=>v.x)),maxX=Math.max(...graph.vertices.map(v=>v.x));
  const maxY=Math.max(...graph.vertices.map(v=>v.y),config.floorY*1000);
  const scale=1000/Math.max(maxX-minX,1), X=x=>35+(x-minX)*scale,Y=y=>34+y*scale;
  const height=Y(maxY)+(mode==='measurements'?126:82);
  const out=[];
  const el=(tag,attrs,body='')=>out.push('<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+esc(v)+'"').join(' ')+'>'+body+'</'+tag+'>');
  const rect=(x,y,w,h,attrs)=>el('rect',{x:X(x),y:Y(y),width:w*scale,height:h*scale,...attrs});
  const line=(a,b,attrs)=>el('line',{x1:X(a.x),y1:Y(a.y),x2:X(b.x),y2:Y(b.y),...attrs});
  const label=(x,y,s,attrs={})=>el('text',{x:X(x),y:Y(y),'text-anchor':'middle','font-size':14,fill:'#354052',...attrs},esc(s));
  const gray='#b9c0c9';
  const vertexY=new Map();
  const frameThickness=(config.postWidth??0.18)*1000;
  for(const w of config.windows){
    const l=w.x*1000,r=(w.x+w.width)*1000,b=w.height*1000;
    rect(l,0,r-l,b,{fill:'#f8fafc',stroke:gray,'stroke-width':9});
    for(const p of w.post!=null?[w.post]:w.optionalPosts??[]){
      const half=(w.postWidth??config.postWidth)*500;
      rect(l+p*1000-half,0,2*half,b,{fill:gray});
    }
    // Use the same visible member thickness for vertical posts and horizontal rails.
    const rails=graph.edges.filter(e=>e.window===w.name&&e.kind==='horizontal sash rail').sort((a,b)=>a.from.y-b.from.y);
    for(let i=0;i+1<rails.length;i+=2){
      const a=rails[i],z=rails[i+1];
      const middle=(a.from.y+z.from.y)/2,upper=middle-frameThickness/2,lower=middle+frameThickness/2;
      for(const e of [a]){vertexY.set(e.from.id,upper);vertexY.set(e.to.id,upper);}
      for(const e of [z]){vertexY.set(e.from.id,lower);vertexY.set(e.to.id,lower);}
      rect(Math.min(a.from.x,a.to.x),upper,Math.abs(a.to.x-a.from.x),frameThickness,{fill:gray});
    }
    label((l+r)/2,-155,w.name);
  }
  for (const w of config.windows) out.push(renderOpeningMarker(openingSashCorners(graph, w.name), v => ({x:X(v.x), y:Y(v.y)})));
  const displayPoint=v=>({x:v.x,y:vertexY.get(v.id)??v.y});
  const sockets=graph.edges.filter(e=>e.kind==='socket-link').map(e=>e.from.id);
  const socketIds=new Set(sockets);
  for(const [index,e] of graph.edges.entries()){
    const socket=e.kind==='socket-link';
    if(!['connections','priorities','routes'].includes(mode))continue;
    if(mode==='connections'&&e.set!==0)continue;
    if(mode==='connections'&&!socket&&e.kind!=='window-link')continue;
    const preferred=globalThis.isPreferredMullion(config,e);
    const color=mode==='connections'&&!socket?'#87909b':palette[preferred?'preferred':e.set];
    const a={stroke:color,'stroke-width':2.7,'stroke-linecap':'round','data-edge':index,'data-class':preferred?'J3-prime':'J'+e.set};
    if(e.set===0&&!socket)a['stroke-dasharray']='4 3';
    if(socket)a['stroke-dasharray']='4 3';
    line(displayPoint(e.from),displayPoint(e.to),a);
  }
  for(const [i,s] of config.outlets.entries()){
    const x=s.x*1000,y=config.floorY*1000;
    el('circle',{cx:X(x),cy:Y(y),r:4.5,fill:palette[0],stroke:'#fff','stroke-width':1});
    el('text',{x:X(x),y:Y(y+220),'text-anchor':'middle',fill:'#354052','font-size':14,'font-family':'Cambria Math, Georgia, serif','font-style':'italic','data-tex':'s_'+(i+1)},'s<tspan baseline-shift="sub" font-size="70%" font-style="normal">'+(i+1)+'</tspan>');
  }
  if(mode==='vertices')for(const v of graph.vertices){
    const p=displayPoint(v),socket=socketIds.has(v.id);
    el('circle',{cx:X(p.x),cy:Y(p.y),r:socket?4.5:2.8,fill:socket?palette[0]:'#10099f'});
    if(!socket)el('text',{x:X(p.x)+(p.x<minX+(maxX-minX)*.55?7:-7),y:Y(p.y)-5,'text-anchor':p.x<minX+(maxX-minX)*.55?'start':'end',fill:'#10099f','font-size':11,'font-weight':650,stroke:'#f5f5f5','stroke-width':2.5,'paint-order':'stroke'},String(v.id));
  }
  if(mode==='measurements'){
    const arrow='#10099f';
    for(const [i,w] of config.windows.entries()){
      const l=w.x*1000,r=(w.x+w.width)*1000,b=w.height*1000;
      const y=b+110;
      el('line',{x1:X(l),y1:Y(y),x2:X(r),y2:Y(y),stroke:arrow,'stroke-width':1,'marker-start':'url(#measure-arrow)','marker-end':'url(#measure-arrow)'});
      label((l+r)/2,y+76,(w.width).toFixed(2)+' m measured width',{'font-size':12,fill:arrow});
      if(i===0||w.name==='G5'){
        const x=l-125;
        el('line',{x1:X(x),y1:Y(0),x2:X(x),y2:Y(b),stroke:arrow,'stroke-width':1,'marker-start':'url(#measure-arrow)','marker-end':'url(#measure-arrow)'});
        label(x-18,b/2,(w.height).toFixed(2)+' m',{'font-size':12,fill:arrow,transform:'rotate(-90 '+X(x-18)+' '+Y(b/2)+')'});
      }
    }
    const projected=Math.round((config.postProjection??0)*100),wrap=Math.round((config.postWidth??0)*100);
    el('text',{x:535,y:height-9,'text-anchor':'middle',fill:'#354052','font-size':13},'Post crossing: '+projected+' cm projected · '+wrap+' cm along the strand');
  }
  if(mode==='routes'&&Array.isArray(annotations.routes))for(const route of annotations.routes){
    const points=route.vertices.map(id=>graph.vertices.find(v=>v.id===id)).filter(Boolean).map(displayPoint);
    if(points.length>1)el('polyline',{points:points.map(p=>X(p.x)+','+Y(p.y)).join(' '),fill:'none',stroke:route.color??'#10099f','stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'});
  }
  const items=mode==='connections'?[[palette[0],'Socket connection'],['#87909b','Window connection'],[gray,'Physical frame']]:mode==='priorities'?[[palette[0],'J₀ Connections'],[palette[1],'J₁ Outer frame'],[palette[2],'J₂ Moving sash'],[palette[3],'J₃ Fixed internal'],[palette.preferred,'J₃′ Preferred']]:[];
  items.forEach(([c,t],i)=>{const x=35+i*(1000/items.length);el('line',{x1:x,y1:height-18,x2:x+18,y2:height-18,stroke:c,'stroke-width':3});el('text',{x:x+24,y:height-14,fill:'#354052','font-size':13},esc(t));});
  const title={vertices:'Numbered network vertices',measurements:'Measured window and cable path',connections:'Window and socket connections',priorities:'Lighting priorities',routes:'Lighting routes'}[mode]??'Window geometry';
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+title+'" viewBox="0 0 1070 '+height+'" font-family="system-ui,sans-serif"><defs><marker id="measure-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="'+palette[0]+'"/></marker></defs>'+out.join('')+'</svg>\n';
}

function renderSymmetryFigure(layout){
  const {types,panels}=layout,parts=[];
  const add=(tag,attrs,body='')=>parts.push('<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+esc(v)+'"').join(' ')+'>'+body+'</'+tag+'>');
  const gray='#8c8d9a',light='#2dd2c0',magenta='#d61f69';
  const drawWindow=(x,y,type)=>{
    const g=types[type],w=g.width,h=g.height;
    add('rect',{x,y,width:w,height:h,fill:'#fff',stroke:gray,'stroke-width':6});
    if(g.centerPost)add('line',{x1:x+g.centerPost,y1:y,x2:x+g.centerPost,y2:y+h,stroke:gray,'stroke-width':6});
    if(g.horizontalRail)add('line',{x1:x,y1:y+g.horizontalRail,x2:x+w,y2:y+g.horizontalRail,stroke:gray,'stroke-width':6});
    add('path',{d:'M'+(x+6)+' '+(y+6)+' H'+(x+w-6)+' V'+(y+h-6)+' H'+(x+6)+' Z',fill:'none',stroke:light,'stroke-width':3.5,'stroke-linecap':'round','stroke-linejoin':'round'});
    for(const rail of g.litRails??[])add('path',{d:'M'+(x+6)+' '+(y+rail.y)+' H'+(x+g.centerPost-6)+' M'+(x+g.centerPost+6)+' '+(y+rail.y)+' H'+(x+w-6),fill:'none',stroke:light,'stroke-width':3.5,'stroke-linecap':'round'});
    if(g.sash){const s=g.sash;
      add('rect',{x:x+s.x,y:y+s.y,width:s.width,height:s.height,fill:'#fbe8ef',stroke:magenta,'stroke-width':2});
      add('path',{d:'M'+(x+s.x+7)+' '+(y+s.y+7)+' L'+(x+s.x+s.width-7)+' '+(y+s.y+s.height-7)+' M'+(x+s.x+s.width-7)+' '+(y+s.y+7)+' L'+(x+s.x+7)+' '+(y+s.y+s.height-7),fill:'none',stroke:magenta,'stroke-width':2.5,'stroke-linecap':'round'});
    }
    add('text',{x:x+w/2,y:y+h+22,'text-anchor':'middle',fill:'#354052','font-size':14,'font-weight':650},'Type '+type);
  };
  for(const p of panels){
    add('text',{x:p.center,y:22,'text-anchor':'middle',fill:'#10099f','font-size':16,'font-weight':700},'('+p.id+') '+p.title);
    if(p.axis!=null)add('line',{x1:p.axis,y1:34,x2:p.axis,y2:208,stroke:'#d61f69','stroke-width':1.8,'stroke-dasharray':'6 5'});
    for(const w of p.windows)drawWindow(w.x,42,w.type);
  }
  add('line',{x1:318,y1:10,x2:318,y2:220,stroke:'#d8d8e3','stroke-width':1});
  add('line',{x1:645,y1:10,x2:645,y2:220,stroke:'#d8d8e3','stroke-width':1});
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Three scales of lighting symmetry, using equal-sized window diagrams and a crossed-square opening sash marker" viewBox="0 0 1200 230" font-family="system-ui,sans-serif"><title>Three scales of lighting symmetry</title><desc>One Type A window for local symmetry, two equal Type A windows for wall reflection, and three equally sized Type A windows alongside a same-size single-pane Type B window for typological consistency. The opening sash is marked by a square with a cross.</desc>'+parts.join('')+'</svg>\n';
}
