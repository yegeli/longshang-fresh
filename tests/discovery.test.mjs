import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG, CART_KEY, getProduct, setCatalog } from '../public/model.js';
import { LOCAL_CATALOG, CATEGORY_NAMES } from '../public/regional-catalog.js';
import { buildRegionalStorefront, localStorefront } from '../public/storefront-data.js';
import { cheapestAvailableVariant, filterSpecialties, matchesProduct } from '../public/discovery.js';
import { createExperience } from '../public/experience.js';

const available = () => ({ available: true });
const ids = products => products.map(product => product.id);
const find = query => ids(LOCAL_CATALOG.filter(product => matchesProduct(product, query)));
const millet = LOCAL_CATALOG.find(p => p.id === 'millet');
const offline = { ...millet, status: 'offline' };
const product = (id, small, family) => ({
  ...millet, id,
  variants: [{ id: 'small', price: small }, { id: 'family', price: family }]
});

test('shopping search recognizes aliases, alternate units, regions and multi-word searches', () => {
  assert.deepEqual(find(' 洋芋 '), ['potato']);
  assert.deepEqual(find('马铃薯 景泰'), ['potato']);
  assert.deepEqual(find('花牛'), ['huaniu-apple']);
  assert.deepEqual(find('坚果'), ['longnan-walnut']);
  assert.equal(matchesProduct({ ...millet, name: '每日坚果' }, '核桃'), false);
  assert.deepEqual(find('甜胚子'), ['tianpeizi']);
  assert.deepEqual(find('小米'), ['millet'], 'a recipe including millet does not make dates a millet product');
  assert.deepEqual(find('小米 ５００Ｇ'), ['millet']);
  assert.deepEqual(find('红富士'), ['jingtai-apple']);
  assert.deepEqual(find('甘肃 · 会宁'), ['millet']);
  assert.deepEqual(find('陕西 粮食'), ['buckwheat', 'kidney-bean']);
  assert.equal(matchesProduct(millet, '米 店长', ['高原店长']), true);
  assert.equal(matchesProduct(offline, '米'), false);
  assert.equal(matchesProduct({ ...millet, name: '本地商品', tags: [] }, '粟米'), false);
  assert.equal(matchesProduct(millet, '.*'), false, 'query uses literal text');
});

test('variant choice requires confirmed stock and is stable on a tie or reversed prices', () => {
  const equal = product('tie', 1900, 1900);
  assert.equal(cheapestAvailableVariant(equal, available), equal.variants[0]);
  assert.equal(cheapestAvailableVariant(product('promo', 2100, 1800), available).id, 'family');
  assert.equal(cheapestAvailableVariant(millet, (p, id) => ({ available: id === 'family' })).id, 'family');
  assert.equal(cheapestAvailableVariant(millet, () => ({ available: false })), null);
  assert.equal(cheapestAvailableVariant(millet, null), null);
  assert.equal(cheapestAvailableVariant(offline, available), null);
});

test('price ranges and sorting use only available variants, including exact integer-cent boundaries', () => {
  const products = [
    product('sold-out', 50, 100),
    product('b', 1100, 2000),
    product('c', 3999, 5000),
    product('a', 9000, 1999),
    product('d', 4000, 4500),
    product('e', 2000, 2100),
    offline, { ...millet, id: 'draft-grain', status: 'draft' }
  ];
  const before = structuredClone(products);
  const stock = (p, id) => ({ available: p.id !== 'sold-out' && !(p.id === 'b' && id === 'small') });
  const visible = options => ids(filterSpecialties(products, options, stock));
  assert.deepEqual(visible({ price: 'under20' }), ['a']);
  assert.deepEqual(visible({ price: '20to40' }), ['b', 'c', 'e']);
  assert.deepEqual(visible({ price: '40plus' }), ['d']);
  assert.deepEqual(visible({ sort: 'price-asc' }), ['a', 'b', 'e', 'c', 'd', 'sold-out']);
  assert.deepEqual(visible({ sort: 'price-desc' }), ['d', 'c', 'b', 'e', 'a', 'sold-out']);
  assert.deepEqual(visible({ inStock: true }), ['b', 'c', 'a', 'd', 'e']);
  assert.deepEqual(products, before);
});

test('intersection of price, stock, category, region and search excludes preview and unknown areas', () => {
  const filters = { region: 'shaanxi-dingbian', query: '陕西', category: 'grain', price: 'under20', sort: 'price-asc', inStock: true };
  const { regions } = localStorefront(LOCAL_CATALOG);
  const search = (changes, list = regions) => ids(filterSpecialties(LOCAL_CATALOG, { ...filters, ...changes }, available, list));
  assert.deepEqual(search({}), ['kidney-bean', 'buckwheat']);
  assert.deepEqual(search({ query: '红腰豆' }), ['kidney-bean']);
  assert.deepEqual(search({ price: '40plus' }), []);
  assert.deepEqual(search({ category: 'fruit' }), []);
  assert.deepEqual(search({ region: 'gansu-jingtai' }), []);
  assert.deepEqual(search({}, []), []);
  assert.deepEqual(search({}, regions.map(area => ({ ...area, preview: true }))), []);
});

