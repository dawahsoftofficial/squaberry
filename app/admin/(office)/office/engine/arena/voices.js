// What the people of the bazaar say (folk.js draws them): street cries when you are near, something funny when you
// bump into them or shoot, and the song in the rakshas. Each page decides for itself who speaks, so nothing about it
// goes over the network. The recordings are in public/office-arena/sound/desi/.
import { props } from '@/lib/office-live/arena/map.mjs';
import { canSee } from '@/lib/office-live/arena/physics.mjs';
import { loadVoices, play, sound } from './sound.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), any = (l) => l[Math.floor(Math.random() * l.length)];
const PUSHED = ['react-pa-4', 'react-ur-2', 'react-ur-5', 'react-pa-3', 'react-ur-1', 'react-pa-2'], SHOT = ['react-pa-1', 'react-pa-7', 'react-pa-5', 'react-ur-3', 'react-ur-6', 'react-ur-4', 'react-pa-3', 'react-pa-2'], GONE = ['react-pa-6'], SONG = 'song-raksha';
const AT_ONCE = 2;

export function createVoices() {
  let people = null, fetched = false, rides = [], talking = [], gap = 1, song = null, beat = 0; const said = {}; let clock = 0;
  const hush = () => { for (const t of talking) t.h.stop(); talking = []; song?.stop(); song = null; };
  /** How loud and how far to the side, from where you stand. */
  const heard = (x, y, z, eye, reach) => { const dx = x - eye.position.x, dz = z - eye.position.z, d = Math.hypot(dx, dz, y - eye.position.y), a = eye.rotation.y; return [clamp(1.12 - d / reach, 0, 1) ** 1.7, clamp((dx * Math.cos(a) - dz * Math.sin(a)) / (d + 3), -0.85, 0.85)]; };
  const say = (l, lines, eye, { reach = 17, cut = false } = {}) => {
    const mine = talking.find((t) => t.l === l); if (mine && !cut) return false; const fresh = lines.filter((n) => clock - (said[n] ?? -99) > (cut ? 3 : 14)); if (!fresh.length && !cut) return false;
    const name = cut ? any(fresh.length ? fresh : lines) : fresh[0]; if (mine) { mine.h.stop(); talking = talking.filter((t) => t !== mine); } else if (cut && talking.length > AT_ONCE) { talking.shift().h.stop(); }
    const [v, pan] = heard(l.x, l.y + 1.4, l.z, eye, reach), h = play.voice(name, v, pan); if (!h) return false; said[name] = clock; talking.push({ l, h, reach, wall: 1 }); return true;
  };
  return {
    /** The people of the arena now open, or nothing where there are none. */
    use(next) { hush(); people = next?.all ?? null; rides = people ? props.filter((p) => /^raksha/.test(p.m) && Math.abs(p.x) < 36) : []; fetched = false; people?.forEach((l) => { l.wait = 1 + Math.random() * 6; l.sore = 0; }); },
    fetch() { fetched = true; void loadVoices([...new Set([SONG, 'beggar-6', ...PUSHED, ...SHOT, ...GONE, ...people.flatMap((l) => [...(l.f.says ?? []), ...(l.f.hit ?? [])])])]); },
    hush,
    react(l, what, eye) {
      if (!l || !sound.voices) return; const own = l.f.hit, o = { reach: 24, cut: true };
      if (what === 'run') say(l, ['beggar-6'], eye, o); else if (what === 'out') say(l, own ?? GONE, eye, o); else if (what === 'hurt') say(l, own ?? SHOT, eye, o); else if (what === 'bump') say(l, own ?? PUSHED, eye, { reach: 14, cut: true });
    },
    /** `me` is your player while you're on your feet. */
    update(dt, me, eye) {
      if (!people) return; clock += dt; gap -= dt; beat -= dt; const look = beat <= 0; if (look) beat = 0.25;
      talking = talking.filter((t) => !t.h.over); for (const t of talking) { if (look) t.wall = canSee({ x: eye.position.x, y: eye.position.y, z: eye.position.z }, { x: t.l.x, y: t.l.y + 1.4, z: t.l.z }) ? 1 : 0.4; const [v, pan] = heard(t.l.x, t.l.y + 1.4, t.l.z, eye, t.reach); t.h.set(v * t.wall, pan); }
      if (!sound.voices) { if (talking.length || song) hush(); return; } if (!fetched) this.fetch();
      let next = null, best = 99; for (const l of people) {
        l.wait -= dt; l.sore -= dt; if (!me || l.out) continue; const d = Math.hypot(l.x - me.x, l.z - me.z) + Math.abs(l.y - me.y);
        if (d < 0.72 && l.sore <= 0 && Math.hypot(me.vx, me.vz) > 0.6) { l.sore = 5; l.wait = 6; l.bumped = 1.6; this.react(l, 'bump', eye); }
        if (l.f.says && l.wait <= 0 && !l.duck && !l.mode && d < (l.f.near ?? 11) && d < best) { best = d; next = l; }
      }
      if (next && gap <= 0 && talking.length < AT_ONCE) { const n = next.f.says.length, i = next.line ?? 0, order = next.f.says.map((_, k) => next.f.says[(i + k) % n]); next.wait = (next.f.beg ? 5 : 8) + Math.random() * 7; if (say(next, order, eye)) { next.line = (i + 1) % n; gap = 0.9 + Math.random() * 1.4; } else next.wait = 2; }
      // The song comes from the raksha nearest you.
      let ride = null, far = 11; if (me) for (const p of rides) { const d = Math.hypot(p.x - me.x, p.z - me.z) + Math.abs(me.y) * 0.5; if (d < far) { far = d; ride = p; } }
      if (ride && (!song || song.over)) song = play.voice(SONG, 0, 0, true); if (song) { const [v, pan] = ride ? heard(ride.x, 1.2, ride.z, eye, 11) : [0, 0]; song.set(v * (talking.length ? 0.32 : 0.55), pan, 0.25); if (!ride && (song.quiet = (song.quiet ?? 0) + dt) > 2) { song.stop(); song = null; } else if (ride) song.quiet = 0; }
    },
  };
}
