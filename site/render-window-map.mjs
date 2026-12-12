import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
const site=process.argv[2]||'site';
const ctx=vm.createContext({document:{getElementById:()=>null},console});
ctx.window=ctx;
for(const name of ['plan.js','coverage.js','guide.js','window-map-svg.js']) vm.runInContext(fs.readFileSync(path.join(site,name),'utf8'),ctx,{filename:name});
const result=vm.runInContext('renderWindowMapSVG(plan.scenarios.find(s=>scenarioKey(s)===String(plan.defaultSets)))',ctx);
process.stdout.write(JSON.stringify(result));
