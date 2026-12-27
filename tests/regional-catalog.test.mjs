import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BASE_CATALOG, CATALOG, addToCart, createCartOrder, createOrder, getProduct,
  normalizeCatalogProduct, quote, quoteCart, setCatalog, validOrders
} from '../public/model.js';
import {
  CATEGORY_NAMES, LOCAL_CATALOG, REGIONAL_CATALOG, PRODUCT_IMAGE_ASSETS,
  displayProductImage, matchesRegionalProduct
} from '../public/regional-catalog.js';
import {
  COLLECTIONS, SPECIALTY_GUIDES, collectionsForProducts, guideForProduct
} from '../public/specialty-content.js';
import { buildStorefront, localStorefront } from '../public/storefront-data.js';
import {
  CATALOG_KEY, newProductTemplate, readCatalog, saveProduct, setProductStatus
} from '../public/catalog-store.js';

const ids = products => products.map(product => product.id);
const records = new Set(ids(LOCAL_CATALOG));

test('24 local specialties keep the six shared seeds intact and cover all six departments', () => {
  assert.deepEqual(ids(BASE_CATALOG), ['jingtai-apple', 'goji', 'pear', 'potato', 'corn', 'onion']);
  assert.equal(records.size, 24);
  assert.equal(LOCAL_CATALOG.length, records.size);
  assert.ok(Object.isFrozen(LOCAL_CATALOG));
  const totals = { fruit: 6, dried: 4, vegetable: 4, grain: 4, pantry: 3, snack: 3 };
  assert.deepEqual(Object.keys(CATEGORY_NAMES).sort(), Object.keys(totals).sort());
  for (const [category, count] of Object.entries(totals)) {
    assert.equal(LOCAL_CATALOG.filter(item => item.category === category).length, count);
  }
  for (const item of LOCAL_CATALOG) {
    assert.deepEqual(normalizeCatalogProduct(item), item);
    assert.equal(item.status, 'published');
    assert.match(item.origin, /模拟/);
    assert.ok(item.summary && item.subtitle && item.storage && item.sizeNote);
    assert.ok(item.tags.length >= 2 && item.facts.length >= 3);
    assert.ok(item.harvestSteps.length === 3 && item.harvestSteps.every(step => step.title && step.text));
    assert.deepEqual(ids(item.variants), ['small', 'family']);
    assert.ok(item.variants[0].price < item.variants[1].price);
    assert.notEqual(item.variants[0].weight, item.variants[1].weight);
    assert.ok(Object.isFrozen(item.variants[1]));
    assert.equal(item.video, '');
  }
});

test('all products, story covers and region covers reference local image files', async () => {
  const images = LOCAL_CATALOG.map(product => product.image);
  assert.equal(new Set(images).size, LOCAL_CATALOG.length);
  for (const item of LOCAL_CATALOG) {
    assert.equal(item.image, 'assets/' + item.id + '.webp');
  }
  const { regions, shops } = localStorefront(LOCAL_CATALOG);
  const covers = [...BASE_CATALOG, ...COLLECTIONS, ...regions, ...shops].map(item => item.image);
  for (const path of new Set([...images, ...covers])) {
    assert.match(path, /^assets\/[a-z0-9-]+\.(jpg|webp)$/);
    const data = await readFile(new URL('../public/' + path, import.meta.url));
    if (path.endsWith('.webp')) {
      assert.equal(data.toString('ascii', 0, 4), 'RIFF', path);
      assert.equal(data.toString('ascii', 8, 12), 'WEBP', path);
      assert.equal(data.readUInt32LE(4) + 8, data.length, path);
    } else {
      assert.equal(data.readUInt16BE(0), 0xffd8, path);
    }
  }
});

