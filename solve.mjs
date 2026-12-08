import { mkdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { graphSvg } from './graph-svg.mjs';
import './site/coverage.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const timeLimit = Number(process.env.TWINKLY_TIME_LIMIT ?? 3600);
const displayInterval = 1;
const configPath = process.argv.find((arg, i, args) => args[i - 1] === '--config') ?? 'living-room.yaml';
const config = parseYaml(readFileSync(join(root, configPath), 'utf8'));
validateConfig(config);
if (process.argv.includes('--validate-only')) {
  process.stdout.write(`Valid configuration: ${config.windows.length} windows, ${config.outlets.length} outlets, ${config.scenarios.length} scenarios.\n`);
  process.exit(0);
}
const { windows, outlets, branchLength, reserve, floorY, postWidth, frameInset, powerLead, branchLead } = config;
const mm = (metres) => Math.round(metres * 1000);
const m = (millimetres) => millimetres / 1000;
const point = (x, y, name = '') => ({ x: mm(x), y: mm(y), name });
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const floor = (x) => ({ x, y: mm(floorY) });
function validateConfig(data) {
  const errors = [];
  if(data.outerAsymmetryWeight!==undefined&&(!Number.isFinite(data.outerAsymmetryWeight)||data.outerAsymmetryWeight<=0))errors.push('outerAsymmetryWeight must be positive');
  if (!data || typeof data !== 'object') throw new Error('Configuration must be a YAML mapping.');
  for (const key of ['windows', 'outlets', 'scenarios']) {
    if (!Array.isArray(data[key]) || data[key].length === 0) errors.push(`${key} must be a non-empty list`);
  }
  for (const key of ['branchLength', 'reserve', 'floorY', 'postWidth', 'frameInset', 'powerLead', 'branchLead']) {
    if (!Number.isFinite(data[key]) || data[key] < 0) errors.push(`${key} must be a non-negative number`);
  }
  for (const [index, window] of (data.windows ?? []).entries()) {
    if (!window.name || !Number.isFinite(window.x) || !(window.width > 0) || !(window.height > 0)) errors.push(`windows[${index}] needs a name and positive dimensions`);
    for (const key of ['railCuts', 'bottomRailCuts', 'leftJambCuts', 'rightJambCuts', 'optionalPosts']) {
      if (window[key] !== undefined && (!Array.isArray(window[key]) || window[key].some((v) => !Number.isFinite(v)))) errors.push(`windows[${index}].${key} must be a list of numbers`);
    }
  }
  for (const [index, outlet] of (data.outlets ?? []).entries()) {
    if (!outlet.name || !Number.isFinite(outlet.x)) errors.push(`outlets[${index}] needs a name and numeric x coordinate`);
  }
  for (const [index, scenario] of (data.scenarios ?? []).entries()) {
    if (!Number.isInteger(scenario.sets) || scenario.sets < 1 || !Array.isArray(scenario.outlets) || scenario.outlets.length !== scenario.sets || scenario.outlets.some((i) => !Number.isInteger(i) || i < 0 || i >= (data.outlets ?? []).length)) errors.push(`scenarios[${index}] must assign one valid outlet per set`);
    if (scenario.branches && (!Array.isArray(scenario.branches) || scenario.branches.length !== scenario.sets || scenario.branches.some(n=>![1,2].includes(n)))) errors.push(`scenarios[${index}] needs one branch count (1 or 2) per set`);
    if (Array.isArray(scenario.outlets)) for (const source of new Set(scenario.outlets)) {
      if (scenario.outlets.filter(x=>x===source).length > (data.outlets[source]?.receptacles ?? 1)) errors.push(`scenarios[${index}] exceeds socket capacity`);
    }
  }
  if (errors.length) throw new Error('Invalid installation configuration:\n- ' + errors.join('\n- '));
}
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
  for (const node of [tl, tr, bl, br]) node.frameCorner = true;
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
  const rails = [
    ['Top', top, tl, tr],
    ['Bottom', bottom, bl, br],
  ].map(([rail, y, start, end]) => {
    const cuts = rail === 'Bottom' ? window.bottomRailCuts ?? [] : [];
    const stops = [...new Set([...(window.railCuts ?? []), ...cuts, ...centers])].sort((a, b) => a - b);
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
      if (post === null) access.push(leftFace, rightFace);
      previous = rightFace;
    }
    connect(previous, end, rail + ' rail', name, 'frame');
    return faces;
  });
  centers.forEach((position, i) => {
    // Route only on the uninterrupted fixed-pane face. G8's opening is
    // on the left (unless explicitly mirrored); G5 uses its inward faces.
    const openingSide = window.openingSide ?? config.opening?.side;
    const side = post === null ? (i === 0 ? 'rightFace' : 'leftFace')
      : openingSide === 'right' ? 'leftFace' : 'rightFace';
    const label = post === null ? (i === 0 ? 'Left post' : 'Right post') : 'Post';
    connect(rails[0].get(position)[side], rails[1].get(position)[side], label, name, 'post');
    // Do not create a full-height route on the other face: it would run
    // over the moving sash (J2), or violate the inward-face G5 preference.
    access.push(rails[1].get(position).leftFace, rails[1].get(position).rightFace);
  });
  return { tl, tr, bl, br, access };
});

for (let i = 1; i < frames.length; i++) {
  const left = frames[i - 1], right = frames[i];
  const label = i === frames.length - 1 ? 'Around the room corner at floor level' : 'Across the floor between windows';
  const via = [left.br, right.bl].filter((node) => node.y !== mm(floorY)).map((node) => floor(node.x));
  connect(left.br, right.bl, label, '', 'wall', via);
}

// Export exactly the indexed graph used for route enumeration. Indices
// displayed in the report are one-based; solver node IDs are zero-based.
const graphData={
  vertices:nodes.map(({id,x,y,window})=>({id:id+1,x,y,window})),
  edges:edges.map(({from,to,length,kind,via})=>({i:from.id+1,j:to.id+1,length:m(length),kind,via:via.map(({x,y})=>({x,y}))}))
};
const graphScript='window.twinklyGraph = '+JSON.stringify(graphData)+';\n';
if(process.argv.includes('--graph-only')){
  process.stdout.write(JSON.stringify(graphData));
  process.exit(0);
}
if(process.argv.includes('--write-graph')){
  writeFileSync(join(root,'site','graph.js'),graphScript);
  writeFileSync(join(root,'site','graph.svg'),graphSvg(physicalGraph(config),windows,config));
  process.exit(0);
}

