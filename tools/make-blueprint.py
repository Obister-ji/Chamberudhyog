import math
W,H=820,600
o=[]
def A(s): o.append(s)
# helpers: every drawn element gets pathLength=1 so the draw animation is uniform
def line(x1,y1,x2,y2,c='d m',d=0): A(f'<line class="{c}" style="--d:{d}s" pathLength="1" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}"/>')
def rect(x,y,w,h,c='d m',d=0): A(f'<rect class="{c}" style="--d:{d}s" pathLength="1" x="{x}" y="{y}" width="{w}" height="{h}"/>')
def path(p,c='d m',d=0): A(f'<path class="{c}" style="--d:{d}s" pathLength="1" d="{p}"/>')
def circ(cx,cy,r,c='d m',d=0): A(f'<circle class="{c}" style="--d:{d}s" pathLength="1" cx="{cx}" cy="{cy}" r="{r}"/>')
def text(x,y,s,c='t',d=0,anchor='start',rot=None):
    tr=f' transform="rotate({rot} {x} {y})"' if rot else ''
    A(f'<text class="{c}" style="--d:{d}s" x="{x}" y="{y}" text-anchor="{anchor}"{tr}>{s}</text>')

G=500  # ground line
# ground + hatching
line(20,G,800,G,'d k',0)
for i in range(30,800,16): line(i,G,i-10,G+10,'d f',0.2)

# --- main building (chamber bhawan), centred ---
bx,bw=250,340; top=300
# plinth + steps
rect(bx-14,G-22,bw+28,22,'d m',0.3)
for k in range(3): line(bx+120-k*12,G-22-k*0+0- (k*0),bx+220+k*12,G-22,'d f',0.35)
for k in range(1,4): rect(bx+130-k*10,G-22-k*7,80+k*20,7,'d f',0.4)
# body
rect(bx,top,bw,G-22-top,'d k',0.45)
# entablature
rect(bx-8,top-18,bw+16,18,'d m',0.6)
line(bx-8,top-9,bx+bw+8,top-9,'d f',0.65)
# pediment
path(f'M{bx-14} {top-18} L{bx+bw/2} {top-96} L{bx+bw+14} {top-18}','d k',0.7)
path(f'M{bx+16} {top-24} L{bx+bw/2} {top-84} L{bx+bw-16} {top-24}','d f',0.8)
# clock in pediment
cx,cy=bx+bw/2,top-48
circ(cx,cy,17,'d m',0.9); circ(cx,cy,13,'d f',0.95)
for a in range(0,360,30):
    r=math.radians(a); line(round(cx+11*math.cos(r),1),round(cy+11*math.sin(r),1),round(cx+13*math.cos(r),1),round(cy+13*math.sin(r),1),'d f',1.0)
line(cx,cy,cx,cy-9,'d m',1.05); line(cx,cy,cx+6,cy+3,'d m',1.05)
# flagpole + flag
line(cx,top-96,cx,top-150,'d m',1.1)
path(f'M{cx} {top-150} q14 -6 28 0 t28 0 v18 q-14 -6 -28 0 t-28 0 z','d m',1.2)
# columns
n=6; cw=16
for i in range(n):
    x=bx+22+i*(bw-44-cw)/(n-1)
    rect(round(x,1),top,cw,G-22-top,'d m',0.75+i*0.05)
    rect(round(x-3,1),top,cw+6,6,'d f',0.8+i*0.05)
    rect(round(x-3,1),G-28,cw+6,6,'d f',0.8+i*0.05)
    for f in (5,11): line(round(x+f,1),top+8,round(x+f,1),G-30,'d f',0.9+i*0.05)
# door + windows between columns
dx=bx+bw/2
path(f'M{dx-20} {G-22} V{G-82} a20 20 0 0 1 40 0 V{G-22}','d m',1.1)
line(dx,G-102,dx,G-22,'d f',1.15)
gap=(bw-44-cw)/(n-1)
for i in range(n-1):
    if i==2: continue
    x=bx+22+cw+i*gap
    for row,(y,h) in enumerate(((top+28,52),(top+108,44))):
        rect(round(x+8,1),y,round(gap-cw-16,1),h,'d f',1.0+i*0.06+row*0.05)
        line(round(x+8,1),y+h/2,round(x+gap-cw-8,1),y+h/2,'d f',1.05+i*0.06)
# floor line
line(bx,top+96,bx+bw,top+96,'d f',0.9)

# --- left: factory chimney extension in dashed line (future / members' industry)
path('M90 500 V350 H150 V500','d m dash',1.2)
path('M110 350 V230 H128 V350','d m dash',1.3)
path('M106 236 h26','d f',1.35)
for y in (270,300,330): line(110,y,128,y,'d f',1.4)
path('M60 500 V400 L90 380','d f dash',1.4)
# smoke curls
path('M119 222 c-12 -14 8 -22 -2 -36 c-8 -12 10 -18 4 -30','d f',1.6)

