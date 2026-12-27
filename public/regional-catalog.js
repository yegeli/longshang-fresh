// Shared templates for the local demo and an administrator's explicit server
// import. A cloud storefront always reads its products and stock from the API.
import { BASE_CATALOG, normalizeCatalogProduct } from './model.js';

export const CATEGORY_NAMES = Object.freeze({
  fruit: '时令鲜果',
  dried: '干果坚果',
  vegetable: '田间鲜蔬',
  grain: '五谷杂粮',
  pantry: '厨房调味',
  snack: '风味小食'
});

function pack(label, weight, price, hint) {
  return { label, weight, price, hint };
}

function specialty({ place, form, packaging, steps, small, family, ...details }) {
  const origin = place + '（模拟）';
  return normalizeCatalogProduct({
    ...details,
    origin,
    status: 'published',
    image: `assets/${details.id}.webp`,
    facts: [
      ['商品形态', form],
      ['产地', origin],
      ['规格', [small.weight, family.weight].join(' / ')],
      ['包装', packaging]
    ],
    harvestSteps: steps.map(([title, text]) => ({ title, text })),
    variants: [{ id: 'small', ...small }, { id: 'family', ...family }],
    video: '',
    videoTitle: '商品记录 · 待补充',
    videoNote: '下列步骤为模拟介绍，暂无对应批次实拍。'
  });
}

