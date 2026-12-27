// Reproduce the hosted, downloadable files from the signed launcher.
// No signing password, certificates with private keys or network access needed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const release = join(project, 'qa', 'online', 'android');
const apk = join(release, 'longshang-fresh-android-release.apk');
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
assert(sdk, 'Set ANDROID_HOME to the Android SDK with Build Tools 36.0.0.');
const run = (name, ...args) => execFileSync(join(sdk, 'build-tools', '36.0.0', name), args, {
  encoding:'utf8', maxBuffer:32 * 1024 * 1024, stdio:['ignore','pipe','pipe']
});
const { version } = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'));
assert.match(version, /^\d+\.\d+\.\d+$/);
const origin = (await readFile(join(project, 'mobile/ios/online/Store.xcconfig'), 'utf8'))
  .match(/^LONGSHANG_SITE_HOST\s*=\s*([a-z0-9.-]+)\s*$/m)?.[1];
assert(origin && origin.includes('.'), 'Missing online site host.');
const files = join(project, 'public');
const targets = JSON.parse(await readFile(join(files,'.well-known/assetlinks.json'), 'utf8'));
const link = targets.find(entry => entry.target.namespace === 'android_app' &&
  entry.target.package_name === 'cn.longshang.fresh.online' &&
  entry.relation.includes('delegate_permission/common.handle_all_urls'));
assert(link, 'Missing site association for the online application.');
const filename = `longshang-fresh-${version}.apk`;
assert((await readFile(join(files, 'install-page.js'), 'utf8')).includes(`./downloads/${filename}`),
  'Installation page version does not match the current release.');
assert((await lstat(apk)).isFile(), 'Expected a local signed APK file.');
const data = await readFile(apk);
const sha256 = createHash('sha256').update(data).digest('hex');
assert.equal((await readFile(join(release,'SHA256SUMS'),'utf8')).trim(), sha256+'  longshang-fresh-android-release.apk');
const signature = run('apksigner','verify','--verbose','--print-certs',apk);
assert.match(signature, /Verified using v2 scheme .*: true/);
assert.match(signature, /Verified using v3 scheme .*: true/);
const digest = signature.match(/^Signer #1 certificate SHA-256 digest: ([0-9a-f]{64})$/mi)?.[1];
assert(digest && link.target.sha256_cert_fingerprints.includes(digest.toUpperCase().match(/../g).join(':')),
  'The signing certificate does not match the published domain association.');
const badging = run('aapt2','dump','badging',apk);
assert(badging.startsWith(`package: name='${link.target.package_name}' `));
assert(badging.split('\n')[0].includes(`versionName='${version}'`));
assert.doesNotMatch(badging, /^application-debuggable/m);
const resources = run('aapt2','dump','resources',apk);
const host = resources.split('string/store_origin\n')[1]?.split('\n')[0].trim().slice(4,-1);
assert.equal(host, 'https://' + origin, 'The Android APK and iOS project must use the same site.');
run('zipalign', '-c', '-P', '16', '4', apk);
assert.deepEqual(await readFile(apk), data, 'APK changed during validation.');

const downloads = join(files, 'downloads');
await mkdir(downloads, {recursive:true});
assert((await lstat(downloads)).isDirectory());
async function publish(name, value) {
  const temp = join(downloads, '.' + randomUUID());
  try {
    await writeFile(temp, value, { flag:'wx', mode:0o644 });
    await rename(temp, join(downloads, name));
  } finally { await rm(temp,{ force:true }); }
}
await publish(filename,data);
const info = { version, sha256, size:data.length };
await publish('android.json', JSON.stringify(info, null, 2) + '\n');
console.log('Verified and staged',filename,info);
