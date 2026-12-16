import numpy as np
from collections import defaultdict
def slice_loops(V,F,n,d):
    s=V@n-d; s=np.where(s==0,1e-12,s); sf=s[F]; cross=(sf.min(1)<0)&(sf.max(1)>0); G=F[cross]
    segs=[]
    for tri in G:
        ks=[]
        for a,b in [(tri[0],tri[1]),(tri[1],tri[2]),(tri[2],tri[0])]:
            if (s[a]<0)!=(s[b]<0): ks.append((min(a,b),max(a,b)))
        segs.append(ks)
    adj=defaultdict(list)
    for i,(a,b) in enumerate(segs): adj[a].append(i); adj[b].append(i)
    used=np.zeros(len(segs),bool); loops=[]
    def pt(k):
        a,b=k; t=s[a]/(s[a]-s[b]); return V[a]+(V[b]-V[a])*t
    for i in range(len(segs)):
        if used[i]: continue
        used[i]=True; lp=[segs[i][0],segs[i][1]]
        while True:
            nx=[j for j in adj[lp[-1]] if not used[j]]
            if not nx: break
            j=nx[0]; used[j]=True; a,b=segs[j]; lp.append(b if a==lp[-1] else a)
        loops.append(np.array([pt(k) for k in lp]))
    return sorted(loops,key=len,reverse=True)