function candidates(mode) {
  const routes = [];
  for (const frame of frames) {
    for (const start of [frame.tl, frame.tr, frame.bl, frame.br, ...frame.access]) {
      const reach = mm(branchLead) - (mm(floorY) - start.y);
      if (reach < 0 || outlets.every((outlet) => Math.abs(mm(outlet.x) - start.x) > mm(powerLead) + reach)) continue;
      const options = new Map(), settled = new Map();
      function walk(at, mask, length, frameLength, endsUpward, steps, visits, passes, signature) {
        if (length > mm(branchLength)) return;
        const byCoverageAndG5 = mask * 4096n + BigInt(signature);
        const key = (byCoverageAndG5 * BigInt(nodes.length) + BigInt(at.id)) * 2n + BigInt(endsUpward);
        const frameCost = mode === 'minimize' ? frameLength : 0;
        const front = settled.get(key) ?? [];
        if (front.some((route) => route.length <= length && route.frameCost <= frameCost && route.passes <= passes)) return;
        settled.set(key, [...front.filter((route) => route.length < length || route.frameCost < frameCost ||
          route.passes < passes), { length, frameCost, passes }]);
        if (mask && !endsUpward) {
          const extraEnds = Number(!start.frameCorner) + Number(!at.frameCorner);
          const unit = (mm(branchLength) + 1) * 20;
          const score = (mm(branchLength) - length) * unit + 12 * frameCost + 3 * passes + extraEnds;
          if ((options.get(byCoverageAndG5)?.score ?? Infinity) > score) {
            options.set(byCoverageAndG5, { start, reach, mask, length, frameLength, steps, extraEnds, score, visits, passes });
          }
        }
        for (const { edge, next, reverse } of at.links) {
          const post = edge.kind === 'post';
          if (post && ((steps.at(-1)?.edge === edge) ||
              (mode === 'standard' && edge.label.includes('(opposite face)')))) continue;
          if (mode === 'disjoint' && edge.kind === 'frame' && (mask & edge.bit)) continue;
          const via = reverse ? [...edge.via].reverse() : edge.via;
          const step = { from: at, to: next, via, length: edge.length, label: edge.label,
            window: edge.window, tucked: edge.kind === 'crossing', edge };
          const nextVisits = post ? [...visits] : visits;
          if (post) nextVisits[edge.postIndex]++;
          const nextSignature = signature + (post ? edge.g5Signature : 0);
          walk(next, mask | edge.bit, length + edge.length, frameLength + (edge.bit ? edge.length : 0),
            step.tucked ? endsUpward : next.y < (via.at(-1) ?? at).y, [...steps, step], nextVisits,
            passes + Number(post), nextSignature);
        }
      }
      walk(start, 0n, 0, 0, false, [], Array(postEdges.length).fill(0), 0, 0);
      routes.push(...options.values());
    }
  }
  return routes;
}

const frameEdges = edges.filter((edge) => edge.kind === 'frame');
const postEdges = edges.filter((edge) => edge.kind === 'post');
// One section means a complete outer side (not a graph subdivision).
// Use integer millimetres: strictly less than the shortest side.
function outerAllowance(frame) {
  const sides = new Map();
  for (const edge of frame) sides.set(edge.label,(sides.get(edge.label)??0)+edge.length);
  return Math.min(...sides.values())-1;
}
const frameSegments = [...frameEdges, ...postEdges].map(({from, to, length, window, label, kind}) =>
  ({from: {x: from.x, y: from.y}, to: {x: to.x, y: to.y}, length: m(length), window, label, kind}));
const g5 = config.pairedPostWindow ?? windows.at(-1).name;
let g5PostIndex = 0;
for (const [index, edge] of postEdges.entries()) {
  edge.postIndex = index;
  edge.g5Signature = edge.window === g5 ? 8 ** g5PostIndex++ : 0;
}
// A curtain supersedes the upper rail, sides and mullions; the bottom rail is optional.
const curtainExclusionMask = [...frameEdges, ...postEdges]
  .filter(edge => edge.window === config.curtain.window && edge.label !== 'Bottom rail')
  .reduce((mask, edge) => mask | edge.bit, 0n);
