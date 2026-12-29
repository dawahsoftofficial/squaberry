// What the people of the bazaar say (folk.js draws them). One person at a time, and only when you are right beside
// them: a line when you walk up, another when you talk to them (E), and their own ones for being bumped, shot at and
// killed. Each page decides for itself who speaks, so nothing about it goes over the network. The lines are listed in
// lines.js; the recordings are in public/office-arena/sound/desi/.
import { place } from '@/lib/office-live/arena/map.mjs';
import { canSee } from '@/lib/office-live/arena/physics.mjs';
import { linesOf } from './lines.js';
import { loadVoices, play, sound } from './sound.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), any = (l) => l[Math.floor(Math.random() * l.length)];
/** How close you must be before someone speaks up, and how close to talk to them. */
const NEAR = 3.2, TALK = 2.4;
/** The beggar follows you, so he starts from further off and keeps at it, a new line every time. */
const BEGS = 4.6;
/** Which lines matter more than which: a reaction cuts off small talk, and only a death cuts off a death. */
const RANK = { near: 0, bump: 1, talk: 2, film: 2, gone: 2, run: 3, hurt: 3, out: 4 };

/** The place where people watch TV: nobody chats there unless you press E, and the men watching only talk about the film. */
const nearTv = (q, r = 8) => { const t = place.tvs?.[0]; return Boolean(t) && Math.hypot(q.x - t.x, q.z - t.z) < r && Math.abs((q.y ?? 0) - (t.y - 1.7)) < 2; };
const watching = (l) => !l.f.walk && !l.f.beg && nearTv(l.f, 6.5);

/** Which TV somebody is watching: 0 at the tea place, 1 at home (the father, whose lines are about his drama), or -1. */
const screenOf = (l) => { if (!linesOf(l.f.cast).gone) return -1; if (watching(l)) return 0; const t = place.tvs?.[1]; return t && Math.hypot(l.f.x - t.x, l.f.z - t.z) < 8 && Math.abs((l.f.y ?? 0) - t.y) < 2 ? 1 : -1; };

