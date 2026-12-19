'use strict';
const plan = window.twinklyPlan;
let scenario;
const colors = ['#007f91', '#527f00', '#bd176e', '#f28e2b', '#6353ae', '#b73f2e'];
const canvas = document.getElementById('map');
const filters = document.getElementById('filters');
const routeList = document.getElementById('routes');
const branchPlug = document.getElementById('branch-plug');
let active = null, activeStep = null, curtainZoom = false, showAnchors = false;
const format = (value) => Number(value.toFixed(3)).toLocaleString('en', {maximumFractionDigits:3}) + ' m';
const socketId = (index) => 's' + String(index+1).replace(/\d/g,d=>'₀₁₂₃₄₅₆₇₈₉'[Number(d)]);
// Presentation only: keep stable names in the input and route certificates.
const windowNotation = value => String(value).replace(/\bG8 (left|middle|right)\b/gi,
  (_,side)=>'G₈'+({left:'ᴸ',middle:'ᴹ',right:'ᴿ'}[side.toLowerCase()]))
  .replace(/\bG8\b/g,'G₈').replace(/\bG5\b/g,'G₅');
const plain = (p) => p.name || 'the wall corner';
function strandText(id) { return id.replace(/_([0-9]+)/g, ' sub $1'); }
function renderStrandId(host, id) {
  const match = /^([A-Z])_([0-9]+)$/.exec(id);
  host.classList.add('strand-id');
  if (!match) { host.textContent = id; return; }
  host.append(document.createTextNode(match[1]));
  const sub = document.createElement('sub');
  sub.textContent = match[2];
  host.append(sub);
}

function select(route, step = null) {
  curtainZoom = false;
  filters.querySelector('[data-curtain-zoom]')?.setAttribute('aria-pressed', 'false');
  active = route;
  activeStep = step;
  branchPlug.hidden = !route;
  branchPlug.textContent = route
    ? 'Strand ' + strandText(route.id) + ' → ' + socketId(scenario.controllers[route.owner].source) + ' · ' + windowNotation(route.outlet)
    : '';
  filters.querySelectorAll('button[data-id]').forEach((b) => b.setAttribute('aria-pressed', String(Boolean(route && b.dataset.id === route.id))));
  routeList.querySelectorAll('.step').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === route?.id && Number(b.dataset.step) === step)));
  draw();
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

function renderScenario() {
  filters.replaceChildren();
  routeList.replaceChildren();
  const gaps = document.getElementById('gaps');
  gaps.replaceChildren();
  scenario.routes.forEach((route) => { route.steps = combine(route.steps); });
  scenario.controllers.forEach(({ source }, owner) => {
    const pair = scenario.routes.filter((route) => route.owner === owner);
    const plug = socketId(source);
    const control = document.createElement('div');
    control.className = 'branch-control';
    const plugLabel = document.createElement('span');
    plugLabel.className = 'branch-plug-label';
    plugLabel.textContent = 'Socket ' + plug;
    const group = document.createElement('div');
    group.className = 'branch-pair';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', (pair.length === 1 ? 'Strand ' : 'Strands ') +
      pair.map((route) => strandText(route.id)).join(' and ') + ' · socket ' + plug);
    const choose = (route) => {
      select(active === route ? null : route);
      if (active) document.getElementById('route-' + route.id).open = true;
    };
    pair.forEach((route) => {
      const button = document.createElement('button');
      button.dataset.id = route.id;
      renderStrandId(button, route.id);
      button.style.setProperty('--route', colors[scenario.routes.indexOf(route)]);
      button.setAttribute('aria-label', 'Show strand ' + strandText(route.id) + ' from socket ' + plug);
      button.addEventListener('click', () => choose(route));
      group.append(button);
    });
    if (pair.length > 1) group.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      choose(pair[1]);
    });
    control.append(plugLabel, group);
    filters.append(control);
  });

  if (scenario.curtain) {
    const control = document.createElement('div');
    control.className = 'branch-control';
    const plugLabel = document.createElement('span');
    plugLabel.className = 'branch-plug-label';
    plugLabel.textContent = 'Socket ' + socketId(scenario.curtain.source);
    const group = document.createElement('div');
    group.className = 'branch-pair';
    const zoom = document.createElement('button');
    zoom.type = 'button';
    zoom.dataset.curtainZoom = '';
    zoom.textContent = 'C';
    zoom.setAttribute('aria-label', 'Zoom C curtain from ' + plugLabel.textContent);
    zoom.setAttribute('aria-pressed', 'false');
    zoom.addEventListener('click', () => {
      const next = !curtainZoom;
      select(null);
      curtainZoom = next;
      zoom.setAttribute('aria-pressed', String(next));
      draw();
    });
    group.append(zoom);
    control.append(plugLabel, group);
    filters.append(control);
  }

  const anchorControl = document.createElement('div');
  anchorControl.className = 'branch-control anchor-control';
  const anchorLabel = document.createElement('span');
  anchorLabel.className = 'branch-plug-label';
  anchorLabel.textContent = 'Anchors';
  const anchors = document.createElement('fieldset');
  anchors.className = 'anchor-toggle';
  anchors.setAttribute('aria-label', 'Show or hide route anchors');
  for (const [value, labelText] of [['show', 'Show'], ['hide', 'Hide']]) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'anchor-visibility';
    input.value = value;
    input.checked = showAnchors === (value === 'show');
    input.addEventListener('change', () => {
      showAnchors = value === 'show';
      draw();
    });
    label.append(input, document.createTextNode(labelText));
    anchors.append(label);
  }
  anchorControl.append(anchorLabel, anchors);
  filters.append(anchorControl);

  for (const route of scenario.routes) {
  const card = document.createElement('details');
  card.id = 'route-' + route.id;
  card.className = 'route';
  card.style.setProperty('--route', colors[scenario.routes.indexOf(route)]);
  const summary = document.createElement('summary');
  const chip = document.createElement('span');
  chip.className = 'chip';
  renderStrandId(chip, route.id);
  const title = document.createElement('span');
  title.className = 'route-name';
  title.textContent = socketId(scenario.controllers[route.owner].source) + ' · ' + windowNotation(route.outlet);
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
      span.textContent = windowNotation(value);
      button.append(span);
    }
    li.append(button);
    list.append(li);
  });
  card.append(summary, list, anchorList(route));
  routeList.append(card);
}

  const postNames = scenario.routes.flatMap((r) => r.posts).filter((post) => !post.endsWith('(opposite face)'));
  const g8Posts = new Set(postNames.filter((post) => post.startsWith('G8')));
  const g5Posts = new Set(postNames.filter((post) => post.startsWith('G5')));
  const runs = scenario.controllers.map(({ extension }, i) => extension ? 'Set ' + (i + 1) + ' · ' + format(extension) : null).filter(Boolean);
  const metric=frameCoverage(plan,scenario);
  document.getElementById('scenario-fit').textContent =
    (scenario.originalAssumption ? 'Hypothetical · continuous strands' : scenario.routes.length + ' branches') +
    ' · ' + format(metric.covered) + ' of frame lit · ' + format(metric.dark) + ' dark · ' + format(metric.multiple) + ' multiply lit' +
    (scenario.curtain ? ' · Curtain on G₅ (separate)' : '');
  document.getElementById('power-fit').textContent = runs.length
    ? 'Minimum additional mains reach along the floor: ' + runs.join(', ') + '.'
    : scenario.originalAssumption
      ? format(plan.originalStrand.length) + ' lit cable per strand · up to ' + format(plan.originalStrand.lead) +
        ' from each socket to the first LED · no splitters.'
      : 'Dots leads modeled at ' + format(plan.powerLead) + ' to the splitter and ' + format(scenario.branchLeadUsed ?? plan.branchLead) + ' per branch.';
  const curtainFit = document.getElementById('curtain-fit');
  curtainFit.hidden = !scenario.curtain;
  if (scenario.curtain) {
    const { required, shortage, side, source } = scenario.curtain;
    curtainFit.textContent = 'C (Curtain) → ' + socketId(source) + ' · hangs from the fixed top frame. Feed at the ' + side +
      ' side. Lead path ' + format(required) + ' · ' + format(plan.curtain.lead) + ' supplied' +
      (shortage ? ' · ' + format(shortage) + ' extra reach shown in amber.' : '.');
  }
  for (const gap of scenario.missing) {
    const li = document.createElement('li');
    li.textContent = windowNotation(gap.window + ' · ' + gap.label + ' · ' + plain(gap.from) +
      ' to ' + plain(gap.to) + ' (' + format(gap.length) + ')');
    gaps.append(li);
  }
  if (!scenario.missing.length) {
    const li = document.createElement('li');
    li.textContent = 'All modeled outer frame sections are covered.';
    gaps.append(li);
  }
  select(null);
}

