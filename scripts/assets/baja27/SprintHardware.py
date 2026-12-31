"""Build the separate No. 27 bed, roll cage, lamps and spare sockets with Blender.
No donor files are loaded by Blender. The runtime builder binds the two spares.
"""
import bpy,sys,math
from math import pi,cos,sin,radians
from pathlib import Path
from mathutils import Matrix,Vector
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []

if not args:raise SystemExit('Expected a .glb output path after --')
target=Path(args[0]).resolve()
if target.suffix.lower()!='.glb':raise SystemExit('Use a .glb target')
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
V=Vector
body=bpy.data.objects.new('Hardware mount',None)
sc.collection.objects.link(body)
kit=bpy.data.collections.new('SPRINT | hardware')
sc.collection.children.link(kit)
def finish(name,color,metal=.0,rough=.35,emit=0):
 m=bpy.data.materials.new(name);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*color,1)
 p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 if emit:
  p.inputs['Emission Color'].default_value=(*color,1);p.inputs['Emission Strength'].default_value=emit
 return m
mat=finish('Powder coat | gunmetal',(.052,.065,.078),.72,.26)
dark=finish('Anodized | black',(.014,.016,.021),.28,.33)
alloy=finish('Alloy | satin',(.34,.37,.38),.84,.31)
amber=finish('Amber | optic',(1,.26,.009),.25,.24,2.8)
warm=finish('Amber | lens',(1,.35,.025),.2,.22,4.1)
orange=finish('Rescue | vermilion',(.93,.116,.012),.28,.31)
belt=finish('Tie down | ballistic nylon',(.95,.163,.012),.02,.59)
def attach(o,name,m):
 o.name=name
 for c in list(o.users_collection):c.objects.unlink(o)
 kit.objects.link(o);o.parent=body
 o.data.materials.append(m)
 return o
def block(name,pos,dims,m=mat,bevel=.005,rot=0):
 bpy.ops.mesh.primitive_cube_add(size=1,location=pos)
 o=attach(bpy.context.object,name,m)
 for v in o.data.vertices:
  for j in range(3):v.co[j]*=dims[j]
 o.rotation_euler.x=rot
 if bevel:
  b=o.modifiers.new('Rounded edges','BEVEL');b.width=bevel;b.segments=3
  o.modifiers.new('Flat faces','WEIGHTED_NORMAL')
 return o
def tube(a,b,r,m=mat,name='Round bar',detail=24):
 a=V(a);b=V(b);d=b-a
 bpy.ops.mesh.primitive_cylinder_add(vertices=detail,radius=r,depth=d.length,location=(a+b)/2)
 o=attach(bpy.context.object,name,m);o.rotation_euler=d.to_track_quat('Z','Y').to_euler()
 for f in o.data.polygons:f.use_smooth=len(f.vertices)==4
 return o
def hoop(points,r,m=mat,name='Bend'):
 cv=bpy.data.curves.new(name,'CURVE');cv.dimensions='3D';cv.bevel_depth=r;cv.bevel_resolution=3;cv.use_fill_caps=True
 sp=cv.splines.new('POLY');sp.points.add(len(points)-1)
 for p,q in zip(sp.points,points): p.co=(*q,1.)
 return attach(bpy.data.objects.new(name,cv),name,m)
def rounded(points,r,m=mat,name='Mandrel bend',d=.072):
 vs=list(map(V,points));ps=[vs[0]]
 for a,b,c in zip(vs,vs[1:],vs[2:]):
  e=b+(a-b).normalized()*d;f=b+(c-b).normalized()*d
  ps.extend(e*(1-t)**2+2*t*(1-t)*b+f*t*t for t in [i/10 for i in range(11)])
 return hoop(ps+[vs[-1]],r,m,name)
# Two lower carrier rails straddle the center of the bed. Both are supported
# by factory-height mounting plates, keeping the donor tailgate independent.
for s in (-1,1):
 x=s*.753
 block('Polymer isolator',(.719*s,1.373,1.371),(.042,2.074,.019),dark)
 block('Bed cap',(x,1.373,1.388),(.104,2.074,.024),mat)
 for y in [.351,.595,.864,1.1,1.356,1.76,2.113,2.37]:
  tube((x,y,1.398),(x,y,1.406),.013,alloy,'M12',6)
 a=V((x,1.391,1.400));b=V((.662*s,.437,1.919))
 tube(a,b,.032,name='Bed diagonal')
 elbow=a.lerp(b,.41)
 tube((x,.416,1.431),elbow,.022,name='Lower strut')
 tube((x,.872,1.398),elbow,.021,name='Triangulation')
 for u in [.078,.63,.653,.872]:
  p=a.lerp(b,u);d=(b-a).normalized()
  v=.024 if u in [.078,.872] else .006
  tube(p-v*d,p+v*d,.0345,orange,'Race collar')
 for y in [.406,1.391,1.958]:
  block('Mount foot',(x,y,1.41),(.088,.09,.019),dark,.005)
