import { CATALOG, PRODUCT, setCatalog, getProduct, ADDRESSES, STORAGE_KEY, quote, money, createOrder, validOrders, createAfterSale, updateAfterSale, receiveOrder, orderItems, isProductAvailable } from './model.js';
import { icon, esc } from './ui.js';
import { createExperience } from './experience.js';
import { CATALOG_KEY, readCatalog, initializeCatalog, refreshCatalog } from './catalog-store.js';
import { hydrateMedia, imageFor, videoFor, mediaErrorFor } from './media-store.js';
import { isCloudMode, getCloudState, initializeCloudMode } from './cloud-client.js';
import { loadCloudOrders, loadCloudOrder, quoteCloudOrder, submitCloudOrder, mutateCloudOrder, createOrderRequestKey } from './order-store.js';
import { refreshBuyerInventory, inventoryFor, availability, inventoryFingerprint } from './buyer-inventory.js';
import { marketCard, renderStoreHeader } from './market.js';
import { CATEGORY_NAMES } from './regional-catalog.js';
import { createJourney } from './journey.js';
import { getBuyerState, refreshBuyerState, mutateBuyerState, clearBuyerState } from './buyer-state-store.js';
import { refreshStorefront, getStorefrontState, shopForProduct, regionForProduct } from './storefront-store.js';
import { createRefreshQueue, captureText, restoreText, shoppingFingerprint, offerSnapshot, offerNotice } from './cloud-refresh.js';
let catalogLoadError='', catalogReady=false, catalogRefreshing=false, catalogPending=false;
setCatalog([]);
try { await initializeCatalog(); catalogReady=true; } catch(error) { catalogLoadError=error.message; }
const [initialMediaIssues] = await Promise.all([
  hydrateMedia(CATALOG), refreshBuyerInventory(), refreshStorefront({products:CATALOG}),
  isCloudMode() && refreshBuyerState()
]);