function anchorList(route) {
  const details = document.createElement('details');
  details.className = 'anchors';
  const summary = document.createElement('summary');
  summary.textContent = 'Anchor locations';
  const list = document.createElement('ul');
  for (const anchor of route.anchors) {
    const li = document.createElement('li');
    li.textContent = windowNotation(anchor.reasons.join(' / ')) + ' · ' + (anchor.horizontal ? 'Horizontal' : 'Vertical') +
      (anchor.corner ? ' clip at planned corner · ' : ' clip · ') + windowNotation(anchor.window) + ' · ' +
      Math.round(anchor.offset * 100) + ' cm from left edge, ' + Math.round(anchor.height * 100) + ' cm above floor';
    list.append(li);
  }
  details.append(summary, list);
  return details;
}

function dotsInstallationLabel(sets) {
  const name=sets+' Dots '+(sets===1?'set':'sets');
  const period=({2:'2024–2025',3:'2026–'})[sets];
  return period ? name+' – installation '+period : name;
}

const scenarioKey = item => item.id ?? String(item.sets);
const guideScenarios= [...plan.scenarios,...(plan.purchaseOptimization?.best?.route?[plan.purchaseOptimization.best.route]:[])];
const scenarioName = item => {
  if(item.id==='purchase-optimal')return 'Minimum-cost configuration';
  const installed=installedPackageCounts(item);
  return installed.dots200||installed.curtain400?productBundleLabel(installed):dotsInstallationLabel(installed.dots400);
};

// Select two actual outer-frame edges from the same graph as Figure 7.
function decisionExampleEdges(plan) {
  const f=plan.windows[0], mid=(f.x+f.width/2)*1000;
  const vertical=physicalGraph(plan).edges.filter(e=>e.window===f.name && e.set===1 && e.from.x===e.to.x);
  return [false,true].map(right=>vertical.filter(e=>(e.from.x>mid)===right)
    .sort((a,b)=>Math.min(a.from.y,a.to.y)-Math.min(b.from.y,b.to.y))[0]);
}

