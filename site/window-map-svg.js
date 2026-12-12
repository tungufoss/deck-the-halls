/* SVG backend for drawMap: the same drawing commands as the canvas views.
 * Minimal mode keeps the map uncluttered; room annotations are opt-in. */
function renderWindowMapSVG(scenario, width=760, options={}) {
  const parts=[];
  let path=[], dash=[], arc=null;
  let textTransform='';
  const transformStack=[];
  const style=(g,fill,stroke)=>' fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+(g.lineWidth||1)+'" stroke-linecap="'+(g.lineCap||'butt')+'" stroke-linejoin="'+(g.lineJoin||'round')+'"'+(dash.length?' stroke-dasharray="'+dash.join(' ')+'"':'')+' opacity="'+(g.globalAlpha??1)+'"';
  const n=v=>Number(v.toFixed(3));
  const g={
    scale(){}, setLineDash(v){dash=v;},
    save(){transformStack.push(textTransform);},
    restore(){textTransform=transformStack.pop()||'';},
    translate(x,y){textTransform+=(textTransform?' ':'')+'translate('+n(x)+' '+n(y)+')';},
    rotate(radians){textTransform+=(textTransform?' ':'')+'rotate('+n(radians*180/Math.PI)+')';},
    beginPath(){path=[];arc=null;},
    moveTo(x,y){path.push('M'+n(x)+' '+n(y));},
    lineTo(x,y){path.push('L'+n(x)+' '+n(y));},
    closePath(){path.push('Z');},
    arc(x,y,r){arc=[n(x),n(y),n(r)];},
    fillText(text,x,y){
      const safe=String(text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      const size=Number((this.font||'').match(/([\d.]+)px/)?.[1]||12);
      const anchor=this.textAlign==='left'?'start':this.textAlign==='right'?'end':'middle';
      parts.push('<text x="'+n(x)+'" y="'+n(y)+'"'+(textTransform?' transform="'+textTransform+'"':'')+' fill="'+this.fillStyle+'" font-family="system-ui,sans-serif" font-size="'+size+'" font-weight="650" text-anchor="'+anchor+'">'+safe+'</text>');
    },
    fillRect(x,y,w,h){parts.push('<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'" fill="'+this.fillStyle+'"/>');},
    strokeRect(x,y,w,h){parts.push('<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'"'+style(this,'none',this.strokeStyle)+'/>');},
    fill(){if(arc)parts.push('<circle cx="'+arc[0]+'" cy="'+arc[1]+'" r="'+arc[2]+'"'+style(this,this.fillStyle,'none')+'/>');else if(path.length)parts.push('<path d="'+path.join(' ')+'"'+style(this,this.fillStyle,'none')+'/>');},
    stroke(){if(arc)parts.push('<circle cx="'+arc[0]+'" cy="'+arc[1]+'" r="'+arc[2]+'"'+style(this,'none',this.strokeStyle)+'/>');else if(path.length)parts.push('<path d="'+path.join(' ')+'"'+style(this,'none',this.strokeStyle)+'/>');}
  };
  const target={clientWidth:width,style:{},get clientHeight(){return parseFloat(this.style.height)||1;},getContext(){return g;}};
  drawMap(target,scenario,{minimal:true,...options});
  return {viewBox:'0 0 '+width+' '+target.clientHeight,body:parts.join('')};
}