const app = document.querySelector('#app');
const tabbar = document.querySelector('#tabbar');
const modalRoot = document.querySelector('#modal-root');
const selection = {};
function selectionKey() {
  if (!isCloudMode()) return 'longshang-demo-selection-v2';
  const account = getCloudState().session?.user?.id;
  return account ? 'longshang-cloud-selection-v1:' + encodeURIComponent(account) : '';
}
function restoreSelection() {
  Object.assign(selection, { productId:'jingtai-apple', variant:'small', quantity:1, address:'gansu' });
  const key = selectionKey();
  try {
    const saved = key && JSON.parse(sessionStorage.getItem(key) || 'null');
    if (saved && getProduct(saved.productId) && ['small','family'].includes(saved.variant)
      && Number.isInteger(saved.quantity) && saved.quantity >= 1 && saved.quantity <= 10) {
      Object.assign(selection, { productId:saved.productId, variant:saved.variant, quantity:saved.quantity });
      if (!isCloudMode() && ADDRESSES.some(a => a.id === saved.address)) selection.address = saved.address;
    }
  } catch {}
  if (isCloudMode() && getBuyerState().ready) selection.address = getBuyerState().preferredAddress;
}
restoreSelection();
let orderFilter = 'all', originCategory = 'fruit';
let orders = [], persistence = true, submitting = false, modalFocus, toastTimer;
let afterDraft = { orderId: '', type: 'refund', reason: '', description: '', hasEvidence: false };
const chat = [];
const reasonLabels = { damaged:'破损 / 坏果', spec:'重量或规格不符', delivery:'配送问题', other:'其他问题' };
const typeLabels = { refund:'退款演示', replacement:'补发演示' };
const statusLabels = { submitted:'待处理（模拟）', resolved:'已完成（模拟）', withdrawn:'已撤回（模拟）' };
const FAQs = [
  {id:'flow',q:'怎样完整体验这套商城？',a:'先在产区或采购者店铺选商品，收藏或加入购物车，同店商品可生成一笔模拟订单。商家在后台模拟发货后，买家在订单确认模拟收货；有问题可申请售后并查看处理意见。全部使用模拟资料，不会扣款。'},
  {id:'sync',q:'换手机后能看到什么？',a:'云端模式登录同一账号后，商品、购物车、收藏、足迹、示例收货地区偏好、订单与售后可同步。旧本机演示资料不会自动上传，客服对话只保留在当前页面。'},
  { id:'size', q:'苹果到底有多大？', a:'苹果详情里可以查看果径与规格说明。目前演示果径为 75–85mm；正式商品会按实际分级填写，并配上测量实拍。净重不包含纸箱和缓冲材料。' },
  { id:'goji', q:'枸杞怎么选规格？', a:'当前演示提供 100g 尝鲜装和 250g 分享装。请在商品页查看颗粒、干燥程度与包装信息。当前所有价格和规格都为示例，不代表实际货源。' },
  { id:'shipping', q:'运费怎么算？', a:'演示按每笔订单计算：甘肃示例地址 6 元，陕西示例地址 10 元。其他地区暂未开放演示下单；正式运费需确认首重、续重和配送范围。' },
  { id:'aftersale', q:'收到坏果怎么办？', a:'在“我的订单”找到对应商品，点击“申请售后”，选择问题与处理方式，可添加示例凭证并提交。云端模式登录后可同步售后记录，由管理后台模拟处理；没有实际退款或补发。' },
  { id:'dispatch', q:'什么时候发货？', a:'当前为无支付的演示版，所有订单都不会真实发货。正式上架后，商品页会明确采摘批次、预计出库时间和快递覆盖范围。' }
];
if (!isCloudMode()) { try { orders = validOrders(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')); } catch { persistence = false; } }
function persist(){ if(isCloudMode())return; try{ localStorage.setItem(STORAGE_KEY,JSON.stringify(orders)); }catch{ persistence=false; toast('本浏览器无法保存，当前记录将在页面关闭后消失。'); } }
function refreshStoredOrders(){ if(isCloudMode()||!persistence)return; try{orders=validOrders(JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]'));}catch{persistence=false;} }
let displayedCheckout = null;
const scrollPositions=new Map(), productSources=new Map(), routeSources=new Map();
let navigationIntent=null;
function routeKey(){return route().map(value=>encodeURIComponent(value)).join('/');}
function productBack(id){return productSources.get(id)||(shopForProduct(id)?`shop/${shopForProduct(id).id}`:'specialties');}
function backRoute(page,id,fallback){return routeSources.get(`${page}/${encodeURIComponent(id)}`)||fallback;}
function isAncestor(path,from){const seen=new Set();while(from&&!seen.has(from)){if(from===path)return true;seen.add(from);const [page,id]=from.split('/');from=page==='product'?productSources.get(decodeURIComponent(id||'')):routeSources.get(from);}return false;}
function rememberPosition(){scrollPositions.set(routeKey(),app.scrollTop);if(scrollPositions.size>100)scrollPositions.delete(scrollPositions.keys().next().value);}
let syncError = '', sessionChecking = false, disconnectedDraft = null;
let ordersReady = !isCloudMode(), ordersRefreshing = false, ordersError = '', ordersSyncedAt = '';
let ordersAccount = getCloudState().session?.user?.id || '', orderSyncPending = false, orderMutationRevision = 0;
const cloudPendingPrefix = 'longshang-cloud-pending-order-v1:';
const confirmedCartRequests=new Map();
function buyerAuthLink(signOut = false) {
  const [page, id] = route();
  let destination = 'orders';
  if (signOut || page === 'mine') destination = 'mine';
  else if (page === 'cart-checkout') destination = 'cart';
  else if (page === 'checkout' && getProduct(selection.productId)) destination = 'product/' + encodeURIComponent(selection.productId);
  else if (['order','aftersale'].includes(page) && /^DEMO-[A-Z0-9-]{1,100}$/.test(id)) destination = page + '/' + id;
  return `/${signOut ? 'signout' : 'signin'}-with-chatgpt?return_to=${encodeURIComponent('/index.html#/' + destination)}`;
}
function accountPanel() {
  if (!isCloudMode()) return '';
  const user = getCloudState().session?.user;
  return `<div class="buyer-account"><div><strong>${user ? esc(user.name || user.email) : '登录后同步订单'}</strong><p>${user ? '手机和电脑登录同一账号，同步购物车、收藏、足迹、订单与售后。' : '商品可先逛，模拟下单前需要登录。'}</p></div><a class="secondary small" href="${buyerAuthLink(!!user)}" target="_top">${user ? '退出登录' : '登录账号'}</a></div>`;
}
function cloudOrderNotice() {
  if (!isCloudMode()) return '';
  const time = ordersSyncedAt ? new Intl.DateTimeFormat('zh-CN', { hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'Asia/Shanghai' }).format(new Date(ordersSyncedAt)) : '';
  return `<div class="order-cloud-status ${ordersError ? 'has-error' : ''}" role="status"><span>${esc(ordersRefreshing ? '正在读取云端订单…' : ordersError || (orderSyncPending ? '订单有更新，点击刷新查看' : `订单与售后已接入云端${time ? ' · 上次同步 '+time : ''}`))}</span><button class="text-link" data-action="refresh-orders" ${ordersRefreshing ? 'disabled' : ''}>${ordersRefreshing ? '读取中' : '刷新订单'}</button>${getPendingCloudOrder() ? '<button class="text-link" data-action="retry-pending-order">确认上次下单结果</button>' : ''}</div>`;
}
function cloudOrderGate(needsOrders = true) {
  if (!isCloudMode()) return '';
  if (getCloudState().error) return '<section class="empty-orders"><h2>暂时无法确认登录状态</h2><p>请检查网络后重新读取，购物资料仍保存在云端。</p><button class="primary" data-action="refresh-cloud">重新读取</button></section>';
  if (!getCloudState().session?.user) return `<section class="empty-orders"><div class="empty-illustration">${icon('user',44)}</div><h2>登录后同步订单与售后</h2><p>在手机和电脑登录同一个账号，即可查看同一份模拟记录。不会扣款，不需要填写真实收货资料。</p><a class="primary" href="${buyerAuthLink()}" target="_top">登录账号</a><button class="text-link" data-action="refresh-orders">已登录？重新读取</button></section>`;
  if (needsOrders && !ordersReady) return `<section class="empty-orders"><h2>${ordersError ? '云端订单暂时无法读取' : '正在读取你的云端订单'}</h2><p>${esc(ordersError || '首次读取中，请稍候。')}</p><button class="primary" data-action="refresh-orders" ${ordersRefreshing ? 'disabled' : ''}>重新读取</button></section>`;
  return '';
}
function pendingCloudKey(id=getCloudState().session?.user?.id) { return id ? cloudPendingPrefix+encodeURIComponent(id) : ''; }
function getPendingCloudOrder() {
  const key=pendingCloudKey(); if(!key)return null;
  try { const pending=JSON.parse(sessionStorage.getItem(key)||'null'); return pending?.userId===getCloudState().session?.user?.id && pending?.request?.idempotencyKey ? pending : null; } catch { return null; }
}
function rememberPendingCloudOrder(pending) {
  try { sessionStorage.setItem(pendingCloudKey(),JSON.stringify(pending)); }
  catch { throw new Error('浏览器无法保存下单重试标识，请允许会话存储后再试；尚未创建订单。'); }
}
function clearPendingCloudOrder(userId,requestKey) { try { const key=pendingCloudKey(userId);const saved=JSON.parse(sessionStorage.getItem(key)||'null');if(saved?.userId===userId&&saved.request?.idempotencyKey===requestKey)sessionStorage.removeItem(key); } catch {} }
function cartCleanupConfirmed(orderId,account){
  if(account!==getCloudState().session?.user?.id)return;
  const key=`${account}:${orderId}`,requestKey=confirmedCartRequests.get(key),pending=getPendingCloudOrder();
  if(requestKey&&pending?.fromCart&&pending.request.idempotencyKey===requestKey)clearPendingCloudOrder(account,requestKey);
  confirmedCartRequests.delete(key);
}
function acceptCloudOrder(order) { const previous=orders.find(item=>item.id===order.id);const latest=previous&&previous.version>order.version?previous:order;orders=[latest,...orders.filter(item=>item.id!==order.id)].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));orderMutationRevision++;ordersReady=true;ordersSyncedAt=new Date().toISOString();ordersError=''; }
async function sendPendingCloudOrder(pending) {
  const account=getCloudState().session?.user?.id;
  if(pending.userId!==account)throw Object.assign(new Error('登录账号已变化，请返回原账号确认上次下单结果。'),{status:409,code:'account_changed'});
  try {
    const order=await submitCloudOrder(pending.request);
    if(account!==getCloudState().session?.user?.id)throw Object.assign(new Error('登录账号已变化，请重新读取订单。'),{status:409,code:'account_changed'});
    let cleanupDurable=true;
    if(pending.fromCart){
      confirmedCartRequests.set(`${pending.userId}:${order.id}`,pending.request.idempotencyKey);
      if(confirmedCartRequests.size>100)confirmedCartRequests.delete(confirmedCartRequests.keys().next().value);
      cleanupDurable=experience.prepareOrderCleanup?.(order.id,pending.userId)===true;
    }
    if(cleanupDurable)clearPendingCloudOrder(pending.userId,pending.request.idempotencyKey);
    acceptCloudOrder(order);await refreshBuyerInventory();
    if(account!==getCloudState().session?.user?.id){
      if(ordersAccount===account){orders=[];ordersReady=false;ordersSyncedAt='';afterDraft={orderId:'',type:'refund',reason:'',description:'',hasEvidence:false};}
      throw Object.assign(new Error('登录账号已变化，请返回原账号查看已生成的订单。'),{status:409,code:'account_changed'});
    }
    return order;
  } catch(error) {
    if(error.code!=='account_changed'&&[400,403,404,409,413,415,422].includes(error.status))clearPendingCloudOrder(pending.userId,pending.request.idempotencyKey);
    throw error;
  }
}
async function createBuyerCloudOrder(items,address,expectedTotal,expectedPrices,expectedBatches) {
  const account = getCloudState().session?.user?.id;
  if(!account)throw new Error('请先登录，再生成云端模拟订单。');
  const normalized=items.map(({productId,variant,quantity})=>({productId,variant,quantity}));
  const fingerprint=JSON.stringify({items:[...normalized].sort((a,b)=>(a.productId+'::'+a.variant).localeCompare(b.productId+'::'+b.variant)),address});
  let pending=getPendingCloudOrder();
  if(pending && pending.fingerprint!==fingerprint)throw new Error('上次下单结果尚未确认，请先在“我的订单”点击“确认上次下单结果”，避免重复下单。');
  if(!pending) {
    const directory=getStorefrontState(),shops=normalized.map(item=>shopForProduct(item.productId));
    if(!directory.ready||directory.error||shops.some(shop=>!shop||shop.preview))throw new Error('采购者店铺暂时无法确认，请刷新店铺资料后重试。');
    if(new Set(shops.map(shop=>shop.id)).size!==1)throw new Error('不同采购者的商品需要分开下单，请在购物车选择一家店结算。');
    let quoted;
    try { quoted=await quoteCloudOrder(normalized,address); } catch(error) { if(error.status===409)await syncBuyerCatalog(true); throw error; }
    if(expectedBatches&&quoted.items.some(item=>expectedBatches[item.productId]!==item.batchId)){await syncBuyerCatalog(true);throw new Error('商品采收批次已更新，请核对新的批次信息后再次下单。');}
    const priceMismatch=expectedPrices&&quoted.items.some(item=>expectedPrices[`${item.productId}::${item.variant}`]!==item.unitPrice);
    if(quoted.total!==expectedTotal||priceMismatch) { await syncBuyerCatalog(true); throw new Error('商品价格或运费已更新，请核对最新金额后再次点击生成订单；本次尚未下单。'); }
    if (account !== getCloudState().session?.user?.id || needsSessionCheck) throw new Error('请重新核对登录状态与订单，尚未提交。');
    pending={userId:account,fingerprint,fromCart:route()[0]==='cart-checkout',request:{items:normalized,address,expectedTotal:quoted.total,productVersions:quoted.productVersions,inventoryVersions:quoted.inventoryVersions,idempotencyKey:createOrderRequestKey()}};
    rememberPendingCloudOrder(pending);
  }
  try { return await sendPendingCloudOrder(pending); } catch(error) { if(['stock_insufficient','quote_changed'].includes(error.code))await syncBuyerCatalog(true);throw error; }
}
function resetBuyer(account, lostConnection = false) {
  if (account === ordersAccount) {
    if (!lostConnection) disconnectedDraft = null;
    return false;
  }
  if (lostConnection && ordersAccount) {
    // Keep an interrupted draft only in memory. Never show it to an unverified
    // session or a different account, even if both opened the very same URL.
    captureAfterDraft();
    disconnectedDraft = { account: ordersAccount, draft: afterDraft, messages: [...chat],
      route: routeKey(), text: captureText(document), scroll: app.scrollTop };
  }
  const resume = !lostConnection && disconnectedDraft?.account === account ? disconnectedDraft : null;
  if (!lostConnection) disconnectedDraft = null;
  ordersAccount = account;
  orders = [];
  ordersReady = false;
  ordersSyncedAt = ordersError = '';
  orderFilter = 'all';
  orderSyncPending = false;
  displayedCheckout = null;
  confirmedCartRequests.clear();
  clearBuyerState();
  restoreSelection();
  experience.applyBuyerState();
  afterDraft = resume?.draft || { orderId:'', type:'refund', reason:'', description:'', hasEvidence:false };
  chat.splice(0, chat.length, ...(resume?.messages || []));
  document.querySelector('#header-search')?.reset();
  closeModal();
  // Remove private information immediately, before the next account's GETs.
  render(true, true);
  return resume || true;
}

async function readBuyerOrders(account, task) {
  if (!account) return;
  const revision = orderMutationRevision, draft = { ...afterDraft };
  try {
    const loaded = await loadCloudOrders();
    if (account !== getCloudState().session?.user?.id) return;
    const incoming = new Map(loaded.orders.map(order => [order.id, order]));
    const [page, id] = route();
    if (['order', 'aftersale'].includes(page) && id && !incoming.has(id)) {
      try { incoming.set(id, await loadCloudOrder(id)); }
      catch (error) { if (error.status !== 404) throw error; }
    }
    if (account !== getCloudState().session?.user?.id) return;
    // A delayed read must not roll back a confirmed checkout or after-sale.
    for (const current of orders) {
      const loadedOrder = incoming.get(current.id);
      if (!loadedOrder || current.version > loadedOrder.version) incoming.set(current.id, current);
    }
    orders = [...incoming.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    ordersReady = true;
    ordersError = '';
    ordersSyncedAt = loaded.lastSyncedAt || new Date().toISOString();
    if (task.manual && revision === orderMutationRevision && draft.orderId &&
      JSON.stringify(draft) === JSON.stringify(afterDraft)) {
      const latest = incoming.get(draft.orderId);
      if (latest) afterDraft.expectedVersion = latest.version;
    }
  } catch (error) {
    if (account !== getCloudState().session?.user?.id) return;
    ordersError = error.message;
    if ([401, 403].includes(error.status)) {
      orders = [];
      ordersReady = false;
      ordersSyncedAt = '';
    }
  }
}
function route(){try{return(location.hash.slice(2)||'home').split('/').map(decodeURIComponent);}catch{return ['not-found'];}}
function nav(path,{restore=false}={}){const previous=routeKey();rememberPosition();closeModal();if(!restore&&/^(region|shop)\//.test(path)&&path!==previous){if(isAncestor(path,previous))restore=true;else{routeSources.set(path,previous);if(routeSources.size>100)routeSources.delete(routeSources.keys().next().value);}}navigationIntent={path,restore};if(location.hash===`#/${path}`){render(restore);navigationIntent=null;}else location.hash=`/${path}`;}
function toast(message){const el=document.querySelector('#toast');el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),3200);}
function price(value,cls=''){return `<span class="price ${cls}"><span>¥</span>${money(value)}<small>模拟价</small></span>`;}
function q(){return quote(selection.variant,selection.quantity,selection.address,selection.productId);}
function title(text,back='home',trailing=''){return `<div class="page-title"><button class="icon-button" data-action="back" data-route="${esc(back)}" aria-label="返回上一页">${icon('back')}</button><h1>${text}</h1>${trailing||'<span class="title-spacer"></span>'}</div>`;}
function chatButton(id=''){return `<button class="icon-button" data-action="support" data-id="${id}" aria-label="联系客服">${icon('chat')}</button>`;}
function stepper(n){return `<div class="stepper"><button data-action="quantity" data-delta="-1" aria-label="减少一份" ${n<=1?'disabled':''}>−</button><span aria-live="polite">${n}</span><button data-action="quantity" data-delta="1" aria-label="增加一份" ${n>=10?'disabled':''}>+</button></div>`;}
function inventoryPanel(p,variant,quantity=1){
  if(!isCloudMode())return '';
  const current=inventoryFor(p.id),stock=availability(p,variant,quantity);
  return `<section class="surface stock-panel"><div class="section-line"><h2>当前采收批次</h2><span>模拟资料</span></div><p class="stock-availability ${stock.available?'':'stock-unavailable'}" role="status">${esc(stock.message)}</p>${current?.configured?`<dl class="spec-list"><div><dt>批次编号</dt><dd>${esc(current.batchCode)}</dd></div><div><dt>采收日期</dt><dd>${esc(current.harvestDate||'待补充')}</dd></div></dl>${current.note?`<p class="body-copy">${esc(current.note)}</p>`:''}`:'<p class="body-copy">采购者设置库存后，这个规格才能生成模拟订单。</p>'}<p class="info-note">按所选规格的份数计库存，以下单时校验为准。批次介绍由采购者填写。</p><button class="text-link" data-action="refresh-cloud">刷新库存与批次</button></section>`;
}
function miniProduct(o){
  if(o?.items)return `<div class="order-products">${orderItems(o).map(item=>miniProduct(item)).join('')}</div>`;
  const x=o?null:q();const item=o||{productId:x.product.id,product:x.product.name,image:x.product.image,imageMediaId:x.product.imageMediaId,variantLabel:x.variant.label,weight:x.variant.weight,unitPrice:x.variant.price,quantity:x.quantity};
  const live=getProduct(item.productId);
  const photo=`<img src="${esc(imageFor(item))}" data-order-fallback="${esc(item.image||'assets/apples.jpg')}" alt="${esc(item.product)}示意">`;
  return `<div class="mini-product">${live?`<button class="mini-product-photo" data-action="view-product" data-product="${esc(item.productId)}" aria-label="查看${esc(item.product)}详情">${photo}</button>`:`<span class="mini-product-photo">${photo}</span>`}<div><h3>${esc(item.product)}</h3><p>${esc(item.variantLabel)} · ${esc(item.weight)}</p>${item.batchCode?`<small class="order-batch">下单批次：${esc(item.batchCode)}${item.harvestDate?` · ${esc(item.harvestDate)}`:''}</small>${item.batchNote?`<small class="order-batch">${esc(item.batchNote)}</small>`:''}`:''}<span>¥${money(item.unitPrice)}</span></div><small>× ${item.quantity}</small></div>`;
}
function tabs(active){const selected=active==='orders'?'mine':['regions','region','shops','shop','origin'].includes(active)?'regions':active==='search'?'specialties':active;return [['home','home','首页'],['specialties','book','特产馆'],['regions','pin','逛产区'],['cart','cart','购物车'],['mine','user','我的']].map(([path,i,label])=>`<button class="${selected===path?'active':''}" data-action="navigate" data-route="${path}" ${selected===path?'aria-current="page"':''}><span class="tab-icon">${icon(i)}${path==='cart'&&experience.count()?`<b class="cart-badge">${experience.count()>99?'99+':experience.count()}</b>`:''}</span><span>${label}</span></button>`).join('');}
function productCard(p) {
  return marketCard(p, {availability, imageFor, area:regionForProduct(p.id), selected:experience.isFavorite?.(p.id)});
}
function updateNavigation() {
  const page = route()[0];
  tabbar.innerHTML = tabs(page);
  renderStoreHeader(page, experience.count(), isCloudMode(), document);
}
function emptyState(heading,description,button='去逛好物'){return `<div class="empty-orders"><div class="empty-illustration">${icon('box',52)}</div><h2>${heading}</h2><p>${description}</p><button class="primary" data-action="go-home">${button}</button></div>`;}
function videoBlock(p=PRODUCT){const src=videoFor(p);if(!src)return `<div class="harvest-photo"><img src="${esc(imageFor(p))}" alt="${esc(p.name)}示意图片" loading="lazy"><span>采收视频待补充</span></div><p class="info-note">${esc(mediaErrorFor(p)||'当前展示采收介绍，暂无可播放的视频素材。')}</p>`;return `<div class="harvest-video"><div class="video-badge">${esc(p.name)} · 素材演示</div><video controls playsinline preload="metadata"  aria-label="${esc(p.name)}采收演示视频"><source src="${esc(src)}">当前浏览器不支持视频，请更换浏览器或在后台选择其他文件。</video><p class="video-error" hidden>视频暂时无法播放，可刷新或在后台重新选择素材。</p></div><div class="video-caption"><strong>${esc(p.videoTitle||'从田间到餐桌')}</strong><p>${esc(p.videoNote||'此素材用于页面演示，不作为真实产地或品质证明。')}</p><p>${isCloudMode()?'云端素材展示':'本机素材预览'}，不代表实际供货批次。</p></div>`;}
function harvestSteps(p){return `<ol class="harvest-steps">${p.harvestSteps.map((s,i)=>`<li><span>0${i+1}</span><div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div></li>`).join('')}</ol>`;}

function home(){return journey.home();}
function product(id=selection.productId) {
  const p = getProduct(id);
  if (!p) return `${title('商品详情')}${emptyState('这款好物暂未收录','返回首页选择其他商品。')}`;
  if (selection.productId !== p.id) {
    selection.productId = p.id;
    selection.variant = 'small';
    selection.quantity = 1;
  }
  const x = q();
  const place = regionForProduct(p.id)?.name || p.origin;
  const tools = `<div class="page-tools"><button data-action="share-product" aria-label="分享商品">${icon('share')}</button>${chatButton()}</div>`;
  const variants = p.variants.map(v => `<button data-action="variant" data-variant="${v.id}"
    class="variant ${selection.variant===v.id?'selected':''}" aria-pressed="${selection.variant===v.id}">
    <span>${esc(v.label)}</span><strong>${esc(v.weight)}</strong><small>¥${money(v.price)}</small>
    ${isCloudMode()?`<small class="variant-stock">${esc(availability(p,v.id).message)}</small>`:''}
    ${selection.variant===v.id?`<i>${icon('check',12)}</i>`:''}
  </button>`).join('');
  return `${title('好物详情',productBack(p.id),tools)}
    <section class="detail-page">
      <div class="product-overview">
        <button class="detail-image" data-action="zoom-product" aria-label="放大查看${esc(p.name)}示意图">
          <img src="${esc(imageFor(p))}" alt="${esc(p.name)}示意">
          <span class="hero-tag">${icon('pin',15)} ${esc(place)}</span>
          <span class="image-note">图片仅为示意</span>
        </button>
        <div class="product-choices">
          <div class="detail-summary">
            ${!isProductAvailable(p)?'<p class="availability-note">这款商品暂未上架，目前只能浏览，不能加入购物车或下单。</p>':''}
            <h1>${esc(p.name)}</h1><p>${esc(p.subtitle)}</p>
            ${price(x.variant.price,'large')}
            <div class="feature-tags">${p.tags.map(t=>`<span>${esc(t)}</span>`).join('')}</div>
          </div>
          <div class="product-config">
            <div class="section-line"><h2>选择规格</h2><span>净含量不含外包装</span></div>
            <div class="variant-grid">${variants}</div>
            <p class="variant-hint">${esc(x.variant.hint)}</p>
            <div class="quantity-line"><span>购买数量<small>每次可选 1–10 份</small></span>${stepper(x.quantity)}</div>
          </div>
          ${inventoryPanel(p,selection.variant,selection.quantity)}
        </div>
      </div>
      <div class="detail-jumps">
        <button data-action="jump" data-section="specifications">商品信息</button>
        <button data-action="jump" data-section="harvest">${videoFor(p)?'采收视频':'采收介绍'}</button>
        <button data-action="jump" data-section="storage">包装储存</button>
      </div>
      <div class="product-notes">
        <div>
          <section class="surface spec-section" id="specifications">
            <div class="section-line"><h2>商品信息</h2><span>模拟规格</span></div>
            <p class="body-copy">${esc(p.summary)}</p>
            <dl class="spec-list">${p.facts.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
            <p class="info-note">${esc(p.sizeNote)}</p>
          </section>
          <section class="surface media-section" id="harvest">
            <div class="section-line"><h2>从田间到包装</h2><button class="text-link" data-action="origin">看产地 ${icon('arrow',13)}</button></div>
            ${videoFor(p) ? videoBlock(p) : `<p class="info-note">${esc(mediaErrorFor(p)||'流程为模拟介绍，暂无对应批次实拍。')}</p>`}
            ${harvestSteps(p)}
          </section>
          <section class="surface" id="storage"><div class="section-line"><h2>包装、储存与食用</h2>${icon('box',19)}</div><p class="body-copy">${esc(p.storage)}</p></section>
        </div>
        <aside>
          ${journey.productContext(p)}
          ${experience.detailExtras(p)}
          <div class="surface detail-facts">
            <button data-action="origin"><span>${icon('pin')}产地</span><b>${esc(place)} · 查看产区</b>${icon('arrow',15)}</button>
            <button data-action="delivery"><span>${icon('truck')}配送</span><b>查看配送范围与模拟运费</b>${icon('arrow',15)}</button>
            <button data-action="support"><span>${icon('chat')}客服</span><b>咨询商品与售后问题</b>${icon('arrow',15)}</button>
          </div>
        </aside>
      </div>
      <p class="page-footnote">规格、产地与品质描述均为模拟展示，不产生真实交易。</p>
    </section>${experience.productBar(p,x)}`;
}

function origin() {
  const groups = {
    fruit:['果园里的收获','鲜果采下后，按大小和成熟度分拣。看清净重、果径以及装箱数量，再挑一份适合家里吃的。'],
    dried:['把果香留得久一点','干枣、核桃和葡萄干的果壳、果核与干燥方式各不相同，选购时可逐一查看。'],
    vegetable:['把新鲜送上餐桌','带土、带皮或剥好的蔬菜有不同的储存方式，先了解商品形态和包装。'],
    grain:['一粒谷物的旅程','看看谷物怎样脱壳、筛选与分装，挑一份适合煮粥、焖饭或杂粮搭配的主食。'],
    pantry:['西北厨房里的香味','整粒花椒、辣椒面与橄榄油，冲鼻的香气各有来处。对照说明挑选常用的调料。'],
    snack:['午后的西北小食','杏干、甜醅与百合酥各有风味，挑选时留意配料、包装与储存方式。']
  };
  const present = Object.keys(CATEGORY_NAMES).filter(id => CATALOG.some(p=>isProductAvailable(p)&&p.category===id));
  if (!present.length) return emptyState('产地资料正在准备','上架商品后可以查看采收和包装过程。');
  if (!present.includes(originCategory)) originCategory=present[0];
  const [heading,body] = groups[originCategory];
  const products=CATALOG.filter(p=>isProductAvailable(p)&&p.category===originCategory);
  const recordings=products.filter(p=>videoFor(p));
  const sample=recordings[0]||products[0];
  return `${title('采收记录','regions')}<section class="origin-page">
    <div class="origin-hero"><img src="assets/orchard.jpg" alt="果园场景示意"><div></div><span class="eyebrow">第一站 · 甘肃景泰</span><h1>好味道，<br>从田间开始。</h1><small>示意场景，非供货产地实拍</small></div>
    <div class="origin-body">
      <div class="origin-selector" role="group" aria-label="采收分类">${present.map(id=>`<button data-action="origin-category" data-category="${id}" aria-pressed="${id===originCategory}" class="${id===originCategory?'selected':''}">${CATEGORY_NAMES[id]}</button>`).join('')}</div>
      <h2 class="serif-title">${heading}</h2><p class="body-copy">${body}</p>
      ${(recordings.length?recordings.slice(0,6):[sample]).map(p=>`<section class="origin-film">
        <div class="section-heading"><div><h2>${esc(p.name)} · 流程示意</h2><p>${esc(p.origin)}</p></div>
        <button data-action="view-product" data-product="${esc(p.id)}" class="text-link">商品详情 ${icon('arrow',15)}</button></div>
        ${videoBlock(p)}${harvestSteps(p)}</section>`).join('')}
      <div class="market-heading"><h2>同类好物</h2><span>${products.length} 款</span></div>
      <div class="catalog-grid">${products.map(productCard).join('')}</div>
      <p class="page-footnote">本页提供模拟资料，图片与文字不代表实际供货情况。</p>
    </div>
  </section>`;
}
function checkout(){if(!getProduct(selection.productId))return emptyState('这款商品已暂停售卖','请返回首页重新选择商品。');const x=q();displayedCheckout={items:[{productId:x.product.id,variant:x.variant.id,quantity:x.quantity}],address:x.address.id,total:x.total,prices:{[`${x.product.id}::${x.variant.id}`]:x.variant.price},batches:{[x.product.id]:inventoryFor(x.product.id)?.batchId||''}};return `${title('确认模拟订单',`product/${selection.productId}`)}<section class="checkout-page"><div class="flow-label"><span>01 选择好物</span><i></i><b>02 确认订单</b><i></i><span>03 完成</span></div><button class="address-card" data-action="address"><span class="address-icon">${icon('pin',25)}</span><div><span class="small-pill">示例收货信息</span><h2>${x.address.person}<small>${x.address.label}</small></h2><p>${x.address.address}</p><small>无需填写真实姓名、电话或地址</small></div>${icon('arrow',17)}</button><div class="surface checkout-product"><div class="seller-line">${icon('leaf',16)} ${esc(shopForProduct(x.product.id)?.name||'采购者资料待确认')} · 模拟</div>${miniProduct()}<div class="quantity-line"><span>数量</span>${stepper(x.quantity)}</div></div>${inventoryPanel(x.product,x.variant.id,x.quantity)}<div class="surface"><h2>费用明细 <span class="soft-label">均为模拟金额</span></h2><dl class="bill"><div><dt>商品小计</dt><dd>¥${money(x.subtotal)}</dd></div><div><dt>演示运费 <button class="inline-info" data-action="delivery" aria-label="运费说明">?</button></dt><dd>${x.shipping===null?'配送范围待确认':`¥${money(x.shipping)}`}</dd></div><div class="bill-total"><dt>合计</dt><dd>${x.total===null?'暂不可下单':`¥${money(x.total)}`}</dd></div></dl><p class="shipping-note">${!x.available?'商品暂未上架，请返回重新选择。':x.shipping===null?'该地区暂未开放演示下单，请切换甘肃或陕西的示例地址。':'模拟运费按每单固定计算，实际运费需与快递确认。'}</p></div><div class="demo-explainer">${icon('check',18)}<div><strong>放心体验，不会扣款</strong><p>${isCloudMode()?'登录后生成云端模拟订单，手机和电脑可同步查看，也可向后台提交模拟售后。':'点击后仅生成本浏览器中的模拟订单，之后可以体验售后申请。'}</p></div></div></section><div class="purchase-bar checkout-bar"><div><small>模拟合计</small><strong>${x.total===null?'待确认':`¥${money(x.total)}`}</strong></div><button class="primary" data-action="submit" ${x.total===null||submitting||!availability(x.product,x.variant.id,x.quantity).available?'disabled':''}>生成模拟订单</button></div>`;}
function isRefunded(o){return o.afterSale?.status==='resolved'&&o.afterSale.type==='refund';}
function isReceived(o){return o.receipt?.status==='received';}
function canReceive(o){return o?.status==='created'&&o.fulfillment?.status==='shipped'&&!isReceived(o)&&o.afterSale?.status!=='submitted'&&!isRefunded(o);}
function matchesFilter(o,filter=orderFilter){if(filter==='all')return true;if(filter==='aftersale')return !!o.afterSale;if(filter==='shipped')return o.status==='created'&&o.fulfillment?.status==='shipped'&&!isReceived(o)&&!isRefunded(o);if(filter==='received')return o.status==='created'&&isReceived(o)&&!isRefunded(o);if(filter==='waiting')return o.status==='created'&&!o.fulfillment&&!isRefunded(o);return o.status===filter;}
function isSampleOrder(order) {
  return !isCloudMode() && /^DEMO-SAMPLE-00[1-3]$/.test(order.id);
}
function orderStatus(o){return o.status==='cancelled'?'已取消（模拟）':isRefunded(o)?'模拟退款完成':o.afterSale?.status==='submitted'?'售后处理中（模拟）':isReceived(o)?'已完成（模拟）':o.fulfillment?.status==='shipped'?'待收货（模拟）':'待发货（模拟）';}
function receiveLink(o){return canReceive(o)?`<button class="primary small" data-action="receive-order" data-id="${esc(o.id)}">确认模拟收货</button>`:'';}
function orderTimeline(o){
  const steps=[{label:'模拟订单已生成',time:o.createdAt,done:true}];
  if(o.status==='cancelled')steps.push({label:'订单已取消',time:o.updatedAt,done:true});
  else{
    steps.push({label:o.fulfillment?'商家已模拟发货':'等待商家模拟发货',time:o.fulfillment?.shippedAt,done:!!o.fulfillment});
    steps.push({label:isReceived(o)?'买家已确认模拟收货':'买家确认收货',time:o.receipt?.receivedAt,done:isReceived(o)});
  }
  if(o.afterSale)steps.push({label:'售后：'+statusLabels[o.afterSale.status],time:o.afterSale.updatedAt,done:o.afterSale.status!=='submitted'});
  return `<section class="surface order-progress"><h2>订单进度</h2><ol class="service-timeline">${steps.map(step=>`<li class="${step.done?'done':'pending'}"><b>${esc(step.label)}</b><p>${step.time?date(step.time):'仅演示流程，不对应真实包裹'}</p></li>`).join('')}</ol><p class="info-note">确认收货不会扣款，也不会影响后续模拟售后申请。</p></section>`;
}
function afterLink(o){return o.status==='created'?`<button class="secondary small strong-border" data-action="aftersale" data-id="${o.id}">${o.afterSale?'查看售后':'申请售后'}</button>`:'';}
function orderList(){const visible=orders.filter(o=>matchesFilter(o));return `<section class="orders-page"><div class="orders-title"><div><span class="eyebrow">MY ORDERS & SERVICE</span><h1>我的订单</h1></div>${chatButton()}</div><p class="orders-note">从选购到售后，每一份好物都有记录。</p><div class="service-hub"><button data-action="filter" data-filter="aftersale">${icon('heart',23)}<span>我的售后<small>${orders.filter(o=>o.afterSale?.status==='submitted').length} 笔演示申请处理中</small></span>${icon('arrow',14)}</button><button data-action="support">${icon('chat',23)}<span>联系客服<small>商品咨询 / 订单帮助</small></span>${icon('arrow',14)}</button></div><div class="order-tabs" role="group" aria-label="订单筛选">${[['all','全部'],['waiting','待发货'],['shipped','待收货'],['received','已完成'],['aftersale','售后'],['cancelled','已取消']].map(([key,label])=>`<button data-action="filter" data-filter="${key}" class="${orderFilter===key?'active':''}">${label}<small>${orders.filter(o=>matchesFilter(o,key)).length}</small></button>`).join('')}</div>${visible.length?visible.map(o=>`<article class="order-card"><div class="order-card-header"><span>${isSampleOrder(o)?'后台示例订单':'好物订单 · 模拟'}</span><b>${orderStatus(o)}</b></div>${miniProduct(o)}<div class="order-sum"><span>共 ${o.quantity} 份</span>合计 <strong>¥${money(o.total)}</strong><small>含模拟运费 ¥${money(o.shipping)}</small></div>${o.afterSale?`<button class="aftersale-strip" data-action="aftersale" data-id="${o.id}">${icon('heart',15)} ${statusLabels[o.afterSale.status]} · ${typeLabels[o.afterSale.type]} ${icon('arrow',13)}</button>`:''}<div class="order-actions"><button class="secondary small" data-action="order-detail" data-id="${o.id}">订单详情</button>${receiveLink(o)}${afterLink(o)}<button class="secondary small" data-action="support" data-id="${o.id}">客服</button></div></article>`).join(''):emptyState(orderFilter==='aftersale'?'售后申请会在这里记录':'第一份家乡味，等你来选',orderFilter==='aftersale'?'先在对应订单点击“申请售后”，即可体验。':'选一款好物生成订单，再试试订单服务。')}<div class="local-info"><p>${isCloudMode()?'订单与售后保存在云端，同一账号可跨设备查看。<br>云端模式不会读取或上传以前的本机演示订单。':persistence?'订单与售后仅保存在本浏览器，刷新后仍可查看。<br>无真实交易，不会同步其他设备。':'本浏览器无法保存，页面关闭后记录会消失。'}</p>${!isCloudMode()&&orders.length?'<button class="text-link danger-link" data-action="clear-orders">清空演示订单与售后</button>':''}</div></section>`;}
function missingOrder(){return `${title('订单服务','orders')}${emptyState('这笔演示订单不存在',isCloudMode()?'请确认登录的是下单账号，或点击刷新订单重新读取。':'可能已清空，或在其他浏览器中创建。')}`;}
function orderDetail(id){const o=orders.find(o=>o.id===id);if(!o)return missingOrder();const address=ADDRESSES.find(a=>a.id===o.address);return `${title('演示订单详情','orders',chatButton(id))}<section class="order-detail-page"><div class="success-state ${o.status==='cancelled'?'cancelled':''}"><span class="success-icon">${icon(o.status==='created'?'check':'close',30)}</span><h1>${orderStatus(o)}</h1><p>${isSampleOrder(o)?'后台示例订单，可用来体验订单服务。':'没有真实付款和发货，可继续体验订单服务。'}</p><span class="success-stamp">DEMO ONLY · 无真实交易</span></div>${experience.orderShoppingNotice?.(o.id)||''}${orderTimeline(o)}${o.stockRelease?`<div class="surface stock-release"><strong>${o.stockRelease.status==='review'?'库存回补待商家核对':'库存已回补'}</strong><p>${esc(o.stockRelease.message)}</p></div>`:''}<div class="surface">${miniProduct(o)}<dl class="bill"><div><dt>商品小计</dt><dd>¥${money(o.subtotal)}</dd></div><div><dt>演示运费</dt><dd>¥${money(o.shipping)}</dd></div><div class="bill-total"><dt>模拟合计</dt><dd>¥${money(o.total)}</dd></div><div><dt>实际扣款</dt><dd>¥0.00</dd></div></dl></div><div class="order-service-card"><div>${icon('heart',24)}<h2>这份订单的售后</h2><p>破损、规格或配送问题，都从这里开始。</p></div><div>${afterLink(o)}<button class="secondary small" data-action="support" data-id="${id}">联系订单客服</button></div>${o.status==='cancelled'?'<p class="info-note">已取消的演示订单不再申请售后。</p>':''}</div><div class="surface order-meta"><h2>订单信息</h2><dl><div><dt>演示编号</dt><dd>${o.id}</dd></div><div><dt>生成时间</dt><dd>${date(o.createdAt)}</dd></div><div><dt>示例收货</dt><dd>${address.person}<br>${address.address}</dd></div><div><dt>支付状态</dt><dd>未接入支付，无需付款</dd></div><div><dt>物流状态</dt><dd>${o.fulfillment?.status==='shipped'?`已模拟发货 · ${esc(o.fulfillment.carrier)}<br>${esc(o.fulfillment.tracking)}<br>${date(o.fulfillment.shippedAt)}${isReceived(o)?`<br>已确认模拟收货 · ${date(o.receipt.receivedAt)}`:''}<br>没有真实包裹或物流查询`:'未发货，无真实物流'}</dd></div></dl></div><div class="detail-actions">${receiveLink(o)}<button class="primary" data-action="go-home">继续逛好物</button><button class="secondary" data-action="go-orders">查看全部订单</button>${o.status==='created'&&!o.fulfillment&&o.afterSale?.status!=='submitted'&&!(o.afterSale?.status==='resolved'&&o.afterSale.type==='refund')?`<button class="text-link danger-link" data-action="cancel-order" data-id="${o.id}">取消这笔演示订单</button>`:''}</div></section>`;}
function date(value){return new Date(value).toLocaleString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'});}
function walkthrough(){
  const steps=[
    ['1. 挑规格，加入购物车','从景泰产区进入采购者店铺，打开苹果等好物详情，核对当前可售份数，选好规格再加入购物车。','regions','去逛产区'],
    ['2. 生成一笔模拟订单','购物车点“去结算”，选择示例收货地区，再点“生成模拟订单”。记住订单编号，后面按编号查找。','cart','打开购物车'],
    ['3. 到后台模拟发货','打开后台后点“订单管理”，刷新并找到刚才的订单。打开详情，核对预填的演示物流与 DEMO- 单号，点“确认模拟发货”。',null,'打开商家后台'],
    ['4. 回到买家端确认收货','回到“我的订单”，点顶部“刷新”。在“待收货”找到该订单，点“确认模拟收货”并确认，订单会显示“已完成”。','orders','打开我的订单'],
    ['5. 从这笔订单申请售后','点“申请售后”，选择模拟退款或补发、问题类型并填写模拟描述，再点“提交模拟售后申请”。确认收货后仍可申请。','orders','申请订单售后'],
    ['6. 到后台处理售后','后台点“售后管理”并刷新，找到同一订单，填写处理意见，再点“确认模拟退款完成”或“确认模拟补发完成”。',null,'打开商家后台'],
    ['7. 返回买家端看处理结果','回到“我的订单”并刷新，点该订单的“查看售后”，核对处理进度和商家处理意见。','orders','查看售后结果']
  ];
  const entry=isCloudMode()?'手机和电脑登录同一账号，购物资料、库存、订单和售后可同步。已有管理员账号可同时体验买家下单与后台处理；普通买家不会获得商家权限。':'本机静态演示只在同一浏览器中保存，跨设备同步需打开云端演示。';
  return `${title('完整体验指南','mine')}<section class="checkout-page"><div class="surface"><h2>用手机走完一笔模拟订单</h2><p class="body-copy">商品、价格和物流均为模拟，全程不用付款，也不会寄出包裹。</p><p class="body-copy">${entry}</p></div><div class="surface"><ol class="service-timeline">${steps.map(([heading,copy,path,label])=>`<li class="done"><b>${heading}</b><p>${copy}</p>${path?`<button class="text-link" data-action="navigate" data-route="${path}">${label} ${icon('arrow',15)}</button>`:`<a class="text-link" href="admin.html">${label} ${icon('arrow',15)}</a>`}</li>`).join('')}</ol></div><div class="surface"><h2>切换页面后，先刷新再核对</h2><p class="body-copy">按同一订单编号查看，发货、收货或售后后，在另一端点顶部“刷新”读取最新状态。库存以下单时校验为准，缺货时由采购者在后台“库存批次”补充模拟余量；刷新不会重置已扣减库存。</p><button class="text-link" data-action="navigate" data-route="mine">返回我的</button></div></section>`;
}
function afterSale(id){const o=orders.find(o=>o.id===id);if(!o)return missingOrder();const a=o.afterSale;const showForm=!a||route()[2]==='new';if(showForm){if(o.status!=='created')return `${title('订单售后',`order/${id}`)}${emptyState('这笔订单已取消','已取消的演示订单不能申请售后。')}`;if(a?.status==='submitted')return afterSaleProgress(o);if(a?.status==='resolved'&&a.type==='refund')return afterSaleProgress(o);if(afterDraft.orderId!==id)afterDraft={orderId:id,type:'refund',reason:'',description:'',hasEvidence:false,expectedVersion:o.version};return `${title('申请售后',`order/${id}`,chatButton(id))}<section class="after-page"><div class="after-intro"><span class="eyebrow">我们关心每一份好物</span><h1>告诉我们，哪里不合适？</h1><p>关联这笔订单，模拟一次售后申请。</p></div><div class="surface">${miniProduct(o)}</div><form id="aftersale-form" data-order="${id}"><div class="surface"><fieldset class="after-fieldset"><legend>期望处理方式</legend><div class="choice-grid">${Object.entries(typeLabels).map(([key,label])=>`<label class="radio-choice"><input type="radio" name="type" value="${key}" ${afterDraft.type===key?'checked':''} required><span>${label}</span></label>`).join('')}</div></fieldset><label class="field-label" for="reason">遇到了什么问题？<span>必选</span></label><select name="reason" id="reason" required><option value="">请选择问题类型</option>${Object.entries(reasonLabels).map(([key,label])=>`<option value="${key}" ${afterDraft.reason===key?'selected':''}>${label}</option>`).join('')}</select><label class="field-label" for="description">补充描述<span>选填 · 最多 300 字</span></label><textarea id="description" name="description" rows="4" maxlength="300" placeholder="例如：外包装有破损，想核对商品规格。仅填写模拟问题，不填写电话、地址等个人信息。">${esc(afterDraft.description)}</textarea><div class="evidence-label"><span>问题凭证 <small>演示图片</small></span><button type="button" class="text-link" data-action="toggle-evidence">${afterDraft.hasEvidence?'移除示例':'添加示例凭证'}</button></div>${afterDraft.hasEvidence?`<div class="evidence-preview"><img src="${esc(imageFor(o))}" alt="示例凭证，非真实问题照片"><p>已添加一张商品示意图。<br>仅演示凭证位置，非真实损坏证据。</p></div>`:'<p class="info-note">正式版本可上传开箱、外包装和问题部位照片。本次不用上传真实图片。</p>'}</div><div class="surface"><div class="section-line"><h2>关联模拟金额</h2><strong class="after-amount">¥${money(o.total)}</strong></div><p class="info-note">包含模拟运费 ¥${money(o.shipping)}。原订单未付款，实际退款为 ¥0.00；不会真实补发。</p></div><p id="form-error" role="alert" class="form-error"></p><div class="after-submit"><button type="submit" class="primary wide">提交模拟售后申请</button><p>${isCloudMode()?'申请将保存到云端，在管理后台模拟处理。':'记录只保存在本浏览器，不会向商家发送。'}</p></div></form></section>`;}return afterSaleProgress(o);}
function afterSaleProgress(o){const a=o.afterSale;if(!a)return missingOrder();const id=o.id;return `${title('售后进度',`order/${id}`,chatButton(id))}<section class="after-page"><div class="after-status"><span>${icon(a.status==='resolved'?'check':a.status==='withdrawn'?'close':'heart',30)}</span><h1>${statusLabels[a.status]}</h1><p>${a.status==='submitted'?(isCloudMode()?'云端申请已记录，可在管理后台模拟处理。':'演示申请已记录，尚未发送给真实商家。'):a.status==='resolved'?'已模拟完成处理，实际退款为 0 元，无真实补发。':'这笔演示申请已撤回，可以重新发起。'}</p></div><div class="surface">${miniProduct(o)}<dl class="spec-list"><div><dt>服务类型</dt><dd>${typeLabels[a.type]}</dd></div><div><dt>问题类型</dt><dd>${reasonLabels[a.reason]}</dd></div><div><dt>补充描述</dt><dd>${a.description?esc(a.description):'未填写'}</dd></div><div><dt>示例凭证</dt><dd>${a.hasEvidence?'已添加商品示意图':'未添加'}</dd></div><div><dt>关联金额</dt><dd>¥${money(o.total)}（模拟）</dd></div><div><dt>申请编号</dt><dd>${esc(a.id)}</dd></div>${a.merchantReply?`<div><dt>商家处理意见</dt><dd>${esc(a.merchantReply)}</dd></div>`:''}</dl></div><div class="surface"><h2>处理进度</h2><ol class="service-timeline"><li class="done"><b>模拟申请已记录</b><p>${date(a.createdAt)}</p></li><li class="${a.status==='submitted'?'pending':'done'}"><b>${a.status==='submitted'?'等待演示处理':a.status==='resolved'?'模拟处理完成':'申请已撤回'}</b><p>${a.status==='submitted'?'可在管理后台处理这笔演示申请；没有真实客服正在处理。':date(a.updatedAt)}</p></li></ol></div><div class="after-submit">${a.status==='submitted'?`<p class="info-note">模拟申请可在商家管理后台查看和处理。</p><div class="after-secondary"><button class="secondary" data-action="support" data-id="${id}">咨询客服</button><button class="secondary" data-action="withdraw-after" data-id="${id}">撤回演示申请</button></div>`:`<button class="primary wide" data-action="go-orders">返回我的订单</button>${o.status==='created'&&!(a.status==='resolved'&&a.type==='refund')?`<button class="text-link" data-action="new-after" data-id="${id}">重新体验售后申请</button>`:''}`}<p>此流程不产生真实退款、退货或补发。</p></div>${afterSaleHistory(o)}</section>`;}
function afterSaleHistory(order){const history=order.afterSaleHistory;if(!Array.isArray(history)||!history.length)return '';return `<div class="surface after-history"><h2>售后历史记录</h2><ol>${history.map(item=>`<li><strong>${esc(statusLabels[item.status]||item.status)} · ${esc(typeLabels[item.type]||item.type)}</strong><span>${date(item.updatedAt||item.createdAt)}</span><p>${esc(item.description||'未填写补充描述')}${item.merchantReply?`<br>处理意见：${esc(item.merchantReply)}`:''}</p></li>`).join('')}</ol></div>`;}
function support(id){const o=orders.find(o=>o.id===id);return `${title('客服与帮助',o?`order/${id}`:'orders')}<section class="support-page"><div class="support-profile"><span>${icon('chat',26)}</span><div><h1>陇上鲜集 · 演示客服</h1><p>本地自动回复，没有接入人工客服</p></div></div>${o?`<div class="surface linked-order"><span class="eyebrow">正在咨询这笔演示订单</span>${miniProduct(o)}<button class="text-link" data-action="aftersale" data-id="${o.id}">进入该订单售后 ${icon('arrow',13)}</button></div>`:''}<div class="surface"><h2>第一次使用？</h2><p class="body-copy">按步骤体验选购、发货、确认收货和售后。</p><button class="text-link" data-action="navigate" data-route="walkthrough">查看完整体验指南</button></div><div class="support-greeting"><span class="mini-logo">陇</span><p>你好，选好物之前想了解什么？<br>可以点下面的问题，也可以输入一句模拟咨询。</p></div><div class="faq-list">${FAQs.map((f,i)=>`<button data-action="faq" data-faq="${i}">${f.q}${icon('arrow',14)}</button>`).join('')}</div><div class="chat-log" aria-live="polite">${chat.map(m=>`<div class="chat-message ${m.role}">${m.role==='assistant'?'<small>演示自动回复</small>':''}<p>${esc(m.text)}</p></div>`).join('')}</div><div class="support-bottom-note">咨询内容仅在当前页面会话中显示，不会发送给商家。<br>请勿输入姓名、电话或其他个人信息。</div></section><form class="chat-compose" id="chat-form"><input name="message" aria-label="输入模拟咨询" maxlength="300" placeholder="输入模拟问题…" autocomplete="off" required><button type="submit" class="primary">发送</button></form>`;}
const pageTitles = {home:'逛好物',regions:'逛产区',region:'产区详情',shops:'采购者店铺',shop:'采购者店铺',search:'搜索好物',specialties:'特产馆',guide:'特产详情',collection:'好物专题',cart:'购物车','cart-checkout':'确认订单',mine:'我的',preferences:'使用设置',walkthrough:'完整体验指南',favorites:'我的收藏',history:'浏览足迹',origin:'看产地',product:'好物详情',checkout:'确认订单',orders:'我的订单',order:'订单详情',aftersale:'订单售后',support:'客服与帮助'};

function render(preserve = false, accountChanged = false) {
  catalogPending = orderSyncPending = false;
  renderSyncNotice();
  const [page, id] = route();
  if (!catalogReady && !['orders','order','aftersale','mine','support'].includes(page)) {
    app.innerHTML = `<section class="empty-orders"><div class="empty-illustration">${icon('leaf',52)}</div>
      <h2>商品资料暂时无法读取</h2><p>${esc(catalogLoadError||'请稍后重新读取。')}</p>
      <button class="primary" data-action="refresh-cloud">重新读取</button></section>`;
    app.dataset.page = page;
    updateNavigation();
    tabbar.hidden = true;
    return;
  }
  const scroll = app.scrollTop;
  experience.beforeRender(page,id,{ accountChanged });
  journey.beforeRender?.(page,id);
  const views = {
    home, origin, product:() => product(id||selection.productId), checkout, orders:orderList,
    order:() => orderDetail(id), aftersale:() => afterSale(id), support:() => support(id), walkthrough
  };
  const gated = ['orders','order','aftersale','checkout','cart-checkout'].includes(page)
    ? cloudOrderGate(!['checkout','cart-checkout'].includes(page)) : '';
  if (gated) app.innerHTML = gated;
  else {
    const notice = ['orders','order','aftersale','mine'].includes(page) ? cloudOrderNotice() : '';
    // Hash fragments come from outside the app. Resolve only registered routes.
    const body = Object.hasOwn(journey.routes,page) ? journey.routes[page](id)
      : Object.hasOwn(experience.routes,page) ? experience.routes[page](id)
      : Object.hasOwn(views,page) ? views[page]()
      : emptyState('页面暂未找到','可以从首页重新选择产区、采购者或商品。');
    app.innerHTML = notice + body;
  }
  try {
    const key = selectionKey();
    const { productId, variant, quantity } = selection;
    if (key) sessionStorage.setItem(key, JSON.stringify(isCloudMode() ? { productId, variant, quantity } : selection));
  } catch {}
  app.dataset.page = page;
  updateNavigation();
  tabbar.hidden = !['home','specialties','regions','region','shops','shop','search','origin','cart','mine','orders'].includes(page);
  app.scrollTop = preserve ? scroll : 0;
  document.title = (Object.hasOwn(pageTitles,page) ? pageTitles[page] : '页面暂未找到') + ' · 陇上鲜集';
  app.querySelectorAll('img').forEach(img => {
    img.addEventListener('error', () => {
      if (img.dataset.failed) return;
      img.dataset.failed = '1';
      if (img.dataset.orderFallback && img.getAttribute('src') !== img.dataset.orderFallback) {
        img.src = img.dataset.orderFallback;
        return;
      }
      img.alt = '图片暂时无法读取';
      const note = document.createElement('span');
      note.className = 'media-load-error';
      note.textContent = '图片读取失败，请刷新重试';
      note.setAttribute('role','status');
      img.insertAdjacentElement('afterend',note);
    });
  });
  app.querySelectorAll('video').forEach(video => {
    const showError = () => {
      const note = video.parentElement.querySelector('.video-error');
      if (note) note.hidden = false;
    };
    video.addEventListener('error', showError);
    video.querySelector('source')?.addEventListener('error', showError);
  });
}
function showModal(heading,body){if(!modalRoot.children.length)modalFocus=document.activeElement;modalRoot.innerHTML=`<div class="modal-overlay"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-handle"></div><div class="modal-heading"><h2 id="modal-title">${heading}</h2><button class="icon-button" data-action="close-modal" aria-label="关闭弹窗">${icon('close')}</button></div>${body}</section></div>`;document.querySelector('.workspace').inert=true;modalRoot.querySelector('button')?.focus();}
function closeModal(){modalRoot.innerHTML='';document.querySelector('.workspace').inert=false;if(modalFocus?.isConnected)modalFocus.focus();modalFocus=null;}
function about() {
  showModal('陇上鲜集 · 2.0', `<div class="modal-copy">
    <p>从景泰出发，逛逛西北的果园和田野。可体验选购、模拟下单、发货、收货与售后。</p>
    <ul><li>商品、价格与订单均为演示。不会扣款、发货或实际退款。</li>
    <li>${isCloudMode() ? '当前为云端演示，登录同一账号可同步购物资料与订单。' : '当前为本机演示，购物资料和订单只保存在本机，不跨设备同步。'}</li>
    <li>客服采用本页自动回复。图片为示意，含 AI 生成素材，不代表实际产地与货源。</li></ul>
    <details class="image-credits"><summary>素材来源与许可</summary>
      <p class="tiny">新版商品、产区和推荐横幅使用 AI 生成示意图。旧版枸杞图源为
        <a href="https://commons.wikimedia.org/wiki/File:Goji_dried_berries.jpg" target="_blank" rel="noopener">Myrabella / Wikimedia Commons</a>，经裁剪缩放，修改图继续采用
        <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>。</p>
      <div class="credit-links"><a href="assets/credits.json" target="_blank" rel="noopener">苹果与果园图源 ↗</a>
        <a href="assets/media-products-credit.json" target="_blank" rel="noopener">其他图片署名与许可 ↗</a></div>
    </details>
    <a class="merchant-entry" href="admin.html#/dashboard">进入管理后台演示 ${icon('arrow',16)}</a>
    <button class="primary wide" data-action="close-modal">继续逛逛</button>
  </div>`);
}
async function shareProduct() {
  const product = getProduct(selection.productId);
  if (!isProductAvailable(product)) { toast('当前商品暂时无法分享。'); return; }
  const choice = product.variants.find(v => v.id === selection.variant);
  const message = `陇上鲜集 · ${product.name}\n${product.subtitle}\n${choice.label} · ${choice.weight} · ¥${money(choice.price)}（模拟商品，不产生真实交易）`;
  try {
    if (typeof window.LongshangNative?.share === 'function') { window.LongshangNative.share(message); return; }
    const ios = window.webkit?.messageHandlers?.longshangShare;
    if (ios) { ios.postMessage(message); return; }
    const url = isCloudMode() && location.protocol === 'https:' ? `${location.origin}/#/product/${encodeURIComponent(product.id)}` : '';
    if (navigator.share) {
      await navigator.share({title:product.name,text:message,...(url?{url}:{})});
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url ? message + '\n' + url : message);
      toast('商品信息已复制，可以粘贴分享');
    } else showCopyMessage(message);
  } catch (error) { if (error.name !== 'AbortError') showCopyMessage(message); }
}
function showCopyMessage(message) {
  showModal('分享商品', `<div class="modal-copy"><p>长按或选中下方的商品信息即可复制。</p><p class="share-copy">${esc(message)}</p></div>`);
}
function delivery(){showModal('配送与运费演示',`<div class="modal-copy"><p>先用示例地址，看看运费如何影响订单合计。</p><div class="shipping-table"><div><span>甘肃省内 · 示例</span><b>¥6.00 / 单</b></div><div><span>陕西地区 · 示例</span><b>¥10.00 / 单</b></div><div><span>其他地区</span><b>待确认配送</b></div></div><p class="tiny">仅为界面演示，不是快递报价。正式售卖前需确认首重、续重、包装和时效。当前不会真实发货。</p><button class="primary wide" data-action="close-modal">明白了</button></div>`);}
function chooseAddress(){showModal('选择示例收货地区',`<div class="modal-copy"><p>不需要输入真实个人信息。</p><div class="address-options">${ADDRESSES.map(a=>`<button data-action="select-address" data-address="${a.id}" class="${selection.address===a.id?'selected':''}"><div><strong>${a.label}</strong><p>${a.address}</p><small>${a.shipping===null?'暂不支持演示下单':`模拟运费 ¥${money(a.shipping)} / 单`}</small></div><span>${selection.address===a.id?icon('check'):''}</span></button>`).join('')}</div></div>`);}
function captureAfterDraft(){const form=document.querySelector('#aftersale-form');if(!form)return;const data=new FormData(form);afterDraft={...afterDraft,orderId:form.dataset.order,type:data.get('type')||'refund',reason:data.get('reason')||'',description:String(data.get('description')||'')};}
async function changeAfter(id,status,expectedVersion){if(isCloudMode()){if(status!=='withdrawn'||submitting)return;submitting=true;try{const order=await mutateCloudOrder(id,'aftersale/withdraw',{expectedVersion});acceptCloudOrder(order);closeModal();render();toast('云端售后申请已撤回');}catch(error){toast(error.message);}finally{submitting=false;}return;}refreshStoredOrders();const at=orders.findIndex(o=>o.id===id);if(at===-1){nav('orders');return;}try{orders[at]=updateAfterSale(orders[at],status);persist();closeModal();render();toast(status==='resolved'?'已模拟完成处理，实际退款 0 元':'演示申请已撤回');}catch(e){toast(e.message);}}
function sendChat(message,answer){chat.push({role:'user',text:message},{role:'assistant',text:answer});if(chat.length>40)chat.splice(0,chat.length-40);render(true);app.querySelector('.chat-log')?.lastElementChild?.scrollIntoView({block:'nearest',behavior:'smooth'});}
function answerFor(text){const topic=/售后|坏|损|退款|退货/.test(text)?'aftersale':/运费|邮费|包邮|配送|送到/.test(text)?'shipping':/发货|快递|物流|什么时候|几天/.test(text)?'dispatch':/枸杞/.test(text)?'goji':/苹果|大小|果径|规格/.test(text)?'size':/同步|手机|电脑|收藏|购物车|登录/.test(text)?'sync':/收货|流程|怎么用|体验/.test(text)?'flow':'';return FAQs.find(f=>f.id===topic)?.a||'这是本地演示客服，还没有人工接入。可以点上面的常见问题；订单问题请从对应订单进入售后，或查看完整体验指南。';}
function newId(prefix){return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0,6).toUpperCase()}`;}
const experience=createExperience({selection,nav,route,toast,render,productCard,title,chatButton,miniProduct,showModal,closeModal,newId,
  getOrders:()=>orders, availability, inventoryFor, shopForProduct, getStorefrontState, accountPanel, cloudOrderNotice, createCloudOrder:createBuyerCloudOrder,
  addOrder:order=>{if(isCloudMode())throw new Error('云端订单必须由服务端生成。');refreshStoredOrders();orders.unshift(order);orders=orders.slice(0,100);persist();orderFilter='all';},
  openOrders:filter=>{orderFilter=filter;nav('orders');},
  updateTabs:updateNavigation,
  addressLabel:()=>ADDRESSES.find(a=>a.id===selection.address).label,
  refreshBuyerShopping:()=>syncBuyerShopping(true),cartCleanupConfirmed
});
const journey=createJourney({catalog:()=>CATALOG,getProduct,productCard,title,nav,render,availability,imageFor,videoFor,videoBlock,backRoute});
let pendingJump='';
document.addEventListener('click',async event=>{if(event.target.classList.contains('modal-overlay')){closeModal();return;}const button=event.target.closest('[data-action]');if(!button||button.disabled)return;const d=button.dataset;if(blockedWrite(d.action))return;if(await journey.handleClick(d,button))return;if(await experience.handleClick(d,button))return;switch(d.action){
case 'go-home':nav('home');break;
case 'go-orders':orderFilter='all';nav('orders');break;
case 'navigate':nav(d.route);break;
case 'back':nav(d.route,{restore:true});break;
case 'origin':{if(route()[0]==='product'){const region=regionForProduct(selection.productId);nav(region?`region/${region.id}`:'regions');}else nav('origin');break;}
case 'refresh-cloud':await syncBuyerCatalog(true);break;
case 'refresh-orders':await refreshBuyerOrders(true);break;
case 'retry-pending-order':{const pending=getPendingCloudOrder();if(!pending||submitting)break;submitting=true;button.disabled=true;try{const order=await sendPendingCloudOrder(pending);if(pending.fromCart)await experience.removeOrderedItems(pending.request.items,order.id,pending.userId);if(pending.userId!==getCloudState().session?.user?.id)throw new Error('登录账号已变化，请返回原账号查看已生成的订单。');nav(`order/${order.id}`);toast('已确认云端订单，不会重复创建');}catch(error){toast(error.message);}finally{submitting=false;button.disabled=false;render(true);}break;}
case 'origin-category':originCategory=d.category;render(true);break;
case 'view-product':{const p=getProduct(d.product||'jingtai-apple');if(!p)return;const current=route();const source=current[0]==='product'?productBack(current[1]||selection.productId):routeKey();productSources.set(p.id,source);if(productSources.size>100)productSources.delete(productSources.keys().next().value);pendingJump=d.section||'';if(selection.productId!==p.id){selection.productId=p.id;selection.variant='small';selection.quantity=1;}const same=location.hash===`#/product/${p.id}`;nav(`product/${p.id}`);if(same&&pendingJump){document.getElementById(pendingJump)?.scrollIntoView({block:'start'});pendingJump='';}break;}
case 'jump':document.getElementById(d.section)?.scrollIntoView({block:'start',behavior:'smooth'});break;
case 'about':about();break;
case 'share-product':await shareProduct();break;
case 'zoom-product':{
  const p=getProduct(selection.productId);
  if(p)showModal(esc(p.name),`<img class="zoomed-product" src="${esc(imageFor(p))}" alt="${esc(p.name)}示意图"><p class="page-footnote">商品图片为示意</p>`);
  break;
}
case 'close-modal':closeModal();break;
case 'variant':selection.variant=d.variant;render(true);break;
case 'quantity':selection.quantity=Math.min(10,Math.max(1,selection.quantity+Number(d.delta)));render(true);break;
case 'checkout':{const stock=availability(getProduct(selection.productId),selection.variant,selection.quantity);if(!stock.available){toast(stock.message);break;}nav('checkout');break;}
case 'delivery':delivery();break;
case 'address':chooseAddress();break;
case 'select-address':{if(!ADDRESSES.some(a=>a.id===d.address))break;button.disabled=true;try{if(isCloudMode()){await mutateBuyerState(state=>({...state,preferredAddress:d.address}));experience.applyBuyerState();}selection.address=d.address;closeModal();render(true);toast(isCloudMode()?'示例收货地区已同步到云端':'已选择示例收货地区');}catch(error){toast(error.message);}finally{button.disabled=false;}break;}
case 'filter':orderFilter=d.filter;render();break;
case 'order-detail':nav(`order/${d.id}`);break;
case 'support':nav(d.id?`support/${d.id}`:'support');break;
case 'aftersale':nav(`aftersale/${d.id}`);break;
case 'new-after':afterDraft={orderId:d.id,type:'refund',reason:'',description:'',hasEvidence:false,expectedVersion:orders.find(order=>order.id===d.id)?.version};nav(`aftersale/${d.id}/new`);break;
case 'toggle-evidence':captureAfterDraft();afterDraft.hasEvidence=!afterDraft.hasEvidence;render(true);break;
case 'resolve-after':if(isCloudMode()){toast('请由商家管理后台处理售后。');break;}showModal('模拟完成这笔售后？',`<div class="modal-copy"><p>仅将演示进度改为“已完成”。不会扣款、退款或真实补发商品。</p><div class="modal-actions"><button class="secondary" data-action="close-modal">返回</button><button class="primary" data-action="confirm-resolve" data-id="${d.id}">模拟完成</button></div></div>`);break;
case 'confirm-resolve':if(isCloudMode())break;changeAfter(d.id,'resolved');break;
case 'withdraw-after':showModal('撤回演示售后申请？',`<div class="modal-copy"><p>申请会标记为已撤回，仍可在订单中查看。不会产生真实退款或补发。</p><div class="modal-actions"><button class="secondary" data-action="close-modal">先保留</button><button class="primary" data-action="confirm-withdraw" data-id="${d.id}" data-version="${orders.find(order=>order.id===d.id)?.version||0}">确认撤回</button></div></div>`);break;
case 'confirm-withdraw':await changeAfter(d.id,'withdrawn',Number(d.version));break;
case 'faq':{const f=FAQs[Number(d.faq)];if(f)sendChat(f.q,f.a);break;}
case 'submit':{if(submitting||route()[0]!=='checkout')return;submitting=true;button.disabled=true;try{refreshStoredOrders();const o=isCloudMode()?await createBuyerCloudOrder(displayedCheckout.items,displayedCheckout.address,displayedCheckout.total,displayedCheckout.prices,displayedCheckout.batches):createOrder(selection,newId('DEMO'));if(!isCloudMode()){orders.unshift(o);orders=orders.slice(0,100);persist();}orderFilter='all';nav(`order/${o.id}`);}catch(e){toast(e.message);}finally{submitting=false;if(route()[0]==='checkout')render(true);}break;}
case 'receive-order':{const order=orders.find(value=>value.id===d.id);if(!canReceive(order)){toast('请先刷新订单，只有待收货且没有待处理售后的订单才能确认。');break;}showModal('确认这笔模拟订单已收货？',`<div class="modal-copy"><p>这是演示流程，没有真实包裹，也不会扣款。确认后仍可从订单申请模拟售后。</p><div class="modal-actions"><button class="secondary" data-action="close-modal">暂不确认</button><button class="primary" data-action="confirm-receive" data-id="${esc(order.id)}" data-version="${order.version||0}">确认模拟收货</button></div></div>`);break;}
case 'confirm-receive':{if(submitting)break;submitting=true;button.disabled=true;try{if(isCloudMode()){const order=await mutateCloudOrder(d.id,'receive',{expectedVersion:Number(d.version)});acceptCloudOrder(order);}else{refreshStoredOrders();const order=orders.find(item=>item.id===d.id);const updated=receiveOrder(order);orders=orders.map(item=>item.id===d.id?updated:item);persist();}closeModal();render(true);toast('已确认模拟收货，订单已完成；仍可申请售后。');}catch(error){toast(error.message);if(error.status===409){closeModal();await refreshBuyerOrders(true);}}finally{submitting=false;button.disabled=false;}break;}
case 'cancel-order':showModal('取消这笔演示订单？',`<div class="modal-copy"><p>不产生退款，不通知供货者。取消后仍可查看订单记录。</p><div class="modal-actions"><button class="secondary" data-action="close-modal">保留订单</button><button class="primary" data-action="confirm-cancel" data-id="${d.id}" data-version="${orders.find(order=>order.id===d.id)?.version||0}">确认取消</button></div></div>`);break;
case 'confirm-cancel':{if(isCloudMode()){if(submitting)break;submitting=true;button.disabled=true;try{const order=await mutateCloudOrder(d.id,'cancel',{expectedVersion:Number(d.version)});acceptCloudOrder(order);await refreshBuyerInventory();closeModal();render();toast(order.stockRelease?.message||'云端模拟订单已取消');}catch(error){toast(error.message);}finally{submitting=false;button.disabled=false;}break;}refreshStoredOrders();const o=orders.find(o=>o.id===d.id);if(o?.fulfillment){closeModal();toast('已模拟发货的订单请通过售后处理。');return;}if(o?.afterSale?.status==='submitted'){closeModal();toast('请先撤回正在进行的演示售后。');return;}if(o){o.status='cancelled';persist();}closeModal();render();toast('演示订单已取消');break;}
case 'clear-orders':if(isCloudMode())break;showModal('清空演示订单与售后？','<div class="modal-copy"><p>将清空本浏览器中的模拟订单及关联售后记录，之后可重新体验。</p><div class="modal-actions"><button class="secondary" data-action="close-modal">先保留</button><button class="primary" data-action="confirm-clear">确认清空</button></div></div>');break;
case 'confirm-clear':if(isCloudMode())break;orders=[];persist();afterDraft={orderId:'',type:'refund',reason:'',description:'',hasEvidence:false};orderFilter='all';nav('orders');toast('订单与售后演示记录已清空');break;
}});
document.addEventListener('input',event=>{if(event.target.closest('#aftersale-form'))captureAfterDraft();});
document.addEventListener('change',async event=>{if(event.target.matches?.('[data-cart-select],[data-cart-all]')&&blockedWrite('x-toggle-all')){event.target.checked=!event.target.checked;return;}if(await experience.handleChange(event.target))return;if(event.target.closest('#aftersale-form'))captureAfterDraft();});
document.addEventListener('submit',async event=>{if(journey.handleSubmit(event))return;if(experience.handleSubmit(event))return;if(event.target.id==='aftersale-form'){event.preventDefault();if(submitting||blockedWrite('submit-after'))return;captureAfterDraft();const form=event.target;const submit=form.querySelector('[type=submit]');submitting=true;submit.disabled=true;try{refreshStoredOrders();const at=orders.findIndex(o=>o.id===afterDraft.orderId);if(at===-1)throw new Error('这笔订单已被清空，请返回订单列表。');if(isCloudMode()){const order=await mutateCloudOrder(afterDraft.orderId,'aftersale',{expectedVersion:afterDraft.expectedVersion,type:afterDraft.type,reason:afterDraft.reason,description:afterDraft.description,hasEvidence:afterDraft.hasEvidence});acceptCloudOrder(order);}else{orders[at]=createAfterSale(orders[at],afterDraft,newId('AFTER'));persist();}nav(`aftersale/${afterDraft.orderId}`);toast('模拟申请已记录，可查看进度');}catch(e){form.querySelector('#form-error').textContent=e.message;submit.disabled=false;}finally{submitting=false;}}if(event.target.id==='chat-form'){event.preventDefault();const message=String(new FormData(event.target).get('message')||'').trim().slice(0,300);if(message)sendChat(message,answerFor(message));}});
document.addEventListener('keydown',event=>{const modal=modalRoot.querySelector('.modal');if(!modal)return;if(event.key==='Escape')closeModal();if(event.key==='Tab'){const list=[...modal.querySelectorAll('button:not([disabled]),a[href],input,[tabindex="0"]')];if(event.shiftKey&&document.activeElement===list[0]){event.preventDefault();list.at(-1)?.focus();}else if(!event.shiftKey&&document.activeElement===list.at(-1)){event.preventDefault();list[0]?.focus();}}});
// Native Back, iOS edge swipe and the visible back control share one route.
// Do not replay an old checkout after an order has been submitted.
window.longshangBack = () => {
  if (modalRoot.children.length) { closeModal(); return true; }
  const [page, id] = route();
  if (page === 'home') return false;
  const parent = app.querySelector('.page-title [data-action="back"]')?.dataset.route;
  const fallback = { product:productBack(id), order:'orders', orders:'mine', history:'mine', favorites:'mine', preferences:'mine', 'cart-checkout':'cart' };
  const path = parent || (Object.hasOwn(fallback, page) ? fallback[page] : 'home');
  nav(path === routeKey() ? 'home' : path, {restore:true});
  return true;
};
let coverTouch;
document.addEventListener('touchstart', event => {
  const touch = event.touches[0];
  coverTouch = event.touches.length === 1 && event.target.closest('.market-hero') ? {x:touch.clientX,y:touch.clientY} : null;
}, {passive:true});
document.addEventListener('touchend', event => {
  const start = coverTouch;
  coverTouch = null;
  if (!start || !event.changedTouches.length || route()[0] !== 'home') return;
  const point = event.changedTouches[0], dx = point.clientX - start.x, dy = point.clientY - start.y;
  if (Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.8) journey.handleClick({action:'cover-shift',direction:dx<0?'1':'-1'});
}, {passive:true});
document.addEventListener('touchcancel',()=>{ coverTouch = null; },{passive:true});
window.addEventListener('hashchange',event=>{const destination=routeKey();if(!navigationIntent&&event?.oldURL){try{const previous=new URL(event.oldURL).hash.slice(2)||'home';scrollPositions.set(previous,app.scrollTop);}catch{}}const restore=navigationIntent?navigationIntent.restore:scrollPositions.has(destination);navigationIntent=null;closeModal();render();if(restore)app.scrollTop=scrollPositions.get(destination)||0;if(isCloudMode())void refreshCloud('route');app.focus({preventScroll:true});if(pendingJump){document.getElementById(pendingJump)?.scrollIntoView({block:'start'});pendingJump='';}});
window.addEventListener('storage',async event=>{if((event.key===CATALOG_KEY||event.key===null)&&!isCloudMode()){captureAfterDraft();try{readCatalog();const issues=await hydrateMedia(CATALOG);await refreshStorefront({products:CATALOG});refreshStoredOrders();await experience.refresh({refresh:false});render(true);toast(issues?.[0]||'商品资料已更新，请核对当前规格和价格');}catch(error){toast(error.message);}return;}experience.storage(event);if(event.key===STORAGE_KEY&&!isCloudMode()){captureAfterDraft();refreshStoredOrders();render(true);}});
const writes = new Set([
  'x-add-cart', 'x-quick-add', 'x-cart-quantity', 'x-cart-remove', 'x-toggle-all',
  'x-select-shop', 'x-favorite', 'x-confirm-clear-history', 'x-retry-cart-cleanup',
  'x-cart-checkout', 'x-cart-submit', 'checkout', 'submit', 'retry-pending-order',
  'confirm-receive', 'confirm-cancel', 'confirm-withdraw', 'submit-after', 'select-address'
]);
let disconnected = false, needsSessionCheck = false;
function blockedWrite(action) {
  if (!isCloudMode() || !writes.has(action)) return false;
  let warning = '';
  if (disconnected || getCloudState().error) warning = '云端连接尚未恢复，请刷新后再试。';
  else if (sessionChecking || needsSessionCheck) warning = '正在核对登录账号，请稍后再试。';
  else if (catalogLoadError && ['x-add-cart','x-quick-add','x-cart-checkout','x-cart-submit','checkout','submit'].includes(action)) {
    warning = '商品资料暂时无法确认，请刷新后再选购。';
  }
  if (warning) toast(warning);
  return !!warning;
}

