// Talking in the office. Your voice goes as small Opus packets over the live connection, and the live service
// passes them to the people who may hear you (lib/office-live/voice.mjs), each with how loud it should be.
// Nothing is recorded or stored. The microphone is only open while you talk, and up to a minute after holding V.
import { el } from './dom.js';

const TAP = 300, WARM = 60_000, LEAD = 0.1, BEHIND = 0.4, QUIET = 0.004, TAIL = 15; // ms, ms, seconds, seconds, loudness, pieces of 40 ms
const canHear = () => typeof AudioDecoder === 'function' && typeof AudioContext === 'function';
const canTalk = () => typeof AudioEncoder === 'function' && typeof AudioWorkletNode === 'function' && Boolean(navigator.mediaDevices?.getUserMedia);

/**
 * `live` is the connection, `me()` your id, `named(ids)` people in words, `inArena()` whether Office Arena is open,
 * `ear` hears what your microphone does (the reception desk), and `also()` names someone who hears you besides people,
 * `near()` whether you're somewhere only people close by hear you, `loud()` whether sound is on,
 * `onTalk(id, talking)` when someone starts or stops.
 */
export function createVoice({ root, live, me, named, say, inArena, near, loud, onTalk, ear, also }) {
  /** The Arena covers the office's messages, so there they show in the voice line. */
  let note = '', noting = 0;
  function tellYou(text) { if (!inArena()) return say(text); note = text; clearTimeout(noting); noting = setTimeout(() => { note = ''; draw(); }, 5000); draw(); }
  const mine = el('span', { role: 'status' }), theirs = el('span', { 'aria-hidden': 'true' }), pill = el('p', { class: 'of-voice', hidden: true }, mine, theirs); root.append(pill);
  let wanted = false, pinned = false, held = 0, mic = null, opening = null, warm = 0, heard = [], hinted = false, stopped = false;

  // ---------- Hearing ----------
  let out = null; const speakers = new Map();
  function speaker(id) {
    let s = speakers.get(id); if (s) return s;
    const gain = out.createGain(); gain.connect(out.destination); s = { gain, next: 0, last: 0, at: 0, talking: false };
    s.decoder = new AudioDecoder({ output: (data) => playPiece(s, data), error: () => forget(id) });
    s.decoder.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 1 }); speakers.set(id, s); return s;
  }
  function playPiece(s, data) {
    const sound = out.createBuffer(1, data.numberOfFrames, data.sampleRate), samples = new Float32Array(data.numberOfFrames);
    data.copyTo(samples, { planeIndex: 0, format: 'f32-planar' }); data.close(); sound.copyToChannel(samples, 0);
    const now = out.currentTime; if (s.next < now) s.next = now + LEAD; // starting, or ran dry: a little in hand, for an uneven connection
    if (s.next > now + BEHIND) return; // too much waiting: catch up
    const source = out.createBufferSource(); source.buffer = sound; source.connect(s.gain); source.start(s.next); s.next += sound.duration;
  }
  function forget(id) { const s = speakers.get(id); if (!s) return; speakers.delete(id); if (s.decoder.state !== 'closed') s.decoder.close(); s.gain.disconnect(); if (s.talking) { onTalk(id, false); draw(); } }
  /** Someone's voice: who (4 bytes), how loud (1 byte), then the packet. */
  function receive(bytes) {
    if (stopped || !loud() || !canHear() || bytes.byteLength < 7) return; const head = new DataView(bytes), id = head.getInt32(0);
    out ??= new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }); if (out.state === 'suspended') void out.resume();
    const s = speaker(id); s.last = performance.now(); s.gain.gain.setTargetAtTime(head.getUint8(4) / 255, out.currentTime, 0.05);
    s.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: s.at, data: new Uint8Array(bytes, 5) })); s.at += 40_000;
    if (!s.talking) { s.talking = true; onTalk(id, true); draw(); }
  }
  let mineLast = 0, mineOn = false;
  const beat = setInterval(() => {
    const now = performance.now(); let changed = false;
    for (const [id, s] of speakers) if (s.talking && now - s.last > 600) { s.talking = false; onTalk(id, false); changed = true; }
    if (mineOn !== (now - mineLast < 600)) { mineOn = !mineOn; onTalk(me(), mineOn); } if (changed || wanted) draw(); // the words also depend on where you are
  }, 150);

  // ---------- The microphone ----------
  async function openMic() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const m = { stream, before: [], quiet: 0, at: 0 };
    try {
      if (stopped) throw new Error('stopped');
      m.ctx = new AudioContext({ latencyHint: 'interactive' }); await m.ctx.audioWorklet.addModule('/office-voice/mic.js'); if (m.ctx.state === 'suspended') await m.ctx.resume();
      m.encoder = new AudioEncoder({ output: (chunk) => { const packet = new Uint8Array(chunk.byteLength); chunk.copyTo(packet); if (live.sendBytes(packet)) mineLast = performance.now(); }, error: () => { closeMic(); off(); tellYou('The microphone stopped. Try again.'); } });
      m.encoder.configure({ codec: 'opus', sampleRate: m.ctx.sampleRate, numberOfChannels: 1, bitrate: 28_000, opus: { application: 'voip', signal: 'voice', frameDuration: 40_000 } });
      m.node = new AudioWorkletNode(m.ctx, 'office-mic'); m.node.port.onmessage = (e) => piece(m, e.data);
      m.ctx.createMediaStreamSource(stream).connect(m.node).connect(m.ctx.destination); // it plays nothing, but only runs when connected
      stream.getAudioTracks()[0].onended = () => { if (mic !== m) return; closeMic(); off(); tellYou('The microphone was disconnected.'); };
      return m;
    } catch (error) { for (const track of stream.getTracks()) track.stop(); void m.ctx?.close(); throw error; }
  }
  function closeMic() { const m = mic; mic = null; clearTimeout(warm); if (!m) return; setTimeout(() => { for (const track of m.stream.getTracks()) track.stop(); }, stopped ? 0 : 400); m.node.port.onmessage = null; if (m.encoder.state !== 'closed') m.encoder.close(); void m.ctx.close(); }
  /** With the mic left on, silence isn't sent. The moment before you speak is kept, so first words aren't cut. */
  function piece(m, samples) {
    if (!wanted || mic !== m) return;
    ear.hear(m.stream, samples, !pinned);
    if (pinned) {
      let sum = 0; for (const v of samples) sum += v * v; m.quiet = Math.sqrt(sum / samples.length) > QUIET ? 0 : m.quiet + 1;
      if (m.quiet > TAIL) { m.before.push(samples); if (m.before.length > 4) m.before.shift(); return; }
    }
    for (const s of [...m.before.splice(0), samples]) { const data = new AudioData({ format: 'f32-planar', sampleRate: m.ctx.sampleRate, numberOfFrames: s.length, numberOfChannels: 1, timestamp: m.at, data: s }); m.at += 40_000; m.encoder.encode(data); data.close(); }
  }
  const allowed = async () => { try { return (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; } catch { return Boolean(mic); } };
  const trouble = (error) => (error.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it from the icon beside the page’s address, then try again.' : error.name === 'NotFoundError' ? 'No microphone found.' : error.name === 'NotReadableError' ? 'The microphone is busy in another app.' : 'The microphone couldn’t start. Try again.');

  async function start() {
    wanted = true; clearTimeout(warm); draw(); const asks = !mic && !(await allowed());
    // The browser's question needs the mouse, which the games and first person hold
    if (asks) { if (document.pointerLockElement) document.exitPointerLock(); if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}); }
    try { opening ??= mic ? null : openMic().finally(() => { opening = null; }); if (opening) mic = await opening; } catch (error) { off(); if (!stopped) tellYou(trouble(error)); return; }
    if (stopped) return closeMic();
    if (asks && !pinned) { off(); return tellYou('Microphone ready. Hold V to talk, or tap V to leave it on.'); }
    if (!wanted) return cool();
    for (const track of mic.stream.getTracks()) track.enabled = true; mic.quiet = pinned ? TAIL + 1 : 0; tell(); draw(); hint();
    if (!loud()) tellYou('Sound is off, so you won’t hear replies.');
  }
  /** After holding V the microphone stays ready for a minute, but sends nothing. */
  function cool() { if (!mic) return; const m = mic; setTimeout(() => { if (!wanted) for (const track of m.stream.getTracks()) track.enabled = false; }, 200); mic.before = []; clearTimeout(warm); warm = setTimeout(closeMic, WARM); }
  function off(close = false) { const was = wanted; if (was) ear.done(); wanted = pinned = false; held = 0; heard = []; if (close) closeMic(); else cool(); if (was) tell(); draw(); }
  /** Said once, and only when the microphone really is on. */
  function hint() { if (!pinned || !mic || hinted) return; hinted = true; tellYou('Your mic stays on. Press V or the mic button to turn it off.'); }
  function pin() { pinned = true; hint(); draw(); }
  const able = () => { if (canTalk() && canHear()) return true; tellYou('Voice doesn’t work in this browser. Use Chrome or Edge.'); return false; };

  // ---------- What the others need to know, and what you see ----------
  function tell() { live.send({ t: 'voice', ears: loud() && canHear(), mic: wanted && Boolean(mic), arena: inArena() }); }
  const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  function draw() {
    for (const b of document.querySelectorAll('.office [data-act=mic], .arena [data-act=mic]')) b.setAttribute('aria-pressed', String(wanted));
    const talking = [...speakers].filter(([, s]) => s.talking).map(([id]) => id);
    put(mine, note ? note : !wanted ? '' : !mic ? 'Starting the microphone…' : !live.on ? 'Not connected, so nobody can hear you' : heard.length || also() ? `${named(heard, also())} can hear you` : near() ? 'Nobody is close enough to hear you' : 'Nobody else is here to hear you');
    put(theirs, talking.length ? `${named(talking)} ${talking.length > 1 ? 'are' : 'is'} talking` : ''); pill.classList.toggle('is-on', wanted); pill.hidden = !mine.textContent && !theirs.textContent;
  }
  return {
    receive, tell, forget, draw, get on() { return wanted; },
    /** V goes down and up: hold to talk, a quick tap leaves the mic on, the next press turns it off. */
    press() { if (held) return; if (pinned) return off(true); if (!able()) return; held = performance.now(); void start(); },
    release() { if (!held) return; const tap = performance.now() - held < TAP; held = 0; if (!wanted) return; if (tap) pin(); else setTimeout(() => { if (wanted && !held && !pinned) off(); }, 200); }, // the end of the last word
    /** The mic button: on or off. */
    toggle() { if (wanted) return off(true); if (!able()) return; pinned = true; void start(); },
    letGo() { if (held) off(); },
    quiet() { if (wanted || mic) off(true); },
    heard(ids) { heard = wanted ? ids : []; draw(); },
    /** The line that says who hears you sits on whichever page is open. */
    place(host) { host.append(pill); tell(); draw(); },
    gone() { for (const id of [...speakers.keys()]) forget(id); heard = []; draw(); },
    stop() { stopped = true; wanted = false; clearTimeout(noting); clearInterval(beat); closeMic(); for (const id of [...speakers.keys()]) forget(id); void out?.close(); pill.remove(); },
  };
}
