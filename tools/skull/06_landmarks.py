import sys; sys.path.insert(0,'/tmp/skull')
import numpy as np, json
from slicer import slice_loops
V=np.load('cranium_V.npy'); F=np.load('cranium_F.npy'); Vm=np.load('mandible_V.npy'); Fm=np.load('mandible_F.npy')
X=np.array([1.,0,0])
mid=slice_loops(V,F,X,0.0)[0]; midm=slice_loops(Vm,Fm,X,0.0)[0]
LM={}
def put(k,p): LM[k]=[float(v) for v in p]
# --- midline anterior
fr=mid[(mid[:,2]>0.5)&(mid[:,1]>0.0)&(mid[:,1]<0.6)]
rh=fr[(fr[:,1]<0.2)]; rhi=rh[np.argmax(rh[:,2])]; put('rhinion',rhi)
def chordext(pts,a,b,sign):
    d=b-a; n=np.array([0,-d[2],d[1]]); n/=np.linalg.norm(n)  # normal in y-z plane
    s=(pts-a)@n; return pts[np.argmax(sign*s)], s
ys_=np.arange(rhi[1]+0.03,0.5,0.01); zs_=np.array([np.median(fr[np.abs(fr[:,1]-y)<0.006][:,2]) for y in ys_])
from scipy.ndimage import uniform_filter1d
zs_=uniform_filter1d(zs_,3)
mins=[i for i in range(1,len(zs_)-1) if zs_[i]<=zs_[i-1] and zs_[i]<=zs_[i+1]]
i0=mins[0] if mins else int(np.argmax(np.gradient(np.gradient(zs_))))
maxs=[i for i in range(i0+1,len(zs_)-1) if zs_[i]>=zs_[i-1] and zs_[i]>=zs_[i+1]]
i1=maxs[0] if maxs else i0+5
def near(y): s_=fr[np.abs(fr[:,1]-y)<0.006]; return s_[np.argmax(s_[:,2])] if len(s_) else None
na=fr[np.abs(fr[:,1]-ys_[i0])<0.006]; na=na[np.argmin(na[:,2])]; put('nasion',na)
gl=near(ys_[i1]); put('glabella',gl)
put('vertex',mid[np.argmax(mid[:,1])])
put('opisthocranion',mid[np.argmax(np.linalg.norm(mid-gl,axis=1))])
# sutures: dips in parasagittal radial profile
def dips(x0,c,mask):
    L=slice_loops(V,F,X,x0)[0]; d=L[:,1:]-c; ang=np.degrees(np.arctan2(d[:,0],d[:,1])); r=np.hypot(d[:,0],d[:,1])
    m=mask(L); ang,r,P=ang[m],r[m],L[m]; o=np.argsort(ang); ang,r,P=ang[o],r[o],P[o]
    g=np.arange(ang.min(),ang.max(),0.25); rr=np.interp(g,ang,r); res=rr-np.convolve(rr,np.ones(41)/41,'same')
    out=[]
    for i in range(25,len(res)-25):
        if res[i]==res[i-12:i+13].min(): out.append((res[i],np.array([0.0,c[0]+rr[i]*np.sin(np.radians(g[i])),c[1]+rr[i]*np.cos(np.radians(g[i]))])))
    return sorted(out,key=lambda t:t[0])
br=[p for x0 in (0.04,0.06,0.08) for r_,p in dips(x0,np.array([0.0,-0.1]),lambda L:(L[:,1]>0.8)) [:1]]
put('bregma',[0,*np.mean(br,0)[1:]])
la=[p for x0 in (0.03,0.05,0.08) for r_,p in dips(x0,np.array([0.0,-0.1]),lambda L:(L[:,2]<-0.7)&(L[:,1]>-0.1)&(L[:,1]<0.6))[:1]]
put('lambda',[0,*np.mean(la,0)[1:]])
# snap midline points to profile
def snap(p,loop): return loop[np.argmin(np.linalg.norm(loop-np.asarray(p),axis=1))]
for k in ['bregma','lambda']: put(k,snap(LM[k],mid))
# upper alveolar / prosthion: lowest anterior midline point
al=mid[(mid[:,2]>0.75)&(mid[:,1]<-0.25)]; put('prosthion',al[np.argmin(al[:,1])])
# --- depth maps
def depthmap(P,a,b,c,res,lo,hi,mode):
    i=np.floor((P[:,a]-lo[0])/res).astype(int); j=np.floor((P[:,b]-lo[1])/res).astype(int)
    W=int((hi[0]-lo[0])/res)+1; H=int((hi[1]-lo[1])/res)+1; ok=(i>=0)&(i<W)&(j>=0)&(j<H)
    D=np.full((W,H),-np.inf if mode=='max' else np.inf); idx=np.full((W,H),-1)
    o=np.argsort(P[ok,c] if mode=='max' else -P[ok,c]); ii,jj=i[ok][o],j[ok][o]; vals=P[ok,c][o]; ids=np.where(ok)[0][o]
    D[ii,jj]=vals; idx[ii,jj]=ids; return D,idx
