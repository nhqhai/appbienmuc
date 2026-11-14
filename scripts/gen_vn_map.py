#!/usr/bin/env python3
"""Sinh src/theme/_vnmap.css: bản đồ Việt Nam (đất liền + đảo + Hoàng Sa + Trường Sa) cho theme "Cờ đỏ Sao vàng".
Nguồn đường nét: scripts/vietnam-map-vi.svg (nhóm <g id="vietnam">, dữ liệu Natural Earth). Chạy: python3 scripts/gen_vn_map.py"""
import os, re
from urllib.parse import quote
HERE=os.path.dirname(__file__)
src=open(os.path.join(HERE,'vietnam-map-vi.svg'),encoding='utf-8').read()
i=src.index('<g id="vietnam"'); d=re.search(r' d="([^"]+)"',src[i:]).group(1)

def rdp(pts,eps):
    if len(pts)<3: return pts
    (x1,y1),(x2,y2)=pts[0],pts[-1]; dx,dy=x2-x1,y2-y1; n=(dx*dx+dy*dy)**.5 or 1e-9
    k,dm=0,0
    for j in range(1,len(pts)-1):
        dist=abs(dy*pts[j][0]-dx*pts[j][1]+x2*y1-y2*x1)/n
        if dist>dm: k,dm=j,dist
    if dm>eps: return rdp(pts[:k+1],eps)[:-1]+rdp(pts[k:],eps)
    return [pts[0],pts[-1]]

path=[]; dots=[]
for sub in [x for x in re.split(r'(?=M)',d) if x]:
    pts=[tuple(map(float,p.split(','))) for p in re.findall(r'-?[\d.]+,-?[\d.]+',sub)]
    xs=[p[0] for p in pts]; ys=[p[1] for p in pts]
    if max(xs)-min(xs)<6 and max(ys)-min(ys)<6 and (max(xs)<300 or min(xs)>600):   # đảo nhỏ ngoài khơi -> chấm tròn dễ thấy
        dots.append((sum(xs)/len(xs),sum(ys)/len(ys))); continue
    h=len(pts)//2; q=rdp(pts[:h+1],0.35)[:-1]+rdp(pts[h:],0.35)   # vòng khép kín: tách đôi để RDP không suy biến
    path.append('M'+'L'.join(f'{x:.1f},{y:.1f}' for x,y in q)+'Z')
D=''.join(path)
VB=(15,8,990,1070)   # gồm cả phần cực Bắc (Hà Giang, y≈17)

def svg(fill,fop,stroke,sop,dot,dop,label,lop):
    s=[f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='{VB[0]} {VB[1]} {VB[2]} {VB[3]}'>",
       f"<path d='{D}' fill='{fill}' fill-opacity='{fop}' stroke='{stroke}' stroke-opacity='{sop}' stroke-width='1.6' stroke-linejoin='round'/>"]
    for x,y in dots: s.append(f"<circle cx='{x:.1f}' cy='{y:.1f}' r='3.2' fill='{dot}' fill-opacity='{dop}'/>")
    for txt,x,y in (('Quần đảo Hoàng Sa',714,458),('Quần đảo Trường Sa',878,853)):
        s.append(f"<text x='{x}' y='{y}' text-anchor='middle' font-family='Segoe UI,Arial,sans-serif' font-size='19' font-style='italic' font-weight='600' fill='{label}' fill-opacity='{lop}'>{txt}</text>")
    s.append('</svg>'); return ''.join(s)

def uri(s): return 'url("data:image/svg+xml;utf8,'+quote(s,safe="/:=' ,;()")+'")'

out=['/* TỰ SINH bởi scripts/gen_vn_map.py — bản đồ Việt Nam + Hoàng Sa, Trường Sa cho theme "vn". */',':root{',
 ' --vn-map-bg:'+uri(svg('#da251d',.17,'#da251d',.55,'#da251d',.8,'#b5121a',.7))+';','}','']
open(os.path.join(HERE,'..','src','theme','_vnmap.css'),'w',encoding='utf-8').write('\n'.join(out))
print('ok',len(D),len(dots),'dots')
