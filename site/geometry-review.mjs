// Shared rendering of the physical graph, with independent connectivity and priority overlays.
import './coverage.js';
import { renderMathLabel, windowNotation } from './figure-math.mjs';
import { openingSashCorners, renderOpeningMarker } from './opening-marker-geometry.mjs';
export const palette = {0:'#8050b5',1:'#23844d',2:'#c83f42',3:'#d47c18',preferred:'#2465af'};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
export function renderWindowFigure(config,annotations={}){
  if(annotations.symmetry)return renderSymmetryFigure(config.symmetry);
  const mode=annotations.vertices?'vertices':annotations.exterior?'exterior':annotations.room?'room':annotations.decision?'decision':annotations.symmetryExample?'symmetry-example':annotations.measurements?'measurements':annotations.connections?'connections':annotations.priorities?'priorities':annotations.routes?'routes':'base';
  const graph=globalThis.physicalGraph(config);
  const wallHeight=(config.wallHeight??2.7)*1000, windowHeight=(config.windowExteriorHeight??2.3)*1000;
  const gap=wallHeight-windowHeight, clearHeight=config.floorY*1000, ratio=windowHeight/clearHeight;
  const first=config.windows[0], last=config.windows.at(-1);
  const wallLeft=(first.x-(config.wallLeftMargin??.8))*1000, wallRight=(last.x+last.width+(config.wallRightMargin??1.55))*1000;
  const minX=Math.min(wallLeft,...graph.vertices.map(v=>v.x)), maxX=Math.max(wallRight,...graph.vertices.map(v=>v.x));
  const scale=1000/(maxX-minX), X=x=>35+(x-minX)*scale, W=y=>34+y*scale, Y=y=>W(gap+y*ratio);
  const height=W(wallHeight)+(['room','exterior','measurements'].includes(mode)?95:57);
  const out=[];
  const el=(tag,attrs,body='')=>out.push('<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+esc(v)+'"').join(' ')+'>'+body+'</'+tag+'>');
  const rect=(x,y,w,h,attrs)=>el('rect',{x:X(x),y:Y(y),width:w*scale,height:h*scale*ratio,...attrs});
  const line=(a,b,attrs)=>el('line',{x1:X(a.x),y1:Y(a.y),x2:X(b.x),y2:Y(b.y),...attrs});
  const label=(x,y,s,attrs={})=>el('text',{x:X(x),y:Y(y),'text-anchor':'middle','font-size':14,fill:'#354052',...attrs},esc(s));
  const gray='#b9c0c9';
  const vertexY=new Map();
  const frameThickness=(config.postWidth??0.18)*1000;
  el('rect',{x:X(wallLeft),y:W(0),width:(wallRight-wallLeft)*scale,height:wallHeight*scale,fill:'#fafafa',stroke:'#d0d3da','stroke-width':1});
  for(const w of config.windows){
    const l=w.x*1000,r=(w.x+w.width)*1000,b=w.height*1000;
    const border = 9 / scale;
    const borderY=border/ratio;
    rect(l+border/2,borderY/2,r-l-border,b-borderY,{fill:'#f8fafc',stroke:gray,'stroke-width':9});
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
    const notation = windowNotation(w.name);
    if (notation) out.push(renderMathLabel({x:X((l+r)/2),y:W(gap)-7,...notation,size:14}));
    else label((l+r)/2,-155,w.name);
  }
  const corner=config.wallCornerX??config.cornerX;
  if(Number.isFinite(corner)&&mode!=='decision'){
    const cx=X(corner*1000),cy=W(wallHeight/2);
    el('line',{x1:cx,y1:W(0),x2:cx,y2:W(wallHeight),stroke:'#6d6475','stroke-width':1.4,'stroke-dasharray':'4 4'});
    el('text',{x:cx-8,y:cy,'text-anchor':'middle','font-size':10,fill:'#55545f',transform:'rotate(-90 '+(cx-8)+' '+cy+')'},'Corner');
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
    out.push(renderMathLabel({x:X(x),y:Y(y+220),base:'s',sub:String(i+1)}));
  }
  if(mode==='vertices')for(const v of graph.vertices){
    const p=displayPoint(v),socket=socketIds.has(v.id);
    el('circle',{cx:X(p.x),cy:Y(p.y),r:socket?4.5:2.8,fill:socket?palette[0]:'#10099f'});
    if(!socket)el('text',{x:X(p.x)+(p.x<minX+(maxX-minX)*.55?7:-7),y:Y(p.y)-5,'text-anchor':p.x<minX+(maxX-minX)*.55?'start':'end',fill:'#10099f','font-size':11,'font-weight':650,stroke:'#f5f5f5','stroke-width':2.5,'paint-order':'stroke'},String(v.id));
  }
  if(['measurements','room','exterior'].includes(mode)){
    const arrow='#10099f';
    for(const [i,w] of config.windows.entries()){
      const l=w.x*1000,r=(w.x+w.width)*1000,b=w.height*1000;
      const y=clearHeight+110;
      el('line',{x1:X(l),y1:Y(y),x2:X(r),y2:Y(y),stroke:arrow,'stroke-width':1,'marker-start':'url(#measure-arrow)','marker-end':'url(#measure-arrow)'});
      el('text',{x:X((l+r)/2),y:Y(y)+15,'text-anchor':'middle','font-size':12,fill:arrow},w.width.toFixed(2)+' m');
      if(i===0||w.name==='G5'){
        const right=w.name==='G5', x=right?r+125:l-125;
        el('line',{x1:X(x),y1:Y(0),x2:X(x),y2:Y(b),stroke:arrow,'stroke-width':1,'marker-start':'url(#measure-arrow)','marker-end':'url(#measure-arrow)'});
        const tx=X(x)+(right?15:-4), cy=Y(b/2);
        el('text',{x:tx,y:cy,'text-anchor':'middle','font-size':12,fill:arrow,transform:'rotate(-90 '+tx+' '+cy+')'},((mode==='exterior'?windowHeight:b)/1000).toFixed(2)+' m');
      }
    }
    const projected=Math.round((config.postProjection??0)*100),wrap=Math.round((config.postWidth??0)*100);
    if(mode==='room')for(const w of config.windows){
      const corners=openingSashCorners(graph,w.name), posts=w.post!=null?[w.post]:w.optionalPosts??[];
      if(corners.length){
        const left=Math.min(...corners.map(v=>v.x)),right=Math.max(...corners.map(v=>v.x));
        el('text',{x:X((left+right)/2),y:Y(0)+14,'text-anchor':'middle','font-size':9,fill:arrow},Math.round((right-left)/10)+' cm');
      }
      for(const p of posts){
        const cx=X((w.x+p)*1000),half=(w.postWidth??config.postWidth)*500*scale;
        for(const y of [Y(0),Y(clearHeight)]){
          const d=y===Y(0)?5:-5;
          el('path',{d:'M'+(cx-half)+' '+y+' v'+d+' h'+(2*half)+' v'+(-d),fill:'none',stroke:'#6d6475','stroke-width':1.3,'stroke-dasharray':'3 2'});
        }
      }
    }
    if(mode!=='exterior')el('text',{x:535,y:height-9,'text-anchor':'middle',fill:'#354052','font-size':13},'Post crossing: '+projected+' cm projected · '+wrap+' cm along the strand');
  }
  if(mode==='decision'){
    const w=first,mid=(w.x+w.width/2)*1000;
    const edges=graph.edges.filter(e=>e.window===w.name&&e.set===1&&e.from.x===e.to.x);
    const chosen=[false,true].map(right=>edges.filter(e=>(e.from.x>mid)===right).sort((a,b)=>Math.min(a.from.y,a.to.y)-Math.min(b.from.y,b.to.y))[0]);
    for(const [used,e] of chosen.entries())if(e){
      const color=used?'#10099f':'#8c8d9a';
      line(displayPoint(e.from),displayPoint(e.to),{stroke:color,'stroke-width':3,...(used?{}:{'stroke-dasharray':'5 4'})});
      el('text',{x:X(e.from.x)+(used?-7:7),y:Y((e.from.y+e.to.y)/2),'text-anchor':used?'end':'start',fill:color,'font-family':'Cambria Math, Georgia, serif','font-size':10},'('+e.i+', '+e.j+') = '+used);
    }
  }
  if(mode==='symmetry-example'){
    const valid=annotations.symmetryExample==='valid',group=config.postSymmetryGroups?.[0]??[],g5=config.pairedPostWindow;
    const faces=graph.edges.filter(e=>e.window===g5&&globalThis.isPreferredMullion(config,e)).sort((a,b)=>a.from.x-b.from.x);
    for(const e of graph.edges){
      let color=null,dash=false;
      if(e.set===1){const w=config.windows.find(w=>w.name===e.window);dash=!valid&&e.window===group[0]&&e.from.x===e.to.x&&e.from.x===Math.round((w.x+w.width)*1000);color=dash?'#d61f69':'#10099f';}
      else if(globalThis.isPreferredMullion(config,e)){
        const lit=valid?group.includes(e.window)||e.window===g5:e.window===group[0]||(e.window===g5&&e===faces[0]);
        if(lit)color='#2dd2c0';else if(!valid&&(e.window===group[1]||e.window===g5)){color='#d61f69';dash=true;}
      }
      if(color)line(displayPoint(e.from),displayPoint(e.to),{stroke:color,'stroke-width':2.5,...(dash?{'stroke-dasharray':'3 3'}:{})});
    }
  }
  if(mode==='routes'&&Array.isArray(annotations.routes))for(const route of annotations.routes){
    const points=route.vertices.map(id=>graph.vertices.find(v=>v.id===id)).filter(Boolean).map(displayPoint);
    if(points.length>1)el('polyline',{points:points.map(p=>X(p.x)+','+Y(p.y)).join(' '),fill:'none',stroke:route.color??'#10099f','stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'});
  }
  const items=mode==='connections'?[[palette[0],'Socket connection'],['#87909b','Window connection'],[gray,'Physical frame']]:mode==='priorities'?[[palette[0],{sub:'0',text:'Connections'}],[palette[1],{sub:'1',text:'Outer frame'}],[palette[2],{sub:'2',text:'Moving sash'}],[palette[3],{sub:'3',text:'Fixed internal'}],[palette.preferred,{sub:'3',sup:'′',text:'Preferred'}]]:[];
  items.forEach(([c,t],i)=>{const x=35+i*(1000/items.length);el('line',{x1:x,y1:height-18,x2:x+18,y2:height-18,stroke:c,'stroke-width':3});if(typeof t==='object'){out.push(renderMathLabel({x:x+24,y:height-14,base:'J',sub:t.sub,sup:t.sup??'',size:13,anchor:'start'}));el('text',{x:x+48,y:height-14,fill:'#354052','font-size':13},esc(t.text));}else el('text',{x:x+24,y:height-14,fill:'#354052','font-size':13},esc(t));});
  const title={vertices:'Numbered network vertices',measurements:'Measured window and cable path',connections:'Window and socket connections',priorities:'Lighting priorities',routes:'Lighting routes'}[mode]??'Window geometry';
  const viewBox=mode==='decision'?(X(first.x*1000)-15)+' 20 '+(first.width*1000*scale+30)+' '+(W(wallHeight)-10):'0 0 1070 '+height;
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+title+'" viewBox="'+viewBox+'" font-family="system-ui,sans-serif"><defs><marker id="measure-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="'+palette[0]+'"/></marker></defs>'+out.join('')+'</svg>\n';
}

function renderSymmetryFigure(layout) {
  const types=layout.types, parts=[];
  const add=(tag,attrs,body='')=>parts.push('<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+esc(v)+'"').join(' ')+'>'+body+'</'+tag+'>');
  const text=(x,y,value,attrs={})=>add('text',{x,y,'text-anchor':'middle',fill:'#354052','font-size':14,...attrs},esc(value));
  const draw=(type,x,scale,axis=false)=>{
    const g=types[type], y=116-g.height*scale/2, w=g.width*scale, h=g.height*scale;
    add('rect',{x,y,width:w,height:h,fill:'#f8fafc',stroke:'#b9c0c9','stroke-width':5});
    for(const p of g.verticals) add('line',{x1:x+p*scale,y1:y,x2:x+p*scale,y2:y+h,stroke:'#b9c0c9','stroke-width':4});
    for(const p of g.horizontals) add('line',{x1:x,y1:y+p*scale,x2:x+w,y2:y+p*scale,stroke:'#b9c0c9','stroke-width':4});
    const lit='#2dd2c0';
    add('rect',{x,y,width:w,height:h,fill:'none',stroke:lit,'stroke-width':3});
    for(const p of g.litVerticals) add('line',{x1:x+p*scale,y1:y,x2:x+p*scale,y2:y+h,stroke:lit,'stroke-width':3});
    for(const p of g.litHorizontals) add('line',{x1:x,y1:y+p*scale,x2:x+w,y2:y+p*scale,stroke:lit,'stroke-width':3});
    if(g.sash){
      const s=g.sash, l=x+s.x*scale,t=y+s.y*scale,sw=s.width*scale,sh=s.height*scale;
      add('rect',{x:l,y:t,width:sw,height:sh,fill:'#fbe8ef',stroke:'#d61f69','stroke-width':1.5});
      add('path',{d:'M'+l+' '+t+' L'+(l+sw)+' '+(t+sh)+' M'+(l+sw)+' '+t+' L'+l+' '+(t+sh),stroke:'#d61f69','stroke-width':1.5});
    }
    if(axis)add('line',{x1:x+w/2,y1:y-8,x2:x+w/2,y2:y+h+8,stroke:'#d61f69','stroke-width':1.5,'stroke-dasharray':'4 4'});
    text(x+w/2,200,'Type '+type);
  };
  text(200,24,'(a) Local reflection',{'font-size':16,'font-weight':700,fill:'#10099f'});
  text(600,24,'(b) Reflection across a wall',{'font-size':16,'font-weight':700,fill:'#10099f'});
  text(1000,24,'(c) Same-type consistency',{'font-size':16,'font-weight':700,fill:'#10099f'});
  draw('A',72,.85,true);draw('B',180,.85,true);
  draw('A',428,.65);draw('B',488,.65);draw('B',596,.65);draw('A',697,.65);
  add('line',{x1:585,y1:43,x2:585,y2:187,stroke:'#d61f69','stroke-width':1.5,'stroke-dasharray':'4 4'});
  draw('A',828,.65);draw('B',888,.65);draw('A',995,.65);draw('B',1055,.65);
  for(const x of [400,800])add('line',{x1:x,y1:10,x2:x,y2:218,stroke:'#d8d8e3','stroke-width':1});
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Local reflection, wall reflection and same-type lighting consistency for tall Type A and wide Type B windows" viewBox="0 0 1200 230" font-family="system-ui,sans-serif">'+parts.join('')+'</svg>\n';
}
