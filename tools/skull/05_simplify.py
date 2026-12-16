import numpy as np, fast_simplification as fs, time
for k,t in [('cranium',40000),('mandible',10000)]:
    V=np.load(f'{k}_V.npy'); F=np.load(f'{k}_F.npy')
    t0=time.time(); v,f=fs.simplify(V.astype(np.float32),F.astype(np.int32),target_reduction=1-t/len(F))
    E=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]).astype(np.int64); key=np.minimum(E[:,0],E[:,1])*len(v)+np.maximum(E[:,0],E[:,1]); _,c=np.unique(key,return_counts=True)
    print(k,len(v),len(f),'bnd',(c==1).sum(),'nm',(c>2).sum(),round(time.time()-t0,1),'s')
    np.save(f'{k}_lo_V.npy',v); np.save(f'{k}_lo_F.npy',f)
