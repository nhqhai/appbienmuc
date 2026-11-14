#!/usr/bin/env python3
"""Sinh src/theme/themes.css. Chạy: python3 scripts/gen_themes.py
Mọi theme chỉ áp dụng trên màn hình (@media screen) nên bản in luôn trắng-đen như cũ."""
import os
SH=['50','100','200','300','400','500','600','700','800','900']
def P(*v): return dict(zip(SH,v))
PAL={
'indigo':P('#eef2ff','#e0e7ff','#c7d2fe','#a5b4fc','#818cf8','#6366f1','#4f46e5','#4338ca','#3730a3','#312e81'),
'blue':P('#eff6ff','#dbeafe','#bfdbfe','#93c5fd','#60a5fa','#3b82f6','#2563eb','#1d4ed8','#1e40af','#1e3a8a'),
'teal':P('#f0fdfa','#ccfbf1','#99f6e4','#5eead4','#2dd4bf','#14b8a6','#0d9488','#0f766e','#115e59','#134e4a'),
'violet':P('#f5f3ff','#ede9fe','#ddd6fe','#c4b5fd','#a78bfa','#8b5cf6','#7c3aed','#6d28d9','#5b21b6','#4c1d95'),
'pink':P('#fdf2f8','#fce7f3','#fbcfe8','#f9a8d4','#f472b6','#ec4899','#db2777','#be185d','#9d174d','#831843'),
'cyan':P('#ecfeff','#cffafe','#a5f3fc','#67e8f9','#22d3ee','#06b6d4','#0891b2','#0e7490','#155e75','#164e63'),
'fuchsia':P('#fdf4ff','#fae8ff','#f5d0fe','#f0abfc','#e879f9','#d946ef','#c026d3','#a21caf','#86198f','#701a75'),
'slate':P('#f8fafc','#f1f5f9','#e2e8f0','#cbd5e1','#94a3b8','#64748b','#475569','#334155','#1e293b','#0f172a'),
'mono':P('#fafafa','#f0f0f0','#dcdcdc','#b8b8b8','#8a8a8a','#5c5c5c','#2e2e2e','#1a1a1a','#0d0d0d','#000000'),
'red':P('#fff1ef','#ffe0db','#ffc2b9','#ff9a8c','#f2685a','#e53935','#da251d','#b71c1c','#8f1616','#6b1010'),
'gold':P('#fffbe6','#fff3bf','#ffe58a','#ffd54a','#ffcd00','#e0a800','#b88600','#8a6300','#6b4c00','#4d3600'),
'rose':P('#fff1f2','#ffe4e6','#fecdd3','#fda4af','#fb7185','#f43f5e','#e11d48','#be123c','#9f1239','#881337'),
}
# các màu "trạng thái" giữ nguyên hue, chỉ chỉnh độ sáng ở theme tối
STATUS={
'emerald':P('#ecfdf5','#d1fae5','#a7f3d0','#6ee7b7','#34d399','#10b981','#059669','#047857','#065f46','#064e3b'),
'rose':PAL['rose'],
'amber':P('#fffbeb','#fef3c7','#fde68a','#fcd34d','#fbbf24','#f59e0b','#d97706','#b45309','#92400e','#78350f'),
'sky':P('#f0f9ff','#e0f2fe','#bae6fd','#7dd3fc','#38bdf8','#0ea5e9','#0284c7','#0369a1','#075985','#0c4a6e'),
'orange':P('#fff7ed','#ffedd5','#fed7aa','#fdba74','#fb923c','#f97316','#ea580c','#c2410c','#9a3412','#7c2d12'),
'red':P('#fef2f2','#fee2e2','#fecaca','#fca5a5','#f87171','#ef4444','#dc2626','#b91c1c','#991b1b','#7f1d1d'),
'yellow':P('#fefce8','#fef9c3','#fef08a','#fde047','#facc15','#eab308','#ca8a04','#a16207','#854d0e','#713f12'),
'green':P('#f0fdf4','#dcfce7','#bbf7d0','#86efac','#4ade80','#22c55e','#16a34a','#15803d','#166534','#14532d'),
}
def slate(*v): return dict(zip(SH,v))

