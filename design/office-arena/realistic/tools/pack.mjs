// Shrinks everything into ../assets: models with meshopt, pictures as WebP.   node pack.mjs <downloads> <raw> <cut sounds>
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const src = fileURLToPath(new URL('../src/', import.meta.url)), out = fileURLToPath(new URL('../../../../public/office-arena/', import.meta.url)), need = createRequire(src), get = async (n) => import(pathToFileURL(need.resolve(n)).href);
const [down, raw, cut] = process.argv.slice(2).map((p) => path.resolve(p));
const { NodeIO } = await get('@gltf-transform/core'), { EXTMeshoptCompression, KHRMeshQuantization } = await get('@gltf-transform/extensions'), { dedup, meshopt, prune, resample, weld } = await get('@gltf-transform/functions'), { MeshoptEncoder } = await get('meshoptimizer'), sharp = (await get('sharp')).default;
await MeshoptEncoder.ready; for (const d of ['models', 'tex', 'sound']) { await rm(out + d, { recursive: true, force: true }); await mkdir(out + d, { recursive: true }); }

const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const steps = Object.fromEntries((await readFile(`${raw}/steps.txt`, 'utf8')).trim().split('\n').map((l) => l.trim().split(' ')));
for (const f of (await readdir(raw)).filter((n) => n.endsWith('.glb'))) {
  const doc = await io.read(`${raw}/${f}`); const moves = f === 'moves.glb';
  if (moves) for (const a of doc.getRoot().listAnimations()) for (const c of a.listChannels()) if (c.getTargetPath() === 'scale' || (c.getTargetPath() === 'translation' && !/Pelvis/.test(c.getTargetNode().getName()))) c.dispose();
  await doc.transform(weld(), ...(moves ? [resample({ tolerance: 4e-4 })] : []), dedup({ keepUniqueNames: true }), prune({ keepLeaves: true, keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: moves ? 'medium' : 'high', quantizePosition: 14, quantizeTexcoord: 12 }));
  await io.write(`${out}models/${f}`, doc);
}
/** The red channel of a picture, as bytes. */
const red = async (f, size) => { const { data, info } = await sharp(f).resize(size, size, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true }), n = info.channels, o = Buffer.alloc(size * size); for (let i = 0; i < o.length; i++) o[i] = data[i * n]; return o; };
const jobs = [], tex = {}; let done = {};
const pic = (name, file, size, q = 76, o = {}) => { if (!done[name]) { done[name] = 1; jobs.push([name, file, size, q, o]); } return name; };
const set = (key, { map, nor, arm, alpha }, [c, n, a], rest = {}) => { const id = key.toLowerCase().replace(/modular_|_facade|urban_|exterior_/g, '').replace(/\W/g, '-'); tex[key] = { ...(map && c ? { map: pic(`${id}-c`, map, c, 74, alpha ? { alpha } : {}) } : {}), ...(nor && n ? { nor: pic(`${id}-n`, nor, n, 82) } : {}), ...(arm && a ? { arm: pic(`${id}-r`, arm, a, 70) } : {}), ...rest }; };

