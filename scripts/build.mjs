import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = join(root, 'dist');
const files = ['index.html', 'app.js', 'engine.js', 'styles.css', '404.html', '_headers'];
const assets = ['assets/editor-data.js', 'assets/forma.svg', 'assets/sample.png'];

// Fail before touching the output if an upload omitted required assets.
for (const name of [...files, ...assets]) {
  if (!(await stat(join(root, name))).isFile()) throw new Error(`Missing editor file: ${name}`);
}
const html = await readFile(join(root, 'index.html'), 'utf8');
for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  const name = match[1];
  if (/^(?:https?:|data:|blob:)/.test(name) || name === './index.html') continue;
  const path = resolve(root, name);
  if (!path.startsWith(root)) throw new Error(`Unexpected asset path: ${name}`);
  await stat(path);
}
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const name of [...files, ...assets]) {
  await mkdir(resolve(out, name, '..'), { recursive: true });
  await cp(join(root, name), join(out, name));
}
console.log(`Built Forma for Cloudflare: ${files.length + assets.length} files in dist/`);