function renderSyncNotice() {
  const node = document.querySelector('#catalog-sync');
  if (!node) return;
  const cloud = getCloudState();
  const time = cloud.lastSyncedAt ? new Intl.DateTimeFormat('zh-CN', {
    hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'Asia/Shanghai'
  }).format(new Date(cloud.lastSyncedAt)) : '';
  const error = disconnected ? '网络已断开，暂不能同步或提交' : syncError || catalogLoadError;
  const label = catalogRefreshing ? '正在同步…'
    : error || (catalogPending ? '数据已更新，点击刷新查看'
      : isCloudMode() ? '云端商城' + (time ? ' · ' + time + ' 已同步' : '') : '本机商品演示');
  const html = '<span>' + esc(label) + '</span><button data-action="refresh-cloud"' +
    (catalogRefreshing ? ' disabled>同步中' : error ? '>重试' : '>刷新') + '</button>';
  if (node.innerHTML !== html) node.innerHTML = html;
  node.classList.toggle('sync-error', !!error);
  node.hidden = !isCloudMode() && !catalogLoadError && !catalogPending && !catalogRefreshing;
}

function busyPage() {
  return document.hidden || submitting || experience.isBusy?.() || getBuyerState().saving ||
    modalRoot.children.length || document.activeElement?.matches('input,textarea,select,[contenteditable="true"]') ||
    [...app.querySelectorAll('video')].some(video => !video.paused);
}

