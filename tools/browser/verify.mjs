// Use temporary Playwright profiles only. Never point this test at a live shop.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createStaticServer } from '../../scripts/server.mjs';
import { LOCAL_CATALOG } from '../../public/regional-catalog.js';

const dist = new URL('../../qa/distribution/web/', import.meta.url);
const installable = new URL('../installable/', dist);
const report = fileURLToPath(new URL('../../qa/browser/', import.meta.url));
const errors = [];
const results = [];
const cartKey = 'longshang-demo-cart-v1';
const ordersKey = 'longshang-demo-orders-v1';
const libraryKey = 'longshang-demo-library-v1';
const pictures = [];
const check = description => {
  results.push(description);
  console.log('✓ ' + description);
};

await mkdir(report, { recursive: true });
const launch = { headless: true, timeout: 90000 };
const browser = process.env.CHROME_PATH
  ? await chromium.launch({ ...launch, executablePath: process.env.CHROME_PATH })
  : await chromium.launch({ ...launch, channel: 'chrome' }).catch(() => chromium.launch(launch));
const servers = [];
async function listen(root) {
  const server = await createStaticServer({ root });
  servers.push(server);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + server.address().port + '/';
}

async function scenario(base, kind, width, height, run) {
  const mobile = width < 700;
  const context = await browser.newContext({
    viewport: { width, height }, locale: 'zh-CN', reducedMotion: 'reduce',
    hasTouch: mobile, isMobile: mobile
  });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    const local = url.href.startsWith(base) || ['blob:', 'data:'].includes(url.protocol);
    if (!local || (kind !== 'source' && url.pathname.includes('/api/'))) {
      errors.push('Unexpected request in ' + kind + ': ' + url.href);
      return route.abort();
    }
    return route.continue();
  });
  // Capture only the proposed payload. Never send shares or modify the real clipboard.
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: data => { window.testShare = data; return Promise.resolve(); } });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(kind + ': ' + error.message));
  page.on('response', response => {
    if (response.status() >= 400 && !(kind === 'source' && response.status() === 404 &&
      new URL(response.url()).pathname === '/api/v1/session')) errors.push(response.url() + ' ' + response.status());
  });
  const get = selector => page.locator(selector);
  const tap = selector => mobile ? get(selector).first().tap() : get(selector).first().click();
  const action = name => tap('[data-action="' + name + '"]');
  const at = name => get('#app[data-page="' + name + '"]').waitFor({ state:'visible' });
  const go = async route => {
    await page.goto(base + 'index.html#/' + route);
    await at(route.split('/')[0]);
  };
  const storage = key => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), key);
  const capture = async name => {
    await get('#toast.visible, #admin-toast:not([hidden])').first().waitFor({state:'hidden', timeout:7000});
    const problems = await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, img => {
        img.loading = 'eager';
        return img.decode().catch(() => {});
      }));
      const bad = Array.from(document.images).filter(img => !img.naturalWidth).map(img => img.getAttribute('src'));
      for (const node of document.querySelectorAll('html,body,#app,.workspace')) {
        if (node.scrollWidth > node.clientWidth + 1) bad.push(node.id || node.tagName);
      }
      return bad;
    });
    assert.deepEqual(problems, [], 'Missing images or overflow in ' + name);
    const filename = kind + '-' + name + '.png';
    await page.screenshot({ path: join(report, filename), animations:'disabled' });
    pictures.push(filename);
  };
  try {
    await run({ page, base, get, tap, action, at, go, storage, capture });
    assert.deepEqual(errors, []);
  } catch (error) {
    await page.screenshot({ path: join(report, 'failure-' + kind + '.png') }).catch(() => {});
    console.error(kind, page.url(), errors.slice(0,6));
    throw error;
  } finally {
    await context.close();
  }
}