test('default recommendations introduce all six categories across regions without dropping later products', () => {
  const { regions } = localStorefront(LOCAL_CATALOG);
  const products = filterSpecialties(LOCAL_CATALOG, {}, available, regions);
  const picks = products.slice(0, Object.keys(CATEGORY_NAMES).length);
  assert.deepEqual(new Set(picks.map(p => p.category)), new Set(Object.keys(CATEGORY_NAMES)));
  const area = p => regions.find(r => r.productIds.includes(p.id)).id;
  assert.equal(new Set(picks.map(area)).size, picks.length);
  assert.deepEqual(ids(products).sort(), ids(LOCAL_CATALOG).sort());
  const skip = filterSpecialties(LOCAL_CATALOG, {}, p => ({ available: p.id !== picks[0].id }), regions);
  assert.ok(!skip.slice(0, picks.length).some(p => p.id === picks[0].id));
});

test('cloud discovery can browse all regions before stock setup, and never prices or sells unconfigured inventory', () => {
  const rows = LOCAL_CATALOG.map(item => ({ ...item, shopId: 'cloud' }));
  const { regions } = buildRegionalStorefront(rows, [{ id: 'cloud', name: '测试店铺' }]);
  const pending = () => ({ available: false, stock: null });
  const browse = (filters, availability = pending) => filterSpecialties(rows, filters, availability, regions);
  const products = browse({});
  assert.equal(products.length, 24);
  assert.equal(new Set(products.slice(0, 6).map(p => p.category)).size, 6);
  assert.deepEqual(ids(browse({ query: '甘肃景泰' })).sort(), regions.find(r => r.id === 'gansu-jingtai').productIds);
  assert.deepEqual(ids(browse({ region: 'gansu-tianshui', query: '甘谷' })), ['gangu-chili']);
  assert.deepEqual(browse({ inStock: true }), []);
  assert.deepEqual(browse({ price: 'under20' }), []);
  const stocked = new Set(['olive-oil', 'gangu-chili', 'longnan-pepper']);
  const partial = item => ({ available: stocked.has(item.id) });
  assert.deepEqual(new Set(ids(browse({}, partial).slice(0, 3))), stocked);
  assert.deepEqual(new Set(ids(browse({ inStock: true }, partial))), stocked);
});

function harness(t, { products = LOCAL_CATALOG, rows = [], stock = available } = {}) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map([[CART_KEY, JSON.stringify(rows)]]);
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
    setCatalog(BASE_CATALOG);
  });
  setCatalog(products);
  const directory = { ready: true, error: '', ...localStorefront(products) };
  const notices = [], orders = [];
  let path = 'specialties';
  const api = {
    selection: { productId: 'pear', variant: 'family', quantity: 6, address: 'gansu' },
    availability: stock,
    getStorefrontState: () => directory,
    shopForProduct: id => directory.shops.find(shop => shop.productIds.includes(id)),
    inventoryFor: () => null,
    route: () => path.split('/'),
    nav: next => { path = next; },
    render() {}, updateTabs() {},
    title: (title, back) => '<header data-back="' + back + '">' + title + '</header>',
    productCard: p => '<article data-product="' + p.id + '">' + p.name + '</article>',
    toast: message => notices.push(message),
    addOrder: order => orders.push(order),
    newId: () => 'DEMO-FILTERED',
    miniProduct: () => ''
  };
  const ui = createExperience(api);
  return {
    ui, api, directory, notices, orders,
    rows: () => JSON.parse(values.get(CART_KEY)), setRows: list => storage.setItem(CART_KEY, JSON.stringify(list)),
    click: (action, attrs = {}, button) => ui.handleClick({ action, ...attrs }, button),
    change: (id, value) => ui.handleChange({ id: 'specialty-' + id, value, checked: value === true }),
    search: value => ui.handleSubmit({ target: { id: 'specialty-search', elements: { namedItem: () => ({ value }) } }, preventDefault() {} }),
    render: () => ui.routes.specialties(api.route()[1])
  };
}