test('shared templates allow the original assets and all 24 photos, without modifying legacy data', async () => {
  assert.equal(REGIONAL_CATALOG, LOCAL_CATALOG);
  assert.ok(Object.isFrozen(PRODUCT_IMAGE_ASSETS));
  assert.equal(PRODUCT_IMAGE_ASSETS.length, 33);
  assert.equal(new Set(PRODUCT_IMAGE_ASSETS).size, PRODUCT_IMAGE_ASSETS.length);
  for (const path of PRODUCT_IMAGE_ASSETS) {
    const data = await readFile(new URL('../public/' + path, import.meta.url));
    assert.ok(data.length > 0, path);
  }
  for (const item of REGIONAL_CATALOG) {
    assert.ok(PRODUCT_IMAGE_ASSETS.includes(item.image));
    assert.equal(displayProductImage(item), item.image);
  }
  for (const item of BASE_CATALOG) {
    const original = structuredClone(item);
    assert.ok(PRODUCT_IMAGE_ASSETS.includes(item.image));
    assert.equal(displayProductImage(item), 'assets/' + item.id + '.webp');
    for (const change of [
      { imageMediaId: 'MEDIA-ORIGINAL' }, { id: 'different-id' }, { name: item.name + '加工品' },
      { category: 'snack' }, { image: 'assets/cover-orchard.webp' }
    ]) {
      const custom = { ...item, ...change };
      assert.equal(displayProductImage(custom), custom.image);
    }
    assert.deepEqual(item, original);
  }
  assert.equal(displayProductImage({ productId: 'goji', product: '景泰干枸杞', image: 'assets/goji.jpg' }), 'assets/goji.jpg');
  assert.equal(displayProductImage(null), undefined);
});

test('guide links and collection covers follow actual public products, including merchant edits and omissions', () => {
  const [apple, goji, pear] = BASE_CATALOG;
  const changed = {
    ...goji, image: apple.image, imageMediaId: 'MEDIA-REPLACEMENT',
    variants: goji.variants.map(variant => ({ ...variant, price: 1234, label: '商家规格' }))
  };
  assert.deepEqual(ids(collectionsForProducts(REGIONAL_CATALOG)), ids(COLLECTIONS));
  for (const product of REGIONAL_CATALOG) assert.equal(guideForProduct(product).id, product.id);
  assert.ok(matchesRegionalProduct(changed));
  assert.equal(guideForProduct(changed).id, goji.id);
  assert.equal(guideForProduct(null), null);
  assert.deepEqual(collectionsForProducts([]), []);
  const unrelated = [
    { ...apple, status: 'offline' }, { ...pear, status: 'draft' },
    { ...apple, id: 'custom-apple' }, { ...goji, category: 'grain' },
    { ...apple, name: apple.name + '汁' }
  ];
  for (const item of unrelated) assert.equal(guideForProduct(item), null);
  assert.deepEqual(collectionsForProducts(unrelated), []);
  const [collection] = collectionsForProducts([apple, changed]).filter(set => set.id === 'gift-share');
  assert.deepEqual(collection.productIds, [apple.id, goji.id]);
  assert.equal(collection.coverId, changed.id, 'cover identity survives a shared fallback illustration');
  assert.equal(collection.image, changed.image);
  const [fruit] = collectionsForProducts([{ ...apple, status: 'offline' }, pear]);
  assert.deepEqual(fruit.productIds, [pear.id]);
  assert.equal(fruit.coverId, pear.id);
  assert.equal(fruit.image, pear.image);
  assert.equal(COLLECTIONS[0].productIds[0], apple.id);
});

test('each specialty has a buying guide, two related products and at least one matching collection', () => {
  assert.deepEqual(ids(SPECIALTY_GUIDES).sort(), [...records].sort());
  assert.equal(new Set(ids(COLLECTIONS)).size, 6);
  assert.deepEqual(new Set(COLLECTIONS.flatMap(set => set.productIds)), records);
  for (const set of COLLECTIONS) {
    assert.ok(set.title && set.description && set.subtitle);
    assert.equal(new Set(set.productIds).size, set.productIds.length);
    assert.ok(set.productIds.some(id => LOCAL_CATALOG.find(p => p.id === id).image === set.image));
  }
  for (const guide of SPECIALTY_GUIDES) {
    assert.ok(guide.kicker && guide.title && guide.intro && guide.flavor && guide.notes);
    assert.equal(new Set(guide.selectionTips).size, 3);
    assert.ok(guide.uses.length === 2 && guide.uses.every(use => use.name && use.description));
    assert.ok(guide.faq.length === 2 && guide.faq.every(row => row.q && row.a));
    assert.equal(new Set(guide.pairingIds).size, 2);
    assert.ok(guide.pairingIds.every(id => records.has(id) && id !== guide.id));
  }
});

