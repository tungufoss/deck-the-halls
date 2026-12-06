import { mkdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const config = JSON.parse(readFileSync(join(root, 'measurements.json'), 'utf8'));
const { windows, outlets, branchLength, reserve, floorY, postWidth, frameInset, powerLead, branchLead } = config;
const mm = (metres) => Math.round(metres * 1000);
const m = (millimetres) => millimetres / 1000;
const point = (x, y, name = '') => ({ x: mm(x), y: mm(y), name });
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const floor = (x) => ({ x, y: mm(floorY) });
if (!Number.isFinite(floorY) || windows.some(({ height }) => height > floorY)) {
  throw new Error('Set floorY to the distance from the top of the frames down to the floor.');
}
const nodes = [], edges = [];
let required = 0, posts = 0;

function connect(from, to, label, window = '', kind = 'wall', via = []) {
  const bit = kind === 'frame' || kind === 'post' ? 1n << BigInt(required + posts) : 0n;
  required += Number(kind === 'frame');
  posts += Number(kind === 'post');
  const length = [from, ...via, to].slice(1).reduce(
    (sum, p, i) => sum + distance([from, ...via][i], p), 0);
  const edge = { from, to, label, window, kind, length, bit, via };
  edges.push(edge);
  from.links.push({ edge, next: to, reverse: false });
  to.links.push({ edge, next: from, reverse: true });
}
function corner(window, dx, dy, name) {
  const node = { ...point(window.x + dx, dy, name), id: nodes.length, links: [], window: window.name };
  nodes.push(node);
  return node;
}

const frames = windows.map((window) => {
  const { width, height, post, name } = window;
  const halfPost = (window.postWidth ?? postWidth) / 2;
  const left = frameInset, right = width - frameInset;
  const top = frameInset, bottom = height - frameInset;
  const tl = corner(window, left, top, 'inside top left');
  const tr = corner(window, right, top, 'inside top right');
  const bl = corner(window, left, bottom, 'inside bottom left');
  const br = corner(window, right, bottom, 'inside bottom right');
  const access = [];
  for (const [side, x, start, end, cuts] of [
    ['Left', left, tl, bl, window.leftJambCuts],
    ['Right', right, tr, br, window.rightJambCuts],
  ]) {
    const intermediates = (cuts ?? []).map((y) =>
      corner(window, x, y, y.toFixed(2) + ' m below the top of the ' + side.toLowerCase() + ' frame'));
    const jamb = [start, ...intermediates, end];
    jamb.slice(1).forEach((node, i) => connect(jamb[i], node, side + ' jamb', name, 'frame'));
    access.push(...intermediates);
  }

  const centers = post === null ? window.optionalPosts ?? [] : [post];
  const stops = [...new Set([...(window.railCuts ?? []), ...centers])].sort((a, b) => a - b);
  const rails = [
    ['Top', top, tl, tr],
    ['Bottom', bottom, bl, br],
  ].map(([rail, y, start, end]) => {
    let previous = start;
    const faces = new Map();
    for (const position of stops) {
      if (!centers.includes(position)) {
        const cut = corner(window, position, y, position.toFixed(2) + ' m from the left frame on the ' + rail.toLowerCase() + ' rail');
        connect(previous, cut, rail + ' rail', name, 'frame');
        access.push(cut);
        previous = cut;
        continue;
      }
      const postName = post !== null ? 'post' : position === centers[0] ? 'left post' : 'right post';
      const leftFace = corner(window, position - halfPost, y, rail.toLowerCase() + ' of the left face of the ' + postName);
      const rightFace = corner(window, position + halfPost, y, rail.toLowerCase() + ' of the right face of the ' + postName);
      connect(previous, leftFace, rail + ' rail', name, 'frame');
      connect(leftFace, rightFace, 'Tuck cable across the ' + rail.toLowerCase() + ' end of the ' + postName, name, 'crossing');
      faces.set(position, { leftFace, rightFace });
      if (rail === 'Top') {
        leftFace.horizontalAnchor = true;
        rightFace.horizontalAnchor = true;
      }
      if (post === null) access.push(leftFace, rightFace);
      previous = rightFace;
    }
    connect(previous, end, rail + ' rail', name, 'frame');
    return faces;
  });
  centers.forEach((position, i) => {
    const side = post === null && i === 0 ? 'rightFace' : 'leftFace';
    const label = post === null ? (i === 0 ? 'Left post' : 'Right post') : 'Post';
    rails[0].get(position)[side].verticalAnchor = true;
    rails[1].get(position)[side].verticalAnchor = true;
    connect(rails[0].get(position)[side], rails[1].get(position)[side], label, name, 'post');
  });
  return { tl, tr, bl, br, access };
});

for (let i = 1; i < frames.length; i++) {
  const left = frames[i - 1], right = frames[i];
  const label = i === frames.length - 1 ? 'Around the room corner at floor level' : 'Across the floor between windows';
  const via = [left.br, right.bl].filter((node) => node.y !== mm(floorY)).map((node) => floor(node.x));
  connect(left.br, right.bl, label, '', 'wall', via);
}

function existingAnchor(node, other) {
  return node.y === other.y ? !!node.horizontalAnchor : !!node.verticalAnchor;
}

function candidates() {
  const routes = [];
  for (const frame of frames) {
    for (const start of [frame.tl, frame.tr, frame.bl, frame.br, ...frame.access]) {
      const reach = mm(branchLead) - (mm(floorY) - start.y);
      if (reach < 0) continue;
      const options = new Map(), settled = new Map();
      function walk(at, mask, length, steps) {
        if (length > mm(branchLength - reserve)) return;
        const key = mask * BigInt(nodes.length) + BigInt(at.id);
        if ((settled.get(key) ?? Infinity) <= length) return;
        settled.set(key, length);
        if (mask) {
          const last = steps.at(-1);
          const first = steps[0];
          const added = Number(!existingAnchor(start, first.via[0] ?? first.to)) +
            Number(!existingAnchor(at, last.via.at(-1) ?? last.from));
          const score = added * (mm(branchLength) + 1) + length;
          if ((options.get(mask)?.score ?? Infinity) > score) {
            options.set(mask, { start, reach, mask, length, steps, added, score });
          }
        }
        for (const { edge, next, reverse } of at.links) {
          if (edge.kind === 'post' && ((mask & edge.bit) || (edge.label === 'Post' && reverse))) continue;
          const via = reverse ? [...edge.via].reverse() : edge.via;
          const step = { from: at, to: next, via, length: edge.length, label: edge.label,
            window: edge.window, tucked: edge.kind === 'crossing' };
          walk(next, mask | edge.bit, length + edge.length, [...steps, step]);
        }
      }
      walk(start, 0n, 0, []);
      routes.push(...options.values());
    }
  }
  return routes;
}

const frameEdges = edges.filter((edge) => edge.kind === 'frame');
const postEdges = edges.filter((edge) => edge.kind === 'post');
const g5 = windows.at(-1).name;
const inWindow = (window) => [...frameEdges, ...postEdges]
  .filter((edge) => edge.window === window).reduce((mask, edge) => mask | edge.bit, 0n);
const g5Mask = inWindow(g5);
const g8Mask = windows.slice(0, -1).reduce((mask, window) => mask | inWindow(window.name), 0n);
const allRoutes = candidates();
const coords = ({ x, y, name }) => ({ x, y, name });
const maxX = mm(windows.at(-1).x + windows.at(-1).width + branchLead);
const minX = Math.min(...outlets.map((outlet) => mm(outlet.x))) - mm(branchLead);
const bigM = maxX - minX + mm(branchLead);

function branchAnchors(steps) {
  const anchors = new Map();
  function mark(node, other, window, reason) {
    window ||= node.window;
    const horizontal = node.y === other.y;
    const key = node.id + (horizontal ? 'h' : 'v');
    if (!anchors.has(key)) {
      const frame = windows.find(({ name }) => name === window);
      anchors.set(key, { ...coords(node), window, horizontal, existing: existingAnchor(node, other),
        offset: m(node.x - mm(frame.x)), height: m(mm(floorY) - node.y), reasons: [] });
    }
    anchors.get(key).reasons.push(reason);
  }
  for (const [i, step] of steps.entries()) {
    const previous = steps[i - 1];
    const next = steps[i + 1];
    const after = step.via[0] ?? step.to;
    const before = step.via.at(-1) ?? step.from;
    if (!previous) mark(step.from, after, step.window, 'Start');
    if (!next) mark(step.to, before, step.window, 'End');
    if (step.tucked) {
      mark(step.from, after, step.window, 'Post crossing');
      mark(step.to, before, step.window, 'Post crossing');
    }
    if (next) {
      const onward = next.via[0] ?? next.to;
      const turn = (step.to.y === before.y) !== (next.from.y === onward.y);
      if (turn || step.window !== next.window) {
        mark(step.to, before, step.window, 'Turn');
        mark(next.from, onward, next.window, 'Turn');
      }
    }
  }
  return [...anchors.values()].map((anchor) => ({ ...anchor, reasons: [...new Set(anchor.reasons)] }));
}

function solve({ sets, outlets: sources }) {
  const options = sources.flatMap((_, owner) => allRoutes
    .filter(({ mask }) => sets !== 1 || !(mask & g5Mask) || !(mask & g8Mask))
    .map((route) => ({ ...route, owner })));
  const variables = options.map((_, i) => 'r' + i);
  const rules = [], bounds = [], binary = [...variables];
  const term = (predicate) => options.flatMap((option, i) => predicate(option) ? [variables[i]] : []);
  const linear = (name, terms, relation) => {
    if (!terms.length) throw new Error('No terms for ' + name);
    rules.push(' ' + name + ': ' + terms.join(' + ') + ' ' + relation);
  };

  for (const [owner, source] of sources.entries()) {
    const outlet = mm(outlets[source].x);
    const split = 's' + owner;
    const extension = 'e' + owner;
    linear('controller_' + owner, term((o) => o.owner === owner), '= 2');
    bounds.push(' ' + minX + ' <= ' + split + ' <= ' + maxX);
    rules.push(' ext_right_' + owner + ': ' + split + ' - ' + extension + ' <= ' + (outlet + mm(powerLead)));
    rules.push(' ext_left_' + owner + ': - ' + split + ' - ' + extension + ' <= ' + (mm(powerLead) - outlet));
    const starts = new Map();
    options.forEach((option, i) => {
      if (option.owner !== owner) return;
      if (!starts.has(option.start)) starts.set(option.start, { reach: option.reach, vars: [] });
      starts.get(option.start).vars.push(variables[i]);
    });
    for (const [start, { reach, vars }] of starts) {
      const use = 'u' + owner + '_' + start.id;
      binary.push(use);
      linear('starts_' + owner + '_' + start.id, vars, '- 2 ' + use + ' <= 0');
      rules.push(' right_' + owner + '_' + start.id + ': ' + split + ' + ' + bigM + ' ' + use + ' <= ' + (start.x + reach + bigM));
      rules.push(' left_' + owner + '_' + start.id + ': - ' + split + ' + ' + bigM + ' ' + use + ' <= ' + (reach - start.x + bigM));
    }
  }
  if (sets === 1) {
    linear('g8_branch', term((o) => o.mask & g8Mask), '= 1');
    linear('g5_branch', term((o) => o.mask & g5Mask), '= 1');
  }

  // Integer bounds make each objective level dominate all subsequent levels.
  const lengthBound = 2 * sets * mm(branchLength) + 1;
  const extensionWeight = lengthBound * (4 * sets + 1);
  const optionalWeight = sets * (bigM + 1) * extensionWeight + lengthBound;
  const frameWeight = 4 * optionalWeight;
  const g8Weight = (frameEdges.reduce((length, edge) => length + edge.length, 0) + 1) * frameWeight;
  const objective = options.map(({ length, added }, i) => '+ ' + (length + lengthBound * added) + ' ' + variables[i]);
  objective.push(...sources.map((_, i) => '+ ' + extensionWeight + ' e' + i));
  for (const [i, edge] of frameEdges.entries()) {
    const name = 'f' + i;
    const terms = term((o) => o.mask & edge.bit);
    binary.push(name);
    if (terms.length) linear('covered_' + i, terms, '- ' + name + ' >= 0');
    else rules.push(' covered_' + i + ': ' + name + ' = 0');
    objective.push('- ' + edge.length * frameWeight + ' ' + name);
  }
  for (const [i, edge] of postEdges.entries()) {
    const terms = term((o) => o.mask & edge.bit);
    if (!terms.length) continue;
    linear('post_' + i, terms, '<= 1');
    const priority = edge.label === 'Post' ? g8Weight : optionalWeight * (edge.label === 'Right post' ? 2 : 1);
    objective.push(...terms.map((name) => '- ' + priority + ' ' + name));
  }
  const model = [
    'Minimize', ' route_cost: ' + objective.join('\n  '), 'Subject To',
    ...rules.flatMap((line) => line.match(/.{1,170}(?:\s|$)/g)),
    'Bounds', ...bounds, 'Binary', ...binary.map((name) => ' ' + name), 'End', '',
  ].join('\n');
  const folder = mkdtempSync(join(tmpdir(), 'twinkly-'));
  let values;
  try {
    const modelFile = join(folder, 'route.lp'), resultFile = join(folder, 'route.sol');
    writeFileSync(modelFile, model);
    const run = spawnSync('gurobi_cl', ['LogFile=', 'MIPGap=0', 'ResultFile=' + resultFile, modelFile], { encoding: 'utf8', cwd: folder });
    if (run.error) throw run.error;
    if (run.status !== 0 || !run.stdout.includes('Optimal solution found')) {
      throw new Error('Gurobi failed for ' + sets + ' set(s).\n' + (run.stdout + run.stderr).split('\n').slice(-22).join('\n'));
    }
    values = new Map(readFileSync(resultFile, 'utf8').split(/\r?\n/).filter((line) => /^[a-z]/.test(line))
      .map((line) => line.trim().split(/\s+/)).map(([name, value]) => [name, Number(value)]));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  const selected = options.filter((_, i) => values.get(variables[i]) > .5)
    .sort((a, b) => a.owner - b.owner || a.start.x - b.start.x || a.steps.at(-1).to.x - b.steps.at(-1).to.x);
  const controllers = sources.map((source, owner) => {
    const x = Math.round(values.get('s' + owner));
    const outlet = mm(outlets[source].x);
    const plug = outlet + Math.sign(x - outlet) * Math.max(0, Math.abs(x - outlet) - mm(powerLead));
    return { source, x, plug, extension: m(Math.abs(plug - outlet)) };
  });
  if (controllers.some((_, owner) => selected.filter((r) => r.owner === owner).length !== 2) ||
      postEdges.some((edge) => selected.filter((route) => route.mask & edge.bit).length > 1)) {
    throw new Error('Gurobi returned an invalid selection.');
  }
  const missing = frameEdges.filter((edge) => !selected.some((route) => route.mask & edge.bit))
    .map(({ from, to, window, label, length }) => ({ from: coords(from), to: coords(to), window, label, length: m(length) }));
  const routes = selected.map(({ owner, start, reach, length, mask, steps }, i) => {
    const { x, source } = controllers[owner];
    if (Math.abs(start.x - x) > reach) throw new Error('Branch lead is too short.');
    return {
      id: String.fromCharCode(65 + i), owner, outlet: outlets[source].name,
      posts: postEdges.filter((e) => mask & e.bit).map((e) => e.label === 'Post' ? e.window : e.window + ' ' + e.label.toLowerCase()),
      length: m(length), spare: m(mm(branchLength) - length), anchors: branchAnchors(steps),
      lead: m(Math.abs(start.x - x) + mm(floorY) - start.y),
      leadPoints: [floor(x), floor(start.x), start].map(coords),
      steps: steps.map(({ from, via, to, length, label, window, tucked }) =>
        ({ from: coords(from), via: via.map(coords), to: coords(to), length: m(length),
          label: label === 'Post' ? 'Down the left face of the post' : label, window, tucked })),
    };
  });
  const uncovered = m(missing.reduce((sum, edge) => sum + mm(edge.length), 0));
  process.stdout.write(sets + ' set(s): branches ' + routes.map((route) => route.length).join(', ') +
    ' m; dark frame ' + uncovered + ' m; extensions ' + controllers.map((c) => c.extension).join(', ') + ' m\n');
  return { sets, controllers, routes, missing, uncovered,
    frameTotal: m(frameEdges.reduce((sum, edge) => sum + edge.length, 0)) };
}

const plan = { ...config, scenarios: config.scenarios.map(solve) };
mkdirSync(join(root, 'site'), { recursive: true });
writeFileSync(join(root, 'site', 'plan.js'), 'window.twinklyPlan = ' + JSON.stringify(plan) + ';\n');
