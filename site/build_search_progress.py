"""Generate crisp, browser-animated SVG from archived Figure 11 checkpoints."""
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT=Path(__file__).parent
data=json.loads(Path(sys.argv[1] if len(sys.argv)>1 else ROOT/'data/figure11-results.json').read_text(encoding='utf-8'))
NS='http://www.w3.org/2000/svg'
ET.register_namespace('',NS)
COLORS={'coverage':'#10099f','outer':'#b65c09'}
LABELS={'A':'1 × Dots 200','C':'1 × Dots 400','B':'2 × Dots 200','E':'1 × 400 + 1 × 200','D':'2 × Dots 400'}
X0,X1=290,955

def el(parent,tag,**attrs):
    return ET.SubElement(parent,'{'+NS+'}'+tag,{k.rstrip('_').replace('_','-'):str(v) for k,v in attrs.items()})
def txt(parent,x,y,text,size=15,**attrs):
    t=el(parent,'text',x=x,y=y,font_size=size,**attrs);t.text=text;return t
def x(sec):
    return X0+(X1-X0)*math.log1p(max(0,min(3600,sec))/10)/math.log1p(360)
def star(parent,cx,cy,color):
    pts=[]
    for i in range(10):
        a=-math.pi/2+i*math.pi/5;r=8 if i%2==0 else 3.5
        pts.append(f'{cx+r*math.cos(a):.2f},{cy+r*math.sin(a):.2f}')
    el(parent,'polygon',points=' '.join(pts),fill=color,stroke='white',stroke_width=1)
def history(mode,k):
    points=[]
    for minute in (5,10,15,30,45,60):
        r=data['simpleCheckpoints'][mode].get(k,{}).get(str(minute),{})
        if r.get('coverageM') is None:continue
        value=(r['coverageM'],r.get('completeWindows',0),r.get('objective'))
        if points and value==points[-1][1]:continue
        found=r.get('foundSeconds')
        t=min(minute*60,max(0,found)) if isinstance(found,(int,float)) and math.isfinite(found) else minute*60
        if points:t=max(t,points[-1][0])
        points.append((t,value))
    rec=data['simple'][mode][k];b=rec.get('result',{}).get('benchmark',{})
    return points,min(3600,b.get('warmupSeconds',0)+b.get('seconds',3600)),rec['status'].startswith('Optimal')

def build(animated):
    root=ET.Element('{'+NS+'}svg',{'viewBox':'0 0 1000 666','role':'img','aria-labelledby':'title desc'})
    el(root,'title',id='title').text='Search progress by inventory'
    el(root,'desc',id='desc').text='Unique outer-frame coverage over logarithmic time. Blue maximises coverage; orange prioritises complete windows. Stars mark proven optimality. Dashed tails indicate continued search after the last recorded improvement. Open circles mark time limits. Vertical scales differ by inventory.'
    el(root,'rect',x=0,y=0,width=1000,height=666,rx=12,fill='#fafafa')
    g=el(root,'g',font_family='system-ui, sans-serif',fill='#222c42')
    txt(g,20,30,'Search progress',23,font_weight=650)
    txt(g,20,53,'Unique outer-frame coverage · separate vertical scales',14,fill='#566176')
    for xx,mode,label in [(20,'coverage','Max coverage'),(185,'outer','Complete windows')]:
        el(g,'line',x1=xx,y1=78,x2=xx+24,y2=78,stroke=COLORS[mode],stroke_width=3)
        txt(g,xx+32,83,label,14)
    star(g,414,78,'#222c42');txt(g,428,83,'Optimality proved',14)
    el(g,'line',x1=600,y1=78,x2=630,y2=78,stroke='#566176',stroke_width=2,stroke_dasharray='5 4')
    txt(g,638,83,'Search continued',14)
    el(g,'circle',cx=800,cy=78,r=4,fill='none',stroke='#566176',stroke_width=2)
    txt(g,810,83,'Time limit',14)
    defs=el(root,'defs');clip=el(defs,'clipPath',id='progress-clip')
    rect=el(clip,'rect',x=X0-10,y=92,width=X1-X0+20,height=515)
    if animated:
        el(rect,'animate',attributeName='width',from_='0',to=X1-X0+20,dur='12s',fill='freeze',id='progress-animation')
    series={(m,k):history(m,k) for m in COLORS for k in LABELS}
    plot=el(g,'g',clip_path='url(#progress-clip)')
    for i,(k,label) in enumerate(LABELS.items()):
        y=105+i*99;top=y+8;bottom=y+72
        vals=[v[0] for m in COLORS for _,v in series[m,k][0]]
        lo=min(vals,default=0);hi=max(vals,default=1)
        pad=max(.06,(hi-lo)*.10);lo=max(0,lo-pad);hi+=pad
        Y=lambda v:bottom-(v-lo)/(hi-lo)*(bottom-top)
        txt(g,20,y+28,label,16,font_weight=650)
        txt(g,20,y+49,f'{lo:.2f}–{hi:.2f} m',13,fill='#566176')
        for sec in (0,10,60,300,900,3600):
            el(g,'line',x1=x(sec),y1=top,x2=x(sec),y2=bottom,stroke='#dce1e8')
        el(g,'line',x1=X0,y1=bottom,x2=X1,y2=bottom,stroke='#c5ccd6')
        el(g,'line',x1=20,y1=y+88,x2=978,y2=y+88,stroke='#e0e4e9')
        for mode,color in COLORS.items():
            points,end,optimal=series[mode,k]
            points=[(t,v) for t,v in points if t<=end]
            if not points:continue
            path=f'M {x(points[0][0]):.2f} {Y(points[0][1][0]):.2f}'
            for t,v in points[1:]:path+=f' H {x(t):.2f} V {Y(v[0]):.2f}'
            el(plot,'path',d=path,fill='none',stroke=color,stroke_width=3,stroke_linejoin='round')
            t,v=points[-1];yy=Y(v[0])
            el(plot,'line',x1=x(t),y1=yy,x2=x(end),y2=yy,stroke=color,stroke_width=2,stroke_dasharray='5 4')
            if optimal:star(plot,x(end),yy,color)
            else:el(plot,'circle',cx=x(end),cy=yy,r=4.5,fill='white',stroke=color,stroke_width=2)
    for sec,label in [(0,'0'),(10,'10 s'),(60,'1 min'),(300,'5 min'),(900,'15 min'),(3600,'60 min')]:
        txt(g,x(sec),613,label,12,text_anchor='middle',fill='#566176')
    txt(g,20,645,'Logarithmic time scale. Dashed lines show search after the last recorded improvement.',13,fill='#566176')
    return ET.tostring(root,encoding='unicode')
out=ROOT/'assets'
(out/'search-progress.svg').write_text(build(True),encoding='utf-8')
(out/'search-progress-still.svg').write_text(build(False),encoding='utf-8')
