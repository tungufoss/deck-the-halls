'use strict';
const scenariosForReport=[['a','Original assumption',plan.assumption],...plan.scenarios.map((item,i)=>[String.fromCharCode(98+i),dotsInstallationLabel(item.sets),item]),['d','Dots + Curtain',plan.hybrid]];
const setText=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
const metres=v=>Number(v.toFixed(3)).toLocaleString('en',{minimumFractionDigits:2,maximumFractionDigits:3});
const socket=socketId;
const totalLED=(item,m)=>item.routes.reduce((sum,r)=>sum+r.length+r.spare,0)+m.curtainLED;
const actual=plan.scenarios.find(s=>s.sets===plan.defaultSets);
setText('abstract-led',Number(totalLED(actual,frameCoverage(plan,actual)).toFixed(3)).toLocaleString('en'));
setText('abstract-coverage',metres(frameCoverage(plan,actual).covered));
setText('theoretical-max',metres(frameCoverage(plan,null).maximum)+' m');
setText('post-projection',plan.postProjection*100);
setText('post-wrap',plan.postWidth*100);
const leds=Math.round(plan.dotsSpecs.lightedLength/plan.dotsSpecs.ledSpacing);
setText('original-hardware-label',leds+' LEDs · '+plan.originalStrand.length+' m');
setText('actual-hardware-label',leds/2+' LEDs');
setText('actual-hardware-label-2',leds/2+' LEDs');
const room=document.getElementById('room-map');
const drawRoom=()=>drawMap(room,null,{dimensions:true,report:true});
new ResizeObserver(drawRoom).observe(room);drawRoom();
function row(id, cells){
  const tr=document.createElement('tr');
  cells.forEach((value,i)=>{const cell=document.createElement(i?'td':'th');if(!i)cell.scope='row';cell.textContent=value;tr.append(cell);});
  document.getElementById(id).append(tr);
}
for(const [letter,name,item] of scenariosForReport){
  const m=frameCoverage(plan,item);
  const figure=document.createElement('figure');figure.className='report-figure scenario-figure';figure.id=item.originalAssumption?'original':item.curtain?'hybrid':String(item.sets);
  const title=document.createElement('strong');title.textContent='('+letter+') '+name;figure.append(title);
  const map=document.createElement('canvas');map.setAttribute('role','img');map.setAttribute('aria-label',name+': '+metres(m.covered)+' metres covered, '+metres(m.dark)+' metres dark and '+metres(m.multiple)+' metres multiply lit');figure.append(map);
  const legend=document.createElement('div');legend.className='strand-legend';
  item.routes.forEach((route,i)=>{
    const span=document.createElement('span'), line=document.createElement('i'), label=document.createElement('span');
    line.style.setProperty('--route',colors[i]);renderStrandId(label,route.id);
    span.append(line,label,document.createTextNode(' → '+socket(item.controllers[route.owner].source)));legend.append(span);
  });
  if(item.curtain){const span=document.createElement('span'),line=document.createElement('i');line.style.setProperty('--route','#16776b');span.append(line,'C → '+socket(item.curtain.source));legend.append(span);}
  figure.append(legend);
  const caption=document.createElement('figcaption');caption.textContent=metres(m.covered)+' m covered · '+metres(m.dark)+' m dark · '+metres(m.multiple)+' m multiply lit'+(item.curtain?' · Curtain drops: '+metres(m.curtainLED)+' m (separate)':'');figure.append(caption);
  document.getElementById('scenario-figures').append(figure);
  const draw=()=>drawMap(map,item,{report:true});new ResizeObserver(draw).observe(map);draw();
  row('light-allocation',[name,...[m.dark,m.single,m.multiple,m.covered].map(metres)]);
  row('led-allocation',[name,...[totalLED(item,m),m.excess,m.offFrame,m.spare,m.curtainLED].map(metres)]);
  const b=item.benchmark;row('solve-results',[name,b.columns?.toLocaleString('en')??'Path search',b.rows??'—',b.seconds.toFixed(2)+' s',b.finalGap.toFixed(2)+'% · '+b.status]);
}
if(new URLSearchParams(location.search).get('embed')==='true')document.body.classList.add('embed');
if(window.parent!==window){let height=0;new ResizeObserver(()=>{const n=Math.ceil(document.documentElement.scrollHeight);if(n!==height){height=n;window.parent.postMessage({type:'twinkly:resize',height:n},'*');}}).observe(document.documentElement);}
