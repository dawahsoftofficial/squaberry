// Unpacks the models, pictures and sounds built into the page (see build.mjs) and makes the materials.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import table from '../assets/materials.json';

const FILES = window.FILES;
/** One packed file as bytes. Each is unpacked once, then its text is dropped. */
export function bytes(name) { const s = atob(FILES[name]), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); delete FILES[name]; return a; }
export const names = (start) => Object.keys(FILES).filter((n) => n.startsWith(start));
export const has = (n) => n in FILES;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), textures = {}, mats = {};
export const model = (n) => loader.parseAsync(bytes(`models/${n}.glb`).buffer, '');
const picture = (n, w, h) => createImageBitmap(new Blob([bytes(`tex/${n}.webp`)], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(w ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' } : {}) });

/** Unpacks every picture. `small` halves the big ones for phones. */
export async function loadTextures(small, sharpness, tick) {
  const list = names('tex/').map((n) => n.slice(4, -5)).filter((n) => n !== 'sky'); let done = 0;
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
  if (mats[key]) return mats[key]; const d = table[key];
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
/** Sends every picture to the graphics card now, so nothing stutters the first time it is seen. */
export const warm = (renderer) => { for (const t of Object.values(textures)) renderer.initTexture(t); };