function buyerFingerprint() {
  return JSON.stringify([catalogReady, catalogLoadError, CATALOG, inventoryFingerprint(), getStorefrontState(),
    shoppingFingerprint(getBuyerState()), ordersReady, ordersError, orders.map(order => [order.id, order.version]),
    getCloudState().session?.user]);
}

function offerChoices() {
  const [page] = route();
  if (page === 'product' || page === 'checkout') return [selection];
  if (page === 'cart' || page === 'cart-checkout') return getBuyerState().cart.filter(row => page === 'cart' || row.selected);
  return [];
}

async function readCatalogData() {
  try {
    await refreshCatalog();
    await hydrateMedia(CATALOG);
    catalogReady = true;
    catalogLoadError = '';
  } catch (error) {
    catalogLoadError = error.message || '商品资料暂时无法读取';
  }
}

function readError(account) {
  const sample = CATALOG.find(isProductAvailable);
  const buyer = getBuyerState();
  if (catalogLoadError) return '商品未同步，请重试后再选购';
  if (sample && availability(sample, sample.variants[0].id).stock === null) return '库存暂时无法读取';
  if (getStorefrontState().error) return '产区与店铺暂时无法读取';
  if (account && (!buyer.ready || buyer.error)) return '购物资料待核对，请刷新';
  if (account && ordersError) return '订单与售后暂时无法读取';
  return '';
}

