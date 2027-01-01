// 世界紀事（game/結算/世界紀事.md）：每行「- 第 N 天｜地點｜發生了什麼｜旁人看得到什麼｜來自誰｜#編號｜級:地點/地區/世界｜接:#前事｜（跨線）進入或改寫 ○○ 第 n 天」
const fs = require('fs'), path = require('path');
const file = require('./data').file('世界紀事.md');
const LINE = /^- 第 (\d+) 天｜/;

function read() {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8').replace(/\r/g, ''); } catch {}
  return text.split('\n').filter(l => LINE.test(l)).map(l => {
    // 編號、級、接可能出現在任何位置（舊行不一定有「旁人看得到」「來自誰」）
    const e = { day: +l.match(LINE)[1], id: 0, level: '地點', follows: [] };
    const parts = l.split('｜').slice(1).filter(f => {
      if (/^#\d+$/.test(f)) e.id = +f.slice(1);
      else if (f.startsWith('級:')) e.level = f.slice(2);
      else if (f.startsWith('接:')) e.follows = (f.match(/\d+/g) || []).map(Number);
      else return true;
    });
    const [place = '', what = '', seen = '', who = '', ...cross] = parts;
    return Object.assign(e, { place, what, seen, who, cross });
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

// 某角色在某地某天該知道的事：世界級全部、地區級限同地區、地點級限同地點（都是別人的），
// 再沿前後關係把整串帶出來。串裡比他晚的事標成「已定的未來」。
function relevant(name, day, here, locate, { direct = 20, linked = 20 } = {}) {
  const all = read(), byId = new Map(all.filter(e => e.id).map(e => [e.id, e])), now = day + 3;
  const hit = e => {
    if (e.level === '世界') return true;
    const at = here && locate(e.place);
    return !!at && (e.level === '地區' ? at.region === here.region : at.place === here.place);
  };
  // 舊行的來源有時只寫名字前段（落月／落月隨山隱）
  const own = e => e.who && name.startsWith(e.who);
  const seeds = all.filter(e => !own(e) && e.day <= now && hit(e)).slice(-direct);
  const next = new Map();
  for (const e of all) for (const f of e.follows) next.set(f, [...(next.get(f) || []), e.id]);
  const got = new Set(seeds), walk = step => {
    const queue = [...seeds], seen = new Set();
    while (queue.length) for (const id of step(queue.shift())) {
      const e = byId.get(id);
      if (e && !seen.has(id)) { seen.add(id); got.add(e); queue.push(e); }
    }
  };
  walk(e => e.follows);
  walk(e => next.get(e.id) || []);
  const extra = [...got].filter(e => !seeds.includes(e)).sort((a, b) => Math.abs(a.day - day) - Math.abs(b.day - day)).slice(0, linked);
  return [...seeds, ...extra].sort((a, b) => a.day - b.day || a.id - b.id).map(e => [
    `- #${e.id} 第 ${e.day} 天`, e.level, e.place, e.what, e.seen, e.who,
    ...(e.follows.length ? ['接 ' + e.follows.map(f => '#' + f).join(',')] : []), ...e.cross,
    ...(e.day > now ? ['【已定的未來：不可寫進劇情，也不可寫出矛盾】'] : []),
  ].join('｜'));
}

module.exports = { read, sort, relevant };
