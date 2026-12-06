import { mkdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const config = JSON.parse(readFileSync(join(root, 'measurements.json'), 'utf8'));
const { windows, outlets, branchLength, reserve, floorY, postWidth } = config;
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
    const postCenters = window.optionalPosts ?? [];
    const cuts = (window.railCuts ?? []).map((center) => {
      const postIndex = postCenters.indexOf(center);
      if (postIndex < 0) return { x: center };
      const side = postIndex === 0 ? 'left' : 'right';
      return { x: center + (postIndex === 0 ? postWidth / 2 : -postWidth / 2), name: 'inside face of the ' + side + ' post' };
    });
    const railNodes = (y, rail) => cuts.map(({ x, name }) =>
      corner(window, x, y, name || x.toFixed(2) + ' m from left on ' + rail + ' rail'));
    const topCuts = railNodes(0, 'top');
    const bottomCuts = railNodes(height, 'bottom');
    [tl, ...topCuts, tr].slice(1).forEach((node, i) =>
      connect([tl, ...topCuts][i], node, 'Top rail', name, 'frame'));
    [bl, ...bottomCuts, br].slice(1).forEach((node, i) =>
      connect([bl, ...bottomCuts][i], node, 'Bottom rail', name, 'frame'));
    access.push(...topCuts, ...bottomCuts);
    for (const [i, position] of postCenters.entries()) {
      const railIndex = window.railCuts.indexOf(position);
      connect(topCuts[railIndex], bottomCuts[railIndex], i === 0 ? 'Left post' : 'Right post', name, 'post');
    }
  } else {
    const face = post - postWidth / 2;
    const tc = corner(window, face, 0, 'top of the post’s left face');
    const bc = corner(window, face, height, 'bottom of the post’s left face');
    connect(tl, tc, 'Top rail', name, 'frame');
    connect(tc, tr, 'Top rail', name, 'frame');
    connect(bl, bc, 'Bottom rail', name, 'frame');
    connect(bc, br, 'Bottom rail', name, 'frame');
    connect(tc, bc, 'Post', name, 'post');
  }
  return { tl, tr, bl, br, access };
});

for (let i = 1; i < frames.length; i++) {
  const left = frames[i - 1], right = frames[i];
  const label = i === frames.length - 1 ? 'Around the room corner at floor level' : 'Across the floor between windows';
  const via = [left.br, right.bl].filter((node) => node.y !== mm(floorY)).map((node) => floor(node.x));
  connect(left.br, right.bl, label, '', 'wall', via);
}

function candidates(outlet, owner) {
  const plug = floor(mm(outlet.x));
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
      if (edge.label === 'Post' && reverse) continue;
      const via = reverse ? [...edge.via].reverse() : edge.via;
      const step = { from: at, to: next, via, length: edge.length, label: edge.label, window: edge.window };
      walk(next, mask | edge.bit, length + edge.length, [...steps, step], leadPoints, lead);
    }
  }
  for (const frame of frames) {
    for (const start of [frame.tl, frame.tr, frame.bl, frame.br, ...frame.access]) {
      const bend = floor(start.x);
      const lead = distance(plug, bend) + distance(bend, start);
      walk(start, 0n, 0, [], [plug, bend, start], lead);
    }
  }
  return [...options.values()];
}

