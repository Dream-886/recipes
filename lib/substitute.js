// 食材替代建议：一个本地规则库，没有后端、没有模型。
//
// 原则只有一条：**不认识的不胡乱建议**。规则库里有就给出建议，没有就老实说查不到，
// 绝不做模糊猜测。所以别名写得具体（不写「糖」「酒」这种通用词），匹配也只走
// 精确匹配 + 受限的包含匹配，不上相似度。
//
// 一条规则 = 一条建议。同一个食材可以有多条规则（料酒能换黄酒，也能换米酒）。

/// kind：
///   direct —— 可直接按 ratio 替换；
///   adjust —— 需要额外动作或改用量，note 里说明；
///   omit   —— 可以不放，note 里说明影响。
export const SUBSTITUTE_RULES = [
  // ── 酒类 ─────────────────────────────────────────────
  {
    id: 'liaojiu-huangjiu',
    from: ['料酒', '烹饪酒', '绍酒'],
    to: '黄酒',
    ratio: '1:1',
    kind: 'direct',
    note: '黄酒自带一点甜味，代替料酒不用另外加糖。',
  },
  {
    id: 'liaojiu-mijiu',
    from: ['料酒', '烹饪酒', '绍酒'],
    to: '米酒',
    ratio: '1:1',
    kind: 'direct',
    note: '米酒甜度更高，用量比料酒少一点更合适。',
  },
  {
    id: 'liaojiu-baijiu',
    from: ['料酒', '烹饪酒', '绍酒'],
    to: '高度白酒',
    ratio: '减半',
    kind: 'adjust',
    note: '用高度白酒时用量减半，再补半勺糖，甜味能压住酒味。',
  },
  {
    id: 'huangjiu-mijiu',
    from: ['黄酒', '绍兴酒'],
    to: '米酒',
    ratio: '1:1',
    kind: 'direct',
    note: '米酒比黄酒甜，炒菜时味道更柔和。',
  },

  // ── 酱油类 ───────────────────────────────────────────
  {
    id: 'shengchou-jiangyou',
    from: ['生抽', '淡口酱油', '调味酱油'],
    to: '普通酱油',
    ratio: '1:1',
    kind: 'adjust',
    note: '酱油比生抽咸、也没有甜味，补半勺糖就能接近生抽。',
  },
  {
    id: 'shengchou-laochou',
    from: ['生抽', '淡口酱油', '调味酱油'],
    to: '老抽',
    ratio: '减半',
    kind: 'adjust',
    note: '老抽上色重，用量减半，再加一点糖和温水调开。',
  },
  {
    id: 'laochou-shengchou',
    from: ['老抽', '红酱油', '浓酱油'],
    to: '生抽',
    ratio: '1:1',
    kind: 'adjust',
    note: '用生抽代替老抽，再加半勺糖和一点老抽调色。',
  },
  {
    id: 'laochou-jiangyou',
    from: ['老抽', '红酱油', '浓酱油'],
    to: '普通酱油',
    ratio: '1:1',
    kind: 'adjust',
    note: '普通酱油颜色浅，着色不够时最后再滴一滴老抽。',
  },
  {
    id: 'jiangyou-shengchou',
    from: ['酱油', '普通酱油', '黄豆酱油'],
    to: '生抽',
    ratio: '1:1',
    kind: 'direct',
    note: '生抽就是咸鲜口味的酱油，直接换即可。',
  },
  {
    id: 'zhengyangyu-shengchou',
    from: ['蒸鱼豉油', '蒸鱼酱油'],
    to: '生抽',
    ratio: '1:1',
    kind: 'adjust',
    note: '蒸鱼豉油偏甜，用生抽加半勺糖，再兑两勺温水。',
  },

  // ── 蚝油 / 鱼露 ──────────────────────────────────────
  {
    id: 'haoyou-jiangyou',
    from: ['蚝油', '耗油'],
    to: '酱油',
    ratio: '1:1',
    kind: 'adjust',
    note: '蚝油≈酱油+糖+淀粉，兑一点水淀粉勾薄芡就接近了。',
  },
  {
    id: 'yulu-jiangyou',
    from: ['鱼露', '鱼酱油'],
    to: '生抽',
    ratio: '1:1',
    kind: 'adjust',
    note: '鱼露比生抽腥，用生抽加半勺糖，量减一点。',
  },

  // ── 辣味 / 酱料 ──────────────────────────────────────
  {
    id: 'ganlajiao-fen',
    from: ['干辣椒', '辣椒干', '朝天椒'],
    to: '辣椒粉',
    ratio: '减半',
    kind: 'direct',
    note: '辣椒粉出味更快，用量减半，别一上来就放多。',
  },
  {
    id: 'lajiao-you',
    from: ['辣椒油', '红油'],
    to: '辣酱',
    ratio: '1:1',
    kind: 'direct',
    note: '用辣酱代替辣椒油，咸度和香度都更足。',
  },
  {
    id: 'doubanjiang-tianmianjiang',
    from: ['豆瓣酱', '郫县豆瓣', '辣豆瓣'],
    to: '甜面酱',
    ratio: '1:1',
    kind: 'adjust',
    note: '甜面酱偏甜，豆瓣酱的辣味补不回来，少放点糖。',
  },
  {
    id: 'tianmianjiang-doubanjiang',
    from: ['甜面酱', '甜辣酱'],
    to: '豆瓣酱',
    ratio: '1:1',
    kind: 'adjust',
    note: '豆瓣酱咸辣，甜味要另外补，加半勺糖。',
  },
  {
    id: 'huangdoujiang-tianmianjiang',
    from: ['黄豆酱', '大豆酱'],
    to: '甜面酱',
    ratio: '1:1',
    kind: 'direct',
    note: '两种都是发酵酱，甜面酱更甜一些。',
  },
  {
    id: 'fanqiejiang-fanqie',
    from: ['番茄酱', '番茄沙司'],
    to: '番茄',
    ratio: '适量',
    kind: 'adjust',
    note: '两个番茄去皮炒成泥代替，酸甜味更自然。',
  },

  // ── 咸鲜 / 鲜味 ──────────────────────────────────────
  {
    id: 'ji精-yan',
    from: ['鸡精', '鸡粉', '味精'],
    to: '盐',
    ratio: '减半',
    kind: 'direct',
    note: '只求咸味就用盐，用量减半——鸡精的盐分不低。',
  },
  // ── 酸味 ────────────────────────────────────────────
  {
    id: 'cu-xiangcu',
    from: ['米醋', '陈醋', '香醋', '白醋', '食醋'],
    to: '柠檬汁',
    ratio: '1:1',
    kind: 'adjust',
    note: '柠檬汁酸得更尖，加一点点就够，多了会发苦。',
  },
  {
    id: 'cu-jiangyou',
    from: ['米醋', '陈醋', '香醋', '白醋', '食醋'],
    to: '生抽',
    ratio: '1:1',
    kind: 'adjust',
    note: '实在没醋就用生抽，咸鲜味能顶一部分酸。',
  },

  // ── 甜味 ────────────────────────────────────────────
  {
    id: 'baitang-bingtang',
    from: ['白糖', '白砂糖', '细砂糖'],
    to: '冰糖',
    ratio: '1:1',
    kind: 'direct',
    note: '冰糖甜度略低，炖煮时更不容易返苦。',
  },
  {
    id: 'bingtang-baitang',
    from: ['冰糖', '黄冰糖', '白冰糖'],
    to: '白糖',
    ratio: '1:1',
    kind: 'direct',
    note: '冰糖可以完全用白糖替。',
  },
  {
    id: 'baitang-hongtang',
    from: ['白糖', '白砂糖', '细砂糖'],
    to: '红糖',
    ratio: '1:1',
    kind: 'adjust',
    note: '红糖有焦香，甜味更沉，用量按口味减一点。',
  },
  {
    id: 'hongtang-baitang',
    from: ['红糖', '黑糖'],
    to: '白糖',
    ratio: '1:1',
    kind: 'direct',
    note: '红糖可以换成白糖，只是少了焦香。',
  },
  {
    id: 'baitang-fengmi',
    from: ['白糖', '白砂糖', '细砂糖'],
    to: '蜂蜜',
    ratio: '减半',
    kind: 'adjust',
    note: '蜂蜜甜度更高，用量减半；高温下锅前才放。',
  },

  // ── 辛香 / 香料 ──────────────────────────────────────
  {
    id: 'jiang-jiangfen',
    from: ['生姜', '姜', '姜片', '姜块'],
    to: '姜粉',
    ratio: '减半',
    kind: 'direct',
    note: '姜粉出味快但没姜的清香，用量减半。',
  },
  {
    id: 'suan-suanfen',
    from: ['大蒜', '蒜', '蒜瓣', '蒜头'],
    to: '蒜粉',
    ratio: '减半',
    kind: 'direct',
    note: '蒜粉香但不出辣味，用量减半。',
  },
  {
    id: 'huajiao-fen',
    from: ['花椒', '花椒粒'],
    to: '花椒粉',
    ratio: '1:1',
    kind: 'direct',
    note: '花椒粉出味更快，抓一小撮就行。',
  },
  {
    id: 'bajiao-huajiao',
    from: ['八角', '大料', '茴香'],
    to: '花椒',
    ratio: '减半',
    kind: 'adjust',
    note: '花椒香气不一样，用量减半，别放多抢味。',
  },
  {
    id: 'guipi-xiangye',
    from: ['桂皮', '肉桂'],
    to: '香叶',
    ratio: '减半',
    kind: 'direct',
    note: '一片香叶的香气约等于半小段桂皮，用量减半。',
  },
  {
    id: 'xiangye-omit',
    from: ['香叶', '月桂叶'],
    to: '不放',
    ratio: '—',
    kind: 'omit',
    note: '香叶只是增香，去掉影响不大，炖肉时可以不放。',
  },
  {
    id: 'wuxiangfen-shisansan',
    from: ['五香粉', '五香粉料'],
    to: '十三香',
    ratio: '1:1',
    kind: 'direct',
    note: '十三香味道更杂一点，用量一样。',
  },
  {
    id: 'baihuafen-heihuafen',
    from: ['白胡椒粉', '白胡椒'],
    to: '黑胡椒粉',
    ratio: '减半',
    kind: 'adjust',
    note: '黑胡椒更冲，用量减半。',
  },
  {
    id: 'kailifen-fen',
    from: ['咖喱块', '咖喱砖'],
    to: '咖喱粉',
    ratio: '1:1',
    kind: 'adjust',
    note: '咖喱粉要自己炒香再加水，比咖喱块味道更足。',
  },

  // ── 勾芡 / 淀粉 ──────────────────────────────────────
  {
    id: 'shengfen-yuanfen',
    from: ['生粉', '淀粉', '土豆淀粉', '红薯淀粉'],
    to: '玉米淀粉',
    ratio: '1:1',
    kind: 'direct',
    note: '各种淀粉勾芡效果接近，比例不用改。',
  },
  {
    id: 'yuanfen-shengfen',
    from: ['玉米淀粉'],
    to: '生粉',
    ratio: '1:1',
    kind: 'direct',
    note: '生粉就是玉米淀粉，一样的东西。',
  },
  {
    id: 'dianfen-shui',
    from: ['淀粉水', '水淀粉', '粉芡'],
    to: '现调淀粉水',
    ratio: '1勺粉+3勺水',
    kind: 'direct',
    note: '一勺淀粉兑三勺水，现调就行，别一次倒太多。',
  },

  // ── 乳制品 / 杂项 ────────────────────────────────────
  {
    id: 'dianniuru-niunai',
    from: ['淡奶油', '稀奶油'],
    to: '牛奶',
    ratio: '1:1',
    kind: 'adjust',
    note: '牛奶没有奶油那么浓稠，加一小块黄油增加顺滑度。',
  },
  {
    id: 'shalajiang-danjiang',
    from: ['沙拉酱', '沙拉油'],
    to: '蛋黄酱',
    ratio: '1:1',
    kind: 'direct',
    note: '沙拉酱和蛋黄酱味道接近，直接换即可。',
  },
  {
    id: 'danjiang-meinaizhi',
    from: ['蛋黄酱'],
    to: '美乃滋',
    ratio: '1:1',
    kind: 'direct',
    note: '美乃滋就是蛋黄酱，甜度和口感几乎一样。',
  },
  {
    id: 'doufu-neijudoufu',
    from: ['豆腐', '南豆腐', '嫩豆腐'],
    to: '内酯豆腐',
    ratio: '1:1',
    kind: 'direct',
    note: '内酯豆腐更嫩，适合做羹汤。',
  },
];