test('a single local shop links nine distinct product origins, without labeling every item as Jingtai', () => {
  const { regions, shops } = localStorefront(LOCAL_CATALOG);
  assert.equal(shops.length, 1);
  assert.equal(shops[0].id, 'shop-local-demo');
  assert.equal(shops[0].simulation, true);
  assert.doesNotMatch(shops[0].name + shops[0].regionLabel, /景泰|定边|兰州|吐鲁番/);
  assert.deepEqual(shops[0].regionIds, ids(regions));
  assert.deepEqual(new Set(regions.map(region => region.province)), new Set(['甘肃', '陕西', '新疆', '青海']));
  assert.deepEqual(Object.fromEntries(regions.map(region => [region.id, region.productIds.length])), {
    'gansu-jingtai': 7, 'gansu-lanzhou': 4, 'gansu-tianshui': 2, 'gansu-dunhuang': 2,
    'gansu-longnan': 3, 'gansu-huining': 1, 'shaanxi-dingbian': 2, 'xinjiang-turpan': 2, 'qinghai-haidong': 1
  });
  assert.deepEqual(regions.flatMap(region => region.productIds).sort(), [...records].sort());
  for (const region of regions) {
    assert.deepEqual(region.shopIds, [shops[0].id]);
    assert.equal(region.preview, false);
    assert.ok(region.subtitle && region.description);
    const place = region.name.split(' · ')[1];
    assert.ok(region.productIds.every(id => LOCAL_CATALOG.find(p => p.id === id).origin.includes(place)));
  }
});

test('local region listings follow publication and origin edits, and do not alter remote responses', () => {
  const edited = LOCAL_CATALOG.map(p => {
    if (p.id === 'buckwheat') return { ...p, status: 'draft' };
    if (p.id === 'kidney-bean') return { ...p, status: 'offline' };
    if (p.id === 'millet') return { ...p, origin: '甘肃 · 天水（模拟）' };
    return p;
  });
  const { regions, shops } = localStorefront(edited);
  assert.equal(regions.some(region => region.id === 'gansu-huining'), false);
  assert.deepEqual(regions.find(region => region.id === 'gansu-tianshui').productIds, ['gangu-chili', 'huaniu-apple', 'millet']);
  const dingbian = regions.find(region => region.id === 'shaanxi-dingbian');
  assert.equal(dingbian.preview, true);
  assert.deepEqual(dingbian.productIds, []);
  assert.equal(shops.find(shop => !shop.preview).productIds.length, 22);
  const remote = buildStorefront([{ id: 'cloud-bean', shopId: 'remote', origin: '陕西 · 定边', image: 'assets/potato.jpg' }],
    [{ id: 'remote', name: '单独的商家', description: '示例', procurementName: '采购员' }]);
  assert.equal(remote.regions[0].image, 'assets/potato.jpg');
  assert.deepEqual(remote.shops[0].productIds, ['cloud-bean']);
  assert.equal(remote.shops[0].name, '单独的商家');
});

test('48 local variants survive order snapshots and mixed-region baskets charge shipping once', t => {
  setCatalog(LOCAL_CATALOG);
  t.after(() => setCatalog(BASE_CATALOG));
  const orders = [];
  for (const item of LOCAL_CATALOG) for (const variant of item.variants) {
    const address = 'gansu';
    const line = { productId: item.id, variant: variant.id, quantity: 2, address };
    const order = createOrder(line, 'DEMO-SKU-' + orders.length);
    assert.equal(order.total, 2 * variant.price + 600);
    assert.equal(order.weight, variant.weight);
    assert.equal(order.image, item.image);
    orders.push(order);
  }
  assert.equal(orders.length, 48);
  assert.deepEqual(validOrders(JSON.parse(JSON.stringify(orders))), orders);
  const basket = ['jingtai-apple', 'millet', 'kidney-bean', 'lily-pastry', 'longnan-pepper', 'turpan-raisin']
    .reduce((cart, productId) => addToCart(cart, { productId, variant: 'small' }), []);
  const total = basket.reduce((sum, row) => sum + getProduct(row.productId).variants[0].price, 0) + 1000;
  assert.equal(quoteCart(basket, 'shaanxi').total, total);
  const combined = createCartOrder(basket, 'shaanxi', 'DEMO-CROSS-REGION');
  assert.equal(combined.items.length, 6);
  assert.equal(combined.total, total);
  assert.deepEqual(validOrders([combined]), [combined]);
  assert.equal(quoteCart(basket, 'other').total, null);
});

