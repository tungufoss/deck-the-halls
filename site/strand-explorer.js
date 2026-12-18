// Two 50 by 100 cm windows, 20 cm apart. Socket 0 is offset (10, 25) cm from vertex 8.
(() => {
  const root=document.getElementById('strand-explorer');
  if(!root)return;
  const diagram=root.querySelector('#strand-diagram'), details=root.querySelector('#strand-details');
  const matrix=root.querySelector('#strand-matrix'), all=root.querySelector('[data-strand-all]');
  const points={0:[204,172],1:[48,22],2:[48,142],3:[108,22],4:[108,142],5:[132,22],6:[132,142],7:[192,22],8:[192,142]};
  const edges=[[1,2],[1,3],[2,4],[3,4],[5,6],[5,7],[6,8],[7,8],[6,3],[5,4],[3,5]];
  const route=[[8,7],[7,5],[5,3],[3,1],[1,2],[2,4],[4,3],[3,5],[5,6],[6,8],[8,7]];
  const key=(i,j)=>i+','+j;
  const uniqueRoute=[...new Map(route.map(([i,j])=>[key(i,j),[i,j]])).values()];
  const math=t=>'<span class="math inline">\\('+t+'\\)</span>';
  const arcs=new Map(), base=new Set([...route.map(([i,j])=>key(i,j)),'0,8']);
  for(const [i,j] of edges){
    arcs.set(key(i,j),{i,j,f:0,p:0,n:0,t:0});
    arcs.set(key(j,i),{i:j,j:i,f:0,p:0,n:0,t:0});
  }

  arcs.set('4,6',{i:4,j:6,f:0,p:0,n:0,t:0});
  arcs.set('6,4',{i:6,j:4,f:0,p:0,n:0,t:0});

  arcs.set('0,8',{i:0,j:8,lead:true,f:0,p:0,n:0,t:0});
  route.forEach(([i,j],index)=>{
    const a=arcs.get(key(i,j));
    if(index===0){a.f=1;a.p=60;}
    else if(index===route.length-1)a.t=1;
    else a.n++;
  });
  let selected=null;
  const segment=(a,b)=>'M'+a[0]+' '+a[1]+' L'+b[0]+' '+b[1];
  function parallel(a,b,offset=7){
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    const x=-dy/len*offset,y=dx/len*offset;
    return 'M'+a[0]+' '+a[1]+' L'+(a[0]+x)+' '+(a[1]+y)+' L'+(b[0]+x)+' '+(b[1]+y)+' L'+b[0]+' '+b[1];
  }
  function draw(){
    const hue=step=>265-265*step/route.length;
    const tone=step=>'hsl('+hue(step)+' 78% 43%)';
    const gradients=route.map(([i,j],step)=>{
      const a=points[i],b=points[j];
      return '<linearGradient id="route-gradient-'+step+'" gradientUnits="userSpaceOnUse" x1="'+a[0]+'" y1="'+a[1]+'" x2="'+b[0]+'" y2="'+b[1]+'"><stop offset="0%" stop-color="'+tone(step)+'"/><stop offset="100%" stop-color="'+tone(step+1)+'"/></linearGradient>'+
      '<marker id="route-arrow-'+step+'" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="'+tone(step+1)+'"/></marker>';
    }).join('');
    const group=(i,j,d,dashed=false,step=null)=>{
      const colour=step===null?'#737b87':'url(#route-gradient-'+step+')';
      const marker=step===null?'grey':'route-arrow-'+step;
      const markerId=step===null?'strand-'+marker:marker;
      return '<g class="strand-arc" data-arc="'+key(i,j)+'" role="button" tabindex="0" aria-label="Arc '+i+' to '+j+'" aria-pressed="'+(selected===key(i,j))+'">'+
      '<path d="'+d+'" fill="none" class="strand-stroke" stroke="'+colour+'" stroke-width="3" '+(dashed?'stroke-dasharray="5 4" ':'')+'marker-end="url(#'+markerId+')"/>'+
      '<path d="'+d+'" fill="none" class="strand-hit" stroke="transparent" stroke-width="13"/></g>';
    };
    const shown=(i,j)=>!selected||selected===key(i,j);
    let strokes='';
    const seen=new Set();
    route.forEach(([i,j],step)=>{
      const edge=[i,j].sort((a,b)=>a-b).join(',');
      const repeated=seen.has(edge);
      seen.add(edge);
      if(!shown(i,j))return;
      const a=points[i],b=points[j];
      if(step===0){
        const fraction=arcs.get(key(i,j)).p/100;
        const start=[b[0]+(a[0]-b[0])*fraction,b[1]+(a[1]-b[1])*fraction];
        strokes+=group(i,j,segment(a,start),true,step)+group(i,j,segment(start,b),false,step);
      }else{
        strokes+=group(i,j,repeated?parallel(a,b,9):segment(a,b),false,step);
      }
    });
    if(shown(0,8))strokes+=group(0,8,segment(points[0],points[8]),true);
    if(selected&&!base.has(selected)){
      const a=arcs.get(selected);
      if(a)strokes+=group(a.i,a.j,segment(points[a.i],points[a.j]));
    }
    const vertices=Object.entries(points).map(([id,[x,y]])=>{
      const dy=[1,3,5,7].includes(+id)?-8:15;
      return '<circle cx="'+x+'" cy="'+y+'" r="3" fill="#354052"/><text x="'+(id==='0'?x+8:x)+'" y="'+(y+(id==='0'?4:dy))+'" text-anchor="'+(id==='0'?'start':'middle')+'" font-size="12" fill="#354052">'+id+'</text>';
    }).join('');
    diagram.innerHTML='<svg viewBox="0 0 270 200" role="group" aria-label="Two 50 by 100 cm windows, 20 cm apart, and socket 0" font-family="system-ui,sans-serif"><defs>'+
      [['teal','var(--lime, #2dd2c0)'],['grey','#737b87']].map(([id,c])=>'<marker id="strand-'+id+'" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="'+c+'"/></marker>').join('')+
      gradients+'</defs><g fill="#f8fafc" stroke="#b9c0c9" stroke-width="2"><rect x="48" y="22" width="60" height="120"/><rect x="132" y="22" width="60" height="120"/></g>'+
      '<g font-size="11" fill="#354052" text-anchor="middle"><text x="78" y="10">50 cm</text><text x="162" y="10">50 cm</text><text x="22" y="85">100 cm</text><text x="120" y="184">20 cm gap</text><text x="237" y="154">≤ 100 cm</text></g>'+
      strokes+vertices+'</svg>';
  }
  let pending=Promise.resolve();
  function typeset(el){
    const mj=window.MathJax;
    if(mj?.typesetPromise)pending=pending.then(()=>mj.startup?.promise).then(()=>mj.typesetPromise([el])).catch(()=>{});
  }
  function update(){
    all.setAttribute('aria-pressed',String(!selected));
    for(const b of matrix.querySelectorAll('button[data-arc]'))b.setAttribute('aria-pressed',String(b.dataset.arc===selected));
    window.MathJax?.typesetClear?.([details]);
    const a=selected?arcs.get(selected):null;
    const items=a?[a]:[arcs.get('0,8'),...uniqueRoute.map(([i,j])=>arcs.get(key(i,j)))];
    const rows=items.map(v=>'<tr><th scope="row">'+math('a_{'+v.i+v.j+'}')+'</th><td>'+v.f+'</td><td>'+v.p+'</td><td>'+v.n+'</td><td>'+v.t+'</td></tr>').join('');
    details.innerHTML='<div class="strand-details-layout"><div class="strand-values"><p><strong>'+(a?math('a_{'+a.i+a.j+'}'):'Route overview')+'</strong> · '+math('k=1,\\ b=1')+'</p>'+
      '<table class="strand-metrics" aria-label="Strand variables"><thead><tr><th>Arc</th><th>'+math('f_{a,kb}')+'</th><th>'+math('p_{a,kb}')+'</th><th>'+math('n_{a,kb}')+'</th><th>'+math('t_{a,kb}')+'</th></tr></thead><tbody>'+rows+'</tbody></table></div><div class="strand-narrative">'+
      (a?(a.lead?'<p>Clear socket lead. All lighting variables are zero.</p>':a.f?'<p>The first pass uses 60 cm of the 100 cm edge from 8 to 7.'+(a.t?' The final pass also traverses this edge in full.':'')+'</p>':a.t?'<p>Final LED leg, traversed in full.</p>':a.n?'<p>Complete intermediate traversals of this arc: '+a.n+'.</p>':'<p>This direction is unused.</p>'):
      '<p>Clear lead '+math('0\\to8')+'. First LED leg '+math('8\\to7')+' uses 60 cm.</p>'+
      '<p>Full intermediate traversals</p><div class="strand-route-lines"><div>'+math('7\\to5\\to3\\to1\\to2\\to4')+'</div><div>'+math('4\\to3\\to5\\to6\\to8')+'</div></div>'+
      '<p>Final full leg '+math('8\\to7')+'. Total 700 cm of LEDs.</p>'+
      '<p>'+math('f')+' marks the first leg, '+math('p')+' gives its length, '+math('n')+' counts full intermediate traversals, and '+math('t')+' marks the final leg. Edge '+math('\\{7,8\\}')+' is used at the start and end.</p>')+'</div></div>';     typeset(details);draw();
  }
  let rows='';
  for(let i=0;i<=8;i++){
    rows+='<tr><th scope="row">'+i+'</th>';
    for(let j=0;j<=8;j++){
      const id=key(i,j);
      rows+=arcs.has(id)?'<td><button type="button" class="'+(base.has(id)?'in-base':'')+'" data-arc="'+id+'" aria-label="Arc '+i+' to '+j+'" aria-pressed="false">'+math('a_{'+i+j+'}')+'</button></td>':'<td class="no-arc" aria-label="No arc">×</td>';
    }
    rows+='</tr>';
  }
  matrix.innerHTML='<p class="strand-matrix-label">Arc matrix</p><table class="strand-matrix" aria-label="Arc matrix, from row to column"><thead><tr><th scope="col">From / to</th>'+
    Array.from({length:9},(_,i)=>'<th scope="col">'+i+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>';
  function choose(id){selected=selected===id?null:id;update();}
  all.addEventListener('click',()=>{selected=null;update();});
  matrix.addEventListener('click',e=>{const b=e.target.closest('button[data-arc]');if(b)choose(b.dataset.arc);});
  diagram.addEventListener('click',e=>{const g=e.target.closest('[data-arc]');if(g){const id=g.dataset.arc;choose(id);diagram.querySelector('[data-arc="'+id+'"]')?.focus();}});
  diagram.addEventListener('keydown',e=>{const g=e.target.closest('[data-arc]');if(g&&(e.key==='Enter'||e.key===' ')){e.preventDefault();const id=g.dataset.arc;choose(id);diagram.querySelector('[data-arc="'+id+'"]')?.focus();}});
  update();typeset(matrix);
  window.addEventListener('load',()=>{typeset(matrix);typeset(details);},{once:true});
})();