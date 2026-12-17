import json, sys, numpy as np
from gnm.shape import gnm_numpy, semantic_sampler as ss
g = gnm_numpy.GNM.from_remote(version=gnm_numpy.GNMMajorVersion.V3, variant=gnm_numpy.GNMVariant.HEAD)
T = np.asarray(g.triangles)
def mask(name): return np.asarray(g.vertex_group_mask(name)).astype(bool)
skin=mask('skin'); eyes=mask('eyes'); iris=mask('irises')|mask('pupils'); pup=mask('pupils')
teeth=mask('teeth'); gums=mask('gums'); tong=mask('tongue')
def faces_of(m): return T[m[T].all(1)]
ext=mask('eye_exteriors'); intr=mask('eye_interiors')
groups=[('skin',faces_of(skin),'#c99a82',.55),('sclera',T[intr[T].all(1)&~iris[T].any(1)],'#eeeae4',.3),('cornea',faces_of(ext),'#ffffff',.05),
 ('iris',T[iris[T].any(1)&~pup[T].all(1)&intr[T].all(1)],'#5a7a95',.3),('pupil',faces_of(pup),'#111111',.3),
 ('teeth',faces_of(teeth),'#efe9d8',.35),('gums',faces_of(gums),'#b5585a',.5),('tongue',faces_of(tong),'#b8606a',.6)]
for n,f,_,_ in groups: print(n,len(f),file=sys.stderr)
c0=None
def export(V,path,skincol='#c99a82',iriscol='#5a7a95'):
  global c0
  V=np.asarray(V)*1000
  if c0 is None:
    s=V[skin]; c0=np.array([0,(s[:,1].min()+s[:,1].max())/2,0])
  V=V-c0
  parts=[]
  for n,f,col,r in groups:
    if not len(f): continue
    u=np.unique(f); rm=-np.ones(len(V),int); rm[u]=np.arange(len(u))
    op=0.12 if n=='cornea' else 1
    parts.append({'opacity':op,'positions':np.round(V[u],2).tolist(),'faces':rm[f].tolist(),'color':skincol if n=='skin' else (iriscol if n=='iris' else col),'rough':r})
  json.dump({'parts':parts},open(path,'w'))
idS=ss.IdentitySampler(); exS=ss.ExpressionSampler()
rng=np.random.default_rng(3)
skins={'WHITE':'#d8a98f','BLACK':'#7a4b36','ASIAN':'#d6aa84','MIDDLE_EASTERN':'#b98563'}
import sys
if len(sys.argv)>1: export(g(identity=np.load('/tmp/gnm_ids.npz')['MALE_WHITE']),'/tmp/viz/gnm_t2.json'); sys.exit()
export(g.template_vertex_positions,'/tmp/viz/gnm_template.json')
ids={}
for gen in ['MALE','FEMALE']:
  for eth in ['WHITE','BLACK','ASIAN','MIDDLE_EASTERN']:
    i=idS.sample_identity(getattr(ss.Gender,gen),getattr(ss.Ethnicity,eth),num_samples=1)[0]
    ids[gen+'_'+eth]=np.asarray(i)
    export(g(identity=i),f'/tmp/viz/gnm_{gen}_{eth}.json',skins[eth],'#5a7a95' if eth=='WHITE' else '#4a2f1f')
np.savez('/tmp/gnm_ids.npz',**ids)
i=ids['MALE_WHITE']
for ex in ['HAPPY','SMILE_WIDE','SURPRISE','PUCKER','FUNNELER','SNARL','DISGUST','BLOW','CORNERS_DOWN','WINK_LEFT']:
  e=exS.sample_expression(getattr(ss.Expression,ex),num_samples=1)[0]
  export(g(identity=i,expression=e),f'/tmp/viz/gnm_ex_{ex}.json',skins['WHITE'])
print('ok')
