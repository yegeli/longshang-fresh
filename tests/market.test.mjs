import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { categoryRail, featureBanner, marketCard, recommendations } from '../public/market.js';
import { LOCAL_CATALOG } from '../public/regional-catalog.js';
import { localStorefront } from '../public/storefront-data.js';

const all = LOCAL_CATALOG;
const apple = all.find(item => item.id === 'jingtai-apple');
const { regions } = localStorefront(all);
const imageFor = product => product.image;
const availability = () => ({available:true});

test('hero wraps both ways, drops absent slides and respects a seller replacement', () => {
  const banner = (items, pos) => featureBanner(items, pos, {imageFor}, regions);
  assert.equal(banner([], 0), '');
  assert.match(banner(all, 0), /cover-orchard\.webp/);
  assert.match(banner(all, 4), /cover-millet\.webp/);
  assert.match(banner(all, -1), /cover-dried\.webp/);
  assert.match(banner(all.filter(p => p.id !== apple.id), 0), /cover-millet\.webp/);
  const custom = { ...apple, image:'assets/pear.jpg', name:'特选苹果 <体验装>' };
  const html = banner([custom], 0);
  assert.match(html, /assets\/pear\.jpg/);
  assert.match(html, /&lt;体验装&gt;/);
  assert.doesNotMatch(html, /cover-orchard|cover-shift|<体验装>/);
  assert.match(banner([{...apple, name:'更新后的商品'}], 0), /jingtai-apple\.webp/);
});

test('home only links populated departments and its recommendations retain every published item', () => {
  assert.equal(categoryRail([]), '');
  assert.equal((categoryRail(all).match(/class="category-shortcut /g) || []).length, 6);
  const single = categoryRail([apple]);
  assert.match(single, /specialties\/fruit/);
  assert.doesNotMatch(single, /specialties\/grain/);
  assert.deepEqual(new Set(recommendations(all, 'all', availability)), new Set(all));
  assert(recommendations(all, 'table', availability).every(p => ['grain','vegetable','pantry'].includes(p.category)));
  assert(recommendations(all, 'value', availability).every(p => p.variants.some(v => v.price < 2000)));
  assert.deepEqual(recommendations(all, 'value', () => ({available:false})), []);
});

test('the hero and home shortlist respect cloud stock, hidden rows and a managed photo', () => {
  const managed = { ...apple, imageMediaId: 'MEDIA-ONE' };
  const offline = { ...all.find(item => item.id === 'millet'), status: 'offline' };
  const draft = { ...all.find(item => item.id === 'jingtai-jujube'), status: 'draft' };
  const custom = { ...apple, id: 'new-id', name: '新的模拟商品' };
  const items = [managed, draft, offline, custom];
  const photo = product => product.imageMediaId ? '/api/v1/media/' + product.imageMediaId : product.image;
  const hero = stock => featureBanner(items, 0, { imageFor: photo, availability: stock }, regions);
  assert.equal(featureBanner([draft, offline], 0, { imageFor }, regions), '');
  assert.match(hero(availability), /src="\/api\/v1\/media\/MEDIA-ONE"/);
  assert.doesNotMatch(hero(availability), /cover-(orchard|dried|millet)|会宁黄小米|景泰红枣/);
  assert.equal(categoryRail([draft, offline]), '');
  assert.match(categoryRail(items), /时令鲜果，2款/);
  const onlyNew = product => ({ available: product.id === custom.id });
  assert.match(hero(onlyNew), /新的模拟商品/);
  assert.doesNotMatch(hero(onlyNew), /MEDIA-ONE|景泰红富士苹果/);
  assert.deepEqual(recommendations(items, 'all', onlyNew), [custom, managed]);
  const noStock = () => ({ available: false, stock: null });
  assert.match(hero(noStock), /查看详情/);
  assert.doesNotMatch(hero(noStock), /去选购/);
  const html = marketCard(managed, { imageFor: photo, availability: noStock });
  assert.match(html, /库存待确认/);
  assert.match(html, /data-action="x-quick-add"[^>]+disabled/);
  assert.match(html, /src="\/api\/v1\/media\/MEDIA-ONE"/);
  assert.deepEqual(recommendations(items, 'value', noStock), []);
});

test('a renamed template gets its own image and current price even when its name contains the old ingredient', () => {
  const custom = {
    ...apple, name: '苹果醋', category: 'pantry',
    variants: apple.variants.map(row => ({ ...row, price: row.id === 'family' ? 1790 : 3990 }))
  };
  const hero = featureBanner([custom], 0, { imageFor, availability }, regions);
  assert.match(hero, /苹果醋/);
  assert.doesNotMatch(hero, /cover-orchard/);
  assert.deepEqual(recommendations([custom], 'value', availability), [custom]);
  const onlySmall = (_, variant) => ({ available: variant === 'small' });
  assert.deepEqual(recommendations([custom], 'value', onlySmall), []);
  const card = marketCard(custom, { imageFor, availability: onlySmall });
  assert.match(card, /39\.90/);
  assert.match(card, /data-variant="small" data-price="3990"/);
  assert.doesNotMatch(card, /17\.90/);
});

test('product card displays the same orderable SKU and cents as its quick-add button', () => {
  const { price, weight } = apple.variants[1];
  const html = marketCard(apple, { imageFor, selected:true, availability: (_, variant) => ({ available: variant === 'family' }) });
  assert(html.includes(weight.replace(/^净(?:重|含量)\s*/u,'')));
  assert(html.includes((price/100).toFixed(2)));
  assert(html.includes('data-variant="family" data-price="' + price + '"'));
  assert.match(html, /aria-pressed="true"/);
  const unavailable = marketCard(apple, { imageFor, availability: () => ({available:false}) });
  assert.match(unavailable, /待备货/);
  assert.match(unavailable, /data-action="x-quick-add"[^>]+disabled/);
});

test('compact cards and hero keep the full merchant text and price in the page at field limits', () => {
  const item = {
    ...apple, name: '特色好物'.repeat(10), subtitle: '介绍'.repeat(80), origin: '产地'.repeat(60),
    variants: apple.variants.map(pack => ({ ...pack, weight: '包装'.repeat(40), label: '规格'.repeat(20), price: 999999 }))
  };
  const hero = featureBanner([item], 0, { imageFor, availability }, []);
  const card = marketCard(item, { imageFor, availability });
  for (const html of [hero, card]) {
    assert.ok(html.includes(item.origin));
    assert.ok(html.includes(item.name));
    assert.ok(html.includes('data-product="' + item.id + '"'));
  }
  assert.ok(hero.includes(item.subtitle));
  assert.ok(card.includes(item.variants[0].weight + ' · ' + item.variants[0].label));
  assert.ok(card.includes('模拟价9999.99元'));
});

test('illustration records match every shipped WebP and every local region has a dedicated landscape', async () => {
  const assets = new URL('../public/assets/', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('illustrations.json', assets), 'utf8'));
  const files = (await readdir(assets)).filter(file => file.endsWith('.webp')).sort();
  assert.deepEqual(manifest.images.map(image => image.file).sort(), files);
  assert(manifest.images.every(record => record.prompt && !record.prompt.includes('/Users/')));
  assert.equal(files.length, all.length + regions.length + 3);
  for (const region of regions) {
    assert.equal(region.image, 'assets/region-' + region.id.split('-').at(-1) + '.webp');
    assert(files.includes(region.image.split('/')[1]));
  }
});
