"""Original Opentility keyboard product models, rendered with Blender.

Run `blender --background --python scripts/render-showcase.py` from this project.
The layout uses real ANSI key widths on a 19.05 mm pitch. The camera is fixed
straight above each model, preserving a 2D keyboard view. No photographic or
AI-generated assets are used. Pixel hit areas come from camera projection.
"""
from pathlib import Path
import bpy, math, json
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public'/'models'
OUT.mkdir(parents=True, exist_ok=True)
WIDTH,HEIGHT=1440,640
CAM_WIDTH=21.15
FONT='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'


def key(label,code,w=1):return {'label':label,'code':code,'u':w}
def letters(text):return [key(x,'Key'+x) for x in text]
nums=[key(str(i),'Digit'+str(i)) for i in [1,2,3,4,5,6,7,8,9,0]]
row_num=[key('Esc','Escape')]+nums+[key('−','Minus'),key('=','Equal'),key('Backspace','Backspace',2)]
row_q=[key('Tab','Tab',1.5)]+letters('QWERTYUIOP')+[key('[','BracketLeft'),key(']','BracketRight'),key('\\','Backslash',1.5)]
row_a=[key('Caps','CapsLock',1.75)]+letters('ASDFGHJKL')+[key(';','Semicolon'),key("'",'Quote'),key('Enter','Enter',2.25)]
row_z=[key('Shift','ShiftLeft',2.25)]+letters('ZXCVBNM')+[key(',','Comma'),key('.','Period'),key('/','Slash'),key('Shift','ShiftRight',2.75)]
row_mod=[key('Ctrl','ControlLeft',1.25),key('Win','MetaLeft',1.25),key('Alt','AltLeft',1.25),key('','Space',6.25),key('Alt','AltRight',1.25),key('Fn','Fn',1.25),key('Menu','ContextMenu',1.25),key('Ctrl','ControlRight',1.25)]

def positioned(rows):
    result=[]
    for y,row in rows:
        x=0
        for spec in row:
            if isinstance(spec,(float,int)):x+=spec;continue
            result.append(dict(spec,x=x,y=y));x+=spec['u']
    return result

def place(result,label,code,x,y,w=1):result.append(dict(key(label,code,w),x=x,y=y))

