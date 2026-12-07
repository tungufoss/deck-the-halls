'use strict';
const plan = window.twinklyPlan;
let scenario;
const colors = ['#36e6f8', '#aff765', '#ff70d7', '#ffc76a', '#b2a4ff', '#ff8b79'];
const canvas = document.getElementById('map');
const filters = document.getElementById('filters');
const routeList = document.getElementById('routes');
const branchPlug = document.getElementById('branch-plug');
let active = null, activeStep = null, curtainZoom = false, showAnchors = false;
const format = (value) => Number(value.toFixed(3)).toLocaleString('en', {maximumFractionDigits:3}) + ' m';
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
    ? 'Strand ' + strandText(route.id) + ' → P' + (scenario.controllers[route.owner].source + 1) + ' · ' + route.outlet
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
    const plug = 'P' + (source + 1);
    const control = document.createElement('div');
    control.className = 'branch-control';
    const plugLabel = document.createElement('span');
    plugLabel.className = 'branch-plug-label';
    plugLabel.textContent = 'Plug ' + plug;
    const group = document.createElement('div');
    group.className = 'branch-pair';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', (pair.length === 1 ? 'Strand ' : 'Strands ') +
      pair.map((route) => strandText(route.id)).join(' and ') + ' · plug ' + plug);
    const choose = (route) => {
      select(active === route ? null : route);
      if (active) document.getElementById('route-' + route.id).open = true;
    };
    pair.forEach((route) => {
      const button = document.createElement('button');
      button.dataset.id = route.id;
      renderStrandId(button, route.id);
      button.style.setProperty('--route', colors[scenario.routes.indexOf(route)]);
      button.setAttribute('aria-label', 'Show strand ' + strandText(route.id) + ' from plug ' + plug);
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
    plugLabel.textContent = 'Plug P' + (scenario.curtain.source + 1);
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

  const anchors = document.createElement('button');
  anchors.type = 'button';
  anchors.textContent = showAnchors ? 'Hide anchors' : 'Show anchors';
  anchors.setAttribute('aria-pressed', String(showAnchors));
  anchors.addEventListener('click', () => {
    showAnchors = !showAnchors;
    anchors.textContent = showAnchors ? 'Hide anchors' : 'Show anchors';
    anchors.setAttribute('aria-pressed', String(showAnchors));
    draw();
  });
  filters.append(anchors);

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
  title.textContent = 'P' + (scenario.controllers[route.owner].source + 1) + ' · ' + route.outlet;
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
  card.append(summary, list, anchorList(route));
  routeList.append(card);
}

  const postNames = scenario.routes.flatMap((r) => r.posts).filter((post) => !post.endsWith('(opposite face)'));
  const g8Posts = new Set(postNames.filter((post) => post.startsWith('G8')));
  const g5Posts = new Set(postNames.filter((post) => post.startsWith('G5')));
  const runs = scenario.controllers.map(({ extension }, i) => extension ? 'Set ' + (i + 1) + ' · ' + format(extension) : null).filter(Boolean);
  document.getElementById('scenario-fit').textContent =
    (scenario.originalAssumption ? 'Hypothetical · two continuous strands' : scenario.routes.length + ' branches') +
    ' · ' + g8Posts.size + '/3 G8 posts · ' +
    (scenario.curtain ? format(scenario.uncovered) + ' of G8 frame dark · One curtain on G5' :
      g5Posts.size + '/2 G5 posts · ' + format(scenario.uncovered) + ' of frame left dark · G5 ' + g5Lighting(scenario)) +
    (scenario.sets === 3 ? ' · ' + format(scenario.overlap) + ' of frame repeated · ' + scenario.oppositeFaces + ' posts lit on both faces' : '') +
    (scenario.repeatPosts ? ' · ' + scenario.repeatPosts + ' repeat post passes' : '');
  document.getElementById('power-fit').textContent = runs.length
    ? 'Minimum additional mains reach along the floor: ' + runs.join(', ') + '.'
    : scenario.originalAssumption
      ? format(plan.originalStrand.length) + ' lit cable per strand · up to ' + format(plan.originalStrand.lead) +
        ' from each plug to the first LED · no splitters.'
      : 'Dots leads modeled at ' + format(plan.powerLead) + ' to the splitter and ' + format(scenario.branchLeadUsed ?? plan.branchLead) + ' per branch.';
  const curtainFit = document.getElementById('curtain-fit');
  curtainFit.hidden = !scenario.curtain;
  if (scenario.curtain) {
    const { required, shortage, side, source } = scenario.curtain;
    curtainFit.textContent = 'C (Curtain) → P' + (source + 1) + ' · hangs from the fixed top frame. Feed at the ' + side +
      ' side. Lead path ' + format(required) + ' · ' + format(plan.curtain.lead) + ' supplied' +
      (shortage ? ' · ' + format(shortage) + ' extra reach shown in amber.' : '.');
  }
  for (const gap of scenario.missing) {
    const li = document.createElement('li');
    li.textContent = gap.window + ' · ' + gap.label + ' · ' + plain(gap.from) +
      ' to ' + plain(gap.to) + ' (' + format(gap.length) + ')';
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
    li.textContent = anchor.reasons.join(' / ') + ' · ' + (anchor.horizontal ? 'Horizontal' : 'Vertical') +
      (anchor.corner ? ' clip at planned corner · ' : ' clip · ') + anchor.window + ' · ' +
      Math.round(anchor.offset * 100) + ' cm from left edge, ' + Math.round(anchor.height * 100) + ' cm above floor';
    list.append(li);
  }
  details.append(summary, list);
  return details;
}

