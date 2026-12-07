import { evaluateModulatorsAt } from './modulators';
import { clamp, computeEffectiveSleepQuality } from './physiology';
import { computeCaffeineCutoffHour } from './simulator';
import type { ChronotypeParams, EnergyModulatorEvent } from './types';

export type CampusDrinkCategory = 'milk_tea' | 'coffee' | 'energy' | 'tea';

export type DeepSleepRiskTier = 'low' | 'moderate' | 'high' | 'critical';

export interface CampusDrinkItem {
  id: string;
  brand: string;
  name: string;
  sizeLabel: string;
  category: CampusDrinkCategory;
  mg: number;
  lTheanineNote: string;
  riskTier: DeepSleepRiskTier;
  typicalTags: string[];
  mappedCoffeeType: 'tea' | 'latte' | 'americano' | 'espresso';
}

export interface DrinkSleepRiskAssessment {
  residualMgAtBed: number;
  deepSleepLossPct: number;
  isLate: boolean;
  safeCutoffHour: number;
  riskLevel: DeepSleepRiskTier;
  advice: string;
  saferAlternative: CampusDrinkItem;
}

function formatClock24(hour: number): string {
  const norm = ((hour % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.round((norm - hh) * 60) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * 中国高校高频茶饮 / 咖啡 / 能量饮料咖啡因数据库（28 款真实校园常见单品）
 */
export const CAMPUS_DRINKS_DB: readonly CampusDrinkItem[] = [
  // === 霸王茶姬 ===
  {
    id: 'chagee-boya-m',
    brand: '霸王茶姬',
    name: '伯牙绝弦',
    sizeLabel: '中杯 470ml',
    category: 'milk_tea',
    mg: 105,
    lTheanineNote: '茉莉雪芽原叶茶底，含茶氨酸缓释，约等价 1.3 份浓缩，极易忽略隐形失眠风险',
    riskTier: 'high',
    typicalTags: ['隐形咖啡因刺客', '原叶鲜奶茶', '晚间高危'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'chagee-boya-l',
    brand: '霸王茶姬',
    name: '伯牙绝弦',
    sizeLabel: '大杯 650ml',
    category: 'milk_tea',
    mg: 135,
    lTheanineNote: '大杯浓缩茶汤+茶多酚延缓体感冲击，但睡前 7h 内饮用仍会显著侵蚀慢波深睡',
    riskTier: 'critical',
    typicalTags: ['隐形咖啡因刺客', '大杯高因', '失眠重灾区'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'chagee-wanli-l',
    brand: '霸王茶姬',
    name: '万里木兰',
    sizeLabel: '大杯 650ml',
    category: 'milk_tea',
    mg: 148,
    lTheanineNote: '红茶底咖啡因释放偏快，148mg 接近常规美式 1.2 倍，慢代谢者下午 15:00 后慎喝',
    riskTier: 'critical',
    typicalTags: ['红茶高因', '隐形刺客', '睡前禁用'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'chagee-guifu-l',
    brand: '霸王茶姬',
    name: '桂馥兰香',
    sizeLabel: '大杯 650ml',
    category: 'milk_tea',
    mg: 125,
    lTheanineNote: '乌龙茶底兼具茶氨酸平缓吸收，适合午后 14:30 前温和提神',
    riskTier: 'high',
    typicalTags: ['乌龙茶底', '平缓吸收', '注意截止线'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'chagee-huatian-m',
    brand: '霸王茶姬',
    name: '花田乌龙',
    sizeLabel: '中杯 470ml',
    category: 'milk_tea',
    mg: 92,
    lTheanineNote: '白桃乌龙茶汤，茶多酚缓释减少心悸感，但半衰期仍按 CYP1A2 代谢',
    riskTier: 'moderate',
    typicalTags: ['乌龙轻乳', '午后提神'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'chagee-xunxiang-l',
    brand: '霸王茶姬',
    name: '寻香山茶',
    sizeLabel: '大杯 650ml',
    category: 'milk_tea',
    mg: 118,
    lTheanineNote: '高山乌龙茶底，单杯接近中杯冰美式剂量，傍晚饮用易致入睡延迟',
    riskTier: 'high',
    typicalTags: ['乌龙茶底', '晚间谨慎'],
    mappedCoffeeType: 'tea',
  },

  // === 瑞幸咖啡 ===
  {
    id: 'luckin-iced-americano',
    brand: '瑞幸咖啡',
    name: '标准冰美式',
    sizeLabel: '大杯 480ml',
    category: 'coffee',
    mg: 120,
    lTheanineNote: '双份意式浓缩直冲吸收，30 分钟血浆达峰，无茶氨酸缓冲，快起效也快跌落',
    riskTier: 'high',
    typicalTags: ['早八续命', '快速达峰', '标准剂量'],
    mappedCoffeeType: 'americano',
  },
  {
    id: 'luckin-mega-americano',
    brand: '瑞幸咖啡',
    name: '超大杯冰美式',
    sizeLabel: '超大杯 680ml',
    category: 'coffee',
    mg: 185,
    lTheanineNote: '三份浓缩级高剂量冲击，慢代谢型（t½≥7h）若 13:30 后饮用，睡前仍残留 >55mg',
    riskTier: 'critical',
    typicalTags: ['高剂量', '硬核提神', '严守截止线'],
    mappedCoffeeType: 'espresso',
  },
  {
    id: 'luckin-coconut-latte',
    brand: '瑞幸咖啡',
    name: '生椰拿铁',
    sizeLabel: '大杯 480ml',
    category: 'coffee',
    mg: 95,
    lTheanineNote: '厚椰乳略微平缓胃排空吸收，95mg 属中等温和负荷，适合早八或午后安全线前',
    riskTier: 'moderate',
    typicalTags: ['校园爆款', '温和提神', '乳脂缓释'],
    mappedCoffeeType: 'latte',
  },
  {
    id: 'luckin-orange-c',
    brand: '瑞幸咖啡',
    name: '橙C美式',
    sizeLabel: '大杯 480ml',
    category: 'coffee',
    mg: 115,
    lTheanineNote: '果汁酸甜口感容易连喝见底，实际与经典冰美式同等咖啡因负荷',
    riskTier: 'high',
    typicalTags: ['果咖易超量', '快速起效'],
    mappedCoffeeType: 'americano',
  },
  {
    id: 'luckin-velvet-latte',
    brand: '瑞幸咖啡',
    name: '丝绒拿铁',
    sizeLabel: '大杯 480ml',
    category: 'coffee',
    mg: 85,
    lTheanineNote: '牛乳蛋白减缓峰值斜率，适合对纯黑咖心悸敏感的人群',
    riskTier: 'moderate',
    typicalTags: ['奶咖低冲击', '早间友好'],
    mappedCoffeeType: 'latte',
  },
  {
    id: 'luckin-flat-white',
    brand: '瑞幸咖啡',
    name: '澳瑞白',
    sizeLabel: '大杯 420ml',
    category: 'coffee',
    mg: 140,
    lTheanineNote: '精萃浓缩双倍配比，体积小但浓度高，注意与全天其他饮品累加',
    riskTier: 'high',
    typicalTags: ['高浓精萃', '高脑力攻坚'],
    mappedCoffeeType: 'americano',
  },

  // === 库迪咖啡 ===
  {
    id: 'cotti-pampas-latte',
    brand: '库迪咖啡',
    name: '潘帕斯蓝生酪拿铁',
    sizeLabel: '大杯 480ml',
    category: 'coffee',
    mg: 90,
    lTheanineNote: '奶酪风味奶底吸收较平缓，中等咖啡因含量，注意加糖款可能叠加餐后血糖困倦',
    riskTier: 'moderate',
    typicalTags: ['高性价比', '中等负荷'],
    mappedCoffeeType: 'latte',
  },
  {
    id: 'cotti-grapefruit-americano',
    brand: '库迪咖啡',
    name: '柚见美式',
    sizeLabel: '大杯 480ml',
    category: 'coffee',
    mg: 115,
    lTheanineNote: '西柚汁微酸掩盖苦味，约 115mg 咖啡因，下午三点后饮用对夜猫也偏冒险',
    riskTier: 'high',
    typicalTags: ['果咖', '注意截断'],
    mappedCoffeeType: 'americano',
  },
  {
    id: 'cotti-cold-brew',
    brand: '库迪咖啡',
    name: '冰萃美式',
    sizeLabel: '大杯 480ml',
    category: 'coffee',
    mg: 130,
    lTheanineNote: '冷萃/冰萃溶出率较高，适合上午实验室或高数课前快速激活',
    riskTier: 'high',
    typicalTags: ['早间启动', '高溶出'],
    mappedCoffeeType: 'americano',
  },

  // === 喜茶 ===
  {
    id: 'heytea-matcha-latte',
    brand: '喜茶',
    name: '浓抹拿铁',
    sizeLabel: '标准杯 500ml',
    category: 'milk_tea',
    mg: 138,
    lTheanineNote: '重抹茶粉富含 L-茶氨酸与高剂量咖啡因，带来专注“稳态感”，但夜间极易隐性破防',
    riskTier: 'critical',
    typicalTags: ['抹茶高因', 'L-茶氨酸稳态', '晚间隐形炸弹'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'heytea-luyan-milk-tea',
    brand: '喜茶',
    name: '绿妍轻乳茶',
    sizeLabel: '标准杯 500ml',
    category: 'milk_tea',
    mg: 98,
    lTheanineNote: '绿妍清茶茶底约 98mg 咖啡因，茶氨酸可缓解焦躁感，建议 15:00 前饮用',
    riskTier: 'moderate',
    typicalTags: ['绿茶基底', '茶氨酸舒缓'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'heytea-grape-luyan',
    brand: '喜茶',
    name: '多肉葡萄·绿妍底',
    sizeLabel: '标准杯 500ml',
    category: 'milk_tea',
    mg: 62,
    lTheanineNote: '果茶占比高但仍含绿茶底，约 62mg 轻度提神，夜间 19:00 后仍建议换无茶底款',
    riskTier: 'moderate',
    typicalTags: ['轻咖啡因', '果茶'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'heytea-brown-sugar',
    brand: '喜茶',
    name: '烤黑糖波波牛乳茶',
    sizeLabel: '标准杯 500ml',
    category: 'milk_tea',
    mg: 75,
    lTheanineNote: '红茶+黑糖牛乳，高糖负荷可能在 1 小时后诱发微弱血糖困倦谷',
    riskTier: 'moderate',
    typicalTags: ['红茶底', '甜奶注意波动'],
    mappedCoffeeType: 'tea',
  },

  // === 茶百道 ===
  {
    id: 'chabaidao-jasmine-milk-green',
    brand: '茶百道',
    name: '茉莉奶绿',
    sizeLabel: '中杯 500ml',
    category: 'milk_tea',
    mg: 88,
    lTheanineNote: '典型高校外卖高频奶茶，约 1 杯拿铁级咖啡因却常被当作“睡前小甜水”误喝',
    riskTier: 'moderate',
    typicalTags: ['校园外卖高频', '易被忽视'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'chabaidao-taro-milk-tea',
    brand: '茶百道',
    name: '招牌芋泥奶茶',
    sizeLabel: '中杯 500ml',
    category: 'milk_tea',
    mg: 72,
    lTheanineNote: '乌龙茶底+绵密芋泥，72mg 轻中负荷，饱腹感可能放大餐后迷走神经困倦',
    riskTier: 'moderate',
    typicalTags: ['乌龙茶底', '轻负荷'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'chabaidao-mango-pomelo',
    brand: '茶百道',
    name: '杨枝甘露·去茶底/低因',
    sizeLabel: '中杯 500ml',
    category: 'milk_tea',
    mg: 15,
    lTheanineNote: '极低咖啡因水果甜饮，适合晚间解馋或超过个人截断线后的安全替代',
    riskTier: 'low',
    typicalTags: ['极低因安全', '夜间替代'],
    mappedCoffeeType: 'tea',
  },

  // === 校园平价茶饮与纯茶 ===
  {
    id: 'mixue-lemon-water',
    brand: '蜜雪冰城',
    name: '冰鲜柠檬水',
    sizeLabel: '大杯 700ml',
    category: 'tea',
    mg: 0,
    lTheanineNote: '0mg 零咖啡因！冰爽酸甜口感可提供微弱感官唤醒，且完全不侵蚀今晚任何深睡',
    riskTier: 'low',
    typicalTags: ['0mg零咖啡因', '晚间最优替代', '性价比之王'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'mixue-jasmine-tea',
    brand: '蜜雪冰城',
    name: '茉莉绿茶',
    sizeLabel: '大杯 700ml',
    category: 'tea',
    mg: 68,
    lTheanineNote: '清茶茶汤含茶氨酸与 ~68mg 咖啡因，温和稳定，性价比高',
    riskTier: 'moderate',
    typicalTags: ['纯茶底', '轻提神'],
    mappedCoffeeType: 'tea',
  },
  {
    id: 'oriental-leaf-oolong',
    brand: '东方树叶',
    name: '乌龙茶/茉莉花茶',
    sizeLabel: '瓶装 500ml',
    category: 'tea',
    mg: 95,
    lTheanineNote: '无糖原叶茶饮，茶氨酸缓解焦躁同时提供稳定 ~95mg 咖啡因，实验室常备',
    riskTier: 'moderate',
    typicalTags: ['无糖纯茶', '茶氨酸缓释', '自习室常备'],
    mappedCoffeeType: 'tea',
  },

  // === 能量饮料 ===
  {
    id: 'eastroc-super-drink',
    brand: '东鹏特饮',
    name: '东鹏特饮',
    sizeLabel: '大瓶 500ml',
    category: 'energy',
    mg: 160,
    lTheanineNote: '牛磺酸+烟酸+160mg 咖啡因强力掩盖腺苷信号，熬夜极易误判疲劳并诱发严重断电反跳',
    riskTier: 'critical',
    typicalTags: ['通宵高危', '掩盖疲劳', '严防反跳'],
    mappedCoffeeType: 'espresso',
  },
  {
    id: 'monster-energy-330',
    brand: '魔爪 Monster',
    name: '经典/白魔爪',
    sizeLabel: '罐装 330ml',
    category: 'energy',
    mg: 110,
    lTheanineNote: '110mg 咖啡因叠加 B 族维生素，夜间饮用对慢代谢者造成 >20% 深睡损失',
    riskTier: 'high',
    typicalTags: ['电竞/熬夜', '中高负荷'],
    mappedCoffeeType: 'americano',
  },
  {
    id: 'redbull-250',
    brand: '红牛',
    name: '维生素风味饮料',
    sizeLabel: '罐装 250ml',
    category: 'energy',
    mg: 50,
    lTheanineNote: '50mg 轻剂量，适合作为分次微剂量（Split Micro-dosing）止损补给，不易爆表',
    riskTier: 'low',
    typicalTags: ['微剂量可控', '分次补给'],
    mappedCoffeeType: 'tea',
  },

  // === 速溶 / 手冲黑咖 ===
  {
    id: 'nescafe-black-stick',
    brand: '速溶/手冲',
    name: '雀巢醇品黑咖',
    sizeLabel: '单条 1.8g',
    category: 'coffee',
    mg: 65,
    lTheanineNote: '宿舍低成本微剂量选项，65mg 易于切分控制，避免一次性过量',
    riskTier: 'low',
    typicalTags: ['宿舍常备', '可控小剂量'],
    mappedCoffeeType: 'latte',
  },
  {
    id: 'saturnbird-dark',
    brand: '速溶/手冲',
    name: '三顿半超即溶（深烘）',
    sizeLabel: '1 颗 3g',
    category: 'coffee',
    mg: 110,
    lTheanineNote: '冻干精品咖啡粉，溶出迅速，注意不要在下午截断线后盲冲 2 颗',
    riskTier: 'high',
    typicalTags: ['快捷冻干', '标准黑咖'],
    mappedCoffeeType: 'americano',
  },
  {
    id: 'pourover-single-origin',
    brand: '速溶/手冲',
    name: '手冲单品黑咖',
    sizeLabel: '标准杯 250ml',
    category: 'coffee',
    mg: 145,
    lTheanineNote: '浅中烘手冲实际咖啡因含量常高于意式拿铁，约 145mg，高浓度慎防夜间残余',
    riskTier: 'high',
    typicalTags: ['隐形高因黑咖', '高浓清醒'],
    mappedCoffeeType: 'americano',
  },
];

export function getCampusDrinkBrands(): string[] {
  const seen = new Set<string>();
  for (const d of CAMPUS_DRINKS_DB) {
    seen.add(d.brand);
  }
  return Array.from(seen);
}

export function searchCampusDrinks(
  query: string,
  brandFilter = '全部',
  categoryFilter: CampusDrinkCategory | 'all' = 'all'
): CampusDrinkItem[] {
  const q = query.trim().toLowerCase();
  return CAMPUS_DRINKS_DB.filter((item) => {
    if (brandFilter && brandFilter !== '全部' && item.brand !== brandFilter) {
      return false;
    }
    if (categoryFilter !== 'all' && item.category !== categoryFilter) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      item.brand,
      item.name,
      item.sizeLabel,
      item.lTheanineNote,
      ...item.typicalTags,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

function pickSaferAlternative(drink: CampusDrinkItem): CampusDrinkItem {
  if (drink.mg === 0) return drink;
  const zeroDrink = CAMPUS_DRINKS_DB.find((d) => d.id === 'mixue-lemon-water');
  if (drink.category === 'milk_tea' || drink.category === 'tea') {
    if (drink.mg > 80) {
      return (
        CAMPUS_DRINKS_DB.find((d) => d.id === 'chabaidao-mango-pomelo') ??
        zeroDrink ??
        CAMPUS_DRINKS_DB[0]
      );
    }
    return zeroDrink ?? CAMPUS_DRINKS_DB[0];
  }
  return zeroDrink ?? CAMPUS_DRINKS_DB[0];
}

/**
 * 结合个人 CYP1A2 半衰期、体重与预计入睡时刻，定量评估单杯饮品的夜间深睡侵蚀风险
 */
export function assessDrinkSleepRisk(
  drink: CampusDrinkItem,
  drinkHour: number,
  bedHour: number,
  params: ChronotypeParams
): DrinkSleepRiskAssessment {
  const safeCutoffHour = Number(computeCaffeineCutoffHour(params).toFixed(2));
  const saferAlternative = pickSaferAlternative(drink);

  if (drink.mg <= 0) {
    return {
      residualMgAtBed: 0,
      deepSleepLossPct: 0,
      isLate: false,
      safeCutoffHour,
      riskLevel: 'low',
      advice: `「${drink.brand} · ${drink.name}」不含咖啡因（0mg），全天任意时段饮用均不侵蚀深睡恢复。`,
      saferAlternative,
    };
  }

  const effectiveBedHour = bedHour <= drinkHour ? bedHour + 24 : bedHour;
  const testMods: EnergyModulatorEvent[] = [
    {
      id: `probe-${drink.id}`,
      kind: 'caffeine',
      time: drinkHour,
      mg: drink.mg,
      label: drink.name,
      caffeineType: drink.mappedCoffeeType === 'espresso' ? 'espresso' : 'americano',
    },
  ];

  const evalAtBed = evaluateModulatorsAt(effectiveBedHour, testMods, params);
  const vd = Math.max(25, 0.6 * params.weightKg);
  const residualMgAtBed = Number((evalAtBed.caffeineMgL * vd).toFixed(1));
  const cafSens = params.personalProfile?.caffeineSleepSensitivity ?? 1.0;

  const qBase = params.sleepQuality;
  const qWith = computeEffectiveSleepQuality(qBase, evalAtBed.caffeineMgL, 1.0, cafSens);
  const deepSleepLossPct = Number(
    clamp(((qBase - qWith) / Math.max(0.1, qBase)) * 100, 0, 60).toFixed(1)
  );

  const isLate = residualMgAtBed >= 32 || deepSleepLossPct >= 8.5 || drinkHour > safeCutoffHour + 0.25;

  let riskLevel: DeepSleepRiskTier = 'low';
  if (deepSleepLossPct >= 16 || residualMgAtBed >= 60) {
    riskLevel = 'critical';
  } else if (deepSleepLossPct >= 9 || residualMgAtBed >= 35) {
    riskLevel = 'high';
  } else if (deepSleepLossPct >= 4.5 || residualMgAtBed >= 18) {
    riskLevel = 'moderate';
  }

  const cutoffClock = formatClock24(safeCutoffHour);
  const drinkClock = formatClock24(drinkHour);
  const advice = isLate
    ? `⚠️ 警报：${drinkClock} 饮用「${drink.name}」(${drink.mg}mg) 到睡前仍将残留 ${residualMgAtBed}mg，按你的 t½=${params.halfLife.toFixed(1)}h 预计直接折损深睡 ${deepSleepLossPct}%（已越过个人安全线 ${cutoffClock}）。建议改换「${saferAlternative.brand} · ${saferAlternative.name} (${saferAlternative.mg}mg)」或改为 20m 小睡。`
    : `✅ 安全窗口内：${drinkClock} 饮用「${drink.name}」(${drink.mg}mg) 在睡前残留 ${residualMgAtBed}mg，深睡折损仅 ${deepSleepLossPct}%（处于安全线 ${cutoffClock} 内）。`;

  return {
    residualMgAtBed,
    deepSleepLossPct,
    isLate,
    safeCutoffHour,
    riskLevel,
    advice,
    saferAlternative,
  };
}
