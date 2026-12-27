import { isProductAvailable } from './model.js';

// Match the current product name, not its seed id. A merchant can rename or
// replace a template without inheriting search terms for the previous item.
const ingredientNames = [
  ['土豆', '洋芋', '马铃薯'],
  ['玉米', '苞谷', '包谷', '玉蜀黍'],
  ['洋葱', '洋葱头', '圆葱'],
  ['枸杞', '枸杞子', '杞子'],
  ['红枣', '干枣', '大枣'],
  ['核桃', '胡桃'],
  ['白兰瓜', '白兰蜜瓜'],
  ['青稞', '青稞米', '裸大麦'],
  ['小米', '黄小米', '粟米'],
  ['红芸豆', '红腰豆', '红菜豆'],
  ['辣椒面', '辣椒粉', '辣子面'],
  ['甜醅', '甜醅子', '甜胚子']
];

const categoryTerms = {
  fruit: ['鲜果', '水果', '时令鲜果'],
  dried: ['干货', '干果', '干果坚果'],
  vegetable: ['蔬菜', '鲜蔬', '田间鲜蔬'],
  grain: ['五谷', '杂粮', '谷物', '粮食', '五谷杂粮'],
  pantry: ['调味', '调料', '厨房调味'],
  snack: ['零食', '小食', '风味小食']
};

// A pairing in recipe copy is not a product match. “小米” should find the
// millet itself, while “小米粥” may also suggest dates to go with the porridge.
const ingredients = new Set([
  ...ingredientNames.flat(), ...Object.values(categoryTerms).flat(),
  '苹果', '富士', '红富士', '花牛', '梨', '鲜梨', '鲜杏', '杏干', '葡萄', '葡萄干',
  '百合', '百合酥', '荞麦', '荞麦米', '花椒', '辣椒', '橄榄油', '坚果', '甜瓜'
]);

function normalize(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().trim();
}

function compact(value) {
  return normalize(value).replace(/[\s·•/（）()]+/gu, '');
}

// Space-separated words are ANDed, so “景泰 洋芋” also matches “景泰土豆”.
// Whole category phrases are matched separately to avoid returning every
// dried fruit for the more specific “坚果” search.
export function matchesProduct(product, query, extraTerms = []) {
  if (!isProductAvailable(product)) return false;
  const words = normalize(query).split(/\s+/u).map(compact).filter(Boolean);
  if (!words.length) return true;
  const name = compact(product.name);
  const aliases = ingredientNames.filter(group => group.some(term => name.includes(term))).flat();
  // A walnut is a nut, but a bag of mixed nuts need not contain walnuts.
  if (aliases.includes('核桃')) aliases.push('坚果');
  if (aliases.includes('白兰瓜')) aliases.push('甜瓜');
  const terms = [
    product.name, product.origin, ...(product.tags ?? []),
    ...(product.variants ?? []).flatMap(v => [v.label, v.weight]), ...aliases, ...extraTerms
  ].map(compact);
  const details = [product.subtitle, product.summary].map(compact);
  return words.every(word => categoryTerms[product.category]?.includes(word) ||
    terms.some(term => term.includes(word)) ||
    (!ingredients.has(word) && details.some(detail => detail.includes(word))));
}

export const PRICE_RANGES = Object.freeze({
  all: '不限价格',
  under20: '20 元以下',
  '20to40': '20–39.99 元',
  '40plus': '40 元及以上'
});

export const PRICE_ORDERS = Object.freeze({
  default: '推荐排序',
  'price-asc': '价格从低到高',
  'price-desc': '价格从高到低'
});

// The card, price filter and quick-add action must agree on one SKU. When
// prices tie, keep the catalog order (small pack first). Never infer stock.
export function cheapestAvailableVariant(product, availability) {
  if (!isProductAvailable(product) || typeof availability !== 'function') return null;
  let best = null;
  for (const variant of product.variants ?? []) {
    if (!Number.isSafeInteger(variant.price) || variant.price < 1) continue;
    if ((!best || variant.price < best.price) && availability(product, variant.id, 1)?.available === true) best = variant;
  }
  return best;
}

function inPriceRange(price, range) {
  if (range === 'all') return true;
  if (price === undefined) return false;
  if (range === 'under20') return price < 2000;
  if (range === '20to40') return price >= 2000 && price < 4000;
  return range === '40plus' && price >= 4000;
}

// The oldest seeds are all from the same town. Give each category an
// in-stock place in the first row(s), preferring a different area each time.
// No product id, shop name, price or sales figure is used as a ranking signal.
function categoryPicks(result, areaById) {
  const groups = new Map(), areas = new Set(), picks = new Set();
  const ready = result.filter(item => item.price !== undefined);
  // An entirely unconfigured catalog is still browsable. No action or price
  // filter can treat these products as orderable without confirmed inventory.
  for (const { product } of ready.length ? ready : result) {
    if (!groups.has(product.category)) groups.set(product.category, []);
    groups.get(product.category).push(product);
  }
  for (const group of groups.values()) {
    const pick = group.find(p => !areas.has(areaById.get(p.id)?.id)) || group[0];
    picks.add(pick);
    areas.add(areaById.get(pick.id)?.id);
  }
  for (const { product } of ready) picks.add(product);
  for (const { product } of result) picks.add(product);
  return [...picks];
}

export function filterSpecialties(products, filters, availability, regions = []) {
  const { category = 'all', query = '', region = 'all', price = 'all', sort = 'default', inStock = false } = filters;
  const areaById = new Map();
  for (const area of regions) {
    if (!area.preview) for (const id of area.productIds) areaById.set(id, area);
  }
  const result = [];
  for (const product of products) {
    if (!isProductAvailable(product) || (category !== 'all' && category !== product.category)) continue;
    const area = areaById.get(product.id);
    if (region !== 'all' && area?.id !== region) continue;
    if (query && !matchesProduct(product, query, [area?.name, area?.province])) continue;
    const variant = cheapestAvailableVariant(product, availability);
    if ((inStock && !variant) || !inPriceRange(variant?.price, price)) continue;
    result.push({ product, price: variant?.price });
  }
  if (sort === 'price-asc' || sort === 'price-desc') {
    const direction = sort === 'price-asc' ? 1 : -1;
    result.sort((a, b) => {
      if (a.price === undefined || b.price === undefined) return Number(a.price === undefined) - Number(b.price === undefined);
      return direction * (a.price - b.price);
    });
  } else if (category === 'all' && region === 'all' && !query && !inStock && price === 'all') {
    return categoryPicks(result, areaById);
  }
  return result.map(item => item.product);
}
