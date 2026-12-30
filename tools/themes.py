# Writes src/themes.css from a few colours per theme, and checks that text stays readable.
# Run: python tools/themes.py. The names shown in the app are in src/themes.ts.
import sys

def rgb(h): h=h.lstrip('#'); return [int(h[i:i+2],16) for i in (0,2,4)]
def mix(a,b,t): return '#%02x%02x%02x'%tuple(round(x+(y-x)*t) for x,y in zip(rgb(a),rgb(b)))
def rgba(h,a): return 'rgba(%d,%d,%d,%s)'%(*rgb(h),a)
def lum(h):
    v=[c/255 for c in rgb(h)]; v=[c/12.92 if c<=.03928 else ((c+.055)/1.055)**2.4 for c in v]; return .2126*v[0]+.7152*v[1]+.0722*v[2]
def con(a,b): x,y=sorted((lum(a),lum(b)),reverse=True); return (x+.05)/(y+.05)
def best(bg,dark,light='#ffffff'): return light if con(light,bg)>=con(dark,bg) else dark
def theme(name,mood,base,card,ink,accent,done,ramp,hero=None,hero_text=None,action=None,dark=True,runner=None):
    k=ink; act=action or (accent if dark else ink)
    well=mix(card,k,.08 if dark else .06); rim=mix(card,k,.2); soft=mix(k,card,.32 if dark else .27); dim=mix(k,card,.4 if dark else .3)
    h=hero or card; first=h[0] if isinstance(h,tuple) else h; ht=hero_text or k
    on=mix(base,'#000000',.5) if dark else ink
    v={'base':base,'card':card,'sheet':card,'well':well,'line':mix(card,k,.13),'rim':rim,'ink':k,'soft':soft,'dim':dim,'on-ink':base if dark else card,
     'accent':accent,'on-accent':best(accent,on),'accent-soft':rgba(ht if hero else accent,.13),'sage':done,'sage-soft':mix(card,done,.2),'on-sage':best(done,on),
     'h0':mix(card,k,.24 if dark else .16),'h1':ramp[0],'h2':ramp[1],'h3':ramp[2],'h4':ramp[3],
     'dot':rgba(k,.14 if dark else .1),'glass':rgba(base,.96),'shade':'rgba(0,0,0,.5)' if dark else rgba(k,.18),
     'hero':f'linear-gradient(135deg,{h[0]},{h[1]})' if isinstance(h,tuple) else h,'hero-title':ht,'hero-ink':mix(ht,first,.03),'hero-kick':mix(ht,first,.06),'bubble':rgba(ht,.12),
     'figure':mix(card,k,.12),'cell':mix(card,k,.09),'ring':mix(card,k,.42),'action':act,'on-action':best(act,on),
     'lift':mix(card,k,.05),'lift-well':mix(card,k,.13),'nav':mix(card,k,.03),'nav-ink':soft,'nav-edge':mix(card,k,.13),'go':accent,'go-edge':mix(accent,'#000000',.35),
     'runner':runner or ('none' if dark or lum(ht)>.5 else 'brightness(.35)')}
    bad=[(a,b,round(con(v[a],v[b]),1)) for a,b in (('ink','card'),('soft','card'),('dim','card'),('dim','base'),('on-accent','accent'),('on-action','action'),('on-sage','sage'),('soft','well')) if con(v[a],v[b])<4.5]
    if hero: bad+=[(a,b,round(con(x,b),1)) for a,x in (('title',ht),('sub',v['hero-ink']),('kick',v['hero-kick'])) for b in (h if isinstance(h,tuple) else (h,)) if con(x,b)<4.5]
    if con(act,first)<2.5: bad.append(('button on hero',round(con(act,first),1)))
    return dict(name=name,mood=mood,dark=dark,vars=v,bad=bad)
W='#ffffff'
THEMES=[
 theme('Ember','Fired up','#0c0908','#1c1614','#fff6f0','#ff6a2b','#ffb347',('#5e2412','#a83a15','#ff6a2b','#ffd08a'),hero=('#8f2708','#4a1206'),hero_text=W,action=W),
 theme('Volt','High energy','#0a0c08','#171b12','#f5ffe6','#c6ff3d','#c6ff3d',('#37451a','#648022','#97c72e','#dcff85')),
 theme('Deep Ocean','Calm and focused','#06131f','#0e2233','#eaf6ff','#2ed3e6','#5fe0b0',('#154a63','#1a7c9c','#2ab4d6','#9df1ff'),hero=('#0d5a80','#0b3357'),hero_text=W),
 theme('Neon Night','Party','#0d0718','#1b1030','#f8f0ff','#ff4fa3','#a78bfa',('#4b1f63','#8c2f8f','#e0449c','#ffa8d6'),hero=('#6a1fb0','#8f1568'),hero_text=W,action=W),
 theme('Black Gold','Classy','#0b0a07','#1a1812','#fbf6e6','#e9b93c','#e9b93c',('#4a3b14','#836619','#c4982b','#ffe08a')),
 theme('Forest','Fresh and natural','#08130d','#12241a','#effaf1','#4ade80','#4ade80',('#1d4a2f','#2a7a48','#3cb96a','#b4f5c8'),hero=('#176038','#0d3c27'),hero_text=W,action=W),
 theme('Clean Blue','Simple and bright','#f4f6fa','#ffffff','#111827','#2457f5','#12813f',('#c9d7ff','#8facff','#4f7bff','#1438b8'),hero=('#2457f5','#1b3fc4'),hero_text=W,action='#111827',dark=False),
 theme('Sunrise','Warm and happy','#fff5ec','#ffffff','#33190d','#ff7a3d','#1f7a52',('#ffd9bf','#ffb07d','#ff7a3d','#c23f0c'),hero=('#ffb35c','#ff8a5c'),hero_text='#33190d',action='#33190d',dark=False),
 theme('Fresh Mint','Light and airy','#eefaf4','#ffffff','#0d2b20','#0a7f57','#0a7f57',('#c4eedb','#7fd6b2','#2bab7c','#06593c'),hero=('#a9efd0','#74dcc4'),hero_text='#0d2b20',action='#0d2b20',dark=False),
 theme('Berry','Playful','#fff1f6','#ffffff','#3a0b22','#d01860','#7a3fc4',('#ffd0e0','#ff97b9','#ee4b86','#9c0f48'),hero=('#d01860','#a3147a'),hero_text=W,action='#3a0b22',dark=False),
 theme('Sunny','Cheerful','#fffbe9','#ffffff','#2a2410','#ffc61a','#1c7c54',('#ffe9a3','#ffd34d','#f0a800','#a86a00'),hero=('#ffd84a','#ffbf2e'),hero_text='#2a2410',action='#2a2410',dark=False),
 theme('Mono','Minimal','#ffffff','#f4f4f5','#0a0a0a','#0a0a0a','#0a0a0a',('#cfcfd4','#9a9aa3','#5f5f68','#0a0a0a'),action='#0a0a0a',dark=False),
]
if __name__ == '__main__':
    out = ['/* Made by tools/themes.py. Each block replaces the colours at the top of styles.css. */']
    for t in THEMES:
        if t['bad']: print(t['name'], t['bad'])
        key = t['name'].lower().replace(' ', '-')
        out.append(f"[data-theme='{key}'] {{ color-scheme: {'dark' if t['dark'] else 'light'}; " + ' '.join(f'--{k}: {v};' for k, v in t['vars'].items()) + ' }')
    open(sys.argv[1] if len(sys.argv) > 1 else 'src/themes.css', 'w', encoding='utf8', newline='\n').write('\n'.join(out) + '\n')
