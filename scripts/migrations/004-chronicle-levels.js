// 只有當地少數人看到的紀事，從地區級降成地點級。比對天數、地點、內容的指紋，對不上就不動並回報
const fs = require('fs'), crypto = require('crypto'), data = require('../lib/data'), issues = require('../lib/issues');
const WANT = new Map([[44,"75feceaebee1"],[93,"7172faf81f94"],[212,"358124566f17"],[277,"b6d0c9c16cf6"],[278,"f256d469e47d"],[282,"5b6ec0805f67"],[307,"9c38fef3e702"],[308,"217838948af3"],[310,"aea0cf4c3bad"]]);
const mark = l => crypto.createHash('sha1').update(l.split('｜').slice(0, 3).join('｜')).digest('hex').slice(0, 12);

module.exports = async (api, log) => {
  const file = data.file('世界紀事.md');
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(data.file('世界紀事-分級前備份.md'), text);
  const done = [];
  const lines = text.split('\n').map(line => {
    const id = Number(line.match(/｜#(\d+)(?=｜|\r?$)/)?.[1]);
    if (!WANT.has(id) || mark(line) !== WANT.get(id) || !line.includes('｜級:地區')) return line;
    done.push(id);
    return line.replace('｜級:地區', '｜級:地點');
  });
  fs.writeFileSync(file, lines.join('\n'));
  const missed = [...WANT.keys()].filter(id => !done.includes(id));
  issues.add({ id: 'host', kind: '紀事分級', what: `降成地點級 ${done.length} 則${missed.length ? '；對不上沒改：#' + missed.join(' #') : ''}`, handled: '原檔備份在 世界紀事-分級前備份.md' });
  log('紀事分級', done.length, missed.join());
};
