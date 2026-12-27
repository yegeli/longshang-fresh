import { REGIONAL_GUIDES } from './regional-guides.js';
import { isProductAvailable } from './model.js';
import { matchesRegionalProduct } from './regional-catalog.js';

export const SPECIALTY_GUIDES = [
  {
    id: 'jingtai-apple',
    kicker: '餐桌水果',
    title: '一颗苹果的日常吃法',
    intro: '整颗鲜食清脆，切片也容易搭配，按家里消耗量选择规格。',
    flavor: '脆口果肉，入口带甜味与清新果香。',
    selectionTips: ['看果面是否完整。', '留意按净重还是颗数销售。', '先选小份，试过再买。'],
    uses: [
      { name: '原味切片', description: '洗净去核切片，配一杯原味酸奶。' },
      { name: '苹果梨果盘', description: '与梨分别切块，临吃时再装盘。' }
    ],
    pairingIds: ['pear', 'goji'],
    faq: [
      { q: '越大就越甜吗？', a: '大小不能代替品种和实际试吃。' },
      { q: '一箱颗数固定吗？', a: '按净重装箱时，颗数随大小变化。' }
    ],
    notes: '商品与口感为模拟示例，图片不代表实际供货。'
  },
  {
    id: 'goji',
    kicker: '一勺干果',
    title: '让枸杞走进家常饭',
    intro: '少量加入粥和甜汤，添一点红色，也让味道更有层次。',
    flavor: '干果微甜有嚼感，煮后口感柔软。',
    selectionTips: ['先看配料与标签。', '检查袋口是否密封。', '按使用量挑选小包装。'],
    uses: [
      { name: '玉米枸杞粥', description: '米粥煮熟后，加熟玉米粒与枸杞稍煮。' },
      { name: '梨块枸杞汤', description: '梨去核切块，加水煮软后加入枸杞。' }
    ],
    pairingIds: ['pear', 'corn'],
    faq: [
      { q: '颜色越红越好吗？', a: '不能只看颜色，还应核对来源与标签。' },
      { q: '每次要用很多吗？', a: '家常搭配少量加入即可，按口味调整。' }
    ],
    notes: '以普通干枸杞作食品搭配示例，实际以标签为准。'
  },
  {
    id: 'pear',
    kicker: '清爽果盘',
    title: '鲜梨可以脆着吃，也能煮着吃',
    intro: '鲜食留住清爽口感，煮软后适合换一种餐后甜味。',
    flavor: '脆爽多汁，甜度与细腻程度随品种变化。',
    selectionTips: ['避开破皮和明显磕伤。', '确认品种与单果大小。', '按净重比较装箱规格。'],
    uses: [
      { name: '苹果梨沙拉', description: '洗净去核切块，拌少量原味酸奶。' },
      { name: '清煮梨块', description: '去核切块，加水煮至喜欢的软度。' }
    ],
    pairingIds: ['jingtai-apple', 'goji'],
    faq: [
      { q: '外皮颜色都一样吗？', a: '不同品种有差异，以实际说明为准。' },
      { q: '适合一次买很多吗？', a: '先结合人数、吃法和储存条件选择。' }
    ],
    notes: '鲜梨品种尚未确定，图片和口感仅为示例。'
  },
  {
    id: 'potato',
    kicker: '家常厨房',
    title: '洋芋的一荤一素搭配思路',
    intro: '切丝快炒，切块炖煮，同一份食材也能换着做。',
    flavor: '熟后可脆可糯，表现取决于品种与做法。',
    selectionTips: ['挑选结实、无腐坏的薯块。', '避开发芽或变绿的土豆。', '问清品种适合炒还是炖。'],
    uses: [
      { name: '洋葱土豆片', description: '土豆切薄片，与洋葱炒至熟透。' },
      { name: '玉米土豆炖鸡', description: '与鸡块、鲜玉米加水炖至全部熟透。' }
    ],
    pairingIds: ['onion', 'corn'],
    faq: [
      { q: '外皮能判断粉糯吗？', a: '不能只按皮色判断，需确认品种。' },
      { q: '买多大比较方便？', a: '相近大小方便处理，按烹调需要选。' }
    ],
    notes: '图片仅供参考，具体品种和适合的烹调方式还需向商家核实。'
  },
  {
    id: 'corn',
    kicker: '家常主食',
    title: '一根玉米，蒸煮都方便',
    intro: '整根吃保留原味，取粒后也能加入米饭或汤里。',
    flavor: '甜脆或软糯各有特点，先确认实际品种。',
    selectionTips: ['问清甜玉米还是糯玉米。', '核对根数与果穗规格。', '确认生熟形态和保鲜要求。'],
    uses: [
      { name: '原味蒸玉米', description: '鲜玉米清理后蒸至熟透，再分段分享。' },
      { name: '玉米土豆汤', description: '鲜玉米切段，与土豆块炖至熟透。' }
    ],
    pairingIds: ['potato', 'onion'],
    faq: [
      { q: '看照片能判断生熟吗？', a: '不能，应核对商品形态和食用说明。' },
      { q: '每根重量一样吗？', a: '果穗有大小差异，先看计量方式。' }
    ],
    notes: '图片仅作形态示意，不据照片判断生熟状态。'
  },
  {
    id: 'onion',
    kicker: '厨房配角',
    title: '用洋葱为家常菜添香',
    intro: '薄片适合快炒，大块适合炖煮，按菜肴调整切法。',
    flavor: '生时有辛香，炒软后味道更温和。',
    selectionTips: ['选手感结实的葱球。', '检查外皮与根部是否干燥。', '避开软烂和明显破损。'],
    uses: [
      { name: '洋葱炒鸡蛋', description: '洋葱炒软，加入炒好的鸡蛋拌匀。' },
      { name: '洋葱土豆焖饭', description: '切小块炒香，与米一同焖至熟透。' }
    ],
    pairingIds: ['potato', 'corn'],
    faq: [
      { q: '切丝还是切块？', a: '快炒切丝，炖煮可切较大的块。' },
      { q: '需要挑完全没外皮的吗？', a: '完整干燥外皮可以保护内部葱球。' }
    ],
    notes: '颜色与规格为模拟展示，以实际商品说明为准。'
  },
  ...REGIONAL_GUIDES
];

