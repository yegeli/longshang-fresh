// Run with "npm run build" followed by "node tools/browser/verify-cloud.mjs".
// Install browser dependencies once: npm ci --prefix tools/browser
// Then: cd tools/browser && npx playwright install chromium webkit
// system Chrome is preferred when available. Launch this script from the project root.
// Never accept a target URL or production state. Every run creates its own local
// Worker, empty D1/R2, and independent contexts. No credentials are required.
import assert from 'node:assert/strict';
import { randomUUID, createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, cp, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Miniflare } from 'miniflare';
import { chromium, webkit, devices } from 'playwright';
import { LOCAL_CATALOG } from '../../public/regional-catalog.js';

assert(!process.argv.slice(2).length, 'No URL or other argument accepted. This is a loopback-only test.');
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = join(root, 'qa/online/qa-sync');
await mkdir(out, { recursive: true });
const tmp = await mkdtemp(join(out, 'snapshot-'));
const local = join(tmp, 'site');
const evidence = join(tmp, 'evidence');
const results = {
  started: new Date().toISOString(),
  environment: 'Local Miniflare · isolated D1 and R2 · simulated Sites identities',
  tests: [], screenshots: [], errors: []
};
const accounts = {
  admin: 'fixture-admin', buyer: 'fixture-buyer', other: 'fixture-other'
};
function identity(user) {
  return user ? { 'oai-authenticated-user-id': user, 'oai-authenticated-user-email': user + '@example.test' } : {};
}
function ok(description) {
  results.tests.push(description);
  console.log('✓', description);
}
let worker, origin;
const browsers = [], pages = new Map();
const expectedDenials = new Map();

async function start(bindings = {}) {
  const server = join(local, 'server');
  const config = JSON.parse(await readFile(join(server, 'wrangler.json'), 'utf8'));
  assert.equal(config.main, 'index.js');
  assert(config.d1_databases.some(d => d.binding === 'DB') && config.r2_buckets.some(b => b.binding === 'BUCKET'));
  const modules = ['index.js', ...(await readdir(server, { recursive: true })).filter(f => f !== 'index.js' && f.endsWith('.js'))];
  results.workerEntrySHA256 = createHash('sha256').update(await readFile(join(server, 'index.js'))).digest('hex');
  worker = new Miniflare({
    host: '127.0.0.1', port: 0, cf: false,
    compatibilityDate: config.compatibility_date, compatibilityFlags: config.compatibility_flags,
    modulesRoot: server,
    modules: modules.map(file => ({ type: 'ESModule', path: join(server, file) })),
    assets: { directory: join(local, 'client'), routerConfig: { has_user_worker: true } },
    d1Databases: ['DB'], r2Buckets: ['BUCKET'],
    bindings: { ...bindings, BOOTSTRAP_ADMIN_EMAIL: accounts.admin + '@example.test' },
    outboundService: async () => new Response('External requests disabled in local QA', { status: 502 })
  });
  const base = await worker.ready;
  assert.equal(base.hostname, '127.0.0.1');
  assert.equal(base.protocol, 'http:');
  assert(base.port);
  origin = base.origin;
  const db = await worker.getD1Database('DB');
  const migrations = (await readdir(join(root, 'drizzle'))).filter(f => f.endsWith('.sql')).sort();
  for (const migration of migrations) {
    const sql = await readFile(join(root, 'drizzle', migration), 'utf8');
    const queries = sql.split('--> statement-breakpoint').map(q => q.trim()).filter(Boolean);
    await db.batch(queries.map(q => db.prepare(q)));
  }
  assert.equal((await api(null, 'GET', '/products')).products.length, 0);
  assert.equal((await api(accounts.admin, 'GET', '/session')).role, 'admin');
  assert.equal((await api(accounts.buyer, 'GET', '/session')).role, 'buyer');
  if (!Object.keys(bindings).length) ok(`已在独立 D1 执行 ${migrations.length} 份迁移，空库中创建管理员与普通买家`);
}

