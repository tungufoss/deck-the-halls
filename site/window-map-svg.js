/* SVG backend for drawMap: the same drawing commands as the canvas views.
 * Minimal mode intentionally emits only geometry, paths and socket dots. */
function renderWindowMapSVG(scenario, width=760, options={}) {
  const parts=[];
  let path=[], dash=[], arc=null;
  const style=(g,fill,stroke)=>' fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+(g.lineWidth||1)+'" stroke-linecap="'+(g.lineCap||'butt')+'" stroke-linejoin="'+(g.lineJoin||'round')+'"'+(dash.length?' stroke-dasharray="'+dash.join(' ')+'"':'')+' opacity="'+(g.globalAlpha??1)+'"';
  const n=v=>Number(v.toFixed(3));
  const g={
    scale(){}, setLineDash(v){dash=v;},
    beginPath(){path=[];arc=null;},
    moveTo(x,y){path.push('M'+n(x)+' '+n(y));},
    lineTo(x,y){path.push('L'+n(x)+' '+n(y));},
    closePath(){path.push('Z');},
    arc(x,y,r){arc=[n(x),n(y),n(r)];},
    fillRect(x,y,w,h){parts.push('<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'" fill="'+this.fillStyle+'"/>');},
    strokeRect(x,y,w,h){parts.push('<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'"'+style(this,'none',this.strokeStyle)+'/>');},
    fill(){if(arc)parts.push('<circle cx="'+arc[0]+'" cy="'+arc[1]+'" r="'+arc[2]+'"'+style(this,this.fillStyle,'none')+'/>');else if(path.length)parts.push('<path d="'+path.join(' ')+'"'+style(this,this.fillStyle,'none')+'/>');},
    stroke(){if(arc)parts.push('<circle cx="'+arc[0]+'" cy="'+arc[1]+'" r="'+arc[2]+'"'+style(this,'none',this.strokeStyle)+'/>');else if(path.length)parts.push('<path d="'+path.join(' ')+'"'+style(this,'none',this.strokeStyle)+'/>');}
  };
  const target={clientWidth:width,style:{},get clientHeight(){return parseFloat(this.style.height)||1;},getContext(){return g;}};
  drawMap(target,scenario,{minimal:true,...options});
  return {viewBox:'0 0 '+width+' '+target.clientHeight,body:parts.join('')};
}
