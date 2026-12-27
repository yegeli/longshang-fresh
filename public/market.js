import { esc, icon } from './ui.js';
import { money, isProductAvailable } from './model.js';
import { CATEGORY_NAMES, displayProductImage, matchesRegionalProduct } from './regional-catalog.js';
import { cheapestAvailableVariant } from './discovery.js';

// Individual, two-colour drawings keep the category bar legible on small screens.
const drawings = {
  fruit: `<path fill="#ee8b65" d="M22 16C5 8 4 34 15 40c3 2 5 0 8 0 4 0 6 2 9 0 9-6 12-29-4-25l-6 1Z"/><path d="M23 17Q24 8 18 5"/><path fill="#8bb171" d="M24 12Q24 3 36 5q-2 9-12 7Z"/><path stroke="#ffecd5" d="M15 21q-3 3-2 7"/>`,
  dried: `<path fill="#f6b965" d="M9 32Q1 23 12 16L26 7q9-4 13 5t-7 14Q16 36 9 32Z"/><path d="M21 11q7 2 9 15M15 16l3 4m-8 2 3 4m13-15 3 3m3-3 3 4"/><path fill="#e8965e" d="M20 40q-3-12 12-17l7-1q4 17-19 18Z"/><path d="m24 36 10-9"/>`,
  vegetable: `<path fill="#f4c768" d="M12 36Q12 18 28 8q6-4 10 1c4 5-6 23-15 27Z"/><path d="m23 13 11 7M19 19l10 7M33 11 21 27"/><path fill="#8db978" d="M9 43q6-17-2-25 13 3 13 17 6-8 22-10-8 16-28 15l-5 3Z"/><path d="M14 39q3-9-2-14m6 14 13-7"/>`,
  grain: `<path d="M10 43 36 10"/><path fill="#f5c069" d="M16 35Q6 31 9 20q9 4 7 15Zm6-8q-10-5-5-14 8 4 5 14Zm6-8q-9-4-3-14 7 5 3 14Zm4-5q-1-10 10-11 0 11-10 11ZM16 35q7-5 16 0-10 10-16 0Zm6-8q8-6 16-1-9 9-16 1Zm7-8q5-7 15-4-5 10-15 4Z"/>`,
  pantry: `<rect x="12" y="5" width="11" height="6" rx="1.5" fill="#d4934e"/><path fill="#f7cb81" d="M14 11v7q-7 5-7 10v10q0 4 4 4h13q4 0 4-4V28q0-5-7-10v-7Z"/><path fill="#fff3d7" d="M7 26h21v10H7Z"/><path d="M14 31h6m15-17q1-5 7-5"/><path fill="#e2754f" d="M32 14q-4 0-3 5 5 14 0 21 13-7 10-21 0-5-7-5Z"/>`,
  snack: `<path fill="#e7a857" d="M6 21a17 12 0 0 1 34 0v10a17 11 0 0 1-34 0Z"/><ellipse cx="23" cy="21" rx="17" ry="12" fill="#f9ce84"/><path d="M19 22q-9-2-3-6 4-1 6 2 2-7 7-3 3 3-2 5 10 2 3 6-5 1-7-3-4 7-8 3-3-3 4-4ZM12 31v7m7-5v8m8-8v8m7-11v8"/>`
};
const shortNames = { fruit:'鲜果', dried:'干果', vegetable:'鲜蔬', grain:'杂粮', pantry:'调味', snack:'小食' };

export function categoryRail(items) {
  const controls = Object.entries(CATEGORY_NAMES).map(([id, label]) => {
    const count = items.filter(item => isProductAvailable(item) && item.category === id).length;
    if (!count) return '';
    return `<button class="category-shortcut category-${id}" data-action="navigate" data-route="specialties/${id}" aria-label="${label}，${count}款">
      <span><svg width="38" height="38" viewBox="0 0 48 48" stroke="#54432d" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true">${drawings[id]}</svg></span>
      <strong><span>${label}</span><b>${shortNames[id]}</b><small>${count} 款好物</small></strong>
    </button>`;
  }).join('');
  return controls ? `<nav class="category-rail" aria-label="按品类逛特产馆">${controls}</nav>` : '';
}

const covers = [
  ['jingtai-apple', 'cover-orchard', '果园里的红富士苹果'],
  ['millet', 'cover-millet', '小米、荞麦与红芸豆'],
  ['jingtai-jujube', 'cover-dried', '红枣与核桃']
];
const forward = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>';
const originLabel = (product, area) => {
  const place = area?.name || product.origin || '西北风味';
  return place.replace(/（模拟(?:产地)?）/gu, '').replace(/\s*·\s*/gu, ' · ').trim();
};

