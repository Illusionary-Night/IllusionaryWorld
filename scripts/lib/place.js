// 三層地圖（地區 → 地點 → 小位置）。資料在 game/結算/地圖資料.json。
const fs = require('fs'), data = require('./data');
const file = () => data.file('地圖資料.json');
// 作者後來加的地點放在 地點增補.json，讀地圖時併進去
const load = () => {
  let map;
  try { map = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return null; }
  let add;
  try { add = JSON.parse(fs.readFileSync(data.file('地點增補.json'), 'utf8')); } catch { return map; }
  let changed = false;
  for (const [n, p] of Object.entries(add.places || {})) if (!map.places[n]) { map.places[n] = p; changed = true; }
  for (const r of add.roads || []) if (!map.roads.some(x => (x.a === r.a && x.b === r.b) || (x.a === r.b && x.b === r.a))) { map.roads.push(r); changed = true; }
  if (changed) fs.writeFileSync(file(), JSON.stringify(map, null, 1));
  return map;
};

// 開發好、角色可以進的地區。開新地區由作者決定，改這裡
const OPEN = ['晶骸荒漠', '迷霧山陵'];

// 作者核准的地點名單（主持資料）。有這個檔，名單外的地點不能發布
const approved = () => { try { return JSON.parse(fs.readFileSync(data.file('地點名單.json'), 'utf8')); } catch { return null; } };

// 把任意寫法歸到地點：{place, spot, region}；認不出回 null
function locate(text, map = load()) {
  if (!map || !text) return null;
  const s = String(text).trim();
  const place = map.places[s] ? s : map.alias[s]
    || Object.keys(map.places).filter(n => s.includes(n)).sort((a, b) => b.length - a.length)[0]
    // 併掉的舊地名出現在句子裡也認得
    || map.merged?.[Object.keys(map.merged).filter(n => s.includes(n)).sort((a, b) => b.length - a.length)[0]];
  return map.places[place] ? { place, spot: place === s ? '' : s, region: map.places[place].region || '' } : null;
}

// 記下新的小位置
function remember(text) {
  const map = load(), at = locate(text, map);
  if (!at || !at.spot || map.alias[at.spot]) return at;
  map.alias[at.spot] = at.place;
  const p = map.places[at.place];
  p.spots = [...new Set([...(p.spots || []), at.spot])];
  fs.writeFileSync(file(), JSON.stringify(map, null, 1));
  return at;
}

// 目前地點加上一段路就到的地點
function near(place, map = load()) {
  if (!map || !place) return [];
  return [place, ...map.roads.filter(r => r.a === place || r.b === place).map(r => r.a === place ? r.b : r.a)];
}

module.exports = { approved, OPEN, load, locate, near, remember };