res=0.006
D,I=depthmap(V,0,1,2,res,(-0.7,-0.6),(0.7,0.7),'max')   # front: x,y -> max z
xs=-0.7+np.arange(D.shape[0])*res; ys=-0.6+np.arange(D.shape[1])*res
from scipy import ndimage
# orbit: on right side x>0 (character left = +x). basin: depth lower than smoothed-large by thr
ref=ndimage.maximum_filter(np.where(np.isfinite(D),D,-1),size=int(0.25/res))
deep=(ref-D)>0.12
lab,nl=ndimage.label(deep)
def region_at(x,y):
    return lab[int((x+0.7)/res),int((y+0.6)/res)]
for side,sg in (('L',1),('R',-1)):
    r=region_at(sg*0.25,0.15)
    if r==0:
        # search nearest labelled cell
        cand=np.argwhere(lab>0); c=np.array([(sg*0.25+0.7)/res,(0.15+0.6)/res]); r=lab[tuple(cand[np.argmin(np.linalg.norm(cand-c,axis=1))])]
    cells=np.argwhere(lab==r); cx=xs[cells[:,0]]; cy=ys[cells[:,1]]
    def rim(k):
        # step outward from region cell k until surface front (not deep) -> use vertex at that cell
        return k
    def pick(sel):
        c=cells[sel]; 
        # move one step outward to rim: take neighbouring non-deep cell with max z
        best=None
        for dx in (-2,-1,0,1,2):
            for dy in (-2,-1,0,1,2):
                a,b=c[0]+dx,c[1]+dy
                if 0<=a<D.shape[0] and 0<=b<D.shape[1] and not deep[a,b] and np.isfinite(D[a,b]):
                    if best is None or D[a,b]>D[best]: best=(a,b)
        return V[I[best]] if best else V[I[tuple(c)]]
    my=cy.mean()
    put('orbitale_'+side,pick(np.argmin(cy- 0*cx)))
    put('supraorbitale_'+side,pick(np.argmax(cy)))
    band=np.abs(cy-my)<0.03
    ii=np.where(band)[0]
    put('ectoconchion_'+side,pick(ii[np.argmax(sg*cx[ii])]))
    put('dacryon_'+side,pick(ii[np.argmin(sg*cx[ii])]))
    LM['_orbit_cells_'+side]=len(cells)
# nasal aperture: region containing (0,-0.05)
r=region_at(0.0,-0.02); cells=np.argwhere(lab==r); cx=xs[cells[:,0]]; cy=ys[cells[:,1]]
LM['_nasal_cells']=len(cells)
def pickc(c):
    best=None
    for dx in range(-2,3):
        for dy in range(-2,3):
            a,b=c[0]+dx,c[1]+dy
            if not deep[a,b] and np.isfinite(D[a,b]) and (best is None or D[a,b]>D[best]): best=(a,b)
    return V[I[best]] if best else V[I[tuple(c)]]
for side,sg in (('L',1),('R',-1)):
    k=np.argmax(sg*cx); put('alare_'+side,pickc(cells[k]))
put('nasospinale',[0,cy.min(),mid[(np.abs(mid[:,1]-cy.min())<0.02)&(mid[:,2]>0.6)][:,2].max()])
# --- lateral
for side,sg in (('L',1),('R',-1)):
    S=V[sg*V[:,0]>0]
    vault=S[(S[:,1]>0.0)&(S[:,2]>-0.7)&(S[:,2]<0.4)]; put('euryon_'+side,vault[np.argmax(np.abs(vault[:,0]))])
    zy=S[(S[:,2]>0.1)&(S[:,2]<0.6)&(S[:,1]>-0.35)&(S[:,1]<0.0)]; put('zygion_'+side,zy[np.argmax(np.abs(zy[:,0]))])
    ms=S[(np.abs(S[:,0])>0.3)&(S[:,2]>-0.4)&(S[:,2]<0.0)&(np.abs(S[:,0])<0.55)]; put('mastoidale_'+side,ms[np.argmin(ms[:,1])])
    M=Vm[sg*Vm[:,0]>0]
    co=M[M[:,2]<0.2]; put('condylion_'+side,co[np.argmax(np.abs(co[:,0]))])
    cr=M[M[:,2]>0.25]; put('coronion_'+side,cr[np.argmax(cr[:,1])])
    an=M[(M[:,2]<0.35)&(M[:,1]<-0.4)]; put('gonion_'+side,an[np.argmax(-an[:,1]*0.7071-(an[:,2])*0.7071+np.abs(an[:,0])*0.0)])
