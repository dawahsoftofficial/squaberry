/** Makes an element: el('button', { class: 'of-btn', onclick }, 'Go in'). */
export function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, '');
    else if (value !== false && value != null) node.setAttribute(key, value);
  }
  node.append(...kids.filter((kid) => kid != null)); return node;
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const after = (ms, fn) => setTimeout(fn, ms);
export const narrow = () => innerWidth <= 760;
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
