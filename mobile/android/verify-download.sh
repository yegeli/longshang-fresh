#!/usr/bin/env bash
# Only examine an APK from the public release smoke test, never a signing key.
set -euo pipefail
cd "$(dirname "$0")/../.."
export ANDROID_HOME=${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Set ANDROID_HOME}}
tools="$ANDROID_HOME/build-tools/36.0.0"
out=qa/online/published
apk="$out/release.apk"
test -s "$out/report/public.json" && test -s "$apk"
"$tools/apksigner" verify --verbose --print-certs "$apk" >"$out/report/signature.txt"
"$tools/zipalign" -c -P 16 4 "$apk"
"$tools/aapt2" dump badging "$apk" >"$out/badging.txt"
"$tools/aapt2" dump resources "$apk" >"$out/resources.txt"
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const read = name => readFileSync('qa/online/published/'+name,'utf8');
const {version,sha256,site} = JSON.parse(read('report/public.json'));
assert.equal(version,JSON.parse(readFileSync('package.json','utf8')).version);
assert.equal(sha256,createHash('sha256').update(readFileSync('qa/online/published/release.apk')).digest('hex'));
const signature = read('report/signature.txt');
assert.match(signature,/Verified using v2 scheme .*: true/);
assert.match(signature,/Verified using v3 scheme .*: true/);
const cert = signature.match(/^Signer #1 certificate SHA-256 digest: ([0-9a-f]{64})$/mi)[1].toUpperCase().match(/../g).join(':');
const id = 'cn.longshang.fresh.online';
const approved = JSON.parse(readFileSync('public/.well-known/assetlinks.json','utf8'));
assert(approved.some(link=>link.target.package_name===id && link.target.sha256_cert_fingerprints.includes(cert)));
const badging=read('badging.txt');
assert(badging.startsWith(`package: name='${id}' `));
assert(badging.split('\n')[0].includes(`versionName='${version}'`));
assert.doesNotMatch(badging,/^application-debuggable/m);
assert.equal(read('resources.txt').split('string/store_origin\n')[1].split('\n')[0].trim().slice(4,-1),site);
console.log('Verified online release identity, origin, certificate and SHA-256', sha256);
JS
