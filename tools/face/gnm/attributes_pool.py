import sys,numpy as np
sys.argv=['x']; exec(open('/tmp/gnm_gen.py').read().split("idS=ss.IdentitySampler()")[0])
from gnm.shape.semantic_sampler import _create_combined_one_hot_labels
idS=ss.IdentitySampler()
G=['FEMALE','MALE'];E=['MIDDLE_EASTERN','ASIAN','WHITE','BLACK']
def lab(gen,eth): return _create_combined_one_hot_labels(np.array([[getattr(ss.Gender,gen),getattr(ss.Ethnicity,eth)]]),2,4)
rng=np.random.default_rng(0)
ids=[];cls=[]
for gen in G:
  for eth in E:
    z=rng.normal(size=(250,64)).astype('float32')
    ids.append(idS._decoder.predict([z,np.repeat(lab(gen,eth),250,0)])); cls+= [(gen,eth)]*250
ids=np.concatenate(ids)
M=lambda n: np.asarray(g.vertex_group_mask(n)).astype(bool)
ear=M('ears')&M('left'); nose=M('nose_region'); ul=M('upper_lip'); ll=M('lower_lip')
cheek=M('left_cheek_region')|M('left_parotid_region'); chin=M('chin_region')
skin=M('skin')
def metrics(V):
  V=V*1000
  e=V[ear]; n=V[nose]; l=V[ul|ll]
  return [V[cheek][:,0].mean(), np.ptp(e[:,1]), np.ptp(n[:,1]), np.ptp(l[:,1]), V[chin][:,1].min(), V[chin][:,2].mean()]
X=np.array([metrics(g(identity=i)) for i in ids])
np.savez('/tmp/gnm_pool.npz',ids=ids,X=X,cls=np.array([a+'_'+b for a,b in cls]))
print(X.mean(0).round(1),X.std(0).round(1))