const kit = JSON.parse(await readFile(`${raw}/kit-textures.json`, 'utf8')), BIG = [1024, 1024, 512], MID = [1024, 512, 256], LOW = [512, 512, 256], TINY = [256, 256, 128];
const sizes = { modular_factory_facade_brick: BIG, modular_urban_apartments_facade_plaster: BIG, modular_factory_facade_windows: MID, modular_factory_facade_garage: MID, modular_factory_facade_brick_doors: LOW, modular_urban_apartments_facade_objects: MID, covered_car: MID, concrete_road_barrier_02: LOW, water_manhole_cover: LOW, cardboard_box_01: TINY, security_camera_01: TINY, street_lamp_02: LOW, jacaranda_tree_branches: TINY };
const alphas = { jacaranda_tree_leaves: 'jacaranda_tree_leaves_alpha_1k.png', modular_chainlink_fence_wire: 'modular_chainlink_fence_wire_alpha_1k.png', shrub_03: 'shrub_03_alpha_1k.png' };
for (const [k, v] of Object.entries(kit)) {
  const base = k.replace(/\.\d+$/, '').replace(/^(modular_factory_facade_windows)_glass$/, '$1').replace(/^(modular_urban_apartments_facade)_glass$/, '$1_objects').replace(/^(street_lamp_0\d|security_camera_01)_(glass|bulb)$/, '$1');
  if (base !== k) { tex[k] = { same: base, ...(/glass/.test(k) ? { glass: true } : {}) }; continue; }
  const at = (n) => n && `${down}/ph/${v.dir}/${n}`, map = k === 'exterior_aircon_unit_02' ? `textures/exterior_aircon_unit_01_diff_1k.jpg` : v.map;
  set(k, { map: at(map), nor: at(v.nor), arm: at(v.arm), alpha: alphas[k] && `${down}/ph/${v.dir}/textures/${alphas[k]}` }, sizes[k] ?? LOW, { ...(alphas[k] ? { cut: true } : {}), ...(v.metal === 0 ? { metal: 0 } : {}) });
}
const ph = (n) => ({ map: `${down}/ph/${n}/Diffuse.jpg`, nor: `${down}/ph/${n}/nor_gl.jpg`, arm: `${down}/ph/${n}/arm.jpg` });
for (const [k, n, s] of [['road', 'asphalt_02', BIG], ['paving', 'concrete_pavement', BIG], ['yard', 'concrete_floor_worn_001', LOW], ['roof', 'tarred_gravel', LOW], ['plaster', 'grey_plaster_02', LOW], ['plate', 'metal_plate_02', LOW], ['walnut', 'wood_table_worn', LOW]]) set(k, ph(n), s, { metal: k === 'plate' ? 1 : 0 });
const gun = (n, f) => ({ map: `${down}/ph/${n}/textures/${f}_diff_1k.jpg`, nor: `${down}/ph/${n}/textures/${f}_nor_gl_1k.jpg`, arm: `${down}/ph/${n}/textures/${f}_arm_1k.jpg` });
set('pistol', gun('service_pistol', 'service_pistol'), BIG); set('rifle', gun('bolt_action_rifle_7_62', 'bolt_action_rifle_7_62'), BIG); set('rifle2', gun('bolt_action_rifle_7_62', 'bolt_action_rifle_7_62_accesories'), LOW);
{ const [r, g, b] = await Promise.all(['ambientocclusion', 'roughness', 'metallic'].map((n) => red(`${raw}/akm-${n}.png`, 1024))), n = r.length, all = Buffer.alloc(n * 3); for (let i = 0; i < n; i++) { all[i * 3] = r[i]; all[i * 3 + 1] = g[i]; all[i * 3 + 2] = b[i]; } await sharp(all, { raw: { width: 1024, height: 1024, channels: 3 } }).png().toFile(`${raw}/akm-arm.png`); }
set('smg', { map: `${raw}/akm-basecolor.png`, nor: `${raw}/akm-normal.png`, arm: `${raw}/akm-arm.png` }, BIG); set('rocket', { map: `${down}/guns/rpg7/x/RPG7.png` }, [512, 0, 0]);
// People: the TGA files go through ffmpeg first.
const PEOPLE = { 17: 'm022', '07': 'm013', '08': 'm014', 10: 'm024', '04': 'm006' };
for (const [n, m] of Object.entries(PEOPLE)) {
  const dir = `${down}/ppl/Avatars/Adults/Male_Adult_${n}/Textures`, has = new Set(await readdir(dir)), png = (f) => { const to = `${raw}/${f}.png`; execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', `${dir}/${f}.tga`, to]); return to; };
  for (const part of ['body', 'head']) set(`${n}-${part}`, { map: png(`${m}_${part}_color`), nor: png(`${m}_${part}_normal`) }, [1024, 512, 0], { skin: true, metal: 0 });
  if (has.has(`${m}_opacity_color.tga`)) set(`${n}-hair`, { map: png(`${m}_opacity_color`) }, [512, 0, 0], { cut: true, skin: true, metal: 0 });
}
await Promise.all(jobs.map(async ([name, file, size, q, o]) => {
  let s = sharp(file).resize(size, size, { fit: 'fill' }); if (!name.endsWith('-hair-c')) s = s.removeAlpha();
  if (o.alpha) { const c = await s.toColourspace('srgb').raw().toBuffer(), al = await red(o.alpha, size), all = Buffer.alloc(size * size * 4); for (let i = 0; i < al.length; i++) { c.copy(all, i * 4, i * 3, i * 3 + 3); all[i * 4 + 3] = al[i]; } s = sharp(all, { raw: { width: size, height: size, channels: 4 } }); }
  await s.webp({ quality: q, smartSubsample: name.endsWith('-n'), effort: 6, alphaQuality: 70 }).toFile(`${out}tex/${name}.webp`);
}));
await sharp(`${raw}/sky.png`).resize(4096, 2048).webp({ quality: 80, effort: 6 }).toFile(`${out}tex/sky.webp`);
for (const f of await readdir(cut)) if (f.endsWith('.mp3')) await copyFile(`${cut}/${f}`, `${out}sound/${f}`);
await writeFile(`${src}materials.json`, JSON.stringify(tex, null, 1));
for (const d of ['models', 'tex', 'sound']) { const l = await Promise.all((await readdir(out + d)).map(async (f) => [(await stat(`${out}${d}/${f}`)).size, f])); console.log(d, l.length, 'files', (l.reduce((a, b) => a + b[0], 0) / 1048576).toFixed(2), 'MB', l.sort((a, b) => b[0] - a[0]).slice(0, 14).map(([s, f]) => `${f} ${(s / 1024) | 0}`).join(', ')); }
