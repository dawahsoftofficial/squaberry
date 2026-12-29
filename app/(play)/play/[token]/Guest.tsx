'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Logo from '@/components/Logo';

type Entry = { me: { id: number; name: string }; pass: string; ticket: string };
const read = (key: string) => { try { return sessionStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => { try { if (value) sessionStorage.setItem(key, value); else sessionStorage.removeItem(key); } catch { /* storage can be off */ } };

/** Name and password, then the game over the whole window. */
export default function Guest({ token, live, open }: { token: string; live: string; open: boolean }) {
  const key = `sq-arena-pass-${token}`;
  const [closed, setClosed] = useState(!open), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [ready, setReady] = useState(false);
  const game = useRef<{ stop: () => void } | null>(null), alive = useRef(true);
  const enter = useCallback((body: object) => fetch(`/play/${encodeURIComponent(token)}/enter`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), [token]);

  const join = useCallback(async (body: object, quiet = false) => {
    setBusy(true); setProblem('');
    try {
      const response = await enter(body), answer = (await response.json()) as Entry & { error?: string };
      if (!response.ok) { write(key, null); if (response.status === 410) setClosed(true); if (!quiet) setProblem(answer.error ?? 'That didn’t work. Try again.'); return; }
      write(key, answer.pass);
      const { startGuest } = await import('@/app/admin/(office)/office/engine/arena/guest.js'); if (!alive.current) return;
      const started = startGuest({ url: live, me: answer.me, ticket: answer.ticket, ask: () => enter({ pass: answer.pass }), leave: why => { game.current?.stop(); game.current = null; setBusy(false); setProblem(why); } });
      game.current = started;
      await started.ready.catch(() => { started.stop(); game.current = null; setProblem('The game couldn’t load. It needs a recent browser with 3D graphics.'); });
    } catch { if (!quiet) setProblem('No connection. Try again in a moment.'); } finally { if (alive.current) setBusy(false); }
  }, [enter, key, live]);

  // After a reload, straight back in.
  useEffect(() => { alive.current = true; setReady(true); const pass = read(key); if (pass && open) void join({ pass }, true); return () => { alive.current = false; game.current?.stop(); game.current = null; }; }, [join, key, open]);

  return (
    <main id="main" className="play">
      {closed ? (
        <div className="card"><Logo local className="logo" /><h1>This link isn’t open</h1><p>It may have run out or been replaced. Ask the person who sent it for a new one.</p></div>
      ) : (
        <form className="card" method="post" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); void join({ name: form.get('name'), password: form.get('password') }); }}>
          <Logo local className="logo" /><h1>Office Arena</h1><p>You’ve been invited to a match. Best on a computer with a mouse; phones work too.</p>
          <label>Your name<input name="name" maxLength={20} required autoComplete="nickname" /></label>
          <label>Password<input name="password" maxLength={60} required autoComplete="off" autoCapitalize="off" spellCheck={false} /></label>
          <p className="wrong" role="alert">{problem}</p>
          <button disabled={busy || !ready}>{busy ? 'Opening…' : 'Join'}</button>
          <small>The other players see your name and hear you when you hold V. Nothing is saved.</small>
        </form>
      )}
    </main>
  );
}
