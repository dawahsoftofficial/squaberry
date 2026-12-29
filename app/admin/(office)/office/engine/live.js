// The connection to the live service (scripts/office-live.mjs): says who we are with a signed ticket, then
// passes messages both ways. Tries again by itself when the connection drops.

const officeNow = () => fetch('/admin/office/state', { cache: 'no-store' });

/** `onStatus`: 'connecting', 'on', 'off' (trying again), 'elsewhere' (open in another tab) or 'signin'. `ask` fetches a new state with its ticket. */
export function createLive({ url, state, onState, onMessage, onBytes, onStatus, ask = officeNow }) {
  const address = /^wss?:/.test(url) ? url : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${url}`;
  let socket = null, wanted = false, tries = 0, retry = 0, ticketAt = Date.now(), ticket = state.ticket, loading = null, soon = 0;

  /** Rooms, to-dos and a fresh ticket. False when it couldn't be fetched. */
  function refresh() {
    loading ??= (async () => {
      try {
        const response = await ask();
        if (response.status === 401 || response.status === 410) { wanted = false; socket?.close(); onStatus('signin'); return false; }
        if (!response.ok) return false;
        take(await response.json()); return true;
      } catch { return false; } finally { loading = null; }
    })();
    return loading;
  }
  /** A new state, from here or from saving your room. */
  function take(next) { ticket = next.ticket; ticketAt = Date.now(); send({ t: 'renew', ticket }); onState(next); }
  const later = (ms = 400) => { clearTimeout(soon); soon = setTimeout(refresh, ms + Math.random() * 600); };

  async function open() {
    if (!wanted || socket) return;
    clearTimeout(retry); onStatus(tries ? 'off' : 'connecting');
    if (Date.now() - ticketAt > 120_000 && !(await refresh())) return again();
    if (!wanted || socket) return;
    const ws = new WebSocket(address); ws.binaryType = 'arraybuffer'; socket = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', ticket }));
    ws.onmessage = (event) => { if (typeof event.data !== 'string') return onBytes(event.data); const m = JSON.parse(event.data); if (m.t === 'welcome') { tries = 0; onStatus('on'); } onMessage(m); };
    ws.onclose = (event) => {
      if (socket !== ws) return; socket = null; onMessage({ t: 'gone' });
      if (event.code === 4001) { wanted = false; return onStatus('elsewhere'); }
      if (event.code === 4003) ticketAt = 0;
      again();
    };
  }
  function again() { if (!wanted) return; tries++; onStatus('off'); clearTimeout(retry); retry = setTimeout(open, Math.min(20_000, 1000 * 1.7 ** Math.min(tries, 7))); }
  function send(message) { if (socket?.readyState !== 1) return false; socket.send(JSON.stringify(message)); return true; }

  /** A piece of voice. Dropped when the connection is behind, so talk never arrives late. */
  function sendBytes(bytes) { if (socket?.readyState !== 1 || tries || socket.bufferedAmount > 8000) return false; socket.send(bytes); return true; }

  const minute = setInterval(refresh, 60_000);
  return {
    send, sendBytes, take, refresh, later,
    get on() { return socket?.readyState === 1 && tries === 0; },
    /** Bytes still waiting to go out: a slow connection. */
    get clog() { return socket?.bufferedAmount ?? 0; },
    connect() { wanted = true; tries = 0; void open(); },
    stop() { wanted = false; clearInterval(minute); clearTimeout(retry); clearTimeout(soon); const ws = socket; socket = null; ws?.close(); },
  };
}
