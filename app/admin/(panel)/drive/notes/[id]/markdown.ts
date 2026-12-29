// Notes are stored as Markdown and edited as a page. Only what the editor can make is turned into
// elements: "## " headings, **bold**, "- " lists and "- [ ] " tick lists. Anything else stays as typed.
// Elements are built one by one, never from HTML text, so a note can't put markup on the page.

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, ...children: (Node | string)[]) => {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
};

function inline(text: string): (Node | string)[] {
  return text.split(/(\*\*[^*\n]+\*\*)/).filter(Boolean).map(part => (/^\*\*[^*\n]+\*\*$/.test(part) ? el('strong', part.slice(2, -2)) : part));
}
const filled = (nodes: (Node | string)[]) => (nodes.length ? nodes : [el('br')]);

export function toElements(markdown: string): HTMLElement[] {
  const out: HTMLElement[] = [];
  let paragraph: string[] = [];
  let list: HTMLUListElement | null = null;
  const flush = () => {
    if (paragraph.length) out.push(el('p', ...paragraph.flatMap((line, index) => [...(index ? [el('br')] : []), ...inline(line)])));
    paragraph = [];
  };
  for (const line of markdown.split('\n')) {
    const item = /^- (?:\[([ xX])\] ?)?(.*)$/.exec(line);
    if (item) {
      flush();
      const kind = item[1] === undefined ? '' : 'ticks';
      if (!list || list.className !== kind) { list = el('ul'); list.className = kind; out.push(list); }
      const row = el('li', ...filled(inline(item[2])));
      if (kind && item[1] !== ' ') row.className = 'done';
      list.append(row);
      continue;
    }
    list = null;
    const heading = /^#{1,3} (.+)$/.exec(line);
    if (heading) { flush(); out.push(el('h2', ...inline(heading[1]))); } else if (!line.trim()) flush();
    else paragraph.push(line);
  }
  flush();
  return out.length ? out : [el('p', el('br'))];
}

function inlineText(node: Node): string {
  return [...node.childNodes].map(child => {
    if (child.nodeType === Node.TEXT_NODE) return (child.textContent ?? '').replace(/\u00a0/g, ' ');
    if (child.nodeName === 'BR') return '\n';
    const text = inlineText(child);
    if ((child.nodeName !== 'STRONG' && child.nodeName !== 'B') || !text.trim() || node.nodeName === 'H2') return text;
    // Bold can't start or end with a space, or run over a line, in Markdown.
    return text.split('\n').map(part => part.replace(/^(\s*)(.*?)(\s*)$/, (_all, before, middle, after) => (middle ? `${before}**${middle}**${after}` : part))).join('\n');
  }).join('');
}

export function toMarkdown(root: HTMLElement): string {
  const blocks: string[] = [];
  let loose = '';
  const flush = () => { if (loose.trim()) blocks.push(loose.trim()); loose = ''; };
  for (const child of root.childNodes) {
    if (child.nodeName === 'UL' || child.nodeName === 'OL') {
      flush();
      const ticks = (child as HTMLElement).className === 'ticks';
      blocks.push([...child.childNodes].filter(row => row.nodeName === 'LI').map(row => `- ${ticks ? ((row as HTMLElement).className === 'done' ? '[x] ' : '[ ] ') : ''}${inlineText(row).replace(/\s*\n\s*/g, ' ').trim()}`).join('\n'));
    } else if (/^H\d$/.test(child.nodeName)) {
      flush();
      const text = inlineText(child).replace(/\s*\n\s*/g, ' ').trim();
      if (text) blocks.push(`## ${text}`);
    } else if (child.nodeName === 'P' || child.nodeName === 'DIV') {
      flush();
      loose = inlineText(child);
      flush();
    } else loose += child.nodeType === Node.TEXT_NODE ? child.textContent ?? '' : child.nodeName === 'BR' ? '\n' : inlineText(child);
  }
  flush();
  return blocks.join('\n\n');
}