# --- right: gear
gx,gy,gr=715,250,44
pts=[]
teeth=12
for i in range(teeth*2):
    a=math.pi*2*i/(teeth*2)
    r=gr if i%2==0 else gr-9
    a1=a-math.pi/(teeth*2)*0.6; a2=a+math.pi/(teeth*2)*0.6
    pts.append((gx+r*math.cos(a1),gy+r*math.sin(a1))); pts.append((gx+r*math.cos(a2),gy+r*math.sin(a2)))
path('M'+' L'.join(f'{x:.1f} {y:.1f}' for x,y in pts)+' Z','d m',1.3)
circ(gx,gy,16,'d m',1.4); circ(gx,gy,6,'d f',1.45)
line(gx-gr-10,gy,gx+gr+10,gy,'d c',1.5); line(gx,gy-gr-10,gx,gy+gr+10,'d c',1.5)

# --- dimension lines
# width
y=G+40
line(bx,G+12,bx,y+8,'d f',1.7); line(bx+bw,G+12,bx+bw,y+8,'d f',1.7)
line(bx,y,bx+bw,y,'d f',1.75)
path(f'M{bx+8} {y-4} L{bx} {y} L{bx+8} {y+4}','d f',1.8); path(f'M{bx+bw-8} {y-4} L{bx+bw} {y} L{bx+bw-8} {y+4}','d f',1.8)
text(bx+bw/2,y-7,'24.00 M','t',1.9,'middle')
# height
x=bx+bw+44
line(bx+bw+20,top-96,x+8,top-96,'d f',1.7); line(bx+bw+20,G,x+8,G,'d f',1.7)
line(x,top-96,x,G,'d f',1.75)
path(f'M{x-4} {top-88} L{x} {top-96} L{x+4} {top-88}','d f',1.8); path(f'M{x-4} {G-8} L{x} {G} L{x+4} {G-8}','d f',1.8)
text(x+14,(top-96+G)/2,'18.50 M','t',1.9,'middle',-90)

# --- annotations with leader lines
def note(x1,y1,x2,y2,label,d,anchor='start'):
    circ(x1,y1,2.5,'d m',d); path(f'M{x1} {y1} L{x2} {y2} H{x2+(120 if anchor=="start" else -70)}','d f',d+0.05)
    text(x2+(4 if anchor=='start' else -4),y2-6,label,'t',d+0.2,anchor)
note(cx+17,cy,656,150,'A · PEDIMENT',2.0)
note(bx+bw-60,top+50,656,334,'B · THE HALL',2.1)
note(dx,G-70,656,430,'C · OPEN DOOR',2.2)
note(119,300,40,180,'D · INDUSTRY',2.3,'start')

# --- north arrow
nx,ny=60,70
circ(nx,ny,18,'d f',2.2)
path(f'M{nx} {ny-24} L{nx+7} {ny+6} L{nx} {ny} L{nx-7} {ny+6} Z','d m',2.3)
text(nx,ny-30,'N','t',2.4,'middle')

body='\n'.join(o)
svg=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="14 24 800 536" fill="none" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">
<style>
  .d {{ stroke: #f4f1e8; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1 1; stroke-dashoffset: 1; animation: draw 1.6s cubic-bezier(.6,.05,.3,1) forwards; animation-delay: var(--d); }}
  .k {{ stroke-width: 2.4; }}
  .m {{ stroke-width: 1.7; }}
  .f {{ stroke-width: 1; stroke-opacity: .75; }}
  .c {{ stroke-width: .7; stroke-opacity: .5; }}
  .d.dash {{ stroke-dasharray: .018 .014; stroke-dashoffset: 0; opacity: 0; animation: show 1s ease forwards; animation-delay: var(--d); }}
  @keyframes show {{ to {{ opacity: 1; }} }}
  .t {{ fill: #f4f1e8; fill-opacity: 0; font-size: 13px; letter-spacing: 1.4px; animation: fade .8s ease forwards; animation-delay: var(--d); }}
  @keyframes draw {{ to {{ stroke-dashoffset: 0; }} }}
  @keyframes fade {{ to {{ fill-opacity: .85; }} }}
  @media (prefers-reduced-motion: reduce) {{ .d, .d.dash {{ animation: none; stroke-dashoffset: 0; opacity: 1; }} .t {{ animation: none; fill-opacity: .85; }} }}
</style>
{body}
</svg>'''
open(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', 'public', 'img', 'blueprint.svg'),'w').write(svg)
print(len(svg))
