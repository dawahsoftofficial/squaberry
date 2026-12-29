// The screens in the bazaar: the televisions in the tea place and in the family's sitting room, and the little one on the back of a raksha that plays
// its song. Both use YouTube's own player, in a frame that lies under the game's picture: the screen in the 3D world is
// a hole you see it through, so people and walls in front still hide it. A player is only fetched when somebody comes
// near, and stops when they leave. So does the clip on the little singer's phone. The security policy (next.config.ts) allows frames from this one address for it.
import * as THREE from 'three';
import { place, props } from '@/lib/office-live/arena/map.mjs';
import { sound } from './sound.js';

const FROM = 'https://www.youtube-nocookie.com', TURN = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };
/** What each television shows, in the order of `place.tvs` (one with a `room`, [x0, x1, z0, z1], is only heard inside it): its clips, how loud, how far it is heard, and from how near it plays. */
const SETS = [{ clips: ['G2Fix71Pisg', 'JLhRZx1omVs'], loud: 84, reach: 11, near: 22 }, { clips: ['aZsNsV91e48'], loud: 35, reach: 8, near: 11 }];
/** Attaullah Khan Esakhelvi, from his own channel: [clip, seconds in]. Each raksha has its own. */
const SONGS = [['fFM7gq5IAiM', 45], ['ItGJWOz29jk', 30], ['x4S1MSVgESI', 30], ['nY2VCqnyheI', 45]];

/** What the little singer sings: from and to in seconds, and how long he rests before he sings it again. */
const SUNG = { clip: 'XhOkCVrc2aY', from: 37, till: 75, rest: 15 };

