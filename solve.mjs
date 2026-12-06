import { mkdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const config = JSON.parse(readFileSync(join(root, 'measurements.json'), 'utf8'));
const { windows, outlets, branchLength, unlitReach, reserve } = config;
const mm = (metres) => Math.round(metres * 1000);
const m = (millimetres) => millimetres / 1000;
const point = (x, y, name = '') => ({ x: mm(x), y: mm(y), name });
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const nodes = [], edges = [];
let required = 0, posts = 0;

function connect(from, to, label, window = '', kind = 'wall', via = []) {
  const bit = kind === 'wall' ? 0n : 1n << BigInt(required + posts);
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
  const node = { ...point(window.x + dx, dy, name), id: nodes.length, links: [] };
  nodes.push(node);
  return node;
}

const frames = windows.map((window) => {
  const { width, height, post, name } = window;
  const tl = corner(window, 0, 0, 'top left'), tr = corner(window, width, 0, 'top right');
  const bl = corner(window, 0, height, 'bottom left'), br = corner(window, width, height, 'bottom right');
  const access = [];
  const leftCuts = (window.leftJambCuts ?? []).map((y) => corner(window, 0, y, y.toFixed(2) + ' m below top left'));
  [tl, ...leftCuts, bl].slice(1).forEach((node, i) =>
    connect([tl, ...leftCuts][i], node, 'Left jamb', name, 'frame'));
  access.push(...leftCuts);
  const rightCuts = (window.rightJambCuts ?? []).map((y) => corner(window, width, y, y.toFixed(2) + ' m below top right'));
  [tr, ...rightCuts, br].slice(1).forEach((node, i) =>
    connect([tr, ...rightCuts][i], node, 'Right jamb', name, 'frame'));
  access.push(...rightCuts);
  if (post === null) {
    const topCuts = (window.railCuts ?? []).map((x) => corner(window, x, 0, x.toFixed(2) + ' m from left on top rail'));
    const bottomCuts = (window.railCuts ?? []).map((x) => corner(window, x, height, x.toFixed(2) + ' m from left on bottom rail'));
    [tl, ...topCuts, tr].slice(1).forEach((node, i) =>
      connect([tl, ...topCuts][i], node, 'Top rail', name, 'frame'));
    [bl, ...bottomCuts, br].slice(1).forEach((node, i) =>
      connect([bl, ...bottomCuts][i], node, 'Bottom rail', name, 'frame'));
    access.push(...topCuts, ...bottomCuts);
  } else {
    const tc = corner(window, post, 0, 'top of post'), bc = corner(window, post, height, 'bottom of post');
    connect(tl, tc, 'Top rail', name, 'frame');
    connect(tc, tr, 'Top rail', name, 'frame');
    connect(bl, bc, 'Bottom rail', name, 'frame');
    connect(bc, br, 'Bottom rail', name, 'frame');
    connect(tc, bc, 'Post', name, 'post');
  }
  return { tl, tr, bl, br, access, leftCuts, rightCuts };
});

for (let i = 1; i < frames.length; i++) {
  const left = frames[i - 1], right = frames[i];
  const label = i === frames.length - 1 ? 'Around the room corner' : 'Across the wall gap';
  connect(left.tr, right.tl, label);
  for (const from of left.rightCuts) {
    const to = right.leftCuts.find((node) => node.y === from.y);
    if (to) connect(from, to, label);
  }
  const elbow = { x: right.bl.x, y: left.br.y };
  connect(left.br, right.bl, label, '', 'wall', left.br.y === right.bl.y ? [] : [elbow]);
}

function candidates(outlet, owner) {
  const plug = point(outlet.x, outlet.drop);
  const controller = point(outlet.x, outlet.drop - outlet.controllerRise);
  const options = new Map(), settled = new Map();
  function walk(at, mask, length, steps, leadPoints, lead) {
    if (length > mm(branchLength - reserve)) return;
    const key = (mask << 8n) + BigInt(at.id);
    const score = length * 100 + lead;
    if ((settled.get(key) ?? Infinity) <= score) return;
    settled.set(key, score);
    if (mask && (!options.has(mask) || options.get(mask).score > score)) {
      options.set(mask, { owner, mask, length, steps, leadPoints, lead, score });
    }
    for (const { edge, next, reverse } of at.links) {
      if (edge.kind === 'post' && (mask & edge.bit)) continue;
      const via = reverse ? [...edge.via].reverse() : edge.via;
      const step = { from: at, to: next, via, length: edge.length, label: edge.label, window: edge.window };
      walk(next, mask | edge.bit, length + edge.length, [...steps, step], leadPoints, lead);
    }
  }
  for (const frame of frames) {
    for (const start of [frame.tl, frame.tr, frame.bl, frame.br, ...frame.access]) {
      const bend = { x: controller.x, y: start.y };
      const reach = mm(unlitReach);
      const vertical = distance(controller, bend);
      const horizontal = distance(bend, start);
      const lead = Math.min(reach, vertical + horizontal);
      const firstLight = lead < vertical
        ? { x: controller.x, y: controller.y + lead * Math.sign(bend.y - controller.y) }
        : { x: controller.x + (lead - vertical) * Math.sign(start.x - controller.x), y: start.y };
      const leadPoints = lead < vertical ? [plug, controller, firstLight] : [plug, controller, bend, firstLight];
      const excess = vertical + horizontal - lead;
      const steps = excess ? [{
        from: firstLight, via: lead < vertical ? [bend] : [], to: start,
        label: 'Lit approach to frame', window: '', length: excess,
      }] : [];
      walk(start, 0n, excess, steps, leadPoints, lead);
    }
  }
  return [...options.values()];
}

const options = outlets.flatMap(candidates);
const variables = options.map((_, i) => 'r' + i);
const rules = [];
function constrain(name, predicate, relation) {
  const terms = options.flatMap((option, i) => predicate(option) ? [variables[i]] : []);
  if (terms.length) rules.push(' ' + name + ': ' + terms.join(' + ') + ' ' + relation);
  else if (relation !== '<= 1') throw new Error('No branch can meet ' + name + '.');
}
outlets.forEach((_, i) => constrain('controller_' + i, (o) => o.owner === i, '= 2'));
for (const [i, edge] of edges.entries()) {
  if (edge.kind !== 'wall') {
    constrain('segment_' + i, (o) => o.mask & edge.bit, edge.kind === 'frame' ? '>= 1' : '<= 1');
  }
}
const postEdges = edges.filter((e) => e.kind === 'post');
const postPriority = 4 * (mm(branchLength) * 100 + mm(unlitReach)) + 1;
const objective = options.map((option, i) => {
  const value = option.score - postPriority * postEdges.filter((e) => e.bit & option.mask).length;
  return (value < 0 ? '- ' : '+ ') + Math.abs(value) + ' ' + variables[i];
});
const model = [
  'Minimize', ' route_cost: ' + objective.join('\n  '), 'Subject To',
  ...rules.flatMap((line) => line.match(/.{1,170}(?:\s|$)/g)),
  'Binary', ...variables.map((name) => ' ' + name), 'End', '',
].join('\n');

const folder = mkdtempSync(join(tmpdir(), 'twinkly-'));
let selected;
try {
  const modelFile = join(folder, 'route.lp'), resultFile = join(folder, 'route.sol');
  writeFileSync(modelFile, model);
  const run = spawnSync('gurobi_cl', ['LogFile=', 'MIPGap=0', 'ResultFile=' + resultFile, modelFile], { encoding: 'utf8' });
  if (run.error) throw run.error;
  if (run.status !== 0 || !run.stdout.includes('Optimal solution found')) {
    throw new Error('Gurobi did not find an optimal full-coverage route. Check lengths and reach.\n' +
      (run.stdout + run.stderr).split('\n').slice(-18).join('\n'));
  }
  selected = readFileSync(resultFile, 'utf8').split(/\r?\n/).flatMap((line) => {
    const match = /^(r\d+)\s+1(?:\.0+)?\s*$/.exec(line);
    return match ? [options[Number(match[1].slice(1))]] : [];
  }).sort((a, b) => a.owner - b.owner || a.steps.at(-1).to.x - b.steps.at(-1).to.x);
} finally {
  rmSync(folder, { recursive: true, force: true });
}

if (outlets.some((_, i) => selected.filter((r) => r.owner === i).length !== 2) ||
    edges.some((e) => e.kind === 'frame' && !selected.some((r) => r.mask & e.bit)) ||
    postEdges.some((e) => selected.filter((r) => r.mask & e.bit).length > 1)) {
  throw new Error('The selected branches failed the coverage check.');
}
const coords = ({ x, y, name }) => ({ x, y, name });
const plan = {
  ...config,
  routes: selected.map(({ owner, length, mask, steps, leadPoints, lead }, i) => ({
    id: String.fromCharCode(65 + i), owner, outlet: outlets[owner].name,
    posts: postEdges.filter((e) => mask & e.bit).map((e) => e.window),
    length: m(length), spare: m(mm(branchLength) - length), lead: m(lead),
    leadPoints: leadPoints.map(coords),
    steps: steps.map(({ from, via, to, length, label, window }) =>
      ({ from: coords(from), via: via.map(coords), to: coords(to), length: m(length), label, window })),
  })),
};
mkdirSync(join(root, 'site'), { recursive: true });
writeFileSync(join(root, 'site', 'plan.js'), 'window.twinklyPlan = ' + JSON.stringify(plan) + ';\n');
for (const route of plan.routes) {
  process.stdout.write(route.id + ' / ' + route.outlet + ': ' + route.length + ' m lit, ' +
    route.spare + ' m spare, ' + route.lead + ' m lead; posts: ' + (route.posts.join(', ') || 'none') + '\n');
}
