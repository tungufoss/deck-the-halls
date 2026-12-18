// Shared rendering of the physical graph, with independent connectivity and priority overlays.
import './coverage.js';
import { renderMathLabel, windowNotation } from './figure-math.mjs';
import { openingSashCorners, renderOpeningMarker } from './opening-marker-geometry.mjs';
export const palette = {0:'#8050b5',1:'#23844d',2:'#c83f42',3:'#d47c18',preferred:'#2465af'};
const layoutCornerGap=config=>(config.windows[3].x-config.wallCornerX);
const cm=metres=>Number((metres*100).toFixed(3))+' cm';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
export function renderWindowFigure(config,annotations={}){
  if(annotations.symmetry)return renderSymmetryFigure(config.symmetry);
  const mode=annotations.vertices?'vertices':annotations.exterior?'exterior':annotations.room?'room':annotations.decision?'decision':annotations.symmetryExample?'symmetry-example':annotations.measurements?'measurements':annotations.connections?'connections':annotations.priorities?'priorities':annotations.routes?'routes':'base';
  // The architectural elevation has its own projected dimensions. Keep routing geometry intact.
  if(mode==='exterior'&&config.exteriorLayout){
    const layout=config.exteriorLayout, starts=[0];
    for(let i=0;i<layout.windowWidths.length-1;i++)starts.push(starts[i]+layout.windowWidths[i]+layout.gaps[i]+(i===2?layout.gaps[3]:0));
    const windows=config.windows.map((w,i)=>{
      const width=layout.windowWidths[i], ratio=width/w.width;
      return {...w,x:starts[i],width,post:w.post==null?w.post:w.post*ratio,
        optionalPosts:w.optionalPosts?.map(p=>p*ratio)};
    });
    const old=config.windows, points=[[old[0].x-config.wallLeftMargin,-layout.leftMargin]];
    old.forEach((w,i)=>points.push([w.x,starts[i]],[w.x+w.width,starts[i]+layout.windowWidths[i]]));
    points.push([old.at(-1).x+old.at(-1).width+config.wallRightMargin,starts.at(-1)+layout.windowWidths.at(-1)+layout.rightMargin]);
    const project=x=>{
      let i=1;while(i<points.length-1&&x>points[i][0])i++;
      const [a,b]=points[i-1],[c,d]=points[i];return b+(x-a)*(d-b)/(c-a);
    };
    config={...config,windows,outlets:config.outlets.map(o=>({...o,x:project(o.x)})),
      wallLeftMargin:layout.leftMargin,wallRightMargin:layout.rightMargin,
      wallCornerX:starts[2]+layout.windowWidths[2]+layout.gaps[2]};
  }
  const graph=globalThis.physicalGraph(config);
  const wallHeight=(config.wallHeight??2.7)*1000, windowHeight=(config.windowExteriorHeight??2.3)*1000;
  const gap=wallHeight-windowHeight, clearHeight=config.floorY*1000, ratio=windowHeight/clearHeight;
  const first=config.windows[0], last=config.windows.at(-1);
  const wallLeft=(first.x-(config.wallLeftMargin??.8))*1000, wallRight=(last.x+last.width+(config.wallRightMargin??1.55))*1000;
  const minX=Math.min(wallLeft,...graph.vertices.map(v=>v.x)), maxX=Math.max(wallRight,...graph.vertices.map(v=>v.x));
  const scale=1000/(maxX-minX), X=x=>35+(x-minX)*scale, W=y=>34+y*scale, Y=y=>W(gap+y*ratio);
  const height=W(wallHeight)+(mode==='room'?42:mode==='connections'?85:['exterior','measurements'].includes(mode)?95:57);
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
    const nameY=W(wallHeight)+15;
    if (notation) out.push(renderMathLabel({x:X((l+r)/2),y:nameY,...notation,size:14}));
    else el('text',{x:X((l+r)/2),y:nameY,'text-anchor':'middle','font-size':14},esc(w.name));
  }
  // Project graph vertices onto the visible pane-facing frame edges.
  const paneSide=(v,w)=>{
    const l=Math.round(w.x*1000),r=Math.round((w.x+w.width)*1000);
    if(v.x===l)return 1;
    if(v.x===r)return -1;
    for(const post of w.post!=null?[w.post]:w.optionalPosts??[]){
      const mid=(w.x+post)*1000,half=(w.postWidth??config.postWidth)*500;
      if(v.x===Math.round(mid-half))return -1;
      if(v.x===Math.round(mid+half))return 1;
    }
    return v.x<(l+r)/2?1:-1;
  };
  const panePoint=(v,w)=>{
    const l=Math.round(w.x*1000),r=Math.round((w.x+w.width)*1000),b=Math.round(w.height*1000);
    return {x:X(v.x)+(v.x===l?9:v.x===r?-9:0),
      y:Y(vertexY.get(v.id)??v.y)+(v.y===0?9:v.y===b?-9:0)};
  };
  const corner=config.wallCornerX??config.cornerX;
  if(Number.isFinite(corner)&&!['decision','vertices'].includes(mode)){
    const cx=X(corner*1000),cy=W(wallHeight/2);
    el('line',{x1:cx,y1:W(0),x2:cx,y2:W(wallHeight),stroke:'#6d6475','stroke-width':1.4,'stroke-dasharray':'4 4'});
    el('text',{x:cx-8,y:cy,'text-anchor':'middle','font-size':10,fill:'#55545f',transform:'rotate(-90 '+(cx-8)+' '+cy+')'},'Corner');
  }
  for (const w of config.windows) out.push(renderOpeningMarker(openingSashCorners(graph, w.name), v => panePoint(v,w)));
  const displayPoint=v=>({x:v.x,y:vertexY.get(v.id)??v.y});
  const sockets=graph.edges.filter(e=>e.kind==='socket-link').map(e=>e.from.id);
  const socketIds=new Set(sockets);
  for(const [index,e] of [...graph.edges.entries()].sort((a,b)=>mode==='priorities'?Number(globalThis.isPreferredMullion(config,a[1]))-Number(globalThis.isPreferredMullion(config,b[1])):0)){
    const socket=e.kind==='socket-link';
    if(socket)continue; // Draw socket leads consistently below, in every view.
    if(!['connections','priorities','routes'].includes(mode))continue;
    if(mode==='connections'&&e.set!==0)continue;
    if(mode==='connections'&&!socket&&e.kind!=='window-link')continue;
    const preferred=globalThis.isPreferredMullion(config,e);
    const color=mode==='connections'&&!socket?'#87909b':palette[preferred?'preferred':e.set];
    const a={stroke:color,'stroke-width':2.7,'stroke-linecap':'round','data-edge':index,...(['connections','priorities'].includes(mode)?{'data-from':e.from.id,'data-to':e.to.id}:{}),'data-class':preferred?'J3-prime':'J'+e.set};
    if(e.set===0&&!socket)a['stroke-dasharray']='4 3';
    if(socket)a['stroke-dasharray']='4 3';
    if(mode==='priorities'||(mode==='connections'&&e.kind==='window-link')){
      // Use the same pane-facing endpoints as the numbered vertex figure.
      const project=v=>{
        const w=config.windows.find(w=>w.name===v.window);
        return w?panePoint(v,w):{x:X(v.x),y:Y(v.y)};
      };
      const from=project(e.from),to=project(e.to);
      el('line',{x1:from.x,y1:from.y,x2:to.x,y2:to.y,...a});
    }else line(displayPoint(e.from),displayPoint(e.to),a);
  }
  for(const [i,s] of (['exterior','room'].includes(mode)?[]:config.outlets).entries()){
    const x=s.x*1000, dotY=Y((config.floorY-(config.socketHeight??0))*1000);
    if(mode!=='vertices'){
      const leads=graph.edges.filter(e=>e.kind==='socket-link'&&e.from.x===Math.round(x));
      const dash={stroke:palette[0],'stroke-width':2,'stroke-dasharray':'4 3','stroke-linecap':'round','data-class':'J0'};
      for(const e of leads){
        const w=config.windows.find(w=>w.name===e.to.window);
        const end=w?panePoint(e.to,w):{x:X(e.to.x),y:Y(e.to.y)};
        el('line',{x1:X(x),y1:dotY,x2:end.x,y2:end.y,...dash,'data-from':e.from.id,'data-to':e.to.id,...(['connections','priorities'].includes(mode)?{'marker-end':'url(#socket-arrow)'}:{})});
      }
    }
    el('circle',{cx:X(x),cy:dotY,r:4.5,fill:palette[0],stroke:'#fff','stroke-width':1});
    out.push(renderMathLabel({x:X(x),y:dotY-8,base:'s',sub:String(i+1)}));
  }
  if(mode==='vertices')for(const v of graph.vertices){
    const socket=socketIds.has(v.id),w=config.windows.find(w=>w.name===v.window);
    const p=w?panePoint(v,w):{x:X(v.x),y:Y(v.y)};
    if(!socket)el('circle',{cx:p.x,cy:p.y,r:socket?4.5:2.8,fill:socket?palette[0]:'#10099f'});
    if(socket){
      const side=v.id===graph.vertices.filter(v=>socketIds.has(v.id)).at(-1).id?-1:1;
      el('text',{x:p.x+side*7,y:p.y-7,'text-anchor':side>0?'start':'end',fill:'#10099f','font-size':11,'font-weight':650},String(v.id));
    }
    if(!socket&&w){
      const side=paneSide(v,w),b=Math.round(w.height*1000);
      const down=v.y===0?true:v.y===b?false:(vertexY.get(v.id)??v.y)>v.y;
      el('text',{x:p.x+side*7,y:p.y+(down?13:-5),'text-anchor':side>0?'start':'end',fill:'#10099f','font-size':11,'font-weight':650,stroke:'#f5f5f5','stroke-width':2.5,'paint-order':'stroke'},String(v.id));
    }
  }
  if(mode==='connections'){
    const floor=W(wallHeight),ink='#354052',guide={stroke:'#8050b5','stroke-width':1,'stroke-dasharray':'2 3'};
    const length=e=>cm(e.length);
    for(const e of graph.edges.filter(e=>e.kind==='window-link')){
      el('text',{x:X((e.from.x+e.to.x)/2),y:floor-42,'text-anchor':'middle','font-size':11,fill:ink},length(e));
    }
    for(const e of graph.edges.filter(e=>e.kind==='socket-link')){
      // Keep each leader inside the horizontal span it identifies.
      const mid=X((e.from.x+e.to.x)/2),ty=floor+43;
      el('line',{x1:mid,y1:(Y(e.from.y)+Y(e.to.y))/2,x2:mid,y2:ty-13,...guide,'data-socket-guide':e.socket});
      el('text',{x:mid,y:ty,'text-anchor':'middle','font-size':11,fill:ink},length(e));
    }
  }
  if(mode==='measurements'){
    const arrow='#10099f';
    for(const [i,w] of config.windows.entries()){
      const l=w.x*1000,r=(w.x+w.width)*1000,b=w.height*1000;
      const y=mode==='exterior'?W(gap)-8:W(wallHeight)+35;
      el('line',{x1:X(l),y1:y,x2:X(r),y2:y,stroke:arrow,'stroke-width':1,'marker-start':'url(#measure-arrow)','marker-end':'url(#measure-arrow)'});
      el('text',{x:X((l+r)/2),y:y+(mode==='exterior'?-5:15),'text-anchor':'middle','font-size':12,fill:arrow},cm(w.width));
      if(i===0||w.name==='G5'){
        const right=w.name==='G5', x=right?r+125:l-125;
        el('line',{x1:X(x),y1:Y(0),x2:X(x),y2:Y(b),stroke:arrow,'stroke-width':1,'marker-start':'url(#measure-arrow)','marker-end':'url(#measure-arrow)'});
        const tx=X(x)+(right?15:-4), cy=Y(b/2);
        el('text',{x:tx,y:cy,'text-anchor':'middle','font-size':12,fill:arrow,transform:'rotate(-90 '+tx+' '+cy+')'},cm((mode==='exterior'?windowHeight:b)/1000));
      }
    }
    const projected=Math.round((config.postProjection??0)*100),wrap=Math.round((config.postWidth??0)*100);
    if(mode!=='exterior')el('text',{x:535,y:height-9,'text-anchor':'middle',fill:'#354052','font-size':13},'Post crossing: '+projected+' cm projected · '+wrap+' cm along the strand');
  }
  if(mode==='exterior'){
    const ink='#10099f', guide={stroke:'#8050b5','stroke-width':0.8,'stroke-dasharray':'2 3'};
    const arrow={stroke:ink,'stroke-width':1,'marker-start':'url(#measure-arrow)','marker-end':'url(#measure-arrow)'};
    const top=W(gap), left=wallLeft, right=wallRight, corner=config.wallCornerX*1000;
    const dim=(a,b,y,value,baseline)=>{
      const x1=X(a),x2=X(b);
      el('line',{x1,y1:y,x2,y2:y,...arrow});
      el('text',{x:(x1+x2)/2,y:baseline,'text-anchor':'middle','font-size':11,fill:ink},value);
    };
    dim(left,corner,-12,cm((corner-left)/1000),0);
    dim(corner,right,-12,cm((right-corner)/1000),0);
    const cuts=[left,...config.windows.flatMap(w=>[w.x*1000,(w.x+w.width)*1000]),right];
    for(const x of [...new Set([...cuts,corner])])el('line',{x1:X(x),y1:-12,x2:X(x),y2:top,...guide});
    for(let i=0;i<cuts.length-1;i++){
      let a=cuts[i],b=cuts[i+1];
      if(a===Math.round((config.windows[2].x+config.windows[2].width)*1000))b=corner;
      else if(b-a<150)continue;
      dim(a,b,22,cm((b-a)/1000),35);
    }
    const g5=config.windows.at(-1),cx=X(corner),gx=X(g5.x*1000);
    el('line',{x1:(cx+gx)/2,y1:22,x2:cx-12,y2:53,...guide});
    el('text',{x:cx-15,y:56,'text-anchor':'end','font-size':10,fill:ink},cm(layoutCornerGap(config)));
    for(const [x,rightSide] of [[config.windows[0].x*1000-125,false],[(g5.x+g5.width)*1000+125,true]]){
      const tx=X(x)+(rightSide?15:-4),cy=Y(clearHeight/2);
      el('line',{x1:X(x),y1:Y(0),x2:X(x),y2:Y(clearHeight),...arrow});
      el('text',{x:tx,y:cy,'text-anchor':'middle','font-size':12,fill:ink,transform:'rotate(-90 '+tx+' '+cy+')'},cm(windowHeight/1000));
    }
  }
  if(mode==='room'){
    const ink='#10099f', frameTop=W(gap), floor=W(wallHeight);
    const arrow={stroke:ink,'stroke-width':1,'marker-start':'url(#measure-arrow)','marker-end':'url(#measure-arrow)'};
    const guide={stroke:'#8050b5','stroke-width':0.8,'stroke-dasharray':'2 3'};
    const text=(x,y,value,anchor='middle')=>el('text',{x,y,'text-anchor':anchor,'font-size':11,fill:ink},value);
    for(const w of config.windows){
      const edges=graph.edges.filter(e=>e.window===w.name);
      const widths=w.name==='G8 left'||w.name==='G5';
      const heights=w.name==='G8 middle'||w.name==='G5';
      const mullions=w.name==='G8 right'||w.name==='G5';
      if(widths||mullions){
        for(const e of edges.filter(e=>e.from.y===0&&e.to.y===0&&
          ((widths&&e.kind==='outer rail')||(mullions&&e.kind==='mullion-wrap')))){
          const wrap=e.kind==='mullion-wrap', y=wrap?49:26;
          const x1=X(e.from.x),x2=X(e.to.x);
          for(const x of [x1,x2])el('line',{x1:x,y1:y,x2:x,y2:frameTop,...guide});
          el('line',{x1,y1:y,x2,y2:y,...arrow});
          text((x1+x2)/2,y-5,wrap?Math.round(e.length*100)+' cm':cm(e.length));
        }
      }
      if(mullions){
        const right=w.name==='G5',jambX=Math.round((w.x+(right?w.width:0))*1000);
        const x=X(jambX)+(right?-12:12);
        for(const e of edges.filter(e=>e.kind==='sash-rail-wrap'&&e.from.x===jambX&&e.to.x===jambX)){
          const y1=Y(vertexY.get(e.from.id)??e.from.y),y2=Y(vertexY.get(e.to.id)??e.to.y);
          el('line',{x1:x,y1,x2:x,y2,...arrow});
          text(x+(right?-5:5),(y1+y2)/2+4,Math.round(e.length*100)+' cm',right?'end':'start');
        }
      }
      if(heights){
        const right=w.name==='G5',x=right?X((w.x+w.width)*1000)+14:X(w.x*1000)-14;
        const jambX=Math.round((w.x+(right?w.width:0))*1000);
        const spans=edges.filter(e=>e.kind==='outer jamb'&&e.from.x===jambX&&e.to.x===jambX);
        for(const e of spans){
          const y1=Y(vertexY.get(e.from.id)??e.from.y),y2=Y(vertexY.get(e.to.id)??e.to.y);
          for(const y of [y1,y2])el('line',{x1:X(jambX),y1:y,x2:x,y2:y,...guide});
          el('line',{x1:x,y1,x2:x,y2,...arrow});
          text(x+(right?5:-5),(y1+y2)/2+4,cm(e.length),right?'start':'end');
        }
      }
    }
  }
  if(mode==='decision'){
    const w=first,mid=(w.x+w.width/2)*1000;
    const edges=graph.edges.filter(e=>e.window===w.name&&e.set===1&&e.from.x===e.to.x);
    const chosen=[false,true].map(right=>edges.filter(e=>(e.from.x>mid)===right).sort((a,b)=>Math.min(a.from.y,a.to.y)-Math.min(b.from.y,b.to.y))[0]);
    for(const [used,e] of chosen.entries())if(e){
      const color=used?'#10099f':'#8c8d9a';
      const from=panePoint(e.from,w),to=panePoint(e.to,w);
      el('line',{x1:from.x,y1:from.y,x2:to.x,y2:to.y,stroke:color,'stroke-width':3,...(used?{}:{'stroke-dasharray':'5 4'})});
      el('text',{x:from.x+(used?-7:7),y:(from.y+to.y)/2,'text-anchor':used?'end':'start',fill:color,'font-family':'Cambria Math, Georgia, serif','font-size':10},'('+e.i+', '+e.j+') = '+used);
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
      if(color){
        const project=v=>{const w=config.windows.find(w=>w.name===v.window);return w?panePoint(v,w):{x:X(v.x),y:Y(v.y)};};
        const from=project(e.from),to=project(e.to);
        el('line',{x1:from.x,y1:from.y,x2:to.x,y2:to.y,stroke:color,'stroke-width':2.5,...(dash?{'stroke-dasharray':'3 3'}:{})});
      }
    }
  }
  if(mode==='routes'&&Array.isArray(annotations.routes))for(const route of annotations.routes){
    const points=route.vertices.map(id=>graph.vertices.find(v=>v.id===id)).filter(Boolean).map(displayPoint);
    if(points.length>1)el('polyline',{points:points.map(p=>X(p.x)+','+Y(p.y)).join(' '),fill:'none',stroke:route.color??'#10099f','stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'});
  }
  const items=mode==='connections'?[[palette[0],'Socket connection'],['#87909b','Window connection'],[gray,'Physical frame']]:mode==='priorities'?[[palette[0],{sub:'0',text:'Connections'}],[palette[1],{sub:'1',text:'Outer frame'}],[palette[2],{sub:'2',text:'Moving sash'}],[palette[3],{sub:'3',text:'Fixed internal'}],[palette.preferred,{sub:'3',sup:'′',text:'Preferred'}]]:[];
  items.forEach(([c,t],i)=>{const x=35+i*(1000/items.length);el('line',{x1:x,y1:height-18,x2:x+18,y2:height-18,stroke:c,'stroke-width':3});if(typeof t==='object'){out.push(renderMathLabel({x:x+24,y:height-14,base:'J',sub:t.sub,sup:t.sup??'',size:13,anchor:'start'}));el('text',{x:x+48,y:height-14,fill:'#354052','font-size':13},esc(t.text));}else el('text',{x:x+24,y:height-14,fill:'#354052','font-size':13},esc(t));});
  const title={vertices:'Numbered network vertices',measurements:'Measured window and cable path',connections:'Window and socket connections',priorities:'Lighting priorities',routes:'Lighting routes'}[mode]??'Window geometry';
  const viewBox=mode==='exterior'?'0 -26 1070 '+(height+26):'0 0 1070 '+height;
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+title+'" viewBox="'+viewBox+'" font-family="system-ui,sans-serif"><defs>'+( ['connections','priorities'].includes(mode)?'<marker id="socket-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="'+palette[0]+'"/></marker>':'' )+'<marker id="measure-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="'+palette[0]+'"/></marker></defs>'+out.join('')+'</svg>\n';
}

