// The big screen: the admin's own Tasks pages (board, timeline and, for whoever leads, the team's progress),
// shown in a frame over the office, so everything on them works as it does there. The 3D view rests meanwhile.
// It opens by sitting at your desk, from a board on a wall, the room panel or the list view.
const HOME = { board: '/admin/tasks', timeline: '/admin/tasks/timeline', team: '/admin/tasks/team' };
// What closes itself on Escape inside the page, before the screen does
const OPEN_INSIDE = 'dialog[open],[role=dialog],[aria-expanded=true]:not(.admin-collapse,.tk-collapse),.tk-inline-input:focus,input:not([type=checkbox]):focus,textarea:focus,[contenteditable]:focus,.tl.is-editing';

/** `toggled(open)` when it opens or closes, `press()` and `release()` pass V on to the microphone. */
export function createBoards({ $, listen, toggled, press, release }) {
  const box = $('boards'), host = $('boards-frame'), note = $('boards-note'), tabs = [...box.querySelectorAll('[data-view]')];
  let frame = null, watch = 0, last = '', came = null;
  const where = () => { try { return frame.contentWindow.location; } catch { return null; } };
  /** The tab follows the page: pressing a task on the timeline opens it on its board. */
  function look() {
    const at = where(); if (!at || at.pathname === 'blank') return; const { pathname } = at;
    if (/^\/admin\/office(\/|$)/.test(pathname)) return close();
    if (pathname === HOME.board) last = `${pathname}${at.search.replace(/([?&])task=\d+&?/, '$1').replace(/[?&]$/, '')}`;
    for (const tab of tabs) { if (HOME[tab.dataset.view] === pathname) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current'); }
  }
  function loaded() {
    const page = frame?.contentWindow; if (!page || page.location.href === 'about:blank') return; note.hidden = true; frame.classList.add('is-ready'); look();
    const typing = (e) => e.target.matches?.('input:not([type=checkbox],[type=radio]),textarea,select,[contenteditable]');
    page.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !page.document.querySelector(OPEN_INSIDE)) { e.preventDefault(); return close(); }
      if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e)) press();
    }, true);
    page.addEventListener('keyup', (e) => { if (e.code === 'KeyV') release(); }); page.addEventListener('blur', release);
    if (document.activeElement === document.body || box.contains(document.activeElement)) frame.focus();
  }
  function go(href) {
    note.hidden = false; note.textContent = 'Opening…'; frame?.remove(); frame = document.createElement('iframe');
    Object.assign(frame, { title: 'Tasks', src: href, allow: 'microphone; clipboard-write', onload: loaded }); host.append(frame);
    for (const tab of tabs) { if (href.split('?')[0] === HOME[tab.dataset.view]) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current'); }
  }
  /** `project`: whose board to start on, if you haven't had one open yet. */
  function open(view = 'board', project = 0) {
    const href = view === 'board' ? last || `${HOME.board}${project ? `?project=${project}` : ''}` : HOME[view];
    if (box.hidden) { came = document.activeElement; box.hidden = false; watch = setInterval(look, 300); toggled(true); }
    go(href); $('boards-close').focus({ preventScroll: true });
  }
  function close() {
    if (box.hidden) return; look(); clearInterval(watch); release(); frame?.remove(); frame = null; box.hidden = true;
    if (came?.isConnected && came !== document.body) came.focus({ preventScroll: true }); else document.activeElement?.blur(); came = null; toggled(false);
  }
  for (const tab of tabs) listen(tab, 'click', () => { const { view } = tab.dataset; go(view === 'board' ? last || HOME.board : HOME[view]); });
  listen($('boards-close'), 'click', close); listen(box, 'keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  return { open, close, get isOpen() { return !box.hidden; }, stop() { clearInterval(watch); frame?.remove(); } };
}