async function api(user, method, path, body, expected = 200) {
  const url = new URL('/api/v1' + path, origin);
  assert.equal(url.origin, origin);
  assert(url.pathname.startsWith('/api/v1/'));
  const response = await fetch(url, {
    method, redirect: 'error', signal: AbortSignal.timeout(20000),
    // A rejected write can return before workerd has consumed its request body.
    // Avoid reusing that closing loopback socket for an unrelated next request.
    headers: { ...identity(user), ...(body ? { Origin: origin, 'Content-Type': 'application/json', Connection: 'close' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const value = await response.json();
  const context = `${method} ${path}: ${response.status} ${value.error?.code || ''} ${value.error?.message || ''}`;
  if (Array.isArray(expected)) {
    assert(expected.includes(response.status), context);
    return { status: response.status, ...value };
  }
  assert.equal(response.status, expected, context);
  return value;
}

const { admin, buyer, other } = accounts;
const readStock = async (id = 'millet') => (await api(null, 'GET', '/inventory')).inventories.find(row => row.productId === id);
const readOrder = async id => (await api(buyer, 'GET', '/orders/' + id)).order;
const shopping = async () => (await api(buyer, 'GET', '/me/shopping')).state;
const items = [{ productId: 'millet', variant: 'small', quantity: 1 }];
async function quote(user, rows = items) {
  const request = { items: rows, address: 'gansu' };
  const { quote } = await api(user, 'POST', '/orders/quote', request);
  return { ...request, expectedTotal: quote.total, productVersions: quote.productVersions,
    inventoryVersions: quote.inventoryVersions, idempotencyKey: 'TEST-' + randomUUID() };
}
async function stock(productId, small, batchCode, family = 3) {
  const { version } = await readStock(productId);
  return (await api(admin, 'PUT', '/admin/inventory/' + productId, {
    expectedVersion: version, stocks: { small, family }, batchCode,
    harvestDate: '', note: '本机联调模拟批次', reason: '隔离测试，核对库存扣减与回补'
  })).inventory;
}

// Exercise a separate one-off 6 + 18 rollout with generated, short-lived,
// test-only credentials. Never consult the caller's environment or a hosted DB.
async function migration() {
  const token = randomBytes(32).toString('hex');
  await start({
    REGIONAL_SELECTION_TOKEN: token,
    REGIONAL_SELECTION_EXPIRES_AT: new Date(Date.now() + 600000).toISOString()
  });
  const path = '/maintenance/regional-selection';
  const apply = async (status = 200, requestOrigin = origin, body = '{}') => {
    const response = await fetch(origin + '/api/v1' + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json', Connection: 'close', Origin: requestOrigin, 'X-Selection-Setup-Token': token }, body
    });
    const data = await response.json();
    assert.equal(response.status, status, `Expected ${status}, got ${response.status}: ${data.error?.code || 'unexpected'}`);
    return data;
  };
  await api(admin, 'POST', path, {}, 404);
  await apply(403, 'null');
  await apply(400, origin, '{"seed":true}');
  await apply(409);
  assert.equal((await api(null, 'GET', '/products')).products.length, 0);
  const { products } = await api(admin, 'POST', '/admin/seed', {});
  assert.equal(products.length, 6);
  const apple = products.find(p => p.id === 'jingtai-apple');
  apple.variants[0].price = 4880;
  await api(admin, 'PUT', '/admin/products/jingtai-apple', { product: apple, expectedVersion: apple.version });
  await stock('jingtai-apple', 20, 'QA-LEGACY', 12);
  await stock('pear', 0, 'QA-SOLD-OUT', 0);
  const request = await quote(buyer, [{ productId: 'jingtai-apple', variant: 'small', quantity: 1 }]);
  const { order } = await api(buyer, 'POST', '/orders', request, 201);
  assert.equal(order.subtotal, 4880);
  const originals = (await api(null, 'GET', '/products')).products;
  const stocks = (await api(null, 'GET', '/inventory')).inventories;
  assert.equal(stocks.find(v => v.productId === 'jingtai-apple').stocks.small, 19);
  const applied = await Promise.all([apply(), apply()]);
  assert.deepEqual(applied.map(r => r.replayed).sort(), [false, true]);
  assert.equal(applied[0].seededIds.length, 18);
  assert.deepEqual(applied[0].seededIds, applied[1].seededIds);
  const updated = (await api(null, 'GET', '/products')).products;
  const inventories = (await api(null, 'GET', '/inventory')).inventories;
  assert.equal(updated.length, 24);
  assert.equal(inventories.length, 24);
  const templates = new Set(LOCAL_CATALOG.map(p => p.id));
  assert.deepEqual(new Set(updated.map(p => p.id)), templates);
  for (const product of originals) {
    assert.deepEqual(updated.find(v => v.id === product.id), product);
    assert.deepEqual(inventories.find(v => v.productId === product.id), stocks.find(v => v.productId === product.id));
  }
  assert.deepEqual(await readOrder(order.id), order);
  for (const id of applied[0].seededIds) {
    assert(!originals.some(p => p.id === id));
    const inventory = inventories.find(row => row.productId === id);
    assert.deepEqual(inventory.stocks, { small: 20, family: 12 });
    assert(inventory.configured && inventory.batchId);
    const { events } = await api(admin, 'GET', '/admin/inventory/' + id + '/history');
    assert.equal(events.length, 1);
    assert.equal(events[0].action, 'adjusted');
  }
  const next = await quote(buyer);
  await api(buyer, 'POST', '/orders', next, 201);
  const after = await readStock();
  assert.equal(after.stocks.small, 19);
  assert.equal((await apply()).replayed, true);
  assert.deepEqual(await readStock(), after);
  results.migration = { originalCount: originals.length, inserted: applied[0].seededIds.length, inventoryEvents: 18,
    existingRowsUnchanged: true, existingOrderUnchanged: true, concurrentReplayCount: 1, unchangedAfterSale: true };
  ok('独立 6+18 迁移并发只执行一次，原 6 款的改价、售罄、未备货和旧单保持不变。新增库存每款 20/12 份，模拟下单后重试不重置');
  await worker.dispose();
  worker = null;
}

async function catalog() {
  assert.equal(LOCAL_CATALOG.length, 24);
  for (const product of LOCAL_CATALOG) {
    await api(admin, 'PUT', '/admin/products/' + product.id, { product, expectedVersion: 0 });
  }
  const products = (await api(null, 'GET', '/products')).products;
  assert.equal(products.length, 24);
  assert.equal(new Set(products.map(p => p.category)).size, 6);
  for (const product of LOCAL_CATALOG) {
    const saved = products.find(p => p.id === product.id);
    assert.equal(saved.image, product.image);
    assert.deepEqual(saved.variants, product.variants);
  }
  const directory = await api(null, 'GET', '/storefront');
  assert.equal(directory.shops.length, 1);
  assert.equal(directory.regions.length, 9);
  assert.equal(new Set(directory.regions.flatMap(r => r.productIds)).size, 24);
  const inventories = (await api(null, 'GET', '/inventory')).inventories;
  assert.equal(inventories.length, products.length);
  assert(inventories.every(item => !item.configured && item.stocks.small === 0 && item.stocks.family === 0));
  await api(buyer, 'POST', '/orders/quote', { items, address: 'gansu' }, 409);
  await api(buyer, 'GET', '/admin/inventory', undefined, 403);
  await api(null, 'GET', '/orders', undefined, 401);
  ok('24 款商品及 48 个规格经真实管理 API 写入，未配库存为零，禁止报价和越权查询');
  for (const product of products.filter(product => product.id !== 'millet')) {
    await stock(product.id, 5, 'QA-' + product.id);
  }
}

async function device(browser, label, user, options) {
  const context = await browser.newContext({ serviceWorkers: 'block', ...options, locale: 'zh-CN', reducedMotion: 'reduce' });
  // Only the loopback Worker receives test identity headers, and only on API requests.
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin) {
      results.errors.push(label + ' unexpected external request ' + url.origin);
      return route.abort();
    }
    if (!user || !url.pathname.startsWith('/api/v1/')) return route.continue();
    const response = await route.fetch({ headers: { ...request.headers(), ...identity(typeof user === 'function' ? user() : user) }, maxRedirects: 0 });
    if (response.status() >= 300 && response.status() < 400) {
      results.errors.push(label + ' API redirected');
      return route.abort();
    }
    return route.fulfill({ response });
  });
  const page = await context.newPage();
  pages.set(label, page);
  page.setDefaultTimeout(45000);
  page.on('pageerror', error => results.errors.push(label + ': ' + error.message));
  page.on('response', response => {
    if (label === 'pwa' && response.status() === 503 && response.fromServiceWorker() && response.request().isNavigationRequest()) return;
    const path = new URL(response.url()).pathname;
    if (response.status() === 404 && response.request().method() === 'GET' && expectedDenials.get(page) === path) {
      expectedDenials.delete(page);
      return;
    }
    if (response.status() >= 400) results.errors.push(label + ' ' + path + ' ' + response.status());
  });
  return page;
}

const action = (page, name) => page.locator('[data-action="' + name + '"]').first();
const textIn = (page, text) => page.getByText(text, { exact: false }).first().waitFor();
async function view(page, path) {
  await page.goto(origin + '/?run=' + randomUUID() + '#/' + path);
  await page.locator('#app[data-page="' + path.split('/')[0] + '"]').waitFor();
  assert.match(await page.locator('#mode-label').innerText(), /云端/);
}
async function manage(page, kind) {
  await page.goto(origin + '/admin');
  await page.locator('#admin-nav [data-view=' + kind + ']').click();
}
async function shot(page, name) {
  await page.locator('#toast.visible, #admin-toast:not([hidden])').first().waitFor({ state: 'hidden' });
  const bad = await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, img => {
      img.loading = 'eager';
      return img.decode().catch(() => {});
    }));
    return [...Array.from(document.images).filter(img => !img.naturalWidth).map(img => img.getAttribute('src')),
      ...Array.from(document.querySelectorAll('html,body,#app')).filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.tagName)];
  });
  assert.deepEqual(bad, [], name + ' has broken images or overflow');
  await page.screenshot({ path: join(evidence, name + '.png'), animations: 'disabled', scale: 'css' });
  results.screenshots.push(name + '.png');
}

