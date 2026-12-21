"""Approximate catalog models, based on supplied front-view screenshots."""
from pathlib import Path
import numpy as np
import trimesh
from scipy.interpolate import CubicSpline
# Reuse polished tube generator without rebuilding existing assets.
source=Path(__file__).with_name('create-frame-models.py').read_text()
exec(source.split('for name,(outline,top,bottom,thick,thin,double) in PROFILES.items():')[0])
OVAL=[(.16,.16),(.34,.31),(.72,.32),(1.12,.24),(1.10,-.02),(.96,-.29),(.67,-.34),(.38,-.25),(.20,-.08)]
BIG=[(.16,.27),(.30,.45),(.80,.46),(1.12,.36),(1.14,.04),(1.02,-.49),(.82,-.56),(.37,-.53),(.23,-.38),(.16,-.04)]
ANG=[(.17,.24),(.36,.40),(.84,.40),(1.12,.22),(1.10,-.12),(.94,-.45),(.48,-.47),(.24,-.28)]
# outline, frame, radius, lens top/bottom RGBA, double bridge, rimless
P={
'gentle-monster':(CAT,'#c98e9c',.014,None,False,False),
'maybach':(SQUARE,'#873e35',.036,None,False,False),
'fashion':(SQUARE,'#28282b',.015,None,False,True),
'dior':(ROUND,'#231b1b',.043,('#c48279','#e6b0a0',.48),True,False),
'rayban':(SQUARE,'#171719',.065,('#20242a','#34373a',.78),False,False),
'gucci':(BIG,'#a65b85',.046,('#392b63','#d68da9',.62),False,False),
'maiersha-eyewear':(OVAL,'#522432',.045,('#462a43','#a47988',.57),False,False),
'ce-aolise':(CAT,'#19171e',.065,('#352b4a','#9c849e',.65),False,False),
'polo-club':(ANG,'#77716b',.013,None,False,False),
'hawk-eye':(SQUARE,'#241e21',.024,None,False,False),
'coach':(CAT,'#a86b80',.023,None,False,False),
'paris-silver':(ROUND,'#777b80',.015,None,True,False),
}
def rgb(h):return [int(h[i:i+2],16) for i in (1,3,5)]
def lens(scene,side,pts,tint):
 p=np.array(pts); p=np.vstack([p,p[0]]); q=CubicSpline(np.linspace(0,1,len(p)),p,bc_type='periodic')(np.linspace(0,1,128,endpoint=False)); center=q.mean(axis=0); q[:,2]=.012; center[2]=.045
 # concentric rings for curved lens and smooth gradient
 v=np.vstack([center, *[center+(q-center)*r for r in (.25,.5,.75,1.)]])
 f=[]; n=len(q)
 for j in range(n): f.append([0,1+j,1+(j+1)%n])
 for k in range(3):
  for j in range(n):
   a=1+k*n+j;b=1+k*n+(j+1)%n;c=b+n;d=a+n;f.extend([[a,b,c],[a,c,d]])
 m=trimesh.Trimesh(v,f,process=False);m.fix_normals()
 top,bottom,alpha=tint; t=np.clip((v[:,1]-q[:,1].min())/np.ptp(q[:,1]),0,1); colors=np.column_stack([np.array(rgb(bottom))[None,:]*(1-t[:,None])+np.array(rgb(top))[None,:]*t[:,None],np.full(len(v),alpha*255)]).astype(np.uint8)
 m.visual=trimesh.visual.ColorVisuals(m,vertex_colors=colors)
 # Explicit alpha blend material is added to exported GLB below.
 scene.add_geometry(m,node_name=f'lens_{side}',geom_name=f'lens_{side}')
import json,struct
for name,(outline,color,r,tint,double,rimless) in P.items():
 scene=trimesh.Scene()
 for side in (-1,1):
  pts=[(side*x,y,0) for x,y in outline]
  if not rimless:tube(scene,f'rim_{side}',pts,r,color,True)
  else:tube(scene,f'brow_{side}',pts[:4],r,color)
  if tint:lens(scene,side,pts,tint)
  elif rimless:lens(scene,side,pts,('#dce5e8','#f0f5f6',.10))
  tube(scene,f'hinge_{side}',[(side*1.10,.23,0),(side*1.24,.20,-.04)],max(r,.022),color)
  tube(scene,f'arm_{side}',[(side*1.24,.20,-.04),(side*1.25,.19,-.55),(side*1.24,.15,-1.25),(side*1.19,-.12,-1.75)],max(r*.8,.023),'#a32d39' if name=='hawk-eye' else color)
 tube(scene,'bridge',[(-.17,.20,0),(-.09,.29,.02),(0,.30,.03),(.09,.29,.02),(.17,.20,0)],max(r*.7,.014),'#b99b70' if name=='dior' else color)
 if double:tube(scene,'top_bar',[(-.70,.43,0),(0,.44,0),(.70,.43,0)],.012,'#b99b70' if name=='dior' else color)
 data=scene.export(file_type='glb',include_normals=True); size,typ=struct.unpack_from('<II',data,12); doc=json.loads(data[20:20+size]); tail=data[20+size:]; mats=doc.setdefault('materials',[])
 for mesh in doc['meshes']:
  if mesh.get('name','').startswith('lens_'):
   idx=len(mats);mats.append({'name':'Tinted lens','alphaMode':'BLEND','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':.18}})
   for prim in mesh['primitives']:prim['material']=idx
 js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*((-len(js))%4); result=struct.pack('<4sII',b'glTF',2,20+len(js)+len(tail))+struct.pack('<II',len(js),typ)+js+tail
 (OUT/f'{name}-demo.glb').write_bytes(result)
