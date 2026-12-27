import { REGIONAL_CATALOG } from '../public/regional-catalog.js';
import { authorizeSetup } from './demo-inventory-setup.js';
import { inventoryJSON } from './inventory-api.js';

// These lists are frozen for this specific rollout. Later catalog edits must
// never turn this operation into an automatic restock or a broader import.
const ORIGINAL = ['jingtai-apple', 'goji', 'pear', 'potato', 'corn', 'onion'];
const NEW_IDS = [
  'bailan-melon', 'huaniu-apple', 'dunhuang-apricot', 'seedless-grape',
  'jingtai-jujube', 'longnan-walnut', 'turpan-raisin', 'lanzhou-lily',
  'buckwheat', 'millet', 'highland-barley', 'kidney-bean',
  'longnan-pepper', 'gangu-chili', 'olive-oil', 'dried-apricot', 'tianpeizi', 'lily-pastry'
];
const OPERATION = 'regional-selection-18-v1';
const ACTOR = 'system:regional-selection-18-v1';
const REASON = '按项目所有者确认，为新增特产配置首批模拟库存，小规格 20 份、大规格 12 份。';
const CLAIM = 'EXISTS (SELECT 1 FROM setup_operations WHERE operation_key=? AND request_nonce=?)';

export async function handleRegionalSetup(request, env, helpers) {
  const { requireDB, json, fail, validateProduct } = helpers;
  await authorizeSetup(request, env.REGIONAL_SELECTION_TOKEN, env.REGIONAL_SELECTION_EXPIRES_AT,
    'X-Selection-Setup-Token', helpers);

  const db = requireDB(env);
  const readResult = () => db.prepare('SELECT request_nonce,summary_json FROM setup_operations WHERE operation_key=?').bind(OPERATION).first();
  const previous = await readResult();
  if (previous) return json({ ...JSON.parse(previous.summary_json), replayed: true });

  const nonce = crypto.randomUUID(), now = new Date().toISOString();
  const claim = [OPERATION, nonce];
  const products = NEW_IDS.map(id => {
    const item = REGIONAL_CATALOG.find(product => product.id === id);
    if (!item || item.status !== 'published' || !item.origin.includes('模拟') || item.imageMediaId || item.videoMediaId ||
        item.variants.map(variant => variant.id).join(',') !== 'small,family') {
      fail(409, 'templates_changed', '示例商品资料已变化，请核对选品。');
    }
    return validateProduct(item, id, 0, env);
  });
  const batches = JSON.stringify(NEW_IDS.map(id => ({
    id, batch: 'BATCH-' + crypto.randomUUID().toUpperCase(), event: 'STOCK-' + crypto.randomUUID().toUpperCase()
  })));
  const summary = JSON.stringify({ seededIds: NEW_IDS, stocks: { small: 20, family: 12 }, createdAt: now });

  // D1 executes the entire batch atomically. Only the new claim can write. A
  // conflict with even one draft, zero-stock SKU or historical batch rejects
  // the whole rollout. Never update a pre-existing product or inventory row.
  await db.batch([
    db.prepare(`INSERT INTO setup_operations(operation_key,request_nonce,summary_json,created_at)
      SELECT ?,?,?,? FROM admin_bootstrap a JOIN users u ON u.user_id=a.user_id AND u.role='admin'
      WHERE a.singleton=1
        AND NOT EXISTS(SELECT 1 FROM merchant_accounts WHERE user_id=a.user_id AND status='disabled')
        AND (SELECT count(*) FROM products WHERE owner_id=a.user_id AND id IN (SELECT value FROM json_each(?)))=?
        AND (SELECT count(*) FROM products)+?<=200
        AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE
          EXISTS(SELECT 1 FROM products WHERE id=j.value)
          OR EXISTS(SELECT 1 FROM product_inventory WHERE product_id=j.value)
          OR EXISTS(SELECT 1 FROM inventory_events WHERE product_id=j.value))
      ON CONFLICT(operation_key) DO NOTHING`)
      .bind(...claim, summary, now, JSON.stringify(ORIGINAL), ORIGINAL.length, NEW_IDS.length, JSON.stringify(NEW_IDS)),
    db.prepare(`INSERT INTO users(user_id,email,name,role,created_at,updated_at)
      SELECT ?,'regional-selection@system.invalid','选品初始化（系统）','buyer',?,? WHERE ${CLAIM}`)
      .bind(ACTOR, now, now, ...claim),
    db.prepare(`INSERT INTO products(id,owner_id,product_json,status,version,image_media_id,video_media_id,created_at,updated_at,updated_by)
      SELECT json_extract(j.value,'$.id'),a.user_id,j.value,'published',1,NULL,NULL,?,?,?
      FROM json_each(?) j CROSS JOIN admin_bootstrap a WHERE a.singleton=1 AND ${CLAIM}`)
      .bind(now, now, ACTOR, JSON.stringify(products), ...claim),
    db.prepare(`INSERT INTO product_inventory(product_id,small_stock,family_stock,batch_id,batch_code,harvest_date,note,version,updated_at,updated_by)
      SELECT json_extract(value,'$.id'),20,12,json_extract(value,'$.batch'),
        'DEMO-REGION-' || upper(json_extract(value,'$.id')),'','新增特产首批模拟库存',1,?,?
      FROM json_each(?) WHERE ${CLAIM}`)
      .bind(now, ACTOR, batches, ...claim),
    db.prepare(`INSERT INTO inventory_events(id,product_id,actor_id,action,reason,order_id,before_json,after_json,created_at)
      SELECT json_extract(j.value,'$.event'),i.product_id,?,'adjusted',?,NULL,NULL,${inventoryJSON('i')},?
      FROM json_each(?) j JOIN product_inventory i ON i.product_id=json_extract(j.value,'$.id')
        AND i.batch_id=json_extract(j.value,'$.batch') WHERE ${CLAIM}`)
      .bind(ACTOR, REASON, now, batches, ...claim)
  ]);
  const result = await readResult();
  if (!result) fail(409, 'selection_conflict', '请先核对管理员、原有商品与新增商品编号。没有写入任何新商品或库存。');
  return json({ ...JSON.parse(result.summary_json), replayed: result.request_nonce !== nonce });
}
