// Draw a vector schematic directly from the solver's graph.
export function graphSvg(graph,windows){
  const width=600, padding=24, top=47;
  const nodes=graph.vertices, minX=Math.min(...nodes.map(v=>v.x)), maxX=Math.max(...nodes.map(v=>v.x));
  const minY=Math.min(...nodes.map(v=>v.y)), maxY=Math.max(...nodes.map(v=>v.y));
  const scale=(width-2*padding)/(maxX-minX);
  const X=v=>padding+(v.x-minX)*scale, Y=v=>top+(v.y-minY)*scale;
  const bottom=top+(maxY-minY)*scale;
  const height=Math.ceil(bottom+49);
  const elements=[];
  const el=(tag,attrs,value)=>{
    elements.push('<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'>'+ (value??'')+'</'+tag+'>');
  };
  const byId=new Map(nodes.map(v=>[v.id,v]));
  for(const edge of graph.edges){
    const pts=[byId.get(edge.i),...edge.via,byId.get(edge.j)];
    el('polyline',{points:pts.map(v=>X(v)+','+Y(v)).join(' '),fill:'none',stroke:'#a0a2ad','stroke-width':'1.3',
      'stroke-dasharray':['crossing','wall'].includes(edge.kind)?'3 2':'none'});
  }
  for(const node of nodes)el('circle',{cx:X(node),cy:Y(node),r:2.1,fill:'#10099f'});
  for(const [level,sign] of [[minY,-1],[maxY,1]]){
    const tiers=[];
    for(const node of nodes.filter(v=>v.y===level).sort((a,b)=>a.x-b.x)){
      const px=X(node), py=Y(node);
      let tier=tiers.findIndex(last=>px-last>=19);
      if(tier<0)tier=tiers.length;
      tiers[tier]=px;
      const dy=11+12*tier, textY=py+sign*dy;
      el('line',{x1:px,y1:py+sign*3,x2:px,y2:textY+(sign<0?2:-8),stroke:'#b0b2bd','stroke-width':'.8'});
      el('text',{x:px,y:textY,'text-anchor':'middle',fill:'#10099f','font-size':'10','font-weight':'600',stroke:'#f5f5f5','stroke-width':'2.2','paint-order':'stroke'},node.id);
    }
  }
  for(const node of nodes.filter(v=>v.y!==minY&&v.y!==maxY)){
    const window=windows.find(w=>w.name===node.window);
    const left=node.x<(window.x+window.width/2)*1000;
    el('text',{x:X(node)+(left?-6:6),y:Y(node)+3,'text-anchor':left?'end':'start',fill:'#10099f','font-size':'10','font-weight':'600',stroke:'#f5f5f5','stroke-width':'2.2','paint-order':'stroke'},node.id);
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Indexed routing graph" viewBox="0 0 '+width+' '+height+'" font-family="system-ui,sans-serif">'+elements.join('')+'</svg>\n';
}
