import sys,numpy as np
sys.argv=['x']; exec(open('/tmp/gnm_attr.py').read().split("rng=np.random")[0])
P=np.load('/tmp/gnm_pool.npz'); ids=P['ids']; X=P['X']
Z=(X-X.mean(0))/X.std(0)
def direction(s):
  s=(s-s.mean())/s.std(); C=ids-ids.mean(0); return (C*s[:,None]).mean(0)  # per 1 sigma
fat=direction(Z[:,0]); age=direction(Z[:,1]+Z[:,2]-Z[:,3]-0.5*Z[:,4])
def base(gen,eth): return idS._decoder.predict([np.zeros((1,64),'float32'),lab(gen,eth)])[0]
out=[('fat_m',base('MALE','WHITE')+4.0*fat,'#d8a98f','#5a7a95'),
     ('thin_f',base('FEMALE','WHITE')-3.5*fat,'#e0b29a','#6b8a5a'),
     ('old_m',base('MALE','WHITE')+4.0*age-1.5*fat,'#d3a28c','#5a7a95'),
     ('old_f',base('FEMALE','WHITE')+4.0*age-1.5*fat,'#e0b29a','#6b8a5a'),
     ('avg_m',base('MALE','WHITE'),'#d8a98f','#5a7a95'),('avg_f',base('FEMALE','WHITE'),'#e0b29a','#6b8a5a')]
for n,i,c,ic in out: export(g(identity=i),f'/tmp/viz/k_{n}.json',c,ic)
np.savez('/tmp/gnm_dirs.npz',fat=fat,age=age)