/// 把「料酒（可选）」「盐 适量」这类写法归一成核心食材名。
export function normalizeIngredientName(name) {
  let text = String(name || '').trim();
  if (!text) return '';
  // 去掉括号里的补充说明：（可选）、(可省略)、（李锦记）
  text = text.replace(/[（(][^）)]*[）)]/g, '');
  // 去掉「适量」「少许」「若干」这类模糊量词
  text = text.replace(/(适量|少许|若干|随意|按口味)/g, '');
  text = text.replace(/\s+/g, '');
  return text.trim();
}

/// 别名要足够具体：名字里含有别名，且多出来的字不超过 4 个，才算命中。
/// （「李锦记料酒」能命中「料酒」；「辣椒油」不会命中「辣椒」。）
const MAX_EXTRA = 4;

function aliasHit(name, alias) {
  if (!name || !alias) return false;
  if (name === alias) return true;
  return name.includes(alias) && name.length - alias.length <= MAX_EXTRA;
}

/// 同一份规则里，别名有长有短（「淀粉」2 个字、「玉米淀粉」4 个字）。
/// 只认**最长**的那次匹配，否则「玉米淀粉」会先命中「淀粉」这条规则，
/// 结果建议出「用玉米淀粉代替玉米淀粉」——自指的废话。
function bestAliasLength(name, rule) {
  let best = 0;
  for (const alias of rule.from || []) {
    if (aliasHit(name, alias) && alias.length > best) best = alias.length;
  }
  return best;
}