export const REGIONAL_CATALOG = Object.freeze([
  ...BASE_CATALOG.map(item => normalizeCatalogProduct({ ...item, image: `assets/${item.id}.webp` })),
  specialty({
    id: 'bailan-melon', category: 'fruit', name: '兰州白兰瓜', place: '甘肃 · 兰州',
    subtitle: '切开一只白皮甜瓜，瓜香先到',
    tags: ['白皮甜瓜', '清甜多汁', '餐后果盘'],
    summary: '圆润的白兰瓜，浅色果皮裹着厚实瓜肉。切成月牙片直接吃，或挖成小球配酸奶。单瓜装适合一桌人分食，双瓜装可以分两次开瓜。',
    storage: '整瓜放在阴凉通风处，切前洗净瓜皮。切开后盖好冷藏，尽快吃完。',
    sizeNote: '按个数装箱，单瓜约 1.3–1.8kg，重量含皮和籽。',
    form: '整只鲜瓜，浅色瓜皮', packaging: '单瓜网套与瓦楞隔板',
    steps: [
      ['剪藤留柄', '按果皮颜色与成熟情况分批剪下，保留短果柄。'],
      ['逐瓜检查', '查看瓜脐和接地面，挑出裂瓜、碰伤瓜并按重量分组。'],
      ['隔开固定', '套网后在瓜与箱壁之间填好缓冲层，双瓜中间加隔板。']
    ],
    small: pack('单瓜装', '1 个 · 约 1.5kg', 2990, '一只切开，够拼一份餐后果盘'),
    family: pack('双瓜装', '2 个 · 约 3kg', 5290, '两次果盘，或和朋友各分一只')
  }),
  specialty({
    id: 'huaniu-apple', category: 'fruit', name: '天水花牛苹果', place: '甘肃 · 天水',
    subtitle: '深红果皮下，藏着细密果肉',
    tags: ['花牛苹果', '果香浓郁', '鲜食烘烤'],
    summary: '花牛苹果果形偏高，萼端有起伏。和脆口的红富士放在一起，能尝出果肉质地的区别。切块焖软做果酱，也适合铺在烤面包上。',
    storage: '单层轻放，远离热源。暂时吃不完的分袋冷藏，食用前再清洗。',
    sizeNote: '按净重配箱，果径约 75–85mm，颗数随大小变化。',
    form: '深红色整果，果肉细密', packaging: '单果套网，纸浆果托分层',
    steps: [
      ['分批采摘', '按成熟度分批摘取，放入带软垫的采果筐。'],
      ['按果径分级', '检查果肩与萼端，剔除破皮果后量果径。'],
      ['分层称装', '套好保护网后排入果托，核对整箱净重。']
    ],
    small: pack('小箱装', '净重 2kg', 3690, '和红富士拼一盘，比较口感'),
    family: pack('家庭装', '净重 4kg', 6390, '留几颗切块做烤苹果')
  }),
  specialty({
    id: 'dunhuang-apricot', category: 'fruit', name: '敦煌鲜杏', place: '甘肃 · 敦煌',
    subtitle: '一口杏黄，酸甜带着果香',
    tags: ['黄杏', '软熟多汁', '当季鲜食'],
    summary: '轻轻掰开金黄色的鲜杏，取出果核，果肉可以直接鲜食，也可以拌进原味酸奶。鲜杏容易压伤，按短期食用量选小盒更方便。',
    storage: '到手检查果皮，熟果单层冷藏。洗净去核后食用果肉，不要食用杏核里的果仁。',
    sizeNote: '带核称重，成熟度有差异，按净重配盒。',
    form: '带核黄杏，整果鲜食', packaging: '浅盘分格，小盒叠放',
    steps: [
      ['看色采果', '选择适合装运的成熟度，轻托采下，避免捏压果肉。'],
      ['浅盘分选', '按软硬程度分开，剔除渗汁和明显碰伤的杏。'],
      ['分盒缓冲', '按净重分入浅盘，盒与盒之间留出缓冲空间。']
    ],
    small: pack('鲜尝盒', '净重 500g', 1990, '先尝一盒，优先吃软熟果'),
    family: pack('分享装', '500g × 2 盒', 3590, '一盒鲜食，一盒做杏酱')
  }),
  specialty({
    id: 'seedless-grape', category: 'fruit', name: '吐鲁番无核白葡萄', place: '新疆 · 吐鲁番',
    subtitle: '成串的绿葡萄，颗颗清甜',
    tags: ['无核白', '鲜葡萄', '果盘搭配'],
    summary: '浅绿色的小粒葡萄，成串装盒。洗净后剪成小串端上桌，也可以剥下几粒，和甜瓜、鲜梨搭配一份清爽果盘。',
    storage: '保留果梗，冷藏防挤压。吃多少洗多少，先挑出有裂口或破损的果粒。',
    sizeNote: '连梗称重，果串数不固定。无核白是品种名，偶有小籽痕。',
    form: '带梗鲜果，小粒浅绿色', packaging: '透气果盒与吸水垫',
    steps: [
      ['整穗剪取', '托住葡萄穗剪下果梗，轻放在浅筐中。'],
      ['修整果穗', '检查果梗与果粒，剪去破裂、渗汁的部分。'],
      ['分盒降温', '果穗不叠压，装入透气盒后衔接冷藏运输。']
    ],
    small: pack('小果盒', '净重 500g', 2290, '适合随餐分着吃'),
    family: pack('双盒装', '500g × 2 盒', 4090, '两盒独立收纳，减少反复取放')
  }),
  specialty({
    id: 'jingtai-jujube', category: 'dried', name: '景泰红枣', place: '甘肃 · 景泰',
    subtitle: '掰开一颗干枣，给小米粥添甜',
    tags: ['带核干枣', '干果', '煮粥煲汤'],
    summary: '带核整颗干红枣，枣皮自然起皱，枣肉有嚼劲。洗净剪开去核，搭配黄小米熬粥，也能和梨块一起炖甜汤。',
    storage: '放在阴凉干燥处，开袋后重新封紧。食用前洗净并去核，发现霉变请丢弃。',
    sizeNote: '带核称重，按袋计量，颗数随枣果大小变化。',
    form: '带核整枣，干制', packaging: '可封口防潮袋',
    steps: [
      ['挑选枣果', '采下成熟枣果，分出有裂口、虫伤的果实。'],
      ['摊放干制', '将枣果分批干制，翻检表面与皱褶。'],
      ['分袋封装', '按大小整理，去除残梗后称重，检查封口。']
    ],
    small: pack('尝鲜袋', '净含量 250g', 1590, '剪几颗，配一小锅粥'),
    family: pack('家用袋', '净含量 500g', 2790, '常煮甜汤，选大袋更方便')
  }),
  specialty({
    id: 'longnan-walnut', category: 'dried', name: '陇南核桃', place: '甘肃 · 陇南',
    subtitle: '现敲现剥，果仁香脆',
    tags: ['带壳核桃', '坚果', '早餐烘焙'],
    summary: '保留硬壳的整颗核桃，剥出果仁，再掰成小块。原味果仁配果盘，烤香后切碎拌进燕麦。按带壳重量选购，果仁占比会有差异。',
    storage: '带壳干燥避光存放，开壳后尽快食用。挑净碎壳，霉变或有油耗味的果仁不要食用。',
    sizeNote: '重量包含硬壳，需自行开壳。含核桃，选购前留意过敏原。',
    form: '带壳干核桃', packaging: '整果袋装，外加纸盒防压',
    steps: [
      ['脱青皮', '采收后去掉外层青皮，保留木质硬壳。'],
      ['干燥分选', '干燥后检查壳面与合缝，分拣出破裂、空瘪果。'],
      ['装袋护壳', '按带壳净重封袋，放入纸盒减少磕碰。']
    ],
    small: pack('小袋装', '带壳 500g', 2390, '间或开几颗搭配早餐'),
    family: pack('双袋装', '带壳 500g × 2 袋', 4190, '分袋取用，烘焙和零食都能搭')
  }),
  specialty({
    id: 'turpan-raisin', category: 'dried', name: '吐鲁番葡萄干', place: '新疆 · 吐鲁番',
    subtitle: '果香浓缩在一把软韧的绿葡干里',
    tags: ['绿葡萄干', '果干', '酸奶搭配'],
    summary: '小粒葡萄干带着浓郁果甜。铺在原味酸奶上，或把它切碎和核桃仁一起揉入面团，每一口都能尝到果香。',
    storage: '放在阴凉干燥处，取用后及时封口。食用及清洗方式按实际包装说明执行。',
    sizeNote: '干制后称重，果粒颜色深浅与大小会有差异。',
    form: '整粒绿葡萄干', packaging: '防潮自封袋',
    steps: [
      ['整理果穗', '选取成熟葡萄，去除破损果粒及杂物。'],
      ['晾制脱水', '分串悬挂晾制，干燥后脱梗、筛分。'],
      ['过筛称重', '检查碎梗和结块情况，按净含量分袋密封。']
    ],
    small: pack('轻享袋', '净含量 200g', 1690, '一小把就能为原味酸奶添甜'),
    family: pack('分享袋', '净含量 500g', 3490, '适合做面包或搭配多份早餐')
  }),
  specialty({
    id: 'lanzhou-lily', category: 'vegetable', name: '兰州鲜百合', place: '甘肃 · 兰州',
    subtitle: '一瓣瓣剥开，清炒爽脆，蒸熟粉糯',
    tags: ['食用百合', '鲜百合', '家常小炒'],
    summary: '食用百合的鲜鳞茎，鳞片肥厚、层层包合。轻轻掰开，洗净后和西芹同炒，或搭配南瓜蒸到软糯。',
    storage: '收到后及时冷藏，避免挤压和长时间见光。烹调前去掉根盘与损伤部分，掰片洗净、做熟食用。',
    sizeNote: '按整球净重计量，剥去根盘和外层后可食重量会减少。',
    form: '食用百合鲜鳞茎', packaging: '小盒分装，外箱防压保温',
    steps: [
      ['起挖整球', '从鳞茎侧面松土起挖，尽量保留完整鳞片。'],
      ['整理外层', '清理根须和浮土，检查外层鳞片及根盘。'],
      ['分装冷藏', '按大小配盒，减少暴露和挤压，衔接冷藏配送。']
    ],
    small: pack('一餐盒', '净重 250g', 2290, '搭一把西芹就能炒一盘'),
    family: pack('双盒装', '250g × 2 盒', 3990, '一盒清炒，一盒配南瓜蒸')
  }),
  specialty({
    id: 'buckwheat', category: 'grain', name: '定边荞麦米', place: '陕西 · 定边',
    subtitle: '小小三角米，给白饭添点谷香',
    tags: ['脱壳荞麦', '杂粮饭', '谷物'],
    summary: '脱去外壳的荞麦米保留颗粒形态，煮熟后有淡淡的谷香和嚼劲。初次尝试可以少量混入大米，逐渐找到喜欢的比例。',
    storage: '密封放在阴凉干燥处，避免潮湿生虫。淘洗后按包装建议加水，充分煮熟再吃。',
    sizeNote: '按脱壳后的干粮净重计量，米粒饱满程度会影响吸水量。',
    form: '脱壳荞麦米，生粮', packaging: '密封米袋',
    steps: [
      ['收割脱粒', '分批收割荞麦，脱粒后清理秸秆与杂质。'],
      ['脱壳筛选', '按粒径分级脱壳，筛去残壳和碎粒。'],
      ['称量封口', '核对米粒干燥情况，称量装袋并检查封口。']
    ],
    small: pack('试煮装', '净含量 500g', 1290, '少量掺进白米饭，试试谷物口感'),
    family: pack('常备装', '净含量 1kg', 2190, '常做杂粮饭或杂粮粥')
  }),
  specialty({
    id: 'millet', category: 'grain', name: '会宁黄小米', place: '甘肃 · 会宁',
    subtitle: '熬一锅金黄小米粥，暖暖开饭',
    tags: ['黄小米', '五谷杂粮', '早餐粥'],
    summary: '细小的黄米粒，熬煮后米香渐浓。早餐来碗原味小米粥，搭配几片去核红枣，或放入南瓜块煮得稠一些。',
    storage: '置于干燥避光处，开袋后密封。用干燥量杯取米，淘洗后加水煮熟。',
    sizeNote: '按干米净重称量，成粥量随加水量和熬煮时间变化。',
    form: '谷子去壳后的小米，生粮', packaging: '防潮密封米袋',
    steps: [
      ['谷穗脱粒', '谷穗成熟后收割脱粒，去掉秸秆与轻杂。'],
      ['脱壳清选', '谷粒干燥后碾去外壳，筛出碎粒与残糠。'],
      ['分袋装箱', '称好净含量，封袋后标明规格与批次。']
    ],
    small: pack('尝鲜袋', '净含量 500g', 1090, '偶尔换一锅早餐粥'),
    family: pack('双袋装', '500g × 2 袋', 1890, '分袋存放，开一袋吃一袋')
  }),
  specialty({
    id: 'highland-barley', category: 'grain', name: '海东青稞米', place: '青海 · 海东',
    subtitle: '圆实的青稞米，越嚼越有麦香',
    tags: ['青稞', '麦香', '杂粮饭'],
    summary: '保留颗粒的青稞米，煮熟后口感略有弹性。少量混入米饭，或单独煮熟拌玉米粒和时蔬，换一种吃主食的方式。',
    storage: '避光密封，远离潮气。按包装说明淘洗、浸泡并煮熟，留意麦类过敏原信息。',
    sizeNote: '干粮称重，谷粒粗细和加工度会影响浸泡与烹煮时间。',
    form: '青稞米粒，生粮', packaging: '密封小袋，双袋另加纸盒',
    steps: [
      ['收获干燥', '收割成熟青稞，脱粒后及时干燥。'],
      ['清理谷粒', '风选去杂，轻碾后按粒径筛分。'],
      ['称装检查', '称量装袋，复查净含量和封边完整度。']
    ],
    small: pack('小袋装', '净含量 400g', 1490, '先和白米少量搭配'),
    family: pack('双袋装', '400g × 2 袋', 2690, '煮饭、做谷物碗都能用')
  }),
  // Dried beans must be soaked and thoroughly boiled before use.
  // https://www.cfs.gov.hk/tc_chi/multimedia/multimedia_pub/multimedia_pub_fsf_139_04.html
  specialty({
    id: 'kidney-bean', category: 'grain', name: '定边红芸豆', place: '陕西 · 定边',
    subtitle: '红腰豆煮透后，豆心绵软',
    tags: ['干红腰豆', '杂豆', '需彻底煮熟'],
    summary: '肾形干红芸豆，煮透后豆肉细绵，适合拌入杂粮饭或搭配番茄炖煮。这里展示的是干生豆，配菜前需要单独处理熟透。',
    storage: '干豆密封防潮。用清水充分浸泡，倒掉泡豆水，换水大火煮沸并彻底煮熟。不可生食或只用低温慢煮锅烹调。',
    sizeNote: '按浸泡前的干豆净重计量，吸水后体积会增大。',
    form: '干制红芸豆，非即食', packaging: '干豆密封袋',
    steps: [
      ['采荚脱粒', '豆荚成熟干燥后收获，脱粒并清理荚壳。'],
      ['过筛挑豆', '按粒径筛选，去除虫蛀豆、碎豆与杂质。'],
      ['分袋标注', '核对重量并密封，标注干豆需充分加热的食用提示。']
    ],
    small: pack('试煮装', '净含量 250g', 990, '小份分次浸泡，煮透后配菜'),
    family: pack('常备装', '净含量 500g', 1690, '煮熟拌饭或做一锅豆汤')
  }),
  specialty({
    id: 'longnan-pepper', category: 'pantry', name: '陇南花椒', place: '甘肃 · 陇南',
    subtitle: '几粒红花椒，炒出一锅椒香',
    tags: ['红花椒', '整粒香料', '麻香'],
    summary: '干制红花椒，果皮裂开，带着清亮的麻香。整粒下锅炝香，或者焙香后现磨，撒在烤土豆上。味道浓淡从少量试起。',
    storage: '密封避光，远离灶台的热气与水汽。取用后及时封袋，整粒与现磨粉分开存放。',
    sizeNote: '按干花椒净含量分袋，麻度与香气因批次而异。',
    form: '整粒干花椒，以果皮为主', packaging: '避光防潮袋',
    steps: [
      ['剪取椒穗', '果皮转红后剪下椒穗，轻放避免挤压。'],
      ['干燥去梗', '摊开干制，待果皮开裂后去掉粗梗和大部分黑籽。'],
      ['分装留香', '筛分碎屑后称量，分装入避光袋并密封。']
    ],
    small: pack('小袋装', '净含量 50g', 1390, '偶尔做麻香菜，少量常换'),
    family: pack('双袋装', '50g × 2 袋', 2390, '一袋用整粒，一袋留待现磨')
  }),
  specialty({
    id: 'gangu-chili', category: 'pantry', name: '甘谷辣椒面', place: '甘肃 · 天水 · 甘谷',
    subtitle: '一勺红亮椒香，拌面蘸馍都合拍',
    tags: ['干辣椒', '辣椒粉', '西北拌面'],
    summary: '红辣椒干制后磨成带细碎椒片的辣椒面。可加在炒土豆丝里，也能和花椒一起做麻辣调味。辣度因原料和研磨方式而异，第一次少放。',
    storage: '放在干燥避光处，用干勺取用，封紧袋口。烹调时避免扬起粉末。',
    sizeNote: '按干粉净含量分装，示意图的红色深浅和颗粒大小仅供参考。',
    form: '干磨辣椒面，非成品辣椒油', packaging: '可重复封口的调味袋',
    steps: [
      ['采摘红椒', '采下成熟红椒，去除椒柄并挑出受损果。'],
      ['干制研磨', '分批干制后磨碎，按所需粗细过筛。'],
      ['密封防潮', '核对粉粒与净含量，装袋后压紧封口。']
    ],
    small: pack('入门袋', '净含量 100g', 1090, '偶尔炒菜、拌面，从小袋试辣度'),
    family: pack('家用袋', '净含量 250g', 2190, '常做西北风味面食')
  }),
  specialty({
    id: 'olive-oil', category: 'pantry', name: '陇南橄榄油', place: '甘肃 · 陇南',
    subtitle: '一点橄榄果香，拌进清爽时蔬',
    tags: ['油橄榄', '瓶装食用油', '凉拌蘸食'],
    summary: '以油橄榄果实制成的食用油，少量淋在熟蔬菜上，或搭配醋汁拌谷物碗。示例没有标注酸度或质量等级，选购时请核对实物标签和适用烹调方式。',
    storage: '远离阳光和灶台热源，使用后拧紧瓶盖。开封日期与建议使用期限按实际标签核对。',
    sizeNote: '按体积计量，单位为毫升。瓶重和外包装不计入净含量。',
    form: '瓶装橄榄油', packaging: '避光瓶与独立防震内托',
    steps: [
      ['分批采果', '按成熟情况采下油橄榄，去除枝叶后及时转运。'],
      ['加工取油', '果实清理后破碎、搅拌并分离油液。'],
      ['避光灌装', '按容量灌入避光瓶，检查瓶盖，再放入防震内托。']
    ],
    small: pack('小瓶装', '净含量 250mL', 4990, '偶尔拌沙拉，先选小容量'),
    family: pack('家用装', '净含量 500mL', 8790, '日常拌蔬菜或谷物碗')
  }),
  specialty({
    id: 'dried-apricot', category: 'snack', name: '敦煌杏干', place: '甘肃 · 敦煌',
    subtitle: '去核半片杏，果肉柔韧，酸甜醒口',
    tags: ['杏肉干', '去核果干', '茶点'],
    summary: '杏肉剖半去核后干制，果香更浓，口感比鲜杏有嚼劲。切成小丁拌酸奶、配核桃仁，或直接取几片佐茶。',
    storage: '密封放在阴凉干燥处，开袋后及时封口。食用前留意可能残留的碎核，保质期按包装标注核对。',
    sizeNote: '按干制后的净含量计量，糖和其他配料以实际标签为准。',
    form: '去核杏干，半片果肉', packaging: '密封果干袋',
    steps: [
      ['挑杏去核', '选取成熟杏果，清洗后沿果缝剖开，取出果核。'],
      ['摊开干制', '将杏片摊开干燥，分批检查软硬与色泽。'],
      ['复查封袋', '去除碎核和破损果片，按净含量称重封袋。']
    ],
    small: pack('随手袋', '净含量 150g', 1690, '酸甜解馋，搭配午后茶'),
    family: pack('双袋装', '150g × 2 袋', 2990, '一袋佐茶，一袋烘焙')
  }),
  specialty({
    id: 'tianpeizi', category: 'snack', name: '兰州甜醅子', place: '甘肃 · 兰州',
    subtitle: '一杯莜麦甜醅，连汤带粒慢慢嚼',
    tags: ['甜胚子', '莜麦发酵', '冷藏小吃'],
    summary: '以莜麦为原料的发酵小吃，谷粒软韧，汤汁微甜。示例为冷藏杯装成品。发酵食品可能含酒精，需要避免酒精时请勿选用。',
    storage: '按包装要求全程冷藏，开封后及时食用。收货时核对冷藏状态、密封和保质期。',
    sizeNote: '按每杯谷粒和汤汁总净重计量。含麦类原料，留意过敏原和酒精提示。',
    form: '莜麦甜醅，冷藏杯装', packaging: '封膜小杯与保温外箱',
    steps: [
      ['挑选莜麦', '清理杂质并检查颗粒状态，准备加工原料。'],
      ['蒸煮发酵', '莜麦蒸熟后按生产工艺发酵，核对批次记录。'],
      ['冷藏分装', '谷粒与汤汁按份装杯封膜，检查密封后冷藏配送。']
    ],
    small: pack('双杯装', '180g × 2 杯', 1590, '先尝原味，再试搭配鲜果'),
    family: pack('分享装', '180g × 4 杯', 2790, '独立小杯，按冷藏空间选购')
  }),
  specialty({
    id: 'lily-pastry', category: 'snack', name: '兰州百合酥', place: '甘肃 · 兰州',
    subtitle: '掰开层层酥皮，藏着细腻百合馅',
    tags: ['百合馅', '中式糕点', '下午茶'],
    summary: '小巧的圆酥点，酥皮包着百合馅。掰开一块，搭配清茶或切片鲜梨。此处展示独立包装的模拟糕点，配方、糖量和过敏原请以实际标签为准。',
    storage: '按标签要求保存，避免挤压和受潮，拆开单包后尽快食用。含小麦的糕点请留意过敏原。',
    sizeNote: '按枚分装，每枚约 35g，净含量不含托盒和外包装。',
    form: '百合馅酥皮糕点', packaging: '单枚封袋，外盒加托',
    steps: [
      ['备馅制皮', '备好食用百合馅，分份整理面团和酥皮。'],
      ['包馅烘烤', '酥皮包入馅料，压形后烘烤，检查熟制与外观。'],
      ['冷却装盒', '充分冷却后独立封装，放入托盒减少挤碎。']
    ],
    small: pack('茶点盒', '35g × 4 枚', 1990, '适合两人下午茶'),
    family: pack('分享盒', '35g × 8 枚', 3590, '独立小包，和家人分着吃')
  })
]);

export const LOCAL_CATALOG = REGIONAL_CATALOG;
export const PRODUCT_IMAGE_ASSETS = Object.freeze([
  ...BASE_CATALOG.map(item => item.image),
  'assets/orchard.jpg', 'assets/apple-orchard.jpg', 'assets/apples-hero.jpg',
  ...REGIONAL_CATALOG.map(item => item.image)
]);

const templates = new Map(REGIONAL_CATALOG.map(item => [item.id, item]));
const originalImages = new Map(BASE_CATALOG.map(item => [item.id, item.image]));

// A merchant may have reused a template ID for an entirely different product.
// Neither prices, stock nor pack sizes are part of this editorial match.
export function matchesRegionalProduct(product) {
  const template = templates.get(product?.id);
  return !!template && product.category === template.category && product.name === template.name;
}

// Only upgrade a known legacy illustration for display. Leave managed media,
// manual replacements and order snapshots intact, including on the next save.
export function displayProductImage(product) {
  if (product?.image && !product.imageMediaId && product.image === originalImages.get(product.id)
    && matchesRegionalProduct(product)) return templates.get(product.id).image;
  return product?.image;
}