async function readCloud(task) {
  const initial = task.reason === 'initial';
  const before = buyerFingerprint();
  const previous = offerSnapshot(CATALOG, availability);
  const oldOrders = JSON.stringify(orders.map(order => [order.id, order.version]));
  let accountChange = false, message = '';
  catalogRefreshing = ordersRefreshing = true;
  if (task.manual) renderSyncNotice();
  try {
    // Verify the Sites session once, then read independent resources together.
    // Initial catalog loading has already done this and loaded all but orders.
    if (!initial) {
      sessionChecking = true;
      await initializeCloudMode({force:true});
      sessionChecking = false;
    }
    if (task.stale) return;
    const cloud = getCloudState();
    if (cloud.error) throw new Error(cloud.error);
    needsSessionCheck = false;
    const account = cloud.session?.user?.id || '';
    accountChange = resetBuyer(account);
    await Promise.all([
      readBuyerOrders(account, task),
      !initial && readCatalogData(),
      !initial && refreshBuyerInventory(),
      !initial && refreshStorefront({products:CATALOG}),
      !initial && experience.refresh()
    ]);
    if (task.stale) return;
    if (account !== (getCloudState().session?.user?.id || '')) {
      accountChange = resetBuyer(getCloudState().session?.user?.id || '');
      syncError = '账号已变化，请重新同步';
    } else {
      disconnected = false;
      syncError = readError(account);
      const [page] = route();
      if (!accountChange && !syncError && !initial &&
        ['home','shop','region','search','specialties','product','checkout','cart','cart-checkout','favorites'].includes(page)) {
        message = offerNotice(previous, offerSnapshot(CATALOG, availability), offerChoices());
      }
    }
  } catch (error) {
    // A failed identity check cannot turn the last buyer into a local user.
    if (sessionChecking || getCloudState().error) accountChange = resetBuyer('', true);
    syncError = '云端同步失败，请检查网络后重试';
    if (!catalogReady) catalogLoadError = error.message;
  } finally {
    sessionChecking = catalogRefreshing = ordersRefreshing = false;
    if (task.stale) catalogPending = true;
  }

  const changed = before !== buyerFingerprint();
  if (accountChange || task.manual || changed || catalogPending) {
    if (!accountChange && !task.manual && busyPage()) {
      catalogPending = true;
      orderSyncPending = oldOrders !== JSON.stringify(orders.map(order => [order.id, order.version]));
    } else {
      const restore = accountChange?.route === routeKey();
      const text = restore ? accountChange.text : accountChange ? [] : captureText(document);
      if (!accountChange) captureAfterDraft();
      render(true, !!accountChange);
      restoreText(document, text);
      if (restore) app.scrollTop = accountChange.scroll;
    }
  }
  renderSyncNotice();
  if (message) toast(message);
  else if (task.manual) toast(syncError || (ordersAccount ? '已同步商品、库存、购物资料与订单' : '商品与库存已同步，登录后可同步购物资料与订单。'));
}