async function verifyWeb() {
  const launch = { headless: true, timeout: 90000 };
  const chrome = await chromium.launch({ ...launch, channel: 'chrome' }).catch(() => chromium.launch(launch));
  browsers.push(chrome);
  const safari = await webkit.launch(launch);
  browsers.push(safari);
  results.browsers = { chromium: chrome.version(), webkit: safari.version() };
  const desktop = { viewport: { width: 1440, height: 980 } };
  const manager = await device(chrome, 'merchant', admin, desktop);
  let current = buyer;
  const web = await device(chrome, 'web', () => current, desktop);
  const android = await device(chrome, 'android', buyer, devices['Pixel 7']);
  const iphone = await device(safari, 'iphone', buyer, devices['iPhone 16']);
  const outsider = await device(chrome, 'other', other, devices['Pixel 5']);
  const handhelds = [android, iphone];
  const productPage = 'product/millet';
  const gate = '[data-action=checkout]';
  const variant = '[data-action=variant][data-variant=small]';
  const listing = '[data-action=edit-inventory][data-id=millet]';
  const price = '11.60';
  const expected = 1160;
  await view(web, 'specialties');
  await web.locator('.catalog-grid .catalog-card').first().waitFor();
  assert.equal(await web.locator('.catalog-grid .catalog-card').count(), 24);
  await shot(web, '01-web-catalog');
  for (const page of handhelds) {
    await view(page, productPage);
    await textIn(page, '尚未设置库存');
    assert(await page.locator(gate).isDisabled());
    assert(await action(page, 'x-add-cart').isDisabled());
  }
  await shot(iphone, '02-ios-unconfigured');
  ok('桌面目录显示 24 款，两个独立手机会话均显示待备货且不能加购下单');

  await manage(manager, 'inventory');
  await manager.locator(listing).click();
  for (const [name, value] of Object.entries({
    small: '5', family: '3', batchCode: 'QA-MILLET-A', note: '隔离验收用的模拟批次', reason: '核实跨设备交易扣减与取消回补'
  })) await manager.locator('#inventory-form [name=' + name + ']').fill(value);
  await manager.locator('#inventory-form [type=submit]').click();
  await manager.locator('#inventory-form').waitFor({ state: 'hidden' });
  const initialStock = await readStock();
  assert.deepEqual(initialStock.stocks, { small: 5, family: 3 });
  assert.equal(initialStock.batchCode, 'QA-MILLET-A');
  const oldQuote = await quote(buyer);
  await manager.locator('#admin-nav [data-view=products]').click();
  await manager.locator('[data-action=edit-product][data-id=millet]').click();
  await manager.locator('#product-form [name=smallPrice]').fill(price);
  await manager.locator('#product-form [type=submit][value=published]').click();
  await manager.locator('#product-form').waitFor({ state: 'hidden' });
  const millet = (await api(null, 'GET', '/products')).products.find(p => p.id === 'millet');
  assert.equal(millet.variants[0].price, expected);
  assert.notEqual(oldQuote.expectedTotal, expected + 600);
  await api(buyer, 'POST', '/orders', oldQuote, 409);
  assert.deepEqual(await readStock(), initialStock);
  await view(web, productPage);
  for (const page of handhelds) {
    const opened = await page.evaluate(() => performance.timeOrigin);
    // Explicit refresh on one phone and a simulated resume event on the other.
    if (page === iphone) await page.locator('#catalog-sync [data-action=refresh-cloud]:enabled').tap();
    else await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.locator(variant).filter({ hasText: '11.60' }).waitFor();
    assert.equal(await page.evaluate(() => performance.timeOrigin), opened);
  }
  for (const page of [web, ...handhelds]) {
    const displayed = page.locator(variant);
    assert.match(await displayed.innerText(), /11\.60/);
    assert.match(await displayed.innerText(), /可售 5 份/);
    assert(await page.locator(gate).isEnabled());
    assert.match(await page.locator('.stock-panel').innerText(), /QA-MILLET-A/);
  }
  await shot(android, '03-android-price-stock');
  ok('桌面后台设置批次并改价后，桌面重进、Android 模拟恢复焦点、WebKit 手动刷新均读取 11.60 元和 5 份余量，原报价提交被拒绝且未扣库存');

  const [savedCart] = await Promise.all([
    android.waitForResponse(response => new URL(response.url()).pathname.endsWith('/me/shopping')
      && response.request().method() === 'PUT' && response.ok() && response.request().postDataJSON().state.cart.length === 1),
    action(android, 'x-add-cart').tap()
  ]);
  assert.equal((await savedCart.json()).state.cart[0].productId, 'millet');
  assert.equal((await shopping()).cart[0]?.productId, 'millet');
  await view(iphone, 'cart');
  await iphone.locator('[data-action=x-cart-checkout]:enabled').waitFor();
  assert.match(await iphone.locator('.cart-estimate').innerText(), /17\.60/);
  await shot(iphone, '04-ios-shared-cart');
  await action(iphone, 'x-cart-checkout').tap();
  await iphone.locator('[data-action=x-cart-submit]:enabled').waitFor();
  const [placed] = await Promise.all([
    iphone.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/orders' && r.request().method() === 'POST'),
    action(iphone, 'x-cart-submit').tap()
  ]);
  assert.equal(placed.status(), 201);
  const submitted = placed.request().postDataJSON();
  const { order } = await placed.json();
  assert.equal(order.total, 1760);
  assert.equal(order.items[0].unitPrice, expected);
  assert.equal(order.items[0].batchCode, 'QA-MILLET-A');
  await iphone.locator('.order-detail-page').waitFor();
  assert.deepEqual((await shopping()).cart, []);
  assert.deepEqual((await readStock()).stocks, { small: 4, family: 3 });
  await shot(iphone, '05-ios-order');
  const replay = await api(buyer, 'POST', '/orders', submitted);
  assert(replay.replayed);
  assert.equal(replay.order.id, order.id);
  assert.equal((await readStock()).stocks.small, 4);
  assert.equal((await api(buyer, 'GET', '/orders')).orders.length, 1);
  ok('Android 视口加购，iPhone 视口从云购物车下单，运费 6 元，扣减 1 份。重放原请求不重单、不重复扣库存');

  await view(web, 'orders');
  await web.locator('[data-action=order-detail][data-id="' + order.id + '"]').waitFor();
  await shot(web, '06-web-buyer-order');
  await android.locator('#catalog-sync [data-action=refresh-cloud]:enabled').tap();
  await android.locator(variant).filter({ hasText: '可售 4 份' }).waitFor();
  await view(outsider, 'orders');
  await outsider.locator('.orders-page').waitFor();
  assert.doesNotMatch(await outsider.locator('#app').innerText(), new RegExp(order.id));
  assert.deepEqual((await api(other, 'GET', '/orders')).orders, []);
  await api(other, 'GET', '/orders/' + order.id, undefined, 404);
  await api(other, 'POST', '/orders/' + order.id + '/cancel', { expectedVersion: order.version }, 404);
  assert.equal((await readOrder(order.id)).status, 'created');
  ok('同账号桌面端看到订单，另一台手机看到库存变化，不同买家看不到订单且无权取消');

  await manage(manager, 'orders');
  await manager.locator('.order-id[data-action=open-order][data-id="' + order.id + '"]').click();
  await manager.locator('#ship-form [name=carrier]').fill('演示物流');
  await manager.locator('#ship-form [name=tracking]').fill('DEMO-SYNC-01');
  const [shipment] = await Promise.all([
    manager.waitForResponse(r => new URL(r.url()).pathname.endsWith('/ship')),
    manager.locator('#ship-form button[type=submit]').click()
  ]);
  assert(shipment.ok());
  assert.equal((await readOrder(order.id)).fulfillment.tracking, 'DEMO-SYNC-01');
  await shot(manager, '07-web-shipped');
  await view(android, 'order/' + order.id);
  await textIn(android, 'DEMO-SYNC-01');
  await shot(android, '08-android-tracking');
  await action(android, 'receive-order').tap();
  await action(android, 'confirm-receive').tap();
  await textIn(android, '已完成');
  await iphone.locator('#catalog-sync [data-action=refresh-cloud]:enabled').tap();
  await textIn(iphone, '已完成');
  await shot(iphone, '09-ios-received');
  assert.equal((await readOrder(order.id)).receipt.status, 'received');
  assert.equal((await readStock()).stocks.small, 4);
  ok('桌面后台发货，Android 视口读取运单并确认收货，WebKit 原页刷新出现已完成，库存保持不变');

  await view(android, productPage);
  await action(android, 'checkout').tap();
  await android.locator('[data-action=submit]:enabled').waitFor();
  const [response] = await Promise.all([
    android.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/orders' && r.request().method() === 'POST'),
    action(android, 'submit').tap()
  ]);
  assert.equal(response.status(), 201);
  const next = (await response.json()).order;
  assert.notEqual(next.id, order.id);
  assert.equal((await readStock()).stocks.small, 3);
  await view(iphone, 'order/' + next.id);
  await action(iphone, 'cancel-order').tap();
  await action(iphone, 'confirm-cancel').tap();
  await iphone.locator('.stock-release').waitFor();
  assert.match(await iphone.locator('.stock-release').innerText(), /回补/);
  await shot(iphone, '10-ios-cancelled');
  await view(web, 'order/' + next.id);
  assert.match(await web.locator('.stock-release').innerText(), /同批次库存已回补/);
  assert.equal((await readStock()).stocks.small, 4);
  await api(buyer, 'POST', '/orders/' + next.id + '/cancel', { expectedVersion: 1 }, 409);
  assert.equal((await readStock()).stocks.small, 4);
  await manage(manager, 'inventory');
  await manager.locator('#search-inventory [name=query]').fill('会宁黄小米');
  await manager.locator('#search-inventory [type=submit]').click();
  assert.match(await manager.locator('.inventory-counts').innerText(), /4/);
  await shot(manager, '11-web-inventory');
  ok('Android 视口新建第二单，WebKit 跨端取消，桌面端读到同批次回补，重复取消不再增加库存');

  await android.context().setOffline(true);
  await android.locator('#catalog-sync.sync-error').waitFor();
  assert.match(await android.locator('#catalog-sync').innerText(), /网络已断开/);
  await shot(android, '12-android-disconnected');
  await android.context().setOffline(false);
  await android.locator('#catalog-sync:not(.sync-error) [data-action=refresh-cloud]:enabled').waitFor();
  await android.locator('.stock-release').waitFor();
  assert.match(await android.locator('.stock-release').innerText(), /回补/);
  ok('模拟断网明确提示暂停同步，恢复网络后原订单页读取到 WebKit 取消结果');

  // The deep-link lookup is expected to fail under the new account. Wait for
  // it before navigating away, so that a slow denial cannot race the next page.
  const detail = '/api/v1/orders/' + next.id;
  expectedDenials.set(web, detail);
  current = other;
  const [denied] = await Promise.all([
    web.waitForResponse(r => new URL(r.url()).pathname === detail && r.request().method() === 'GET'),
    web.locator('#catalog-sync [data-action=refresh-cloud]:enabled').click()
  ]);
  assert.equal(denied.status(), 404);
  const deniedBody = await denied.json();
  assert.equal(deniedBody.error?.code, 'not_found');
  assert(!deniedBody.order && !JSON.stringify(deniedBody).includes(next.id));
  assert.equal(expectedDenials.size, 0);
  await web.locator('.order-detail-page').waitFor({ state: 'detached' });
  assert(!(await web.locator('#app').innerText()).includes(next.id));
  await view(web, 'orders');
  await web.locator('.orders-page').waitFor();
  assert.equal(await web.locator('.order-card').count(), 0);
  current = buyer;
  await web.locator('#catalog-sync [data-action=refresh-cloud]:enabled').click();
  await web.locator('[data-action=order-detail][data-id="' + next.id + '"]').waitFor();
  assert.equal(await web.locator('.order-card').count(), 2);
  ok('同一浏览器切换账号后原订单被清除，旧详情链接返回 404，切回后读回本账号的两单');

  for (const page of [web, ...handhelds]) {
    assert.deepEqual(await page.evaluate(() => ['orders', 'cart'].map(key => localStorage.getItem('longshang-demo-' + key + '-v1'))), [null, null]);
  }
  assert.deepEqual(results.errors, []);
  results.orders = { shipped: order.id, cancelled: next.id };
}