// Follow the physical graph from the socket to the first LED position.
function comparisonLead(plan, scenario, route) {
  const graph=physicalGraph(plan), controller=scenario.controllers[route.owner];
  const socket=69+controller.source, first=route.steps[0], target=graph.edges[first.edge];
  if(!target)return route.leadPoints;
  const dist=new Map([[socket,0]]),prev=new Map(),pending=new Set(graph.vertices.map(v=>v.id));
  while(pending.size){
    let u=null,best=Infinity;
    for(const v of pending)if((dist.get(v)??Infinity)<best){u=v;best=dist.get(v);}
    if(u===null)break;
    pending.delete(u);
    graph.edges.forEach(e=>{
      const v=e.i===u?e.j:e.j===u&&e.kind!=='socket-link'?e.i:null;
      if(v===null||!pending.has(v))return;
      const d=best+e.length*1000;
      if(d<(dist.get(v)??Infinity)){dist.set(v,d);prev.set(v,u);}
    });
  }
  const a=target.from,b=target.to;
  const da=Math.hypot(first.from.x-a.x,first.from.y-a.y),db=Math.hypot(first.from.x-b.x,first.from.y-b.y);
  let v=(dist.get(target.i)??Infinity)+da<=(dist.get(target.j)??Infinity)+db?target.i:target.j;
  const nodes=new Map(graph.vertices.map(n=>[n.id,n])),path=[first.from];
  while(v!==socket&&prev.has(v)){path.unshift(nodes.get(v));v=prev.get(v);}
  const origin=nodes.get(socket);
  if(origin)path.unshift({...origin,y:plan.floorY*1000-(plan.socketHeight??0)*1000});
  return path;
}
function drawMap(canvas, scenario, {active=null, activeStep=null, curtainZoom=false, showAnchors=false, dimensions=false, report=false, preferences=false, symmetryExample=null, decisionExample=false, minimal=false, showCornerLabel=false, showRoomFeatures=false, showWindowNames=true, showRouteArrows=false, bulbRoutes=false, routeOpacity=1}={}) {
  const w = canvas.clientWidth;
  if (!w) return;
  const dpr = window.devicePixelRatio || 1;
  const allEnd = Math.max(plan.windows.at(-1).x + plan.windows.at(-1).width, ...plan.outlets.map((o) => o.x))*1000;
  const allStart = Math.min(0, ...plan.outlets.map((o) => o.x))*1000;
  const selectedSource = active ? scenario.controllers[active.owner].source : null;
  const pointSet = active ? [
    { x: plan.outlets[selectedSource].x * 1000 }, ...active.leadPoints,
    ...active.steps.flatMap((s) => [s.from, s.to])
  ] : [];
  const shownWindows=decisionExample?plan.windows.slice(0,1):plan.windows;
  const lower = decisionExample ? shownWindows[0].x*1000-120 : curtainZoom ? scenario.curtain.left - 300 : active ? Math.max(allStart-300, Math.min(...pointSet.map((p) => p.x))-400) : allStart-180;
  const upper = decisionExample ? (shownWindows[0].x+shownWindows[0].width)*1000+120 : curtainZoom ? allEnd + 180 : active ? Math.min(allEnd+300, Math.max(...pointSet.map((p) => p.x))+400) : allEnd+180;
  const floor = plan.floorY*1000;
  const socketHeight=(plan.socketHeight??window.geometryParameters?.socketHeight??0)*1000;
  // Article figures fit the actual drawing; the guide keeps a comfortable,
  // evenly balanced margin around its interactive map.
  const horizontalPadding = minimal ? 12 : report ? (dimensions ? 52 : 26) : Math.min(88, w*.12);
  const widthScale = (w-horizontalPadding)/(upper-lower);
  const topSpace = minimal ? 7 : report ? (dimensions ? 43 : 29) : 53;
  const bottomSpace = minimal ? 7 : report ? (decisionExample ? 28 : dimensions ? 25 : 20) : 53;
  if (report || minimal) {
    const height = Math.ceil(topSpace + widthScale*floor + bottomSpace);
    if (canvas.style.height !== height+'px') canvas.style.height=height+'px';
  }
  const h = canvas.clientHeight;
  if (!h) return;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  const scale = Math.min(widthScale, Math.max(1,h-topSpace-bottomSpace)/floor);
  const top = topSpace + Math.max(0, h-topSpace-bottomSpace-floor*scale)/2;
  const x = (v) => (w-(upper-lower)*scale)/2 + (v-lower)*scale;
  const y = (v) => top+v*scale;
  // Room diagram only: leave more space next to the 219 cm annotation.
  // This is a visual displacement; the measured socket distance is unchanged.
  const firstSocketShift = dimensions ? 18 : 0;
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
  const paintStrand=(points,color,festive,phase=0)=>{
    if(!festive){path(points,color,2.8,[],'round');return;}
    path(points,'#9297a0',1.7,[]);
    const oldAlpha=g.globalAlpha;g.globalAlpha=1;
    const bulbs=['#e63d38','#f39a24','#46a34c','#2689d3','#a345b2'];
    let n=phase;
    for(let j=1;j<points.length;j++){
      const a=points[j-1],b=points[j],length=Math.hypot(x(b.x)-x(a.x),y(b.y)-y(a.y));
      const count=Math.max(1,Math.round(length/6));
      for(let k=0;k<count;k++){const t=(k+.5)/count;dot({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t},1.8,bulbs[n++%bulbs.length]);}
    }
    g.globalAlpha=oldAlpha;
  };
  const label = (s, px, py, color, size = 12, align = 'center') => {
    if(minimal) return;
    g.fillStyle=color;g.font='650 '+size+'px system-ui';g.textAlign=align;g.fillText(s,px,py);
  };
  const featureLabel = (s,px,py,color='#55545f',size=9) => {
    g.fillStyle=color;g.font='650 '+size+'px system-ui';g.textAlign='center';g.fillText(s,px,py);
  };
  const roomAnnotations=window.getRoomAnnotations?.(plan,{showWindowNames})||[];

  // Dimension annotations use the measured clear pane/sash spans. The
  // difference between their sum and the straight height is the combined
  // projected height of the two sash rails, not their cable-wrap lengths.
  const clearSpans=plan.verticalRun?.spans?.map(v=>v*1000);
  const measuredHeight=plan.verticalRun?.straight*1000;
  const railGap=clearSpans?.length===3
    ? (measuredHeight-clearSpans.reduce((sum,v)=>sum+v,0))/2 : NaN;
  const measuredSash=f=>Number.isFinite(railGap)&&railGap>=0&&Math.abs(f.height*1000-measuredHeight)<1;
  const verticalDim=(px,a,b,side=1)=>{
    const mid=(y(a)+y(b))/2, color='#10099f';
    g.save();g.strokeStyle=color;g.lineWidth=.9;g.setLineDash([]);
    g.beginPath();g.moveTo(px,y(a));g.lineTo(px,y(b));
    for(const v of [a,b]){g.moveTo(px-3,y(v));g.lineTo(px+3,y(v));}
    g.stroke();
    const text=Math.round((b-a)/10)+' cm';
    if(w<460&&side===1){
      g.fillStyle=color;g.font='650 8px system-ui';g.textAlign='left';
      g.fillText(text,px+5,mid+3);
    } else {
      g.translate(px+side*5,mid);g.rotate(side===1?Math.PI/2:-Math.PI/2);
      label(text,0,-2,color,w>=460?9:8);
    }
    g.restore();
  };

  if(!preferences)path([{x:lower,y:floor},{x:upper,y:floor}],'#9b9ba9',1);
  for (const f of shownWindows) {
    const l=f.x*1000,r=l+f.width*1000,b=f.height*1000;
    g.fillStyle='#ffffff';g.fillRect(x(l),y(0),x(r)-x(l),y(b)-y(0));
    g.strokeStyle='#8c8d9a';g.lineWidth=minimal?3.2:2;g.strokeRect(x(l),y(0),x(r)-x(l),y(b)-y(0));
    const postLines = f.post != null ? [f.post] : f.optionalPosts || [];
    for (const post of postLines) {
      const halfPost = (f.postWidth ?? plan.postWidth)*500;
      const left = l+post*1000-halfPost;
      g.fillStyle='#ccd1dc';
      g.fillRect(x(left),y(0),Math.max(1,x(left+2*halfPost)-x(left)),y(b)-y(0));
      if(dimensions) {
        for(const rail of [0,b]) {
          const inset=rail===0?7:-7;
          g.beginPath(); g.setLineDash([3,2]);g.strokeStyle='#6d6475';g.lineWidth=1.5;
          g.moveTo(x(left),y(rail));g.lineTo(x(left),y(rail)-inset);
          g.lineTo(x(left+2*halfPost),y(rail)-inset);g.lineTo(x(left+2*halfPost),y(rail));g.stroke();g.setLineDash([]);
          if(rail===0 && w>=460)label(Math.round(2*halfPost/10)+' cm',x(left+halfPost),y(rail)+13,'#10099f',8);
        }
      }
    }
    const opening = plan.opening;
    if (opening) {
      const opensRight = (f.openingSide ?? opening.side) === 'right';
      const openingLeft = opensRight ? r - opening.width * 1000 : l;
      const openingRight = opensRight ? r : l + opening.width * 1000;
      const useMeasured=measuredSash(f);
      const wrapHalf=(f.postWidth??plan.postWidth)*500;
      const railHalf=useMeasured?railGap/2:wrapHalf;
      const top = useMeasured?clearSpans[0]+railHalf:opening.top*1000;
      const bottom = useMeasured?top+railGap+clearSpans[1]:top+opening.height*1000;
      for (const rail of [top, bottom]) {
        // Draw the horizontal sash rails as frame members, using the
        // same fill as the vertical posts. They are not route segments.
        g.fillStyle='#ccd1dc';
        g.fillRect(x(openingLeft),y(rail-railHalf),x(openingRight)-x(openingLeft),y(rail+railHalf)-y(rail-railHalf));
        if(dimensions) {
          // At each end of both sash rails, the cable wraps around the
          // raised member instead of taking the projected straight line.
          for(const [edge,sign] of [[openingLeft,-1],[openingRight,1]]) {
            const d=5/scale*sign;
            path([{x:edge,y:rail-railHalf},{x:edge+d,y:rail-railHalf},
              {x:edge+d,y:rail+railHalf},{x:edge,y:rail+railHalf}],
              '#6d6475',1.3,[3,2],'butt');
            if(w>=460) {
              g.save();g.translate(x(edge)-sign*10,y(rail));g.rotate(-Math.PI/2);
              label(Math.round(2*wrapHalf/10)+' cm',0,0,'#10099f',8);g.restore();
            }
          }
        }
      }
      const inset = Math.min(preferences ? 6 : 3, (y(bottom)-y(top))/4);
      const sashRailHalf=railHalf;
      g.strokeStyle=preferences?'#d61f69':'#858a99'; g.lineWidth=preferences?1.6:1;
      if(preferences)g.setLineDash([3,2]);
      const sx=x(openingLeft)+inset, ex=x(openingRight)-inset;
      const sy=y(top+sashRailHalf)+inset, ey=Math.max(sy+1,y(bottom-sashRailHalf)-inset);
      if(preferences){
        // J2 contains only the three non-perimeter sides of the moving
        // sash. The stationary exterior jamb belongs to J1 instead.
        const outside=opensRight?ex:sx, inside=opensRight?sx:ex;
        g.beginPath();g.moveTo(outside,sy);g.lineTo(inside,sy);
        g.lineTo(inside,ey);g.lineTo(outside,ey);g.stroke();
      } else {
        g.strokeStyle=showRoomFeatures?'#d61f69':'#858a99';g.lineWidth=showRoomFeatures?1.6:1;
        g.strokeRect(sx,sy,ex-sx,ey-sy);
        const cx=(sx+ex)/2, cy=(sy+ey)/2;
        g.beginPath();g.moveTo(cx-3,cy-3);g.lineTo(cx+3,cy+3);
        g.moveTo(cx+3,cy-3);g.lineTo(cx-3,cy+3);
        g.strokeStyle=showRoomFeatures?'#d61f69':'#55545f';g.lineWidth=1.2;g.stroke();
        if(showRoomFeatures) {
          g.fillStyle='#d61f69';g.font='650 8px system-ui';g.textAlign='center';
          g.fillText('Opening',cx,cy+7);g.fillText('sash',cx,cy+16);
        }
      }
      g.setLineDash([]);
    }
    if (dimensions) {
      const stops=[l,...postLines.flatMap(p=>[l+p*1000-(f.postWidth??plan.postWidth)*500,l+p*1000+(f.postWidth??plan.postWidth)*500]),r];
      for(let i=1;i<stops.length;i++){
        const a=stops[i-1], b=stops[i];
        if(b-a>300)label(Math.round((b-a)/10)+' cm',x((a+b)/2),y(0)-6,'#10099f',10);
      }
    }
    if (showWindowNames && !minimal && x((l+r)/2) > 30 && x((l+r)/2) < w-30) {
      const match=/^G(\d+)(?: (left|middle|right))?$/i.exec(f.name);
      const cx=x((l+r)/2),cy=y(0)-(dimensions?27:12);
      if(match){
        // Draw the same subscript and superscript notation used in the text.
        const side=({left:'L',middle:'M',right:'R'})[match[2]?.toLowerCase()];
        g.save();
        const main='G',sub=match[1];
        g.font='italic 14px Georgia, serif';
        const mw=g.measureText(main).width;
        g.font='10px Georgia, serif';
        const sw=g.measureText(sub).width;
        const supw=side?g.measureText(side).width:0;
        const left=cx-(mw+Math.max(sw,supw))/2;
        g.fillStyle='#262626';g.textAlign='left';
        g.font='italic 14px Georgia, serif';g.fillText(main,left,cy);
        g.font='10px Georgia, serif';g.fillText(sub,left+mw,cy+3);
        if(side){g.font='italic 10px Georgia, serif';g.fillText(side,left+mw,cy-6);}
        g.restore();
      } else label(windowNotation(f.name),cx,cy,'#262626',14);
    }
  }
  // Base geometry: wall corner and sockets belong beneath all lighting overlays.
  if(!decisionExample) {
  // The divider is illustrative: place it two-thirds of the way across the
  // gap towards G5, without moving any window or changing route distances.
  const cornerWindow=plan.windows.findIndex(f=>f.x===plan.cornerX);
  const previous=plan.windows[cornerWindow-1];
  const gapStart=previous ? (previous.x+previous.width)*1000 : plan.cornerX*1000;
  const corner=gapStart+2/3*(plan.cornerX*1000-gapStart);
  const hasCorner=cornerWindow>=0&&Number.isFinite(corner);
  if(hasCorner) path([{x:corner,y:(minimal?-12:-8)/scale},{x:corner,y:floor+(minimal?12:6)/scale}],'#6d6475',1.3,[3,4]);
  if(hasCorner&&(!minimal || showCornerLabel) && x(corner)>33 && x(corner)<w-33) {
    if(minimal&&showRoomFeatures) {
      g.fillStyle='#55545f';g.font='650 9px system-ui';g.textAlign='left';g.fillText('Corner',x(corner)+6,y(floor)+24);
    } else {
      g.save();g.translate(x(corner)-8,y(floor/2));g.rotate(-Math.PI/2);label(showCornerLabel?'Corner':'corner',0,0,'#55545f',10);g.restore();
    }
  }
  plan.outlets.forEach((outlet, i) => {
    if (active && i !== selectedSource) return;
    const plug = { x: outlet.x * 1000 - (i===0?firstSocketShift/scale:0), y: floor-socketHeight };
    const px = x(plug.x), py = y(plug.y);
    const count=outlet.receptacles??1;
    for(let n=0;n<count;n++) {
      const shift=(n-(count-1)/2)*8;
      const mark={x:plug.x+shift/scale,y:plug.y};
      dot(mark,4,active?colors[scenario.routes.indexOf(active)]:'#10099f','#ffffff');
    }
    if (!minimal) {
      // Set the socket index below its marker, using the same serif notation
      // and subscript placement as the window labels.
      g.save();
      const sub=String(i+1);
      g.fillStyle='#262626';g.textAlign='left';
      g.font='italic 14px Georgia, serif';const sw=g.measureText('s').width;
      g.font='10px Georgia, serif';const iw=g.measureText(sub).width;
      const left=px-(sw+iw)/2, baseline=py+15;
      g.font='italic 14px Georgia, serif';g.fillText('s',left,baseline);
      g.font='10px Georgia, serif';g.fillText(sub,left+sw,baseline+3);
      g.restore();
    }
  });
  }
  if(showRoomFeatures) {
    for(const annotation of roomAnnotations.filter(item=>item.type==='door')) {
      featureLabel(annotation.text,x(annotation.x*1000),y(annotation.y*1000),'#55545f',10);
    }
  }
  if(decisionExample) {
    // Two individual edges, not two candidate routes.
    for(const [used,edge] of decisionExampleEdges(plan).entries()){
      if(!edge)continue;
      const color=used?'#10099f':'#8c8d9a';
      path([edge.from,edge.to],color,3,used?[]:[5,4],'butt');
      for(const p of [edge.from,edge.to])dot(p,2.5,'#10099f');
      const cy=(edge.from.y+edge.to.y)/2;
      label('x₁₁,('+edge.i+','+edge.j+') = '+used,x(edge.from.x)+(used?-7:7),y(cy)+(used?3:-3),used?'#10099f':'#666675',11,used?'right':'left');
    }
    return;
  }
  // Use the same lightable segments as the coverage calculation. These
  // explanatory overlays are not candidate LED routes or solver results.
  if(preferences || symmetryExample) {
    const g5=plan.pairedPostWindow;
    const group=plan.postSymmetryGroups[0];
    for(const seg of plan.frameSegments) {
      const fixedFace=seg.preferred??seg.kind==='post';
      if(preferences) {
        // J1 and J3 are drawn from the physical graph below.
        // J3 is drawn separately from its physical member geometry.
      } else {
        const valid=symmetryExample==='valid';
        if(seg.kind==='frame') {
          const missing=!valid && seg.window===group[0] && seg.label==='Right jamb';
          if(missing)path([seg.from,seg.to],'#d61f69',2.4,[3,3],'butt');
          else {g.globalAlpha=bulbRoutes?1:.55;paintStrand([seg.from,seg.to],colors[0],bulbRoutes);g.globalAlpha=1;}
        } else if(fixedFace) {
          const lit=valid?(group.includes(seg.window)||seg.window===g5):
            (seg.window===group[0]||(seg.window===g5 && seg.label==='Left post'));
          if(lit || !valid && (seg.window===group[1] || seg.window===g5))
            if(lit){g.globalAlpha=bulbRoutes?1:.55;paintStrand([seg.from,seg.to],colors[0],bulbRoutes);g.globalAlpha=1;}
            else path([seg.from,seg.to],'#d61f69',2.4,[3,3],'butt');
        }
      }
    }
  }
  if(preferences){
    const preferred=new Set(coverageTargets(plan).preferredMullions.map(e=>e.i+':'+e.j));
    for(const seg of physicalGraph(plan).edges){
      if(seg.set===1)path([seg.from,seg.to],'#10099f',2.5,[],'butt');
      if(seg.set===3){
        const isPreferred=preferred.has(seg.i+':'+seg.j);
        path([seg.from,seg.to],isPreferred?'#2dd2c0':'#8c8d9a',isPreferred?2.8:1.8,[4,2],'butt');
      }
    }
  }
  if(preferences){
    const {wraps,links}=connectionMembers(plan);
    for(const e of wraps){
      const {from:a,to:b}=e;
      // Show a short detour rather than a frame-lighting stroke.
      const d=5/scale;
      const via=e.kind==='mullion-wrap'
        ? [{x:a.x,y:a.y+(a.y===0?-d:d)},{x:b.x,y:b.y+(a.y===0?-d:d)}]
        : [{x:a.x+e.direction*d,y:a.y},{x:b.x+e.direction*d,y:b.y}];
      path([a,...via,b],'#6d6475',1.3,[2,2],'butt');
    }
    for(const e of links){
      const {from:a,to:b}=e;
      const via=e.kind==='window-link'?[{x:a.x,y:a.y+7/scale},{x:b.x,y:b.y+7/scale}]:[];
      path([a,...via,b],'#6d6475',1.3,[3,2],'butt');
    }
  }
  const metrics = scenario ? frameCoverage(plan,scenario) : null;
  if(metrics && !minimal) for(const gap of metrics.segments.filter(s=>!s.count&&!(scenario?.curtain?.fullTop&&s.window===plan.curtain.window))) path([gap.from,gap.to],'#a6a1ba',1.6,[4,4],'butt');
  if(dimensions) for(let i=1;i<plan.windows.length;i++){
    const a=plan.windows[i-1], b=plan.windows[i], l=(a.x+a.width)*1000, r=b.x*1000;
    label(Math.round((r-l)/10)+' cm',x((l+r)/2),y(floor)+19,'#10099f',10);
    const d=8/scale;
    path([{x:l,y:floor},{x:l,y:floor+d},{x:r,y:floor+d},{x:r,y:floor}],'#6d6475',1.3,[3,2],'butt');
  }
  if(dimensions) {
    const first=plan.windows[0], last=plan.windows.at(-1);
    const a=plan.outlets[0].x*1000, b=first.x*1000, c=(last.x+last.width)*1000,d=plan.outlets.at(-1).x*1000;
    label(Math.round(Math.abs(b-a)/10)+' cm',x((a+b)/2)-firstSocketShift/2,y(floor)+16,'#10099f',9);
    label(Math.round(Math.abs(d-c)/10)+' cm',x((c+d)/2),y(floor)+16,'#10099f',10);
  }
  if(dimensions) {
    const first=plan.windows[0], last=plan.windows.at(-1);
    // Full straight height at the left; clear pane/sash/pane dimensions
    // immediately to the right of G5. Individual rail gaps stay unlabelled.
    verticalDim(x(first.x*1000)-9,0,first.height*1000,-1);
    if(measuredSash(last)) {
      const px=x((last.x+last.width)*1000)+9;
      let start=0;
      clearSpans.forEach((span,i)=>{
        verticalDim(px,start,start+span,1);
        start+=span+(i<clearSpans.length-1?railGap:0);
      });
    }
  }

  for (const route of active ? [active] : scenario?.routes ?? []) {
    const color=colors[scenario.routes.indexOf(route)];
    const alphaStep=(i)=>(showRouteArrows ? .5 : routeOpacity)*(activeStep===null || activeStep===i ? 1 : .25);
    g.globalAlpha=alphaStep(-1);
    const controller = scenario.controllers[route.owner];
    const supply = plan.outlets[controller.source].x * 1000;
    if(bulbRoutes||showRouteArrows) {
      path(comparisonLead(plan,scenario,route),bulbRoutes?'#9297a0':color,1.7,[4,3]);
    } else {
      path([{x:supply,y:floor-socketHeight},{x:supply,y:floor},{x:controller.plug,y:floor},{x:controller.x,y:floor}],minimal?'#6d6475':color,minimal?2.1:1,[3,4]);
      path(route.leadPoints,minimal?'#6d6475':color,minimal?2.4:1.7,[4,4]);
    }
    route.steps.forEach((s,i)=>{
      const points=[s.from,...s.via,s.to];
      g.globalAlpha=alphaStep(i);
      if(bulbRoutes) {
        const lit=!s.connection&&!s.tucked&&Boolean(s.window);
        if(lit)paintStrand(points,color,true,i);
        else path(points,'#9297a0',1.3,[3,3]);
        return;
      }
      if(s.tucked) {
        const sign=s.from.y<floor/2?-1:1;
        const d=7/scale*sign;
        path([s.from,{x:s.from.x,y:s.from.y+d},{x:s.to.x,y:s.to.y+d},s.to],color,1.5,[3,2],'butt');
        return;
      }
      const window=plan.windows.find(f=>f.name===s.window);
      const vertical=window&&Math.abs(s.from.x-s.to.x)<.01;
      const horizontal=window&&Math.abs(s.from.y-s.to.y)<.01;
      const internalVertical=vertical&&s.from.x>window.x*1000+1&&s.from.x<(window.x+window.width)*1000-1;
      const internalHorizontal=horizontal&&s.from.y>1&&s.from.y<floor-1;
      if(minimal&&!s.via.length&&(vertical||horizontal)) {
        const frameHalf=(window.postWidth??plan.postWidth)*500;
        const offset=internalVertical||internalHorizontal?frameHalf+1.5/scale:4/scale;
        for(const sign of [-1,1]) {
          const track=points.map(point=>vertical?{x:point.x+sign*offset,y:point.y}:{x:point.x,y:point.y+sign*offset});
          path(track,color,2.4,[],'round');
        }
      } else if (s.via.length && !s.window) {
        const d=8/scale;
        path([s.from,{x:s.from.x,y:floor+d},{x:s.to.x,y:floor+d},s.to],color,activeStep===i?5:3,[],'butt');
      } else path(points,color,activeStep===i ? 5 : 3,[],'butt');
      if (active || showRouteArrows) {
        points.slice(1).forEach((point, j) => arrow(points[j], point, color));
      }
    });
    g.globalAlpha=1;
    if (active) {
      const start = route.steps[0].from;
      const end = route.steps.at(-1).to;
      const close = Math.abs(x(start.x) - x(end.x)) < 52 && Math.abs(y(start.y) - y(end.y)) < 26;
      endpoint(start, 'Start', color, false);
      endpoint(end, 'End', color, close);
    }
  }
  if (scenario?.curtain && !active) {
    const curtain = scenario.curtain;
    const color = '#16776b';
    path([{x:curtain.left,y:curtain.top},{x:curtain.right,y:curtain.top}], color, 2);
    for (const drop of curtain.drops) {
      path([{x:drop.x,y:curtain.top},{x:drop.x,y:curtain.bottom}], '#7fa59c', 0.7);
      for (const led of drop.leds) dot({x:drop.x,y:led}, Math.min(2, Math.max(.8, scale*13)), color);
    }
    const split = curtain.extensionSegment + 1;
    path([curtain.extensionEnd, ...curtain.leadPath.slice(split)], color, 2, [4,3]);
    if (curtain.shortage) path([...curtain.leadPath.slice(0, split), curtain.extensionEnd], '#ffc76a', 2.8, [3,2]);
  }
  if(report && metrics && !minimal) for(const seg of metrics.segments.filter(s=>s.count>=2)) {
    path([seg.from,seg.to],'#762346',2,[2,3],'butt');
  }
  if (showAnchors && !minimal) {
    const routeAnchors = (active ? [active] : scenario.routes).flatMap((route) => route.anchors);
    for (const anchor of plan.cornerAnchors) {
      g.strokeStyle = '#55545f';
      g.lineWidth = 1.25;
      g.strokeRect(x(anchor.x)-4,y(anchor.y)-4,8,8);
    }
    for (const anchor of routeAnchors) {
      const dx = anchor.horizontal ? 6 : 0;
      const dy = anchor.horizontal ? 0 : 6;
      g.beginPath();
      g.moveTo(x(anchor.x)-dx,y(anchor.y)-dy);
      g.lineTo(x(anchor.x)+dx,y(anchor.y)+dy);
      g.strokeStyle = '#55545f';
      g.lineWidth = 1.25;
      g.stroke();
    }
  }
  function arrow(from, to, color) {
    const ax = x(from.x), ay = y(from.y), bx = x(to.x), by = y(to.y);
    if (Math.hypot(bx - ax, by - ay) < 16) return;
    const direction = Math.atan2(by - ay, bx - ax);
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    g.beginPath();
    g.moveTo(mx + 6 * Math.cos(direction), my + 6 * Math.sin(direction));
    for (const side of [-2.45, 2.45]) {
      g.lineTo(mx + 7 * Math.cos(direction + side), my + 7 * Math.sin(direction + side));
    }
    g.closePath();
    g.fillStyle = color;
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1;
    g.stroke();
  }
  function endpoint(point, name, color, below) {
    const px = Math.min(w - 23, Math.max(23, x(point.x)));
    const py = y(point.y) + (below ? 17 : -17);
    dot(point, 5, name === 'Start' ? color : '#ffffff', name === 'Start' ? '#ffffff' : color);
    g.fillStyle = '#ffffff';
    g.fillRect(px - 21, py - 10, 42, 16);
    label(name, px, py + 2, color, 11);
  }
}
function g5Lighting(scenario) {
  const posts = new Set(scenario.routes.flatMap(({ posts }) => posts));
  const g5 = plan.windows.at(-1).name;
  if (posts.has(g5 + ' left post (opposite face)')) return 'has both faces lit on both posts';
  if (posts.has(g5 + ' left post')) return 'has both centre-facing post faces lit';
  return 'has both posts dark';
}