const refreshCloud = createRefreshQueue({
  read: readCloud,
  visible: () => !document.hidden,
  idle: () => !busyPage() && !disconnected && document.hasFocus?.() !== false
});
function refreshBuyerOrders(manual = false) {
  if (isCloudMode()) return refreshCloud(manual ? 'manual' : 'read');
}
function syncBuyerShopping(manual = false) {
  return refreshBuyerOrders(manual);
}
async function syncBuyerCatalog(manual = false) {
  if (isCloudMode()) return refreshBuyerOrders(manual);
  if (catalogRefreshing) return;
  catalogRefreshing = true;
  renderSyncNotice();
  await readCatalogData();
  if (!catalogLoadError) {
    await refreshStorefront({products:CATALOG});
    await experience.refresh({refresh:false});
    captureAfterDraft();
    render(true);
  }
  catalogRefreshing = false;
  renderSyncNotice();
  if (manual) toast(catalogLoadError || '已读取本机演示商品');
}

render();
if (isCloudMode()) {
  const resume = () => refreshCloud('resume');
  const suspend = () => { needsSessionCheck = true; refreshCloud.suspend(); };
  window.addEventListener('focus', resume);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', event => { if (event.persisted) return resume(); });
  document.addEventListener('visibilitychange', () => document.hidden ? suspend() : resume());
  window.addEventListener('offline', () => { suspend(); disconnected = true; renderSyncNotice(); });
  window.addEventListener('online', () => refreshCloud('online'));
  // A seller can update the catalog while the buyer never leaves the tab.
  // Idle visible pages check infrequently and repaint only changed data.
  setInterval(() => refreshCloud('poll'), 120000);
  void refreshCloud('initial');
}
if (catalogLoadError || initialMediaIssues?.length) toast(catalogLoadError || initialMediaIssues[0]);
