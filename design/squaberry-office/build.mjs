// Builds squaberry-office.html: one file with three.js, the fonts and the styles inside, so it opens straight from disk.
// The mock-up keeps its libraries out of the site's package.json. Install them in any folder outside the repo, then:
//   npm i three@0.188.0 esbuild@0.28.2 lucide-static @fontsource-variable/figtree
//   node design/squaberry-office/build.mjs <that folder>
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), libs = resolve(process.argv[2] || '.'), modules = join(libs, 'node_modules');
const { build, transform } = createRequire(join(libs, 'x.js'))('esbuild');
const read = (...p) => readFileSync(join(...p), 'utf8'), b64 = (...p) => readFileSync(join(...p)).toString('base64');
const js = await build({ entryPoints: [join(here, 'src/main.js')], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', nodePaths: [modules], loader: { '.svg': 'text' }, legalComments: 'none' });
const fonts = `@font-face{font-family:Fraunces;font-weight:100 900;src:url(data:font/woff2;base64,${b64(here, '../../app/fonts/fraunces-latin-soft-wonk.woff2')}) format('woff2')}@font-face{font-family:Figtree;font-weight:300 900;src:url(data:font/woff2;base64,${b64(modules, '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2')}) format('woff2')}`;
const css = fonts + (await transform(read(here, 'src/style.css'), { loader: 'css', minify: true })).code;
const mark = read(here, '../../public/assets/squaberry-mark-hand.svg').replace(/<title>.*?<\/title>/, '').replace('role="img"', 'aria-hidden="true"');
const html = read(here, 'src/index.template.html')
  .replace(/\{\{i:([\w-]+)\}\}/g, (_, n) => read(modules, 'lucide-static/icons', `${n}.svg`).replace(/<!--.*?-->/s, '').replace('<svg', '<svg aria-hidden="true"').trim())
  .replace('{{ICON}}', () => b64(here, '../../app/icon.svg')).replace('{{MARK}}', () => mark).replace('{{CSS}}', () => css).replace('{{JS}}', () => `/* three.js, MIT licence, threejs.org */\n${js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}`);
writeFileSync(join(here, 'squaberry-office.html'), html);
console.log(`squaberry-office.html ${(html.length / 1024).toFixed(0)} kB`);
