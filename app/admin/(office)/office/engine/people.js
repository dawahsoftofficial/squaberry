// Who's online, and private chats with them: the button at the top left and the panel it opens on the right.
// The live service passes a message to the one person it's for and keeps nothing. This tab remembers its own
// chats (sessionStorage), so a reload doesn't lose them.
import { after, el } from './dom.js';

const KEEP = 100; // messages in each chat

/** `online()` everyone else here, `where(person)` where they are, in words, `toggled()` when the panel opens or closes,
 * `desk` the receptionist: a name, and how to get there. */
export function createPeople({ $, S, live, listen, short, say, pop, online, where, color, toggled, desk }) {
  const store = `sq-office-chats-${S.me.id}`, box = $('people'), body = $('people-body'), chats = new Map(); // id -> { name, unread, list: [{ mine, text }] }
  try { for (const [id, chat] of JSON.parse(sessionStorage.getItem(store) ?? '[]')) chats.set(id, chat); } catch { /* start afresh */ }
  let open = false, who = null, view = null, drawn = '';
  const keep = () => { try { sessionStorage.setItem(store, JSON.stringify([...chats])); } catch { /* private window */ } };
  const person = (id) => S.others.get(id), nameOf = (id) => short(person(id)?.name ?? chats.get(id)?.name ?? 'Someone');
  const chatWith = (id) => { if (!chats.has(id)) chats.set(id, { name: person(id)?.name ?? 'Someone', unread: 0, list: [] }); return chats.get(id); };
  const unread = () => [...chats].filter(([, chat]) => chat.unread), waiting = () => unread().reduce((sum, [, chat]) => sum + chat.unread, 0);
  const face = (id) => el('i', { style: `--c:${person(id) ? color(person(id)) : '#77738a'}`, 'aria-hidden': 'true' }, nameOf(id)[0].toUpperCase());

  // ---------- The list ----------
  function listView() {
    const list = el('ul', { class: 'folk' }), quiet = el('p', { class: 'quiet' });
    body.replaceChildren(quiet, list, el('ul', { class: 'folk is-desk' }, el('li', {}, el('button', { type: 'button', onclick: desk.go }, el('i', { style: '--c:#c49bff', 'aria-hidden': 'true' }, desk.name[0]), el('span', {}, el('b', {}, desk.name), el('small', {}, 'Reception. Knows our projects')))))); let key = null;
    return () => {
      const here = online().sort((a, b) => a.name.localeCompare(b.name)), gone = [...chats].filter(([id, chat]) => chat.list.length && !person(id)).map(([id]) => id);
      $('people-title').textContent = 'Who’s here'; $('people-sub').textContent = here.length ? `You and ${here.length} other${here.length > 1 ? 's' : ''}` : 'Just you';
      quiet.textContent = here.length ? 'Pick someone to chat with.' : 'Nobody else is in the office right now.';
      const rows = [...here.map((n) => [n.id, where(n)]), ...gone.map((id) => [id, 'Not here now'])], now = JSON.stringify(rows.map(([id, at]) => [id, nameOf(id), at, chats.get(id)?.unread])); if (now === key) return; key = now;
      const had = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
      list.replaceChildren(...rows.map(([id, at]) => { const n = chats.get(id)?.unread; return el('li', {}, el('button', { type: 'button', 'data-id': id, class: person(id) ? '' : 'is-gone', onclick: () => show(id) }, face(id), el('span', {}, el('b', {}, nameOf(id)), el('small', {}, at)), n ? el('em', {}, String(n), el('span', { class: 'sr' }, n > 1 ? ' new messages' : ' new message')) : null)); }));
      if (had != null) list.querySelector(`[data-id="${had}"]`)?.focus();
    };
  }
  // ---------- One person ----------
  function chatView(id) {
    const chat = chatWith(id), log = el('div', { class: 'log', role: 'log', 'aria-label': `Chat with ${nameOf(id)}`, tabindex: '0' }), input = el('input', { type: 'text', maxlength: '500', placeholder: 'Message', 'aria-label': `Message to ${nameOf(id)}`, autocomplete: 'off' }), quiet = el('p', { class: 'quiet' });
    const button = el('button', { class: 'of-btn', 'aria-label': 'Send' }, $('send-icon').firstElementChild.cloneNode(true));
    const form = el('form', { onsubmit: (e) => { e.preventDefault(); const text = input.value.trim(); if (!text) return; if (!person(id)) return say(`${nameOf(id)} isn’t here right now.`); if (live.send({ t: 'dm', to: id, text })) input.value = ''; else say('You’re not connected yet.'); } }, input, button);
    body.replaceChildren(el('div', { class: 'chat' }, log, quiet, form)); let shown = 0;
    return () => {
      $('people-title').textContent = nameOf(id); $('people-sub').textContent = person(id) ? where(person(id)) : 'Not here now'; button.disabled = !person(id);
      quiet.textContent = !person(id) ? `${nameOf(id)} can’t get messages until they’re back.` : chat.list.length ? '' : `Only you and ${nameOf(id)} see this. It’s gone when you close the office.`; quiet.hidden = !quiet.textContent;
      if (chat.cut) { shown = Math.max(0, shown - chat.cut); for (; chat.cut; chat.cut--) log.firstChild?.remove(); }
      if (shown < chat.list.length) { for (; shown < chat.list.length; shown++) log.append(el('p', { class: chat.list[shown].mine ? 'msg mine' : 'msg' }, chat.list[shown].text)); log.scrollTop = log.scrollHeight; }
      if (chat.unread) { chat.unread = 0; keep(); }
    };
  }

  function show(id = null) {
    const was = open; open = true; who = id; box.hidden = false; $('people-back').hidden = id === null; view = id === null ? listView() : chatView(id); update(); if (!was) toggled(true);
    if (id === null) (body.querySelector('button') ?? $('people-close')).focus({ preventScroll: true }); else body.querySelector('input').focus({ preventScroll: true });
  }
  function close() { if (!open) return; const had = box.contains(document.activeElement); open = false; who = view = null; box.hidden = true; $('online').setAttribute('aria-expanded', 'false'); toggled(false); if (had) document.activeElement.blur(); }
  function update() {
    const count = online().length + 1, n = waiting(), now = `${S.link}|${count}|${n}|${open}`; if (open) view();
    if (now === drawn) return; drawn = now; const on = S.link === 'on', pill = $('online');
    pill.classList.toggle('is-on', on); pill.setAttribute('aria-expanded', String(open)); pill.querySelector('span').textContent = on ? `${count} online` : 'Offline';
    const badge = pill.querySelector('em'); badge.hidden = !waiting(); badge.textContent = waiting(); badge.title = 'New messages';
  }
  function add(id, message) {
    const chat = chatWith(id); chat.name = person(id)?.name ?? chat.name; chat.list.push(message);
    if (chat.list.length > KEEP) { chat.list.shift(); if (open && who === id) chat.cut = (chat.cut ?? 0) + 1; }
    if (!message.mine) {
      pop(); if (!(open && who === id)) {
        chat.unread++; const text = message.text.length > 90 ? `${message.text.slice(0, 90).trimEnd()}…` : message.text, list = $('toasts');
        const toast = el('button', { type: 'button', class: 'toast is-chat', onclick: () => { toast.remove(); show(id); } }, el('b', {}, nameOf(id)), text); list.append(toast); after(7000, () => toast.remove()); while (list.children.length > 2) list.firstChild.remove();
      }
    }
    keep(); update();
  }

  listen($('online'), 'click', () => (open ? close() : show()));
  listen($('people-close'), 'click', close); listen($('people-back'), 'click', () => show());
  listen(box, 'keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  return {
    show, close, update, get open() { return open; },
    /** T: the newest unread chat, or the list. */
    toggle() { if (open) return close(); const [id] = unread().at(-1) ?? [null]; show(id); },
    focus() { box.querySelector('input,button')?.focus(); },
    got(m) { if (m.to !== undefined) add(m.to, { mine: true, text: m.text }); else add(m.from, { mine: false, text: m.text }); },
    missed(id) { say(`${nameOf(id)} has just left, so that wasn’t sent.`); },
    news() { const first = unread().at(-1); return first ? `${nameOf(first[0])} sent you a message` : null; },
  };
}
