import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE_CATALOG, createOrder } from '../public/model.js';
import { localStorefront } from '../public/storefront-data.js';
import { getBuyerState } from '../public/buyer-state-store.js';
import { isCloudMode } from '../public/cloud-client.js';
import {
  captureText, createRefreshQueue, offerNotice, offerSnapshot, restoreText, shoppingFingerprint
} from '../public/cloud-refresh.js';

test('focus and visibility bursts share one in-flight read, with manual retry and idle-only polling', async () => {
  let now = 0, visible = false, idle = true, started = 0, finish;
  const request = createRefreshQueue({
    now: () => now,
    visible: () => visible, idle: () => idle,
    read: task => new Promise(resolve => {
      started++;
      finish = () => resolve(task.manual);
    })
  });
  const run = async (reason, manual) => {
    const task = request(reason);
    assert.ok(task);
    await Promise.resolve();
    finish();
    assert.equal(await task, manual);
  };
  for (const event of ['poll', 'resume', 'online', 'route']) assert.equal(request(event), undefined);
  visible = true;
  const first = request('resume');
  assert.equal(request('resume'), first);
  assert.equal(request('route'), first);
  assert.equal(request('manual'), first);
  await Promise.resolve();
  assert.equal(started, 1);
  finish();
  assert.equal(await first, true);
  now += 2000;
  assert.equal(request('resume'), undefined);
  assert.equal(request('route'), undefined);
  await run('manual', true);
  now += 4000;
  await run('resume', false);
  now += 13000;
  await run('route', false);
  assert.equal(request('poll'), undefined);
  now += 120000;
  idle = false;
  assert.equal(request('poll'), undefined);
  idle = true;
  await run('poll', false);
  assert.equal(started, 5);
});

test('read failure releases the next explicit reconnect without retrying by itself', async () => {
  let reads = 0;
  const request = createRefreshQueue({
    read: () => { if (++reads === 1) throw new Error('network'); return true; },
    visible: () => true, idle: () => true
  });
  await assert.rejects(request('resume'), /network/);
  assert.equal(reads, 1);
  assert.equal(await request('online'), true);
  assert.equal(reads, 2);
});

test('resuming a hidden tab rechecks the session after an earlier request finishes', async () => {
  const started = [];
  let finish;
  const request = createRefreshQueue({
    visible: () => true, idle: () => true, now: () => 42,
    read: task => {
      started.push(task);
      if (started.length === 1) return new Promise(resolve => { finish = resolve; });
    }
  });
  const first = request('resume');
  await Promise.resolve();
  request.suspend();
  const second = request('resume'), focus = request('resume');
  assert.equal(started[0].stale, true);
  finish();
  await Promise.all([first, second, focus]);
  assert.equal(started.length, 2);
  assert.equal(started[1].reason, 'resume');
});

test('read times and loading flags do not invalidate the full shopping view', () => {
  const state = { accountId: 'buyer', ready: true, cart: [], favorites: [], recent: [], preferredAddress: 'gansu', version: 2 };
  assert.equal(shoppingFingerprint(state), shoppingFingerprint({ ...state, lastSyncedAt: 'now', loading: true }));
  for (const change of [{ accountId:'other' }, { version: 3 }, { ready:false }, { favorites:['pear'] }, { error:'offline' }]) {
    assert.notEqual(shoppingFingerprint(state), shoppingFingerprint({ ...state, ...change }));
  }
});

test('refresh restores unsent text, cursor and scroll without replacing server-owned checkbox values', () => {
  const query = '#specialty-search input[name="keyword"]';
  const nodes = new Map([
    [query, { value:'洋芋 500g', selectionStart:1, selectionEnd:2, scrollTop:7 }],
    ['#chat-form input[name="message"]', { value:'什么时候发货' }],
    ['#specialty-stock', { checked:true }]
  ]);
  const document = { querySelector: key => nodes.get(key), activeElement: nodes.get(query) };
  const snapshot = captureText(document);
  nodes.set(query, {
    value:'', focus(options) { this.options = options; },
    setSelectionRange(start, end) { this.range = [start, end]; }
  });
  nodes.set('#chat-form input[name="message"]', { value:'' });
  nodes.set('#specialty-stock', { checked:false });
  restoreText(document, snapshot);
  assert.equal(nodes.get(query).value, '洋芋 500g');
  assert.deepEqual(nodes.get(query).range, [1,2]);
  assert.equal(nodes.get(query).scrollTop, 7);
  assert.deepEqual(nodes.get(query).options, { preventScroll:true });
  assert.equal(nodes.get('#chat-form input[name="message"]').value, '什么时候发货');
  assert.equal(nodes.get('#specialty-stock').checked, false);
});

