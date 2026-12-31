const clock = require('./clock');
// 旅人足跡：別人在「你接下來這一天」走到哪裡。地點記在 game/結算/足跡.json（不公開），
// 只把對齊天數的地點寫進角色資料，看不到別人更後面的事。
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', '..', 'game', '結算', '足跡.json');

const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
const at = (points, day) => points.filter(p => p[0] <= day).pop()?.[1] || null;

// 發布時檔案裡有 place 就記下來（地點沒變不重複記）
function record(id, name, day, place) {
  if (!place) return;
  const all = read(), me = all[id] ||= { name, points: [] };
  me.points = me.points.filter(p => p[0] !== day);
  if (at(me.points, day) !== place) me.points.push([day, place]);
  me.points.sort((a, b) => a[0] - b[0]);
  fs.writeFileSync(file, JSON.stringify(all, null, 1));
}

// players：overview 的結果。回傳每個角色該看到的內容
function views(players) {
  const all = read();
  const done = new Map(players.map(x => [x.player.id, clock.now(x.player.state, x.story.length)]));
  return players.filter(x => all[x.player.id]).map(({ player }) => {
    const day = done.get(player.id) + 1; // 故事天數
    const label = (id, o) => o.name === id ? players.find(x => x.player.id === id).player.name : o.name;
    const others = Object.entries(all).filter(([id]) => id !== player.id && done.has(id))
      .map(([id, o]) => done.get(id) >= day ? { name: label(id, o), place: at(o.points, day) } : { name: label(id, o), reached: done.get(id) });
    return { player, trail: { day, here: at(all[player.id].points, day - 1), others } };
  });
}

module.exports = { record, views };