def make_layouts():
    compact=positioned(list(enumerate([row_num,row_q,row_a,row_z,row_mod])))
    middle=positioned([(1.25,[key('`','Backquote')]+row_num[1:]),(2.25,row_q),(3.25,row_a),(4.25,row_z[:-1]+[key('Shift','ShiftRight',1.75)])])
    place(middle,'Esc','Escape',0,0)
    for n in range(1,13):place(middle,'F'+str(n),'F'+str(n),1.25+(n-1)+.25*((n-1)//4),0)
    place(middle,'Del','Delete',15,0)
    for label,code,y in [('PgUp','PageUp',1.25),('PgDn','PageDown',2.25),('Home','Home',3.25),('End','End',4.25)]:place(middle,label,code,15,y)
    place(middle,'↑','ArrowUp',14,4.25)
    middle+=positioned([(5.25,row_mod[:4]+[key('Alt','AltRight'),key('Fn','Fn'),key('Ctrl','ControlRight')])])
    for label,code,x in [('←','ArrowLeft',13),('↓','ArrowDown',14),('→','ArrowRight',15)]:place(middle,label,code,x,5.25)
    tkl=positioned([(1.25,[key('`','Backquote')]+row_num[1:]),(2.25,row_q),(3.25,row_a),(4.25,row_z),(5.25,row_mod[:5]+[key('Win','MetaRight',1.25)]+row_mod[6:])])
    place(tkl,'Esc','Escape',0,0)
    for n in range(1,13):place(tkl,'F'+str(n),'F'+str(n),2+(n-1)+.5*((n-1)//4),0)
    for group,y in [([('PrtSc','PrintScreen'),('ScrLk','ScrollLock'),('Pause','Pause')],0),([('Ins','Insert'),('Home','Home'),('PgUp','PageUp')],1.25),([('Del','Delete'),('End','End'),('PgDn','PageDown')],2.25)]:
        for i,(label,code) in enumerate(group):place(tkl,label,code,15.5+i,y)
    place(tkl,'↑','ArrowUp',16.5,4.25)
    for label,code,x in [('←','ArrowLeft',15.5),('↓','ArrowDown',16.5),('→','ArrowRight',17.5)]:place(tkl,label,code,x,5.25)
    layouts=[('60','Compact 60%','compact-60',15,5,compact),('75','Everyday 75%','everyday-75',16,6.25,middle),('tkl','Tenkeyless','tenkeyless',18.5,6.25,tkl)]
    for id,name,slug,w,h,keys in layouts:
        assert len(keys)=={'60':61,'75':82,'tkl':87}[id],(id,len(keys))
        assert len({k['code'] for k in keys})==len(keys)
        assert all(k['x']+k['u']<=w and k['y']+1<=h for k in keys)
    return layouts


def mat(name,rgb,metal=0,rough=.45):
    m=bpy.data.materials.new(name);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*rgb,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
    return m

def box(name,x,y,z,w,d,h,material,bevel=.04):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z));o=bpy.context.object;o.name=name;o.dimensions=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(material)
    if bevel:
        mod=o.modifiers.new('Machined edge radii','BEVEL');mod.width=bevel;mod.segments=4
        mod=o.modifiers.new('Weighted corner normals','WEIGHTED_NORMAL');mod.keep_sharp=True
    return o

def rounded_ring(width,depth,radius,segments=8):
    v=[]
    for cx,cy,start in [(width/2-radius,depth/2-radius,0),(-width/2+radius,depth/2-radius,90),(-width/2+radius,-depth/2+radius,180),(width/2-radius,-depth/2+radius,270)]:
        for step in range(segments+1):
            a=math.radians(start+step*90/segments)
            v.append((cx+radius*math.cos(a),cy+radius*math.sin(a)))
    return v

def cap_mesh(name,w,material):
    # Real outer shell, bevelled shoulder and a shallow sculpted finger well.
    layers=[(w-.09,.91,.055,.13),(w-.09,.91,.07,.18),(w-.18,.82,.075,.48),(w-.22,.78,.09,.515),(w-.26,.74,.10,.52),(w-.36,.64,.13,.502),(max(.16,w-.60),.40,.15,.485),(max(.10,w-.72),.22,.10,.48)]
    verts=[]
    for ww,dd,rr,z in layers:
        rr=min(rr,ww/2-.001,dd/2-.001)
        verts += [(x,y,z) for x,y in rounded_ring(ww,dd,rr)]
    n=len(verts)//len(layers);faces=[]
    for r in range(len(layers)-1):
        for i in range(n):faces.append((r*n+i,r*n+(i+1)%n,(r+1)*n+(i+1)%n,(r+1)*n+i))
    verts.append((0,0,.48));center=len(verts)-1
    for i in range(n):faces.append(((len(layers)-1)*n+i,(len(layers)-1)*n+(i+1)%n,center))
    faces.append(tuple(range(n-1,-1,-1)))
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.materials.append(material);mesh.update()
    for p in mesh.polygons:p.use_smooth=True
    return mesh

def legend(text,x,y,z,size,material,font,center=False,name=None):
    c=bpy.data.curves.new(name or 'Doubleshot legend','FONT');c.body=text;c.font=font;c.size=size;c.align_x='CENTER' if center else 'LEFT';c.align_y='CENTER';c.extrude=.0005;c.resolution_u=6
    o=bpy.data.objects.new(name or 'Legend '+text,c);bpy.context.collection.objects.link(o);o.location=(x,y,z);o.visible_shadow=False;c.materials.append(material);return o

def setup():
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=128;s.cycles.use_denoising=False
    s.cycles.max_bounces=6;s.cycles.diffuse_bounces=3;s.cycles.glossy_bounces=3;s.cycles.transparent_max_bounces=6
    s.render.resolution_x=WIDTH;s.render.resolution_y=HEIGHT;s.render.resolution_percentage=100;s.render.film_transparent=True
    s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA';s.render.image_settings.color_depth='8'
    s.view_settings.view_transform='AgX';s.view_settings.look='AgX - Medium High Contrast';s.view_settings.exposure=.35
    s.world.use_nodes=True;s.world.node_tree.nodes['Background'].inputs[0].default_value=(.13,.15,.19,1);s.world.node_tree.nodes['Background'].inputs[1].default_value=.25
    s.unit_settings.system='METRIC';s.unit_settings.scale_length=.01905
    camd=bpy.data.cameras.new('Straight-down orthographic product camera');cam=bpy.data.objects.new('Camera',camd);s.collection.objects.link(cam);cam.location=(0,0,28);cam.rotation_euler=(0,0,0);camd.type='ORTHO';camd.ortho_scale=CAM_WIDTH;camd.lens=55;s.camera=cam
    def light(name,location,power,size,color):
        ld=bpy.data.lights.new(name,'AREA');ld.energy=power;ld.shape='DISK';ld.size=size;ld.color=color
        lo=bpy.data.objects.new(name,ld);s.collection.objects.link(lo);lo.location=location;lo.rotation_euler=(Vector((0,0,0))-lo.location).to_track_quat('-Z','Y').to_euler()
    light('Large studio softbox',(-6,6,10),1900,9,(.9,.94,1));light('Soft edge fill',(7,-3,7),850,7,(1,.94,.82));light('Top rim',(-1,-7,5),320,6,(.75,.83,1))
    return s

def render_layout(id,name,slug,width,height,keys):
    s=setup();font=bpy.data.fonts.load(FONT)
    metal=mat('Bead-blasted graphite aluminium',(.075,.086,.102),.62,.31)
    edge=mat('Brushed aluminium chamfer',(.17,.19,.22),.72,.32)
    plate=mat('Graphite switch plate',(.028,.033,.041),.2,.48)
    alpha=mat('Cool grey PBT',(.095,.12,.15),0,.55)
    modifier=mat('Dark slate PBT',(.035,.047,.065),0,.57)
    gold=mat('Warm yellow PBT',(.84,.49,.07),0,.4)
    ink=mat('Light legend insert',(.85,.88,.9),0,.5);darkink=mat('Charcoal legend insert',(.004,.005,.006),0,1)
    darkink.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=0
    rubber=mat('Carbon feet',(.018,.02,.025),0,.7)
    shadow=mat('Shadow catcher',(.12,.13,.15),0,.8)
    body=box('CNC aluminium enclosure',0,0,-.12,width+.68,height+.68,.52,metal,.16)
    box('Perimeter chamfer',0,0,.145,width+.55,height+.55,.055,edge,.12)
    box('Recessed switch plate',0,0,.185,width+.38,height+.38,.055,plate,.10)
    # Tiny machining detail on the case rim, kept clear of all key legends.
    legend('OPENTILITY',-width/2+.08,height/2+.215,.205,.095,ink,font,name='Laser etched product mark')
    for xx in [-width/2-.19,width/2+.19]:
        for yy in [-height/2-.17,height/2+.17]:
            bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=.043,depth=.006,location=(xx,yy,.148))
            screw=bpy.context.object;screw.name='Recessed enclosure screw';screw.data.materials.append(plate)
            box('Screw slot',xx,yy,.152,.047,.009,.002,metal,0)
    mats={}
    for k in keys:
        x=k['x']+k['u']/2-width/2;y=height/2-k['y']-.5
        accent=k['code'] in ['Escape','Enter'];alphanumeric=k['code'].startswith(('Key','Digit')) or k['code'] in ['Minus','Equal','BracketLeft','BracketRight','Backslash','Semicolon','Quote','Comma','Period','Slash','Backquote']
        material=gold if accent else alpha if alphanumeric else modifier
        cache=(k['u'],material.name)
        if cache not in mats:mats[cache]=cap_mesh('Sculpted PBT '+str(cache),k['u'],material)
        obj=bpy.data.objects.new(k['code'],mats[cache]);s.collection.objects.link(obj);obj.location=(x,y,.06)
        label=k['label']
        if label:
            size=.255 if len(label)<2 else .185 if len(label)<=4 else .155
            tx=x-k['u']/2+.19;ty=y+.08
            legend(label,tx,ty,.584,size,darkink if accent else ink,font,name=k['code']+' doubleshot legend')
        if k['code'] in ['KeyF','KeyJ']:
            box('Tactile home-key bar',x,y-.2,.558,.18,.026,.009,material,.01)
    floor=box('Soft contact shadow',0,0,-.425,200,200,.02,shadow,0);floor.is_shadow_catcher=True
    s.render.filepath=str(OUT/(slug+'.png'))
    bpy.context.view_layer.update()
    maps=[]
    for k in keys:
        x=k['x']+k['u']/2-width/2;y=height/2-k['y']-.5
        # Projection of the visible top surface, not the full sculpted skirt.
        x0,x1=x-(k['u']-.22)/2,x+(k['u']-.22)/2;y0,y1=y-.39,y+.39
        tl=world_to_camera_view(s,s.camera,Vector((x0,y1,.58)));br=world_to_camera_view(s,s.camera,Vector((x1,y0,.58)))
        maps.append({'code':k['code'],'label':k['label'],'x':round(tl.x*WIDTH,3),'y':round((1-tl.y)*HEIGHT,3),'w':round((br.x-tl.x)*WIDTH,3),'h':round((tl.y-br.y)*HEIGHT,3),'legendX':round((world_to_camera_view(s,s.camera,Vector((x-k['u']/2+.19,y+.08,.584)))).x*WIDTH,3),'legendY':round((1-world_to_camera_view(s,s.camera,Vector((x-k['u']/2+.19,y+.08,.584))).y)*HEIGHT,3)})
    if id=='75':
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'design'/'opentility-keyboard.blend'),compress=True)
    partial={'id':id,'name':name,'image':'/models/'+slug+'.webp','width':WIDTH,'height':HEIGHT,'keys':maps}
    (OUT/(slug+'-layout.json')).write_text(json.dumps(partial,separators=(',',':'))+'\n')
    bpy.ops.render.render(write_still=True)
    print('SHOWCASE_RENDERED',id,len(keys),s.render.filepath,flush=True)
    return {'id':id,'name':name,'image':'/models/'+slug+'.webp','width':WIDTH,'height':HEIGHT,'keys':maps}