test('category routes and select controls retain a combined filter after returning from an item, and reset together', async t => {
  const h = harness(t);
  assert.equal((h.render().match(/data-action="x-category"/g) || []).length, Object.keys(CATEGORY_NAMES).length + 1);
  await h.click('x-category', { category: 'grain' });
  assert.deepEqual(h.api.route(), ['specialties', 'grain']);
  await h.change('region', 'shaanxi-dingbian');
  await h.change('price', 'under20');
  await h.change('sort', 'price-asc');
  await h.change('stock', true);
  const result = h.render();
  assert.match(result, /data-category="grain" aria-pressed="true"/);
  assert.match(result, /data-product="kidney-bean".*data-product="buckwheat"/);
  assert.doesNotMatch(result, /data-product="millet"/);
  assert.match(result, /id="specialty-stock" checked/);
  h.api.nav('product/buckwheat');
  h.ui.beforeRender('product', 'buckwheat');
  h.api.nav('specialties/grain');
  assert.equal(h.render(), result);
  h.search('荞麦');
  assert.match(h.render(), /data-product="buckwheat"/);
  assert.doesNotMatch(h.render(), /data-product="kidney-bean"/);
  await h.click('x-reset-search');
  assert.deepEqual(h.api.route(), ['specialties']);
  assert.equal((h.render().match(/data-product=/g) || []).length, LOCAL_CATALOG.length);
});

test('search, disappearing regions, unknown categories and draft guides have safe recovery paths', async t => {
  const products = LOCAL_CATALOG.map(p => p.id === 'jingtai-apple' ? { ...p, status: 'draft' } : p);
  const h = harness(t, { products });
  h.api.nav('specialties/constructor');
  assert.match(h.render(), /data-category="all" aria-pressed="true"/);
  assert.doesNotMatch(h.render(), /data-route="guide\/jingtai-apple"/);
  assert.match(h.ui.routes.guide('jingtai-apple'), /暂未收录/);
  const fruit = h.ui.routes.collection('fruit-table');
  assert.doesNotMatch(fruit, /jingtai-apple/);
  assert.ok(fruit.includes(getProduct('pear').image), 'the next published fruit replaces an unpublished cover');
  h.search('"><img src=x onerror="1">');
  assert.doesNotMatch(h.render(), /<img src=x/);
  assert.match(h.render(), /&lt;img/);
  assert.match(h.render(), /没有符合条件/);
  await h.click('x-clear-search');
  await h.change('region', 'gansu-jingtai');
  h.directory.error = 'connection failed';
  assert.match(h.render(), /暂时无法按产区筛选/);
  assert.doesNotMatch(h.render(), /data-product=/);
  await h.click('x-reset-search');
  assert.match(h.render(), /data-product="millet"/);
});

test('editorial shelves limit the first page and page controls preserve category and price', async t => {
  const h = harness(t);
  const guideIds = () => Array.from(h.render().matchAll(/data-route="guide\/([^"]+)"/g), match => match[1]);
  const first = guideIds();
  assert.equal(first.length, 4);
  await h.click('x-discovery-page', { list: 'guides', delta: '1' });
  const second = guideIds();
  assert.ok(second.length > 0 && second.length <= 4);
  assert.ok(second.every(id => !first.includes(id)));
  await h.click('x-discovery-page', { list: 'guides', delta: '-1' });
  assert.deepEqual(guideIds(), first);
  await h.click('x-category', { category: 'grain' });
  await h.change('price', '40plus');
  assert.deepEqual(guideIds(), []);
});

test('a merchant replacement keeps its listing without inheriting old guides, pairings or collection covers', t => {
  const products = LOCAL_CATALOG.map(p => p.id === 'jingtai-apple' ? { ...p, name: '新上架的西瓜' } : p);
  const h = harness(t, { products });
  assert.match(h.render(), /新上架的西瓜/);
  assert.doesNotMatch(h.render(), /data-route="guide\/jingtai-apple"/);
  assert.match(h.ui.routes.guide('jingtai-apple'), /暂未收录/);
  assert.equal(h.ui.detailExtras(getProduct('jingtai-apple')), '');
  assert.doesNotMatch(h.ui.routes.guide('pear'), /新上架的西瓜/);
  assert.doesNotMatch(h.ui.routes.collection('fruit-table'), /jingtai-apple|新上架的西瓜/);
});

test('quick-add uses the lowest available price, keeps detail choices intact and immediately updates the cart', async t => {
  const h = harness(t, { stock: (_, variant) => ({ available: variant === 'family' }) });
  const selection = structuredClone(h.api.selection);
  await h.click('x-quick-add', { product: 'millet' });
  assert.deepEqual(h.rows(), [{ productId: 'millet', variant: 'family', quantity: 1, selected: true }]);
  assert.equal(h.ui.count(), 1);
  assert.deepEqual(h.api.selection, selection);
  assert.match(h.notices.at(-1), /会宁黄小米.*双袋装.*× 1/);
  await h.click('x-quick-add', { product: 'millet' });
  assert.equal(h.rows()[0].quantity, 2);
  assert.match(h.ui.productBar(millet, { variant: millet.variants[1], quantity: 1 }), /class="detail-cart-count">2/);
  await h.click('x-favorite', { product: 'millet' });
  assert.equal(h.ui.isFavorite('millet'), true);
  await h.click('x-favorite', { product: 'millet' });
  assert.equal(h.ui.isFavorite('millet'), false);
});

