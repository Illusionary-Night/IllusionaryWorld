// 世界紀事（game/結算/世界紀事.md）：每行「- 第 N 天｜地點｜發生了什麼｜旁人看得到什麼｜來自誰｜（跨線）進入或改寫 ○○ 第 n 天」
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', '..', 'game', '結算', '世界紀事.md');
const LINE = /^- 第 (\d+) 天｜/;

function read() {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8').replace(/\r/g, ''); } catch {}
  return text.split('\n').filter(l => LINE.test(l)).map(l => {
    const [, place = '', what = '', seen = '', who = '', ...cross] = l.split('｜');
    return { day: +l.match(LINE)[1], place, what, seen, who, cross };
  });
}

// 把條目照天數排好，其他文字留在前面
function sort() {
  let text;
  try { text = fs.readFileSync(file, 'utf8').replace(/\r/g, ''); } catch { return; }
  const lines = text.split('\n');
  const head = lines.filter(l => !LINE.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trimEnd();
  const items = lines.filter(l => LINE.test(l)).sort((a, b) => a.match(LINE)[1] - b.match(LINE)[1]);
  fs.writeFileSync(file, head + '\n\n' + items.join('\n') + '\n');
}

module.exports = { read, sort };
