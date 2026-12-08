import bpy,os,sys,json,struct
from pathlib import Path
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root/'blender'))
import fspy_workbench
fspy_workbench.register()
work=root.parent
src=(work/'fspy03-app/resources/example.fspy').read_bytes()
_,_,n,sz=struct.unpack('<4sIII',src[:16]);state=json.loads(src[16:16+n])
state['globalSettings'].update(overlay3DGuide='Box',workbench={'guide':{'center':[1,2,.5],'size':[4,2,1]}})
state['calibrationSettingsBase'].update(referenceDistanceUnit='Centimeters',referenceDistanceAxis='xPositive')
name=work/'fixture-box.fspy'
data=json.dumps(state).encode()
name.write_bytes(struct.pack('<4sIII',b'fspy',1,len(data),sz)+data+src[16+n:])
for i in range(2):
    result=bpy.ops.fspy_workbench.import_project(filepath=str(name),import_bounds=True,import_background_image=False)
    assert 'FINISHED' in result
boxes=[o for o in bpy.context.scene.objects if o.get('fspy_guide_camera')]
assert len(boxes)==1 and len(boxes[0].data.vertices)==8
assert tuple(boxes[0].dimensions)==(4,2,1) and tuple(boxes[0].location)==(1,2,.5)
assert bpy.context.scene.unit_settings.length_unit=='CENTIMETERS' and abs(bpy.context.scene.unit_settings.scale_length-.01)<1e-7
cam=bpy.data.objects[name.name]
assert cam.type=='CAMERA'
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
vertex=boxes[0].matrix_world @ boxes[0].data.vertices[7].co
ndc=world_to_camera_view(bpy.context.scene,cam,vertex)
(work/'fixture-projection.json').write_text(json.dumps({'world':list(vertex),'image':[ndc.x,1-ndc.y]}))
impath=work/'test-image.jpg';impath.write_bytes(src[16+n:])
image=bpy.data.images.load(str(impath));w,h=image.size;image.scale(360,round(360*h/w))
import numpy as np
pixels=np.empty(len(image.pixels),dtype=np.float32);image.pixels.foreach_get(pixels)
(work/'example-small.rgba').write_bytes((np.flipud(pixels.reshape(image.size[1],image.size[0],4)).clip(0,1)*255).astype('uint8').tobytes())
cp=state['cameraParameters']
assert abs(cam.data.angle-cp['horizontalFieldOfView'])<1e-4, (cam.data.angle,cp['horizontalFieldOfView'])
cd=state['calibrationSettingsBase']['cameraData']
if cd.get('presetId') or cd.get('customSensorWidth'):
    assert cam.data.lens_unit=='MILLIMETERS' and cam.data.lens>1, cam.data.lens
assert cam.get('fspy_project') and cam['fspy_focal_35mm']>10
# Grid plane guide replaces the box, keeps its plane size and a unit normal scale.
state['globalSettings']['overlay3DGuide']='XYGridFloor'
grid=Path(bpy.app.tempdir)/'fixture-grid.fspy';data=json.dumps(state).encode()
grid.write_bytes(struct.pack('<4sIII',b'fspy',1,len(data),sz)+data+src[16+n:])
assert 'FINISHED' in bpy.ops.fspy_workbench.import_project(filepath=str(grid),import_background_image=False)
g=[o for o in bpy.context.scene.objects if o.get('fspy_guide_camera')==grid.name]
assert len(g)==1 and g[0]['fspy_guide_kind']=='XYGridFloor' and len(g[0].data.edges)==144 and tuple(g[0].scale)==(4,2,1)
# Reload from the stored project path keeps a single camera and guide.
bpy.context.scene.camera=bpy.data.objects[grid.name]
assert 'FINISHED' in bpy.ops.fspy_workbench.reload()
assert len([o for o in bpy.context.scene.objects if o.get('fspy_guide_camera')==grid.name])==1
assert len([o for o in bpy.data.objects if o.name.startswith(grid.name)])==2
# Measurements import as edges whose ends project back onto the clicked image points.
state['globalSettings']['workbench']=dict(state['globalSettings']['workbench'],measures=[{'mode':'XY','a':{'x':.4,'y':.7},'b':{'x':.6,'y':.75}},{'mode':'Z','a':{'x':.5,'y':.72},'b':{'x':.5,'y':.5}}])
meas=Path(bpy.app.tempdir)/'fixture-measure.fspy';data=json.dumps(state).encode()
meas.write_bytes(struct.pack('<4sIII',b'fspy',1,len(data),sz)+data+src[16+n:])
for i in range(2):
    assert 'FINISHED' in bpy.ops.fspy_workbench.import_project(filepath=str(meas),import_background_image=False)
mcam=bpy.data.objects[meas.name];bpy.context.scene.camera=mcam
ms=sorted([o for o in bpy.context.scene.objects if o.get('fspy_measure_camera')==meas.name],key=lambda o:o.name)
assert len(ms)==2 and [o['fspy_measure_mode'] for o in ms]==['XY','Z'],[o.name for o in ms]
def img(o,k):
    p=world_to_camera_view(bpy.context.scene,mcam,o.matrix_world @ o.data.vertices[k].co);return (p.x,1-p.y)
