// 玩家每天填了什麼。後端只留最新一筆，所以 GM 取行動時在本機另存一份（game/結算/，不公開）。
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', '..', 'game', '結算', '行動紀錄.json');

const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };

// waiting 是 pull 回傳的清單；同一角色同一天以最後取到的為準
function save(waiting) {
  if (!waiting.length) return;
  const log = read();
  for (const { player, action: a } of waiting) {
    (log[player.id] ||= {})[a.day] = { goal: a.goal, plan: a.plan, experiment: a.experiment, ifs: a.ifs, extra: a.extra || {}, standing: player.standing || {} };
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(log, null, 1));
}

module.exports = { read, save };
