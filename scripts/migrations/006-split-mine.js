// 一個歸錯地方的小位置移到正確的地點。地名是主持資料，這裡只放指紋
const fs = require('fs'), crypto = require('crypto');
const data = require('../lib/data'), issues = require('../lib/issues');
const h = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const SPOT = '4942fc52247f', TO = 'ffaeff86c50e';

module.exports = async (api, log) => {
  const file = data.file('地圖資料.json');
  if (!fs.existsSync(file)) return;
  const map = JSON.parse(fs.readFileSync(file, 'utf8'));
  const to = Object.keys(map.places).find(n => h(n) === TO), spot = Object.keys(map.alias).find(n => h(n) === SPOT);
  if (!to || !spot) return issues.add({ id: 'host', kind: '地圖修正', what: '要移的小位置對不上', handled: '沒有改動' });
  for (const p of Object.values(map.places)) if (p.spots) p.spots = p.spots.filter(s => s !== spot);
  map.places[to].spots = [...(map.places[to].spots || []), spot];
  map.alias[spot] = to;
  fs.writeFileSync(file, JSON.stringify(map, null, 1));
  log('小位置已移');
};
