// The little map at the top right: the floor plan with a dot for everyone, and a list of who's online and where.
// It reads the positions the page already has, five times a second.
import { ARENA, BUILDING, HALL, MEETING, ROOMS, TOPS } from '@/lib/office-live/layout.mjs';
import { clamp, el, narrow } from './dom.js';

const X0 = -16, X1 = 42.5, Z0 = -10.5, Z1 = 17, KEEP = 'sq-office-map', NS = 'http://www.w3.org/2000/svg';
const svg = (tag, props, ...kids) => { const node = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) node.setAttribute(k, v); node.append(...kids); return node; };

/** `where(person)` says where someone is, `open(id)` starts a chat. */
export function createMap({ $, S, root, listen, short, where, open }) {
  const color = (n) => TOPS[n.look?.top]?.hex ?? '#b3a8ff';
  const box = $('map'), toggle = $('map-toggle'), list = $('map-list'), dots = new Map(); let key = '';
  let shut = narrow(); try { const kept = localStorage.getItem(KEEP); if (kept) shut = kept === 'shut'; } catch { /* storage can be off */ }

  const spot = (space, cls, label, y = 0) => svg('g', { class: cls }, svg('rect', { x: space.x0, y: space.z0, width: space.x1 - space.x0, height: space.z1 - space.z0, rx: 0.9 }), ...(label ? [svg('text', { x: (space.x0 + space.x1) / 2, y: (space.z0 + space.z1) / 2 + 0.8 + y }, label)] : []));
  const layer = svg('g', {}), drawing = svg('svg', { viewBox: `${X0} ${Z0} ${X1 - X0} ${Z1 - Z0}`, 'aria-hidden': 'true' },
    svg('path', { class: 'path', d: `M${HALL.x} ${BUILDING.z1}V12.4H23.5V8.6` }), spot(BUILDING, 'floor'),
    ...ROOMS.map((r) => { const g = spot(r, 'room'); g.style.setProperty('--c', r.accent); g.dataset.room = r.id; return g; }), spot(MEETING, 'room', 'Meeting'), spot(ARENA, 'yard', 'Laser Yard'), layer);
  $('map-plan').replaceChildren(drawing);

  function dot(n, mine) {
    const letter = svg('text', { y: 0.95 }), name = svg('title', {}), g = svg('g', { class: mine ? 'dot is-me' : 'dot' }, name, ...(mine ? [svg('path', { class: 'nose', d: 'M-1.4 1L0 3.5L1.4 1Z' })] : []), svg('circle', { r: 2.15 }), letter);
    if (!mine) g.addEventListener('click', () => open(n.id)); layer.append(g); return { g, letter, name, nose: g.querySelector('.nose') };
  }
  function draw() {
    if (S.mode !== 'office' || S.list || document.hidden) return;
    const others = [...S.others.values()].sort((a, b) => a.name.localeCompare(b.name)), me = { id: S.me.id, name: S.me.name, room: S.me.room, x: S.spot.x, z: S.spot.z };
    for (const [id, d] of dots) if (id !== me.id && !S.others.has(id)) { d.g.remove(); dots.delete(id); }
    for (const n of shut ? [] : [...others, me]) {
      const mine = n === me; let d = dots.get(n.id); if (!d) dots.set(n.id, d = dot(n, mine));
      d.g.style.transform = `translate(${clamp(n.x, X0 + 2, X1 - 2).toFixed(2)}px,${clamp(n.z, Z0 + 2, Z1 - 2).toFixed(2)}px)`; d.g.style.setProperty('--c', mine ? '#fffffd' : color(n)); if (d.nose) d.nose.setAttribute('transform', `rotate(${(-S.spot.r * 57.3).toFixed(0)})`);
      const first = short(n.name); d.letter.textContent = mine ? '' : first[0].toUpperCase(); d.name.textContent = mine ? 'You' : first;
    }
    const rows = [{ id: me.id, name: 'You', at: where({ ...me, space: S.here }), c: '#fffffd' }, ...others.map((n) => ({ id: n.id, name: short(n.name), at: where(n), c: color(n) }))], now = JSON.stringify([rows, S.link, shut]); if (now === key) return; key = now;
    $('map-count').textContent = S.link === 'on' ? `${rows.length} online` : 'Offline';
    const had = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    list.replaceChildren(...rows.map((r) => { const kids = [el('i', { style: `--c:${r.c}`, 'aria-hidden': 'true' }, r.id === me.id ? '' : r.name[0].toUpperCase()), el('b', {}, r.name), el('small', {}, r.at)]; return el('li', {}, r.id === me.id ? el('p', {}, ...kids) : el('button', { type: 'button', 'data-id': r.id, title: `Chat with ${r.name}`, onclick: () => open(r.id) }, ...kids)); }));
    if (had) list.querySelector(`[data-id="${had}"]`)?.focus();
  }
  function fold(next) { shut = next; box.classList.toggle('is-shut', shut); toggle.setAttribute('aria-expanded', String(!shut)); toggle.title = shut ? 'Show the map' : 'Hide the map'; draw(); }
  listen(toggle, 'click', () => { fold(!shut); try { localStorage.setItem(KEEP, shut ? 'shut' : 'open'); } catch { /* storage can be off */ } });
  // The other boxes on the right sit under the map, however tall it is.
  const size = new ResizeObserver(() => root.style.setProperty('--under', box.offsetHeight ? `${box.offsetHeight + 12}px` : '0px')); size.observe(box);
  const timer = setInterval(draw, 200); fold(shut);
  return { draw, stop() { clearInterval(timer); size.disconnect(); } };
}
