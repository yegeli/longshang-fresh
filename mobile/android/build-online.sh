#!/usr/bin/env bash
# Build an unsigned launcher first. Keep signing material out of Gradle and the repository.
set -euo pipefail
set +x
cd "$(dirname "$0")/../.."
signing=$(cd "${LONGSHANG_ANDROID_SIGNING_DIR:?Set LONGSHANG_ANDROID_SIGNING_DIR to a private signing directory}" && pwd -P)
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Set ANDROID_HOME}}
tools="$sdk/build-tools/36.0.0"
out="$PWD/qa/online/android"
file=longshang-fresh-android-release.apk

node --input-type=module - "$signing" <<'JS'
import { lstatSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
const dir = process.argv[2];
if ((dir + sep).startsWith(realpathSync('.') + sep)) throw Error('Move the signing directory outside this repository');
for (const name of ['', 'release.p12', 'release.pass']) {
  const stat = lstatSync(join(dir, name));
  if (stat.uid !== process.getuid() || (stat.mode & 0o077) || !(name ? stat.isFile() : stat.isDirectory())) {
    throw Error('Use an owner-only signing directory (0700) and regular private files (0600)');
  }
}
JS
if [[ -z ${LONGSHANG_SITE_ORIGIN:-} ]]; then
  LONGSHANG_SITE_ORIGIN=$(cat "$signing/origin.txt")
fi
export LONGSHANG_SITE_ORIGIN
mobile/android/gradlew -p mobile/android --no-daemon :online:assembleRelease "$@"
unsigned=mobile/android/online/build/outputs/apk/release/online-release-unsigned.apk
mkdir -p "$out"
work=$(mktemp -d "$out/verify.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
"$tools/aapt" dump badging "$unsigned" > "$work/badging.txt"
"$tools/aapt2" dump resources "$unsigned" > "$work/resources.txt"
"$tools/aapt" dump xmltree "$unsigned" AndroidManifest.xml > "$work/manifest.txt"
grep -q "^package: name='cn.longshang.fresh.online'" "$work/badging.txt"
grep -q "^launchable-activity: name='cn.longshang.fresh.online.MainActivity'" "$work/badging.txt"
if grep -q '^application-debuggable' "$work/badging.txt"; then
  echo 'Refusing to sign a debuggable package.' >&2
  exit 1
fi
unzip -Z1 "$unsigned" > "$work/contents.txt"
if grep -Eq '(^assets/.*\.(html|js)$|\.(p12|jks|keystore|pass)$)' "$work/contents.txt"; then
  echo 'Unexpected offline content or signing files in the online package.' >&2
  exit 1
fi
node --input-type=module - "$work" <<'JS'
import { readFileSync } from 'node:fs';
const contents = (name) => readFileSync(process.argv[2] + '/' + name + '.txt', 'utf8');
const resources = contents('resources');
const origin = process.env.LONGSHANG_SITE_ORIGIN.replace(/\/$/, '');
const value = name => resources.split('string/' + name + '\n')[1]?.split('\n')[0].trim().slice(4, -1);
const statements = JSON.parse(value('asset_statements'));
if (value('store_origin') !== origin || statements?.length !== 1 ||
    statements[0].target?.site !== origin || statements[0].target?.namespace !== 'web' ||
    statements[0].relation?.[0] !== 'delegate_permission/common.handle_all_urls') {
  throw Error('The APK target or site association does not match the chosen site.');
}
const manifest = contents('manifest').split('E: application')[1] || '';
if (!manifest.includes('asset_statements') || manifest.includes('android.intent.action.VIEW')) {
  throw Error('Check the site association and launcher-only intent filter.');
}
JS
"$tools/zipalign" -c 4 "$unsigned"
"$tools/apksigner" sign --ks "$signing/release.p12" --ks-type PKCS12 --ks-key-alias longshang-online \
  --ks-pass "file:$signing/release.pass" --v1-signing-enabled false --v2-signing-enabled true \
  --v3-signing-enabled true --v4-signing-enabled false --out "$work/$file" "$unsigned"
"$tools/apksigner" verify --verbose --print-certs "$work/$file" > "$work/signature.txt"
grep -q '^Verified using v2 .*: true' "$work/signature.txt"
grep -q '^Verified using v3 .*: true' "$work/signature.txt"
"$tools/zipalign" -c 4 "$work/$file"
node --input-type=module - "$work" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
const work = process.argv[2];
const digest = readFileSync(work + '/signature.txt', 'utf8').match(/^Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})$/mi)?.[1];
if (!digest) throw Error('The public signing certificate was not found.');
const target = {
  namespace: 'android_app',
  package_name: 'cn.longshang.fresh.online',
  sha256_cert_fingerprints: [digest.toUpperCase().match(/../g).join(':')]
};
writeFileSync(work + '/assetlinks.json', JSON.stringify([{relation: ['delegate_permission/common.handle_all_urls'], target}], null, 2) + '\n');
JS
(
  cd "$work"
  shasum -a 256 "$file" > SHA256SUMS
  shasum -a 256 -c SHA256SUMS
)
for artifact in "$file" signature.txt badging.txt assetlinks.json SHA256SUMS; do
  mv "$work/$artifact" "$out/$artifact"
done
echo "Verified release APK at qa/online/android/$file"