export const COLLECTIONS = [
  {
    id: 'fruit-table',
    title: '把果盘摆上餐桌',
    subtitle: '一盘鲜果，几种口感',
    description: '拿一份清脆的，再挑一份多汁的。整果可以分着吃，洗净切丁就成了一碗酸奶果盘。',
    productIds: ['jingtai-apple', 'pear', 'bailan-melon', 'huaniu-apple', 'dunhuang-apricot', 'seedless-grape'],
    image: 'assets/jingtai-apple.webp'
  },
  {
    id: 'home-kitchen',
    title: '家常厨房的好搭档',
    subtitle: '蒸煮、清炒，换着做',
    description: '土豆切薄片配洋葱炒，切大块则能和玉米一起炖。先想好今晚的菜单，再按人数挑选份量。',
    productIds: ['potato', 'corn', 'onion', 'lanzhou-lily'],
    image: 'assets/potato.webp'
  },
  {
    id: 'gift-share',
    title: '少量尝鲜，一起分享',
    subtitle: '从喜欢的口味开始选',
    description: '选一份鲜果，再搭一小袋干果。记得先问问家人的口味和过敏情况，再决定怎么组合。',
    productIds: ['jingtai-apple', 'pear', 'goji', 'jingtai-jujube', 'longnan-walnut', 'turpan-raisin'],
    image: 'assets/goji.webp'
  },
  {
    id: 'breakfast-grains',
    title: '早起煮一锅杂粮粥',
    subtitle: '从一把米开始',
    description: '小米熬粥，荞麦和青稞配白米煮饭。想加一点红芸豆，记得先充分浸泡，换水大火煮沸并彻底煮熟。',
    productIds: ['millet', 'buckwheat', 'highland-barley', 'kidney-bean', 'jingtai-jujube'],
    image: 'assets/millet.webp'
  },
  {
    id: 'western-seasoning',
    title: '调一碗西北风味',
    subtitle: '麻、辣、香，各有分寸',
    description: '椒香和辣味从少量试起，清淡的凉拌菜则可以淋些橄榄油。按下厨频率挑小袋或家用装。',
    productIds: ['gangu-chili', 'longnan-pepper', 'olive-oil'],
    image: 'assets/gangu-chili.webp'
  },
  {
    id: 'tea-snacks',
    title: '午后留一刻给茶点',
    subtitle: '一口酥香，一口酸甜',
    description: '杏干适合配清茶，百合酥可以分着吃。想尝冷藏甜醅子，先留意包装上的麦类原料与酒精提示。',
    productIds: ['lily-pastry', 'dried-apricot', 'tianpeizi'],
    image: 'assets/lily-pastry.webp'
  }
];

const guidesById = new Map(SPECIALTY_GUIDES.map(guide => [guide.id, guide]));

export function guideForProduct(product) {
  if (!isProductAvailable(product) || !matchesRegionalProduct(product)) return null;
  return guidesById.get(product.id) ?? null;
}

// Derive each shelf from the supplied public rows, including its cover. Never
// turn a missing, renamed or hidden template into a product link.
export function collectionsForProducts(products) {
  const visible = new Map(products.filter(guideForProduct).map(product => [product.id, product]));
  return COLLECTIONS.flatMap(collection => {
    const productIds = collection.productIds.filter(id => visible.has(id));
    if (!productIds.length) return [];
    const coverId = productIds.find(id => `assets/${id}.webp` === collection.image) ?? productIds[0];
    return [{ ...collection, productIds, coverId, image: visible.get(coverId).image }];
  });
}
