// 把一张配方照片识别出来的文字，整理成「菜名 + 食材 + 步骤」。
// 没有联网、没有模型：全是本地的规则推理，所以结果永远可以在保存前手动改。

const ING_HEADER = /^(?:食材|原料|原材料|材料|用料|配料|调料|调味料|调味品|辅料|主料|所需材料|所需食材|配料表|主要食材|ingredients?)$/i;
const STEP_HEADER = /^(?:步骤|做法|制作|制作方法|制作步骤|制作工艺|制做工艺|制作工藝|製作工藝|加工工艺|烹饪步骤|操作方法|工序|流程|process|instructions?|method|directions|steps?)$/i;
const TASTE_HEADER = /^(?:口味|味型|口感|风味)$/i;
const NOTE_HEADER = /^(?:小贴士|小提示|提示|注意|注意事项|备注|诀窍|秘诀|tips?|notes?)$/i;

const HEADER_WORD = /(?:食材|原料|原材料|材料|用料|配料|调料|调味料|辅料|主料|所需材料|所需食材|配料表|步骤|做法|制作工艺|制做工艺|制作工藝|製作工藝|制作方法|制作步骤|烹饪步骤|操作方法|工序|小贴士|小提示|注意事项|备注|诀窍|口味|味型|口感|风味)/;

const INLINE_HEADER = /^[【\[]?\s*(食材|原料|原材料|材料|用料|配料|调料|调味料|调味品|辅料|主料|所需材料|配料表|步骤|做法|制作工艺|制做工艺|制作工藝|製作工藝|制作方法|制作步骤|烹饪步骤|操作方法|工序|小贴士|小提示|注意事项|备注|诀窍|口味|味型|口感|风味)\s*[】\]]?\s*[:：，,、]\s*(.*)$/;
// 标题识别偶尔会认到段标题上，别把它当菜名。
const NOT_A_TITLE = /^(?:食材|原料|材料|用料|配料|调料|调味料|调味品|辅料|主料|步骤|做法|制作|制作工艺|制做工艺|烹饪步骤|操作方法|工序|口味|味型|口感|风味|备注|小贴士)$/;

