'use strict';
const plan = window.twinklyPlan;
const colors = ['#36e6f8', '#aff765', '#ff70d7', '#ffc76a'];
const canvas = document.getElementById('map');
const filters = document.getElementById('filters');
const routeList = document.getElementById('routes');
let active = null, activeStep = null;
const format = (value) => Number(value.toFixed(3)).toLocaleString('en', {maximumFractionDigits:3}) + ' m';
const plain = (p) => p.name || 'the wall corner';

function select(route, step = null) {
  active = route;
  activeStep = step;
  filters.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === (route?.id || 'all'))));
  routeList.querySelectorAll('.step').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === route?.id && Number(b.dataset.step) === step)));
  draw();
}

for (const route of [null, ...plan.routes]) {
  const button = document.createElement('button');
  button.dataset.id = route?.id || 'all';
  button.textContent = route?.id || 'All';
  if (route) {
    button.style.setProperty('--route', colors[plan.routes.indexOf(route)]);
    button.setAttribute('aria-label', 'Show branch ' + route.id);
  }
  button.addEventListener('click', () => {
    select(route);
    if (route) document.getElementById('route-' + route.id).open = true;
  });
  filters.append(button);
}

function combine(steps) {
  const result = [];
  for (const step of steps) {
    const previous = result.at(-1);
    const direction = (s) => [Math.sign(s.to.x-s.from.x), Math.sign(s.to.y-s.from.y)].join(',');
    if (previous && previous.label === step.label && previous.window === step.window &&
        !previous.via.length && !step.via.length && direction(previous) === direction(step)) {
      previous.to = step.to;
      previous.length += step.length;
    } else result.push({...step});
  }
  return result;
}

for (const route of plan.routes) {
  route.steps = combine(route.steps);
  const card = document.createElement('details');
  card.id = 'route-' + route.id;
  card.className = 'route';
  card.style.setProperty('--route', colors[plan.routes.indexOf(route)]);
  const summary = document.createElement('summary');
  const chip = document.createElement('span');
  chip.className = 'chip';
  chip.textContent = route.id;
  const title = document.createElement('span');
  title.className = 'route-name';
  title.textContent = 'P' + (route.owner+1) + ' · ' + route.outlet;
  const metrics = document.createElement('small');
  metrics.textContent = format(route.length) + ' lit · ' + format(route.spare) + ' spare';
  title.append(metrics);
  summary.append(chip, title);
  summary.addEventListener('click', () => select(card.open ? null : route));
  const list = document.createElement('ol');
  const steps = [
    { title: 'Run the unlit lead along the floor, then up the frame if needed. Start LEDs at ' +
        (route.steps[0].from.name ? plain(route.steps[0].from) + ' of ' + route.steps[0].window : 'the marked point on the wall'),
      length: route.lead },
    ...route.steps.map((s) => ({
      title: s.label + (s.window ? ' · ' + s.window : '') +
        (s.to.name ? ' → ' + plain(s.to) : ''),
      length: s.length,
    })),
  ];
  steps.forEach((s, i) => {
    const li = document.createElement('li'), button = document.createElement('button');
    button.className = 'step';
    button.dataset.id = route.id;
    button.dataset.step = i - 1;
    button.addEventListener('click', () => {
      select(route, i - 1);
      canvas.scrollIntoView({block:'nearest'});
    });
    for (const value of [i === 0 ? '↗' : i, s.title, format(s.length)]) {
      const span = document.createElement('span');
      span.textContent = value;
      button.append(span);
    }
    li.append(button);
    list.append(li);
  });
  card.append(summary, list);
  routeList.append(card);
}

const litPosts = plan.routes.flatMap((r) => r.posts);
const shortestSpare = Math.min(...plan.routes.map((r) => r.spare));
document.getElementById('fit').textContent = 'Lit posts: ' + litPosts.join(', ') +
  '. The tightest branch has ' + format(shortestSpare) + ' of lit cable to spare.';
const gaps = document.getElementById('gaps');
for (const gap of plan.missing) {
  const li = document.createElement('li');
  li.textContent = gap.window + ' · ' + gap.label + ' · ' + plain(gap.from) +
    ' to ' + plain(gap.to) + ' (' + format(gap.length) + ')';
  gaps.append(li);
}

