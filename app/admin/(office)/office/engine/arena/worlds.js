// Each arena, ready to draw: the pieces they all share (world-view.js) plus what only that place has (made-*.js).
import { MAPS, place, useMap } from '@/lib/office-live/arena/map.mjs';
import * as bazaar from './made-bazaar.js';
import * as house from './made-house.js';
import { buildWorld, readKit } from './world-view.js';

/* A made-*.js may export:
   models   { name: () => new Make()... }  objects its map puts down with put('name', ...)
   load()   fetches pictures it needs, once
   dress(group, { calm, small })  adds things that move or that people see but never touch, and returns
            { update(dt, seconds, camera), scare(x, z) } (scare: something loud happened there) */
const MADE = { bazaar, house };
const built = {}; let kit = null;
/** Changes the rules' map and returns that arena's drawing. The first time for each takes a moment. */
export async function openWorld(id, kitFile, options) {
  const made = MADE[id] ?? {}; if (!built[id]) await made.load?.(); useMap(id); if (built[id]) return built[id];
  kit ??= readKit(kitFile); const { group } = buildWorld(kit, made.models), extra = made.dress?.(group, options) ?? null; return (built[id] = { id, group, extra });
}
export const isBuilt = (id) => Boolean(built[id]);
export const nameOf = (id) => MAPS.find((m) => m.id === id)?.name ?? '';
/** Sunlight, haze and brightness for the arena in use. */
export function air({ scene, sun, renderer }) {
  const a = { sun: '#fff1dc', power: 3.6, fog: ['#b9c6d2', 45, 210], fill: 0.95, sky: 1.05, exposure: 1.12, ...place.air };
  sun.color.set(a.sun); sun.intensity = a.power; scene.fog.color.set(a.fog[0]); scene.fog.near = a.fog[1]; scene.fog.far = a.fog[2]; scene.environmentIntensity = a.fill; scene.backgroundIntensity = a.sky; renderer.toneMappingExposure = a.exposure;
}
/** Lets go of everything drawn, once nobody has played for a while. */
export function forgetWorlds() { for (const id in built) { built[id].group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); delete built[id]; } kit = null; }
