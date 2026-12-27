import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const asset = path => readFile(new URL('../public/' + path, import.meta.url));
const source = async path => (await asset(path)).toString();

test('all online entry points install the same buyer application and reference full-size icons', async () => {
  const manifest = JSON.parse(await source('shop.webmanifest'));
  assert.equal(manifest.start_url, './index.html#/home');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.match(manifest.short_name, /陇上鲜集/);
  assert.deepEqual(manifest.icons.map(i => i.sizes), ['192x192','512x512']);
  for (const icon of [...manifest.icons,{ src:'assets/touch-icon.png', sizes:'180x180' }]) {
    const png = await asset(icon.src);
    assert.equal(png.toString('ascii',1,4),'PNG');
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`,icon.sizes);
  }
  for (const name of ['index.html','install.html','admin.html']) {
    const html = await source(name);
    assert.match(html, /rel="manifest" href="\.\/shop\.webmanifest"/);
    assert.match(html, /rel="apple-touch-icon"/);
    assert.match(html, /cloud-install\.js/);
  }
  assert.deepEqual(manifest.shortcuts.map(item => item.url), ['specialties','cart','orders'].map(v => './index.html#/' + v));
});

test('the association targets a single release-signed Android package', async () => {
  const [link, ...others] = JSON.parse(await source('.well-known/assetlinks.json'));
  assert.equal(others.length, 0);
  assert.deepEqual(link.relation, ['delegate_permission/common.handle_all_urls']);
  assert.equal(link.target.namespace, 'android_app');
  assert.equal(link.target.package_name, 'cn.longshang.fresh.online');
  assert.equal(link.target.sha256_cert_fingerprints.length,1);
  assert.match(link.target.sha256_cert_fingerprints[0], /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

test('offline worker does not intercept data, sign-in, media, cross-site requests or writes', async () => {
  const origin = 'https://shop.example.test';
  let handler;
  let connected = false;
  runInNewContext(await source('shop-worker.js'), {
    URL, Response, Set, fetch: async () => {
      if (!connected) throw new TypeError('offline');
      return new Response('online');
    },
    self:{ location:{origin}, registration:{ scope:origin+'/' }, addEventListener(name,fn) {
      assert.equal(name,'fetch'); handler = fn;
    }}
  });
  function run(path,mode='navigate',method='GET') {
    let promise;
    handler({request:{url:new URL(path,origin).href,mode,method},respondWith(value){promise=value;}});
    return promise;
  }
  for (const path of ['/api/v1/orders','/api/v1/products','/api/v1/inventory','/signin-with-chatgpt','/callback','/assets/apple.webp','https://elsewhere.test/index.html']) {
    assert.equal(run(path),undefined);
  }
  assert.equal(run('/','navigate','POST'),undefined);
  assert.equal(run('/index.html','cors'),undefined);
  for (const path of ['/','/index.html','/admin','/admin.html','/install','/install.html']) {
    const response = await run(path);
    assert.equal(response.status,503);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.match(await response.text(),/重新连接/);
  }
  connected = true;
  assert.equal(await (await run('/index.html')).text(),'online');
});