const routePools = new Map();
const coords = ({ x, y, name }) => ({ x, y, name });
function accountLighting(routes, totalLightLength, leadLength = 0) {
  const routedLEDLength = routes.reduce((sum,route)=>sum+route.length,0);
  const spareLEDLength = totalLightLength-routedLEDLength;
  if (spareLEDLength < -0.001) throw new Error('Selected routes exceed the available LED strand length.');
  return {totalLightLength, leadLength, totalCableLength:totalLightLength+leadLength,
    routedLEDLength, spareLEDLength:Math.max(0,spareLEDLength)};
}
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
      anchors.set(key, { ...coords(node), window, horizontal, corner: Boolean(node.frameCorner),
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

function readBenchmark(log) {
  const highsVersion = /Running HiGHS ([\d.]+)/.exec(log)?.[1];
  const version = highsVersion ?? /Gurobi Optimizer version ([\d.]+)/.exec(log)?.[1] ?? null;
  const summary = /Explored ([\d,]+) nodes(?: .*?)? in ([\d.]+) seconds/.exec(log);
  const gap = /Best objective [^\r\n]+, gap ([\d.]+)%/.exec(log);
  const size = /Optimize a model with ([\d,]+) rows, ([\d,]+) columns/.exec(log);
  const threads = /Thread count was (\d+)/.exec(log)?.[1] ?? null;
  if (!summary || !gap || !size) throw new Error('Solver benchmark summary could not be read.');
  const count = (value) => Number(value.replaceAll(',', ''));
  // The solver wrapper measures the complete run; HiGHS can print a separate
  // preliminary timing summary while assessing a warm start.
  const seconds = Number(summary[2]);
  const samples = [];
  for (const line of log.split(/\r?\n/)) {
    const sample = highsVersion
      ? /^\s*(?:[A-Za-z]\s+)?[-\d]+\s+[-\d]+\s+[-\d]+\s+[\d.]+%\s+\S+\s+\S+\s+([\d.]+)%[ \t]+(?:\S+[ \t]+){4}([\d.]+)s\s*$/.exec(line)
      : /^\s*(?:[H*]\s*|\d+\s+\d+\s).*?(\d+(?:\.\d+)?)%\s+(?:[\d.]+|-)\s+(\d+)s\s*$/.exec(line);
    if (!sample) continue;
    const time = Number(sample[2]);
    const percentage = Number(sample[1]);
    if (time <= seconds + (highsVersion ? .05 : 0)) samples.push({ time: Math.min(time, seconds), gap: percentage });
  }
  return {
    solver: highsVersion ? 'HiGHS' : 'Gurobi', coldStart: true, version, threads: threads === null ? null : Number(threads),
    seconds, finalGap: Number(gap[1]), nodes: count(summary[1]),
    rows: count(size[1]), columns: count(size[2]),
    samples, status: log.includes('Optimal solution found') ? 'Optimal' : 'Time limit',
  };
}

function solve({ sets, outlets: sources, g8Only = false, branches = Array(sets).fill(2), id, strictOuter = false, requireOuter = false, warmFrom, dedicatedG5Owner }, mode = sets === 3 ? 'disjoint' : 'standard', budget = timeLimit) {
  const strandCount = branches.reduce((a,b)=>a+b,0);
  if (!routePools.has(mode)) routePools.set(mode, candidates(mode));
  // The actual 2026 configuration dedicates one whole controller to G5,
  // rather than sharing the window with the other two Dots sets.
  const g5Mask = [...frameEdges,...postEdges].filter(e=>e.window===g5).reduce((mask,e)=>mask|e.bit,0n);
  const g8Mask = [...frameEdges,...postEdges].filter(e=>e.window!==g5).reduce((mask,e)=>mask|e.bit,0n);
  const options = sources.flatMap((source, owner) => routePools.get(mode)
    .filter(({ start, reach, mask }) => Math.abs(start.x - mm(outlets[source].x)) <= mm(powerLead) + reach && !(g8Only && (mask & curtainExclusionMask)))
    .filter(({mask,steps})=>dedicatedG5Owner==null || (owner===dedicatedG5Owner ? Boolean(mask & g5Mask) && !(mask & g8Mask) && steps.every(s=>s.window===g5) : !(mask & g5Mask) && steps.every(s=>s.window!==g5)))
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
    linear('controller_' + owner, term((o) => o.owner === owner), '= ' + branches[owner]);
    bounds.push(' ' + (outlet - mm(powerLead)) + ' <= ' + split + ' <= ' + (outlet + mm(powerLead)));
    const starts = new Map();
    options.forEach((option, i) => {
      if (option.owner !== owner) return;
      if (!starts.has(option.start)) starts.set(option.start, { reach: option.reach, vars: [] });
      starts.get(option.start).vars.push(variables[i]);
    });
    for (const [start, { reach, vars }] of starts) {
      const use = 'u' + owner + '_' + start.id;
      binary.push(use);
      linear('starts_' + owner + '_' + start.id, vars, '- ' + branches[owner] + ' ' + use + ' <= 0');
      rules.push(' right_' + owner + '_' + start.id + ': ' + split + ' + ' + bigM + ' ' + use + ' <= ' + (start.x + reach + bigM));
      rules.push(' left_' + owner + '_' + start.id + ': - ' + split + ' + ' + bigM + ' ' + use + ' <= ' + (reach - start.x + bigM));
    }
  }
  const targetFrames = g8Only ? frameEdges.filter((edge) => edge.window !== g5) : frameEdges;
  const scoredFrames = g8Only ? [...targetFrames, ...frameEdges.filter(edge => edge.window === g5 && edge.label === 'Bottom rail')] : targetFrames;
  const requireFullFrame = mode === 'disjoint' || mode === 'minimize';
  const totalLightLength = strandCount * mm(branchLength);
  // Maximise frame coverage, then minimise redundant LED length on frame
  // segments. Lengths are integer mm. Candidate construction favours deployment.
  const repeatWeight = 1 / (totalLightLength + 1);
  const coverageWeight = 1;
  const objective = options.map(({ length, frameLength }, i) =>
    '+ ' + (repeatWeight * frameLength) + ' ' + variables[i]);

  for (const [i, edge] of scoredFrames.entries()) {
    const name = 'f' + i;
    const terms = term((o) => o.mask & edge.bit);
    binary.push(name);
    if (terms.length) {
      linear('coverage_flag_' + i, terms, '- ' + name + ' >= 0');
      linear('coverage_cap_' + i, terms, '- ' + strandCount + ' ' + name + ' <= 0');
    } else rules.push(' covered_' + i + ': ' + name + ' = 0');
    objective.push('- ' + (coverageWeight + repeatWeight) * edge.length + ' ' + name);
    if ((strictOuter || requireOuter) && i < targetFrames.length) {
      if (!terms.length) { if(strictOuter) return null; throw new Error('Required outer frame has no candidate routes'); }
      linear('required_outer_' + i, terms, '>= 1');
    }
    if (requireFullFrame && i < targetFrames.length) {
      if (!terms.length) return solve({ sets, outlets: sources, g8Only, branches, id, requireOuter, dedicatedG5Owner }, 'flexible', budget);
      linear('required_coverage_' + i, terms, mode === 'disjoint' ? '= 1' : '>= 1');
      continue;
    }
  }
  for (const [i, edge] of postEdges.entries()) {
    const terms = term((o) => o.mask & edge.bit);
    const seen = 'p' + i;
    binary.push(seen);
    if (!terms.length) {
      if (requireFullFrame && edge.label === 'Post') return solve({ sets, outlets: sources, g8Only, branches, id, requireOuter, dedicatedG5Owner }, 'flexible', budget);
      rules.push(' dark_post_' + i + ': ' + seen + ' = 0');
      continue;
    }
    linear('lit_post_' + i, terms, '- ' + seen + ' >= 0');
    linear('visit_post_' + i, terms, '- ' + strandCount + ' ' + seen + ' <= 0');
    if (requireFullFrame && edge.label === 'Post') rules.push(' required_post_' + i + ': ' + seen + ' = 1');
    const opposite = edge.label.includes('(opposite face)');
    if (opposite) {
      const original = postEdges.find((post) => post.window === edge.window &&
        post.label + ' (opposite face)' === edge.label);
      rules.push(' paired_' + i + ': ' + seen + ' - p' + original.postIndex + ' <= 0');
    }
    objective.push('- ' + (coverageWeight + repeatWeight) * edge.length + ' ' + seen);
  }
  // Mullions are secondary to the perimeter of every Dots-lit window.
  // A curtain window is exempt; the curtain satisfies its lighting requirement.
  if (!strictOuter && !requireOuter && !requireFullFrame && postEdges.length) {
    const anyPost='any_mullion';
    binary.push(anyPost);
    for (const edge of postEdges) rules.push(' mullion_used_'+edge.postIndex+': p'+edge.postIndex+' - '+anyPost+' <= 0');
    rules.push(' mullion_exists: '+anyPost+' - '+postEdges.map(e=>'p'+e.postIndex).join(' - ')+' <= 0');
    for (const [wi,window] of windows.entries()) {
      const frame=targetFrames.flatMap((edge,i)=>edge.window===window.name?[{edge,i}]:[]);
      if(!frame.length) continue;
      const total=frame.reduce((n,{edge})=>n+edge.length,0);
      const allowance=outerAllowance(frame.map(({edge})=>edge));
      const required=total-allowance;
      rules.push(' outer_first_'+wi+': '+frame.map(({edge,i})=>edge.length+' f'+i).join(' + ')+' - '+required+' '+anyPost+' >= 0');
    }
  }
  for (const [pair, suffix] of ['', ' (opposite face)'].entries()) {
    const left = postEdges.find((edge) => edge.window === g5 && edge.label === 'Left post' + suffix);
    const right = postEdges.find((edge) => edge.window === g5 && edge.label === 'Right post' + suffix);
    if (left && right) rules.push(' symmetric_g5_' + pair + ': p' + left.postIndex + ' - p' + right.postIndex + ' = 0');
  }
  for (const [groupIndex, group] of (config.postSymmetryGroups ?? []).entries()) {
    const windowsInGroup = group.map((name) => windows.find((window) => window.name === name));
    if (windowsInGroup.some((window) => !window)) throw new Error(`postSymmetryGroups[${groupIndex}] names an unknown window`);
    for (const face of ['Post']) {
      const matched = windowsInGroup.map((window) => postEdges.find((edge) => edge.window === window.name && edge.label === face));
      if (matched.some((edge) => !edge)) throw new Error(`postSymmetryGroups[${groupIndex}] requires matching centre posts (${face})`);
      for (const edge of matched.slice(1)) {
        rules.push(' symmetric_post_group_' + groupIndex + '_' + edge.postIndex + ': p' + edge.postIndex + ' - p' + matched[0].postIndex + ' = 0');
      }
    }
  }
  // If a post is lit, reflected parts of the frame must have the same coverage.
  // Otherwise, penalise mismatched reflected lengths at the configured rate.
  // Comparing overlapping intervals handles different breakpoints on the two sides.
  if (!requireFullFrame) {
    const overlapLength = (a,b,c,d)=>Math.max(0,Math.min(b,d)-Math.max(a,c));
    for (const window of windows) {
      const post = postEdges.find((edge) => edge.window === window.name &&
        (edge.label === 'Post' || edge.label === 'Left post'));
      if (!post || (g8Only && window.name === g5)) continue;
      const frame = targetFrames.flatMap((edge, i) => edge.window === window.name ? [{edge, i}] : []);
      const axis = mm(2 * window.x + window.width);
      for (const {edge: a, i} of frame) {
        for (const {edge: b, i: j} of frame) {
          if (j <= i) continue;
          const rails = a.label === b.label && a.label.endsWith(' rail')
            ? overlapLength(axis - a.to.x, axis - a.from.x, b.from.x, b.to.x):0;
          const jambs = a.label.endsWith(' jamb') && b.label.endsWith(' jamb') && a.label !== b.label
            ? overlapLength(a.from.y, a.to.y, b.from.y, b.to.y):0;
          const reflectedLength=rails+jambs;
          if (!reflectedLength) continue;
          const asymmetric='asym_'+i+'_'+j;
          binary.push(asymmetric);
          rules.push(' asym_left_'+i+'_'+j+': f'+i+' - f'+j+' - '+asymmetric+' <= 0');
          rules.push(' asym_right_'+i+'_'+j+': f'+j+' - f'+i+' - '+asymmetric+' <= 0');
          objective.push('+ '+((config.outerAsymmetryWeight??10)*reflectedLength)+' '+asymmetric);
          rules.push(' symmetrical_left_' + i + '_' + j + ': f' + i + ' - f' + j + ' + p' + post.postIndex + ' <= 1');
          rules.push(' symmetrical_right_' + i + '_' + j + ': f' + j + ' - f' + i + ' + p' + post.postIndex + ' <= 1');
        }
      }
    }
  }
  const model = [
    'Minimize', ' route_cost: ' + (strictOuter?'0 '+variables[0]:objective.join('\n  ')), 'Subject To',
    ...rules.flatMap((line) => line.match(/.{1,170}(?:\s|$)/g)),
    'Bounds', ...bounds, 'Binary', ...binary.map((name) => ' ' + name), 'End', '',
  ].join('\n');
  let values, benchmark;
  const folder = mkdtempSync(join(tmpdir(), 'twinkly-'));
  let retry = false;
  let elapsed = 0;
  try {
    const modelFile = join(folder, 'route.lp'), resultFile = join(folder, 'route.sol');
    writeFileSync(modelFile, model);
    if (process.env.TWINKLY_WARM_START) {
      const previous = JSON.parse(readFileSync(join(root,'site','plan.js'),'utf8').trim().slice('window.twinklyPlan = '.length,-1));
      const prior = warmFrom ? previous.scenarios.find(item=>String(item.id??item.sets)===warmFrom) : g8Only ? previous.hybrid : previous.scenarios.find(item=>id ? item.id===id : item.sets===sets && !item.id);
      if(prior){
        const warm={};
        for(const route of prior.routes){
          const first=route.steps[0].from;
          const mask=route.steps.reduce((mask,step)=>{
            const matches=edges.filter(e=>e.bit && e.window===step.window &&
              ((e.from.x===step.from.x&&e.from.y===step.from.y&&e.to.x===step.to.x&&e.to.y===step.to.y)||
               (e.to.x===step.from.x&&e.to.y===step.from.y&&e.from.x===step.to.x&&e.from.y===step.to.y)));
            return matches.reduce((mask,e)=>mask|e.bit,mask);
          },0n);
          const i=options.findIndex(o=>o.owner===route.owner&&o.start.x===first.x&&o.start.y===first.y&&o.mask===mask);
          if(i>=0)warm[variables[i]]=1;
        }
        if(Object.keys(warm).length===prior.routes.length) {
          for(let i=0;i<sets;i++)warm['s'+i]=prior.controllers[i].x;
          writeFileSync(join(folder,'warm.json'),JSON.stringify(warm));
        }
      }
    }
    const started = performance.now();
    const logFile = process.env.TWINKLY_PROGRESS_LOG ?? '';
    const solver = process.env.TWINKLY_SOLVER || join(root,'solve-highs.py');
    const run = spawnSync(solver, ['LogFile=' + logFile, 'MIPGap=0', 'TimeLimit=' + budget,
      'DisplayInterval=' + displayInterval, 'ResultFile=' + resultFile, modelFile],
    { encoding: 'utf8', cwd: folder, maxBuffer: 16 * 1024 * 1024 });
    elapsed = (performance.now() - started) / 1000;
    if (run.error) throw run.error;
    if (process.env.TWINKLY_SOLVER_LOG === '1') process.stdout.write(run.stdout);
    if (strictOuter && run.stdout.includes('Model is infeasible')) return null;
    if (strictOuter && (run.status !== 0 || !existsSync(resultFile) || !run.stdout.includes('Optimal solution found') && !run.stdout.includes('Time limit reached'))) return undefined;
    if (run.stdout.includes('Model is infeasible') && requireFullFrame) {
      retry = true;
    } else if (run.status !== 0 || !/Optimal solution found|Time limit reached/.test(run.stdout)) {
      throw new Error('Solver failed for ' + sets + ' set(s).\n' + (run.stdout + run.stderr).split('\n').slice(-22).join('\n'));
    }
    if (!retry) {
      benchmark = readBenchmark(run.stdout);
      if(process.env.TWINKLY_WARM_START) benchmark.coldStart=false;
      values = new Map(readFileSync(resultFile, 'utf8').split(/\r?\n/).filter((line) => /^[a-z]/.test(line))
        .map((line) => line.trim().split(/\s+/)).map(([name, value]) => [name, Number(value)]));
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  if (retry) {
    if (elapsed >= budget) throw new Error('No time remains for the overlap fallback.');
    return solve({ sets, outlets: sources, g8Only, branches, id, requireOuter, dedicatedG5Owner }, mode === 'disjoint' ? 'minimize' : 'flexible', budget - elapsed);
  }
  const selected = options.filter((_, i) => values.get(variables[i]) > .5)
    .sort((a, b) => a.owner - b.owner || a.start.x - b.start.x || a.steps.at(-1).to.x - b.steps.at(-1).to.x);
  const controllers = sources.map((source, owner) => {
    const x = Math.round(values.get('s' + owner));
    const outlet = mm(outlets[source].x);
    const plug = outlet + Math.sign(x - outlet) * Math.max(0, Math.abs(x - outlet) - mm(powerLead));
    return { source, x, plug, extension: m(Math.abs(plug - outlet)) };
  });
  if (controllers.some((controller, owner) => controller.extension > 0 ||
      selected.filter((route) => route.owner === owner).length !== branches[owner])) {
    throw new Error('Solver returned an invalid selection.');
  }
  const missing = targetFrames.filter((edge) => !selected.some((route) => route.mask & edge.bit))
    .map(({ from, to, window, label, length }) => ({ from: coords(from), to: coords(to), window, label, length: m(length) }));
  const branchIndexes = new Map();
  const routes = selected.map(({ owner, start, reach, length, visits, steps }) => {
    const { x, source } = controllers[owner];
    if (Math.abs(start.x - x) > reach) throw new Error('Branch lead is too short.');
    const route = {
      id: String.fromCharCode(65 + owner) + (branches[owner]===1?'':'_' + ((branchIndexes.get(owner) ?? 0) + 1)), owner, outlet: outlets[source].name,
      posts: postEdges.flatMap((edge, index) => Array(visits[index]).fill(edge.label === 'Post'
        ? edge.window : edge.window + ' ' + edge.label.toLowerCase())),
      length: m(length), spare: m(mm(branchLength) - length), anchors: branchAnchors(steps),
      lead: m(Math.abs(start.x - x) + mm(floorY) - start.y),
      leadPoints: [floor(x), floor(start.x), start].map(coords),
      steps: steps.map(({ from, via, to, length, label, window, tucked }) =>
        ({ from: coords(from), via: via.map(coords), to: coords(to), length: m(length),
          label: label === 'Post' ? (to.y >= from.y ? 'Down' : 'Up') + ' the fixed-pane face of the post' : label, window, tucked })),
    };
    branchIndexes.set(owner, (branchIndexes.get(owner) ?? 0) + 1);
    return route;
  });
  const uncovered = m(missing.reduce((sum, edge) => sum + mm(edge.length), 0));
  process.stdout.write(sets + ' set(s): branches ' + routes.map((route) => route.length).join(', ') +
    ' m; dark frame ' + uncovered + ' m; extensions ' + controllers.map((c) => c.extension).join(', ') + ' m\n');
  const covered = scoredFrames.filter((edge) => selected.some((route) => route.mask & edge.bit))
    .reduce((sum, edge) => sum + edge.length, 0);
  const overlap = m(selected.reduce((sum, route) => sum + route.steps.filter(s => s.edge.kind === 'frame').reduce((n,s)=>n+s.length,0), 0) - covered);
  const counts = postEdges.map((_, i) => selected.reduce((sum, route) => sum + route.visits[i], 0));
  const oppositeFaces = postEdges.filter((edge) => edge.label.includes('(opposite face)') && counts[edge.postIndex]).length;
  const repeatPosts = counts.reduce((sum, count) => sum + Math.max(0, count - 1), 0);
  process.stdout.write('Repeated outer frame ' + overlap + ' m; posts lit on both faces: ' + oppositeFaces + '\n');
  const usage = accountLighting(routes, strandCount * branchLength, sets * powerLead + strandCount * branchLead);
  return { sets, ...(id?{id}:{}), ...(dedicatedG5Owner!=null?{dedicatedG5Owner}:{}), branches, controllers, routes, missing, uncovered, overlap, oppositeFaces, repeatPosts, mode, outerAsymmetryWeight: config.outerAsymmetryWeight??10, ...usage,
    frameTotal: m(targetFrames.reduce((sum, edge) => sum + edge.length, 0)), benchmark };
}

function solveOriginalStrand() {
  const started = performance.now();
  const { outlets: sources, length: cableLength, lead: leadLimit } = config.originalStrand;
  const maxLength = mm(cableLength - reserve);
  const traversalBits = new Map(edges.map((edge, i) => [edge, 1n << BigInt(i)]));
  const mirrored = [];
  const windowFrames = windows.map(w=>frameEdges.filter(e=>e.window===w.name));
  const allPosts = postEdges.reduce((mask,e)=>mask|e.bit,0n);
  for (const window of windows) {
    const frame = frameEdges.filter((edge) => edge.window === window.name);
    const axis = mm(2 * window.x + window.width);
    const posts = postEdges.filter((edge) => edge.window === window.name);
    const postMask = posts.reduce((mask, edge) => mask | edge.bit, 0n);
    for (const [i, a] of frame.entries()) for (const b of frame.slice(i + 1)) {
      const rails = a.label === b.label && a.label.endsWith(' rail') &&
        Math.min(axis - a.from.x, b.to.x) > Math.max(axis - a.to.x, b.from.x);
      const jambs = a.label.endsWith(' jamb') && b.label.endsWith(' jamb') && a.label !== b.label &&
        Math.min(a.to.y, b.to.y) > Math.max(a.from.y, b.from.y);
      if (rails || jambs) {
        const length=rails?Math.min(axis-a.from.x,b.to.x)-Math.max(axis-a.to.x,b.from.x):Math.min(a.to.y,b.to.y)-Math.max(a.from.y,b.from.y);
        mirrored.push([postMask, a.bit, b.bit,length]);
      }
    }
  }
  const [left, right] = postEdges.filter((edge) => edge.window === g5 && !edge.label.includes('(opposite face)'));
  const matchedPostFaces = (config.postSymmetryGroups ?? []).flatMap((group, groupIndex) =>
    ['Post'].map((face) => {
      const matches = group.map((name) => postEdges.find((edge) => edge.window === name && edge.label === face));
      if (matches.some((edge) => !edge)) throw new Error(`postSymmetryGroups[${groupIndex}] requires matching centre posts (${face})`);
      return matches;
    }));
  let best, nodesVisited = 0;
  let candidates;
  const stack = [];
  function walk(at, visited, mask, length, covered, posts) {
    nodesVisited++;
    const last = stack.at(-1);
    const endsUpward = last && at.y < (last.via.at(-1) ?? last.from).y;
    const first = stack[0]?.from;
    const cornerCount = Number(first?.frameCorner ?? false) + Number(at.frameCorner ?? false);
    // First use as much LED strand as possible, then prefer more frame coverage.
    const routeLengthWeight = (maxLength + 1) * (postEdges.length * 2 + 10);
    const score = length * routeLengthWeight +
      covered * (postEdges.length + 1) + posts * 3 + cornerCount;
    if (covered && !endsUpward && score > (candidates.get(mask)?.score ?? -Infinity)) {
      candidates.set(mask, { mask, length, score, covered, posts, cornerCount, steps: [...stack] });
    }
    for (const { edge, next, reverse } of at.links) {
      const bit = traversalBits.get(edge);
      if (length + edge.length > maxLength || (visited & bit) || edge.label.includes('(opposite face)')) continue;
      const via = reverse ? [...edge.via].reverse() : edge.via;
      stack.push({ from: at, to: next, via, length: edge.length, label: edge.label,
        window: edge.window, tucked: edge.kind === 'crossing' });
      walk(next, visited | bit, mask | edge.bit, length + edge.length,
        covered + (edge.kind === 'frame' ? edge.length : 0), posts + Number(edge.kind === 'post'));
      stack.pop();
    }
  }
  const lists = sources.map(source => {
    const plug = floor(mm(outlets[source].x));
    candidates = new Map();
    for (const start of nodes) {
      if (distance(plug, floor(start.x)) + distance(floor(start.x), start) <= mm(leadLimit)) {
        walk(start, 0n, 0n, 0, 0, 0);
      }
    }
    return [...candidates.values()].sort((a,b) => b.score - a.score);
  });
  for (const list of lists) for (const route of list) route.unique = [...frameEdges,...postEdges].filter(e=>route.mask&e.bit).reduce((n,e)=>n+e.length,0);
  for(const list of lists) list.sort((a,b)=>b.unique-a.unique);
  const totalLightLength = sources.length * cableLength;
  const overlitWeight = mm(totalLightLength) + 1;
  const unlitWeight = (mm(totalLightLength) + 1) ** 2;
  for (const a of lists[0]) {
    if(best && a.unique+lists[1][0].unique<best.net) break;

    for (const b of lists[1]) {
      if(best && a.unique+b.unique<best.net) break;

      const mask = a.mask | b.mask;
      if (Boolean(mask & left.bit) !== Boolean(mask & right.bit) ||
          mirrored.some(([p, x, y]) => (mask & p) && Boolean(mask & x) !== Boolean(mask & y)) ||
          matchedPostFaces.some((edges) => edges.some((edge) => Boolean(mask & edge.bit) !== Boolean(mask & edges[0].bit)))) continue;
      if ((mask & allPosts) && windowFrames.some(frame=>frame.filter(e=>!(mask&e.bit)).reduce((n,e)=>n+e.length,0)>outerAllowance(frame))) continue;
      const mismatch = mirrored.reduce((n,[,x,y,length])=>n+(Boolean(mask&x)!==Boolean(mask&y)?length:0),0);
      const shared = [...frameEdges, ...postEdges].filter((edge) => (a.mask & edge.bit) && (b.mask & edge.bit))
        .reduce((sum, edge) => sum + edge.length, 0);
      const routed = a.length + b.length;
      const unique = a.unique + b.unique - shared;
      const net = unique - (config.outerAsymmetryWeight??10)*mismatch;
      const objective = net * unlitWeight - shared * overlitWeight + routed;
      if (best && objective <= best.score) continue;
      best = { mask, score: objective, routed, unique, net, pair: [a,b] };
    }
  }
  if (!best) throw new Error('No two continuous routes fit the original assumption.');
  const routes = best.pair.map((candidate, owner) => {
  const source = sources[owner], plug = floor(mm(outlets[source].x));
  const best = candidate;
  const start = best.steps[0].from;
  const missing = frameEdges.filter((edge) => !(best.mask & edge.bit))
    .map(({ from, to, window, label, length }) => ({ from: coords(from), to: coords(to), window, label, length: m(length) }));
  const lead = distance(plug, floor(start.x)) + distance(floor(start.x), start);
  const route = {
    id: String.fromCharCode(65 + owner) + '_1', owner, outlet: outlets[source].name,
    posts: postEdges.filter((e) => best.mask & e.bit).map((e) => e.label === 'Post' ? e.window : e.window + ' ' + e.label.toLowerCase()),
    length: m(best.length), spare: m(mm(cableLength) - best.length), anchors: branchAnchors(best.steps),
    lead: m(lead), leadPoints: [plug, floor(start.x), coords(start)],
    steps: best.steps.map(({ from, to, via, ...step }) => ({
      ...step, from: coords(from), to: coords(to), via: via.map(coords), length: m(step.length)
    })),
  };
  return route;
  });
  const missing = frameEdges.filter(edge => !(best.mask & edge.bit))
    .map(({from,to,window,label,length}) => ({from:coords(from),to:coords(to),window,label,length:m(length)}));
  const usage = accountLighting(routes, sources.length * cableLength, sources.length * leadLimit);
  return {
    originalAssumption: true, outerAsymmetryWeight:config.outerAsymmetryWeight??10, sets: 2, controllers: sources.map(source => ({source, x: mm(outlets[source].x), plug: mm(outlets[source].x), extension: 0})), routes,
    missing, uncovered: m(missing.reduce((sum, gap) => sum + mm(gap.length), 0)),
    frameTotal: m(frameEdges.reduce((sum, edge) => sum + edge.length, 0)),
    overlap: m(frameEdges.filter(edge => best.pair.every(route => route.mask & edge.bit)).reduce((sum, edge) => sum + edge.length, 0)),
    oppositeFaces: 0, repeatPosts: postEdges.filter(edge => best.pair.every(route => route.mask & edge.bit)).length, mode: 'standard', ...usage,
    benchmark: { solver: 'Exact path search', coldStart: true, seconds: (performance.now() - started) / 1000,
      finalGap: 0, nodes: nodesVisited, samples: [], status: 'Optimal' },
  };
}

if (process.argv.includes('--geometry-only')) {
  process.stdout.write(JSON.stringify(frameSegments));
  process.exit(0);
}
// Discrete purchase master: enumerate product quantities in increasing cost,
 // using saved feasible route certificates and testing cheaper configurations.
function optimizePurchase(saved, budget=timeLimit) {
  const prices=config.purchasePrices, owned=config.purchaseObjective.ownedDots400;
  const capacity=outlets.reduce((n,o)=>n+(o.receptacles??1),0);
  const packages=[];
  for(let a=0;a<=capacity-owned;a++)for(let b=0;b<=capacity-owned-a;b++)for(let c=0;c<=Math.min(1,capacity-owned-a-b);c++)
    packages.push({dots400:a,dots200:b,curtain400:c,cost:a*prices.dots400.isk+b*prices.dots200.isk+c*prices.curtain400.isk});
  packages.sort((a,b)=>a.cost-b.cost);
  const curtain=curtainLayout(), results=[];
  const quantityMatch=(item,p)=>!item.originalAssumption && !!item.curtain===!!p.curtain400 &&
    (item.branches??Array(item.sets).fill(2)).filter(b=>b===2).length===owned+p.dots400 &&
    (item.branches??Array(item.sets).fill(2)).filter(b=>b===1).length===p.dots200;
  const fitsCurtain=(p)=>!p.curtain400 || (curtain.fullTop && (curtain.shortage<=.001 || config.purchaseObjective.allowCurtainExtension));
  const all=[...saved.scenarios,saved.hybrid];
  const known=packages.find(p=>fitsCurtain(p)&&all.some(s=>quantityMatch(s,p)&&s.uncovered<=.001));
  const witness=known&&all.find(s=>quantityMatch(s,known)&&s.uncovered<=.001);
  let best=witness?{package:known,routeKey:witness.curtain?'hybrid':witness.id??String(witness.sets)}:null;
  let unresolved=false;
  const started=performance.now();
  for(const p of packages){
    if(best&&p.cost>=best.package.cost)break;
    if(!fitsCurtain(p)){results.push({...p,status:'infeasible curtain width or lead'});continue;}
    const branches=[...Array(owned+p.dots400).fill(2),...Array(p.dots200).fill(1)];
    const relevant=frameEdges.filter(e=>!p.curtain400||e.window!==g5);
    if(!routePools.has('standard'))routePools.set('standard',candidates('standard'));
    const pool=routePools.get('standard');
    const sourceMasks=outlets.map(o=>pool.filter(r=>Math.abs(r.start.x-mm(o.x))<=mm(powerLead)+r.reach).reduce((mask,r)=>mask|r.mask,0n));
    const assigns=[];
    function assign(sources,counts){
      if(sources.length===branches.length){
        const mask=sources.reduce((val,source)=>val|sourceMasks[source],0n);
        if(relevant.every(e=>mask&e.bit))assigns.push(sources);
        return;
      }
      for(let source=0;source<outlets.length;source++){
        if(sources.length&&branches[sources.length]===branches[sources.length-1]&&source<sources.at(-1))continue;
        if(counts[source]>=(outlets[source].receptacles??1))continue;
        counts[source]++;assign([...sources,source],counts);counts[source]--;
      }
    }
    const counts=outlets.map((_,i)=>Number(p.curtain400&&i===curtain.source));
    assign([],counts);
    let unknown=0, tested=0, winner=null;
    for(const sources of assigns){
      const remaining=budget-(performance.now()-started)/1000;
      if(remaining<=0){unknown+=assigns.length-tested;break;}
      tested++;
      const candidate=solve({sets:branches.length,outlets:sources,branches,g8Only:!!p.curtain400,strictOuter:true,id:'purchase-optimal'},'standard',Math.min(remaining,Math.max(5,budget/Math.max(1,assigns.length))));
      if(candidate){winner=candidate;break;}
      if(candidate===undefined)unknown++;
    }
    results.push({...p,status:winner?'feasible':unknown?'unresolved':'infeasible',assignments:assigns.length,tested,unknown});
    if(winner){
      if(p.curtain400){winner.curtain=curtain;const led=config.curtain.drops*(config.curtain.ledsPerDrop-1)*config.curtain.ledSpacing;winner.totalLightLength+=led;winner.routedLEDLength+=led;winner.leadLength+=config.curtain.lead;winner.totalCableLength=winner.totalLightLength+winner.leadLength;}
      best={package:p,routeKey:winner.id,route:winner};break;
    }
    if(unknown)unresolved=true;
  }
  return {best,optimal:Boolean(best&&!unresolved),tested:results,curtain:{fullTop:curtain.fullTop,projectedWidth:curtain.projectedWidth,shortage:curtain.shortage},packages:packages.filter(p=>p.dots400+p.dots200+p.curtain400<=2)};
}
if(process.argv.includes('--purchase-only')){
  const previous=JSON.parse(readFileSync(join(root,'site','plan.js'),'utf8').trim().slice('window.twinklyPlan = '.length,-1));
  if(JSON.stringify(previous.frameSegments)!==JSON.stringify(frameSegments))throw new Error('Geometry changed; solve all scenarios.');
  const updated={...previous,...config,scenarios:previous.scenarios,hybrid:{...previous.hybrid,curtain:curtainLayout()}};
  updated.purchaseOptimization=optimizePurchase(updated);
  writeFileSync(join(root,'site','plan.js'),'window.twinklyPlan = '+JSON.stringify(updated)+';\n');
  process.exit(0);
}
// Keep new coverage-seeking routes separate from the historical installation.
if(process.argv.includes('--coverage-alternative')){
  const key=process.argv[process.argv.indexOf('--coverage-alternative')+1];
  const chosen=config.scenarios.find(s=>String(s.id??s.sets)===key);
  if(!chosen)throw new Error('Unknown scenario: '+key);
  const previous=JSON.parse(readFileSync(join(root,'site','plan.js'),'utf8').trim().slice('window.twinklyPlan = '.length,-1));
  if(JSON.stringify(previous.frameSegments)!==JSON.stringify(frameSegments))throw new Error('Geometry changed; solve all scenarios.');
  const warmFrom=process.argv.includes('--warm-from')?process.argv[process.argv.indexOf('--warm-from')+1]:undefined;
  const result=solve({...chosen,id:'coverage-'+key,warmFrom},chosen.mode??'standard');
  previous.outerAsymmetryWeight=config.outerAsymmetryWeight;
  result.outerAsymmetryWeight=config.outerAsymmetryWeight;
  previous.coverageAlternatives=[...(previous.coverageAlternatives??[]).filter(s=>s.id!==result.id),result];
  writeFileSync(join(root,'site','plan.js'),'window.twinklyPlan = '+JSON.stringify(previous)+';\n');
  process.exit(0);
}
const onlyId=process.argv[process.argv.indexOf('--scenario-only')+1];
if(process.argv.includes('--scenario-only')){
  const chosen=config.scenarios.find(s=>String(s.id??s.sets)===onlyId);
  if(!chosen)throw new Error('Unknown scenario: '+onlyId);
  const result=solve(chosen,chosen.mode??'standard');
  const previous=JSON.parse(readFileSync(join(root,'site','plan.js'),'utf8').trim().slice('window.twinklyPlan = '.length,-1));
  const results=new Map(previous.scenarios.map(s=>[String(s.id??s.sets),s]));
  results.set(onlyId,result);
  // Retain other solved scenarios only if their geometry is identical.
  if(JSON.stringify(previous.frameSegments)!==JSON.stringify(frameSegments))throw new Error('Geometry changed; solve all scenarios.');
  const plan={...previous,...config,scenarios:config.scenarios.map(s=>results.get(String(s.id??s.sets)))};
  if(plan.scenarios.some(s=>!s))throw new Error('Other unsolved scenario; solve all scenarios.');
  if(config.purchaseObjective){plan.hybrid={...plan.hybrid,curtain:curtainLayout()};plan.purchaseOptimization=optimizePurchase(plan);}
  writeFileSync(join(root,'site','plan.js'),'window.twinklyPlan = '+JSON.stringify(plan)+';\n');
  process.exit(0);
}
if(process.argv.includes('--hybrid-only')){
  const previous=JSON.parse(readFileSync(join(root,'site','plan.js'),'utf8').trim().slice('window.twinklyPlan = '.length,-1));
  if(JSON.stringify(previous.frameSegments)!==JSON.stringify(frameSegments))throw new Error('Geometry changed; solve all scenarios.');
  const result=solve({...config.hybridScenario,g8Only:true},config.hybridScenario.mode??'standard');
  const curtain=curtainLayout();
  const led=config.curtain.drops*(config.curtain.ledsPerDrop-1)*config.curtain.ledSpacing;
  result.curtain=curtain;result.totalLightLength+=led;result.routedLEDLength+=led;
  result.leadLength+=config.curtain.lead;result.totalCableLength=result.totalLightLength+result.leadLength;
  previous.hybrid=result;
  writeFileSync(join(root,'site','plan.js'),'window.twinklyPlan = '+JSON.stringify(previous)+';\n');
  process.exit(0);
}
const assumption = solveOriginalStrand();
if(process.argv.includes('--refresh-assumption')){
  const previous=JSON.parse(readFileSync(join(root,'site','plan.js'),'utf8').trim().slice('window.twinklyPlan = '.length,-1));
  if(JSON.stringify(previous.frameSegments)!==JSON.stringify(frameSegments))throw new Error('Geometry changed; solve all scenarios.');
  previous.assumption=assumption;
  writeFileSync(join(root,'site','plan.js'),'window.twinklyPlan = '+JSON.stringify(previous)+';\n');
  process.exit(0);
}
if (process.argv.includes('--assumption-only')) {
  process.stdout.write(JSON.stringify(assumption) + '\n');
  process.exit(0);
}

const scenarios = config.scenarios.map((scenario) => {
  const result = solve(scenario, scenario.mode ?? (scenario.sets === config.defaultSets ? 'disjoint' : 'standard'));
  if (process.env.TWINKLY_CHECKPOINT) writeFileSync(join(root, 'scenario-' + scenario.sets + '.json'), JSON.stringify(result));
  return result;
});
function curtainLayout() {
  const curtain = config.curtain;
  const window = windows.find(({ name }) => name === curtain.window) ?? windows.at(-1);
  const projectedWidth = window.width - (window.post == null ? (window.optionalPosts??[]).length : 1)*((window.postWidth??postWidth)-config.postProjection);
  const fullTop = curtain.width >= projectedWidth - .001;
  const drawnWidth = fullTop ? window.width : window.width*curtain.width/projectedWidth;
  const left = mm(window.x + (window.width - drawnWidth) / 2);
  const right = left + mm(drawnWidth);
  const top = 0;
  const candidates = outlets.flatMap(({ x }, source) => [
    { side: 'left', jamb: mm(window.x), header: left, outlet: mm(x), source },
    { side: 'right', jamb: mm(window.x + window.width), header: right, outlet: mm(x), source },
  ]).map((option) => ({ ...option, length: Math.abs(option.outlet - option.jamb) + mm(floorY) + Math.abs(option.jamb - option.header) }));
  const feed = candidates.sort((a, b) => a.length - b.length)[0];
  const shortage = Math.max(0, feed.length - mm(curtain.lead));
  const leadPath = [floor(feed.outlet), floor(feed.jamb), { x: feed.jamb, y: top }, { x: feed.header, y: top }];
  let remaining = shortage;
  let segment = 0;
  while (segment < leadPath.length - 2 && remaining > distance(leadPath[segment], leadPath[segment + 1])) {
    remaining -= distance(leadPath[segment], leadPath[segment + 1]);
    segment++;
  }
  const [from, to] = leadPath.slice(segment, segment + 2);
  const extensionEnd = { x: from.x + Math.sign(to.x - from.x) * remaining,
    y: from.y + Math.sign(to.y - from.y) * remaining };
  const x0 = (mm(curtain.width) - (curtain.drops - 1) * mm(curtain.dropSpacing)) / 2;
  const firstLed = (mm(curtain.height) - (curtain.ledsPerDrop - 1) * mm(curtain.ledSpacing)) / 2;
  return {
    left, right, top, bottom: mm(curtain.height), projectedWidth, fullTop, source: feed.source, side: feed.side,
    leadPath, extensionEnd, extensionSegment: segment, required: m(feed.length), shortage: m(shortage),
    drops: Array.from({ length: curtain.drops }, (_, i) => ({
      x: Math.round(left + (x0 + i * mm(curtain.dropSpacing))*(right-left)/mm(curtain.width)),
      physicalX: x0 + i * mm(curtain.dropSpacing),
      leds: Array.from({ length: curtain.ledsPerDrop }, (_, j) => top + firstLed + j * mm(curtain.ledSpacing)),
    })),
  };
}
const hybrid = { ...solve({ ...config.hybridScenario, g8Only: true }, config.hybridScenario.mode ?? 'disjoint'),
  curtain: curtainLayout() };
const curtainLightedLength = config.curtain.drops * (config.curtain.ledsPerDrop - 1) * config.curtain.ledSpacing;
hybrid.totalLightLength += curtainLightedLength;
hybrid.leadLength += config.curtain.lead;
hybrid.totalCableLength = hybrid.totalLightLength + hybrid.leadLength;
hybrid.routedLEDLength += curtainLightedLength;
const cornerAnchors = nodes.filter((node) => node.frameCorner)
  .map((node) => ({ ...coords(node), window: node.window }));
const plan = { ...config, benchmark: { timeLimit, displayInterval }, scenarios, hybrid, assumption, cornerAnchors, frameSegments };
if(config.purchaseObjective)plan.purchaseOptimization=optimizePurchase(plan);
mkdirSync(join(root, 'site'), { recursive: true });
writeFileSync(join(root, 'site', 'plan.js'), 'window.twinklyPlan = ' + JSON.stringify(plan) + ';\n');
writeFileSync(join(root,'site','graph.js'),graphScript);
  writeFileSync(join(root,'site','graph.svg'),graphSvg(physicalGraph(config),windows,config));