# porion: ear canal hole in parasagittal slices
for side,sg in (('L',1),('R',-1)):
    best=None
    for x0 in np.arange(0.36,0.52,0.01):
        for L in slice_loops(V,F,X,sg*x0)[1:]:
            c=L.mean(0)
            if -0.45<c[2]<0.1 and -0.4<c[1]<-0.05 and 20<len(L)<2000:
                ext=np.ptp(L[:,1:],0)
                if 0.04<ext.max()<0.2: best=(x0,L)
    if best: put('porion_'+side,best[1][np.argmax(best[1][:,1])]); LM['_porion_x_'+side]=float(best[0])
# frontotemporale: horizontal slice ~0.12 above supraorbitale, point whose outline normal is 60 deg from +z toward side
yft=(LM['supraorbitale_L'][1]+LM['supraorbitale_R'][1])/2+0.12
H=slice_loops(V,F,np.array([0,1.,0]),yft)[0]
for side,sg in (('L',1),('R',-1)):
    h=H[(sg*H[:,0]>0)&(H[:,2]>0.0)]; o=np.argsort(h[:,2]); h=h[o]
    t=np.gradient(h[:,[0,2]],axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-12
    nrm=np.stack([sg*np.abs(t[:,1]),np.abs(t[:,0])],1)  # outward-ish
    ang=np.degrees(np.arctan2(np.abs(t[:,1]),np.abs(t[:,0])))  # 0=normal forward(+z) ... 90=lateral
    from scipy.ndimage import uniform_filter1d
    ang=uniform_filter1d(ang,15)
    k=np.argmin(np.abs(ang-45)+ (h[:,2]<0.2)*100)
    put('frontotemporale_'+side,h[k])
# foramen magnum from midline bottom profile
bot=mid[(mid[:,1]<-0.1)&(mid[:,2]>-0.6)&(mid[:,2]<0.1)]
bs=bot[(bot[:,2]>-0.15)&(bot[:,2]<0.05)]; put('basion',bs[np.argmin(bs[:,1])])
oc=bot[(bot[:,2]<-0.2)&(bot[:,2]>-0.45)]
# opisthion: rim where the occipital floor turns up into the foramen: lowest-y point's forward neighbor with steep rise
oc=oc[np.argsort(oc[:,2])]; ymin=oc[:,1].min()
k=np.where((oc[:,1]>ymin+0.025)&(oc[:,2]>oc[np.argmin(oc[:,1]),2]))[0][0]; put('opisthion',oc[k-1])
# mandible midline
fm=midm
put('infradentale',fm[np.argmax(fm[:,1])])
put('menton',fm[np.argmin(fm[:,1])])
put('pogonion',fm[fm[:,1]<-0.7][np.argmax(fm[fm[:,1]<-0.7][:,2])])
put('gnathion',fm[np.argmax(fm[:,2]-fm[:,1])])
json.dump(LM,open('lm_raw.json','w'),indent=1)
for k,v in LM.items(): print(k, np.round(v,3) if isinstance(v,list) else v)
# dacryon refine: horizontal slice, first steep backward drop going laterally from midline
for side,sg in (('L',1),('R',-1)):
    yd=0.5*(LM['nasion'][1]+LM['rhinion'][1])
    H=slice_loops(V,F,np.array([0,1.,0]),yd)[0]
    h=H[(sg*H[:,0]>0.005)&(sg*H[:,0]<0.3)&(H[:,2]>0.55)]
    xs_=np.arange(0.01,0.25,0.005); zz=np.array([h[np.abs(sg*h[:,0]-x)<0.004][:,2].max() if (np.abs(sg*h[:,0]-x)<0.004).any() else np.nan for x in xs_])
    g=np.gradient(zz,xs_)
    k=np.where(g<-4)[0]
    if len(k): x=xs_[k[0]]; put('dacryon_'+side,[sg*x,yd,zz[k[0]]])
# symmetrize bilateral & snap to surface
from scipy.spatial import cKDTree
tc=cKDTree(V); tm=cKDTree(Vm)
mandk={'condylion','coronion','gonion'}
for k in list(LM):
    if k.endswith('_L') and not k.startswith('_'):
        b=k[:-2]; L_=np.array(LM[k]); R_=np.array(LM[b+'_R']); m=(L_+R_*[-1,1,1])/2
        for nm,p in ((k,m),(b+'_R',m*[-1,1,1])):
            t,VV=(tm,Vm) if b in mandk else (tc,V)
            put(nm,VV[t.query(p)[1]])
json.dump({k:v for k,v in LM.items() if not k.startswith('_')},open('lm_raw.json','w'),indent=1)
print('--- symmetrized'); [print(k,np.round(v,3)) for k,v in LM.items() if not k.startswith('_')]
