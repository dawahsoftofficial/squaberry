// The receptionist's voice: turns finished text into a WAV file with OpenAI's Realtime API (OPENAI_API_KEY).
// The ordinary text-to-speech models were switched off in January 2027, so this opens a connection for each
// answer, asks for the text to be read out, and closes it. Nothing is stored here.
import WebSocket from 'ws';

const MODEL = 'gpt-realtime-2.1-mini', VOICE = 'cedar', RATE = 24000, WAIT = 30_000;

function wav(pcm) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

/** @param {string} text @returns {Promise<Buffer>} */
export function speak(text, key = process.env.OPENAI_API_KEY, address = process.env.OPENAI_REALTIME_URL || 'wss://api.openai.com/v1/realtime') {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${address}?model=${MODEL}`, { headers: { Authorization: `Bearer ${key}` } }), pieces = []; let over = false;
    const end = (error, sound) => { if (over) return; over = true; clearTimeout(timer); ws.close(1000); if (error) reject(error); else resolve(sound); };
    const timer = setTimeout(() => { end(new Error('took too long')); ws.terminate(); }, WAIT);
    ws.on('error', (error) => end(error)); ws.on('close', () => end(new Error('the connection closed early')));
    ws.on('open', () => ws.send(JSON.stringify({ type: 'session.update', session: { type: 'realtime', output_modalities: ['audio'], audio: { output: { format: { type: 'audio/pcm', rate: RATE }, voice: VOICE } } } })));
    ws.on('message', (data) => {
      let m; try { m = JSON.parse(data.toString()); } catch { return; }
      if (m.type === 'session.updated') ws.send(JSON.stringify({ type: 'response.create', response: {
        output_modalities: ['audio'],
        instructions: 'Read the supplied text aloud exactly as written, in a warm, calm, natural voice, as a colleague at a reception desk would say it. Don’t answer it, add to it or leave anything out. It may be English, or Urdu written in Roman letters: say Urdu words as an Urdu speaker would.',
        input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text }] }],
      } }));
      else if (m.type === 'response.output_audio.delta') pieces.push(Buffer.from(m.delta, 'base64'));
      else if (m.type === 'response.done') { const status = m.response?.status; end(status === 'completed' && pieces.length ? null : new Error(`response ${status}`), wav(Buffer.concat(pieces))); }
      else if (m.type === 'error') end(new Error(m.error?.code || m.error?.type || 'error'));
    });
  });
}
