# Turns five Microsoft Rocketbox people and the CC0 animation library into small GLB files.
# python -I people.py <folder with the downloads> <output folder>      (needs the bpy module: Blender as a Python package)
import bpy, sys, os, glob
from mathutils import Matrix, Quaternion, Vector
src, out = [os.path.abspath(p) for p in sys.argv[-2:]]
PEOPLE = ['17', '07', '08', '10', '04']
fresh = lambda: bpy.ops.wm.read_factory_settings(use_empty=True)

def avatar(n):
    bpy.ops.import_scene.fbx(filepath=f'{src}/ppl/Avatars/Adults/Male_Adult_{n}/Export/Male_Adult_{n}.fbx')
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    arm.animation_data_clear()
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    for pb in arm.pose.bones: pb.matrix_basis = Matrix()
    bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); mesh.select_set(True); bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM') if arm.parent else None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # The face stays still, so its 25 bones become part of the head.
    head = 'Bip01 Head'; gone = [b.name for b in arm.data.bones if (b.name != head and head in [p.name for p in b.parent_recursive]) or 'Nub' in b.name]
    hg = mesh.vertex_groups[head]
    for v in mesh.data.vertices:
        extra = sum(g.weight for g in v.groups if mesh.vertex_groups[g.group].name in gone)
        if extra: hg.add([v.index], extra, 'ADD')
    for g in gone:
        if g in mesh.vertex_groups: mesh.vertex_groups.remove(mesh.vertex_groups[g])
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for g in gone: arm.data.edit_bones.remove(arm.data.edit_bones[g])
    for b in list(arm.data.edit_bones):
        if b.name.startswith('Bip01 Footsteps'): arm.data.edit_bones.remove(b)
    bpy.ops.object.mode_set(mode='OBJECT')
    arm.name = 'person'; mesh.name = 'body'
    for m in mesh.data.materials: m.name = 'head' if 'head' in m.name else 'hair' if 'opacity' in m.name else 'body'; m.use_nodes = True; m.node_tree.nodes.clear()
    return arm, mesh

def export(path, anim):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=anim, export_animation_mode='ACTIONS', export_materials='PLACEHOLDER' if anim else 'EXPORT', export_yup=True, export_force_sampling=False, export_skins=True, export_def_bones=False, export_optimize_animation_size=True, export_all_influences=False, export_tangents=False)

for n in PEOPLE:
    fresh(); arm, mesh = avatar(n); export(f'{out}/person-{n}.glb', False); print('PERSON', n, len(arm.data.bones), len(mesh.data.vertices), [m.name for m in mesh.data.materials])

# ---- animations, moved from one skeleton to the other by copying how far each limb turns from a T-pose ----
fresh(); arm, mesh = avatar(PEOPLE[0]); target = arm; rest = {b.name: b.matrix_local.copy() for b in arm.data.bones}; order = [b.name for b in arm.data.bones]; parent = {b.name: b.parent and b.parent.name for b in arm.data.bones}
bpy.data.objects.remove(mesh)
B = lambda s: 'Bip01 ' + s
def play(name, frames, world, hip):
    """world(f) gives {bone: rotation in the world}; hip(f) gives how far the hips moved."""
    act = bpy.data.actions.new(name); target.animation_data_create(); target.animation_data.action = act
    last = {}
    for i, f in enumerate(frames):
        w, h = world(f), hip(f); pose = {}
        for b in order:
            p = parent[b]; at = pose[p] @ (rest[p].inverted() @ rest[b]) if p else rest[b].copy()
            basis = Quaternion()
            if b in w: basis = at.to_quaternion().inverted() @ w[b]
            loc = Vector()
            if b == B('Pelvis'): loc = at.to_quaternion().inverted() @ h
            pose[b] = at @ Matrix.LocRotScale(loc, basis, None)
            if b in w:
                q = basis.normalized(); q = -q if b in last and q.dot(last[b]) < 0 else q; last[b] = q
                pb = target.pose.bones[b]; pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=i)
                if b == B('Pelvis'): pb.location = loc; pb.keyframe_insert('location', frame=i)
    act.use_fake_user = True; print('CLIP', name, len(frames)); return act
