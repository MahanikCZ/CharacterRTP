import numpy as np, json, struct
LM={k:np.array(v) for k,v in json.load(open('lm_raw.json')).items()}
po=(LM['porion_L']+LM['porion_R'])/2; orb=(LM['orbitale_L']+LM['orbitale_R'])/2
d=orb-po; th=np.arctan2(d[1],d[2]); c,s=np.cos(th),np.sin(th)
R=np.array([[1,0,0],[0,c,-s],[0,s,c]])
GOL=np.linalg.norm(LM['glabella']-LM['opisthocranion']); k=186.0/GOL
print('tilt deg',np.degrees(th),'GOL units',GOL,'mm/unit',k)
T=lambda P:((P-po)@R.T)*k
out={n:T(p).round(2).tolist() for n,p in LM.items()}
print('FH check orbitale y',out['orbitale_L'][1],'porion y',out['porion_L'][1])
json.dump({'units':'mm','frame':'origin=mid-porion, Frankfurt horizontal, +Y up, +Z front, +X = left side of skull','scale_note':'GOL scaled to 186 mm','landmarks':out},open('skull_landmarks.json','w'),indent=1)
# glb with two meshes
def glb(meshes,path):
    bins=b''; views=[]; accs=[]; ms=[]; nodes=[]
    for name,V,F in meshes:
        u=np.unique(F); rm=-np.ones(len(V),np.int64); rm[u]=np.arange(len(u)); V=V[u]; F=rm[F]
        V=V.astype(np.float32); F=F.astype(np.uint32)
        # normals
        N=np.zeros_like(V); fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
        for i in range(3): np.add.at(N,F[:,i],fn)
        nl=np.linalg.norm(N,axis=1); N[nl<1e-12]=[0,1,0]; nl[nl<1e-12]=1; N=(N/nl[:,None]).astype(np.float32)
        a0=len(accs)
        for arr,tgt,typ,ct in ((V,34962,'VEC3',5126),(N,34962,'VEC3',5126),(F.ravel(),34963,'SCALAR',5125)):
            while len(bins)%4: bins+=b'\0'
            b=arr.tobytes(); views.append({'buffer':0,'byteOffset':len(bins),'byteLength':len(b),'target':tgt}); bins+=b
            acc={'bufferView':len(views)-1,'componentType':ct,'count':len(arr) if typ!='SCALAR' else arr.size,'type':typ}
            if typ=='VEC3': acc['min']=arr.min(0).tolist(); acc['max']=arr.max(0).tolist()
            accs.append(acc)
        ms.append({'name':name,'primitives':[{'attributes':{'POSITION':a0,'NORMAL':a0+1},'indices':a0+2,'material':0}]})
        nodes.append({'name':name,'mesh':len(ms)-1})
    while len(bins)%4: bins+=b'\0'
    j={'asset':{'version':'2.0','generator':'CharacterRTP skull prep'},'scene':0,'scenes':[{'nodes':list(range(len(nodes)))}],'nodes':nodes,'meshes':ms,
       'materials':[{'name':'Kost','pbrMetallicRoughness':{'baseColorFactor':[0.89,0.85,0.78,1],'metallicFactor':0,'roughnessFactor':0.8}}],
       'accessors':accs,'bufferViews':views,'buffers':[{'byteLength':len(bins)}]}
    js=json.dumps(j).encode(); js+=b' '*((4-len(js)%4)%4)
    out=struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(bins))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(bins),0x004E4942)+bins
    open(path,'wb').write(out)
cr=(T(np.load('cranium_lo_V.npy').astype(np.float64)),np.load('cranium_lo_F.npy'))
md=(T(np.load('mandible_lo_V.npy').astype(np.float64)),np.load('mandible_lo_F.npy'))
glb([('Lebka',*cr),('Dolni_celist',*md)],'skull_mm.glb')
np.save('xf.npy',np.concatenate([po,[th,k]]))
allv=np.vstack([cr[0],md[0]]); print('bounds mm',allv.min(0).round(1),allv.max(0).round(1))
