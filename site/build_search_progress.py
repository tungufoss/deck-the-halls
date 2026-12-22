"""Draw Figure 11 search-progress animations from exported checkpoint summaries.

Usage: python build_search_progress.py [data/figure11-results.json]
Requires Pillow. The PNG shows the complete history for reduced-motion users.
"""
import json
import math
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT=Path(__file__).parent
data=json.loads(Path(sys.argv[1] if len(sys.argv)>1 else ROOT/'data/figure11-results.json').read_text(encoding='utf-8'))
checkpoints=data['simpleCheckpoints']
labels={'A':'1 × Dots 200','C':'1 × Dots 400','B':'2 × Dots 200','D':'2 × Dots 400','E':'1 × 400 + 1 × 200'}
W,H=940,490
BG='#fafafa'; INK='#222c42'; MUTED='#566176'; GRID='#dce1e8'
colors=['#007f91','#536db8','#9a548d','#b46b14','#55792d']

def font(size,bold=False):
    names=(['C:/Windows/Fonts/seguisb.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']
           if bold else ['C:/Windows/Fonts/segoeui.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'])
    for name in names:
        try:return ImageFont.truetype(name,size)
        except OSError:pass
    return ImageFont.load_default()

F=font(15); S=font(12); B=font(17,True); T=font(22,True)
X0,X1=260,714
def x(t):return X0+(X1-X0)*max(0,min(60,t))/60

def history(records):
    changes=[]
    for minute in (5,10,15,30,45,60):
        r=records.get(str(minute),{})
        if r.get('coverageM') is None:continue
        value=(r['coverageM'],r.get('completeWindows',0))
        found=r.get('foundSeconds')
        t=min(minute, max(0,found/60)) if isinstance(found,(int,float)) and math.isfinite(found) else minute
        if not changes or changes[-1][1]!=value:
            changes.append((t,value))
    return changes

def draw(mode,minute):
    im=Image.new('RGB',(W,H),BG);d=ImageDraw.Draw(im)
    title='Max outer coverage' if mode=='coverage' else 'Target complete windows'
    d.text((20,12),title,font=T,fill=INK)
    d.text((20,43),'Best recorded incumbent · unique outer length and qualifying windows',font=F,fill=MUTED)
    d.text((W-140,17),f'{minute:02d} / 60 min',font=B,fill=INK)
    for t in (0,15,30,45,60):
        d.text((x(t),67),str(t),font=S,fill=MUTED,anchor='mm')
    for i,k in enumerate('ACBED'):
        y=90+i*76; base=y+51
        d.text((20,y+8),labels[k],font=B,fill=INK)
        for t in (0,15,30,45,60):d.line((x(t),y,x(t),base),fill=GRID,width=1)
        d.line((X0,base,X1,base),fill=GRID,width=1)
        changes=history(checkpoints[mode].get(k,{}))
        visible=[(t,v) for t,v in changes if t<=minute]
        def yy(v):
            # Coverage scale is shared across rows, from 0 to 33.48 m.
            return base-42*max(0,min(1,v[0]/33.48))
        if visible:
            pts=[(x(visible[0][0]),yy(visible[0][1]))]
            for t,v in visible[1:]:
                pts.extend([(x(t),pts[-1][1]),(x(t),yy(v))])
            pts.append((x(minute),pts[-1][1]))
            if len(pts)>1:d.line(pts,fill=colors[i],width=3)
            px,py=pts[-1];d.ellipse((px-4,py-4,px+4,py+4),fill=colors[i])
            value=visible[-1][1]
            d.text((735,y+7),f'{value[0]:.2f} m · {value[1]}/4',font=B,fill=INK)
        else:d.text((735,y+7),'No recorded incumbent',font=S,fill=MUTED)
        d.line((20,base+12,W-20,base+12),fill=GRID,width=1)
    d.line((x(minute),84,x(minute),458),fill='#8050b5',width=2)
    d.text((20,474),'Time in minutes. Flat lines retain the last recorded solution; proof can continue.',font=S,fill=MUTED,anchor='lm')
    return im

out=ROOT/'assets';out.mkdir(exist_ok=True)
for mode in ('coverage','outer'):
    frames=[draw(mode,t) for t in range(61)]
    frames[-1].save(out/f'search-progress-{mode}.png')
    frames[0].save(out/f'search-progress-{mode}.gif',save_all=True,append_images=frames[1:],
        duration=[110]*60+[1800],loop=0,optimize=True,disposal=2)
