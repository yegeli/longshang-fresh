// Produce one self-contained, API-free static site for desktop, Android and iOS.
// Never copy the repository, a developer profile or the cloud build into a client.
import { build } from 'esbuild';
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'public');
const distribution = resolve(root, 'qa/distribution');
const destination = join(distribution, 'web');
const staging = join(distribution, 'staging-' + randomUUID());
const banner = `(async () => {
  // Some offline WebViews expose getRandomValues but reserve randomUUID for TLS.
  if (!crypto.randomUUID && crypto.getRandomValues) {
    crypto.randomUUID = () => {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      return Array.from(bytes, (n,i) => ([4,6,8,10].includes(i) ? '-' : '') + n.toString(16).padStart(2,'0')).join('');
    };
  }
`;
const footer = `
})().catch(error => {
  console.error(error);
  const container = document.querySelector('#app, #admin-app');
  if (container) container.textContent = '陇上鲜集暂时无法打开，请更新浏览器或系统 WebView 后重试。';
});`;

async function preparePage(page, script) {
  // A bundled demo has no server or sign-in, and must not register the online worker.
  const html = (await readFile(join(source, page), 'utf8'))
    .replace(/<!-- cloud:begin -->[\s\S]*?<!-- cloud:end -->/g, '');
  const pattern = /<script type="module" src="(?:\.\/)?([\w-]+\.js)(?:\?[^"]*)?"><\/script>/;
  if (html.match(pattern)?.[1] !== script) throw new Error('Missing module entry in ' + page);
  const styles = [...html.matchAll(/<link rel="stylesheet" href="(?:\.\/)?([\w-]+\.css)(?:\?[^"]*)?">/g)];
  if (!styles.length) throw new Error('Missing page styles in ' + page);
  await Promise.all(styles.map(([, name]) => copyFile(join(source, name), join(staging, name))));
  await writeFile(join(staging, page), html.replace(pattern, '<script src="$1"></script>'));
  // ES modules are linked at build time. The async wrapper preserves top-level
  // await in a classic script, so file:// and offline WebViews need no CORS hack.
  const result = await build({
    entryPoints: [join(source, script)], bundle: true, platform: 'browser', format: 'esm',
    target: ['safari16', 'chrome104'], minify: true, legalComments: 'none',
    define: { 'import.meta.longshangOffline': 'true' },
    banner: { js: banner }, footer: { js: footer }, outfile: join(staging, script), metafile: true
  });
  const outputs = Object.values(result.metafile.outputs);
  if (outputs.length !== 1 || outputs[0].imports.length || outputs[0].exports.length) throw new Error('Unlinked offline entry ' + script);
}

try {
  await mkdir(join(staging, 'assets'), { recursive: true });
  await preparePage('index.html', 'app.js');
  await preparePage('admin.html', 'admin.js');
  const assets = await readdir(join(source, 'assets'), { withFileTypes: true });
  const allowed = assets.filter(file => file.isFile() &&
    (/^[a-z0-9-]+\.(?:jpg|webp|png|svg)$/.test(file.name) || ['credits.json', 'media-products-credit.json', 'illustrations.json'].includes(file.name)));
  const names = new Set(allowed.map(file => file.name));
  const { images } = JSON.parse(await readFile(join(source, 'assets/illustrations.json'), 'utf8'));
  for (const name of ['touch-icon.png', 'longshang.svg', ...images.map(item => item.file)]) {
    if (!names.has(name)) throw new Error('Missing required offline image ' + name);
  }
  await Promise.all(allowed.map(({ name }) => copyFile(join(source, 'assets', name), join(staging, 'assets', name))));
  await copyFile(join(root, 'LICENSE'), join(staging, 'LICENSE'));
  const notices = await readFile(join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
  await writeFile(join(staging, 'THIRD_PARTY_NOTICES.md'), notices.replaceAll('](public/assets/', '](assets/'));
  await rm(destination, { recursive: true, force: true });
  await rename(staging, destination);
  console.log('Offline distribution: qa/distribution/web (' + allowed.length + ' public assets, no API or credentials)');
} finally {
  await rm(staging, { recursive: true, force: true });
}