async function desktop({ page, go, at, get, action, tap, storage, capture }) {
  await go('home');
  assert.equal(await get('.category-shortcut').count(), 6);
  assert.equal(await get('.hero-buy').getAttribute('data-product'), 'jingtai-apple');
  await capture('home');
  await tap('[data-action=cover-shift][data-direction="1"]');
  assert.equal(await get('.hero-buy').getAttribute('data-product'), 'millet');
  await tap('[data-action=cover-index][data-index="2"]');
  await capture('cover');
  await tap('#desktop-nav [data-route=specialties]');
  await at('specialties');
  const cards = get('.catalog-grid .catalog-card');
  assert.equal(await cards.count(), 24);
  assert.equal(await get('#specialty-region option').count(), 10);
  await capture('catalog');
  const products = await cards.evaluateAll(rows => rows.map(card => ({
    id: card.querySelector('.card-view').dataset.product,
    photo: card.querySelector('img').getAttribute('src')
  })));
  assert.deepEqual(new Map(products.map(it => [it.id,it.photo])), new Map(LOCAL_CATALOG.map(it => [it.id,it.image])));
  check('桌面轮播、6 个品类、9 个产区与 24 张商品图');
  const choose = (field, value) => get('#specialty-' + field).selectOption(value);
  await choose('price', 'under20');
  await choose('sort', 'price-asc');
  await get('#specialty-stock').check();
  const prices = await cards.locator('.card-add').evaluateAll(buttons => buttons.map(btn => Number(btn.dataset.price)));
  assert(prices.length > 1 && prices.every((price,i) => price < 2000 && (i === 0 || price >= prices[i-1])));
  await choose('region', 'gansu-huining');
  assert.equal(await cards.count(), 1);
  await tap('.card-view[data-product=millet]');
  await at('product');
  assert(await page.evaluate(() => window.longshangBack()));
  await at('specialties');
  assert.equal(await get('#specialty-region').inputValue(), 'gansu-huining');
  assert.equal(await get('#specialty-sort').inputValue(), 'price-asc');
  assert(await get('#specialty-stock').isChecked());
  await action('x-reset-search');
  await get('#specialty-search input[name=keyword]').fill('洋芋');
  await get('#specialty-search [type=submit]').click();
  assert.equal(await cards.count(), 1);
  assert.equal(await cards.locator('.card-view').getAttribute('data-product'), 'potato');
  await tap('#desktop-nav [data-route=home]');
  await at('home');
  await tap('.category-shortcut[data-route="specialties/grain"]');
  await get('#app[data-page=specialties] [data-category=grain][aria-pressed=true]').waitFor();
  assert.equal(await cards.count(), 4);
  assert.equal(await get('#specialty-search input[name=keyword]').inputValue(), '');
  check('组合筛选、排序、洋芋别名、详情返回与首页重新选类');
  await tap('.card-add[data-product=millet]');
  await tap('.card-save[data-product=millet]');
  assert.equal((await storage(cartKey))[0].productId, 'millet');
  assert.deepEqual((await storage(libraryKey)).favorites, ['millet']);
  await tap('.header-cart');
  await at('cart');
  await capture('cart');
  await tap('#desktop-nav [data-route=regions]');
  await at('regions');
  await capture('regions');
  assert.equal(await get('#app img[src*="/region-"]').count(), 9);
  await get('#header-query').fill('陇南');
  await get('#header-query').press('Enter');
  await at('search');
  assert.match(await get('#app').innerText(), /陇南核桃/);
  check('快捷加购、卡片收藏、产区图与全站检索');
}

async function purchase({ page, base, go, at, get, tap, action, storage, capture }) {
  await go('home');
  await capture('home');
  await tap('#tabbar [data-route=specialties]');
  await at('specialties');
  await tap('[data-action=x-category][data-category=grain]');
  await get('[data-category=grain][aria-pressed=true]').waitFor();
  await capture('grain');
  await tap('.card-view[data-product=millet]');
  await at('product');
  await action('zoom-product');
  await get('.zoomed-product').waitFor();
  assert(await page.evaluate(() => window.longshangBack()));
  assert.equal(await get('[role=dialog]').count(), 0);
  await tap('[data-variant=family]');
  await tap('[data-action=quantity][data-delta="1"]');
  await action('share-product');
  const shared = await page.evaluate(() => window.testShare);
  assert.match(shared.text, /会宁黄小米.*双袋装.*18\.90/s);
  assert.equal(shared.url, undefined);
  await action('x-favorite');
  await action('x-add-cart');
  await page.locator('#app').evaluate(app => { app.scrollTop = 0; });
  await capture('product');
  await tap('.purchase-bar [data-route=cart]');
  await at('cart');
  await page.reload();
  await get('input[data-cart-select="millet::family"]:checked').waitFor({ state:'attached' });
  const cart = await storage(cartKey);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].quantity, 2);
  assert.deepEqual((await storage(libraryKey)).favorites, ['millet']);
  assert.match(await get('.cart-estimate').innerText(), /43\.80/);
  await action('address');
  await tap('[data-address=other]');
  assert(await get('[data-action=x-cart-checkout]').isDisabled());
  await action('address');
  await tap('[data-address=shaanxi]');
  assert.match(await get('.cart-estimate').innerText(), /47\.80/);
  await capture('cart');
  check('触屏选规格、查看大图、拦截分享、收藏、加购、刷新持久化与配送限制');
  await action('x-cart-checkout');
  await at('cart-checkout');
  await capture('checkout');
  await action('x-cart-submit');
  await at('order');
  const orderUrl = page.url();
  await page.reload();
  await at('order');
  const orders = await storage(ordersKey);
  assert.equal(orders.length, 1);
  const order = orders[0];
  assert.equal(order.total, 4780);
  assert.equal(order.quantity, 2);
  assert.equal(order.shipping, 1000);
  assert.equal(order.items[0].variant, 'family');
  assert.equal((await storage(cartKey) || []).length, 0);
  await capture('order');
  assert(await page.evaluate(() => window.longshangBack()));
  await at('orders');
  check('模拟结算、运费只计一次、清车、订单持久化与返回订单列表');
  await page.goto(base + 'admin.html');
  await tap('#admin-nav [data-view=orders]');
  assert.equal((await storage(ordersKey)).length, 1, 'Opening management may not add samples to buyer history');
  await tap('[data-action=open-order][data-id="' + order.id + '"]');
  await get('#ship-form [name=carrier]').fill('演示物流');
  await get('#ship-form [name=tracking]').fill('DEMO-LOCAL-TEST');
  await tap('#ship-form button[type=submit]');
  await page.waitForFunction(({key,id}) => JSON.parse(localStorage.getItem(key)).some(
    item => item.id === id && item.fulfillment?.tracking === 'DEMO-LOCAL-TEST'
  ), { key:ordersKey, id:order.id });
  await capture('admin');
  await page.goto(orderUrl);
  await at('order');
  await action('receive-order');
  await action('confirm-receive');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))[0].receipt?.status === 'received', ordersKey);
  await action('aftersale');
  await at('aftersale');
  await get('#reason').selectOption({index:1});
  await get('#description').fill('演示检查，核实商品的外包装与规格。');
  await tap('#aftersale-form [type=submit]');
  await get('[data-action=withdraw-after]').first().waitFor();
  await capture('after');
  await action('withdraw-after');
  await action('confirm-withdraw');
  assert.equal((await storage(ordersKey))[0].afterSale.status, 'withdrawn');
  check('商家后台发货、买家收货、发起并撤回售后');
  await go('product/bailan-melon');
  await action('checkout');
  await at('checkout');
  await action('submit');
  await at('order');
  await action('cancel-order');
  await action('confirm-cancel');
  const updated = await storage(ordersKey);
  assert.equal(updated.length, 2);
  assert.equal(updated[0].status, 'cancelled');
  assert.equal(updated[1].id, order.id);
  check('单品直购与取消，已收货的原订单不受影响');
}