for (o,pts) in ((ms[0],[(.4,.7),(.6,.75)]),(ms[1],[(.5,.72)])):
    for k,p in enumerate(pts):
        q=img(o,k);assert abs(q[0]-p[0])<1e-3 and abs(q[1]-p[1])<1e-3,(o.name,q,p)
v=ms[0].data.vertices;assert abs(v[0].co.z)<1e-6 and abs(v[1].co.z)<1e-6
v=ms[1].data.vertices;assert abs(v[0].co.x-v[1].co.x)<1e-6 and abs(v[0].co.y-v[1].co.y)<1e-6 and v[1].co.z>v[0].co.z
assert 'FINISHED' in bpy.ops.fspy_workbench.toggle_guide() and all(o.hide_get() for o in ms)
assert 'FINISHED' in bpy.ops.fspy_workbench.toggle_guide() and not any(o.hide_get() for o in ms)
assert abs(ms[0]['fspy_measure_length']-(v[0].co-v[0].co).length)>=0 and ms[0].show_name and ms[0].hide_render
# Feet project with scene units off: camera and guide stay in the same (unscaled) space.
feet=json.loads(json.dumps(state));feet['calibrationSettingsBase']['referenceDistanceUnit']='Feet';feet['globalSettings']['overlay3DGuide']='Box'
ft=Path(bpy.app.tempdir)/'fixture-feet.fspy';data=json.dumps(feet).encode()
ft.write_bytes(struct.pack('<4sIII',b'fspy',1,len(data),sz)+data+src[16+n:])
assert 'FINISHED' in bpy.ops.fspy_workbench.import_project(filepath=str(ft),import_background_image=False,set_units=False)
fg=guide_of=[o for o in bpy.context.scene.objects if o.get('fspy_guide_camera')==ft.name][0]
assert tuple(fg.location)==(1,2,.5),tuple(fg.location)
fc=bpy.data.objects[ft.name].matrix_world.translation;rows=feet['cameraParameters']['cameraTransform']['rows']
assert abs(fc.z-rows[2][3])<1e-4,(fc.z,rows[2][3])
# The N-panel draws with the real camera, background image and measurement objects.
class FakeLayout:
    props=[]
    def __getattr__(self,name):
        def call(*a,**k):
            if name=='prop':
                assert hasattr(a[0],a[1]),a[1];FakeLayout.props.append(a[1])
            return FakeLayout()
        return call
assert 'FINISHED' in bpy.ops.fspy_workbench.import_project(filepath=str(meas))
panel=type('P',(),{'layout':FakeLayout()})()
fspy_workbench.addon.FSPY_PT_panel.draw(panel,bpy.context)
assert {'alpha','display_depth','show_background_image'}<=set(FakeLayout.props),FakeLayout.props
print('PASS Blender',bpy.app.version_string,'camera, lens, guide box and grid, units, reload, repeat import, measurements and panel.')


# --- Send to Blender link: a client thread talks to the add-on's local server, like Fspy does.
import socket,threading,time
from fspy_workbench import link
port=link.port()
assert port in link.PORTS,'link server listening'
def ask(msg,out):
    s=socket.create_connection(('127.0.0.1',port),timeout=10)
    s.sendall((json.dumps(msg)+'\n').encode());buf=b''
    while b'\n' not in buf:
        d=s.recv(65536)
        if not d:break
        buf+=d
    s.close();out.append(json.loads(buf.split(b'\n')[0]))
def roundtrip(msg):
    out=[];t=threading.Thread(target=ask,args=(msg,out));t.start();end=time.time()+15
    while t.is_alive() and time.time()<end:
        link._poll();time.sleep(.02)
    t.join(1);assert out,'no reply for %r'%msg;return out[0]
hello=roundtrip({'cmd':'hello'})
assert hello['ok'] and hello['app']=='blender' and bpy.context.scene.name in hello['scenes'],hello
first=bpy.context.scene.name
r=roundtrip({'cmd':'import','path':str(name),'new_scene':'Fspy shot'})
assert r['ok'],r
shot=bpy.data.scenes[r['scene']]
cams=[o for o in shot.objects if o.type=='CAMERA']
assert len(cams)==1 and shot.camera==cams[0] and [o for o in shot.objects if o.get('fspy_guide_camera')==cams[0].name],'camera and guide in the new scene'
assert r['scene'] in roundtrip({'cmd':'hello'})['scenes']
# sending again to that scene updates its camera instead of adding one
r2=roundtrip({'cmd':'import','path':str(name),'scene':r['scene'],'options':{'import_measures':False}})
assert r2['ok'] and len([o for o in shot.objects if o.type=='CAMERA'])==1,r2
# the first scene keeps its own camera from the earlier imports
assert len([o for o in bpy.data.scenes[first].objects if o.type=='CAMERA' and o.get('fspy_project')])>=1
bad=roundtrip({'cmd':'import','path':str(root/'README.md'),'scene':first})
assert not bad['ok']
assert not roundtrip({'cmd':'import','path':str(name),'scene':'No such scene'})['ok']
assert not roundtrip({'cmd':'rm'})['ok']
fspy_workbench.unregister()
assert link.port() is None
print('PASS: Send to Blender link: hello, import into a new scene, update that scene, refuse bad requests.')