test('quick-add refuses stale offers, unavailable items and accumulated quantities exceeding stock', async t => {
  let remaining = 1;
  const h = harness(t, { stock: (_, variant, count) => ({ available: variant === 'small' && count <= remaining, message: '仅余一份' }) });
  await h.click('x-quick-add', { product: 'millet', variant: 'family' });
  await h.click('x-quick-add', { product: 'millet', price: '99' });
  assert.match(h.notices.at(-1), /价格已变化/);
  await h.click('x-quick-add', { product: 'missing' });
  assert.deepEqual(h.rows(), []);
  const offer = { product: 'millet', variant: 'small', price: String(millet.variants[0].price) };
  await h.click('x-quick-add', offer);
  await h.click('x-quick-add', offer);
  assert.match(h.notices.at(-1), /仅余一份/);
  assert.equal(h.rows()[0].quantity, 1);
  remaining = 0;
  h.api.nav('cart');
  assert.match(h.ui.routes.cart(), /data-action="x-cart-checkout" disabled/);
  await h.click('x-cart-checkout');
  assert.deepEqual(h.api.route(), ['cart']);
});

test('quick-add enforces ten units per variant and the twelve-variant limit', async t => {
  const rows = LOCAL_CATALOG.slice(0, 12).map(p => ({ productId: p.id, variant: 'small', quantity: 10, selected: true }));
  const h = harness(t, { rows });
  await h.click('x-quick-add', { product: rows[0].productId });
  assert.match(h.notices.at(-1), /达到上限/);
  await h.click('x-quick-add', { product: LOCAL_CATALOG[12].id });
  assert.match(h.notices.at(-1), /最多保留12种规格/);
  assert.deepEqual(h.rows(), rows);
});

test('cart displays a one-shop delivery estimate and rechecks the local order snapshot before submission', async t => {
  const h = harness(t);
  assert.match(h.ui.routes.cart(), /从这些好物开始/);
  h.api.nav('cart');
  await h.click('x-quick-add', { product: 'millet' });
  assert.match(h.ui.routes.cart(), /预计合计 ¥16\.90/);
  assert.match(h.ui.routes.cart(), /含模拟运费 ¥6\.00/);
  assert.doesNotMatch(h.ui.routes.cart(), /<article data-product="millet"/);
  h.api.selection.address = 'other';
  assert.match(h.ui.routes.cart(), /data-action="x-cart-checkout" disabled>暂不配送/);
  await h.click('x-cart-checkout');
  assert.equal(h.api.route()[0], 'cart');
  assert.match(h.notices.at(-1), /更换为支持配送/);
  h.api.selection.address = 'gansu';
  await h.click('x-cart-checkout');
  h.ui.routes['cart-checkout']();
  h.setRows(h.rows().map(line => ({ ...line, quantity: 2 })));
  await h.click('x-cart-submit');
  assert.deepEqual(h.orders, []);
  assert.match(h.notices.at(-1), /购物车或价格已更新/);
  assert.equal(h.rows()[0].quantity, 2);
  h.ui.routes['cart-checkout']();
  await h.click('x-cart-submit');
  assert.equal(h.orders[0].total, 2 * getProduct('millet').variants[0].price + 600);
  assert.deepEqual(h.rows(), []);
});

test('every local pack reaches checkout from its detail page with the selected variant and one delivery charge', async t => {
  const h = harness(t);
  for (const product of LOCAL_CATALOG) {
    assert.match(h.ui.routes.guide(product.id), /guide-page/);
    for (const pack of product.variants) {
      const choice = { productId: product.id, variant: pack.id, quantity: 1 };
      Object.assign(h.api.selection, choice);
      h.api.nav('product/' + product.id);
      await h.click('x-add-cart');
      assert.deepEqual(h.rows(), [{ ...choice, selected: true }]);
      h.api.nav('cart');
      assert.match(h.ui.routes.cart(), /cart-estimate/);
      await h.click('x-cart-checkout');
      assert.deepEqual(h.api.route(), ['cart-checkout']);
      h.ui.routes['cart-checkout']();
      const before = h.orders.length;
      await h.click('x-cart-submit');
      assert.equal(h.orders.length, before + 1);
      assert.equal(h.orders.at(-1).total, pack.price + 600);
      assert.equal(h.ui.count(), 0);
    }
  }
});
