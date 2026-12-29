// The reception desk: Zayd hears whoever is standing there, through the same microphone as everyone else, and
// the panel on the right shows the conversation, to read, copy from or type in. What's said is sent to
// /admin/office/reception (lib/reception.ts); the answers come back through the live service, to everyone at
// the desk. The panel opens by itself as you walk up.
import { el, narrow } from './dom.js';

export const NAME = 'Zayd';
const ENDPOINT = '/admin/office/reception', formats = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];
const PIECE = 40, SPEECH = 0.012, PAUSE = 1300, LONGEST = 120_000, SPARE = 20_000; // ms a piece, loudness, ms, ms, ms

/** Answers come as short Markdown. Built element by element, never as HTML. */
function rich(text, copy) {
  const out = [], inline = (line) => line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean).map((bit) => (bit.length > 2 && bit[0] === '`' && bit.at(-1) === '`' ? el('code', {}, bit.slice(1, -1)) : bit.length > 4 && bit.startsWith('**') && bit.endsWith('**') ? el('b', {}, bit.slice(2, -2)) : bit));
  text.split(/^```/m).forEach((part, index) => {
    if (index % 2) { const code = part.replace(/^[^\n]*\n?/, '').trimEnd(); if (code) out.push(el('div', { class: 'code' }, el('button', { type: 'button', onclick: (e) => copy(code, e.currentTarget) }, 'Copy'), el('pre', { tabindex: '0' }, code))); return; }
    let list = null;
    for (const raw of part.split('\n')) {
      const line = raw.trim(); if (!line) { list = null; continue; }
      const item = /^(?:[-*]|\d+[.)])\s+(.*)/.exec(line);
      if (item) { if (!list) out.push(list = el('ul')); list.append(el('li', {}, ...inline(item[1]))); continue; }
      list = null; const head = /^#+\s+(.*)/.exec(line); out.push(head ? el('p', { class: 'head' }, ...inline(head[1])) : el('p', {}, ...inline(line)));
    }
  });
  return out;
}

/**
 * `near()` whether you're at the desk, `loud()` whether sound is on, `talk()` turns the microphone on or off,
 * `micOn()` whether it is, `onSpeak(on)` when Zayd starts or stops speaking, `toggled(open)` for the panel.
 */
export function createReception({ $, S, listen, short, say, pop, near, loud, micOn, talk, onSpeak, bubble, toggled }) {
  const box = $('desk'), log = $('desk-log'), input = $('desk-text'), status = $('desk-sub');
  let open = false, here = false, dismissed = false, doing = '', hearing = 0, player = null, wanted = null, stopped = false;
  const copy = async (text, button) => { try { await navigator.clipboard.writeText(text); const was = button.textContent; button.textContent = 'Copied'; setTimeout(() => { button.textContent = was; }, 1500); } catch { say('That couldn’t be copied. Select it and press Ctrl+C.'); } };

  function draw() {
    if (!open) return; const touch = $('desk').closest('.office').classList.contains('is-touch');
    status.textContent = player ? 'Speaking…' : doing || (hearing ? 'One moment…' : rec?.spoke > 4 ? 'Listening…' : micOn() ? 'Your mic is on, just talk' : touch ? 'Tap Talk, or type' : 'Hold V to talk, or type');
    $('desk-stop').hidden = !player; $('desk-talk').setAttribute('aria-pressed', String(micOn()));
  }
  function show(focus = false) { if (!open) { open = true; box.hidden = false; toggled(true); } draw(); log.scrollTop = log.scrollHeight; if (focus) input.focus({ preventScroll: true }); }
  function close() { if (!open) return; if (box.contains(document.activeElement)) document.activeElement.blur(); open = false; box.hidden = true; toggled(false); }
  /** Walking up opens the panel (on phones it waits to be asked, so it doesn't cover the floor); walking off closes it. */
  function look() { const now = near(); if (now !== here) { here = now; if (!here) { dismissed = false; ear.drop(); hush(); close(); } else if (!narrow() && !dismissed) show(); } draw(); }
  const put = (...nodes) => { $('desk-hello').hidden = true; log.append(...nodes); while (log.children.length > 120) log.firstChild.remove(); log.scrollTop = log.scrollHeight; };

  // ---------- Speaking ----------
  function hush() { wanted = null; if (!player) return; player.pause(); player = null; onSpeak(false); draw(); }
  function play(id) {
    if (wanted !== id || !loud() || S.mode === 'arena') return; hush();
    const sound = player = new Audio(`${ENDPOINT}/voice/${id}`), over = () => { if (player === sound) hush(); };
    sound.onended = over; sound.onerror = over; onSpeak(true); draw(); sound.play().catch(over);
  }

  // ---------- Listening: the same microphone stream, cut into what was said ----------
  let rec = null;
  function finish(keep) {
    const r = rec; rec = null; if (!r) return; r.keep = keep && r.spoke > 4;
    if (r.keep) setTimeout(() => { if (r.media.state === 'recording') r.media.stop(); }, 150); else if (r.media.state === 'recording') r.media.stop(); draw();
  }
  const ear = {
    /** Called for every 40 ms while your microphone is open. `held`: you're holding V rather than leaving it on. */
    hear(stream, samples, held) {
      if (stopped || !here || S.mode !== 'office' || typeof MediaRecorder === 'undefined') return finish(false);
      if (player) { if (held) hush(); else return finish(false); } // holding V interrupts; an open mic would only hear Zayd
      if (!rec) {
        const media = new MediaRecorder(stream, { mimeType: formats.find((type) => MediaRecorder.isTypeSupported(type)), audioBitsPerSecond: 32_000 }), chunks = [], mine = rec = { media, spoke: 0, quiet: 0, length: 0, keep: false };
        media.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); }; media.onstop = () => { if (mine.keep) void send({ audio: new Blob(chunks, { type: media.mimeType }) }); }; media.start();
      }
      let sum = 0; for (const v of samples) sum += v * v; const loudness = Math.sqrt(sum / samples.length); rec.length += PIECE;
      if (loudness > SPEECH) { rec.spoke++; rec.quiet = 0; if (rec.spoke === 5) draw(); } else rec.quiet += PIECE;
      if (rec.length > LONGEST || (!held && rec.spoke > 4 && rec.quiet > PAUSE)) finish(true); else if (!held && rec.spoke <= 4 && rec.length > SPARE) finish(false);
    },
    /** The microphone went off: that's the end of what you were saying. */
    done() { finish(true); },
    drop() { finish(false); },
  };

  async function send({ audio, text }) {
    const form = new FormData(); if (audio) form.set('audio', audio, 'said'); else form.set('text', text);
    hearing++; draw();
    try {
      const response = await fetch(ENDPOINT, { method: 'POST', body: form }), reply = await response.json().catch(() => ({}));
      if (stopped) return false; if (!response.ok) { trouble(reply.error || `${NAME} couldn’t hear that. Try again.`); return false; } return true;
    } catch { if (!stopped) trouble('That couldn’t be sent. Check your connection.'); return false; } finally { hearing--; if (!stopped) draw(); }
  }
  function trouble(text) { doing = ''; if (open) put(el('p', { class: 'note', role: 'alert' }, text)); else say(text); draw(); }

  listen($('desk-form'), 'submit', async (e) => { e.preventDefault(); const text = input.value.trim(); if (!text) return; input.value = ''; hush(); if (!(await send({ text })) && !input.value) input.value = text; });
  listen($('desk-close'), 'click', () => { dismissed = true; close(); });
  listen($('desk-talk'), 'click', () => talk()); listen($('desk-stop'), 'click', hush);
  listen(box, 'keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); dismissed = true; close(); } });
  return {
    ear, show, close, look, draw, hush, get open() { return open; }, get here() { return here; },
    got(m) {
      if (m.k === 'said') { doing = 'Thinking…'; put(el('div', { class: m.by === S.me.id ? 'msg mine' : 'msg' }, m.by === S.me.id ? null : el('small', {}, short(m.name)), m.text)); }
      if (m.k === 'busy') { doing = m.text; if (m.text !== 'Thinking…') bubble(m.text); }
      if (m.k === 'idle') doing = '';
      if (m.k === 'trouble') trouble(m.text);
      if (m.k === 'answer') {
        doing = ''; wanted = m.voice ? m.id : null; const all = [m.say, m.text].filter(Boolean).join('\n\n');
        put(el('div', { class: 'msg theirs' }, el('small', {}, NAME), m.say ? el('p', {}, m.say) : null, ...rich(m.text, copy), m.text ? el('button', { type: 'button', class: 'copy', onclick: (e) => copy(all, e.currentTarget) }, 'Copy answer') : null));
        if (m.say) bubble(m.say); if (!m.voice || !loud()) pop(); if (!open && !narrow()) say(`${NAME} has answered. Walk back to the desk to read it.`);
      }
      if (m.k === 'voice') play(m.id); if (m.k === 'mute' && wanted === m.id) { wanted = null; pop(); }
      draw();
    },
    stop() { stopped = true; finish(false); hush(); },
  };
}
