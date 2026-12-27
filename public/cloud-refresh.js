// A tab becoming visible, regaining focus and returning from the back/forward
// cache can all describe the same trip back to the shop. Share one read.
export function createRefreshQueue({ read, visible, idle, now = Date.now }) {
  let current, lastRead = -Infinity, lastResume = -Infinity;
  function request(reason = 'manual') {
    const manual = reason === 'manual';
    const automatic = ['resume', 'online', 'route', 'poll'].includes(reason);
    if (automatic && !visible()) return;
    if (current) {
      // A read which began before the tab was hidden may belong to another
      // session. Finish it first, then share one fresh identity check.
      if (current.stale) return current.promise.then(() => request(reason));
      if (manual) current.manual = true;
      return current.promise;
    }
    const time = now();
    if (reason === 'poll' && (!idle() || time - lastRead < 90000)) return;
    if (reason === 'route' && time - lastRead < 12000) return;
    if (reason === 'resume' && time - lastResume < 3000) return;
    if (reason === 'resume' || reason === 'online' || manual) lastResume = time;
    lastRead = time;
    const task = { manual, reason };
    current = task;
    task.promise = Promise.resolve().then(() => read(task)).finally(() => { current = null; });
    return task.promise;
  }
  request.suspend = () => {
    if (current) current.stale = true;
    lastResume = -Infinity;
  };
  return request;
}

// Only user-authored text is restorable. Checkbox state, quantities and prices
// must come from the refreshed account and catalog, never the previous DOM.
const fields = [
  '#header-search input[name="keyword"]',
  '#journey-search input[name="keyword"]',
  '#specialty-search input[name="keyword"]',
  '#chat-form input[name="message"]',
  '#aftersale-form textarea[name="description"]'
];

export function captureText(document) {
  return fields.flatMap(selector => {
    const field = document.querySelector(selector);
    return field ? [{
      selector, value: field.value, active: document.activeElement === field,
      start: field.selectionStart, end: field.selectionEnd, top: field.scrollTop
    }] : [];
  });
}

export function restoreText(document, snapshot) {
  for (const { selector, value, active, start, end, top } of snapshot) {
    const field = document.querySelector(selector);
    if (!field) continue;
    field.value = value;
    if (active) {
      field.focus({ preventScroll: true });
      if (Number.isInteger(start) && Number.isInteger(end)) field.setSelectionRange(start, end);
    }
    field.scrollTop = top;
  }
}

// Ignore read timestamps and transient loading flags. A successful read of
// identical data should leave focused fields, video playback and scroll alone.
export function shoppingFingerprint(state) {
  return JSON.stringify([state.accountId, state.ready, state.error, state.version,
    state.cart, state.favorites, state.recent, state.preferredAddress]);
}

export function offerSnapshot(products, availability) {
  const offers = new Map();
  for (const product of products) {
    if (product.status !== 'published') continue;
    for (const pack of product.variants) {
      offers.set(product.id + '/' + pack.id, {
        name: product.name, label: pack.label, price: pack.price,
        stock: availability(product, pack.id, 1).stock
      });
    }
  }
  return offers;
}

// Prioritize the selected pack or cart lines, including a partial stock-out
// (a shopper wants three packs and only two are still available).
export function offerNotice(previous, current, choices) {
  const rows = choices.length
    ? choices.map(row => [row.productId + '/' + row.variant, row.quantity])
    : Array.from(previous.keys(), key => [key, 1]);
  let price = '', restock = '';
  for (const [key, quantity] of rows) {
    const before = previous.get(key), after = current.get(key);
    if (!before) continue;
    const label = before.name + ' · ' + before.label;
    if (!after) return before.name + ' 已下架，请重新选择。';
    if (!Number.isInteger(after.stock)) continue;
    if (before.stock >= quantity && after.stock < quantity) {
      return label + (after.stock ? ' 仅余 ' + after.stock + ' 份，请调整数量。' : ' 暂时缺货。');
    }
    if (!price && before.price !== after.price) {
      price = label + ' 价格由 ¥' + (before.price / 100).toFixed(2) + ' 调整至 ¥' + (after.price / 100).toFixed(2) + '，请核对。';
    }
    if (!restock && before.stock === 0 && after.stock > 0) restock = label + ' 已补货。';
  }
  return price || restock;
}
