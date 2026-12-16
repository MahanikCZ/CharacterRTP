import json, struct, numpy as np
b=open('/mnt/project-files/lidska-lebka.glb','rb').read()
jl=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+jl])
off=20+jl; bl=struct.unpack('<I',b[off:off+4])[0]; bin_=b[off+8:off+8+bl]
p=j['meshes'][0]['primitives'][0]
def acc(i,dt,nc):
    a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]
    o=v.get('byteOffset',0)+a.get('byteOffset',0)
    return np.frombuffer(bin_,dtype=dt,count=a['count']*nc,offset=o).reshape(-1,nc) if nc>1 else np.frombuffer(bin_,dtype=dt,count=a['count'],offset=o)
P=acc(p['attributes']['POSITION'],np.float32,3).copy()
F=acc(p['indices'],np.uint32,1).reshape(-1,3).copy()
np.save('P.npy',P); np.save('F.npy',F)
for k in ['images','textures','materials']: print(k, json.dumps(j.get(k))[:500])
for i in j['images']:
    print('img view bytes', j['bufferViews'][i['bufferView']]['byteLength'])