function localRecords(t, input) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let value = JSON.stringify(input);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key) { assert.equal(key, CATALOG_KEY); return value; },
      setItem(key, next) { assert.equal(key, CATALOG_KEY); value = next; }
    }
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
    setCatalog(BASE_CATALOG);
  });
  return () => JSON.parse(value);
}

test('upgrading a saved six-product catalog preserves edits, collisions, uploads and publication states', t => {
  const saved = [
    ...BASE_CATALOG.map(item => item.id === 'pear' ? { ...item, status: 'offline' } : item),
    { ...newProductTemplate('millet'), name: '原有同编号草稿', imageMediaId: 'MEDIA-EXISTING' },
    { ...newProductTemplate('own-demo'), name: '原有自定义商品', status: 'published' }
  ];
  const persisted = localRecords(t, saved);
  assert.equal(readCatalog().length, 25);
  assert.deepEqual(persisted(), saved);
  assert.equal(getProduct('pear').status, 'offline');
  assert.deepEqual(getProduct('millet'), saved[6]);
  assert.equal(quote('small', 1, 'gansu', 'millet').available, false);
  assert.equal(getProduct('own-demo').name, '原有自定义商品');
  const original = getProduct('lily-pastry');
  const order = createOrder({ productId: original.id, variant: 'family', address: 'gansu' }, 'DEMO-LOCAL-REGIONAL');
  saveProduct({ id: original.id, image: 'assets/lanzhou-lily.webp', name: '调整后的模拟点心' });
  setProductStatus(original.id, 'offline');
  readCatalog();
  assert.equal(getProduct('lily-pastry').status, 'offline');
  assert.equal(getProduct('lily-pastry').image, 'assets/lanzhou-lily.webp');
  assert.equal(getProduct('millet').imageMediaId, 'MEDIA-EXISTING');
  assert.equal(getProduct('own-demo').status, 'published');
  assert.deepEqual(validOrders([order]), [order]);
});

test('upgrading a nearly full or full catalog fills free slots only and never discards a saved item', t => {
  const saved = [...BASE_CATALOG, ...Array.from({ length: 193 }, (_, i) => newProductTemplate('custom-' + i))];
  const persisted = localRecords(t, saved);
  assert.equal(readCatalog().length, 200);
  assert.deepEqual(persisted(), saved);
  for (const item of saved) assert.deepEqual(getProduct(item.id), item);
  assert.equal(getProduct('bailan-melon').status, 'published');
  assert.equal(getProduct('huaniu-apple'), null);
  saveProduct({ id: 'custom-192', name: '已有商品的编辑' });
  assert.equal(readCatalog().length, 200);
  assert.equal(getProduct('custom-192').name, '已有商品的编辑');
  assert.equal(persisted().length, 200);
  assert.throws(() => saveProduct(newProductTemplate('beyond-limit')), /超过200款/);
  assert.equal(CATALOG.length, 200);
  assert.equal(persisted().length, 200);
});

test('duplicate historical catalogs remain untouched on error', t => {
  const duplicates = [BASE_CATALOG[0], BASE_CATALOG[0]];
  const persisted = localRecords(t, duplicates);
  assert.throws(() => readCatalog(), /编号重复/);
  assert.deepEqual(persisted(), duplicates);
});

test('oversized historical catalogs remain untouched on error', t => {
  const over = Array.from({ length: 201 }, (_, i) => newProductTemplate('older-' + i));
  const large = localRecords(t, over);
  assert.throws(() => readCatalog(), /目录格式无效/);
  assert.deepEqual(large(), over);
});
