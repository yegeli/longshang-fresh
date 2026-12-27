// Anonymous browser smoke test for the published release. Never log in, submit
// an order, use a developer profile, inject identities or accept a custom URL.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../',import.meta.url));
const out = join(root, 'qa/online/published');
const report = join(out,'report');
await mkdir(report,{recursive:true});
const base = 'https://jingtai-fresh-demo-1031.guangxuli.chatgpt.site';
const { version } = JSON.parse(await readFile(join(root,'package.json'),'utf8'));
const expected = JSON.parse(await readFile(join(root,'public/.well-known/assetlinks.json'),'utf8'));
const context = await chromium.launchPersistentContext('', {
  channel:'chrome',headless:true,acceptDownloads:true,locale:'zh-CN',timezoneId:'Asia/Shanghai',
  viewport:{width:1366,height:900}
});
try {
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.name));
  async function visit(route) {
    const response = await page.goto(new URL(route,base).href,{waitUntil:'domcontentloaded'});
    assert.equal(new URL(page.url()).origin,base);
    assert.equal(response?.status(),200);
  }
  const get = path => page.evaluate(async path => {
    const response = await fetch(path,{ cache:'no-store', redirect:'error' });
    const type = response.headers.get('content-type');
    if(!type?.includes('application/json')) throw Error('Expected JSON.');
    // Only return public metadata. Never log session contents or denial responses.
    if(path==='/api/v1/session') {
      const info = await response.json();
      return {status:response.status,anonymous:info.user===null && info.canManage===false};
    }
    if(response.status !== 200) return {status:response.status};
    return {status:response.status,body:await response.json()};
  },path);
  await visit('/index.html');
  await page.locator('#app[data-page=home] .market-hero').waitFor();
  await page.locator('#store-install:not([hidden])').waitFor({state:'attached'});
  await page.locator('.market-hero img').evaluate(i=>i.decode());
  await page.screenshot({path:join(report,'web.png'),animations:'disabled'});
  assert.deepEqual(await get('/api/v1/session'),{status:200,anonymous:true});
  const { products } = (await get('/api/v1/products')).body;
  const { inventories } = (await get('/api/v1/inventory')).body;
  const { regions } = (await get('/api/v1/storefront')).body;
  assert(products.length>0 && regions.length>0);
  assert.deepEqual(inventories.map(i=>i.productId).sort(),products.map(p=>p.id).sort());
  for (const path of ['me/shopping','orders','admin/products','admin/inventory','admin/orders']) {
    assert.equal((await get('/api/v1/'+path)).status,401);
  }
  const cdp=await context.newCDPSession(page);
  const {installabilityErrors}=await cdp.send('Page.getInstallabilityErrors');
  const manifest=await cdp.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors,[]);
  assert.deepEqual(installabilityErrors,[]);
  await cdp.detach();
  await visit('/install.html#android');
  await page.locator('#apk[href]').waitFor();
  const metadata=(await get('/downloads/android.json')).body;
  assert.equal(metadata.version,version);
  assert.equal(await page.locator('#digest').textContent(),metadata.sha256);
  assert.deepEqual((await get('/.well-known/assetlinks.json')).body,expected);
  const file=`/downloads/longshang-fresh-${version}.apk`;
  const href=new URL(await page.locator('#apk').getAttribute('href'),page.url());
  assert.equal(href.href,base+file);
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#apk').click()]);
  assert.equal(download.url(),href.href);
  const data=await readFile(await download.path());
  const sha256=createHash('sha256').update(data).digest('hex');
  assert.equal(data.length,metadata.size);
  assert.equal(sha256,metadata.sha256);
  assert.deepEqual(errors,[]);
  const result={site:base,version,products:products.length,regions:regions.length,variants:products.reduce((n,v)=>n+v.variants.length,0),
    anonymousRestrictions:5,installabilityErrors,bytes:data.length,sha256,verifiedAt:new Date().toISOString()};
  await writeFile(join(out,'release.apk'),data);
  // Cross-check the browser UI on Android against this run's public catalog.
  const names = products.map(product => product.name);
  assert(names.every(name => typeof name === 'string' && name.trim().length > 0));
  await writeFile(join(out,'products.json'),JSON.stringify(names));
  await writeFile(join(report,'public.json'),JSON.stringify(result,null,2)+'\n');
  console.log(result);
} finally { await context.close(); }
