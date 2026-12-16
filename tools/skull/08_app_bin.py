import numpy as np, json, struct
from scipy.spatial import cKDTree
xf=np.load('xf.npy'); po=xf[:3]; th,k=xf[3],xf[4]; c,s=np.cos(th),np.sin(th); R=np.array([[1,0,0],[0,c,-s],[0,s,c]])
T=lambda P:((P-po)@R.T)*k
def vnormals(V,F):
    N=np.zeros_like(V); fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
    for i in range(3): np.add.at(N,F[:,i],fn)
    l=np.linalg.norm(N,axis=1); l[l==0]=1; return N/l[:,None]
def compact(V,F):
    u=np.unique(F); rm=-np.ones(len(V),np.int64); rm[u]=np.arange(len(u)); return V[u],rm[F]
hdr={}; chunks=[]; off=0
def add(name,arr):
    global off
    b=arr.tobytes(); pad=(-len(b))%4; hdr[name]={'off':off,'len':arr.size,'dtype':str(arr.dtype)}; chunks.append(b+b'\0'*pad); off+=len(b)+pad
STEP=2.0
for name in ('cranium','mandible'):
    Vh,Fh=np.load(f'{name}_V.npy'),np.load(f'{name}_F.npy'); Vh=T(Vh)
    Nh=vnormals(Vh,Fh)
    Vl,Fl=compact(T(np.load(f'{name}_lo_V.npy').astype(np.float64)),np.load(f'{name}_lo_F.npy'))
    Nl=vnormals(Vl,Fl)
    add(name+'_pos',Vl.astype(np.float32).ravel()); add(name+'_nrm',Nl.astype(np.float32).ravel()); add(name+'_idx',Fl.astype(np.uint32).ravel())
    lo=Vh.min(0)-6; hi=Vh.max(0)+6; dims=np.ceil((hi-lo)/STEP).astype(int)+1
    g=np.stack(np.meshgrid(*[lo[i]+np.arange(dims[i])*STEP for i in range(3)],indexing='ij'),-1).reshape(-1,3)
    tree=cKDTree(Vh); d,i=tree.query(g,workers=-1)
    # refine sign with avg of 4 nearest normals
    d4,i4=tree.query(g,k=6,workers=-1)
    sg=np.sign(np.einsum('nkj,nkj->n',(g[:,None,:]-Vh[i4]),Nh[i4])); sg[sg==0]=1
    # Znaménko: jemná voxelizace povrchu (0,7 mm) a zaplavení zvenku; co se nezaplaví, je uvnitř.
    from scipy import ndimage
    fs_=0.7; flo=Vh.min(0)-3; fd=np.ceil((Vh.max(0)+3-flo)/fs_).astype(int)+1
    surf=np.zeros(fd,bool); vi=np.floor((Vh-flo)/fs_).astype(int); surf[vi[:,0],vi[:,1],vi[:,2]]=True
    # vzorky na trojúhelnících podle jejich velikosti, aby slupka neměla mezery
    A_,B_,C_=Vh[Fh[:,0]],Vh[Fh[:,1]],Vh[Fh[:,2]]
    me=np.maximum(np.maximum(np.linalg.norm(B_-A_,axis=1),np.linalg.norm(C_-B_,axis=1)),np.linalg.norm(A_-C_,axis=1))
    nsub=np.clip(np.ceil(me/(fs_*0.5)).astype(int),1,400)
    for n_ in np.unique(nsub):
        sel=nsub==n_; a,b,c_=A_[sel],B_[sel],C_[sel]
        for i_ in range(n_+1):
            for j_ in range(n_+1-i_):
                u_,v_=i_/n_,j_/n_; P_=a+(b-a)*u_+(c_-a)*v_; vi=np.floor((P_-flo)/fs_).astype(int); surf[vi[:,0],vi[:,1],vi[:,2]]=True
    lab,_=ndimage.label(~surf); outside=lab==lab[0,0,0]
    gi=np.floor((g-flo)/fs_).astype(int); ok=np.all((gi>=0)&(gi<fd),1)
    ins=np.zeros(len(g),bool); gi2=np.clip(gi,0,fd-1); ins[ok]=~outside[gi2[ok,0],gi2[ok,1],gi2[ok,2]]
    onS=np.zeros(len(g),bool); onS[ok]=surf[gi2[ok,0],gi2[ok,1],gi2[ok,2]]
    sg=np.where(onS, sg, np.where(ins,-1,1))
    sd=d*sg
    q=np.clip(np.round(sd*4),-127,127).astype(np.int8)  # 0.25 mm units
    add(name+'_sdf',q)
    hdr[name+'_grid']={'origin':lo.round(4).tolist(),'dims':dims.tolist(),'step':STEP,'unit':0.25,'min':Vh.min(0).round(2).tolist(),'max':Vh.max(0).round(2).tolist()}
    print(name,len(Vl),len(Fl),dims,'inside frac',(sd<0).mean().round(3))
hdr['_bytes']=off
hj=json.dumps(hdr).encode(); hj+=b' '*((-len(hj))%4)
open('skull.bin','wb').write(struct.pack('<I',len(hj))+hj+b''.join(chunks))
import os; print(os.path.getsize('skull.bin'))