async function narrow({ page, go, at, get, tap, capture }) {
  await go('home');
  await capture('home');
  await tap('.category-shortcut[data-route="specialties/snack"]');
  await at('specialties');
  assert.equal(await get('.catalog-grid .catalog-card').count(), 3);
  await capture('catalog');
  await tap('.card-view[data-product=lily-pastry]');
  await at('product');
  await capture('product');
  await page.evaluate(() => { location.hash = '/__proto__'; });
  await get('.empty-orders [data-action=go-home]').waitFor();
  await tap('[data-action=go-home]');
  await at('home');
  assert.equal(await page.evaluate(() => window.longshangBack()), false);
  check('320 像素窄屏、分类深链、未知路由恢复和原始网页入口');
  await page.goto(new URL('admin.html', page.url()).href);
  await tap('#admin-nav [data-view=orders]');
  await get('[data-action=open-order][data-id="DEMO-SAMPLE-001"]').first().waitFor();
  await go('orders');
  assert.equal(await get('.order-card-header').filter({ hasText:'后台示例订单' }).count(), 3);
  await capture('orders');
  check('空后台示例带明确标记，已有订单时不追加示例');
}

// Exercise the actual exported scripts and touch controls, including every
// image and SKU. UI totals must match independently known delivery fees.
async function allPacks({ page, base, go, get, at, tap, action, storage }) {
  const rows = [];
  for (const product of LOCAL_CATALOG) {
    for (const variant of product.variants) {
      const small = variant.id === 'small';
      const shipping = small ? 600 : 1000;
      const address = small ? 'gansu' : 'shaanxi';
      const total = variant.price + shipping;
      await go('specialties/' + product.category);
      await tap('.catalog-grid .card-view[data-product="' + product.id + '"]');
      await at('product');
      const image = await get('.detail-image img').evaluate(async img => {
        await img.decode();
        return [img.naturalWidth,img.naturalHeight,img.getAttribute('src')];
      });
      assert.deepEqual(image, [800,800,product.image]);
      await tap('[data-action=variant][data-variant="' + variant.id + '"]');
      await get('[data-action=variant][data-variant="' + variant.id + '"][aria-pressed=true]').waitFor();
      await tap('.purchase-bar [data-action=x-add-cart]');
      await tap('.purchase-bar [data-route=cart]');
      await at('cart');
      const cart = await storage(cartKey);
      assert.equal(cart.length, 1);
      assert.deepEqual([cart[0].productId,cart[0].quantity,cart[0].variant], [product.id,1,variant.id]);
      await tap('.cart-estimate');
      await tap('[data-action=select-address][data-address="' + address + '"]');
      await get('#modal-root [role=dialog]').waitFor({state:'hidden'});
      const expected = (total / 100).toFixed(2);
      assert((await get('.cart-estimate').innerText()).includes(expected));
      await action('x-cart-checkout');
      await at('cart-checkout');
      assert((await get('.checkout-bar strong').innerText()).includes(expected));
      assert(await get('#app').evaluate(app => app.scrollWidth <= app.clientWidth + 1));
      await action('x-cart-submit');
      await at('order');
      const orders = await storage(ordersKey);
      assert.equal(orders.length, rows.length + 1);
      const order = orders[0];
      assert.deepEqual([order.status,order.shipping,order.total,order.address], ['created',shipping,total,address]);
      assert.equal(order.items.length, 1);
      const line = order.items[0];
      assert.deepEqual([line.productId,line.variant,line.quantity,line.unitPrice,line.image],
        [product.id,variant.id,1,variant.price,product.image]);
      assert.equal((await storage(cartKey)).length, 0);
      assert(await get('.mini-product-photo img').evaluate(async img => {
        await img.decode();
        return img.clientWidth <= 86 && img.naturalWidth === 800;
      }));
      rows.push({ product:product.id, variant:variant.id, address, cents:variant.price, shipping, total });
    }
  }
  assert.equal(rows.length, 48);
  await page.reload();
  await at('order');
  const persisted = await storage(ordersKey);
  assert.equal(persisted.length, rows.length);
  assert.equal(new Set(persisted.map(order => order.id)).size, rows.length);
  await page.goto(base + 'admin.html');
  await tap('#admin-nav [data-view=orders]');
  assert.deepEqual((await storage(ordersKey)).map(order => order.id), persisted.map(order => order.id));
  await writeFile(join(report,'orders.json'), JSON.stringify(rows, null, 2) + '\n');
  check('直接打开网页包，24 款商品的 48 个规格逐个点按，核验商品图、两省运费、清车与刷新后的订单');
}

