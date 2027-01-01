// 角色筆記分三塊：身上（整塊重寫）、手上的事（了結的收起）、知道的事（按地點分組，「通用」到哪都帶）。
const EMPTY = () => ({ now: [], todo: [], know: {} });
const fail = m => { throw new Error('結算檔：memo.' + m); };

// change：{now?, todo?:{add,done:[{text,result}]}, know?:{add:[字串|{place,text}], remove:[子字串]}}
function applyMemo(memo, change, place) {
  const m = { ...EMPTY(), ...JSON.parse(JSON.stringify(memo || {})) };
  if (change.now) m.now = change.now;
  for (const text of change.todo?.add || []) if (!m.todo.some(t => t.text === text)) m.todo.push({ text });
  for (const d of change.todo?.done || []) {
    const hit = m.todo.filter(t => !t.result && t.text.includes(d.text));
    if (hit.length !== 1 || !d.result) fail(`todo.done「${d.text}」要剛好對到一件沒了結的事，並寫 result（對到 ${hit.length} 件）`);
    hit[0].result = d.result;
  }
  for (const d of change.know?.remove || []) {
    const hits = Object.entries(m.know).flatMap(([g, list]) => list.filter(x => x.includes(d)).map(x => [g, x]));
    if (hits.length !== 1) fail(`know.remove「${d}」要剛好對到一則（對到 ${hits.length} 則）`);
    const [g, x] = hits[0];
    m.know[g] = m.know[g].filter(y => y !== x);
    if (!m.know[g].length) delete m.know[g];
  }
  for (const item of change.know?.add || []) {
    const group = item.place || place || '通用', text = item.text || item;
    if (!(m.know[group] || []).includes(text)) m.know[group] = [...(m.know[group] || []), text];
  }
  return m;
}

// 主持讀的版本：沒了結的事，加上目前地點、鄰近地點和通用的知識
function forGM(memo, places) {
  const m = { ...EMPTY(), ...memo };
  return {
    now: m.now, todo: m.todo.filter(t => !t.result).map(t => t.text),
    know: Object.fromEntries(Object.entries(m.know).filter(([g]) => g === '通用' || places.includes(g))),
  };
}

module.exports = { applyMemo, forGM };