/** One player. `till`: it stops there, rests, and starts again. `spot`: where its screen is, { x, y, z, turn, w, h, clip, from }, or nothing when it should be off. */
function player(stage, scene, { title, W, H, list, loud, reach, till = 0, rest = 0 }) {
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0, opacity: 0, transparent: true, blending: THREE.NoBlending, fog: false, toneMapped: false })); hole.visible = false; scene.add(hole);
  const screen = new THREE.Matrix4(), page = new THREE.Matrix4(), m = new THREE.Matrix4(), v = new THREE.Vector3(), out = new THREE.Vector3(); let box = null, frame = null, on = false, level = 0, beat = 0, again = 0, up = false, clip = '', at = null, time = 0, wait = 0, deaf = 0;
  const tell = (func, args = []) => frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), FROM);
  const heard = (e) => { if (!frame || e.source !== frame.contentWindow || e.origin !== FROM) return; try { const d = JSON.parse(e.data); if (d.event === 'onReady' || d.event === 'initialDelivery' || d.info?.playerState === 1) up = true; if (deaf <= 0 && d.info?.currentTime > 0) time = d.info.currentTime; } catch { /* not for us */ } };
  addEventListener('message', heard);
  const start = (s) => {
    clip = s.clip; box = document.createElement('div'); box.className = 'tv'; box.style.width = `${W}px`; box.style.height = `${H}px`; frame = document.createElement('iframe'); frame.title = title; frame.tabIndex = -1; frame.setAttribute('aria-hidden', 'true'); frame.allow = 'autoplay; encrypted-media'; frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = `${FROM}/embed/${clip}?${new URLSearchParams({ autoplay: 1, mute: 1, controls: 0, loop: 1, playlist: list ?? clip, start: s.from ?? 0, playsinline: 1, rel: 0, disablekb: 1, fs: 0, iv_load_policy: 3, enablejsapi: 1, origin: location.origin })}`;
    frame.addEventListener('load', () => frame?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), FROM)); box.append(frame); stage.prepend(box); on = true; level = again = 0; up = false; time = s.from ?? 0; wait = 0; deaf = 1;
  };
  const stop = () => { box?.remove(); box = frame = null; on = up = false; clip = ''; hole.visible = false; };
  return {
    stop, get playing() { return on && up; }, get clip() { return clip; }, get time() { return time; },
    close() { stop(); removeEventListener('message', heard); hole.removeFromParent(); hole.geometry.dispose(); hole.material.dispose(); },
    /** `play`: the clip runs; otherwise it waits where it is. `soft`: quieter, while somebody speaks. */
    update(dt, camera, w, h, spot, play, soft, silent = false) {
      if (till && up) { deaf -= dt; if (on) time += dt; if (wait > 0) { if ((wait -= dt) <= 0) { time = spot?.from ?? 0; deaf = 1.5; tell('seekTo', [time, true]); } } else if (time >= till) wait = rest; if (wait > 0) play = false; }
      at = spot ?? at; if (!at || !sound.voices) { if (box) stop(); return; } if (spot && box && spot.clip !== clip) stop(); if (!box) { if (!spot || !play) return; start(spot); }
      if (Boolean(play) !== on) { on = Boolean(play); tell(on ? 'playVideo' : 'pauseVideo'); }
      hole.position.set(at.x, at.y, at.z); hole.rotation.y = at.turn; hole.scale.set(at.w, at.h, 1); hole.updateMatrixWorld(); hole.visible = up && on; out.set(Math.sin(at.turn), 0, Math.cos(at.turn)); v.copy(camera.position).sub(hole.position); const front = v.dot(out) > 0.05, d = v.length(); v.copy(hole.position).applyMatrix4(camera.matrixWorldInverse);
      if (hole.visible && front && v.z < 0.6) { // Page pixels to the screen's corners, the way the camera sees them.
        page.set(1 / W, 0, 0, -0.5, 0, -1 / H, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 1); screen.set(w / 2, 0, 0, w / 2, 0, -h / 2, 0, h / 2, 0, 0, 0, 0, 0, 0, 0, 1); m.copy(screen).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(hole.matrixWorld).multiply(page); const e = m.elements; e[2] = e[6] = e[14] = 0; e[10] = 1; const k = 1 / (Math.abs(e[15]) > 1e-6 ? e[15] : 1e-6); box.style.transform = `matrix3d(${e.map((n) => +(n * k).toPrecision(9)).join(',')})`;
        box.style.visibility = e[15] > 0 ? 'visible' : 'hidden';
      } else box.style.visibility = 'hidden';
      // It starts muted, and only a player that is ready hears us: then the sound fades in. Said again every second, in case one got lost.
      if ((beat -= dt) > 0 || !up) return; beat = 0.1; const want = sound.on && on && !silent && !(till && time > till - 0.7) ? Math.round(Math.min(100, loud * Math.max(0, 1.1 - d / reach) ** 1.6 * (sound.level('people') * sound.level('all')) ** 1.5 * 3 * (soft ? 0.4 : 1))) : 0; const next = level + Math.max(-12, Math.min(4, want - level)); if (next !== level || --again < 0) { level = next; again = 10; tell('setVolume', [level]); tell(level ? 'unMute' : 'mute'); }
    },
  };
}

/** Broken glass: a hole where it was hit, and cracks running out from it. */
function cracks() {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 512; c.height = 384; g.fillStyle = '#07090b'; g.fillRect(0, 0, 512, 384); let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, X = 285, Y = 165, rays = [];
  for (let i = 0; i < 17; i++) { let a = i / 17 * 6.283 + R() * 0.3, x = X, y = Y; const line = [[x, y]]; for (let k = 0; k < 7; k++) { const s = 18 + R() * 24 + k * 9; a += (R() - 0.5) * 0.4; x += Math.cos(a) * s; y += Math.sin(a) * s; line.push([x, y]); } rays.push(line); }
  const draw = (l, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  rays.forEach((l, i) => { const n = rays[(i + 1) % rays.length]; for (const k of [1, 2, 4]) if (R() > 0.25) { g.fillStyle = `rgba(150,175,190,${0.05 + R() * 0.13})`; g.beginPath(); for (const p of [l[k], n[k], n[k + 1], l[k + 1]]) g.lineTo(...p); g.fill(); draw([l[k], n[k]], 1.2, 'rgba(205,222,230,.55)'); } draw(l, 2.2, 'rgba(222,236,242,.8)'); }); g.fillStyle = '#000'; g.beginPath(); g.arc(X, Y, 13, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t }));
}