test('notifications compare the exact selected pack, preserve cents and prioritize shortages', () => {
  const offers = (price, stock, status = 'published') => offerSnapshot([{
    id:'pear', status, name:'梨', variants:[
      {id:'small', label:'小份', price}, {id:'family', label:'大份', price:3000}
    ]
  }], (_, id) => ({stock:id === 'family' ? stock : 1}));
  const selected = [{productId:'pear', variant:'family', quantity:3}];
  const original = offers(1234, 4);
  assert.equal(offerNotice(original, offers(1290, 4), selected), '');
  assert.match(offerNotice(original, offers(1290, 4), []), /梨.*小份.*12\.34.*12\.90/);
  assert.match(offerNotice(original, offers(1290, 2), selected), /大份.*仅余 2 份/);
  assert.match(offerNotice(original, offers(1290, 0), []), /大份.*缺货/);
  assert.match(offerNotice(offers(1290, 0), original, selected), /补货/);
  assert.match(offerNotice(original, offers(1290, 0, 'offline'), selected), /已下架/);
  assert.equal(offerNotice(original, offers(1234, null), selected), '');
});

test('buyer app shares a Sites session read across resume events and protects private drafts on reconnect', async t => {
  // Execute app.js and all of its real stores. Only the platform DOM, clocks
  // and HTTP boundary are substituted. No service, cookies or profile is used.
  const calls = [], localAccess = [], session = new Map(), events = {};
  const products = structuredClone(BASE_CATALOG).map(p => ({ ...p, version:1 }));
  const directory = JSON.parse(JSON.stringify(localStorefront(products)).replaceAll('shop-local-demo', 'shop-' + 'a'.repeat(24)));
  const line = { productId:'jingtai-apple', variant:'small', quantity:1 };
  const order = { ...createOrder({ ...line, address:'gansu' }, 'DEMO-RESUME'), version:1, updatedAt:new Date().toISOString() };
  let who = 'one', stock = 6, offline = false, invalidShopping = false, catalogUnavailable = true;
  const endpoints = ['session','products','inventory','storefront','me/shopping','orders'];
  const once = () => assert.deepEqual(calls.splice(0).sort(), [...endpoints].sort());
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.method || 'GET', 'GET');
    const endpoint = url.slice('/api/v1/'.length);
    calls.push(endpoint);
    if (offline) throw new Error('simulated disconnect');
    if (endpoint === 'products' && catalogUnavailable) return Response.json({ message:'未能读取云端商品' }, {status:403});
    const state = {
      cart: who === 'one' ? [{ ...line, selected:true }] : [], recent:[], favorites:[], preferredAddress:'gansu'
    };
    return Response.json({
      session:{ user:who ? { id:who, name:'测试账号' + who } : null, canManage:false, role:'buyer' },
      products:{ products }, storefront:directory, orders:{ orders:who === 'one' ? [order] : [] },
      inventory:{ inventories:products.map(p => ({ productId:p.id, configured:true, stocks:{ small:stock, family:6 },
        version:1, batchId:'batch', batchCode:'code', harvestDate:'', note:'' })) },
      'me/shopping':invalidShopping ? {} : { state, version:1, updatedAt:null }
    }[endpoint]);
  });
  const element = () => ({
    innerHTML:'', dataset:{}, scrollTop:0, children:[], hidden:false, focus(){}, matches:()=>false,
    classList:{ add(){}, remove(){}, toggle(){}, contains:()=>false }, querySelectorAll:()=>[], querySelector:()=>null
  });
  const elements = new Map(['#app','#tabbar','#modal-root','.workspace','#catalog-sync','#toast',
    '#store-actions','.store-header','#mode-label'].map(id => [id, element()]));
  const app = elements.get('#app'), location = { hash:'#/specialties/fruit' };
  const keyword = '#specialty-search input[name="keyword"]', message = '#chat-form input[name="message"]';
  let html = '', renders = 0;
  Object.defineProperty(app, 'innerHTML', { get: () => html, set: value => {
    html = value;
    renders++;
    for (const selector of [keyword, message]) {
      elements.delete(selector);
      if (value.includes('id="' + selector.slice(1).split(' ')[0] + '"')) elements.set(selector, { ...element(), value:'' });
    }
  }});
  const listen = (name, fn) => { events[name] = fn; };
  const document = { querySelector:id => elements.get(id), querySelectorAll:()=>[], addEventListener:listen, hidden:false, activeElement:element() };
  const values = { document, location, window:{ addEventListener:listen },
    sessionStorage:{ getItem:k => session.get(k), setItem:(k,v) => session.set(k,v), removeItem:k => session.delete(k) },
    localStorage:{ getItem:k => localAccess.push(k), setItem:k => localAccess.push(k) }
  };
  for (const [name, value] of Object.entries(values)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable:true, value });
    t.after(() => { if (original) Object.defineProperty(globalThis, name, original); else delete globalThis[name]; });
  }
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'setInterval', fn => { events.poll = fn; });
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const click = action => events.click({ target:{ ...element(), closest:()=>({ dataset:{ action } }) } });
  const open = page => { location.hash = '#/' + page; events.hashchange(); };
  await import('../public/app.js');
  await new Promise(resolve => setImmediate(resolve));
  once();
  assert.match(html, /商品资料暂时无法读取/);
  assert.doesNotMatch(html, /data-action="x-quick-add"/);
  assert.equal(elements.get('#mode-label').textContent, '云端演示');
  catalogUnavailable = false;
  await click('refresh-cloud');
  once();
  assert.match(html, /data-category="fruit" aria-pressed="true"/);
  assert.equal(getBuyerState().cart.length, 1);
  app.scrollTop = 412;
  elements.get(keyword).value = '还未提交的搜索词';
  products[0].variants[0].price += 120;
  now += 4000;
  await Promise.all([events.focus(), events.visibilitychange(), events.pageshow({ persisted:true })]);
  once();
  assert.match(elements.get('#toast').textContent, /价格由/);
  assert.equal(app.scrollTop, 412);
  assert.equal(elements.get(keyword).value, '还未提交的搜索词');
  assert.equal(location.hash, '#/specialties/fruit');
  const prior = renders;
  now += 120000;
  document.hidden = true;
  await events.poll();
  assert.equal(calls.length, 0);
  document.hidden = false;
  await events.poll();
  once();
  assert.equal(renders, prior, 'identical server results do not replace the page');
  stock = 0;
  await click('refresh-cloud');
  once();
  assert.match(elements.get('#toast').textContent, /缺货/);
  open('orders');
  assert.match(html, /DEMO-RESUME/);
  open('support');
  elements.get(message).value = '未发送的模拟咨询';
  offline = true;
  events.offline();
  await click('x-quick-add');
  assert.equal(calls.length, 0);
  assert.match(elements.get('#toast').textContent, /云端连接尚未恢复/);
  await click('refresh-cloud');
  assert.deepEqual(calls.splice(0), ['session']);
  assert.equal(isCloudMode(), true);
  assert.equal(getBuyerState().cart.length, 0);
  assert.equal(elements.get(message).value, '');
  assert.match(elements.get('#catalog-sync').innerHTML, /网络已断开|同步失败/);
  offline = false;
  await events.online();
  once();
  assert.equal(elements.get(message).value, '未发送的模拟咨询');
  who = 'two';
  await click('refresh-cloud');
  once();
  assert.equal(elements.get(message).value, '');
  assert.equal(getBuyerState().accountId, 'two');
  assert.deepEqual(getBuyerState().cart, []);
  open('orders');
  assert.doesNotMatch(html, /DEMO-RESUME/);
  open('cart');
  invalidShopping = true;
  await click('x-refresh-buyer');
  once();
  assert.match(html, /购物资料暂时无法读取/);
  assert.match(elements.get('#catalog-sync').innerHTML, /购物资料待核对/);
  open('mine');
  const link = (action, page) => {
    const href = '/' + action + '-with-chatgpt?return_to=' + encodeURIComponent('/index.html#/' + page);
    assert.ok(html.includes('href="' + href + '" target="_top"'), href);
  };
  link('signout', 'mine');
  who = null;
  await click('refresh-cloud');
  assert.deepEqual(calls.splice(0).sort(), ['inventory','products','session','storefront']);
  link('signin', 'mine');
  for (const [path, destination] of [
    ['cart','cart'], ['cart-checkout','cart'], ['favorites','favorites'],
    ['checkout','product/jingtai-apple'], ['order/DEMO-RESUME','order/DEMO-RESUME'],
    ['order/https%3A%2F%2Fexample.test','orders'], ['cart/https%3A%2F%2Fexample.test','cart']
  ]) {
    open(path);
    link('signin', destination);
  }
  assert.deepEqual(localAccess, []);
  assert.equal(session.has('longshang-demo-selection-v2'), false);
});
