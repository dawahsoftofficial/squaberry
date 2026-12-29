// Fetches the Arena's models, pictures and sounds (public/office-arena, credits in its CREDITS.md) and makes the
// materials. Models are unpacked in plain JavaScript (meshopt.js): the usual decoder is WebAssembly, which the
// site's Content Security Policy doesn't allow.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import table from './materials.json';
import { MeshoptDecoder } from './meshopt.js';

const BASE = '/office-arena/', VERSION = '?1'; // browsers keep these files for a month: raise the number when one changes
/** Font families as the canvas needs them (main.js reads them from the page). */
export const fonts = { head: 'Georgia, serif', body: 'sans-serif' };
/** One file as an ArrayBuffer, with a second try if the connection hiccups. */
export async function file(name) {
  for (let go = 0; ; go++) try { const r = await fetch(BASE + name + VERSION); if (!r.ok) throw new Error(`${name}: ${r.status}`); return await r.arrayBuffer(); } catch (error) { if (go) throw error; await new Promise((done) => setTimeout(done, 700)); }
}

/** Surfaces made in code rather than from a picture: { name: () => material }. Each arena adds its own. */
const recipes = {};
export const addMaterials = (more) => Object.assign(recipes, more);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), textures = {}, mats = {};
export const model = (n) => file(`models/${n}.glb`).then((b) => loader.parseAsync(b, ''));
const picture = async (n, w, h) => createImageBitmap(new Blob([await file(`tex/${n}.webp`)], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(w ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' } : {}) });

/** Fetches every picture. `small` halves the big ones for phones. */
export async function loadTextures(small, sharpness, tick) {
  const list = [...new Set(Object.values(table).flatMap((d) => [d.map, d.nor, d.arm]).filter(Boolean))]; let done = 0;
  await Promise.all(list.map(async (n) => {
    let img = await picture(n); if (small && img.width > 512) { const b = await createImageBitmap(img, { resizeWidth: 512, resizeHeight: 512, premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); img.close(); img = b; }
    const t = new THREE.Texture(img); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = sharpness; t.colorSpace = n.endsWith('-c') ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; textures[n] = t; tick(++done / list.length);
  }));
}
/** The sky: one picture to look at, and a small copy to light everything with. */
export async function loadSky(renderer, small) {
  const img = await picture('sky', ...(small ? [2048, 1024] : [])), little = await createImageBitmap(img, { resizeWidth: 1024, resizeHeight: 512, resizeQuality: 'high' });
  const tex = (i) => { const t = new THREE.Texture(i); t.flipY = false; t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  // Pictures arrive top row first, so both are turned over once here instead of on every read.
  const over = async (i) => { const b = await createImageBitmap(i, { imageOrientation: 'flipY' }); i.close(); return b; };
  const sky = tex(await over(img)), low = tex(await over(little)), gen = new THREE.PMREMGenerator(renderer), light = gen.fromEquirectangular(low).texture; low.dispose(); gen.dispose(); sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter; return { sky, light };
}

const TUNE = {
  road: { color: '#b9b6b2', normal: 1.1 }, paving: { color: '#d8d4cc' }, yard: { color: '#f0e6d8' }, roof: { color: '#c9c4bb' }, plaster: { color: '#d6d2ca' },
  covered_car: { env: 0.8 }, walnut: { color: '#8a5a3c', rough: 0.55 }, plate: { color: '#6a6d70' }, rocket: { rough: 0.62, metal: 0.25 }, metal_trash_can: { metal: 0.35 },
};
// These arrive with an empty shading channel, which would leave them black in the shade.
const UNSHADED = /^(metal_trash_can|modular_fire_escape_0\d|exterior_aircon_unit_02)$/;
export function material(key) {
  if (mats[key]) return mats[key]; if (recipes[key]) { const m = recipes[key](); m.name = key; return (mats[key] = m); } const d = table[key];
  if (/glass$/.test(key) && key !== 'glass') return (mats[key] = material('glass'));
  if (d?.same && d.same !== key) return (mats[key] = material(d.same));
  if (key === 'glass') return (mats.glass = new THREE.MeshStandardMaterial({ name: 'glass', color: '#1d2429', roughness: 0.07, metalness: 0.35, envMapIntensity: 1.25, vertexColors: true }));
  if (key === 'steel') return (mats.steel = new THREE.MeshStandardMaterial({ name: 'steel', color: '#2c2e31', roughness: 0.36, metalness: 0.95, vertexColors: true }));
  if (key === 'lens') return (mats.lens = new THREE.MeshStandardMaterial({ name: 'lens', color: '#0d1420', roughness: 0.05, metalness: 0.4 }));
  if (!d) { console.warn('no material', key); return (mats[key] = new THREE.MeshStandardMaterial({ color: '#888' })); }
  const t = TUNE[key] ?? {}, m = new THREE.MeshStandardMaterial({ name: key, map: textures[d.map] ?? null, normalMap: textures[d.nor] ?? null, color: t.color ?? '#fff', roughness: t.rough ?? (d.arm ? 1 : d.skin ? 0.78 : 0.7), metalness: t.metal ?? (d.arm && d.metal !== 0 ? 1 : 0), vertexColors: !d.skin });
  if (d.arm) { m.roughnessMap = m.metalnessMap = m.aoMap = textures[d.arm]; if (d.metal === 0) m.metalnessMap = null; if (UNSHADED.test(key)) m.aoMap = null; }
  if (d.nor) m.normalScale.set(t.normal ?? 1, -(t.normal ?? 1)); // pictures are top row first, so green points the other way
  if (d.cut) { m.alphaTest = 0.42; m.side = THREE.DoubleSide; m.alphaToCoverage = true; }
  return (mats[key] = m);
}
/** Lets go of every picture and material, once nobody has played for a while. */
export function forget() { for (const n in textures) { textures[n].dispose(); textures[n].image.close?.(); delete textures[n]; } for (const k in mats) { mats[k].dispose(); delete mats[k]; } }
/** Sends every picture to the graphics card now, so nothing stutters the first time it is seen. */
export const warm = (renderer) => { for (const t of Object.values(textures)) renderer.initTexture(t); };
/** One picture from tex/ as a texture, for surfaces made in code. Call loadPicture first. */
export const pictureOf = (name) => textures[name];
export async function loadPicture(name) { if (textures[name]) return; const t = new THREE.Texture(await picture(name)); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; textures[name] = t; }
// Plain painted, glossy, metal and cloth surfaces for things built in code; the colour is in the shape itself.
const grain = () => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#f2f2f2'; x.fillRect(0, 0, 256, 256); let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 900; i++) { const v = 205 + rnd() * 50; x.fillStyle = `rgba(${v},${v},${v},${0.1 + rnd() * 0.3})`; const s = 1 + rnd() * 16, a = rnd() * 256, b = rnd() * 256; for (const dx of [0, -256]) for (const dy of [0, -256]) x.fillRect(a + dx, b + dy, s, s * (0.3 + rnd())); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
addMaterials({
  paint: () => new THREE.MeshStandardMaterial({ map: grain(), roughness: 0.82, vertexColors: true }),
  gloss: () => new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.08, vertexColors: true }),
  metal: () => new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.85, vertexColors: true }),
  cloth: () => new THREE.MeshStandardMaterial({ map: grain(), roughness: 1, vertexColors: true, side: THREE.DoubleSide }),
  glow: () => new THREE.MeshBasicMaterial({ vertexColors: true }),
});
