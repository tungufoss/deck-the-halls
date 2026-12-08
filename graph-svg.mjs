// Draw the numbered physical vertices on the measured window
// schematic. The neutral window members are context, not additional edges.
export function graphSvg(graph,windows,config){
  const width=1100, padding=30, top=28;
  const nodes=graph.vertices, minY=Math.min(...nodes.map(v=>v.y)), maxY=Math.max(...nodes.map(v=>v.y));
  const minX=Math.min(...nodes.map(v=>v.x));
  const maxX=Math.max(...nodes.map(v=>v.x));
  const scale=(width-2*padding)/(maxX-minX);
  const X=x=>padding+(x-minX)*scale;
  const spans=config.verticalRun?.spans;
  const gap=spans?.length===3?(config.verticalRun.straight-spans.reduce((a,b)=>a+b,0))*500:0;
  const levels=gap>0?[spans[0]*1000,(config.verticalRun.straight-spans[2])*1000-gap]:[];
  // Enlarge the rail thickness visually so the paired vertices and labels
  // have breathing room. Physical graph distances are not affected.
  const Y=y=>top+y*scale+levels.reduce((n,l)=>n+Math.max(0,Math.min(1,(y-l)/gap))*Math.max(0,18-gap*scale),0);
  const height=Math.ceil(Y(Math.max(...windows.map(w=>w.height))*1000)+30);
  const elements=[];
  const el=(tag,attrs,value)=>{
    elements.push('<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'>'+ (value??'')+'</'+tag+'>');
  };
  const rect=(l,t,r,b,attrs)=>el('rect',{x:X(l),y:Y(t),width:(r-l)*scale,height:Y(b)-Y(t),...attrs});
  for(const f of windows) {
    const l=f.x*1000,r=l+f.width*1000,b=f.height*1000;
    rect(l,0,r,b,{fill:'#fff',stroke:'#8c8d9a','stroke-width':1.5});
    const half=(f.postWidth??config.postWidth)*500;
    for(const post of f.post!=null?[f.post]:f.optionalPosts??[]){
      const center=l+post*1000;
      rect(center-half,0,center+half,b,{fill:'#ccd1dc'});
    }
    const opening=config.opening;
    if(opening){
      const right=(f.openingSide??opening.side)==='right';
      const a=right?r-opening.width*1000:l, z=right?r:l+opening.width*1000;
      const spans=config.verticalRun?.spans?.map(v=>v*1000);
      const railGap=spans?.length===3?(config.verticalRun.straight*1000-spans.reduce((s,v)=>s+v,0))/2:NaN;
      const measured=Number.isFinite(railGap)&&railGap>=0&&Math.abs(b-config.verticalRun.straight*1000)<1;
      const railHalf=measured?railGap/2:half;
      const upper=measured?spans[0]+railHalf:opening.top*1000;
      const lower=measured?upper+railGap+spans[1]:upper+opening.height*1000;
      for(const rail of [upper,lower])rect(a,rail-railHalf,z,rail+railHalf,{fill:'#ccd1dc'});
      const inset=3/scale;
      rect(a+inset,upper+railHalf+inset,z-inset,lower-railHalf-inset,{fill:'none',stroke:'#858a99','stroke-width':1});
    }
  }
  const number=(node,x,y,anchor='middle')=>el('text',{x,y,'text-anchor':anchor,fill:'#10099f','font-size':11,'font-weight':650,stroke:'#f5f5f5','stroke-width':2.5,'paint-order':'stroke'},node.id);
  // Closely spaced vertices alternate labels above and below the rail,
  // without moving the vertices or introducing leader lines.
  for(const [level,sign] of [[minY,-1],[maxY,1]]){
    const last=[];
    for(const node of nodes.filter(v=>v.y===level).sort((a,b)=>a.x-b.x)){
      const px=X(node.x),py=Y(node.y);
      let tier=last.findIndex(x=>px-x>=17);
      if(tier<0)tier=last.length;
      last[tier]=px;
      const outward=tier%2===0?sign:-sign;
      const dy=9+Math.floor(tier/2)*13;
      number(node,px,py+outward*dy+(outward>0?4:0));
    }
  }
  for(const node of nodes.filter(v=>v.y!==minY&&v.y!==maxY)){
    const window=windows.find(w=>w.name===node.window);
    const left=node.x<(window.x+window.width/2)*1000;
    const outer=node.x===Math.round(window.x*1000)||node.x===Math.round((window.x+window.width)*1000);
    const onLeft=outer?!left:left;
    number(node,X(node.x)+(onLeft?-6:6),Y(node.y)+4,onLeft?'end':'start');
  }
  for(const node of nodes)el('circle',{cx:X(node.x),cy:Y(node.y),r:2.5,fill:'#10099f'});
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Numbered physical junctions on the measured interior window schematic" viewBox="0 0 '+width+' '+height+'" font-family="system-ui,sans-serif">'+elements.join('')+'</svg>\n';
}
