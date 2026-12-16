import numpy as np
V=np.load('V.npy'); F=np.load('Fw.npy'); m=np.load('mlab.npy')
fl=m[F]; s=fl.sum(1)
parts={'cranium':F[s==0],'mandible':F[s==3]}
print('mixed faces',((s>0)&(s<3)).sum())
def loops(G):
    E=np.concatenate([G[:,[0,1]],G[:,[1,2]],G[:,[2,0]]])
    key=np.minimum(E[:,0],E[:,1])*len(V)+np.maximum(E[:,0],E[:,1])
    u,c=np.unique(key,return_counts=True); b=E[np.isin(key,u[c==1])]
    nxt={}
    for a,bb in b: nxt.setdefault(a,[]).append(bb)
    seen=set(); L=[]
    for a,bb in b:
        if (a,bb) in seen: continue
        lp=[a]; cur=a; prev=None
        while True:
            outs=[t for t in nxt[cur] if (cur,t) not in seen]
            if not outs: break
            t=outs[0]; seen.add((cur,t)); cur=t
            if cur==lp[0]: break
            lp.append(cur)
        L.append(lp)
    return L
out={}
for k,G in parts.items():
    L=loops(G); print(k,'faces',len(G),'loops',len(L),'sizes',sorted(len(l) for l in L)[-8:])
    newV=[];newF=[];base=len(V)
    # remove unused verts later; add fan fill (reverse orientation: boundary edge a->b in G, fill tri (b,a,c))
    extra=[]
    for lp in L:
        if len(lp)<3: continue
        c=V[lp].mean(0); ci=base+len(extra); extra.append(c)
        for i in range(len(lp)):
            a,b=lp[i],lp[(i+1)%len(lp)]; newF.append([b,a,ci])
    VV=np.vstack([V,np.array(extra)]) if extra else V
    GG=np.vstack([G,np.array(newF)]) if newF else G
    used=np.unique(GG); remap=-np.ones(len(VV),np.int64); remap[used]=np.arange(len(used))
    out[k]=(VV[used],remap[GG])
    np.save(f'{k}_V.npy',VV[used]); np.save(f'{k}_F.npy',remap[GG])
    # check watertight
    G2=remap[GG]; E=np.concatenate([G2[:,[0,1]],G2[:,[1,2]],G2[:,[2,0]]]); key=np.minimum(E[:,0],E[:,1])*len(VV)+np.maximum(E[:,0],E[:,1]); _,c=np.unique(key,return_counts=True)
    print(k,'after fill: boundary',(c==1).sum(),'nonmanifold',(c>2).sum())
