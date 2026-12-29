# The five guns: real size, barrel along -z, the right hand's grip at the middle.   python -I guns.py <downloads> <out>
import bpy, sys, os, glob, math
from mathutils import Matrix, Vector
src, out = [os.path.abspath(p) for p in sys.argv[-2:]]
bpy.context.preferences.filepaths.use_scripts_auto_execute = False
fresh = lambda: bpy.ops.wm.read_factory_settings(use_empty=True)
meshes = lambda: [o for o in bpy.data.objects if o.type == 'MESH']
def box(objs):
    v = [o.matrix_world @ x.co for o in objs for x in o.data.vertices]; return Vector(min(a[i] for a in v) for i in range(3)), Vector(max(a[i] for a in v) for i in range(3))
def bake():
    for o in meshes(): o.data = o.data.copy() if o.data.users > 1 else o.data; o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
def move(m):
    for o in meshes(): o.data.transform(m); o.data.update()
def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join() if len(objs) > 1 else None; objs[0].name = objs[0].data.name = name; return objs[0]
def slim(o, ratio): m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d')
def only(o, name):  # one material, with the textures added later by pack.mjs
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); o.data.materials.clear(); o.data.materials.append(m)
def drop(*names):
    for o in meshes():
        if any(n in o.name for n in names): bpy.data.objects.remove(o)
def save(name):
    for o in bpy.data.objects[:]:
        if o.type != 'MESH': bpy.data.objects.remove(o)
    for m in bpy.data.materials: m.use_nodes = True; m.node_tree.nodes.clear()
    t = 0
    for o in meshes(): o.data.calc_loop_triangles(); t += len(o.data.loop_triangles)
    lo, hi = box(meshes()); print('GUN', name, t, 'length', round(hi.y - lo.y, 3), 'front', round(hi.y, 3), 'z', round(lo.z, 3), round(hi.z, 3), [(o.name, [m.name for m in o.data.materials]) for o in meshes()])
    bpy.ops.export_scene.gltf(filepath=f'{out}/gun-{name}.glb', export_format='GLB', export_animations=False, export_yup=True)
turn = lambda a: Matrix.Rotation(math.radians(a), 4, 'Z')
part = lambda n: next(o for o in meshes() if n in o.name)

# Pistol: the clean one of the pair, barrel along +x in the file.
fresh(); bpy.ops.import_scene.gltf(filepath=glob.glob(f'{src}/ph/service_pistol/*.gltf')[0]); bake()
for o in meshes():
    if not o.name.endswith('_a'): bpy.data.objects.remove(o)
move(turn(90)); lo, hi = box(meshes()); slide = join([part('slide')], 'slide'); rest = join([o for o in meshes() if o != slide], 'gun'); c = (lo + hi) / 2
move(Matrix.Translation((-c.x, -lo.y - 0.045, -hi.z + 0.05))); only(slide, 'pistol'); only(rest, 'pistol'); slim(rest, .7); save('pistol')

# Bolt-action rifle with its telescope.
fresh(); bpy.ops.import_scene.gltf(filepath=glob.glob(f'{src}/ph/bolt_action_rifle_7_62/*.gltf')[0]); bake(); drop('bullet'); move(turn(90)); lo, hi = box(meshes())
extra = [o for o in meshes() if 'scope' in o.name or 'wrap' in o.name]; bolt = join([o for o in meshes() if 'bolt_a' in o.name.split('62')[-1] or 'bolt_b' in o.name.split('62')[-1]], 'bolt'); main = join([o for o in meshes() if o not in extra and o != bolt], 'gun')
only(main, 'rifle'); only(bolt, 'rifle'); sc = join(extra, 'extra')
for m in sc.data.materials: m.name = 'glass' if 'glass' in m.name else 'rifle2'
slim(sc, .5); slim(main, .8); c = (lo + hi) / 2; move(Matrix.Translation((-c.x, -lo.y - 0.34, -lo.z - .13))); save('sniper')

# Machine gun (AKM).
bpy.ops.wm.open_mainfile(filepath=f'{src}/guns/akm/akm.blend', use_scripts=False, load_ui=False); bake(); lo, hi = box(meshes()); c = (lo + hi) / 2
o = join(meshes(), 'gun'); only(o, 'smg'); move(Matrix.Scale(.9, 4)); lo, hi = box([o]); move(Matrix.Translation((-(lo.x + hi.x) / 2, -lo.y - .3, -hi.z + .07))); save('smg')

# Pump-action shotgun: no textures of its own, so it gets a real wood grain and blued steel.
bpy.ops.wm.open_mainfile(filepath=f'{src}/guns/rem870/x/Shotgun.blend', use_scripts=False, load_ui=False)
o = next(o for o in meshes() if len(o.data.polygons) > 400)
for p in meshes():
    if p != o: bpy.data.objects.remove(p)
bake(); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0004); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.uv.smart_project(angle_limit=1.1, scale_to_bounds=False); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
for p in meshes():
    b = p.modifiers.new('b', 'BEVEL'); b.width = .0016; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = .6; bpy.context.view_layer.objects.active = p; bpy.ops.object.modifier_apply(modifier='b')
    uv = p.data.uv_layers.active.data  # the grain runs along the gun, 40 cm to a repeat
    for f in p.data.polygons:
        f.use_smooth = True
        for i in f.loop_indices: v = p.data.vertices[p.data.loops[i].vertex_index].co; uv[i].uv = (v.y / .4, (v.z if abs(f.normal.x) > .6 else v.x) / .4)
    bpy.ops.object.select_all(action='DESELECT'); p.select_set(True); bpy.ops.object.shade_smooth_by_angle(angle=.7)
for m in bpy.data.materials: m.name = 'walnut' if m.name.startswith('Wood') else 'steel'
def fore(p): lo, hi = box([p]); return all(p.data.materials[f.material_index].name == 'walnut' for f in p.data.polygons) and hi.y < .5 and lo.y > -.05
pump = [p for p in meshes() if fore(p)]; print('PUMP', len(pump)); rest = join([p for p in meshes() if p not in pump], 'gun')
if pump: join(pump, 'pump')
move(Matrix.Scale(.9, 4)); lo, hi = box(meshes()); move(Matrix.Translation((0, -lo.y - .33, -hi.z + .055))); save('shotgun')

# Rocket launcher, with the rocket as its own part.
fresh(); bpy.ops.import_scene.fbx(filepath=f'{src}/guns/rpg7/x/RPG7.fbx'); bake(); 
import numpy as np
for o in meshes(): o.name = 'rocket' if 'Rocket' in o.name else 'gun'; o.data.name = o.name; only(o, 'rocket')
v = np.array([v.co[:] for v in part('gun').data.vertices]); ax = Vector(np.linalg.svd(v - v.mean(0), full_matrices=False)[2][0]); ax = ax if ax.x > 0 else -ax
side = Vector((0, 0, 1)).cross(ax).normalized(); up = ax.cross(side); m = Matrix((-side, ax, up)).to_4x4(); move(m)  # the tube along +y
lo, hi = box([part('gun')]); print('RPG', lo, hi, *box([part('rocket')])); move(Matrix.Scale(.62, 4)); lo, hi = box(meshes()); r = box([part('rocket')]); move(Matrix.Translation((-(r[0].x + r[1].x) / 2, -lo.y - .5, -lo.z - .1))); save('rocket')
