import fs from 'node:fs';
import path from 'node:path';
import {parse} from 'yaml';
import {reviewSvg} from './site/geometry-review.mjs';
const args=process.argv.slice(2);
const value=(name, fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const source=value('--config','living-room.yaml');
const output=value('--output','geometry-review');
const config=args.includes('--snapshot')?JSON.parse(fs.readFileSync(source,'utf8').replace(/^\s*window\.twinklyPlan\s*=\s*/,'').trim().replace(/;$/,'')):parse(fs.readFileSync(source,'utf8'));
fs.mkdirSync(output,{recursive:true});
for(const [mode,name] of [['connectivity','geometry-connectivity.svg'],['priorities','geometry-priorities.svg']])
  fs.writeFileSync(path.join(output,name),reviewSvg(config,mode));
if(!args.includes('--figures-only')){
  const content=`<h1>Review your room before solving</h1><h2>1. Physical connectivity</h2><img src="geometry-connectivity.svg" alt="Physical frame and socket entry edges"><p>Do the window positions, openings and socket connections match your room?</p><label><input type="checkbox" id="connectivity"> Physical connectivity is correct</label><h2>2. Lighting priorities</h2><img src="geometry-priorities.svg" alt="Lighting priority overlay"><p>Are the outer frame, moving sash, fixed internal and preferred members correctly identified?</p><label><input type="checkbox" id="priorities"> Lighting priorities are correct</label><p id="status" aria-live="polite">If anything is incorrect, edit the YAML and regenerate this preview.</p><script>document.querySelectorAll('input').forEach(c=>c.addEventListener('change',()=>{document.getElementById('status').textContent=[...document.querySelectorAll('input')].every(c=>c.checked)?'Review complete. Return to the terminal and run the solver with the same YAML.':'If anything is incorrect, edit the YAML and regenerate this preview.'}));</script>`;
  fs.writeFileSync(path.join(output,'index.html'),'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Review your room</title><style>body{font:17px system-ui;max-width:1100px;margin:2rem auto;padding:0 1rem;color:#243247}img{width:100%;height:auto}h2{margin-top:2rem}label{display:block;padding:.8rem;background:#f1f5f9}input{margin-right:.4rem}</style>'+content+'</html>');
  fs.writeFileSync(path.join(output,'index.qmd'),'---\ntitle: "Review your room"\nformat: html\n---\n\n'+content.replace('<h1>Review your room before solving</h1>',''));
  fs.writeFileSync(path.join(output,'_quarto.yml'),'project:\n  type: default\n  render: [index.qmd]\n  resources: ["geometry-connectivity.svg", "geometry-priorities.svg"]\n');
  console.log('Review '+path.join(output,'index.html')+' (or quarto preview '+output+') before solving.');
}
