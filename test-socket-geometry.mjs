import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from 'yaml';
import './site/coverage.js';

const config=parse(readFileSync('configs/figure11-socket-15cm.yaml','utf8'));
const graph=physicalGraph(config);
const links=graph.edges.filter(e=>e.kind==='socket-link');
const near=(a,b,tolerance=0.001)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
assert.equal(links.length,4);
assert.equal(config.socketHeight,0.15);
near(config.outlets[1].x,(config.windows[1].x+config.windows[1].width+config.windows[2].x)/2,1e-9);
for(const e of links){
  near(e.length,Math.hypot(e.to.x-e.from.x,e.to.y-e.from.y)/1000,1e-9);
  near((e.to.y-e.from.y)/1000,0.15,1e-9);
}
near(links[0].length,0.225);
near(links[1].length,links[2].length,1e-9);
near(links[3].length,0.91);
console.log('15 cm socket geometry verified');
