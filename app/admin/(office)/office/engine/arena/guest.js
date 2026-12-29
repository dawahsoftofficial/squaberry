// Office Arena for someone outside the team, from a share link (/play/<token>): the game and voice, without the
// office around them.
import { createLive } from '../live.js';
import { createVoice } from '../voice.js';
import { createArena } from './main.js';
import { sound } from './sound.js';

/** `ask()` fetches a fresh ticket, `leave(why)` goes back to the first page. Returns `{ ready, stop }`. */
export function startGuest({ url, me, ticket, ask, leave }) {
  const stopping = new AbortController(), { signal } = stopping, root = document.createElement('div'); root.hidden = true; document.body.append(root);
  let status = { phase: 'idle', left: 0, ids: [], max: 8 }; const names = new Map([[me.id, me.name]]), listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] ?? '');
  const named = (ids) => listed(ids.map((id) => names.get(id) ?? 'Someone'));
  const live = createLive({ url, state: { ticket }, ask, onState() {}, onBytes: (b) => voice.receive(b), onMessage: heard, onStatus: (s) => { if (s === 'signin') leave('This link isn’t open any more. Ask for a new one.'); if (s === 'elsewhere') leave('The game is open in another tab.'); } });
  const voice = createVoice({ root, live, me: () => me.id, named, say() {}, inArena: () => true, near: () => false, loud: () => sound.on, onTalk() {}, ear: { hear() {}, done() {} }, also: () => '' });
  const arena = createArena({ send: (m) => live.send(m), clog: () => live.clog, me: () => me.id, short: (n) => n, named, mic: () => voice.toggle(), leave: () => leave(''), quiet: false });
  function setStatus(next) { status = next; next.ids.forEach((id, i) => names.set(id, next.names[i])); arena.status(next); }
  function heard(m) {
    if (m.t === 'welcome') { setStatus(m.arena); voice.tell(); arena.back(); } else if (m.t === 'games') setStatus(m.arena); else if (m.t === 'heard') voice.heard(m.ids);
    else if (m.t === 'gone') { voice.gone(); arena.gone(); } else if (m.t.startsWith('arena')) arena.message(m);
  }
  const typing = (e) => e.target.matches?.('input:not([type=range],[type=radio],[type=checkbox]),textarea');
  window.addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && !typing(e)) voice.press(); }, { signal }); window.addEventListener('keyup', (e) => { if (e.code === 'KeyV') voice.release(); }, { signal }); window.addEventListener('blur', () => voice.letGo(), { signal });
  live.connect(); arena.open(); voice.place(arena.host);
  return { ready: arena.ready, stop() { stopping.abort(); voice.stop(); arena.stop(); live.stop(); root.remove(); } };
}