THEMES={
 'dark':dict(dark=True, card='#0a0e19', page='#04060c',
   slate=slate('#0e1424','#06080f','#171e33','#252f4d','#76839f','#97a3bf','#b3bdd3','#ced5e6','#e1e6f2','#f3f5fb'),
   acc='violet', blue='blue',
   chrome=dict(c900='#03050a',c800='#0d1324',c700='#161d38',c600='#252e55',c100='#eef1fb',c300='#c3cae6',c400='#8e99c4'),
   radius=None),
 'cyber':dict(dark=True, card='#080b19', page='#04050d',
   slate=slate('#0c1124','#04050d','#123049','#1b4f6c','#5f8ba8','#8db5cc','#b0d0e2','#d0e6f2','#e4f3fb','#f3fbff'),
   acc='fuchsia', blue='cyan',
   chrome=dict(c900='#060813',c800='#10163a',c700='#1a2356',c600='#24407a',c100='#e9faff',c300='#a6dcee',c400='#5fb4d0'),
   radius=('0.0625rem','0.125rem','0.1875rem','0.25rem','0.375rem','0.5rem')),
 'pink':dict(dark=False, card='#fffafc', page='#fdeef4',
   slate=slate('#fff5f9','#fdeef4','#f7d9e5','#eebfd2','#c58aa3','#9d6b82','#7a4f63','#5c3a4b','#43293a','#2e1b27'),
   acc='pink', blue='violet',
   chrome=dict(c900='#8a3258',c800='#a14472',c700='#b85a88',c600='#cf7ba1',c100='#fff3f8',c300='#fbd5e4',c400='#f5b6cf'),
   radius=('0.4rem','0.6rem','0.85rem','1.1rem','1.4rem','1.8rem')),
 'bw':dict(dark=False, card='#ffffff', page='#ececec',
   slate=slate('#f5f5f5','#ececec','#d9d9d9','#bdbdbd','#8a8a8a','#666666','#454545','#2b2b2b','#161616','#050505'),
   acc='mono', blue='mono',
   chrome=dict(c900='#000000',c800='#161616',c700='#2a2a2a',c600='#4a4a4a',c100='#fafafa',c300='#d6d6d6',c400='#a3a3a3'),
   radius=('0.0625rem','0.125rem','0.1875rem','0.25rem','0.375rem','0.5rem')),
 'vn':dict(dark=False, card='#fffdf8', page='#fbf1d9',
   slate=slate('#fff9ea','#fbf1d9','#f0dfb4','#e2cb8e','#a98f5c','#85704a','#664f31','#4a3722','#33241a','#231510'),
   acc='red', blue='gold',
   chrome=dict(c900='#c8161d',c800='#a9111a',c700='#8c0d15',c600='#e0584d',c100='#fff7df',c300='#ffe9a8',c400='#ffd34d'),
   radius=None),
}
ACCENTS={'indigo':None,'blue':PAL['blue'],'emerald':None,'violet':PAL['violet'],'slate':PAL['slate']}
ACCENTS['emerald']=PAL['teal']

def mix(c,pct,card): return f'color-mix(in oklab, {c} {pct}%, {card})'
def scale_vars(hue,pal,dark,card):
    out=[]
    for s in SH:
        v=pal[s]
        if dark and s in('50','100','200','300'):
            v=mix(pal['500'],{'50':11,'100':17,'200':27,'300':40}[s],card)
        out.append(f'--color-{hue}-{s}:{v};')
    return out

def text_overrides(sel,hue,pal,dark_pal=None):
    """Chữ trên nền tối: các cấp đậm (600-900) đổi sang cấp sáng, cấp nhạt giữ nguyên giá trị gốc."""
    r=[]
    m={'50':pal['50'],'100':pal['100'],'200':pal['200'],'300':pal['300'],'400':pal['400'],
       '600':pal['400'],'700':pal['300'],'800':pal['200'],'900':pal['100'],'950':pal['50']}
    for s,v in m.items():
        r.append(f'{sel} [class~="text-{hue}-{s}"]{{color:{v}}}')
        r.append(f'{sel} [class~="hover:text-{hue}-{s}"]:hover{{color:{v}}}')
    return r

