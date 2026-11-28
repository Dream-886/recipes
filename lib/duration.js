// 从做法文字里认出时长：「焖 50 分钟」「焯 40 秒」「煮 3 分钟」。
//
// 规则（按本项目真实识别结果定的）：
//   · 认数字和中文数字；
//   · 单位认 小时 / 分钟 / 分 / 秒 / 天；
//   · 「1 小时 30 分钟」这种两段相加成一段；
//   · 「20-30 分钟」取上限（宁可多煮）；
//   · 重量、长度、温度不算时长（没有时间单位就自然不匹配）；
//   · 一步里有多个时长取第一个。
//
// 注意：菜谱顶部的 time 字段（如「70 分钟」总耗时）不参与步骤计时。

const UNIT_SECONDS = {
  小时: 3600,
  时: 3600,
  分钟: 60,
  分: 60,
  钟: 60,
  秒: 1,
  天: 86400,
};

const CN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

/// 中文数字转数字，支持到「九十九」和「半」。
function cnToNumber(text) {
  if (/^\d/.test(text)) {
    const value = Number(text);
    return Number.isFinite(value) ? value : null;
  }
  if (text === '半') return 0.5;
  if (!text) return null;
  // 单独一个「十」就是 10（「十分钟」）。
  if (text === '十') return 10;
  // 十 / 十五 / 二十 / 二十三
  if (text.includes('十')) {
    const [head, tail] = text.split('十');
    const high = head ? CN_DIGITS[head] : undefined;
    const low = tail ? CN_DIGITS[tail] : undefined;
    if (high === undefined && low === undefined) return null;
    return (high || 1) * 10 + (low || 0);
  }
  let total = 0;
  for (const char of text) {
    const digit = CN_DIGITS[char];
    if (digit === undefined) return null;
    total = total * 10 + digit;
  }
  return total;
}

// 「50 分钟」「五分钟」「十分钟」「1 小时 30 分钟」
// 中文里「分钟」两字的顺序是「分」在前「钟」在后（「十分钟」= 十 + 分 + 钟），
// 所以单位写成「分钟|分」，后面再允许跟一个可选的「钟」。
const DURATION = /(\d+(?:\.\d+)?|[零〇一二两三四五六七八九十半]+)\s*(小时|分钟|分|秒|天)(钟)?/g;

/// 认出一段文字里的时长，返回 [{ seconds, raw, index }]。
export function parseDurations(text) {
  const source = String(text || '');
  if (!source) return [];
  const found = [];
  DURATION.lastIndex = 0;
  let match = DURATION.exec(source);
  while (match) {
    const number = cnToNumber(match[1]);
    const unit = match[2];
    if (number !== null && number > 0) {
      found.push({ seconds: number * UNIT_SECONDS[unit], raw: match[0].trim(), index: match.index });
    }
    match = DURATION.exec(source);
  }
  if (!found.length) return [];

  // 「1 小时 30 分钟」——第一个时长后面紧跟着另一个单位，合并算。
  const merged = [];
  for (let i = 0; i < found.length; i += 1) {
    const item = found[i];
    const next = found[i + 1];
    if (next) {
      const between = source.slice(item.index + item.raw.length, next.index);
      // 两个时长之间只有空格/「又」之类，才认为是同一段时间的组合。
      if (/^[\s和又、]*(?:再)?$/.test(between) && item.seconds >= 3600 && next.seconds < 3600) {
        merged.push({
          seconds: item.seconds + next.seconds,
          raw: `${item.raw}${next.raw}`,
          index: item.index,
        });
        i += 1;
        continue;
      }
    }
    merged.push(item);
  }

  return merged;
}

/// 一段做法里的时长。取第一个。
export function durationOf(text) {
  const list = parseDurations(text);
  return list.length ? list[0] : null;
}

/// 整个菜谱里哪些步骤能计时：[{ index, seconds, raw }]。
export function stepDurations(steps) {
  const list = Array.isArray(steps) ? steps : [];
  const result = [];
  list.forEach((step, index) => {
    const found = durationOf(step);
    if (found) result.push({ index, seconds: found.seconds, raw: found.raw });
  });
  return result;
}

/// 把秒数写成给人看的时长：3000 → "50 分钟"，40 → "40 秒"。
export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return '';
  if (total < 60) return `${total} 秒`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  if (!hours) return `${minutes} 分钟`;
  if (!minutes) return `${hours} 小时`;
  return `${hours} 小时 ${minutes} 分钟`;
}

/// 倒计时显示：剩余秒数 → "48:32"。
export function formatCountdown(milliseconds) {
  const total = Math.max(0, Math.ceil((Number(milliseconds) || 0) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