/** The televisions. */
export function createTvs(stage, scene) {
  const sets = SETS.map((s) => ({ ...s, p: player(stage, scene, { title: 'Television', W: 640, H: 480, list: s.clips.join(','), loud: s.loud, reach: s.reach }), on: false, glass: null, hushed: false })), aim = new THREE.Vector3();
  const within = (t, c) => !t.room || (c.x > t.room[0] && c.x < t.room[1] && c.z > t.room[2] && c.z < t.room[3] && Math.abs(c.y - t.y) < 2.2);
  return {
    stop() { for (const s of sets) s.p.stop(); }, get playing() { return sets.some((s) => s.p.playing); }, close() { for (const { p, glass } of sets) { p.close(); if (glass) { glass.removeFromParent(); glass.geometry.dispose(); glass.material.map.dispose(); glass.material.dispose(); } } },
    /** The television you are looking straight at from near by: its number, or nothing. */
    facing(camera, broken) {
      const c = camera.position; camera.getWorldDirection(aim); const n = (place.tvs ?? []).findIndex((t, k) => { if (!sets[k] || broken?.has(k) || !within(t, c)) return false; const turn = TURN[t.side], sx = Math.sin(turn), sz = Math.cos(turn), off = (c.x - t.x) * sx + (c.z - t.z) * sz, to = aim.x * sx + aim.z * sz; if (off < 0.2 || off > 7 || to > -0.1) return false; const f = -off / to, x = c.x + aim.x * f - t.x, y = c.y + aim.y * f - t.y, z = c.z + aim.z * f - t.z; return Math.abs(x * sz - z * sx) < t.w / 2 + 0.12 && Math.abs(y) < t.h / 2 + 0.12; }); return n < 0 ? null : n;
    },
    /** Your own switch for its sound: the picture goes on, and others still hear theirs. */
    hushed: (n) => sets[n].hushed, toggle(n) { sets[n].hushed = !sets[n].hushed; },
    /** `broken`: the numbers of those somebody has shot. After the camera has moved for this frame. `near`: somebody is in a match and could see them. */
    update(dt, camera, w, h, near, soft, broken) {
      const c = camera.position;
      for (const [n, s] of sets.entries()) {
        const t = place.tvs?.[n], off = Boolean(t && broken?.has(n)); if (s.glass) s.glass.visible = off; if (!t || !near || off) { s.p.stop(); s.on = false; } if (!t) continue; const turn = TURN[t.side];
        if (off) { if (!s.glass) scene.add(s.glass = cracks()); s.glass.position.set(t.x + Math.sin(turn) * 0.012, t.y, t.z + Math.cos(turn) * 0.012); s.glass.rotation.y = turn; s.glass.scale.set(t.w, t.h, 1); continue; }
        if (!near) continue; const d = Math.hypot(t.x - camera.position.x, t.z - camera.position.z, t.y - camera.position.y); s.on = d < s.near * (s.on ? 1.35 : 1); s.p.update(dt, camera, w, h, { ...t, turn, clip: s.clips[0] }, s.on, soft, s.hushed || !within(t, c));
      }
    },
  };
}

