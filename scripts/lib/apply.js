const { applyMemo } = require('./memo'), slots = require('./slots');
// 把 Claude 交回的「這次變了什麼」套到角色狀態上。Claude 不重寫整包狀態。
const LISTS = { concepts: null, skills: 'name', insight: 'name', observe: 'concept', people: 'name', promises: 'text', bag: 'name', research: 'title', guesses: 'text', recipes: 'name', words: 'word' };
const ALLOWED = ['id', 'sent', 'title', 'place', 'days', 'text', 'report', 'set', 'note', 'memo', 'ask', 'hints', 'upsert', 'remove', 'conceptInfo', 'base', 'chronicle', 'gm', 'issues', 'bonus', 'slots'];
const HEALTH = ['完好', '輕傷', '重傷', '瀕死', '死亡'];
const fail = m => { throw new Error('結算檔：' + m); };

function validate(r) {
  const unknown = Object.keys(r).filter(k => !ALLOWED.includes(k));
  if (unknown.length) fail('不認得的欄位 ' + unknown.join('、'));
  for (const k of ['id', 'title', 'place', 'text', 'report']) if (typeof r[k] !== 'string' || !r[k].trim()) fail('缺 ' + k);
  if (!Number.isInteger(r.days) || r.days < 0 || r.days > 60) fail('days 要是 0～60 的整數');
  const length = r.text.replace(/\s/g, '').length;
  if (length < 500) fail(`劇情只有 ${length} 字，要 500 字以上`);
  if (!Array.isArray(r.hints) || r.hints.length !== 3 || !r.hints.every(h => h.label && h.goal && h.plan)) fail('hints 要三組，各有 label、goal、plan');
  if (!Array.isArray(r.ask)) fail('缺 ask');
  for (const [k, v] of Object.entries(r.set || {})) {
    if (k === 'health') { if (!HEALTH.includes(v)) fail('health 要是 ' + HEALTH.join('、')); }
    else if (k === 'mana' || k === 'stamina') { if (!Number.isInteger(v) || v < 0 || v > 10) fail(k + ' 要是 0～10'); }
    else fail('set 只能改 health、mana、stamina');
  }
  for (const part of ['upsert', 'remove']) for (const k of Object.keys(r[part] || {})) if (!(k in LISTS)) fail(`${part} 不能改 ${k}`);
}

// prev：伺服器上原本的狀態
function apply(prev, r, day, place) {
  validate(r);
  const state = JSON.parse(JSON.stringify(prev || {}));
  Object.assign(state, r.set || {});
  for (const [k, key] of Object.entries(LISTS)) {
    const drop = r.remove?.[k] || [], put = r.upsert?.[k] || [];
    if (!drop.length && !put.length) continue;
    let list = state[k] || [];
    const name = x => key ? x[key] : x;
    const missing = drop.filter(d => !list.some(x => name(x) === d));
    if (missing.length) fail(`remove.${k} 找不到 ${missing.join('、')}`);
    list = list.filter(x => !drop.includes(name(x)));
    for (const item of put) {
      if (key && !item[key]) fail(`upsert.${k} 缺 ${key}`);
      const i = list.findIndex(x => name(x) === name(item));
      if (i < 0) list.push(k === 'guesses' ? { status: '未試', day, ...item } : item);
      else list[i] = key ? { ...list[i], ...item } : item;
    }
    state[k] = list;
  }
  const held = slots.update(prev || {}, state, r.slots);
  if (held) state.slots = held;
  // 已分三塊的角色只收 memo；還沒有任何筆記的角色直接用 memo
  if (r.note && state.memo) fail('這個角色的筆記已分三塊，改用 memo');
  if (r.memo) {
    if (state.note && !state.memo) fail('舊筆記還沒搬成三塊，先搬再用 memo');
    state.memo = applyMemo(state.memo, r.memo, place);
  }
  if (r.note) {
    let lines = (state.note || '').split('\n').filter(Boolean);
    for (const d of r.note.remove || []) {
      const hit = lines.filter(l => l.includes(d));
      if (hit.length !== 1) fail(`note.remove「${d}」要剛好對到一行（對到 ${hit.length} 行）`);
      lines = lines.filter(l => l !== hit[0]);
    }
    state.note = lines.concat(r.note.add || []).join('\n');
  }
  if (r.conceptInfo) state.conceptInfo = { ...state.conceptInfo, ...r.conceptInfo };
  state.ask = r.ask;
  state.hints = r.hints;
  if (state.base) {
    // 只算這一次的收支不沿用
    const { spend: _s, extra: _e, ...kept } = state.base;
    state.base = { ...kept, ...(r.base || {}), days: r.days };
  } else if (r.base) state.base = { ...r.base, days: r.days };
  return state;
}

module.exports = { apply, validate };
