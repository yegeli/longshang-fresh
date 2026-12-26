// Add installability only to the explicitly exported, local-data Web shop.
// Keep the cloud deployment and Android/iOS bundles free from service workers.
import './build-distribution.mjs';
import { cp, readFile, writeFile, rename, rm, readdir } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = join(root, 'qa/distribution');
const web = join(root, 'mobile/web');
const target = join(out, 'installable');
const staging = join(out, 'web-' + randomUUID());

try {
  await cp(join(out,'web'), staging, {recursive:true});
  for (const file of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'install.js']) {
    await cp(join(web, file), join(staging, file));
  }
  for (const page of ['index.html','admin.html']) {
    const input = await readFile(join(staging,page), 'utf8');
    const head = [
      '<meta name="apple-mobile-web-app-title" content="陇上鲜集">',
      '<meta name="mobile-web-app-capable" content="yes">',
      '<script src="install.js" defer></script>'
    ].join('\n  ');
    if (!input.includes('</head>')) throw new Error('Missing HTML head in ' + page);
    await writeFile(join(staging,page), input.replace('</head>', '  ' + head + '\n</head>'));
  }
  const files = (await readdir(staging, {recursive:true}))
    .filter(path => /\.(?:html|js|css|png|jpg|webp|svg|json|webmanifest)$/.test(path))
    .map(path => path.replaceAll('\\','/')).sort();
  const worker = await readFile(join(web,'offline-worker.js'), 'utf8');
  const digest = createHash('sha256').update(worker);
  for (const file of files) {
    const content = await readFile(join(staging,file));
    digest.update(file + '\n' + content.length + '\n').update(content);
  }
  const revision = digest.digest('hex').slice(0,24);
  const definitions = 'const PUBLIC_FILES = ' + JSON.stringify(files) + ';\nconst REVISION = "' + revision + '";\n';
  await writeFile(join(staging,'offline-worker.js'), definitions + worker);
  await rm(target, {recursive:true,force:true});
  await rename(staging,target);
  console.log('Web preview: qa/distribution/installable (' + files.length + ' offline files, revision ' + revision + ')');
} finally {
  await rm(staging,{recursive:true,force:true});
}
