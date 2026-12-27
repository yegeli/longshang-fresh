// Display copy is illustrative. Product ownership comes only from the server;
// this shared module never assigns a real cloud seller to a product.
const IMAGES = new Set(['apples', 'goji', 'pear', 'potato', 'corn', 'onion', 'orchard', 'apple-orchard', 'apples-hero'].map(name => `assets/${name}.jpg`));
const LOCAL_SHOP_ID = 'shop-local-demo';
export const DINGBIAN_PREVIEW_SHOP_ID = 'shop-preview-dingbian';
const PRIORITY = { 'gansu-jingtai': 0, 'shaanxi-dingbian': 1 };
const compareIds = (left, right) => left < right ? -1 : left > right ? 1 : 0;
const compareRegions = (left, right) => (PRIORITY[left.id] ?? 2) - (PRIORITY[right.id] ?? 2) || compareIds(left.id, right.id);
const image = value => IMAGES.has(value) ? value : 'assets/orchard.jpg';

// Origin text is public display data. A deterministic 64-bit FNV identifier
// keeps arbitrary origin labels out of route paths without dropping the label.
function originHash(text) {
  let value = 0xcbf29ce484222325n;
  for (const character of text) {
    value ^= BigInt(character.codePointAt(0));
    value = BigInt.asUintN(64, value * 0x100000001b3n);
  }
  return value.toString(16).padStart(16, '0');
}

export function regionForOrigin(value) {
  const origin = typeof value === 'string' && value.trim() ? value.trim() : '产地待补充（模拟）';
  if (origin.includes('景泰')) return {
    id: 'gansu-jingtai', name: '甘肃 · 景泰', province: '甘肃', subtitle: '从家乡的果园与农田出发',
    description: '先认识景泰的苹果、鲜梨、枸杞与田间作物，再查看商品规格和采购者介绍。产地、商品与采购资料均为模拟示意。',
    image: 'assets/apple-orchard.jpg', preview: false, productIds: [], shopIds: []
  };
  if (origin.includes('定边')) return {
    id: 'shaanxi-dingbian', name: '陕西 · 定边', province: '陕西', subtitle: '认识另一片土地的日常风味',
    description: '按商品填写的产地展示定边特产与所属采购者。当前内容为模拟，实际货源、合作关系与产地介绍待核实。',
    image: 'assets/potato.jpg', preview: false, productIds: [], shopIds: []
  };
  return customRegion(origin);
}

function customRegion(origin) {
  return {
    id: `region-${originHash(origin)}`, name: origin, province: '其他产区', subtitle: '跟着商品认识新的产地',
    description: `按商品标注的“${origin}”归集展示。产区介绍与采购资料为模拟，实际货源待补充核实。`,
    image: 'assets/orchard.jpg', preview: false, productIds: [], shopIds: []
  };
}

