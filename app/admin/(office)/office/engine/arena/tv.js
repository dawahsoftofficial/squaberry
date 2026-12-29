// The television in the bazaar's tea place. It plays two clips through YouTube's own player, in a frame that lies
// under the game's picture: the screen in the 3D world is a hole you see it through, so people and walls in front
// still hide it. The player is only fetched when somebody comes near, and stops when they leave. The security policy
// (next.config.ts) allows frames from this one address for it.
import * as THREE from 'three';
import { place } from '@/lib/office-live/arena/map.mjs';
import { sound } from './sound.js';

const CLIPS = ['G2Fix71Pisg', 'JLhRZx1omVs'], FROM = 'https://www.youtube-nocookie.com', W = 640, H = 480;
const NEAR = 24, FAR = 32, HEARD = 17;

export function createTv(stage, scene) {
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0, opacity: 0, transparent: true, blending: THREE.NoBlending, fog: false, toneMapped: false })); hole.visible = false; scene.add(hole);
  const screen = new THREE.Matrix4(), page = new THREE.Matrix4(), m = new THREE.Matrix4(), v = new THREE.Vector3(), out = new THREE.Vector3(); let box = null, frame = null, on = false, loud = -1, beat = 0, up = false;
  const tell = (func, args = []) => frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), FROM);
  const heard = (e) => { if (!frame || e.source !== frame.contentWindow || e.origin !== FROM) return; try { const d = JSON.parse(e.data); if (d.event === 'onReady' || d.event === 'initialDelivery' || d.info?.playerState === 1) up = true; } catch { /* not for us */ } };
  addEventListener('message', heard);
  const start = () => {
    box = document.createElement('div'); box.className = 'tv'; frame = document.createElement('iframe'); frame.title = 'Television'; frame.tabIndex = -1; frame.setAttribute('aria-hidden', 'true'); frame.allow = 'autoplay; encrypted-media'; frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = `${FROM}/embed/${CLIPS[0]}?${new URLSearchParams({ autoplay: 1, controls: 0, loop: 1, playlist: CLIPS.join(','), playsinline: 1, rel: 0, disablekb: 1, fs: 0, iv_load_policy: 3, enablejsapi: 1, origin: location.origin })}`;
    frame.addEventListener('load', () => frame?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), FROM)); box.append(frame); stage.prepend(box); on = true; loud = -1; up = false;
  };
  const stop = () => { box?.remove(); box = frame = null; on = up = false; hole.visible = false; };
  return {
    stop, get playing() { return on && up; },
    close() { stop(); removeEventListener('message', heard); hole.removeFromParent(); hole.geometry.dispose(); hole.material.dispose(); },
    /** After the camera has moved for this frame. `near`: somebody is in a match and could see it. */
    update(dt, camera, w, h, near) {
      const t = place.tv; if (!t || !near || !sound.voices) { if (box) stop(); return; }
      const d = Math.hypot(t.x - camera.position.x, t.z - camera.position.z, t.y - camera.position.y); if (!box && d < NEAR) start(); if (!box) return; if (d > FAR && on) { on = false; tell('pauseVideo'); } else if (d < NEAR && !on) { on = true; tell('playVideo'); }
      const turn = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 }[t.side]; hole.position.set(t.x, t.y, t.z); hole.rotation.y = turn; hole.scale.set(t.w, t.h, 1); hole.updateMatrixWorld(); hole.visible = up; out.set(Math.sin(turn), 0, Math.cos(turn)); v.copy(camera.position).sub(hole.position); const front = v.dot(out) > 0.05; v.copy(hole.position).applyMatrix4(camera.matrixWorldInverse); const seen = up && on && front && v.z < 0.6;
      if (seen) { // Page pixels to the screen's corners, the way the camera sees them.
        page.set(1 / W, 0, 0, -0.5, 0, -1 / H, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 1); screen.set(w / 2, 0, 0, w / 2, 0, -h / 2, 0, h / 2, 0, 0, 0, 0, 0, 0, 0, 1); m.copy(screen).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(hole.matrixWorld).multiply(page); const e = m.elements; e[2] = e[6] = e[14] = 0; e[10] = 1; const k = 1 / (Math.abs(e[15]) > 1e-6 ? e[15] : 1e-6); box.style.transform = `matrix3d(${e.map((n) => +(n * k).toPrecision(9)).join(',')})`;
        box.style.visibility = e[15] > 0 ? 'visible' : 'hidden';
      } else box.style.visibility = 'hidden';
      if ((beat -= dt) > 0) return; beat = 0.2; const want = sound.on && sound.voices && on ? Math.round(Math.min(100, 85 * Math.max(0, 1.1 - d / HEARD) ** 1.6 * sound.level('voices') ** 1.5 * 1.3)) : 0; if (want !== loud) { if (loud <= 0 && want) tell('unMute'); if (!want) tell('mute'); tell('setVolume', [want]); loud = want; }
    },
  };
}
