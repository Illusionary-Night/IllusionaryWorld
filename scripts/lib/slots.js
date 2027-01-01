// 概念格與招式格（規則草案「概念格與招式格」）。
// state.slots＝{ hand: 手邊招式名, sealed: 封存的概念, open: 目前可以免費重挑的種類 }
// 沒有 hand／sealed 表示玩家還沒挑，該種類暫不限制。
const CONCEPTS = 4, HAND = 6;
// 身體記得的不佔格
const isBody = k => !!k.body || /^(武藝|固骨)/.test(k.name);
const mind = list => (list || []).filter(k => !isBody(k)).map(k => k.name);
const fail = m => { throw new Error('結算檔：slots ' + m); };

// prev：套用前的狀態；state：套用招式、概念增減後的狀態；change：主持這次指定的 { hand?, sealed? }
function update(prev, state, change) {
  const next = JSON.parse(JSON.stringify(state.slots || {})), open = new Set(next.open || []);
  const names = mind(state.skills), before = mind(prev.skills);
  if (next.hand || (before.length <= HAND && names.length > HAND)) {
    const hand = (next.hand || before).filter(n => names.includes(n));
    for (const n of names.filter(n => !before.includes(n) && !hand.includes(n))) hand.length < HAND ? hand.push(n) : open.add('hand');
    next.hand = hand;
  }
  const all = state.concepts || [], was = prev.concepts || [];
  if (next.sealed || (was.length <= CONCEPTS && all.length > CONCEPTS)) {
    const sealed = (next.sealed || []).filter(n => all.includes(n));
    for (const n of all.filter(n => !was.includes(n)).reverse()) {
      if (all.length - sealed.length <= CONCEPTS) break;
      if (!sealed.includes(n)) { sealed.push(n); open.add('concept'); }
    }
    next.sealed = sealed;
  }
  if (change) {
    if (change.hand) {
      if (change.hand.length > HAND || change.hand.some(n => !names.includes(n))) fail(`hand 最多 ${HAND} 個，且要是佔格的招式`);
      next.hand = change.hand; open.delete('hand');
    }
    if (change.sealed) {
      if (change.sealed.some(n => !all.includes(n)) || all.length - change.sealed.length > CONCEPTS) fail(`sealed 之後手上最多 ${CONCEPTS} 個概念`);
      next.sealed = change.sealed; open.delete('concept');
    }
  }
  if (!next.hand && !next.sealed) return state.slots;
  next.open = [...open];
  return next;
}

module.exports = { CONCEPTS, HAND, isBody, update };
