// 晶骸荒漠的地點合併：小的降成第三層小位置。地名是主持資料，這裡只放指紋
const fs = require('fs'), crypto = require('crypto');
const data = require('../lib/data'), guard = require('../lib/guard'), issues = require('../lib/issues');
const h = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
// keep：併入的主地點指紋；name：要另立新名時的名字；at：新地點沿用誰的座標
const PLAN = [
 {
  "name": "西荒深處",
  "at": "8f46c7f7ccc9",
  "members": [
   "979ca2b5e2b4",
   "9c99a374292f",
   "8f46c7f7ccc9",
   "fbb3bb04f1a5"
  ]
 },
 {
  "name": "邊緣聚落",
  "at": "f99d96d80f4b",
  "members": [
   "f99d96d80f4b",
   "0637df1ce290",
   "f605fbb36736"
  ]
 },
 {
  "keep": "9b47c87cc8fa",
  "members": [
   "27e24abe04c7"
  ]
 },
 {
  "keep": "c9dada0a678c",
  "members": [
   "84c046088c31"
  ]
 },
 {
  "keep": "8257c6565c37",
  "members": [
   "ab20f28a67db"
  ]
 },
 {
  "keep": "fdd6b8a6b0d3",
  "members": [
   "515bd511f437"
  ]
 }
];

module.exports = async (api, log) => {
  const file = data.file('地圖資料.json');
  if (!fs.existsSync(file)) return;
  const raw = fs.readFileSync(file, 'utf8'), map = JSON.parse(raw);
  fs.writeFileSync(data.file('地圖資料-合併前備份.json'), raw);
  const byHash = new Map(Object.keys(map.places).map(n => [h(n), n]));
  const moved = {}, missed = [];
  for (const group of PLAN) {
    const names = group.members.map(m => byHash.get(m)).filter(Boolean);
    const target = group.name || byHash.get(group.keep);
    if (!target || names.length !== group.members.length) { missed.push(group.name || group.keep); continue; }
    const all = group.name ? names : [target, ...names];
    const inside = map.roads.filter(r => all.includes(r.a) && all.includes(r.b)).map(r => `${r.a}到${r.b}${r.days}（水：${r.water}）`);
    const notes = names.map(n => `${n}：${map.places[n].note || ''}`);
    const spots = all.flatMap(n => [...(map.places[n]?.spots || []), ...(n === target ? [] : [n])]);
    const base = map.places[target] || { ...map.places[byHash.get(group.at)] };
    // 併掉的描述和路程只給主持人（玩家只看 note），免得看到別人才找到的地方
    if (group.name) base.note = '';
    base.detail = [base.detail, ...notes, inside.length ? '裡面的路程：' + inside.join('；') : ''].filter(Boolean).join(' ');
    base.spots = [...new Set(spots)];
    for (const n of names) { moved[n] = target; delete map.places[n]; }
    map.places[target] = base;
  }
  const to = n => moved[n] || n;
  for (const k of Object.keys(map.alias)) map.alias[k] = to(map.alias[k]);
  Object.assign(map.alias, moved);
  map.merged = { ...map.merged, ...moved };
  const seen = new Set();
  // 常走的路排前面，同一對地點只留一條
  map.roads = map.roads.map(r => ({ ...r, a: to(r.a), b: to(r.b) })).sort((x, y) => !!y.common - !!x.common)
    .filter(r => { const k = [r.a, r.b].sort().join('|'); if (r.a === r.b || seen.has(k)) return false; seen.add(k); return true; });
  for (const who of Object.values(map.known || {})) for (const k of Object.keys(who)) who[k] = [...new Set(who[k].map(to))];
  fs.writeFileSync(file, JSON.stringify(map, null, 1));

  // 角色筆記「知道的事」按地點分組，併掉的組搬到主地點。memo 在防呆快照裡，原本一致的要一起更新
  const { players } = await api({ op: 'overview' });
  for (const { player } of players) {
    const s = player.state, know = s.memo?.know;
    if (!know || !Object.keys(know).some(g => moved[g])) continue;
    const next = {};
    for (const [g, list] of Object.entries(know)) next[to(g)] = [...new Set([...(next[to(g)] || []), ...list])];
    const memo = { ...s.memo, know: next }, clean = !guard.check(player.id, s).length;
    await api({ op: 'patch', id: player.id, patch: { memo } });
    if (clean) guard.save(player.id, { ...s, memo });
    log('筆記地名已併', player.id);
  }
  issues.add({ id: 'host', kind: '地點合併', what: `併掉 ${Object.keys(moved).length} 個地點${missed.length ? `；有 ${missed.length} 組對不上沒併` : ''}`, handled: '原檔備份在 地圖資料-合併前備份.json' });
  log('地點合併', Object.keys(moved).length, missed.length);
};
