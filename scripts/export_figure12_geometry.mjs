import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {parse} from 'yaml';
import '../site/coverage.js';

const [configPath,output]=process.argv.slice(2);
if(!configPath||!output)throw Error('Provide a YAML input and output JSON path');
const config=parse(fs.readFileSync(configPath,'utf8'));
const frameSegments=JSON.parse(execFileSync(process.execPath,
  ['solve-continuous.mjs','--config',configPath,'--geometry-only'],{encoding:'utf8',maxBuffer:20_000_000}));
const graph=globalThis.physicalGraph(config);
fs.writeFileSync(output,JSON.stringify({plan:{...config,frameSegments},graph}));