acts = []
before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=glob.glob(f'{src}/anim/ual/x/**/*.glb', recursive=True)[0])
s = next(o for o in set(bpy.data.objects) - before if o.type == 'ARMATURE'); bpy.context.scene.render.fps = 30
MAP = {'Pelvis': 'hips', 'Spine': 'spine.001', 'Spine1': 'spine.002', 'Spine2': 'spine.003', 'Neck': 'neck', 'Head': 'head'}
for S in 'LR': MAP |= {f'{S} {a}': f'{b}.{S}' for a, b in (('Clavicle', 'shoulder'), ('UpperArm', 'upper_arm'), ('Forearm', 'forearm'), ('Hand', 'hand'), ('Thigh', 'thigh'), ('Calf', 'shin'), ('Foot', 'foot'), ('Toe0', 'toe'))}
NEXT = {'Clavicle': 'UpperArm', 'UpperArm': 'Forearm', 'Forearm': 'Hand', 'Hand': 'Finger2', 'Thigh': 'Calf', 'Calf': 'Foot'}; NS = {'shoulder': 'upper_arm', 'upper_arm': 'forearm', 'forearm': 'hand', 'hand': 'f_middle.01', 'thigh': 'shin', 'shin': 'foot'}
def use(o, name):
    o.animation_data_create(); a = next(a for a in bpy.data.actions if a.name.split('_Armature')[0].split('|')[-1] == name or a.name == name); o.animation_data.action = a
    if a.slots: o.animation_data.action_slot = a.slots[0]
    return a
def srcpose(f, names):
    bpy.context.scene.frame_set(int(f), subframe=f - int(f)); return {n: (s.matrix_world @ s.pose.bones['DEF-' + n].matrix) for n in names}
names = list(MAP.values()) + ['f_middle.01.L', 'f_middle.01.R']
a = use(s, 'A_TPose'); T = srcpose(a.frame_range[0], names)
fit = {}
for t, u in MAP.items():
    q = Quaternion(); k = t.split(' ')[-1]
    if k in NEXT:
        S = t[0]; d0 = (rest[B(f'{S} {NEXT[k]}')].translation - rest[B(t)].translation).normalized(); nu = NS[u.rsplit('.', 1)[0]] + '.' + S; d1 = (T[nu].translation - T[u].translation).normalized(); q = d0.rotation_difference(d1)
    fit[t] = q @ rest[B(t)].to_quaternion()
ratio = rest[B('Pelvis')].translation.z / T['hips'].translation.z; print('RATIO', ratio)
def world(f):
    p = srcpose(f, names); return {B(t): (p[u].to_quaternion() @ T[u].to_quaternion().inverted()) @ fit[t] for t, u in MAP.items()}
hip = lambda f: (srcpose(f, ['hips'])['hips'].translation - T['hips'].translation) * ratio
for c, short, step in (('Idle_Loop', 'idle', 2), ('Walk_Loop', 'walk', 1), ('Jog_Fwd_Loop', 'jog', 1), ('Sprint_Loop', 'sprint', 1), ('Crouch_Idle_Loop', 'low', 2), ('Crouch_Fwd_Loop', 'sneak', 1), ('Jump_Loop', 'air', 2), ('Death01', 'fall', 1), ('Dance_Loop', 'dance', 1)):
    a = use(s, c); lo, hi = a.frame_range; k = int(hi - lo); fr = [lo + i for i in range(0, k + 1, step)]; acts.append((play(short, fr, world, hip), step))
bpy.data.objects.remove(s)
for file, short, n0, n1 in (('m_cheer_03', 'cheer', 1, 126), ('m_claphands_01', 'clap', 1, 100)):
    before = set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=glob.glob(f'{src}/ppl/Animations/*/{file}.max.fbx')[0]); r = next(o for o in set(bpy.data.objects) - before if o.type == 'ARMATURE')
    use_b = [b for b in order if b in r.pose.bones and 'Finger' not in b]
    def rw(f): bpy.context.scene.frame_set(f); m = r.matrix_world; return {b: (m @ r.pose.bones[b].matrix).to_quaternion() for b in use_b}
    def rh(f): bpy.context.scene.frame_set(f); return (r.matrix_world @ r.pose.bones[B('Pelvis')].matrix).translation * Vector((1, 1, 1)) - rest[B('Pelvis')].translation
    acts.append((play(short, list(range(n0, n1, 2)), rw, rh), 2))
    for o in set(bpy.data.objects) - before: bpy.data.objects.remove(o)
keep = [a for a, _ in acts]
for a in list(bpy.data.actions):
    if a not in keep: bpy.data.actions.remove(a)
with open(f'{out}/steps.txt', 'w') as f: f.write('\n'.join(f'{a.name} {st}' for a, st in acts))
export(f'{out}/moves.glb', True)
