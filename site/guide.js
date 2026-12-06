'use strict';
const plan = window.twinklyPlan;
let scenario;
const colors = ['#36e6f8', '#aff765', '#ff70d7', '#ffc76a', '#b2a4ff', '#ff8b79'];
const canvas = document.getElementById('map');
const filters = document.getElementById('filters');
const routeList = document.getElementById('routes');
let active = null, activeStep = null;
const format = (value) => Number(value.toFixed(3)).toLocaleString('en', {maximumFractionDigits:3}) + ' m';
const plain = (p) => p.name || 'the wall corner';

function select(route, step = null) {
  active = route;
  activeStep = step;
  filters.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === route?.id)));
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
  scenario.controllers.forEach((_, owner) => {
    const pair = scenario.routes.filter((route) => route.owner === owner);
    const group = document.createElement('div');
    group.className = 'branch-pair';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', '400 LED set ' + (owner + 1));
    const choose = (route) => {
      select(active === route ? null : route);
      if (active) document.getElementById('route-' + route.id).open = true;
    };
    pair.forEach((route) => {
      const button = document.createElement('button');
      button.dataset.id = route.id;
      button.textContent = route.id;
      button.style.setProperty('--route', colors[scenario.routes.indexOf(route)]);
      button.setAttribute('aria-label', 'Show branch ' + route.id);
      button.addEventListener('click', () => choose(route));
      group.append(button);
    });
    group.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      choose(pair[1]);
    });
    filters.append(group);
  });

  for (const route of scenario.routes) {
  const card = document.createElement('details');
  card.id = 'route-' + route.id;
  card.className = 'route';
  card.style.setProperty('--route', colors[scenario.routes.indexOf(route)]);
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
  card.append(summary, list, anchorList(route));
  routeList.append(card);
}

  const postNames = scenario.routes.flatMap((r) => r.posts).filter((post) => !post.endsWith('(opposite face)'));
  const g8Posts = new Set(postNames.filter((post) => post.startsWith('G8')));
  const g5Posts = new Set(postNames.filter((post) => post.startsWith('G5')));
  const runs = scenario.controllers.map(({ extension }, i) => extension ? 'Set ' + (i + 1) + ' · ' + format(extension) : null).filter(Boolean);
  document.getElementById('scenario-fit').textContent =
    scenario.routes.length + ' branches · ' + g8Posts.size + '/3 G8 posts · ' + g5Posts.size + '/2 G5 posts · ' +
    format(scenario.uncovered) + ' of frame left dark · G5 ' + g5Lighting(scenario) +
    (scenario.sets === 3 ? ' · ' + format(scenario.overlap) + ' of frame repeated · ' + scenario.oppositeFaces + ' posts lit on both faces' : '') +
    (scenario.repeatPosts ? ' · ' + scenario.repeatPosts + ' repeat post passes' : '');
  document.getElementById('power-fit').textContent = runs.length
    ? 'Minimum additional mains reach along the floor: ' + runs.join(', ') + '.'
    : 'Uses the built-in 90 cm mains lead and 140 cm unlit lead per branch.';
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
    li.textContent = anchor.reasons.join(' / ') + ' · ' + (anchor.existing ? 'Use existing' : 'Check / add') +
      ' ' + (anchor.horizontal ? 'horizontal' : 'vertical') + ' anchor · ' + anchor.window + ' · ' +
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
      label(parts[0],x((l+r)/2),21,'#f5f2ff',13);
      if(parts[1])label(parts[1],x((l+r)/2),36,'#bfbad2',10);
    }
  }
  for (const gap of scenario.missing) path([gap.from, gap.to], '#a6a1ba', 1.6, [5, 5], 'butt');
  const corner = plan.cornerX*1000;
  path([{x:corner,y:-10},{x:corner,y:floor+60}],'#555369',1,[3,5]);
  if(x(corner)>33 && x(corner)<w-33) label('corner',x(corner),y(floor)+18,'#bfbad2',10);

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
  if (!active) {
    plan.outlets.forEach((outlet, i) => {
      const plug = { x:outlet.x*1000, y:floor };
      dot(plug,6,'#eae7f4','#10101a');
      label('P'+(i+1),x(plug.x),y(floor)+32,'#ded9ed',11);
    });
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
const gapChart = document.getElementById('gap-chart');
const gapBudget = document.getElementById('gap-budget');
const chartColors = ['#36e6f8', '#ffc76a', '#d2a9ff'];
const hitTimeLimit = plan.scenarios.some(({ benchmark }) => benchmark.status === 'Time limit');
let showBudget = hitTimeLimit;

function formatDuration(seconds) {
  if (seconds < 60) return seconds.toFixed(2) + ' s';
  const rounded = Math.round(seconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const remainder = rounded % 60;
  return [hours ? hours + ' h' : '', minutes ? minutes + ' min' : '',
    remainder ? remainder + ' s' : ''].filter(Boolean).join(' ');
}

function timeTickStep(seconds) {
  return [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900].find((step) => step >= seconds / 6) ?? 1800;
}

function g5Lighting(scenario) {
  const posts = new Set(scenario.routes.flatMap(({ posts }) => posts));
  const g5 = plan.windows.at(-1).name;
  if (posts.has(g5 + ' left post (opposite face)')) return 'has both faces lit on both posts';
  if (posts.has(g5 + ' left post')) return 'has both centre-facing post faces lit';
  return 'has both posts dark';
}

function renderBenchmark() {
  const { timeLimit, displayInterval } = plan.benchmark;
  const results = document.getElementById('benchmark-results');
  const optimizer = plan.scenarios[0].benchmark;
  const settings = document.getElementById('benchmark-settings');
  settings.textContent = 'One run per setup with Gurobi ' + optimizer.version +
    '. The time limit is ' + formatDuration(timeLimit) + ' per scenario'
    + (optimizer.threads ? ', and Gurobi reported ' + optimizer.threads + ' threads' : '') +
    '. Solve times exclude route enumeration and site generation.';
  for (const scenario of plan.scenarios) {
    const { sets, uncovered, benchmark } = scenario;
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    const link = document.createElement('a');
    link.href = '#' + sets;
    link.textContent = sets + ' × 400';
    heading.append(link);
    row.append(heading);
    const g8 = new Set(scenario.routes.flatMap(({ posts }) => posts)
      .filter((post) => post.startsWith('G8') && !post.endsWith('(opposite face)'))).size;
    for (const value of [g8 + ' / 3', format(uncovered), formatDuration(benchmark.seconds),
      benchmark.finalGap.toLocaleString('en', {maximumFractionDigits:2}) + '%' +
        (benchmark.status === 'Time limit' ? ' · limit' : '')]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    results.append(row);
  }
  const preferred = plan.scenarios.find(({ sets }) => sets === 3);
  const outcome = document.getElementById('three-set-result');
  outcome.textContent = 'The 3 × 400 result covers ' +
    (preferred.uncovered === 0 ? 'the entire modeled outer frame' : format(preferred.frameTotal - preferred.uncovered) + ' of outer frame') +
    '. It repeats ' + format(preferred.overlap) + ' of outer frame and uses both faces of ' +
    preferred.oppositeFaces + ' ' + (preferred.oppositeFaces === 1 ? 'post' : 'posts') + '.' +
    ' G5 ' + g5Lighting(preferred) + '.';
  document.getElementById('gap-caption').textContent =
    'Dots are observations in Gurobi’s log and diamonds mark the final reported gaps. ' +
    'The lines join observations to guide the eye. Progress times are reported to whole seconds, at a nominal ' +
    displayInterval + ' s display interval. Each trace starts when Gurobi first reports a finite gap and ends when that run stops. ' +
    'The vertical axis uses a compressed scale to keep small gaps visible.';
}

function drawGapChart() {
  const width = Math.round(gapChart.clientWidth);
  if (!width) return;
  const height = 256, left = 52, right = width - 17, top = 15, bottom = height - 40;
  const { timeLimit } = plan.benchmark;
  const last = Math.max(...plan.scenarios.map(({ benchmark }) => benchmark.seconds));
  const early = Math.max(...plan.scenarios.filter(({ sets }) => sets < 3).map(({ benchmark }) => benchmark.seconds));
  const zoomedTime = hitTimeLimit ? early : last;
  const stride = timeTickStep(zoomedTime);
  const zoomEnd = Math.ceil(zoomedTime / stride) * stride;
  const horizon = showBudget ? Math.max(last, timeLimit) : zoomEnd;
  const xStep = showBudget ? timeTickStep(timeLimit) : stride;
  const axisTime = (seconds) => xStep < 60 ? seconds + ' s' : seconds / 60 + ' min';
  const maxGap = Math.max(1, ...plan.scenarios.flatMap(({ benchmark }) =>
    [...benchmark.samples.map(({ gap }) => gap), benchmark.finalGap]));
  const yTicks = [0, 1, 10, 100, 1000, 10000].filter((gap) => gap <= maxGap);
  const yLimit = Math.log10(1 + maxGap * 1.15);
  const x = time => left + (right - left) * time / horizon;
  const y = gap => bottom - (bottom - top) * Math.log10(1 + gap) / yLimit;
  const svg = (name, attrs = {}, target = null, content = '') => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    if (content) element.textContent = content;
    if (target) target.append(element);
    return element;
  };
  const chart = svg('svg', { viewBox: '0 0 ' + width + ' ' + height, role: 'img',
    'aria-label': 'Gurobi optimality gap by elapsed time for each of the three lighting scenarios' });
  for (const gap of yTicks) {
    svg('line', { x1:left, x2:right, y1:y(gap), y2:y(gap), class:'gap-grid' },chart);
    svg('text', { x:left - 6, y:y(gap) + 4, 'text-anchor':'end' },chart,gap + '%');
  }
  for (let time = 0; time <= horizon; time += xStep) {
    svg('line', { x1:x(time), x2:x(time), y1:top, y2:bottom, class:'gap-grid' },chart);
    svg('text', { x:x(time), y:bottom + 17, 'text-anchor':'middle' },chart,axisTime(time));
  }
  if (showBudget) {
    svg('line', { x1:x(timeLimit), x2:x(timeLimit), y1:top, y2:bottom, class:'gap-limit' },chart);
  }
  svg('text', { x:(left + right) / 2, y:height - 3, 'text-anchor':'middle' },chart,'Elapsed Gurobi time');
  plan.scenarios.forEach(({ sets, benchmark }, i) => {
    const observations = benchmark.samples.filter(({ time }) => time <= horizon);
    const finished = benchmark.seconds <= horizon;
    const samples = finished ? [...observations, { time:benchmark.seconds, gap:benchmark.finalGap }] : observations;
    const color = chartColors[i];
    const line = samples.map(({ time, gap }) => x(time) + ',' + y(gap)).join(' ');
    svg('polyline', { points:line, fill:'none', stroke:color, 'stroke-width':2 },chart);
    for (const { time, gap } of observations) {
      const dot = svg('circle', { cx:x(time), cy:y(gap), r:2.2, fill:color },chart);
      svg('title', {},dot,sets + ' × 400 · ' + time + ' s · ' + gap + '% gap');
    }
    if (!finished) return;
    const fx = x(benchmark.seconds), fy = y(benchmark.finalGap), r = 4.5;
    const diamond = svg('polygon', { points:[fx,fy-r,fx+r,fy,fx,fy+r,fx-r,fy].join(' '), fill:color },chart);
    svg('title', {},diamond,sets + ' × 400 · ' + benchmark.seconds.toFixed(2) + ' s · ' + benchmark.finalGap + '% final gap');
  });
  const legend = document.createElement('div');
  legend.className = 'gap-legend';
  plan.scenarios.forEach(({ sets }, i) => {
    const key = document.createElement('span');
    key.style.setProperty('--series', chartColors[i]);
    key.textContent = sets + ' × 400';
    legend.append(key);
  });
  if (showBudget) {
    const limit = document.createElement('span');
    limit.className = 'limit-key';
    limit.textContent = formatDuration(timeLimit) + ' limit';
    legend.append(limit);
  }
  gapChart.replaceChildren(chart, legend);
}

function updateGapButton() {
  gapBudget.setAttribute('aria-pressed', String(!showBudget));
  gapBudget.textContent = showBudget ? 'Zoom to solve times' : 'Show full time limit';
  if (showBudget && hitTimeLimit) gapBudget.textContent = 'Zoom in on early progress';
}
gapBudget.addEventListener('click', () => {
  showBudget = !showBudget;
  updateGapButton();
  drawGapChart();
});
updateGapButton();
renderBenchmark();
new ResizeObserver(drawGapChart).observe(gapChart);

const tabs = [...document.querySelectorAll('[role=tab]')];
const scenarioPanel = document.getElementById('scenario-panel');
const aboutPanel = document.getElementById('about-panel');
function switchTab(tab, updateLink = true) {
  if (updateLink) history.replaceState(null, '', '#' + tab.dataset.page);
  for (const button of tabs) {
    button.tabIndex = button === tab ? 0 : -1;
    button.setAttribute('aria-selected', String(button === tab));
  }
  const about = tab.dataset.page === 'about';
  aboutPanel.hidden = !about;
  scenarioPanel.hidden = about;
  if (about) {
    drawGapChart();
    return;
  }
  scenario = plan.scenarios.find(({ sets }) => sets === Number(tab.dataset.page));
  scenarioPanel.setAttribute('aria-labelledby', tab.id);
  renderScenario();
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => switchTab(tab));
  tab.addEventListener('keydown', (event) => {
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const target = tabs[(next + tabs.length) % tabs.length];
    switchTab(target);
    target.focus();
  });
});
function openLinkedTab() {
  const page = location.hash.slice(1) || String(plan.defaultSets);
  switchTab(tabs.find((tab) => tab.dataset.page === page)
    ?? tabs.find((tab) => Number(tab.dataset.page) === plan.defaultSets), false);
}
window.addEventListener('hashchange', openLinkedTab);
openLinkedTab();
new ResizeObserver(draw).observe(canvas);
