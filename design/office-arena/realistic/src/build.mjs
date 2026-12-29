// Bundles src/ into one self-contained page: node build.mjs (after npm install in this folder).
import { build } from 'esbuild';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const b64 = async (p) => (await readFile(at(p))).toString('base64');
const font = async (family, weights, p) => `@font-face{font-family:${family};font-weight:${weights};font-display:block;src:url(data:font/woff2;base64,${await b64(p)}) format('woff2')}`;

const js = await build({ entryPoints: [at('main.js')], bundle: true, minify: true, format: 'iife', target: 'es2022', legalComments: 'none', write: false });
const css = await build({ entryPoints: [at('style.css')], minify: true, write: false });
const fonts = await font('Fraunces', '100 900', '../../../../app/fonts/fraunces-latin-soft-wonk.woff2') + await font('Figtree', '300 900', 'node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2');
const mark = await readFile(at('../../../../public/assets/squaberry-mark-hand.svg'), 'utf8');

const files = {}; for (const d of ['models', 'tex', 'sound']) for (const f of await readdir(at(`../../../../public/office-arena/${d}`))) files[`${d}/${f}`] = await b64(`../../../../public/office-arena/${d}/${f}`);

const parts = {
  CSS: fonts + css.outputFiles[0].text,
  JS: js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'),
  FILES: JSON.stringify(files),
  MARK: mark.replace(/<\?xml.*?\?>/, ''),
  ICON: Buffer.from(mark).toString('base64'),
};
let page = await readFile(at('index.template.html'), 'utf8');
for (const [tag, name] of [...page.matchAll(/{{i:([\w-]+)}}/g)])
  page = page.replace(tag, (await readFile(at(`node_modules/lucide-static/icons/${name}.svg`), 'utf8')).replace(/<!--.*?-->\s*/s, '').replace(/\s+/g, ' ').replace('<svg', '<svg aria-hidden="true"'));
page = page.replace(/{{(\w+)}}/g, (_, k) => parts[k]);
await writeFile(at('../office-arena-realistic.html'), page);
console.log(`office-arena-realistic.html ${(page.length / 1048576).toFixed(1)} MB`);