function renderSymmetryFigure(layout) {
  const parts=[];
  const add=(tag,attrs,body='')=>parts.push('<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+esc(v)+'"').join(' ')+'>'+body+'</'+tag+'>');
  const text=(x,y,t,attrs={})=>add('text',{x,y,'text-anchor':'middle',fill:'#354052','font-size':13,...attrs},esc(t));
  const line=(x1,y1,x2,y2,attrs)=>add('line',{x1,y1,x2,y2,...attrs});
  const draw=(type,cx,y,scale,lighting='both')=>{
    const shape=layout.types[type],w=shape.width*scale,h=shape.height*scale,x=cx-w/2;
    const wood='#b9c0c9',light='#158f83',offset=layout.lightOffset*scale;
    add('rect',{x,y,width:w,height:h,fill:'#f8fafc',stroke:wood,'stroke-width':5*scale});
    const posts=shape.posts.map(f=>x+w*f);
    for(const px of posts)line(px,y,px,y+h,{stroke:wood,'stroke-width':5*scale});
    if(shape.rail)line(x,y+h*shape.rail,x+w,y+h*shape.rail,{stroke:wood,'stroke-width':5*scale});
    const sides=type==='A'?(lighting==='left'?[-1]:lighting==='right'?[1]:[-1,1]):lighting==='inner'?[1,-1]:[-1,1];
    posts.forEach((px,i)=>{
      const directions=type==='A'?sides:[sides[i]];
      for(const d of directions)line(px+d*offset,y+4*scale,px+d*offset,y+h-4*scale,{stroke:light,'stroke-width':2.3*scale,'stroke-linecap':'round'});
    });
    text(cx,y+h+17,type);
  };
  const axis=(x,top,bottom)=>line(x,top,x,bottom,{stroke:'#b52873','stroke-width':1.5,'stroke-dasharray':'4 4'});
  const heading=(x,t)=>text(x,24,t,{'font-size':16,'font-weight':700,fill:'#10099f'});
  heading(200,'(a) Local reflection');
  heading(600,'(b) Reflection across a wall');
  heading(1000,'(c) Same-type consistency');
  draw('A',76,53,.85);axis(76,40,169);
  draw('B',194,59,.78,'inner');axis(194,43,136);
  draw('B',322,59,.78,'outer');axis(322,43,136);
  text(194,158,'Inner sides');text(322,158,'Outer sides');
  text(200,199,'Pink dashed line: reflection axis',{fill:'#a51d64'});
  draw('A',482,52,.85,'left');draw('A',600,52,.85,'both');draw('A',718,52,.85,'right');
  axis(600,39,177);text(600,199,'Wall reflection axis',{fill:'#a51d64'});
  draw('A',850,52,.76,'left');draw('B',940,62,.65,'inner');
  draw('A',1050,52,.76,'left');draw('B',1140,62,.65,'inner');
  line(995,43,995,175,{stroke:'#87909b','stroke-width':1.5,'stroke-dasharray':'2 4'});
  text(900,199,'Wall 1');text(1095,199,'Wall 2');
  for(const x of [400,800])line(x,10,x,218,{stroke:'#d8d8e3','stroke-width':1});
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Local reflection, wall reflection and same-type lighting consistency" viewBox="0 0 1200 230" font-family="system-ui,sans-serif">'+parts.join('')+'</svg>\n';
}