rounded([(-.753,.411,1.392),(-.660,.437,1.943),(.660,.437,1.943),(.753,.411,1.392)],.036,name='Main hoop',d=.104)
# Split the central crossbrace so the bars meet at the weld.
for s in [-1,1]:
 tube((.738*s,.414,1.475),(0,.426,1.742),.023)
 tube((0,.426,1.742),(-.555*s,.437,1.943),.023)
 tube((s*.562,.437,1.934),(s*.562,.437,2.007),.017)
 tube((s*.562,.437,1.93),(s*.562,.437,1.971),.024,orange,'Lamp foot')
tube((-.63,.437,2.005),(.63,.437,2.005),.024)
# Behind-cab reservoir with fitted end caps, support saddles and restraint bands.
for s in [-1,1]:
 x=s*.591
 tube((x,.438,1.47),(x,.671,1.47),.025,name='Saddle')
 tube((x,.663,1.47),(x,.663,1.32),.025,name='Saddle')
 tube((x,.443,1.456),(.731*s,.424,1.456),.025,name='Reservoir support')
 tube((x,.663,1.463),(.749*s,.661,1.409),.021,name='Strut')
 tube((s*.520,.661,1.317),(s*.551,.661,1.317),.091,alloy,'Reservoir end')
 tube((s*.549,.661,1.317),(s*.582,.661,1.317),.022,orange,'Service port',8)
 for p in [.323,.438]:
  tube((s*(p-.014),.661,1.317),(s*(p+.014),.661,1.317),.099,orange,'Tank strap')
  tube((s*p,.661,1.409),(s*p,.661,1.473),.011,alloy,'Tank anchor')
tube((-.59,.661,1.473),(.59,.661,1.473),.022,name='Tank yoke')
tube((-.529,.661,1.317),(.529,.661,1.317),.096,dark,'Reservoir')
# Two spares have a 37 mm center gap. Keep side flanges clear of the bed rails.
tilt=radians(27)
up=V((0,-cos(tilt),sin(tilt)))
n=V((0,sin(tilt),cos(tilt)))
side=V((1,0,0))
mid=V((0,1.863,1.669))
q=side.rotation_difference(n)
sockets=[]
for r in (.286,-.189):
 c=mid-.173*n+r*up
 tube(c-.753*side,c+.753*side,.024,name='Carrier cross tube')
 for s in [-1,1]:
  x=s*.753
  foot=V((x,c.y,1.398));summit=c+x*side
  tube(foot,summit,.025,name='Deck post')
  if r>0:
   tube(summit,(x,1.370,1.42),.022,name='Post knee')
   tube(foot+V((0,0,.144)),foot+V((0,0,.196)),.027,orange,'Post band')
   tube(summit,summit-.07*up,.023,name='Carrier corner')
  block('Deck lock',(x,c.y,1.405),(.093,.080,.014),mat,.004)
  tube(summit-.008*s*side,summit+.007*s*side,.026,alloy,'Tube end')
for s in [-1,1]:
 center=mid+s*.414*side
 sockets.append(('SPARE_L' if s>0 else 'SPARE_R',center.copy()))
 k=center-.173*n
 for ex in [-.143,.143]:
  tube(k+ex*side+.290*up,k+ex*side-.198*up,.022,name='Spare support')
 tube(k-.164*side,k+.164*side,.023,name='Axle tie')
 tube(k,center-.079*n,.038,mat,'Spare saddle')
 tube(center-.090*n,center-.058*n,.072,dark,'Spare cone')
 tube(center+.112*n,center+.130*n,.038,alloy,'Hub seat')
 tube(center+n*.125,center+n*.158,.085,dark,'Center lock')
 tube(center+n*.158,center+n*.169,.059,alloy,'Locking flange')
 tube(center+n*.169,center+n*.183,.032,orange,'Wheel nut',6)
 for i in range(3):
  a=i*2*pi/3
  d=up*cos(a)+side*sin(a)
  across=up*sin(a)-side*cos(a)
  def loc(u,h):return center+d*u+n*h
  path=[(.062,.150),(.244,.150),(.306,.147),(.341,.147),(.378,.140),(.388,.132),(.394,.118),(.399,.081),(.400,0),(.399,-.085),(.394,-.117),(.388,-.133),(.378,-.14),(.345,-.155)]
  pts=[loc(u,h)+across*.023*sign for u,h in path for sign in [-1,1]]
  faces=[(j,j+1,j+3,j+2) for j in range(0,len(pts)-2,2)]
  me=bpy.data.meshes.new('Webbing');me.from_pydata(pts,[],faces)
  obj=attach(bpy.data.objects.new('Strap',me),'Strap',belt)
  obj.modifiers.new('Weave','SOLIDIFY').thickness=.003
  for u in [.175,.225]:
   tube(loc(u,.156)-.028*across,loc(u,.156)+.028*across,.006,alloy,'Buckle',12)
  for sign in [-1,1]:
   tube(loc(.175,.156)+sign*.025*across,loc(.225,.156)+sign*.025*across,.005,alloy,'Buckle',12)
  tube(loc(.196,.157)-.022*across,loc(.196,.157)+.022*across,.004,dark,'Buckle pin',10)
  end=loc(.345,-.155)
  tube(end,k+.286*up if i==0 else k-.189*up+.300*side*math.sin(a),.010,mat,'Webbing catch')

