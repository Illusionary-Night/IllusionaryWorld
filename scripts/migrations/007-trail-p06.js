// p06 有兩筆足跡是用「第幾次結算」當天數，換算成故事天數
const fs = require('fs'), data = require('../lib/data'), issues = require('../lib/issues');

module.exports = async (api, log) => {
  const file = data.file('足跡.json');
  if (!fs.existsSync(file)) return;
  const all = JSON.parse(fs.readFileSync(file, 'utf8')), points = all.p06?.points || [];
  const a = points.find(p => p[0] === 83), b = points.find(p => p[0] === 84);
  if (!a || !b || !a[1].includes('灰井驛') || b[1] !== '灰井驛') return issues.add({ id: 'host', kind: '足跡修正', what: '要改的兩筆對不上', handled: '沒有改動' });
  a[0] = 84; a[1] = '往灰井驛的路上'; b[0] = 93;
  points.sort((x, y) => x[0] - y[0]);
  fs.writeFileSync(file, JSON.stringify(all, null, 1));
  log('足跡天數已改 p06');
};