records=[]
for spec in sorted(make_layouts(),key=lambda s:s[0]!='75'):
    records.append(render_layout(*spec))
(OUT/'layouts.json').write_text(json.dumps(records,separators=(',',':'))+'\n')
print('SHOWCASE_LAYOUTS_COMPLETE',flush=True)

# Blender ships its own Python. Use the project's system Python with Pillow for
# web compression and the share card, leaving the modelling and rendering above
# unchanged. Run pip install Pillow if it is absent from that interpreter.
import subprocess, shutil
postprocess=r'''
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import sys
folder=Path(sys.argv[1])
for name in ['compact-60','everyday-75','tenkeyless']:
    with Image.open(folder/(name+'.png')) as im:
        im.save(folder/(name+'.webp'),format='WEBP',quality=92,method=6)
base=Image.new('RGBA',(1200,630),'#101113')
keyboard=Image.open(folder/'everyday-75.png').convert('RGBA')
keyboard.thumbnail((1200,492),Image.Resampling.LANCZOS)
base.alpha_composite(keyboard,((1200-keyboard.width)//2,170))
draw=ImageDraw.Draw(base)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',46)
small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',23)
draw.text((64,51),'OPEN',font=font,fill='#f1f3f5')
draw.text((64+int(draw.textlength('OPEN',font=font)),51),'TILITY',font=font,fill='#ffd45c')
draw.text((66,113),'Keyboard tools for your setup.',font=small,fill='#b4bdc6')
base.convert('RGB').save(folder/'share.png',optimize=True)
'''
subprocess.run([shutil.which('python3') or 'python3','-c',postprocess,str(OUT)],check=True)
print('SHOWCASE_ASSETS_COMPLETE',flush=True)