function draw() { drawMap(canvas,scenario,{active,activeStep,curtainZoom,showAnchors,showRoomFeatures:true,showWindowNames:true}); }
if(canvas) {
const scenarioSelect = document.getElementById('scenario-select');
const option = (value, label) => {
  const item = document.createElement('option');
  item.value = value;
  item.textContent = label;
  scenarioSelect.append(item);
};
option('original', 'Original assumption · two continuous strands');
for (const item of guideScenarios) {
  option(scenarioKey(item), scenarioName(item));
}
option('hybrid', 'Dots and Curtain');
function selectScenario(page) {
  scenario = page === 'hybrid' ? plan.hybrid : page === 'original' ? plan.assumption : guideScenarios.find(item => scenarioKey(item) === page);
  if (!scenario) scenario = plan.scenarios.find(item => scenarioKey(item) === String(plan.defaultSets)) ?? plan.scenarios.at(-1);
  scenarioSelect.value = page;
  renderScenario();
}
scenarioSelect.addEventListener('change', () => {
  selectScenario(scenarioSelect.value);
  history.replaceState(null, '', '#' + scenarioSelect.value);
});
function openLinkedScenario() {
  const page = location.hash.slice(1);
  if (!['original', 'hybrid'].includes(page) && !guideScenarios.some(item => scenarioKey(item) === page)) {
    selectScenario(String(plan.defaultSets)); return;
  }
  if (page === 'original') selectScenario('original');
  else if (page === 'hybrid') selectScenario('hybrid');
  else selectScenario(page);
}
window.addEventListener('hashchange', openLinkedScenario);
openLinkedScenario();

new ResizeObserver(draw).observe(canvas);

}
function renderColdRuns() {
  if (!document.getElementById('cold-gap-chart')) return;
  const setups = [['Original assumption', plan.assumption], ...plan.scenarios.map((casePlan) => [scenarioName(casePlan), casePlan]),
    ['G₅ Curtain', plan.hybrid]];
  const runs = setups.filter(([, scenario]) => scenario.benchmark);
  const engines = new Set(runs.map(([, {benchmark}]) =>
    [benchmark.solver, benchmark.version].filter(Boolean).join(' ')));
  document.getElementById('cold-gap-source').textContent = [...engines].join(' · ') + (runs.some(([,s])=>!s.benchmark.coldStart) ? ' · HiGHS runs were supplied with prior feasible routes where available.' : '');
  const host = document.getElementById('cold-gap-chart');
  const table = document.getElementById('cold-gap-runs');
  host.replaceChildren();
  table.replaceChildren();
  const w = Math.max(320, host.clientWidth), h = 230, left = 44, right = w - 17, top = 17, bottom = 188;
  const elapsed = Math.max(1, ...runs.map(([, { benchmark }]) => benchmark.seconds));
  const maxGap = Math.max(1, ...runs.flatMap(([, { benchmark }]) =>
    [...benchmark.samples.map((p) => p.gap), benchmark.finalGap]));
  const x = (t) => left + (right - left) * t / elapsed;
  const y = (gap) => bottom - (bottom - top) * Math.log1p(gap) / Math.log1p(maxGap);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Optimality gap reported by the solver for four fresh runs');
  host.append(svg);
  function draw(name, attrs, parent = svg, value) {
    const part = document.createElementNS(ns, name);
    for (const [key, attr] of Object.entries(attrs)) part.setAttribute(key, attr);
    if (value) part.textContent = value;
    parent.append(part);
    return part;
  }
  for (const gap of [0, .1, 1, 10, 100, 1000].filter((gap) => gap <= maxGap)) {
    draw('line', {x1:left,x2:right,y1:y(gap),y2:y(gap),class:'gap-grid'});
    draw('text', {x:left-5,y:y(gap)+4,'text-anchor':'end'}, svg, gap + '%');
  }
  for (let i=0; i<=4; i++) {
    const t=elapsed*i/4;
    draw('text',{x:x(t),y:bottom+19,'text-anchor':'middle'},svg,Number(t.toFixed(1))+' s');
  }
  const legend = document.createElement('div');
  legend.className = 'gap-legend';
  runs.forEach(([name, { benchmark }], i) => {
    const color = colors[i];
    const points = [...benchmark.samples, {time:benchmark.seconds,gap:benchmark.finalGap}];
    draw('polyline',{points:points.map((p)=>x(p.time)+','+y(p.gap)).join(' '),fill:'none',stroke:color,'stroke-width':2});
    for (const {time,gap} of points) {
      const mark = draw('circle',{cx:x(time),cy:y(gap),r:3.1,fill:color});
      draw('title',{},mark,name+' · '+time+' s · '+gap+'% gap');
    }
    const legendItem = document.createElement('span');
    legendItem.style.setProperty('--series',color);
    legendItem.textContent = name;
    legend.append(legendItem);
    const row = document.createElement('tr');
    for (const cell of [name, benchmark.seconds.toFixed(2)+' s', (benchmark.finalGap>0&&benchmark.finalGap<.01?'<0.01%':Number(benchmark.finalGap.toFixed(2))+'%')+' ('+benchmark.status+')']) {
      const td = document.createElement('td');
      td.textContent = cell;
      row.append(td);
    }
    table.append(row);
  });
  host.append(legend);
}
