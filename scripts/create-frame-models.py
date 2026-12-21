"""Generate approximate open-temple GLB models from visual PNG references.
Requires numpy, scipy and trimesh. Existing traced StarLight is preserved.
"""
from pathlib import Path
import numpy as np
import trimesh
from scipy.interpolate import CubicSpline

OUT = Path(__file__).resolve().parents[1] / 'public/ar'
# Right lens outlines in normalized front coordinates, eye level y=0.
SQUARE = [(0.17,.27),(.42,.40),(.83,.40),(1.12,.30),(1.13,.05),(1.02,-.40),(.77,-.49),(.43,-.47),(.24,-.33),(.15,-.05)]
ROUND = [(0.17,.20),(.34,.40),(.72,.43),(1.04,.32),(1.13,.08),(1.04,-.31),(.82,-.53),(.50,-.56),(.26,-.37),(.15,-.07)]
CAT = [(0.17,.23),(.40,.39),(.80,.42),(1.13,.29),(1.10,.01),(.99,-.40),(.73,-.50),(.43,-.48),(.24,-.30),(.15,-.04)]
PROFILES = {
 '557-cat-eye-elegance-blue': (CAT,'#12333c','#b69a63',.020,.013,False),
 'gentleman-black': (SQUARE,'#161619','#393638',.028,.012,False),
 'gentleman-gray': (SQUARE,'#54545a','#55555a',.029,.014,False),
 'model-violet': (SQUARE,'#4e153d','#4e153d',.045,.038,False),
 'nike-square-minimal-black': (SQUARE,'#17191b','#242426',.036,.014,False),
 'nike-square-minimal-blue': (SQUARE,'#22354a','#a0a3a6',.036,.006,False),
 'paris-sample-rose-gold': (ROUND,'#b98b76','#594b47',.014,.013,True),
}
def material(color):
 return trimesh.visual.material.PBRMaterial(baseColorFactor=[int(color[i:i+2],16) for i in (1,3,5)]+[255], metallicFactor=.12 if color in ("#161619", "#17191b", "#4e153d", "#22354a") else .55, roughnessFactor=.28)
def tube(scene,name,points,radius,color,closed=False):
 p=np.asarray(points,float)
 if closed: p=np.vstack([p,p[0]])
 t=np.linspace(0,1,len(p)); count=160 if closed else 72
 curve=CubicSpline(t,p,bc_type='periodic' if closed else 'natural')
 ts=np.linspace(0,1,count,endpoint=not closed); q=curve(ts)
 tangent=curve(ts,1); tangent/=np.linalg.norm(tangent,axis=1)[:,None]
 ref=np.tile([0.,0.,1.],(len(q),1)) if np.ptp(q[:,2])<.1 else np.tile([0.,1.,0.],(len(q),1))
 u=np.cross(tangent,ref); u/=np.linalg.norm(u,axis=1)[:,None]; v=np.cross(tangent,u)
 sides=24; a=np.arange(sides)*2*np.pi/sides
 r=np.array([radius(x) for x in q]) if callable(radius) else np.full(len(q),radius)
 # Elliptical section gives temples a realistic flattened profile.
 aspect=1.65 if name.startswith('arm_') else .78 if name.startswith(('rim_','brow_')) else 1.
 vertices=(q[:,None,:]+r[:,None,None]*(u[:,None,:]*np.cos(a)[None,:,None]+aspect*v[:,None,:]*np.sin(a)[None,:,None])).reshape(-1,3)
 faces=[]
 for i in range(len(q) if closed else len(q)-1):
  for j in range(sides):
   a0=i*sides+j;b=i*sides+(j+1)%sides;c=((i+1)%len(q))*sides+(j+1)%sides;d=((i+1)%len(q))*sides+j;faces.extend([(a0,b,c),(a0,c,d)])
 if not closed:
  vertices=np.vstack([vertices,q[0],q[-1]])
  for j in range(sides):
   faces.extend([(len(vertices)-2,(j+1)%sides,j),(len(vertices)-1,(len(q)-1)*sides+j,(len(q)-1)*sides+(j+1)%sides)])
 mesh=trimesh.Trimesh(vertices=vertices,faces=faces,process=False); mesh.fix_normals(); mesh.visual=trimesh.visual.TextureVisuals(material=material(color)); scene.add_geometry(mesh,node_name=name,geom_name=name)
for name,(outline,top,bottom,thick,thin,double) in PROFILES.items():
 scene=trimesh.Scene()
 for side in (-1,1):
  pts=[(side*x,y,0) for x,y in outline]
  # Continuous front rim, plus a thicker colored brow where appropriate.
  tube(scene,f'rim_{side}',pts,thin,bottom,True)
  tube(scene,f'brow_{side}',pts[:5],lambda q: thin+(thick-thin)*np.sin(np.pi*np.clip((q[0]*side-.17)/.96,0,1))**.5,top)
  tube(scene,f'hinge_{side}',[(side*1.10,.23,0),(side*1.24,.20,-.04)],max(thick,.025),top)
  tube(scene,f'arm_{side}',[(side*1.24,.20,-.04),(side*1.25,.19,-.55),(side*1.24,.15,-1.25),(side*1.19,-.12,-1.75)],max(thick,.023),top)
 tube(scene,'bridge',[(-.17,.20,0),(-.09,.29,.02),(0,.30,.03),(.09,.29,.02),(.17,.20,0)],max(thick,.017),top)
 if double: tube(scene,'top_bar',[(-.70,.43,0),(0,.44,0),(.70,.43,0)],.012,top)
 (OUT/f'{name}-demo.glb').write_bytes(scene.export(file_type='glb', include_normals=True))