function draw() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  const allEnd = (plan.windows.at(-1).x + plan.windows.at(-1).width)*1000;
  const allStart = Math.min(0, ...plan.outlets.map((o) => o.x))*1000;
  const pointSet = active ? [...active.leadPoints, ...active.steps.flatMap((s) => [s.from, s.to])] : [];
  const lower = active ? Math.max(allStart-300, Math.min(...pointSet.map((p) => p.x))-400) : allStart-180;
  const upper = active ? Math.min(allEnd+300, Math.max(...pointSet.map((p) => p.x))+400) : allEnd+180;
  const floor = plan.floorY*1000;
  const scale = Math.min((w-26)/(upper-lower), (h-90)/floor);
  const x = (v) => (w-(upper-lower)*scale)/2 + (v-lower)*scale;
  const y = (v) => 52+v*scale;
  const path = (points, color, thickness, dash = [], cap = 'round') => {
    g.beginPath(); g.setLineDash(dash); g.strokeStyle=color; g.lineWidth=thickness;
    g.lineCap=cap; g.lineJoin='round';
    points.forEach((p,i) => i ? g.lineTo(x(p.x),y(p.y)) : g.moveTo(x(p.x),y(p.y)));
    g.stroke(); g.setLineDash([]);
  };
  const dot = (p, size, color, ring) => {
    g.beginPath(); g.arc(x(p.x),y(p.y),size,0,Math.PI*2);
    g.fillStyle=color; g.fill();
    if (ring) {g.strokeStyle=ring;g.lineWidth=2;g.stroke();}
  };
  const label = (s, px, py, color, size = 12) => {
    g.fillStyle=color;g.font='650 '+size+'px system-ui';g.textAlign='center';g.fillText(s,px,py);
  };

  path([{x:lower,y:floor},{x:upper,y:floor}],'#555369',1);
  for (const f of plan.windows) {
    const l=f.x*1000,r=l+f.width*1000,b=f.height*1000;
    g.fillStyle='#1a2031';g.fillRect(x(l),y(0),x(r)-x(l),y(b)-y(0));
    g.strokeStyle='#51536c';g.lineWidth=2;g.strokeRect(x(l),y(0),x(r)-x(l),y(b)-y(0));
    const postLines = f.post ? [f.post] : f.skippedPosts || [];
    for (const post of postLines) {
      const halfPost = plan.postWidth*500;
      const left = l+post*1000-halfPost;
      g.fillStyle='#454960';
      g.fillRect(x(left),y(0),Math.max(1,x(left+2*halfPost)-x(left)),y(b)-y(0));
    }
    const opening = plan.opening;
    if (opening) {
      const right = l + opening.width*1000;
      const top = opening.top*1000;
      const bottom = top + opening.height*1000;
      for (const rail of [top, bottom]) {
        path([{x:l,y:rail},{x:right,y:rail}],'#60647a',1.3);
      }
      const inset = Math.min(3, (y(bottom)-y(top))/4);
      g.strokeStyle='#60647a'; g.lineWidth=1;
      g.strokeRect(x(l)+inset,y(top)+inset,x(right)-x(l)-2*inset,y(bottom)-y(top)-2*inset);
    }
    if (x((l+r)/2) > 30 && x((l+r)/2) < w-30) {
      const parts=f.name.split(' ');
      label(parts[0],x((l+r)/2),21,'#f5f2ff',13);
      if(parts[1])label(parts[1],x((l+r)/2),36,'#bfbad2',10);
    }
  }
  for (const gap of plan.missing) path([gap.from, gap.to], '#a6a1ba', 2.25, [1, 5]);
  const corner = plan.cornerX*1000;
  path([{x:corner,y:-10},{x:corner,y:floor+60}],'#555369',1,[3,5]);
  if(x(corner)>33 && x(corner)<w-33) label('corner',x(corner),y(floor)+18,'#bfbad2',10);

  for (const route of active ? [active] : plan.routes) {
    const color=colors[plan.routes.indexOf(route)];
    const alphaStep=(i)=>activeStep===null || activeStep===i ? 1 : .25;
    g.globalAlpha=alphaStep(-1);
    path(route.leadPoints,color,1.7,[4,4]);
    route.steps.forEach((s,i)=>{
      const points=[s.from,...s.via,s.to];
      g.globalAlpha=alphaStep(i);
      if (s.tucked) {
        if (activeStep === i) path(points,'#a6a1ba',2,[],'butt');
        return;
      }
      path(points,color,activeStep===i ? 5 : 3,[],'butt');
      if(active) arrow(s.from,s.via[0]||s.to,color);
    });
    g.globalAlpha=1;
    if(active){
      dot(route.steps[0].from,5,color,'#10101a');
      dot(route.steps.at(-1).to,5,'#10101a',color);
      if (activeStep !== null && activeStep >= 0) dot(route.steps[activeStep].to,5,color,'#10101a');
    }
  }
  plan.outlets.forEach((outlet,i) => {
    const plug={x:outlet.x*1000,y:floor};
    if(!active || active.owner===i){
      dot(plug,6,'#eae7f4','#10101a');
      label('P'+(i+1),x(plug.x),y(floor)+32,'#ded9ed',11);
    }
  });
  function arrow(a,b,color){
    const ax=x(a.x),ay=y(a.y),bx=x(b.x),by=y(b.y);
    if(Math.hypot(bx-ax,by-ay)<19)return;
    const heading=Math.atan2(by-ay,bx-ax);
    const mx=(ax+bx)/2,my=(ay+by)/2;
    g.beginPath();g.moveTo(mx+5*Math.cos(heading),my+5*Math.sin(heading));
    for(const offset of [2.5,-2.5])g.lineTo(mx+7*Math.cos(heading+offset),my+7*Math.sin(heading+offset));
    g.closePath();g.fillStyle=color;g.fill();g.strokeStyle='#10101a';g.lineWidth=.8;g.stroke();
  }
}
new ResizeObserver(draw).observe(canvas);
select(null);
