import numpy as np, scipy.sparse as sp, scipy.sparse.csgraph as cg, time
V=np.load('V.npy'); F=np.load('Fw.npy'); n=len(V)
E=np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]); E=np.unique(np.sort(E,1),axis=0)
w=np.maximum(1,(np.linalg.norm(V[E[:,0]]-V[E[:,1]],axis=1)*1e5).astype(np.int32))
x,y,z=V.T
crs=(y>-0.12)|((np.abs(x)<0.3)&(y>-0.40)&(z<0.75)&(z>0.2)&(y>-0.33))
crs|=(z<-0.1)&(y>-0.6)   # occipital/mastoid
mnd=(y<-0.62)
print('seeds',crs.sum(),mnd.sum(), (crs&mnd).sum())
S,T=n,n+1; BIG=10**8
cs=np.where(crs)[0]; ms=np.where(mnd)[0]
r=np.concatenate([E[:,0],E[:,1],np.full(len(cs),S),ms]); c=np.concatenate([E[:,1],E[:,0],cs,np.full(len(ms),T)])
d=np.concatenate([w,w,np.full(len(cs),BIG),np.full(len(ms),BIG)]).astype(np.int32)
A=sp.csr_matrix((d,(r,c)),shape=(n+2,n+2))
t=time.time(); res=cg.maximum_flow(A,S,T,method='dinic'); print('flow',res.flow_value/1e5,'t',time.time()-t)
R=A-res.flow; R.data[R.data<0]=0; R.eliminate_zeros()
R=sp.csr_matrix((R.data>0).astype(np.int8),R.indices.copy(),R.indptr.copy()) if False else R
reach=cg.breadth_first_order(R,S,directed=True,return_predecessors=False)
lab=np.ones(n,np.int8)  # 1=mandible
reach=reach[reach<n]; lab[reach]=0
lab2=np.where(lab==1,1,0).astype(np.int8); lab2[lab==0]=0
np.save('mlab.npy',np.where(lab==1,1,0).astype(np.int8))
print('mandible verts',(lab==1).sum())
