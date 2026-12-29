# Building pieces and street objects from Poly Haven (CC0), slimmed down, each as one mesh at its own origin.
# python -I street.py <downloads> <out>     writes kit.glb and kit-textures.json
import bpy, sys, os, glob, json, math, random
from mathutils import Matrix, Vector
src, out = [os.path.abspath(p) for p in sys.argv[-2:]]
bpy.ops.wm.read_factory_settings(use_empty=True); done = []; textures = {}; made = bpy.data.collections.new('made'); bpy.context.scene.collection.children.link(made)
def load(n):
    f = [g for g in glob.glob(f'{src}/ph/{n}/*.gltf')][0]; before = set(bpy.data.objects); mats = set(bpy.data.materials); bpy.ops.import_scene.gltf(filepath=f)
    j = json.load(open(f)); uri = lambda t: j['images'][j['textures'][t['index']]['source']]['uri'] if t else None
    for m in j['materials']:
        p = m.get('pbrMetallicRoughness', {}); textures[m['name']] = {'dir': n, 'map': uri(p.get('baseColorTexture')), 'arm': uri(p.get('metallicRoughnessTexture')), 'nor': uri(m.get('normalTexture')), 'alpha': m.get('alphaMode', 'OPAQUE'), 'color': p.get('baseColorFactor'), 'metal': p.get('metallicFactor', 1), 'rough': p.get('roughnessFactor', 1)}
    for m in set(bpy.data.materials) - mats: m.name = m.name  # names stay as in the file unless Blender had to number a repeat
    return {o.name: o for o in set(bpy.data.objects) - before if o.type == 'MESH'}
def clean(o, flat, ratio):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    if flat: m = o.modifiers.new('f', 'DECIMATE'); m.decimate_type = 'DISSOLVE'; m.angle_limit = math.radians(1); m.delimit = {'MATERIAL', 'SHARP', 'UV'}; bpy.ops.object.modifier_apply(modifier='f'); t = o.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t')
    if ratio < 1: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; bpy.ops.object.modifier_apply(modifier='d')
def part(o, off=(0, 0, 0), centre=False, turn=0):
    c = o.copy(); c.data = o.data.copy(); made.objects.link(c); m = o.matrix_world.copy(); c.parent = None; at = m.translation.copy(); m.translation = (0, 0, 0) if not centre else at
    c.data.transform(Matrix.Translation(off) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ m); c.matrix_world = Matrix(); return c