/** The song on the rakshas: only the nearest one plays, softly, and E by it stops it (or starts it again). The same goes for the little singer. Your own switch: others keep theirs. */
export function createRides(stage, scene) {
  const p = player(stage, scene, { title: 'Song on the raksha', W: 640, H: 360, loud: 42, reach: 8.5 }), voice = player(stage, scene, { title: 'The little singer', W: 640, H: 360, loud: 82, reach: 10, till: SUNG.till, rest: SUNG.rest }); let rides = [], now = null, off = new Set(), boy = null;
  /** He is about, on his feet, and not by a television. */
  const sings = () => boy && !boy.s.gone && !boy.duck && !off.has(boy) && !place.tvs?.some((t, n) => Math.hypot(boy.s.x - t.x, boy.s.z - t.z) < (n ? 6 : 9));
  const far = (r, q) => Math.hypot(r.x - q.x, r.z - q.z) + Math.abs((q.y ?? 0) - r.y) * 0.5;
  return {
    stop() { p.stop(); voice.stop(); }, close() { p.close(); voice.close(); }, get song() { return voice.playing ? voice.time : 0; }, get playing() { return p.playing ? now : null; }, get clip() { return p.clip; },
    /** The arena has changed, or a new match begins. */
    use(people) {
      boy = people?.all.find((l) => l.f.act === 'sing') ?? null; voice.stop(); p.stop(); now = null; off = new Set(); rides = props.filter((r) => /^raksha/.test(r.m) && Math.abs(r.x) < 36 && !(place.tvs?.[0] && Math.hypot(r.x - place.tvs[0].x, r.z - place.tvs[0].z) < 9))
        .map((r, n) => ({ x: r.x, y: r.y, z: r.z, ahead: r.turn, turn: r.turn + Math.PI, clip: SONGS[n % SONGS.length][0], from: SONGS[n % SONGS.length][1] }));
      const home = place.tvs?.[1]; if (home) for (const r of rides) if (Math.hypot(r.x - home.x, r.z - home.z) < 11) off.add(r); // those by the family's house wait for E, so the television can be heard
    },
    /** The raksha, or the boy, right in front of you. */
    facing(me, yaw) { if (boy && !boy.s.gone) { const dx = boy.s.x - me.x, dz = boy.s.z - me.z, d = Math.hypot(dx, dz); if (d < 2.6 && Math.abs(me.y - boy.y) < 1.2 && (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / (d || 1) > 0.82) return boy; } return rides.find((r) => { const dx = r.x - me.x, dz = r.z - me.z, s = Math.sin(r.ahead), c = Math.cos(r.ahead), side = Math.max(0, Math.abs(c * dx - s * dz) - 0.7), long = Math.max(0, Math.abs(s * dx + c * dz) - 1.35); return Math.hypot(side, long) < 1.3 && Math.abs(me.y - r.y) < 1.2 && (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / (Math.hypot(dx, dz) || 1) > 0.45; }) ?? null; },
    plays: (r) => !off.has(r), toggle(r) { if (!off.delete(r)) off.add(r); },
    update(dt, camera, w, h, near, soft) {
      if (!near || !boy || boy.s.gone) voice.stop(); else { const d = Math.hypot(boy.x - camera.position.x, boy.z - camera.position.z); voice.update(dt, camera, w, h, d < 14 ? { ...boy.screen, clip: SUNG.clip, from: SUNG.from } : null, d < 11 && sings(), soft); if (voice.playing && d < 9) soft = true; }
      if (!near || !rides.length) { p.stop(); now = null; return; } const q = { x: camera.position.x, y: camera.position.y - 1.6, z: camera.position.z }; let best = null, d = 9.5; for (const r of rides) { const k = far(r, q); if (!off.has(r) && k < d) { d = k; best = r; } }
      if (best && best !== now && (!now || off.has(now) || far(now, q) > d + 1.5)) now = best; if (!now) return; if (far(now, q) > 24) { p.stop(); now = null; return; }
      p.update(dt, camera, w, h, { x: now.x + Math.sin(now.turn) * 1.294, y: now.y + 1.455, z: now.z + Math.cos(now.turn) * 1.294, turn: now.turn, w: 0.56, h: 0.315, clip: now.clip, from: now.from }, !off.has(now) && far(now, q) < 11, soft);
    },
  };
}
