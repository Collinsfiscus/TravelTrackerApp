import json, math, sys, collections

def hav(a, b):
    R=6371.0088
    p1,p2=math.radians(a[1]),math.radians(b[1])
    dp=p2-p1; dl=math.radians(b[0]-a[0])
    h=math.sin(dp/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2*R*math.asin(min(1,math.sqrt(h)))

d=json.load(open(sys.argv[1],encoding='utf-8'))
ways=[]
for e in d['elements']:
    if e.get('type')!='way' or 'geometry' not in e: continue
    pts=[(round(g['lon'],6), round(g['lat'],6)) for g in e['geometry']]
    if len(pts)>1: ways.append(pts)
print('ways', len(ways), '| points', sum(len(w) for w in ways))

# chain ways by shared endpoints
ends=collections.defaultdict(list)
for i,w in enumerate(ways):
    ends[w[0]].append((i,False)); ends[w[-1]].append((i,True))
used=[False]*len(ways)
chains=[]
for i in range(len(ways)):
    if used[i]: continue
    used[i]=True
    chain=list(ways[i])
    # extend both directions
    for forward in (True, False):
        while True:
            tip = chain[-1] if forward else chain[0]
            nxt=None
            for j,rev in ends.get(tip,()):
                if used[j]: continue
                nxt=(j,rev); break
            if not nxt: break
            j,rev=nxt; used[j]=True
            seg=ways[j][::-1] if rev else ways[j]
            if forward: chain.extend(seg[1:])
            else: chain[:0]=seg[::-1][:-1] if False else list(reversed(seg[1:]))
    chains.append(chain)

chains.sort(key=lambda c: -sum(hav(c[k],c[k+1]) for k in range(len(c)-1)))
tot=0
print('\nchains:', len(chains))
for c in chains[:8]:
    L=sum(hav(c[k],c[k+1]) for k in range(len(c)-1)); tot+=L
    print('  %7.1f km (%6.1f mi)  %6d pts  %.2f,%.2f -> %.2f,%.2f' % (L, L*0.621371, len(c), c[0][1],c[0][0], c[-1][1],c[-1][0]))
allL=sum(sum(hav(c[k],c[k+1]) for k in range(len(c)-1)) for c in chains)
print('\ntotal all chains: %.1f km = %.1f mi   (real AT is ~2,197 mi)' % (allL, allL*0.621371))
json.dump([[list(p) for p in c] for c in chains], open('at_chains.json','w'), separators=(',',':'))
