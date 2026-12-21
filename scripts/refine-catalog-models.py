"""Hand-traced front contours from supplied catalog screenshots; not measured CAD."""
from pathlib import Path
import numpy as np
# Reuse existing mesh and lens helpers, without running their generation loops.
exec(Path(__file__).with_name('create-catalog-models.py').read_text().split('for name,(outline,color,r,tint,double,rimless) in P.items():')[0])
# right lens pixel landmarks, inner top -> outer top -> bottom -> inner bottom.
# Coordinates refer to supplied screenshots; center and width normalize to existing pose.
profiles={
'gentle-monster':(114,91,200,[(127,90),(135,79),(155,72),(183,70),(203,75),(207,86),(200,104),(188,123),(174,132),(157,134),(143,124),(133,108)],'#c47b8c','#c0a67d',.010,.009,None,False,False),
'maybach':(354,88,200,[(365,84),(374,73),(399,69),(428,70),(447,77),(447,94),(438,116),(428,128),(407,131),(384,129),(373,118),(365,99)],'#873b30','#873b30',.023,.023,None,False,False),
'fashion':(597,80,200,[(610,73),(635,70),(667,70),(688,75),(690,86),(682,102),(673,108),(640,109),(618,105),(612,92)],'#292a29','#b8b8b2',.009,.004,None,False,True),
'dior':(839,92,200,[(850,85),(860,72),(880,66),(903,67),(922,78),(930,96),(925,114),(911,128),(891,132),(872,126),(858,112),(851,98)],'#21191a','#21191a',.026,.026,('#c48279','#e6b0a0',.48),True,False),
'rayban':(113,349,184,[(124,345),(134,332),(158,328),(183,329),(201,335),(201,352),(193,371),(183,380),(158,383),(140,379),(130,366)],'#171719','#171719',.047,.047,('#20242a','#34373a',.78),False,False),
'gucci':(355,350,200,[(367,344),(375,328),(398,325),(433,325),(451,332),(452,354),(447,382),(440,401),(419,405),(391,404),(379,398),(372,374)],'#77517b','#b9778d',.030,.027,('#392b63','#d68da9',.62),False,False),
'maiersha-eyewear':(597,350,196,[(608,350),(622,342),(649,337),(677,338),(692,345),(691,355),(680,371),(662,383),(644,386),(626,379),(615,365)],'#522432','#522432',.026,.026,('#462a43','#a47988',.57),False,False),
'ce-aolise':(839,352,196,[(851,350),(865,339),(889,332),(914,331),(934,338),(934,353),(925,378),(913,395),(897,403),(879,401),(864,389),(856,370)],'#19171e','#19171e',.039,.030,('#352b4a','#9c849e',.65),False,False),
'polo-club':(114,635,194,[(127,631),(136,615),(156,610),(181,610),(197,620),(204,638),(199,659),(190,673),(173,679),(151,677),(138,667),(129,650)],'#77716b','#77716b',.009,.009,None,False,False),
'hawk-eye':(270,173,200,[(283,169),(296,160),(322,157),(350,158),(365,165),(363,187),(355,207),(343,216),(319,218),(297,213),(290,197)],'#922d3c','#252323',.014,.009,None,False,False),
'coach':(511,172,200,[(524,169),(537,155),(562,150),(588,150),(605,159),(607,174),(597,194),(581,208),(563,213),(546,208),(532,194)],'#a86b80','#a86b80',.014,.010,None,False,False),
'paris-silver':(270,718,200,[(284,710),(297,696),(319,691),(344,693),(360,705),(365,722),(359,744),(344,760),(324,768),(306,763),(291,747),(284,730)],'#777b80','#454545',.010,.010,None,True,False),
}
# Keep existing PNG-based models but refine their individual contours too.
profiles.update({
'gentleman-black':(996,163,200,[(1008,157),(1020,144),(1043,139),(1070,139),(1088,146),(1087,165),(1079,184),(1066,195),(1044,197),(1024,191),(1015,176)],'#29282a','#454345',.020,.009,None,False,False),
'gentleman-gray':(996,163,200,[(1008,157),(1020,144),(1043,139),(1070,139),(1088,146),(1087,165),(1079,184),(1066,195),(1044,197),(1024,191),(1015,176)],'#54545a','#77777a',.020,.009,None,False,False),
'nike-square-minimal-black':(754,438,200,[(767,432),(780,421),(804,416),(832,417),(848,424),(846,443),(837,462),(825,469),(802,470),(780,465),(772,450)],'#17191b','#242426',.027,.009,None,False,False),
'nike-square-minimal-blue':(754,438,200,[(767,432),(780,421),(804,416),(832,417),(848,424),(846,443),(837,462),(825,469),(802,470),(780,465),(772,450)],'#22354a','#a0a3a6',.027,.009,None,False,False),
'paris-sample-rose-gold':(270,430,200,[(284,422),(297,408),(319,403),(344,405),(360,417),(365,434),(359,456),(344,472),(324,480),(306,475),(291,459),(284,442)],'#3d3332','#3d3332',.010,.010,None,True,False),
'557-cat-eye-elegance-blue':(127,91,194,[(139,86),(149,73),(170,66),(194,66),(211,74),(215,88),(210,106),(200,121),(182,128),(163,126),(148,116),(141,102)],'#12333c','#b69a63',.012,.009,None,False,False),
'model-violet':(474,440,116,[(481,435),(490,427),(504,427),(519,430),(526,436),(523,450),(517,460),(505,464),(492,460),(485,449)],'#4e153d','#4e153d',.035,.028,None,False,False),
})
for name,(cx,cy,w,xy,top,bottom,rt,rb,tint,double,rimless) in profiles.items():
 scene=trimesh.Scene(); s=2.48/w
 outline=[((x-cx)*s,(cy-y)*s) for x,y in xy]; hinge=max(outline,key=lambda p:p[0]); hx,hy=hinge
 for side in (-1,1):
  pts=[(side*x,y,0) for x,y in outline]
  if not rimless:
   tube(scene,f'rim_{side}',pts,rb,bottom,True)
  tube(scene,f'brow_{side}',pts[:5],rt,top)
  if tint:lens(scene,side,pts,tint)
  elif rimless:lens(scene,side,pts,('#dce5e8','#f0f5f6',.08))
  tube(scene,f'hinge_{side}',[(side*hx,hy,0),(side*1.24,hy,-.04)],max(rt,.015),top)
  tube(scene,f'arm_{side}',[(side*1.24,hy,-.04),(side*1.25,hy-.01,-.55),(side*1.24,hy-.05,-1.25),(side*1.19,hy-.32,-1.75)],max(rt*.8,.016),top)
 x,y=outline[0]; bridgecolor='#b99b70' if name in ('dior','gentle-monster','paris-sample-rose-gold','557-cat-eye-elegance-blue') else top
 tube(scene,'bridge',[(-x,y,0),(-x/2,y+.035,.02),(0,y+.035,.03),(x/2,y+.035,.02),(x,y,0)],max(rt*.65,.009),bridgecolor)
 if double:
  ymax=max(y for x,y in outline); tube(scene,'top_bar',[(-.96,ymax,.0),(0,ymax+.015,0),(.96,ymax,0)],.009,bridgecolor)
 data=scene.export(file_type='glb',include_normals=True); size,typ=struct.unpack_from('<II',data,12); doc=json.loads(data[20:20+size]); tail=data[20+size:]; mats=doc.setdefault('materials',[])
 for mesh in doc['meshes']:
  if mesh.get('name','').startswith('lens_'):
   idx=len(mats);mats.append({'alphaMode':'BLEND','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':.18}})
   for prim in mesh['primitives']:prim['material']=idx
 js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*((-len(js))%4); (OUT/f'{name}-demo.glb').write_bytes(struct.pack('<4sII',b'glTF',2,20+len(js)+len(tail))+struct.pack('<II',len(js),typ)+js+tail)