const options = outlets.flatMap(candidates);
const variables = options.map((_, i) => 'r' + i);
const rules = [];
function constrain(name, predicate, relation, indicator = '') {
  const terms = options.flatMap((option, i) => predicate(option) ? [variables[i]] : []);
  if (terms.length) rules.push(' ' + name + ': ' + terms.join(' + ') + indicator + ' ' + relation);
  else if (relation !== '<= 1') throw new Error('No branch can meet ' + name + '.');
}
outlets.forEach((_, i) => constrain('controller_' + i, (o) => o.owner === i, '= 2'));
const frameEdges = edges.filter((edge) => edge.kind === 'frame');
const postEdges = edges.filter((edge) => edge.kind === 'post');
const frameIndicators = frameEdges.map((edge, i) => 'f' + i);
for (const [i, edge] of frameEdges.entries()) {
  const name = frameIndicators[i];
  if (options.some((option) => option.mask & edge.bit)) {
    constrain('covered_' + i, (option) => option.mask & edge.bit, '>= 0', ' - ' + name);
  } else {
    rules.push(' uncovered_' + i + ': ' + name + ' = 0');
  }
}
for (const [i, edge] of postEdges.entries()) {
  constrain('post_' + i, (option) => option.mask & edge.bit, edge.label === 'Post' ? '= 1' : '<= 1');
}
const maxLead = Math.max(...options.map((o) => o.lead));
const litBound = 4 * (mm(branchLength) * 100 + maxLead) + 1;
const coveragePriority = 4 * litBound;
const objective = options.map((option, i) => {
  const optionalScore = postEdges.filter((edge) => edge.bit & option.mask)
    .reduce((sum, edge) => sum + (edge.label === 'Right post' ? 2 : edge.label === 'Left post' ? 1 : 0), 0);
  const value = option.score - litBound * optionalScore;
  return (value < 0 ? '- ' : '+ ') + Math.abs(value) + ' ' + variables[i];
});
objective.push(...frameEdges.map((edge, i) => '- ' + edge.length * coveragePriority + ' ' + frameIndicators[i]));
const model = [
  'Minimize', ' route_cost: ' + objective.join('\n  '), 'Subject To',
  ...rules.flatMap((line) => line.match(/.{1,170}(?:\s|$)/g)),
  'Binary', ...[...variables, ...frameIndicators].map((name) => ' ' + name), 'End', '',
].join('\n');

const folder = mkdtempSync(join(tmpdir(), 'twinkly-'));
let selected;
try {
  const modelFile = join(folder, 'route.lp'), resultFile = join(folder, 'route.sol');
  writeFileSync(modelFile, model);
  const run = spawnSync('gurobi_cl', ['LogFile=', 'MIPGap=0', 'ResultFile=' + resultFile, modelFile], { encoding: 'utf8' });
  if (run.error) throw run.error;
  if (run.status !== 0 || !run.stdout.includes('Optimal solution found')) {
    throw new Error('Gurobi did not find an optimal route covering all three G8 posts. Check lengths and reach.\n' +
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
    postEdges.some((e) => {
      const visits = selected.filter((r) => r.mask & e.bit).length;
      return e.label === 'Post' ? visits !== 1 : visits > 1;
    })) {
  throw new Error('The selected branches failed the coverage check.');
}
const coords = ({ x, y, name }) => ({ x, y, name });
const plan = {
  ...config,
  missing: frameEdges.filter((edge) => !selected.some((route) => route.mask & edge.bit))
    .map(({ from, to, window, label, length }) => ({ from: coords(from), to: coords(to), window, label, length: m(length) })),
  routes: selected.map(({ owner, length, mask, steps, leadPoints, lead }, i) => ({
    id: String.fromCharCode(65 + i), owner, outlet: outlets[owner].name,
    posts: postEdges.filter((e) => mask & e.bit).map((e) => e.label === 'Post' ? e.window : e.window + ' ' + e.label.toLowerCase()),
    length: m(length), spare: m(mm(branchLength) - length), lead: m(lead),
    leadPoints: leadPoints.map(coords),
    steps: steps.map(({ from, via, to, length, label, window }) =>
      ({ from: coords(from), via: via.map(coords), to: coords(to), length: m(length),
        label: label === 'Post' ? 'Down the left face of the post' : label, window })),
  })),
};
mkdirSync(join(root, 'site'), { recursive: true });
writeFileSync(join(root, 'site', 'plan.js'), 'window.twinklyPlan = ' + JSON.stringify(plan) + ';\n');
for (const route of plan.routes) {
  process.stdout.write(route.id + ' / ' + route.outlet + ': ' + route.length + ' m lit, ' +
    route.spare + ' m spare, ' + route.lead + ' m lead; posts: ' + (route.posts.join(', ') || 'none') + '\n');
}
for (const step of plan.missing) process.stdout.write('Unlit: ' + step.window + ' / ' + step.label + ' / ' + step.length + ' m\n');
