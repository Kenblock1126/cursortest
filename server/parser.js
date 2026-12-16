const DICT = [
  ['expense', '餐饮', ['早饭', '午饭', '晚饭', '早餐', '午餐', '晚餐', '宵夜', '夜宵', '咖啡', '奶茶', '外卖', '食堂', '下午茶', '甜品', '火锅', '烧烤', '零食', '水果']],
  ['expense', '交通', ['地铁', '公交', '打车', '滴滴', '加油', '停车', '高铁', '机票', '单车', '出租', '过路费', '火车', '打的']],
  ['expense', '购物', ['超市', '淘宝', '京东', '网购', '购物', '衣服', '鞋子']],
  ['expense', '居家', ['房租', '水电', '物业', '燃气', '家政', '日用品']],
  ['expense', '娱乐', ['电影', '游戏', '娱乐', '演出', 'ktv', 'KTV']],
  ['expense', '医疗', ['医院', '药店', '挂号']],
  ['expense', '学习', ['学费', '课程', '培训', '买书', '书籍', '文具']],
  ['expense', '人情', ['礼金', '聚餐', '请客', '随礼']],
  ['expense', '通讯', ['话费', '流量', '宽带']],
  ['expense', '旅行', ['酒店', '门票', '旅行', '出差', '民宿']],
  ['expense', '美容', ['理发', '护肤', '美容', '美甲']],
  ['expense', '运动', ['健身', '游泳', '球馆']],
  ['expense', '宠物', ['猫粮', '狗粮', '宠物']],
  ['income', '工资', ['工资', '薪水', '薪资', '月薪']],
  ['income', '奖金', ['年终奖', '奖金']],
  ['income', '理财', ['理财', '利息', '分红']],
  ['income', '红包', ['红包']],
  ['income', '兼职', ['兼职', '外快']],
  ['income', '其他收入', ['报销']],
];

function pad(n) {
  return String(n).padStart(2, '0');
}

function iso(y, m, d) {
  const dt = new Date(Number(y), Number(m) - 1, Number(d));
  if (dt.getFullYear() !== Number(y) || dt.getMonth() !== Number(m) - 1 || dt.getDate() !== Number(d)) return null;
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

function shiftDay(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

function yuanToCents(raw) {
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const [a, b = ''] = raw.split('.');
  const cents = Number(a) * 100 + Number((b + '00').slice(0, 2));
  if (!Number.isInteger(cents) || cents <= 0 || cents > 999999999) return null;
  return cents;
}

function takeDate(text, today) {
  let rest = text;
  let occurredOn = today;
  const ymd = rest.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/);
  if (ymd) {
    occurredOn = iso(ymd[1], ymd[2], ymd[3]) || today;
    rest = rest.replace(ymd[0], ' ');
  } else {
    const md = rest.match(/(\d{1,2})月(\d{1,2})日?/);
    if (md) {
      occurredOn = iso(today.slice(0, 4), md[1], md[2]) || today;
      rest = rest.replace(md[0], ' ');
    } else if (rest.includes('前天')) {
      occurredOn = shiftDay(today, -2);
      rest = rest.replace('前天', ' ');
    } else if (rest.includes('昨天')) {
      occurredOn = shiftDay(today, -1);
      rest = rest.replace('昨天', ' ');
    } else if (rest.includes('今天')) {
      rest = rest.replace('今天', ' ');
    }
  }
  return { occurredOn, rest };
}

function classify(phrase, categories) {
  const exact = categories.filter((c) => c.name === phrase);
  if (exact.length === 1) return { kind: exact[0].kind, category: exact[0], guessed: false };
  let best = null;
  const lower = phrase.toLowerCase();
  for (const [kind, name, words] of DICT) {
    for (const word of words) {
      if (lower.includes(word.toLowerCase()) && (!best || word.length > best.word.length)) {
        best = { kind, name, word };
      }
    }
  }
  if (!best) {
    const fallback = categories.find((c) => c.kind === 'expense' && c.name === '其他')
      || categories.find((c) => c.kind === 'expense');
    return { kind: 'expense', category: fallback || null, guessed: true };
  }
  const category = categories.find((c) => c.name === best.name && c.kind === best.kind)
    || categories.find((c) => c.kind === best.kind)
    || null;
  return { kind: best.kind, category, guessed: false };
}

function collect(rest) {
  const found = [];
  const used = [];
  const wordFirst = /([A-Za-z\u4e00-\u9fa5]{1,12})\s*(\d+(?:\.\d{1,2})?)/g;
  let match;
  while ((match = wordFirst.exec(rest))) {
    found.push({ phrase: match[1], amount: match[2], index: match.index, length: match[0].length });
    used.push([match.index, match.index + match[0].length]);
  }
  const leftover = rest.split('').map((ch, i) => used.some(([a, b]) => i >= a && i < b) ? ' ' : ch).join('');
  const numFirst = /(\d+(?:\.\d{1,2})?)\s*([A-Za-z\u4e00-\u9fa5]{1,12})/g;
  while ((match = numFirst.exec(leftover))) {
    found.push({ phrase: match[2], amount: match[1], index: match.index, length: match[0].length });
  }
  found.sort((a, b) => a.index - b.index);
  return found;
}

export function parseBookText(text, { today, categories }) {
  const raw = String(text || '').trim();
  if (!raw) return { error: '先写一点内容，比如「午饭 35」。', items: [] };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today || '')) return { error: '日期不对。', items: [] };

  const { occurredOn, rest } = takeDate(raw, today);
  const cleaned = rest
    .replace(/支出|收入|花了|花费|收到|入账|人民币/g, ' ')
    .replace(/[元块钱￥¥,，]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const hits = collect(cleaned);
  if (!hits.length) return { error: '没认出金额。试着说「午饭 35」或「咖啡18 奶茶15」。', items: [] };

  const items = [];
  for (const hit of hits) {
    const amountCents = yuanToCents(hit.amount);
    if (!amountCents) continue;
    const { kind, category, guessed } = classify(hit.phrase, categories);
    if (!category) continue;
    items.push({
      kind,
      amountCents,
      categoryId: category.id,
      categoryName: category.name,
      categoryIcon: category.icon || '',
      note: hit.phrase === category.name ? '' : hit.phrase,
      occurredOn,
      guessed,
    });
  }
  if (!items.length) return { error: '金额没认出来。', items: [] };
  return { items };
}