async function installed({ page, go, tap, at, get, storage, capture }) {
  await go('home');
  await get('link[rel=manifest]').waitFor({state:'attached'});
  const manifest = await page.evaluate(async () => {
    const reply = await fetch(document.querySelector('link[rel=manifest]').href);
    return { mime:reply.headers.get('content-type'), data:await reply.json() };
  });
  assert.match(manifest.mime, /application\/manifest\+json/);
  assert.equal(manifest.data.display, 'standalone');
  assert.deepEqual(manifest.data.icons.map(icon => icon.sizes), ['192x192','512x512']);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout:60000});
  const cached = await page.evaluate(async () => {
    const own = (await caches.keys()).filter(key => key.startsWith('longshang-offline/'));
    if (own.length !== 1) return [];
    return (await (await caches.open(own[0])).keys()).map(request => new URL(request.url).pathname);
  });
  assert(cached.every(path => path.startsWith('/installable/') && !path.includes('/api/')));
  assert.equal(cached.filter(path => path.endsWith('.webp')).length, 36);
  await tap('.card-add[data-product=millet]');
  await page.context().setOffline(true);
  const response = await page.reload();
  assert(response.fromServiceWorker(), 'An offline return must use the installed cache');
  await at('home');
  await tap('#tabbar [data-route=specialties]');
  await at('specialties');
  assert.equal(await get('.catalog-card').count(), 24);
  await capture('catalog');
  await tap('#tabbar [data-route=cart]');
  await at('cart');
  assert.equal((await storage(cartKey))[0].productId, 'millet');
  await tap('[data-action=x-cart-checkout]');
  await at('cart-checkout');
  await tap('[data-action=x-cart-submit]');
  await at('order');
  assert.equal((await storage(ordersKey))[0].total, 1690);
  const admin = await page.goto(new URL('admin.html', page.url()).href);
  assert(admin.fromServiceWorker());
  await get('#admin-nav [data-view=orders]').waitFor();
  check('可安装网页的清单、分目录缓存、断网重开、24 张商品图、购物车下单与离线后台');
}

try {
  await scenario(installable.href, 'offline', 1440, 1000, desktop);
  await scenario(await listen(fileURLToPath(dist)), 'mobile', 390, 844, purchase);
  await scenario(await listen(), 'source', 320, 640, narrow);
  const subdirectory = await listen(fileURLToPath(new URL('../', installable))) + 'installable/';
  await scenario(subdirectory, 'installed', 390, 844, installed);
  await scenario(installable.href, 'packs', 390, 844, allPacks);
  await writeFile(join(report,'result.json'), JSON.stringify({
    browser: browser.version(), results, pictures, errors
  }, null, 2) + '\n');
  console.log('Browser verification passed in Chromium ' + browser.version());
} finally {
  await browser.close();
  for (const server of servers) server.close();
}