export function featureBanner(items, index, api, regions) {
  const published = items.filter(isProductAvailable);
  if (!published.length) return '';
  const ready = published.filter(item => cheapestAvailableVariant(item, api.availability));
  const candidates = ready.length ? ready : published;
  const action = ready.length ? '去选购' : '查看详情';
  const slides = covers.flatMap(([id, file, note]) => {
    const item = candidates.find(item => item.id === id);
    if (!matchesRegionalProduct(item)) return [];
    // A merchant-provided hero must take precedence over a generic illustration.
    const custom = item.imageMediaId || displayProductImage(item) !== `assets/${id}.webp`;
    return [{ item, url: custom ? api.imageFor?.(item) || item.image : `assets/${file}.webp`, note: custom ? item.name : note, custom }];
  });
  if (!slides.length) {
    const item = candidates[0];
    slides.push({ item, url: api.imageFor?.(item) || item.image, note: item.name, custom: true });
  }
  const selected = ((index % slides.length) + slides.length) % slides.length;
  const { item, url, note, custom } = slides[selected];
  const area = regions.find(region => !region.preview && region.productIds.includes(item.id));
  return `<section class="market-hero${custom ? ' has-custom-image' : ''}" aria-label="本期推荐" aria-roledescription="轮播图">
    <img src="${esc(url || 'assets/orchard.jpg')}" fetchpriority="high" alt="${esc(note)}示意图">
    <div class="market-hero-copy" aria-live="polite" aria-atomic="true">
      <span class="cover-origin">${icon('pin', 16)} <span>${esc(originLabel(item, area))}</span></span>
      <h1>${esc(item.name)}</h1>
      <p>${esc(item.subtitle)}</p>
      <button class="hero-buy" data-action="view-product" data-product="${esc(item.id)}" aria-label="${action}${esc(item.name)}">${action} ${forward}</button>
    </div>
    ${slides.length > 1 ? `<div class="cover-nav">${slides.map((slide,i) => `<button aria-label="切换至${esc(slide.item.name)}" data-action="cover-index" data-index="${i}" aria-pressed="${selected===i}"><span></span></button>`).join('')}</div>
      <div class="cover-arrows"><button data-action="cover-shift" data-direction="-1" aria-label="上一张推荐">${icon('back',21)}</button><button data-action="cover-shift" data-direction="1" aria-label="下一张推荐">${icon('arrow',21)}</button></div>` : ''}
  </section>`;
}

const promotedIds = ['jingtai-apple', 'longnan-walnut', 'seedless-grape', 'millet', 'lanzhou-lily', 'dunhuang-apricot', 'gangu-chili', 'lily-pastry', 'bailan-melon', 'longnan-pepper', 'jingtai-jujube', 'highland-barley'];
export function recommendations(items, selection, availability) {
  const published = items.filter(isProductAvailable);
  const byId = new Map(published.map(product => [product.id, product]));
  const chosen = promotedIds.map(id => byId.get(id)).filter(matchesRegionalProduct);
  const ready = [], waiting = [];
  for (const item of [...chosen, ...published.filter(item => !chosen.includes(item))]) {
    if (selection === 'table' && !['grain', 'pantry', 'vegetable'].includes(item.category)) continue;
    const variant = cheapestAvailableVariant(item, availability);
    if (selection === 'value' && (!variant || variant.price >= 2000)) continue;
    (variant ? ready : waiting).push(item);
  }
  return [...ready, ...waiting];
}

export function marketCard(product, { availability, imageFor, area, selected = false }) {
  const available = isProductAvailable(product);
  const choice = cheapestAvailableVariant(product, availability);
  const variant = choice || product.variants.reduce((a,b) => a.price <= b.price ? a : b);
  const status = choice ? '' : !available ? '未上架'
    : availability?.(product, variant.id, 1)?.stock === null ? '库存待确认' : '待备货';
  const name = esc(product.name), id = esc(product.id), weight = esc(variant.weight.replace(/^净(?:重|含量)\s*/u,''));
  const cost = money(variant.price);
  return `<article class="catalog-card">
    <button class="card-view" data-action="view-product" data-product="${id}" aria-label="查看${name}，${weight}，模拟价${cost}元${status ? '，' + status : ''}">
      <span class="card-photo">
        <img src="${esc(imageFor(product))}" alt="${name}示意图" loading="lazy" decoding="async">
        <span class="card-location">${icon('pin',13)}${esc(originLabel(product,area))}</span>
      </span>
      <span class="card-info"><strong>${name}</strong><span>${weight} · ${esc(variant.label)}</span>
        <span class="card-amount"><b><small>¥</small>${cost}</b><em>${status}</em></span>
      </span>
    </button>
    <button class="card-save" data-action="x-favorite" data-product="${id}" aria-pressed="${selected}" aria-label="${selected ? '取消收藏' : '收藏'}${name}">${icon('heart',18)}</button>
    <button class="card-add" data-action="x-quick-add" data-product="${id}" data-variant="${esc(variant.id)}" data-price="${variant.price}" aria-label="加入购物车，${name}，${weight}" ${choice ? '' : 'disabled'}><span>${icon('plus',20)}</span></button>
  </article>`;
}

export function renderStoreHeader(page, count, cloud, document = globalThis.document) {
  const area = document.querySelector('#store-actions');
  if (!area) return;
  const active = ({region:'regions',origin:'regions',shop:'shops',search:'specialties',collection:'specialties',guide:'specialties'})[page] || page;
  document.querySelectorAll('#desktop-nav [data-route]').forEach(button => {
    if (button.dataset.route === active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  document.querySelector('.store-header').dataset.page = page;
  document.querySelector('#mode-label').textContent = cloud ? '云端演示' : '本机演示';
  area.innerHTML = `<button class="header-cart" data-action="navigate" data-route="cart" aria-label="购物车，${count}份商品">
      <span>${icon('cart',23)}${count ? `<b class="cart-badge">${count>99?'99+':count}</b>` : ''}</span>购物车</button>
    <button class="header-mine" data-action="navigate" data-route="mine" aria-label="我的">${icon('user',22)}我的</button>
    <button class="header-support" data-action="support" aria-label="客服与帮助">${icon('chat',22)}</button>`;
}
