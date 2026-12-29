# The AKM's own textures (packed in its .blend) and the sky, as plain pictures.   python -I extras.py <downloads> <out>
import bpy, sys, os, glob
import numpy as np
src, out = [os.path.abspath(p) for p in sys.argv[-2:]]
bpy.context.preferences.filepaths.use_scripts_auto_execute = False
bpy.ops.wm.open_mainfile(filepath=f'{src}/guns/akm/akm.blend', use_scripts=False, load_ui=False)
for i in bpy.data.images:
    if not i.packed_file: continue
    print('IMAGE', i.name, i.size[:]); i.scale(1024, 1024); i.filepath_raw = f'{out}/akm-{i.name.split(".")[0].split("_")[-1].lower()}.png'; i.file_format = 'PNG'; i.save()
im = bpy.data.images.load(glob.glob(f'{src}/ph/abandoned_parking/*.hdr')[0]); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1, :, :3]
lum = a @ np.array([.2126, .7152, .0722], np.float32); y, x = np.unravel_index(lum.argmax(), lum.shape); print('SUN u', round(x / w, 4), 'elevation', round(90 - y / h * 180, 1), 'median sky', float(np.median(lum[:h // 2])))
k = .55 / float(np.median(lum[:h // 2])) ; c = a * k; c = np.where(c > .7, .7 + .3 * (1 - np.exp(-(c - .7) / .6)), c); s = np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-6, 1) ** (1 / 2.4) - .055)
o = bpy.data.images.new('sky', w, h, alpha=False); p = np.ones((h, w, 4), np.float32); p[::-1, :, :3] = np.clip(s, 0, 1); o.colorspace_settings.name = 'Non-Color'; o.pixels.foreach_set(p.ravel()); o.filepath_raw = f'{out}/sky.png'; o.file_format = 'PNG'; o.save()
