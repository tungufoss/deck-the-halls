// Shared mathematical notation for SVG figures.
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
import {readFileSync} from 'node:fs';
const atlas=JSON.parse(readFileSync(new URL('./figure-math-paths.json',import.meta.url),'utf8'));
export function renderMathLabel({x,y,base,sub='',sup='',size=14,fill='#354052',anchor='middle',vertices=[]}){
  const subscript=sub?'_'+(sub.length===1?sub:'{'+sub+'}'):'';
  const tex=sup==='′'?base+"'"+subscript:base+subscript+(sup?'^'+(sup.length===1?sup:'{'+sup+'}'):'');
  const entry=atlas[tex];
  if(!entry)throw new Error('Missing LaTeX SVG path: '+tex);
  const scale=size/(10*72/72.27),left=anchor==='middle'?x-entry.width*scale/2:x;
  const paths=entry.paths.map(p=>'<path d="'+escape(p.d)+'" transform="translate('+p.x+' '+p.y+')"/>').join('');
  return '<g fill="'+escape(fill)+'" data-tex="'+escape(tex)+'"'+(vertices.length?' data-vertices="'+vertices.join(' ')+'"':'')+' role="img" aria-label="'+escape(tex)+'"><title>'+escape(tex)+'</title><g transform="translate('+left+' '+y+') scale('+scale+')">'+paths+'</g></g>';
}
export function windowNotation(name) {
  const match = /^G(\d+)(?: (left|middle|right))?$/.exec(name);
  if (!match) return null;
  return { base: 'G', sub: match[1], sup: ({left:'L', middle:'M', right:'R'})[match[2]] ?? '' };
}