/// 查一个食材有哪些替代建议。没有就返回空数组——界面据此说明「没查到替代」。
export function findSubstitutes(name, rules = SUBSTITUTE_RULES) {
  const key = normalizeIngredientName(name);
  if (!key) return [];

  // 先算出每条规则的命中长度，再只保留最长的那些。
  const hits = [];
  let longest = 0;
  for (const rule of rules) {
    if (!rule || !rule.from || !rule.from.length) continue;
    const length = bestAliasLength(key, rule);
    if (!length) continue;
    hits.push({ rule, length });
    if (length > longest) longest = length;
  }

  const out = [];
  const seen = new Set();
  for (const { rule, length } of hits) {
    if (length !== longest) continue;
    const dedupe = `${rule.to}|${rule.kind}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push({
      id: rule.id,
      from: rule.from[0],
      to: rule.to,
      ratio: rule.ratio || '1:1',
      kind: rule.kind || 'direct',
      note: rule.note || '',
    });
  }
  return out;
}

/// 整道菜里，哪些食材有替代建议。只返回有建议的，没有的一个都不返回。
export function findForRecipe(recipe, rules = SUBSTITUTE_RULES) {
  const items = (recipe && recipe.ingredients) || [];
  const out = [];
  for (const item of items) {
    const name = (item && item.name) || '';
    const suggestions = findSubstitutes(name, rules);
    if (!suggestions.length) continue;
    out.push({
      name,
      amount: (item && item.amount) || '',
      suggestions,
    });
  }
  return out;
}

/// 购物清单里的条目也能查（清单里的名字是合并后的食材名）。
export function findForShoppingList(items, rules = SUBSTITUTE_RULES) {
  const list = Array.isArray(items) ? items : [];
  const out = [];
  for (const item of list) {
    const name = (item && (item.name || item.title)) || '';
    const suggestions = findSubstitutes(name, rules);
    if (!suggestions.length) continue;
    out.push({
      name,
      amount: (item && item.amount) || '',
      suggestions,
    });
  }
  return out;
}

/// 查不到时的统一说法。**不给猜测，只说明查不到。**
export const NO_MATCH_TEXT = '没查到替代';