css=['/* TỰ SINH bởi scripts/gen_themes.py — đừng sửa tay, sửa script rồi chạy lại. */','@media screen {']
# ---- hiệu ứng chuyển theme mượt
css.append('html.theme-switching, html.theme-switching *{transition:background-color .35s ease,border-color .35s ease,color .25s ease,box-shadow .35s ease!important}')

# ---- màu nhấn của theme mặc định
for k,pal in ACCENTS.items():
    if not pal: continue
    sel=f'html[data-theme="default"][data-accent="{k}"]'
    css.append(sel+'{'+''.join(scale_vars('indigo',pal,False,''))+'}')
css.append('html[data-theme="default"][data-accent="slate"]{--color-indigo-500:#475569;--color-indigo-600:#334155;--color-indigo-700:#1e293b}')

for tid,t in THEMES.items():
    sel=f'html[data-theme="{tid}"]'
    dark=t['dark']; card=t['card']
    v=[]
    v.append(f'--t-card:{card};--t-page:{t["page"]};')
    if dark: v.append('color-scheme:dark;')
    for s in SH: v.append(f'--color-slate-{s}:{t["slate"][s]};')
    v.append('--color-slate-950:'+t['slate']['900']+';')
    accpal=PAL[t['acc']]; bluepal=PAL[t['blue']]
    v+=scale_vars('indigo',accpal,dark,card)
    v+=scale_vars('blue',bluepal,dark,card)
    c=t['chrome']
    for k,val in [('900','c900'),('800','c800'),('700','c700'),('600','c600'),('100','c100'),('300','c300'),('400','c400')]:
        v.append(f'--color-chrome-{k}:{c[val]};')
    if dark:
        for h,p in STATUS.items():
            for s in ('50','100','200','300'):
                v.append(f'--color-{h}-{s}:{mix(p["500"],{"50":11,"100":17,"200":27,"300":40}[s],card)};')
    if t['radius']:
        for n,val in zip(('sm','md','lg','xl','2xl','3xl'),t['radius']): v.append(f'--radius-{n}:{val};')
    css.append(sel+'{'+''.join(v)+'}')
    # bề mặt
    css.append(f'{sel} .bg-white,{sel} [class~="bg-white"]{{background-color:var(--t-card)}}')
    for a in ('95','90','80','70'):
        css.append(f'{sel} [class~="bg-white/{a}"]{{background-color:color-mix(in oklab,var(--t-card) {a}%,transparent)}}')
    css.append(f'{sel} [class~="from-white"]{{--tw-gradient-from:var(--t-card)}}')
    css.append(f'{sel} .app-root{{background-color:var(--t-page)}}')
    if dark:
        out=[]
        for h,p in STATUS.items(): out+=text_overrides(sel,h,p)
        out+=text_overrides(sel,'indigo',accpal)+text_overrides(sel,'blue',bluepal)
        css+=out
        css.append(f'{sel} .sfx-tag{{background:var(--t-card);border-color:var(--color-indigo-300);color:{accpal["300"]}}}')
        css.append(f'{sel} .sfx-time{{color:{t["slate"]["500"]}}}')
        css.append(f'{sel} .speech-scramble{{color:{accpal["300"]};background:color-mix(in oklab,{accpal["500"]} 22%,transparent)}}')
        css.append(f'{sel} ::selection{{background:{accpal["600"]};color:#fff}}')
        css.append(f'{sel} ::-webkit-scrollbar{{width:12px;height:12px}} {sel} ::-webkit-scrollbar-track{{background:{t["page"]}}} {sel} ::-webkit-scrollbar-thumb{{background:{t["slate"]["300"]};border-radius:8px;border:3px solid {t["page"]}}}')
open(os.path.join(os.path.dirname(__file__),'..','src','theme','_generated.css'),'w',encoding='utf-8').write('\n'.join(css)+'\n}\n')
print('ok',sum(len(x) for x in css),'bytes')