// Web and bundled apps ship these landscapes. The WeChat directory continues
// to use regionForOrigin and JPGs. A shop's address never sets an item's origin.
const regionalPlaces = [
  {
    id: 'gansu-jingtai', province: '甘肃', city: '景泰', cover: 'region-jingtai',
    subtitle: '从家乡果园逛到田间菜地',
    description: '脆口苹果和鲜梨可以搭个果盘，枸杞和红枣用来煮粥，土豆、玉米、洋葱则适合做一桌家常饭。'
  },
  {
    id: 'shaanxi-dingbian', province: '陕西', city: '定边', cover: 'region-dingbian',
    subtitle: '小粒荞麦与红芸豆，换一碗主食',
    description: '试试用荞麦米搭配白米饭，或把煮透的红芸豆加入蔬菜汤。这里的谷物和杂豆都按干粮重量计量。'
  },
  {
    id: 'gansu-lanzhou', province: '甘肃', city: '兰州', cover: 'region-lanzhou',
    subtitle: '从清甜瓜果，到一杯麦香甜醅',
    description: '白兰瓜切片上果盘，鲜百合剥瓣入菜，百合酥适合配茶。挑选甜醅子时，别忘了查看冷藏条件与发酵食品提示。'
  },
  {
    id: 'gansu-tianshui', province: '甘肃', city: '天水', cover: 'region-tianshui',
    subtitle: '花牛苹果的甜，甘谷辣椒的香',
    description: '两抹红色有两种吃法。花牛苹果可以切块烘烤，甘谷辣椒面则给家常炒菜和面食添一份辛香。'
  },
  {
    id: 'gansu-dunhuang', province: '甘肃', city: '敦煌', cover: 'region-dunhuang',
    subtitle: '一颗杏，两种酸甜',
    description: '鲜杏多汁，干制后果肉软韧。一个按带核鲜果称量，一个按去核果干计量，选购时可以顺手比较储存方式。'
  },
  {
    id: 'gansu-longnan', province: '甘肃', city: '陇南', cover: 'region-longnan',
    subtitle: '剥一颗核桃，闻一缕椒香',
    description: '从带壳核桃到整粒花椒，再到瓶装橄榄油，选一份搭配早餐，或给晚餐的凉菜添香。'
  },
  {
    id: 'gansu-huining', province: '甘肃', city: '会宁', cover: 'region-huining',
    subtitle: '细小的黄米粒，熬成一锅早餐粥',
    description: '从一袋黄小米开始，煮一碗原味小米粥，或添上景泰红枣。按家里的用量挑选单袋或双袋。'
  },
  {
    id: 'qinghai-haidong', province: '青海', city: '海东', cover: 'region-haidong',
    subtitle: '给热米饭添一把青稞',
    description: '这里展示颗粒状的青稞米。第一次尝试可和白米搭配，想换个吃法也可以做成温热的谷物碗。'
  },
  {
    id: 'xinjiang-turpan', province: '新疆', city: '吐鲁番', cover: 'region-turpan',
    subtitle: '从枝头的葡萄到一把绿葡干',
    description: '一串鲜果适合随餐分享，一把葡萄干可以留作早餐搭配。两种形态在计量、保存和包装上各有讲究。'
  }
];

function regionalRegionForOrigin(value) {
  const origin = typeof value === 'string' && value.trim() ? value.trim() : '产地待补充（模拟）';
  const town = origin.replace(/\s*（模拟(?:产地)?）$/u, '').replace(/[市县]$/u, '');
  const place = regionalPlaces.find(entry => town === entry.city ||
    (origin.includes(entry.city) && origin.includes(entry.province)));
  if (!place) return customRegion(origin);
  const { id, province, city, cover, subtitle, description } = place;
  return {
    id, name: `${province} · ${city}`, province, subtitle, description,
    image: `assets/${cover}.webp`, preview: false, productIds: [], shopIds: []
  };
}

function dingbianPreview() {
  const region = regionForOrigin('陕西 · 定边');
  return {
    region: { ...region, name: '陕西 · 定边（筹备示意）', subtitle: '筹备示意 · 暂无在售商品', preview: true,
      description: '仅演示未来接入其他产区的结构；暂无已核实的采购合作、真实货源或在售商品。', shopIds: [DINGBIAN_PREVIEW_SHOP_ID] },
    shop: { id: DINGBIAN_PREVIEW_SHOP_ID, name: '定边采购者店铺（筹备示意）', regionIds: [region.id],
      regionLabel: '陕西 · 定边（筹备示意）', description: '这是未来店铺的结构示意，尚未接入采购者或上架商品，不能购买。',
      procurementName: '采购者待接入', image: 'assets/potato.jpg', preview: true, productIds: [], simulation: true }
  };
}

