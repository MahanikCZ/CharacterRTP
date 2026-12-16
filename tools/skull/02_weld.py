import numpy as np
P=np.load('P.npy'); F=np.load('F.npy').astype(np.int64)
q=np.round(P*1e5).astype(np.int64)
u,idx,inv=np.unique(q,axis=0,return_index=True,return_inverse=True); inv=inv.ravel()
V=P[idx].astype(np.float64); Fw=inv[F]
np.save('V.npy',V); np.save('Fw.npy',Fw)