export function createVoices() {
  let people = null, now = null, gap = 1, beat = 0, clock = 0, pace = 0, shouts = [], moan = 0, moaned = null; const said = {}, fetched = new Set(), broken = new Set();
  /** Somebody's lines, fetched as you come within earshot of them. */
  const fetch = (l) => { if (fetched.has(l.f.cast)) return; fetched.add(l.f.cast); void loadVoices(Object.values(linesOf(l.f.cast)).flat()); };
  const hush = () => { now?.h.stop(); now = null; };
  /** Whoever is shouting about a TV stops, so that nobody is ever heard over somebody else. */
  const cut = () => { for (const s of shouts) if (s.h) { s.h.stop(); s.over = true; } shouts = shouts.filter((s) => !s.over); };
  const shout = (l, what, at) => { fetch(l); const own = linesOf(l.f.cast), all = (what === 'gone' ? [...own.smash, ...own.gone] : own.smash).filter((n) => !shouts.some((s) => s.name === n)), old = Math.min(...all.map((n) => said[n] ?? -99)), name = any(all.filter((n) => (said[n] ?? -99) <= old + 0.01)); if (name) { said[name] = clock; shouts.push({ l, name, at }); } };
  /** By a broken TV, those who were watching it go on about the film they are missing: one of them, then a pause, then another. */
  const grumble = (dt, me) => {
    if (now || shouts.length) return; const n = [...broken].find((k) => { const t = place.tvs?.[k]; return t && Math.hypot(t.x - me.x, t.z - me.z) < (k ? 7 : 11); }); if (n === undefined || (moan -= dt) > 0) return;
    const all = people.filter((l) => screenOf(l) === n && !l.out && !l.duck), next = any(all.length > 1 ? all.filter((l) => l !== moaned) : all); moan = n ? 14 + Math.random() * 6 : 6 + Math.random() * 4; if (next) { moaned = next; shout(next, 'gone', 0); }
  };
  const still = () => { for (const s of shouts) s.h?.stop(); shouts = []; };
  /** How loud and how far to the side, from where you stand. */
  const heard = (l, eye, reach) => { const dx = l.s.x - eye.position.x, dz = l.s.z - eye.position.z, d = Math.hypot(dx, dz, (l.s.y ?? 0) + 1.4 - eye.position.y), a = eye.rotation.y; return [clamp(1.15 - d / reach, 0, 1) ** 1.6, clamp((dx * Math.cos(a) - dz * Math.sin(a)) / (d + 3), -0.8, 0.8)]; };
  const clear = (l, eye) => canSee({ x: eye.position.x, y: eye.position.y, z: eye.position.z }, { x: l.s.x, y: (l.s.y ?? 0) + 1.4, z: l.s.z });
  /** The line of theirs that was said longest ago; the same voice may belong to two people. */
  const pick = (l, what) => { const own = linesOf(l.f.cast), all = (l.f.beg && what === 'near' ? [...own.near, ...own.talk] : own[what]) ?? [], old = Math.min(...all.map((n) => said[n] ?? -99)); return any(all.filter((n) => (said[n] ?? -99) <= old + 0.01)); };
  const say = (l, what, eye, reach) => {
    const name = pick(l, what); if (!name) return false; if (now && RANK[what] < RANK[now.what]) return false; if (now && RANK[what] === RANK[now.what] && (what === 'near' || clock - now.at < 1.2)) return false;
    const [v, pan] = heard(l, eye, reach); if (v < 0.01) return false; const h = play.voice(name, v, pan); if (!h) return false; hush(); cut(); said[name] = clock; now = { l, h, what, reach, at: clock, wall: 1 }; gap = 3 + Math.random() * 2.5; l.wait = l.f.beg ? 8 + Math.random() * 4 : 14 + Math.random() * 8; return true;
  };
  return {
    /** The people of the arena now open, or nothing where there are none. */
    use(next, tvOff) { broken.clear(); tvOff?.forEach((n) => broken.add(n)); hush(); still(); people = next?.all ?? null; people?.forEach((l) => { l.wait = 0; l.sore = 0; }); },
    hush,
    /** The TVs work again. */
    mended() { broken.clear(); still(); },
    /** Who is speaking just now, and why. */
    get talking() { return now && { name: now.l.f.name, what: now.what }; },
    react(l, what, eye) { if (!l || !people || !sound.voices) return; if (what === 'out' && now?.l === l) hush(); say(l, what, eye, what === 'bump' ? 9 : 17); },
    /** Somebody has shot TV `n`: those who were watching shout, one after another, and grumble on about it afterwards (`grumble`). */
    uproar(n) { broken.add(n); if (!people || !sound.voices) return; hush(); still(); let at = 0.35; for (const l of people.filter((q) => screenOf(q) === n && !q.out).sort(() => Math.random() - 0.5).slice(0, 3)) { shout(l, 'smash', at); at += 0.1; } moan = 5; },
    /** Who you are facing, close enough to talk to. */
    facing(me, yaw) {
      if (!people || !sound.voices) return null; let best = null, far = TALK; for (const l of people) {
        if (l.out || !linesOf(l.f.cast).talk) continue; const dx = l.s.x - me.x, dz = l.s.z - me.z, d = Math.hypot(dx, dz) + Math.abs((l.s.y ?? 0) - me.y) * 0.6; if (d < far && (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / (Math.hypot(dx, dz) || 1) > 0.82) { far = d; best = l; }
      } return best;
    },
    talk(l, eye) { return !shouts.some((s) => s.l === l && s.h) && say(l, broken.has(screenOf(l)) ? 'gone' : watching(l) && linesOf(l.f.cast).film ? 'film' : 'talk', eye, 12); },
    /** `me` is your player while you're on your feet. */
    update(dt, me, eye) {
      if (!people) return; clock += dt; gap -= dt; beat -= dt; const look = beat <= 0; if (look) beat = 0.25; if (now?.h.over) now = null; if (!sound.voices) { if (now) hush(); still(); return; }
      for (const s of shouts) {
        if (s.l.out) { s.h?.stop(); s.over = true; continue; } if (!s.h && (now || shouts.some((o) => o.h && !o.over))) { s.at = Math.max(s.at, 0.5); continue; } if ((s.at -= dt) > 0) continue; const [v, pan] = heard(s.l, eye, 26);
        if (s.h) { s.h.set(v * 0.75, pan); s.over = s.h.over; gap = Math.max(gap, 3); } else { s.h = play.voice(s.name, v * 0.75, pan); s.over = !s.h && s.at < -12; }
      } shouts = shouts.filter((s) => !s.over); if (me && broken.size) grumble(dt, me);
      if (now) { if (look) now.wall = clear(now.l, eye) ? 1 : 0.35; const [v, pan] = heard(now.l, eye, now.reach); now.h.set(v * now.wall, pan); }
      if (me) pace = Math.max(Math.hypot(me.vx, me.vz), pace - dt * 20); let next = null, best = 99; for (const l of people) {
        l.wait -= dt; l.sore -= dt; if (!me || l.out || !l.f.cast) continue; const d = Math.hypot(l.s.x - me.x, l.s.z - me.z) + Math.max(0, Math.abs((l.s.y ?? 0) - me.y) - 0.3); // a kerb between you makes no difference
        if (d < 0.72 && l.sore <= 0 && pace > 0.6 && !nearTv(l.s) && !nearTv(me)) { l.sore = 5; l.bumped = 1.6; this.react(l, 'bump', eye); }
        if (look && d < 18) fetch(l); if (l.wait <= 0 && d < best && d < (l.f.beg ? BEGS : NEAR)) { best = d; next = l; }
      }
      // Only whoever is nearest of those with something to say, and not while the shooting has them ducking.
      const boy = people.find((l) => l.f.act === 'sing'), song = boy && me && Math.hypot(boy.s.x - me.x, boy.s.z - me.z) < 10; // nobody chats over the little singer
      if (look && next && !song && !now && !shouts.length && !nearTv(me) && !nearTv(next.s) && gap <= 0 && !next.duck && !next.mode && clear(next, eye)) say(next, broken.has(screenOf(next)) ? 'gone' : 'near', eye, 8);
    },
  };
}