async function verifyInstall(browser) {
  // Exercise the actual shop worker in a separate anonymous browser profile.
  const phone = await device(browser, 'pwa', null, { ...devices['Pixel 7'], serviceWorkers: 'allow' });
  await view(phone, 'specialties');
  await phone.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
  const manifest = await phone.evaluate(async () => {
    const href = document.querySelector('link[rel=manifest]').href;
    if (new URL(href).origin !== location.origin) throw new Error('Unexpected manifest URL');
    const response = await fetch(href);
    const data = await response.json();
    const icons = await Promise.all(data.icons.map(async icon => {
      const url = new URL(icon.src, href);
      if (url.origin !== location.origin) throw new Error('Unexpected icon URL');
      const img = new Image();
      img.src = url.href;
      await img.decode();
      return img.naturalWidth + 'x' + img.naturalHeight;
    }));
    return { start: new URL(data.start_url, href).href, display: data.display, icons };
  });
  assert.equal(new URL(manifest.start).origin, origin);
  assert.equal(manifest.display, 'standalone');
  assert(manifest.icons.includes('192x192') && manifest.icons.includes('512x512'));
  await phone.goto(manifest.start);
  await phone.locator('#app[data-page=home]').waitFor();
  assert.equal(await phone.evaluate(() => navigator.serviceWorker.controller?.scriptURL), origin + '/shop-worker.js');
  assert.deepEqual(await phone.evaluate(() => caches.keys()), []);
  await phone.context().setOffline(true);
  const fallback = await phone.reload();
  assert(fallback.fromServiceWorker());
  assert.equal(fallback.status(), 503);
  assert.equal(fallback.headers()['cache-control'], 'no-store');
  await textIn(phone, '暂时连不上商城');
  await shot(phone, '14-android-offline-start');
  await phone.context().setOffline(false);
  await phone.getByRole('button', { name: '重新连接' }).tap();
  await phone.locator('#app[data-page=home]').waitFor();
  assert.match(await phone.locator('#mode-label').innerText(), /云端/);
  assert.deepEqual(await phone.evaluate(() => caches.keys()), []);
  ok('独立 Chromium 手机会话读取安装清单与两种图标，经启动地址打开并由商城 Service Worker 接管，离线重开提示重试，联网成功返回云端主页');

  // Source-only builds omit the release artifact. In those builds, verify the
  // documented fallback instead of displaying a download that cannot succeed.
  const hasRelease = (await readdir(join(local, 'client'), { recursive: true })).includes('downloads/android.json');
  const metadata = '/downloads/android.json';
  // A missing file can be an empty 200 from this local router. WebKit does
  // not retain response bodies of length zero, so measure it independently.
  const probe = await fetch(origin + metadata, { redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (hasRelease) assert.equal(probe.status, 200);
  else if (probe.status === 200) assert.equal((await probe.arrayBuffer()).byteLength, 0);
  else assert.equal(probe.status, 404);
  const info = hasRelease ? await probe.json() : null;
  for (const [client, device, filename] of [[pages.get('iphone'), 'ios', '15-ios-install'], [phone, 'android', '16-android-install']]) {
    if (probe.status === 404) expectedDenials.set(client, metadata);
    const [release] = await Promise.all([
      client.waitForResponse(r => new URL(r.url()).pathname === metadata),
      client.goto(origin + '/install.html')
    ]);
    assert.equal(release.status(), probe.status);
    if (hasRelease) assert.deepEqual(await release.json(), info);
    assert.equal(expectedDenials.size, 0);
    await client.locator('[data-device=' + device + '][aria-pressed=true]').waitFor();
    await client.locator('#' + device).waitFor();
    if (device === 'ios') await textIn(client, '添加到主屏幕');
    else if (hasRelease) {
      await client.locator('#apk[href]').waitFor();
      const apk = new URL(await client.locator('#apk').getAttribute('href'), client.url());
      assert.equal(apk.origin, origin);
      assert.match(apk.pathname, /^\/downloads\/[\w.-]+\.apk$/);
      const response = await fetch(apk, { redirect: 'error', signal: AbortSignal.timeout(30000) });
      assert.equal(response.status, 200);
      const payload = await response.arrayBuffer();
      assert.equal(payload.byteLength, info.size);
      const digest = createHash('sha256').update(new Uint8Array(payload)).digest('hex');
      assert.equal(digest, info.sha256);
      assert.equal(await client.locator('#digest').textContent(), digest);
    } else {
      await textIn(client, '暂时无法读取安装包信息');
      assert(!(await client.locator('#apk').isVisible()));
    }
    await shot(client, filename);
    const alternate = device === 'ios' ? 'android' : 'ios';
    await client.locator('[data-device=' + alternate + ']').tap();
    await client.locator('#' + alternate).waitFor();
    assert(!(await client.locator('#' + device).isVisible()));
  }
  ok(hasRelease ? '手机安装页按设备选择说明并可切换，从本地下载的 APK 字节数和 SHA-256 与发布信息一致'
    : '手机安装页按设备选择说明并可切换，本次源码构建无 APK，下载按钮已隐藏并提示可安装网页应用');
}

async function contention() {
  await stock('millet', 1, 'QA-LAST');
  const contenders = [buyer, other];
  const invoices = await Promise.all(contenders.map(id => quote(id)));
  const attempts = await Promise.all(invoices.map((invoice, i) =>
    api(contenders[i], 'POST', '/orders', invoice, [201, 409])));
  assert.deepEqual(attempts.map(v => v.status).sort(), [201, 409]);
  assert.equal((await readStock()).stocks.small, 0);
  await api(buyer, 'POST', '/orders/quote', { items, address: 'gansu' }, 409);
  const phone = pages.get('android');
  await view(phone, 'product/millet');
  await textIn(phone, '该规格暂时缺货');
  assert(await action(phone, 'checkout').isDisabled());
  assert(await action(phone, 'x-add-cart').isDisabled());
  await shot(phone, '13-android-sold-out');
  await phone.locator('[data-action=variant][data-variant=family]').tap();
  assert(await action(phone, 'checkout').isEnabled());
  assert(await action(phone, 'x-add-cart').isEnabled());
  ok('小规格售罄后拒绝报价并禁用加购、下单，切换到还有库存的规格可正常购买');
  const index = attempts.findIndex(r => r.status === 201);
  const order = attempts[index].order;
  assert.equal(order.items[0].batchCode, 'QA-LAST');
  const history = async () => (await api(admin, 'GET', '/admin/inventory/millet/history')).events;
  assert.equal((await history()).filter(e => e.orderId === order.id && e.action === 'reserved').length, 1);
  const cancellations = await Promise.all([1, 2].map(() =>
    api(contenders[index], 'POST', '/orders/' + order.id + '/cancel', { expectedVersion: order.version }, [200, 409])));
  assert.deepEqual(cancellations.map(r => r.status).sort(), [200, 409]);
  assert.equal((await readStock()).stocks.small, 1);
  assert.equal((await history()).filter(e => e.orderId === order.id && e.action === 'released').length, 1);
  ok('最后 1 份两个买家同时下单，仅 1 个成功，重复并发取消仅回补 1 份');

  const combined = await quote(buyer, [...items, { productId: 'pear', variant: 'family', quantity: 2 }]);
  const double = await Promise.all([1, 2].map(() => api(buyer, 'POST', '/orders', combined, [200, 201])));
  assert.deepEqual(double.map(r => r.status).sort(), [200, 201]);
  assert.equal(double[0].order.id, double[1].order.id);
  assert.equal((await readStock()).stocks.small, 0);
  assert.equal((await readStock('pear')).stocks.family, 1);
  const replacement = await stock('millet', 9, 'QA-REPLACEMENT');
  const next = double[0].order;
  const cancelled = await api(buyer, 'POST', '/orders/' + next.id + '/cancel', { expectedVersion: next.version });
  assert.equal(cancelled.order.stockRelease.status, 'review');
  assert.deepEqual(await readStock(), replacement);
  assert.equal((await readStock('pear')).stocks.family, 1);
  assert.equal((await history()).filter(e => e.orderId === next.id && e.action === 'release_review').length, 1);
  ok('双商品同幂等键并发提交只扣一次，任一批次变化后取消整单转人工核对，两款均未自动回补');
}

try {
  const source = join(root, 'dist');
  await mkdir(evidence);
  await cp(join(source, 'server'), join(local, 'server'), { recursive: true });
  await cp(join(source, 'client'), join(local, 'client'), { recursive: true });
  results.buyerSHA256 = createHash('sha256').update(await readFile(join(local, 'client', 'app.js'))).digest('hex');
  await migration();
  await start();
  await api(admin, 'POST', '/maintenance/regional-selection', {}, 404);
  await catalog();
  await verifyWeb();
  await contention();
  await verifyInstall(browsers[0]);
  assert.deepEqual(results.errors, []);
  results.finished = new Date().toISOString();
  for (const file of results.screenshots) await cp(join(evidence, file), join(out, file));
  await writeFile(join(out, 'result.json'), JSON.stringify(results, null, 2) + '\n');
  console.log('Local cloud workflow passed. Screenshots and report in', out);
} catch (error) {
  for (const [label, page] of pages) {
    console.error(label, new URL(page.url()).hash, (await page.locator('body').innerText({ timeout: 1200 }).catch(() => '')).slice(0, 135));
    await page.screenshot({ path: join(out, 'failure-' + label + '.png'), scale: 'css', timeout: 3000 }).catch(() => {});
  }
  console.error(results.errors.slice(0, 4));
  throw error;
} finally {
  await Promise.allSettled(browsers.map(browser => browser.close()));
  try { await worker?.dispose(); }
  finally { await rm(tmp, { recursive: true, force: true }); }
}