// Inputs contain only public display fields and an already resolved shop ID.
// Explicit projection prevents private owner/profile properties reaching the UI.
export function buildStorefront(products, definitions, updatedAt = null, resolveRegion = regionForOrigin) {
  const regionMap = new Map(), shopMap = new Map();
  const definitionsById = new Map(definitions.map(shop => [shop.id, shop]));
  for (const product of [...products].sort((left, right) => compareIds(left.id, right.id))) {
    const definition = definitionsById.get(product.shopId);
    if (!definition || typeof product.id !== 'string' || !product.id) continue;
    const template = resolveRegion(product.origin);
    if (!regionMap.has(template.id)) regionMap.set(template.id, template);
    const region = regionMap.get(template.id);
    if (!shopMap.has(definition.id)) shopMap.set(definition.id, {
      id: definition.id, name: definition.name, regionIds: [], regionLabel: definition.regionLabel || '',
      description: definition.description, procurementName: definition.procurementName,
      image: image(product.image), preview: false, productIds: [], simulation: true
    });
    const shop = shopMap.get(definition.id);
    if (!shop.productIds.includes(product.id)) shop.productIds.push(product.id);
    if (!shop.regionIds.includes(region.id)) shop.regionIds.push(region.id);
    if (!region.productIds.includes(product.id)) region.productIds.push(product.id);
    if (!region.shopIds.includes(shop.id)) region.shopIds.push(shop.id);
  }
  const regions = [...regionMap.values()].sort(compareRegions);
  for (const region of regions) region.shopIds.sort(compareIds);
  const shops = [...shopMap.values()].sort((left, right) => compareIds(left.id, right.id));
  for (const shop of shops) {
    shop.regionIds.sort((left, right) => compareRegions(regionMap.get(left), regionMap.get(right)));
    shop.regionLabel ||= shop.regionIds.map(id => regionMap.get(id).name).join(' / ');
  }
  if (!regionMap.has('shaanxi-dingbian')) {
    const preview = dingbianPreview(); regions.push(preview.region); regions.sort(compareRegions); shops.push(preview.shop);
  }
  return { regions, shops, updatedAt };
}

// The caller supplies only public rows with server-resolved shop IDs. Never
// infer missing listings, owners or stock from the illustrative local catalog.
export function buildRegionalStorefront(products, definitions, updatedAt = null) {
  const rows = products.filter(product => product.status === undefined || product.status === 'published');
  const result = buildStorefront(rows, definitions, updatedAt, regionalRegionForOrigin);
  const byId = new Map(rows.map(product => [product.id, product]));
  for (const region of result.regions) {
    if (region.preview || !region.image.endsWith('.webp')) continue;
    // A seller can reuse template IDs, move a product or remove part of a
    // collection. Only mention names from the actual visible assortment.
    const names = region.productIds.map(id => byId.get(id).name).filter(Boolean);
    region.subtitle = names.length ? names.slice(0, 2).join('、') + (names.length > 2 ? '等' : '') : '按商品标注的产地浏览';
    region.description = `这 ${region.productIds.length} 款商品都标注了“${region.name}”。点开商品可查看规格、储存方式和采购者。产地与商品为模拟资料，风景图仅作示意。`;
  }
  const definitionsById = new Map(definitions.map(shop => [shop.id, shop]));
  for (const shop of result.shops) {
    if (shop.preview) continue;
    if (!definitionsById.get(shop.id).regionLabel && shop.regionIds.length > 1) {
      shop.regionLabel = `${shop.regionIds.length} 个产区`;
    }
    if (!IMAGES.has(byId.get(shop.productIds[0]).image)) {
      const place = result.regions.find(region => region.id === shop.regionIds[0]);
      if (place) shop.image = place.image;
    }
  }
  return result;
}

export function localStorefront(catalog = []) {
  const products = Array.isArray(catalog) ? catalog.filter(product => product?.status === 'published').map(product => ({
    id: product.id, origin: product.origin, image: product.image, shopId: LOCAL_SHOP_ID
  })) : [];
  const result = buildStorefront(products, [{
    id: LOCAL_SHOP_ID, name: '陇上鲜集示范店', procurementName: '示范采购员', regionLabel: '西北风物精选',
    description: '本机演示店铺，汇集各产区上架的模拟商品。商品与采购资料仅供体验，不代表真实供货关系。'
  }], null, regionalRegionForOrigin);
  const shop = result.shops.find(item => item.id === LOCAL_SHOP_ID);
  if (shop) shop.image = 'assets/cover-orchard.webp';
  return result;
}
