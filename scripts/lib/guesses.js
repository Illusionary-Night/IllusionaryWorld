// 猜想本：玩家在「招式猜想」寫的東西，當天驗證不了的留著，之後再試。發布劇情時呼叫。
// state.guesses＝[{ text, status, need, day }]。status：未試、缺條件、部分成立、成立、不成立；
// need 只寫角色看得出來還缺什麼。結算檔沒寫 guesses 就沿用原本的。
function next(prev, given, action, day) {
  const list = (given || prev || []).map(x => ({ ...x }));
  const guess = (action?.extra?.guess || '').trim();
  if (guess && !list.some(x => x.text === guess)) list.push({ text: guess, status: '未試', day });
  return list.length ? list.slice(-20) : undefined;
}
module.exports = { next };