for x in [-.519,-.346,-.173,0,.173,.346,.519]:
 block('Lamp yoke',(x,.437,2.031),(.073,.051,.067),mat)
 for a,b,r,m in [(.076,.03,.054,dark),(.036,-.031,.075,mat),(-.031,-.039,.076,dark),(-.039,-.046,.066,amber),(-.046,-.048,.054,warm)]:
  tube((x,.437+a,2.102),(x,.437+b,2.102),r,m,'Driving lamp',40)
 for z in [-.034,0,.034]:
  tube((x-.052,.387,2.102+z),(x+.052,.387,2.102+z),.0028,dark,'Stone guard',10)
 block('Heat sink',(x,.509,2.102),(.072,.018,.066),mat)
 for i in range(-2,3):block('Cooling fin',(x+i*.015,.521,2.102),(.005,.016,.055),mat,.001)
# Angled alloy bash plate and exposed recovery clevises.
block('Skid plate',(0,-2.49,.38),(1.025,.43,.032),alloy,.015,-.43)
for x in [-.32,-.16,0,.16,.32]:
 block('Skid emboss',(x,-2.494,.363),(.058,.325,.017),mat,.008,-.43)
for s in [-1,1]:
 rounded([(s*.39,-2.612,.495),(s*.39,-2.73,.49),(s*.39,-2.73,.413),(s*.39,-2.60,.427)],.017,orange,'Recovery loop',.034)
# Rockers with tread inserts and short bumper guard.
for s in [-1,1]:
 x=.974*s
 rounded([(.865*s,-1.149,.367),(x,-1.08,.346),(x,.147,.346),(.853*s,.204,.367)],.034,mat,'Rock slider',.06)
 block('Step deck',(.915*s,-.467,.346),(.105,1.201,.031),dark)
 for y in [-.926,-.405,.092]:
  tube((.6*s,y,.364),(x,y,.346),.026,name='Slider mount')
  tube((.60*s,y,.364),(.60*s,y,.58),.026,name='Slider mount')
  tube((.634*s,y,.364),(.76*s,y,.505),.019,name='Slider mount')
 for y in [-.502]:
  block('Tread insert',(.925*s,y,.371),(.135,.737,.021),mat,.007)
  for j in range(-6,7):block('Traction rib',(.924*s,y+j*.05,.383),(.086,.012,.004),dark,.001)
rounded([(-.43,-2.595,.481),(-.43,-2.757,.58),(-.333,-2.757,.835),(.333,-2.757,.835),(.43,-2.757,.58),(.43,-2.595,.481)],.025,mat,'Nose guard',.062)
tube((-.428,-2.757,.601),(.428,-2.757,.601),.022,name='Nose cross member')
for x in [-.242,.242]:
 block('Bumper lamp mount',(x,-2.76,.644),(.051,.049,.055),dark)
 tube((x,-2.697,.715),(x,-2.793,.715),.074,mat,'Bumper lamp')
 tube((x,-2.793,.715),(x,-2.801,.715),.066,dark,'Lamp ring')
 tube((x,-2.801,.715),(x,-2.805,.715),.058,amber,'Amber optic')
 for z in [-.028,0,.028]:
  tube((x-.05,-2.807,.715+z),(x+.05,-2.807,.715+z),.0026,dark,'Lamp screen',10)
# Bake only designed hardware into a clean scene. Bind the donor's wheel under this socket at runtime.
def export_hardware():
 bpy.context.view_layer.update()
 dg=bpy.context.evaluated_depsgraph_get()
 export_scene=bpy.data.scenes.new('Sprint hardware')
 obs=[]
 for o in kit.objects:
  mesh=bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg)
  new=bpy.data.objects.new(o.name+' kit',mesh)
  new.matrix_world=o.matrix_world.copy()
  export_scene.collection.objects.link(new)
  obs.append(new)
 bpy.context.window.scene=export_scene
 bpy.ops.object.select_all(action='DESELECT')
 for obj in obs:obj.select_set(True)
 bpy.context.view_layer.objects.active=obs[0]
 bpy.ops.object.join()
 mesh=obs[0]
 mesh.name='Sprint_Hardware'
 mesh.data.name=mesh.name
 bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 bpy.ops.object.material_slot_remove_unused()
 for name,center in sockets:
  socket=bpy.data.objects.new(name,None)
  export_scene.collection.objects.link(socket)
  socket.rotation_mode='QUATERNION';socket.rotation_quaternion=q;socket.location=center
  socket['donorNode']='Tire_Rear_Left'
  socket['donorParent']='Tire_Empty_Rear_Left'
 bpy.ops.export_scene.gltf(export_texcoords=False,filepath=str(target),export_format='GLB',use_active_scene=True,export_animations=False,export_extras=True,export_yup=True)
 bpy.context.window.scene=sc
export_hardware()