function draw() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  const allEnd = Math.max(plan.windows.at(-1).x + plan.windows.at(-1).width, ...plan.outlets.map((o) => o.x))*1000;
  const allStart = Math.min(0, ...plan.outlets.map((o) => o.x))*1000;
  const selectedSource = active ? scenario.controllers[active.owner].source : null;
  const pointSet = active ? [
    { x: plan.outlets[selectedSource].x * 1000 }, ...active.leadPoints,
    ...active.steps.flatMap((s) => [s.from, s.to])
  ] : [];
  const lower = curtainZoom ? scenario.curtain.left - 300 : active ? Math.max(allStart-300, Math.min(...pointSet.map((p) => p.x))-400) : allStart-180;
  const upper = curtainZoom ? allEnd + 180 : active ? Math.min(allEnd+300, Math.max(...pointSet.map((p) => p.x))+400) : allEnd+180;
  const floor = plan.floorY*1000;
  const top = 28;
  const scale = Math.min((w-26)/(upper-lower), (h-top-14)/floor);
  const x = (v) => (w-(upper-lower)*scale)/2 + (v-lower)*scale;
  const y = (v) => top+v*scale;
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
      const halfPost = (f.postWidth ?? plan.postWidth)*500;
      const left = l+post*1000-halfPost;
      g.fillStyle='#454960';
      g.fillRect(x(left),y(0),Math.max(1,x(left+2*halfPost)-x(left)),y(b)-y(0));
    }
    const opening = plan.opening;
    if (opening) {
      const opensRight = (f.openingSide ?? opening.side) === 'right';
      const openingLeft = opensRight ? r - opening.width * 1000 : l;
      const openingRight = opensRight ? r : l + opening.width * 1000;
      const top = opening.top*1000;
      const bottom = top + opening.height*1000;
      for (const rail of [top, bottom]) {
        path([{x:openingLeft,y:rail},{x:openingRight,y:rail}],'#60647a',1.3);
      }
      const inset = Math.min(3, (y(bottom)-y(top))/4);
      g.strokeStyle='#60647a'; g.lineWidth=1;
      g.strokeRect(x(openingLeft)+inset,y(top)+inset,x(openingRight)-x(openingLeft)-2*inset,y(bottom)-y(top)-2*inset);
    }
    if (x((l+r)/2) > 30 && x((l+r)/2) < w-30) {
      const parts=f.name.split(' ');
      label(parts[0],x((l+r)/2),10,'#f5f2ff',13);
      if(parts[1])label(parts[1],x((l+r)/2),23,'#bfbad2',10);
    }
  }
  for (const gap of scenario.missing) path([gap.from, gap.to], '#a6a1ba', 1.6, [5, 5], 'butt');
  const corner = plan.cornerX*1000;
  path([{x:corner,y:-10},{x:corner,y:floor+60}],'#555369',1,[3,5]);
  if(x(corner)>33 && x(corner)<w-33) label('corner',x(corner),Math.min(h-4,y(floor)+18),'#bfbad2',10);

  for (const route of active ? [active] : scenario.routes) {
    const color=colors[scenario.routes.indexOf(route)];
    const alphaStep=(i)=>activeStep===null || activeStep===i ? 1 : .25;
    g.globalAlpha=alphaStep(-1);
    const controller = scenario.controllers[route.owner];
    const supply = plan.outlets[controller.source].x * 1000;
    path([{x:supply,y:floor},{x:controller.plug,y:floor},{x:controller.x,y:floor}],color,1,[2,5]);
    path(route.leadPoints,color,1.7,[4,4]);
    route.steps.forEach((s,i)=>{
      const points=[s.from,...s.via,s.to];
      g.globalAlpha=alphaStep(i);
      if (s.tucked) {
        if (activeStep === i) path(points,'#a6a1ba',2,[],'butt');
        return;
      }
      path(points,color,activeStep===i ? 5 : 3,[],'butt');
      if (active) {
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
  if (scenario.curtain && !active) {
    const curtain = scenario.curtain;
    const color = '#92e2c0';
    path([{x:curtain.left,y:curtain.top},{x:curtain.right,y:curtain.top}], color, 2);
    for (const drop of curtain.drops) {
      path([{x:drop.x,y:curtain.top},{x:drop.x,y:curtain.bottom}], '#638c82', 0.7);
      for (const led of drop.leds) dot({x:drop.x,y:led}, Math.min(2, Math.max(.8, scale*13)), color);
    }
    const split = curtain.extensionSegment + 1;
    path([curtain.extensionEnd, ...curtain.leadPath.slice(split)], color, 2, [4,3]);
    if (curtain.shortage) path([...curtain.leadPath.slice(0, split), curtain.extensionEnd], '#ffc76a', 2.8, [3,2]);
  }
  plan.outlets.forEach((outlet, i) => {
    if (active && i !== selectedSource) return;
    const plug = { x: outlet.x * 1000, y: floor };
    const px = x(plug.x), py = y(plug.y);
    if (active) {
      const color = colors[scenario.routes.indexOf(active)];
      g.fillStyle = '#10101a';
      g.fillRect(px - 5, py - 5, 10, 10);
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.strokeRect(px - 5, py - 5, 10, 10);
      label('P' + (i + 1), px, py + 32, color, 12);
    } else {
      dot(plug,6,'#eae7f4','#10101a');
      label('P' + (i + 1), px, py + 32, '#ded9ed', 11);
    }
  });
  if (showAnchors) {
    const routeAnchors = (active ? [active] : scenario.routes).flatMap((route) => route.anchors);
    for (const anchor of plan.cornerAnchors) {
      g.strokeStyle = '#f4f3fa';
      g.lineWidth = 1.25;
      g.strokeRect(x(anchor.x)-4,y(anchor.y)-4,8,8);
    }
    for (const anchor of routeAnchors) {
      const dx = anchor.horizontal ? 6 : 0;
      const dy = anchor.horizontal ? 0 : 6;
      g.beginPath();
      g.moveTo(x(anchor.x)-dx,y(anchor.y)-dy);
      g.lineTo(x(anchor.x)+dx,y(anchor.y)+dy);
      g.strokeStyle = '#f4f3fa';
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
    g.strokeStyle = '#10101a';
    g.lineWidth = 1;
    g.stroke();
  }
  function endpoint(point, name, color, below) {
    const px = Math.min(w - 23, Math.max(23, x(point.x)));
    const py = y(point.y) + (below ? 17 : -17);
    dot(point, 5, name === 'Start' ? color : '#10101a', name === 'Start' ? '#10101a' : color);
    g.fillStyle = '#10101a';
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

const scenarioSelect = document.getElementById('scenario-select');
const option = (value, label) => {
  const item = document.createElement('option');
  item.value = value;
  item.textContent = label;
  scenarioSelect.append(item);
};
option('original', 'Original assumption · two continuous strands');
for (const item of plan.scenarios) {
  const name = item.sets + ' Dots ' + (item.sets === 1 ? 'set' : 'sets');
  option(String(item.sets), name + (item.sets === plan.defaultSets ? ' · My installation' : ''));
}
option('hybrid', 'Dots and Curtain');
function selectScenario(page) {
  scenario = page === 'hybrid' ? plan.hybrid : page === 'original' ? plan.assumption : plan.scenarios.find(({ sets }) => sets === Number(page));
  if (!scenario) scenario = plan.scenarios.find(({ sets }) => sets === plan.defaultSets) ?? plan.scenarios.at(-1);
  scenarioSelect.value = page;
  renderScenario();
}
scenarioSelect.addEventListener('change', () => {
  selectScenario(scenarioSelect.value);
  history.replaceState(null, '', '#' + scenarioSelect.value);
});
function openLinkedScenario() {
  const page = location.hash.slice(1);
  if (!['original', 'hybrid'].includes(page) && !plan.scenarios.some(({ sets }) => String(sets) === page)) {
    selectScenario(String(plan.defaultSets)); return;
  }
  if (page === 'original') selectScenario('original');
  else if (page === 'hybrid') selectScenario('hybrid');
  else selectScenario(page);
}
window.addEventListener('hashchange', openLinkedScenario);
openLinkedScenario();
renderColdRuns();
new ResizeObserver(draw).observe(canvas);

function renderColdRuns() {
  if (!document.getElementById('cold-gap-chart')) return;
  const setups = [['Original assumption', plan.assumption], ...plan.scenarios.map((casePlan) => [casePlan.sets + ' × 400', casePlan]),
    ['G5 Curtain', plan.hybrid]];
  const runs = setups.filter(([, scenario]) => scenario.benchmark.coldStart);
  const engines = new Set(runs.map(([, {benchmark}]) =>
    [benchmark.solver, benchmark.version].filter(Boolean).join(' ')));
  document.getElementById('cold-gap-source').textContent = [...engines].join(' · ');
  const allocation = document.getElementById('light-allocation');
  const leads = document.getElementById('lead-accounting');
  if (allocation) {
    allocation.replaceChildren();
    const plans = [['Original assumption', plan.assumption],
      ...plan.scenarios.map((item) => [item.sets + ' Dots sets', item]),
      ['Dots + Curtain', plan.hybrid]];
    for (const [name, item] of plans) {
      const row = document.createElement('tr');
      const values = [name, item.unlit, item.overlit, item.coverage];
      values.forEach((value, index) => {
        const cell = document.createElement(index ? 'td' : 'th');
        if (!index) cell.scope = 'row';
        cell.textContent = index ? Number(value ?? 0).toFixed(2) : value;
        row.append(cell);
      });
      allocation.append(row);
    }
    if (leads) {
      const accounting = [['Original assumption', plan.assumption],
        ...plan.scenarios.map((item) => [item.sets + ' Dots sets', item]), ['Dots + Curtain', plan.hybrid]];
      const totals = accounting.map(([name, item]) => `${name}: ${item.totalLightLength.toFixed(2)} m LEDs + ${item.leadLength.toFixed(2)} m leads = ${item.totalCableLength.toFixed(2)} m total`).join('; ');
      leads.textContent = `Leads can be bundled; LED metres are allocated separately as unlit, repeated (overlit), or uniquely covered. ${totals}. Curtain lit length uses 20 drops × 19 LED intervals × 8 cm.`;
    }
  }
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
    for (const cell of [name, benchmark.seconds.toFixed(2)+' s', Number(benchmark.finalGap.toFixed(2))+'%']) {
      const td = document.createElement('td');
      td.textContent = cell;
      row.append(td);
    }
    table.append(row);
  });
  host.append(legend);
}