const DECOR = /^[\s·•●○◦◆◇▪▫■□▲△▼▽※#*>》」』】)\]]+|[》」』】)\]]+$/g;

const UNIT = '克|千克|公斤|斤|两|毫升|升|ml|mL|ML|L|kg|KG|g|G|个|只|根|片|瓣|颗|粒|勺|大勺|小勺|茶匙|汤匙|匙|杯|碗|把|条|张|块|袋|包|盒|瓶|滴|撮|段|朵|支|枚|寸|厘米|cm|人份';
const AMOUNT = new RegExp(
  `(\\d+(?:\\.\\d+)?(?:\\s*[/／]\\s*\\d+)?(?:\\s*[-~～至]\\s*\\d+(?:\\.\\d+)?)?\\s*(?:${UNIT})?` +
    '|适量|少许|少量|若干|按需|随意|一大把|一小把|半[个勺碗杯]|足量|数个|数粒|\\d+\\s*[a-zA-Z]{1,3})',
);

const STEP_VERB = /切|洗|冲|泡|焯|汆|炒|翻|煮|烧|炖|焖|蒸|烤|煎|炸|拌|腌|淋|撒|倒|放|加|下锅|下入|起锅|盛|捞出|调|揉|擀|包|卷|压|拍|剁|榨|滤|冷藏|静置|腌制|备用|混合|搅|晾|打|削|剥|摘|择|淘|舀|取|准备|称|中火|大火|小火|文火|关火|收汁|上色|断生|出香|锅|油温|沥干|过凉|装盘|摆盘|勾芡|浇|焖煮|煸|爆香|翻炒|enjoy/i;

const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';

export function normalizeText(raw) {
  return String(raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\uFF10-\uFF19]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\uFF21-\uFF3A\uFF41-\uFF5A]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u00a0|\u3000/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[。]{2,}/g, '。')
    .replace(/[？]{2,}/g, '？')
    // tesseract 会在每个汉字之间塞空格，这里收掉（只动行内空格，不动换行）
    .replace(/([\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g, '$1')
    .replace(/([\u3400-\u9fff])[ \t]+(?=[，。、；：！？）】」』》])/g, '$1')
    .replace(/([（【「『《])[ \t]+(?=[\u3400-\u9fff])/g, '$1')
    .replace(/([，。、；：！？])[ \t]+(?=[\u3400-\u9fff])/g, '$1')
    // OCR 会在逗号、冒号两边各留一个空格；中文里收掉，英文/数字之间的不动。
    .replace(/[ \t]+([,，。、；;：:！？!?])/g, '$1')
    .replace(/([,.;:!?])[ \t]+(?=[\u3400-\u9fff])/g, '$1');
}

// tesseract 常把「酱」「熟」「缀」这类形近字认错。这里只收菜谱里几乎不会
// 出现的错写法，宁可少修，也不要把正常的词改坏。
const TERM_FIXES = [
  ['麻酱', ['麻盗', '麻盛', '麻酮', '麻哀', '麻着', '麻首', '麻詹']],
  ['鲜酱油', ['鲜将油', '鲜响油', '鲜郊油', '鲜咨油']],
  ['酱油', ['盛油', '郊油', '咨油', '网油', '次油', '盗油']],
  ['蚝炒', ['蛤炒', '昨炒', '星炒']],
  ['蚝油', ['蛤油', '昨油', '星油']],
  ['蜂蜜', ['蜂密']],
  ['大白菜', ['大白荣', '大白莱', '大白荷']],
  ['嫩叶', ['憩叶', '嫩莱']],
  ['控干', ['控千', '控十', '控二']],
  ['备用', ['备厂']],
  ['洒上', ['江上', '洁上', '酒上']],
  ['上面', ['【面', '[面']],
  ['点缀', ['点缓', '点组', '点级', '点绥']],
  ['微甜', ['微研', '微碘']],
  ['口味', ['口响', '口国', '口咖', '口昧', '口咪']],
  ['洗净', ['洗浑', '洗兆']],
  ['熟黑白', ['烈黑白', '热黑白', '瘤黑白', '煕黑白', '熙黑白']],
  ['腌制', ['腩制', '淹制']],
  ['切末', ['切未']],
];

function fixOcrTerms(text) {
  let out = text;
  for (const [right, wrongs] of TERM_FIXES) {
    for (const wrong of wrongs) {
      if (out.includes(wrong)) out = out.split(wrong).join(right);
    }
  }
  return out;
}

function cleanLine(line) {
  return String(line)
    .replace(/^[\s·•●○◦◆◇▪▫■□▲△▼▽※#>•\-–—=]+/, '')
    .replace(/[\s]+$/, '')
    .trim();
}

function isNoise(line) {
  if (!line) return true;
  const text = line.replace(/\s/g, '');
  if (!text) return true;
  if (text.length < 2 && !/[\u4e00-\u9fff]/.test(text)) return true;
  if (/^[\d.·:：/\-–—_]+$/.test(text)) return true;
  if (/^(第?\s*\d+\s*页|\d+\s*\/\s*\d+|page\s*\d+)$/i.test(text)) return true;
  if (!/[\u3400-\u9fffA-Za-z0-9]/.test(text)) return true;
  const meaningful = (text.match(/[\u3400-\u9fffA-Za-z0-9]/g) || []).length;
  return meaningful / text.length < 0.45;
}

/// 照片边缘、餐具、水印会被认成一串没有意义的字母/符号。这些行不能当食材或步骤。
const GARBAGE_SYMBOL = /[<>|~_^\\[\]{}]/;
const HAS_UNIT = new RegExp(`(?:${UNIT})`);

function isGarbageLine(line) {
  const text = line.replace(/\s/g, '');
  if (!text) return true;
  if (GARBAGE_SYMBOL.test(text)) return true;
  if (/^[:：,，;；、]/.test(text)) return true;
  const cjk = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const digits = (text.match(/\d/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  const unit = HAS_UNIT.test(text);
  if (!cjk && !digits) return true;
  // 纯拉丁/数字碎片（「AS」「ff」「1」）不是菜谱内容，除非它带单位（「90 克」）。
  if (cjk === 0) return !(digits >= 2 && unit);
  // 中文里夹着零散英文、或只有一两个字的数字碎片，多半是照片边角认出来的。
  if (latin > 0 && !unit && digits === 0) return true;
  if (digits > 0 && !unit && cjk <= 2 && text.length <= 3) return true;
  if (cjk <= 1 && text.length <= 3 && !unit && !STEP_VERB.test(text)) return true;
  if (cjk / text.length < 0.4 && !unit) return true;
  if (latin > 2 && latin >= cjk) return true;
  return false;
}

/// 味道/口感那一两行：常常没有「口味」两个字（或认成「口咖」），也没有做菜动作。
function looksLikeTaste(line) {
  const text = line.replace(/\s/g, '');
  if (STEP_VERB.test(text)) return false;
  return /微酸|微甜|咸鲜|鲜香|麻辣|麻酱味|酸甜|口感|口味|味型|突出/.test(text);
}

/// 做法段里的正文至少要有做菜动作、编号，或足够长；照片边角的碎字过不了这一关。
function looksLikeStep(line) {
  const text = line.replace(/\s/g, '');
  if (text.length < 2) return false;
  if (/^\d{1,2}[、.．)）]/.test(text)) return true;
  if (STEP_VERB.test(text)) return true;
  if (/\d/.test(text) && HAS_UNIT.test(text)) return true;
  return text.length >= 10;
}

/// 「食材：五花肉 500 克」——标题词和内容在同一行。
function matchHeader(line) {
  // OCR 常在段标题前多认出一个「1」「丨」「.」之类的碎片，先剥掉再判断。
  const source = line.replace(/^[\s\d|丨!！.、]{1,6}/, '');
  const bare = source.replace(DECOR, '').replace(/[:：]\s*$/, '').trim();
  if (ING_HEADER.test(bare)) return { type: 'ingredients' };
  if (STEP_HEADER.test(bare)) return { type: 'steps' };
  if (TASTE_HEADER.test(bare)) return { type: 'taste' };
  if (NOTE_HEADER.test(bare)) return { type: 'notes' };
  const inline = source.match(INLINE_HEADER);
  if (inline && inline[2]) {
    const word = inline[1];
    const type = ING_HEADER.test(word)
      ? 'ingredients'
      : STEP_HEADER.test(word)
        ? 'steps'
        : TASTE_HEADER.test(word)
          ? 'taste'
          : 'notes';
    return { type, rest: inline[2].trim() };
  }
  return null;
}

function stripNumber(line) {
  let text = line.trim();
  const patterns = [
    /^第\s*[一二三四五六七八九十百零\d]+\s*步\s*[:：、.．]?\s*/,
    /^步\s*\d+\s*[:：、.．]?\s*/,
    /^[（(]\s*\d{1,2}\s*[)）]\s*/,
    /^\d{1,2}\s*[、.．)）:：]\s*/,
    /^\d{1,2}\s+(?=\S)/,
  ];
  for (const pattern of patterns) {
    if (pattern.test(text)) {
      text = text.replace(pattern, '');
      break;
    }
  }
  const first = text.charAt(0);
  if (CIRCLED.includes(first)) text = text.slice(1).replace(/^[、.．:：\s]+/, '');
  return text.trim();
}

function looksLikeAmountLine(line) {
  return AMOUNT.test(line);
}

function looksLikeIngredient(line) {
  const text = line.trim();
  if (text.length < 1 || text.length > 40) return false;
  if (/[。！？!?]$/.test(text)) return false;
  if (!looksLikeAmountLine(text)) return false;
  // 「把五花肉切块」也含数字？很少。带动作词且不含单位的通常不是食材。
  const hasUnit = new RegExp(`(?:${UNIT})`).test(text);
  if (!hasUnit && STEP_VERB.test(text) && text.length > 8) return false;
  return true;
}

function hasStepVerb(line) {
  return STEP_VERB.test(line);
}

/// 「五花肉 500 克」→ { name, amount }
export function parseIngredient(line) {
  let text = line.trim().replace(/^[\s·•●○\-–—]+/, '').replace(/[。；;]+$/, '').trim();
  if (!text || text.length > 60) return null;
  text = text.replace(/\s{2,}/g, ' ');

  // 已带冒号的两栏
  const colon = text.match(/^([^:：]{1,24})\s*[:：]\s*(.{1,24})$/);
  if (colon) {
    const name = colon[1].trim();
    if (name && !/[。！？]/.test(name)) return { name, amount: colon[2].trim() };
  }

  const match = AMOUNT.exec(text);
  if (match && match.index > 0) {
    const name = text.slice(0, match.index).replace(/[\s:：,，、;；\-–—]+$/, '').trim();
    const amount = text.slice(match.index).replace(/\s+/g, ' ').trim();
    if (name && name.length <= 24) return { name, amount };
  }

  return { name: text.replace(/[\s:：,，、;；\-–—]+$/, ''), amount: '' };
}

function splitIngredients(line) {
  // 「五花肉 500 克、冰糖 30 克」拆成两条；括号里的逗号不拆。
  const parts = [];
  let depth = 0;
  let current = '';
  for (const char of line) {
    if ('（(【['.includes(char)) depth += 1;
    if ('）)】]'.includes(char)) depth = Math.max(0, depth - 1);
    if (depth === 0 && '、,，;；'.includes(char)) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

function splitSteps(line) {
  const marked = new RegExp(`(?<=[。；;，,、\\s])(?=(?:\\d{1,2}\\s*[、.．)）]|[（(]\\s*\\d{1,2}\\s*[)）]|[${CIRCLED}]|第\\s*[一二三四五六七八九十百零\\d]+\\s*步))`);
  const parts = line.split(marked).map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? parts : [line];
}

function isTitleCandidate(line) {
  const text = line.trim();
  if (text.length < 2 || text.length > 30) return false;
  if (/[。！？!?]$/.test(text)) return false;
  if (/^\d/.test(text)) return false;
  const bare = text.replace(/[（(][^）)]*[）)]/g, '').trim();
  if (!bare) return false;
  // 菜名至少要有两个汉字；「w RE」「AS」这类照片边缘的碎片不能当菜名。
  const cjk = (bare.match(/[\u3400-\u9fff]/g) || []).length;
  if (cjk < 2 || cjk / bare.replace(/\s/g, '').length < 0.5) return false;
  if (looksLikeIngredient(bare)) return false;
  if (hasStepVerb(bare) && bare.length > 8) return false;
  if (/^[（(]/.test(bare)) return false;
  return true;
}

function titleFrom(line) {
  return line
    .replace(/^(?:菜名|名称|菜谱名|菜品|菜式)\s*[:：]\s*/, '')
    .replace(/^[《「『【]/, '')
    .replace(/[》」』】]\s*$/, '')
    .replace(/[（(][^）)]*[）)]\s*$/, '')
    .trim();
}

const TAG_RULES = [
  ['汤羹', /汤|羹|煲汤|浓汤|汆汤/],
  ['凉菜', /凉拌|沙拉|冷盘|拌菜|凉菜/],
  ['甜品', /蛋糕|布丁|慕斯|冰淇淋|冰激凌|巧克力|糖水|蛋挞|曲奇|饼干|泡芙|甜点|酸奶/],
  ['主食', /米饭|炒饭|面条|拉面|饺子|包子|馒头|粥|米线|粉丝|披萨|烙饼|煎饼|汉堡|意面|烩饭/],
  ['烘焙', /面包|吐司|贝果|可颂|司康|玛芬|烘焙|烤箱/],
  ['饮品', /奶茶|果汁|咖啡|茶饮|鸡尾酒|奶昔|柠檬水/],
  ['荤菜', /猪|牛|羊|鸡|鸭|鹅|鱼|虾|蟹|贝|排骨|五花|肉|培根|香肠|腊肠|火腿|牛腩|里脊/],
  ['素菜', /豆腐|白菜|菠菜|青菜|土豆|茄子|黄瓜|番茄|西红柿|蘑菇|香菇|金针|笋|萝卜|冬瓜|南瓜|莲藕|西兰花|花菜|豆角|青椒|木耳|山药/],
  ['快手', /快手|十分钟|15分钟|15 分钟|简单|懒人/],
  ['家常', /家常|下饭|经典|传统/],
];

const CUISINE = [
  ['川菜', /花椒|豆瓣酱|麻婆|宫保|回锅|水煮|麻辣|辣子鸡/],
  ['粤菜', /蚝油|白切|豉油|叉烧|煲仔|虾饺|烧鹅/],
  ['湘菜', /剁椒|小炒肉|腊味|湘西/],
  ['江浙', /糖醋|东坡|西湖|红烧|醉鸡|腌笃鲜/],
  ['西北', /孜然|烤串|拉条子|羊肉泡馍|大盘鸡/],
  ['日式', /味淋|照烧|寿司|天妇罗|亲子丼|味噌/],
  ['韩式', /辣白菜|泡菜|部队锅|韩式/],
  ['西式', /黄油|淡奶油|黑胡椒|意面|披萨|沙拉酱|罗勒|橄榄油/],
];

function guessTags(text) {
  const tags = [];
  for (const [tag, pattern] of TAG_RULES) {
    if (pattern.test(text)) {
      tags.push(tag);
      break;
    }
  }
  for (const [tag, pattern] of CUISINE) {
    if (pattern.test(text) && !tags.includes(tag)) {
      tags.push(tag);
      break;
    }
  }
  return tags.slice(0, 3);
}

function guessServings(text) {
  const match = text.match(/(\d+|[一二两三四五六七八九十]+)\s*(?:人份|人食用|人量|人)/);
  if (match) return `${match[1]} 人份`;
  const named = text.match(/(?:份量|分量|份数)\s*[:：]?\s*([^\n。；]{1,12})/);
  if (named) return named[1].trim();
  return '';
}

function guessTime(text) {
  const named = text.match(/(?:烹饪时间|制作时间|所需时间|时长|用时|时间)\s*[:：]?\s*([^\n。；]{1,14})/);
  if (named) return named[1].trim();
  const match = text.match(/(\d+|[一二三四五六七八九十百]+)\s*(分钟|小时|小时半|min)/);
  if (match) return `${match[1]} ${match[2]}`;
  return '';
}

function isMetaLine(line) {
  return /^(?:\d+\s*(?:人份|人)|约?\s*\d+\s*(?:分钟|小时)|份量|分量|时长|用时)/.test(line.trim());
}

export function parseRecipe(raw, titleHint = '') {
  const text = fixOcrTerms(normalizeText(raw));
  const warnings = [];
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map(cleanLine)
    .filter((line) => line && !isNoise(line))
    .filter((line, index, list) => index === 0 || line !== list[index - 1]);

  if (!lines.length) {
    return { title: '', ingredients: [], steps: [], tags: [], servings: '', time: '', notes: '', warnings: ['没有读到文字'], raw: text };
  }

  const buckets = { head: [], ingredients: [], steps: [], notes: [], taste: [] };
  let section = 'head';
  for (const line of lines) {
    const header = matchHeader(line);
    if (header) {
      section = header.type;
      if (header.rest) {
        if (section === 'ingredients' ? /[\u3400-\u9fff]/.test(header.rest) : !isGarbageLine(header.rest)) {
          buckets[section].push(header.rest);
        }
      }
      continue;
    }
    // 口味一般只有一行，写完后面就是照片/桌面了，别把边角碎片收进备注。
    if (section === 'taste') {
      if (!buckets.taste.length && !isGarbageLine(line)) buckets.taste.push(line);
      continue;
    }
    // 做法段里如果冒出一句「微酸、微甜」这种口感描述，说明菜谱已经写完了；
    // 把它归到备注，后面的照片边角字全部丢掉。
    if (section === 'steps') {
      if (looksLikeTaste(line)) {
        section = 'taste';
        const value = line.replace(/^[^:：]{1,6}[:：]\s*/, '').trim();
        if (value && !isGarbageLine(value)) buckets.taste.push(value);
        continue;
      }
      if (!looksLikeStep(line)) continue;
    }
    // 照片边缘/餐具认出来的碎片不进步骤和备注；食材区还留着一两个字的「盐」「糖」。
    if (isGarbageLine(line) && !(section === 'ingredients' && /[\u3400-\u9fff]/.test(line))) continue;
    buckets[section].push(line);
  }

  // 菜名：优先用单独认出来的标题（更稳），没有再用标题区的第一行。
  let title = '';
  const leftovers = [];
  for (const line of buckets.head) {
    if (!title && isTitleCandidate(line)) {
      title = titleFrom(line);
      continue;
    }
    leftovers.push(line);
  }
  // 单独认出来的标题更稳，但只在整页没读出像样菜名（或只读到一两个字）时采用，
  // 避免把一张干净的电子菜谱上已经读对的菜名改坏。
  if (titleHint && (!title || title.length <= 2) && !NOT_A_TITLE.test(titleHint)) title = titleHint;

  // 没写「食材：」却列了配料的情况：从剩下的行里挑
  const ingredientLines = [...buckets.ingredients];
  const stepLines = [...buckets.steps];
  const pool = [...leftovers];
  for (const line of pool) {
    if (buckets.ingredients.length) break;
    if (looksLikeIngredient(line)) ingredientLines.push(line);
  }

  if (!stepLines.length) {
    for (const line of pool) {
      if (ingredientLines.includes(line)) continue;
      if (looksLikeIngredient(line)) continue;
      if (isMetaLine(line)) continue;
      if (line.length >= 8 || hasStepVerb(line)) stepLines.push(line);
    }
    if (!stepLines.length) {
      const rest = pool.filter((line) => !ingredientLines.includes(line) && !isMetaLine(line));
      if (rest.length) stepLines.push(...rest);
    }
  }

  const ingredients = [];
  const seenIngredients = new Set();
  for (const line of ingredientLines) {
    if (ingredients.length >= 60) break;
    for (const piece of splitIngredients(line)) {
      const item = parseIngredient(piece);
      if (!item) continue;
      const key = item.name.replace(/\s/g, '').toLowerCase();
      if (!key || key.length > 24 || seenIngredients.has(key)) continue;
      seenIngredients.add(key);
      ingredients.push(item);
    }
  }

  let steps = [];
  for (const line of stepLines) {
    if (steps.length >= 40) break;
    for (const part of splitSteps(line)) {
      let body = part.replace(/^[。，,、;；:：\s]+/, '').trim();
      body = stripNumber(body).replace(/\s+/g, ' ').trim();
      // 行尾单独的一个数字多半是页码/水印，不是做法的一部分。
      body = body.replace(/\s+\d{1,2}$/, '').trim();
      body = body.replace(/^[。，,、;；:：]+/, '').trim();
      if (body.length < 2) continue;
      if (body.length > 400) body = body.slice(0, 400);
      steps.push(body);
    }
  }

  // OCR 常把一句话折成两行：上一行以逗号结尾时接回去
  const merged = [];
  for (const step of steps) {
    const previous = merged[merged.length - 1];
    if (previous && /[，,、；;：:]$/.test(previous) && !/^\d/.test(step)) merged[merged.length - 1] = previous + step;
    else merged.push(step);
  }
  steps = merged;

  const notes = [...buckets.taste, ...buckets.notes].filter(Boolean).join('\n').trim();
  const everything = [title, ...ingredients.map((item) => item.name), ...steps, notes].join('\n');
  const tags = guessTags(everything);
  const servings = guessServings(text);
  const time = guessTime(text);

  if (!title) warnings.push('没认出菜名，帮你留空，请补上');
  if (!ingredients.length) warnings.push('没有找到食材，可以手动补几行');
  if (!steps.length) warnings.push('没有找到做法步骤');

  return { title, ingredients, steps, tags, servings, time, notes, warnings, raw: text };
}

/// 两份用量能不能直接相加：同单位、同数量型（数字/分数）才行。
/// 「500克」+「300克」=「800克」；「适量」+「少许」加起来没意义，就原样留着。
function sumAmounts(a, b) {
  const parse = (text) => {
    const value = String(text || '').trim();
    const match = value.match(/^(\d+(?:\.\d+)?(?:\s*\/\s*\d+)?)\s*(.+)$/);
    if (!match) return null;
    const number = Number(match[1].includes('/') ? match[1].split('/')[0] / match[1].split('/')[1] : match[1]);
    if (!Number.isFinite(number)) return null;
    return { number, unit: match[2].trim() };
  };
  const left = parse(a);
  const right = parse(b);
  if (!left || !right || left.unit !== right.unit) return null;
  const total = left.number + right.number;
  const rounded = Math.round(total * 100) / 100;
  return `${rounded}${left.unit}`;
}

/// 多张照片拼成一道菜：把每一页的识别结果合成一条完整的菜谱。
/// 食材按名字去重（同名累加用量），步骤按页码顺序接在一起，
/// 标题取第一个有名字的，标签和备注合并去重。
export function mergePages(pages) {
  const list = (pages || []).filter(Boolean);
  if (!list.length) return null;
  if (list.length === 1) return list[0];

  const ingredients = [];
  const byName = new Map();
  for (const page of list) {
    for (const item of page.ingredients || []) {
      const name = (item.name || '').trim();
      if (!name) continue;
      const key = name.replace(/\s/g, '').toLowerCase();
      const existing = byName.get(key);
      if (!existing) {
        const copy = { name, amount: (item.amount || '').trim() };
        byName.set(key, copy);
        ingredients.push(copy);
        continue;
      }
      const amount = (item.amount || '').trim();
      if (!amount) continue;
      if (!existing.amount) {
        existing.amount = amount;
        continue;
      }
      if (existing.amount === amount) continue;
      const summed = sumAmounts(existing.amount, amount);
      if (summed) {
        existing.amount = summed;
        continue;
      }
      // 单位不一样就别硬加，并列写出来免得算错。
      if (!existing.amount.includes(amount)) existing.amount = `${existing.amount} + ${amount}`;
    }
  }

  const steps = [];
  for (const page of list) {
    for (const step of page.steps || []) {
      const body = String(step || '').trim();
      if (body) steps.push(body);
    }
  }

  const title = list.map((page) => (page.title || '').trim()).find(Boolean) || '';
  const tags = [];
  for (const page of list) {
    for (const tag of page.tags || []) {
      if (tag && !tags.includes(tag)) tags.push(tag);
    }
  }
  const notes = list
    .map((page) => (page.notes || '').trim())
    .filter(Boolean)
    .join('\n');

  const warnings = [];
  for (const page of list) {
    for (const word of page.warnings || []) {
      if (word && !warnings.includes(word)) warnings.push(word);
    }
  }

  return {
    title,
    servings: list.map((page) => page.servings || '').find(Boolean) || '',
    time: list.map((page) => page.time || '').find(Boolean) || '',
    tags: tags.slice(0, 6),
    notes,
    ingredients,
    steps,
    warnings,
  };
}

/// 只凭一段手写的配料文字，也能整理出食材。
export function parseIngredientList(text) {
  const lines = normalizeText(text)
    .split('\n')
    .map(cleanLine)
    .filter(Boolean);
  return lines.map(parseIngredient).filter((item) => item && item.name);
}
