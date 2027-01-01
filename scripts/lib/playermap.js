// 玩家地圖：完整的地點圖在 game/結算/地圖資料.json（不公開），每個角色只拿到走過和聽過的部分。
const fs = require('fs'), path = require('path'), worldlog = require('./worldlog');
const dir = path.join(__dirname, '..', '..', 'game', '結算');
const load = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } };

// data：地圖資料；points：足跡 [[第幾次, 地點名]]
// own：角色自己到過的具體位置寫法（足跡和自己留下的紀事）
function view(data, id, points, own = []) {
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
  // 小位置只給自己到過的；路上的描述不算一個位置
  const spots = {};
  for (const raw of [...(points || []).map(p => p[1]), ...own]) {
    const place = data.alias[raw];
    if (place && visited.has(place) && !/往|路上|車路|途中/.test(raw)) (spots[place] = spots[place] || new Set()).add(raw);
  }
  return {
    here: trail.at(-1) || null,
    places: Object.entries(data.places).filter(([n]) => known(n)).map(([name, p]) =>
      visited.has(name) ? { name, x: p.x, y: p.y, region: p.region, seen: 1, note: p.note, ...(spots[name] ? { spots: [...spots[name]] } : {}) }
        : { name, x: p.x, y: p.y, region: p.region, seen: 0 }),
    // 沒走過的路只在常路上才看得到，避免洩漏別人走出來的路
    roads: data.roads.filter(r => known(r.a) && known(r.b) && (r.common || (visited.has(r.a) && visited.has(r.b))))
      .map(({ common, ...r }) => ({ ...r, seen: visited.has(r.a) && visited.has(r.b) ? 1 : 0 })),
  };
}

function views(players) {
  const data = load('地圖資料.json'), feet = load('足跡.json') || {};
  if (!data) return [];
  const log = worldlog.read();
  return players.map(({ player }) => {
    const own = log.filter(e => e.who && player.name.startsWith(e.who)).map(e => e.place);
    return { player, map: view(data, player.id, feet[player.id]?.points, own) };
  }).filter(x => x.map);
}

module.exports = { view, views };
