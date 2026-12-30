// 玩家地圖：完整的地點圖在 game/結算/地圖資料.json（不公開），每個角色只拿到走過和聽過的部分。
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', '..', 'game', '結算');
const load = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } };

// data：地圖資料；points：足跡 [[第幾次, 地點名]]
function view(data, id, points) {
  const node = name => data.places[name] ? name : data.alias[name] || null;
  const trail = (points || []).map(p => node(p[1])).filter(Boolean);
  const extra = data.known?.[id] || {};
  const visited = new Set([...trail, ...(extra.visited || [])]);
  if (!visited.size) return null;
  // 聽過：走過的地方經由大家都知道的路通到哪裡
  const heard = new Set(extra.heard || []);
  for (const r of data.roads) if (r.common) {
    if (visited.has(r.a)) heard.add(r.b);
    if (visited.has(r.b)) heard.add(r.a);
  }
  const known = n => visited.has(n) || heard.has(n);
  return {
    here: trail.at(-1) || null,
    places: Object.entries(data.places).filter(([n]) => known(n)).map(([name, p]) =>
      visited.has(name) ? { name, x: p.x, y: p.y, seen: 1, note: p.note } : { name, x: p.x, y: p.y, seen: 0 }),
    // 沒走過的路只在常路上才看得到，避免洩漏別人走出來的路
    roads: data.roads.filter(r => known(r.a) && known(r.b) && (r.common || (visited.has(r.a) && visited.has(r.b))))
      .map(({ common, ...r }) => ({ ...r, seen: visited.has(r.a) && visited.has(r.b) ? 1 : 0 })),
  };
}

function views(players) {
  const data = load('地圖資料.json'), feet = load('足跡.json') || {};
  if (!data) return [];
  return players.map(({ player }) => ({ player, map: view(data, player.id, feet[player.id]?.points) })).filter(x => x.map);
}

module.exports = { view, views };