def join(parts, name, flat=False, tris=None, centre=False, floor=False):
    if centre or floor:
        v = [x.co for p in parts for x in p.data.vertices]; lo = [min(a[i] for a in v) for i in range(3)]; hi = [max(a[i] for a in v) for i in range(3)]
        for p in parts: p.data.transform(Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
    for p in parts:
        while len(p.data.uv_layers) > 1: p.data.uv_layers.remove(p.data.uv_layers[-1])
        if p.data.uv_layers: p.data.uv_layers[0].name = 'UV'
        for a in list(p.data.color_attributes): p.data.color_attributes.remove(a)
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    o = parts[0]; o.name = o.data.name = name; o.data.calc_loop_triangles(); was = len(o.data.loop_triangles); clean(o, flat, 1)
    o.data.calc_loop_triangles(); n = len(o.data.loop_triangles)
    if tris and n > tris: clean(o, False, tris / n)
    o.data.calc_loop_triangles(); v = [x.co for x in o.data.vertices]; done.append(o)
    print('KIT', name, was, '->', len(o.data.loop_triangles), 'lo', [round(min(a[i] for a in v), 2) for i in range(3)], 'hi', [round(max(a[i] for a in v), 2) for i in range(3)], sorted({m.name for m in o.data.materials})); return o
def forget(objs):
    for o in list(objs.values()): bpy.data.objects.remove(o)

F = ''; k = load('modular_factory_facade'); g = lambda n: k[F + n]
PAIR = lambda n: [part(g(('wall_' if q else '') + n)) for q in (1, 0)]
join([part(g('wall_standard_standard_01'))], 'f-wall', True); join([part(g('wall_standard_corner_large_01'))], 'f-wall-c', True)
for n, s in (('window_centered_large_01', 'f-win'), ('window_centered_double_01', 'f-win2'), ('window_centered_medium_03', 'f-win3'), ('window_centered_large_04', 'f-win4')): join(PAIR(n), s, True, 1100)
join([part(g('wall_window_tall_large_07'))], 'f-blind', True)
for n, s in (('door_centered_large_01', 'f-door2'), ('door_centered_small_01', 'f-door'), ('door_garage_centered_01', 'f-garage')): join(PAIR(n) + [part(g('dado_' + n.replace('door_garage', 'garage')))], s, True, 1300)
join([part(g('wall_door_garage_centered_01')), part(g('dado_garage_centered_01'))], 'f-open6', True, 900); join([part(g('wall_door_centered_large_01')), part(g('dado_door_centered_large_01'))], 'f-open3', True, 700)
for n in ('dado', 'cornice01', 'crown', 'base'):
    join([part(g(n + '_standard_standard_01'))], 'f-' + n); join([part(g(n + '_standard_corner_large_01'))], f'f-{n}-c')
for n in ('crown', 'cornice01'):
    for e in '12': join([part(g(f'{n}_end_0{e}'))], f'f-{n}-e{e}')
forget(k)
k = load('modular_urban_apartments_facade')
join([part(g('wall_standard_standard_01'))], 'a-wall', True); join([part(g('wall_standard_corner_large_01'))], 'a-wall-c', True)
for n, s in (('window_centered_double_01', 'a-win2'), ('window_centered_large_01', 'a-win'), ('window_centered_small_01', 'a-win1'), ('window_centered_double_03', 'a-win3')): join(PAIR(n), s, True, 1200)
for n, s in (('door_centered_large_01', 'a-door2'), ('door_centered_small_01', 'a-door')): join(PAIR(n) + [part(g('dado_' + n))], s, True, 1300)
for n in ('dado', 'cornice', 'crown'):
    join([part(g(n + '_standard_standard_01'))], 'a-' + n, False, 260); join([part(g(n + '_standard_corner_large_01'))], f'a-{n}-c', False, 560)
for e in '12': join([part(g(f'crown_end_0{e}'))], f'a-crown-e{e}', False, 200)
forget(k)
k = load('modular_fire_escape'); q = {n.split('escape_')[1]: o for n, o in k.items()}
join([part(q['platform_middle']), part(q['railing_middle'], (0, -.2, 1.7)), part(q['platform_middle'], (0, 0, 3)), part(q['railing_middle'], (0, -.2, 4.7)), part(q['stairs'], (.2, -.3, 2.4))], 'fire-escape', False, 5200); forget(k)

def prop(n, name, tris, pick=None, floor=True):
    k = load(n); ps = [part(o, centre=True) for m, o in k.items() if (pick is None or pick(m[len(n):] if m.startswith(n) else m))]; o = join(ps, name, False, tris, floor=floor); forget(k); return o
prop('covered_car', 'car', 5200); prop('Barrel_01', 'barrel', 1100); prop('Barrel_02', 'barrel2', 1100); prop('trashbag', 'bag', 900); prop('old_tyre', 'tyre', 900, floor=False)
prop('utility_box_01', 'box1', 1300); prop('utility_box_02', 'box2', 1600); prop('wooden_crate_02', 'crate2', 1700); prop('wooden_crate_01', 'crate1', 1700); prop('wooden_military_crate', 'crate3', 2600)
prop('old_military_crate', 'crate4', 2200, lambda m: m.endswith('_a')); prop('concrete_road_barrier_02', 'barrier', 2200); prop('street_lamp_01', 'lamp', 3000); prop('street_lamp_02', 'walllamp', 1700, floor=False)
prop('metal_trash_can', 'bin', 1700, lambda m: 'rust' not in m); prop('exterior_aircon_unit', 'aircon', 2200, lambda m: 'rust' not in m); prop('fire_hydrant', 'hydrant', 1900, lambda m: 'aged' in m and 'chain' not in m)
prop('water_manhole_cover', 'manhole', 700); prop('cardboard_box_01', 'carton', 900); prop('ammo_box', 'ammo', 2600); prop('medical_box', 'medic', 2400); prop('planter_box_02', 'planter', 1800); prop('security_camera_01', 'camera', 1200, floor=False)
prop('modular_chainlink_fence', 'fence', 1000, lambda m: m == '_double', floor=False); prop('modular_chainlink_fence', 'fencepost', 420, lambda m: m == '_post'); prop('shrub_03', 'shrub', 2600, floor=False)
k = load('rollershutter_window_01'); join([part(o, centre=True) for o in k.values()], 'shutter', False, 700); forget(k)
# A street tree: the real trunk and boughs, with a fraction of the leaves, each a little bigger.
k = load('jacaranda_tree'); o = next(iter(k.values())); random.seed(4)
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
import numpy as np
bits = []
for p in [x for x in bpy.context.selected_objects if x.type == 'MESH']:
    m = p.data.materials[p.data.polygons[0].material_index].name; me = p.data; p.data.transform(p.matrix_world); p.matrix_world = Matrix()
    if 'leaves' in m or 'branches' in m:
        nv = len(me.vertices); co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); nf = len(me.polygons); st = np.empty(nf, np.int32); me.polygons.foreach_get('loop_start', st); tot = np.empty(nf, np.int32); me.polygons.foreach_get('loop_total', tot); li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        lab = np.arange(nv); fv = [li[s:s + t] for s, t in zip(st, tot)]
        first = np.repeat(li[st], tot); 
        for _ in range(60):  # joins up connected corners
            a = np.minimum(lab[first], lab[li]); new = lab.copy(); np.minimum.at(new, li, a); np.minimum.at(new, first, a); new = new[new]
            if (new == lab).all(): break
            lab = new
        fl = lab[li[st]]; ids = np.unique(fl); keep = 1500 if 'leaves' in m else 160; print('TREE', m, nf, 'islands', len(ids)); rng = np.random.default_rng(3)
        if 'leaves' in m: chosen = set(rng.choice(ids, min(keep, len(ids)), replace=False).tolist())
        else: size = {i: 0 for i in ids}; u, c = np.unique(fl, return_counts=True); chosen = set(u[np.argsort(-c)][:keep].tolist())
        vs, fs, us = [], [], []; mp = {}; cen = {}
        idx = np.nonzero(np.isin(fl, list(chosen)))[0]
        by = {}
        for f in idx: by.setdefault(fl[f], []).append(f)
        for i, fsx in by.items():
            allv = np.unique(np.concatenate([fv[f] for f in fsx])); c0 = co[allv].mean(0); grow = 3.4 if 'leaves' in m else 1
            for v in allv: mp[v] = len(vs); vs.append(tuple(c0 + (co[v] - c0) * grow))
            for f in fsx: fs.append([mp[v] for v in fv[f]]); us.extend(uv[st[f]:st[f] + tot[f]])
        nm = bpy.data.meshes.new('t'); nm.from_pydata(vs, [], fs); l = nm.uv_layers.new(name='UV'); l.data.foreach_set('uv', np.array(us, np.float32).ravel()); nm.materials.append(bpy.data.materials[m]); n = bpy.data.objects.new('t', nm); made.objects.link(n); nm.calc_loop_triangles(); print('TREE kept', len(nm.loop_triangles)); clean(n, False, min(1, (9000 if 'leaves' in m else 3000) / len(nm.loop_triangles))); bits.append(n)
    else:
        n = part(p, centre=True); n.data.calc_loop_triangles(); clean(n, False, min(1, 2600 / len(n.data.loop_triangles))); bits.append(n)
for b in bits: b.data.transform(Matrix.Scale(.36, 4))
join(bits, 'tree'); 
for o in list(bpy.data.objects):
    if o not in done: bpy.data.objects.remove(o)
used = {m.name for o in done for m in o.data.materials}
for m in bpy.data.materials: m.use_nodes = True; m.node_tree.nodes.clear()
json.dump({u: textures.get(u) or textures.get(u.rsplit('.', 1)[0]) for u in sorted(used)}, open(f'{out}/kit-textures.json', 'w'), indent=1)
bpy.ops.export_scene.gltf(filepath=f'{out}/kit.glb', export_format='GLB', export_animations=False, export_yup=True)
print('TOTAL', sum(len(o.data.loop_triangles) for o in done), len(used))
