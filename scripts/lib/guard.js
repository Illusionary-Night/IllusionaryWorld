// 狀態倒退檢查：每次發布後記下角色狀態，下次發布前比對伺服器上的是否還是那一份。
// 不一樣代表有人在發布流程以外改過（例如試算表被舊版蓋回去），不能在上面繼續疊。
const fs = require('fs'), data = require('./data');
// 只比結算決定的欄位；迴響、足跡、地圖是程式另外補的
const KEYS = ['health', 'mana', 'stamina', 'concepts', 'skills', 'insight', 'observe', 'note', 'memo', 'people', 'promises', 'ask', 'hints', 'research', 'guesses', 'bag', 'conceptInfo', 'recipes', 'words', 'base', 'clock'];
const file = id => data.file('快照', id + '.json');
const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
const pick = state => Object.fromEntries(KEYS.filter(k => state[k] !== undefined).map(k => [k, stable(state[k])]));

function save(id, state) {
  fs.mkdirSync(data.file('快照'), { recursive: true });
  fs.writeFileSync(file(id), JSON.stringify(pick(state), null, 1));
}
// 回傳不一樣的欄位；還沒有紀錄回傳空清單
function check(id, state) {
  let kept;
  try { kept = JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { return []; }
  const now = pick(state);
  return KEYS.filter(k => JSON.stringify(kept[k]) !== JSON.stringify(now[k]));
}
module.exports = { save, check, KEYS };
