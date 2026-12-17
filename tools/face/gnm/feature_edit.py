import sys,numpy as np
sys.argv=['x']; exec(open('/tmp/gnm_attr.py').read().split("rng=np.random")[0])
M=lambda n: np.asarray(g.vertex_group_mask(n)).astype(bool)
nose=M('nose_region'); ul=M('upper_lip'); ll=M('lower_lip')
P=np.load('/tmp/gnm_pool.npz'); pool=P['ids']
names=list(g.identity_names); H=np.array([n.startswith('head_') for n in names])
sig=pool.std(0)+1e-6
B=np.asarray(g.vertex_identity_basis)*1000  # mm per unit
def base(gen,eth): return idS._decoder.predict([np.zeros((1,64),'float32'),lab(gen,eth)])[0]
ext=M('skin_exterior') if 'skin_exterior' in g.vertex_group_names else skin
def solve(i0,idx,T,w,keep_w=0.25,lam=0.02):
  V=np.asarray(g(identity=i0))*1000
  face=np.where(ext)[0]; others=np.setdiff1d(face[::3],idx)
  rows=np.concatenate([idx,others]); W=np.concatenate([w,np.full(len(others),keep_w)])
  Tt=np.concatenate([T,np.zeros((len(others),3))])
  A=B[:,rows,:][H].transpose(1,2,0).reshape(-1,H.sum())*np.repeat(W,3)[:,None]
  b=(Tt*W[:,None]).reshape(-1)
  S=sig[H]; As=A*S[None]
  x=np.linalg.solve(As.T@As+lam*len(b)/100*np.eye(H.sum()),As.T@b)
  d=np.zeros(len(i0)); d[H]=x*S
  Vn=np.asarray(g(identity=i0+d))*1000
  err=np.abs(Vn[idx]-V[idx]-T).mean(); got=np.linalg.norm(Vn[idx]-V[idx],axis=1).mean()
  print('target mag',np.linalg.norm(T,axis=1).mean().round(2),'achieved',got.round(2),'resid',err.round(2),'|d|/sig',np.abs(x).max().round(2))
  return i0+d
def edits(i0):
  V=np.asarray(g(identity=i0))*1000
  nz=np.where(nose)[0]; tip=nz[np.argmax(V[nz,2])]; pt=V[tip]
  out={}
  # long pointy nose
  dn=np.linalg.norm(V[nz]-pt,axis=1); f=np.clip(1-dn/25,0,1)**1.5
  T=np.zeros((len(nz),3)); T[:,2]=14*f; T[:,1]=-5*f
  low=(V[nz,1]<pt[1]+8)&(np.abs(V[nz,0])>9); T[low,0]+=-np.sign(V[nz][low,0])*3
  out['nos']=( nz,T,np.ones(len(nz)) )
  # eyes
  ec=[V[M('left_eye')].mean(0),V[M('right_eye')].mean(0)]
  sk=np.where(ext)[0]
  bag=[];Tb=[];lid=[];Tl=[]
  for c in ec:
    r=V[sk]-c
    m=(r[:,1]<-6)&(r[:,1]>-26)&(np.abs(r[:,0])<20)&(r[:,2]>0)
    prof=np.sin(np.clip((-r[m,1]-6)/20,0,1)*np.pi)*np.clip(1-np.abs(r[m,0])/20,0,1)
    bag+=list(sk[m]); Tb+=[np.stack([0*prof,-1.5*prof,5.5*prof],1)]
    m2=(r[:,1]>0)&(r[:,1]<14)&(np.abs(r[:,0])<17)&(r[:,2]>2)
    p2=np.clip(1-r[m2,1]/14,0,1)*np.clip(1-np.abs(r[m2,0])/17,0,1)
    lid+=list(sk[m2]); Tl+=[np.stack([0*p2,-5*p2,1*p2],1)]
  out['vacky']=(np.array(bag),np.concatenate(Tb),np.ones(len(bag)))
  out['vicka']=(np.array(lid),np.concatenate(Tl),np.ones(len(lid))*2)
  li=np.where(ul|ll)[0]; mc=V[li].mean(0); r=V[li]-mc
  T=np.stack([r[:,0]*0.10,r[:,1]*0.7,np.full(len(li),4.5)],1)
  out['rty']=(li,T,np.ones(len(li)))
  return out
res={}
for key,(gen,eth,c,ic) in {'m':('MALE','WHITE','#d8a98f','#5a7a95'),'f':('FEMALE','BLACK','#8a5a42','#4a2f1f')}.items():
  i0=base(gen,eth); export(g(identity=i0),f'/tmp/viz/e_{key}_base.json',c,ic)
  E=edits(i0); cur=i0.copy()
  for n,(idx,T,w) in E.items():
    print(key,n,end=' '); i1=solve(i0,idx,T,w); export(g(identity=i1),f'/tmp/viz/e_{key}_{n}.json',c,ic)
  # combined
  idx=np.concatenate([E[n][0] for n in E]); T=np.concatenate([E[n][1] for n in E]); w=np.concatenate([E[n][2] for n in E])
  print(key,'vse',end=' '); i1=solve(i0,idx,T,w); export(g(identity=i1),f'/tmp/viz/e_{key}_vse.json',c,ic)
