// What Office Arena keeps for the team: your look, everyone's all-time scores and the link for guests
// (app/admin/(office)/office/arena/route.ts). Guests don't get any of this.

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Hands a finished match to the site for the all-time scores. Everyone still there sends it, and it counts once. */
export async function keepResult(note) {
  if (!note) return; await wait(Math.random() * 1500);
  for (let n = 0; n < 3; n++) { try { const r = await fetch('/api/arena/result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note }) }); if (r.status < 500) return; } catch { /* try again */ } await wait(3000); }
}

/** `closed()` runs when one of these boxes shuts, so the menu can come back. */
export function createTeam({ $, show, put, esc, listen, short, me, closed }) {
  let state = null, undone = '';
  async function ask(body) {
    try {
      const response = await fetch('/admin/office/arena', body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' }), answer = await response.json();
      if (!response.ok) return answer.error ?? 'That didn’t work. Try again.'; state = answer; return '';
    } catch { return 'No connection. Try again in a moment.'; }
  }
  const ready = ask().then(() => state);

  function drawScores(text = '') {
    const rows = state?.scores ?? []; put($('best-sub'), text || (rows.length ? 'Every match counts, bots included.' : 'No scores yet. Play a match to start them.')); show($('best-rows').parentNode, rows.length > 0);
    $('best-rows').innerHTML = rows.map((r) => `<tr class="${r.id === me() ? 'me' : ''}"><td>${esc(short(r.name))}</td><td>${r.kills}</td><td>${r.deaths}</td><td>${r.wins}</td><td>${r.best}</td></tr>`).join('');
    const undo = undone && state?.undo; show($('reset'), Boolean(state?.admin && (rows.length || undo))); put($('reset'), undo ? 'Undo the reset' : 'Reset all scores');
  }
  function drawInvite(text = '') {
    const s = state?.share; show($('invite-open'), Boolean(s)); show($('invite-new'), !s); show($('invite-stop'), Boolean(s)); put($('invite-go'), s ? 'Copy link and password' : 'Make the link');
    if (s) { put($('invite-link'), link()); put($('invite-word'), s.password); } put($('invite-note'), text || (s ? `Works until ${new Date(s.until).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}.` : 'At least 4 characters. The link works for 7 days.'));
  }
  const link = () => `${location.origin}/play/${state.share.token}`;
  const open = async (id, draw) => { draw('Loading…'); show($(id), true); $(`${id}-title`).focus(); draw(await ask()); }, close = (id) => { show($(id), false); closed(id); };
  async function copy() { const text = `Join my Office Arena match: ${link()}\nPassword: ${state.share.password}`; try { await navigator.clipboard.writeText(text); drawInvite('Copied. Send it to your guest.'); } catch { drawInvite('Copying didn’t work. Select the link and copy it.'); } }

  listen($('best-done'), 'click', () => { undone = ''; close('best'); }); listen($('invite-done'), 'click', () => close('invite'));
  for (const id of ['best', 'invite']) { listen($(id), 'mousedown', (e) => { if (e.target === $(id)) close(id); }); listen($(id), 'keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(id); } }); }
  listen($('reset'), 'click', async () => { const undo = Boolean(undone && state?.undo); $('reset').disabled = true; const problem = await ask({ act: undo ? 'undo' : 'reset' }); $('reset').disabled = false; if (!problem) undone = undo ? '' : 'yes'; drawScores(problem || (undo ? 'The scores are back.' : 'Everyone is back to zero.')); });
  listen($('invite').firstElementChild, 'submit', async (e) => { e.preventDefault(); if (state?.share) return copy(); const password = $('invite-pass').value; $('invite-go').disabled = true; const problem = await ask({ act: 'share', password }); $('invite-go').disabled = false; if (problem) return drawInvite(problem); $('invite-pass').value = ''; await copy(); });
  listen($('invite-stop'), 'click', async () => { drawInvite((await ask({ act: 'unshare' })) || 'The link is closed. Guests who are in drop out within three minutes.'); });
  return { ready, saveLook: (look) => { if (state?.look !== look) void ask({ act: 'look', look }); }, scores: () => open('best', drawScores), invite: () => open('invite', drawInvite) };
}
