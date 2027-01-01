// 資料轉換：scripts/migrations/ 裡的腳本各跑一次，跑過的記在主持資料夾。
// 每支匯出 async (api, log)，中途失敗會整支重跑，所以要能重複執行。
// 改到角色狀態的轉換，要一併更新 lib/guard 的快照，否則下次發布會被當成狀態倒退。
const fs = require('fs'), path = require('path'), data = require('./data');
const dir = path.join(__dirname, '..', 'migrations');

async function migrate(api, log) {
  const record = data.file('資料轉換.json');
  let done = [];
  try { done = JSON.parse(fs.readFileSync(record, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort()) {
    if (done.includes(name)) continue;
    log('資料轉換', name);
    await require(path.join(dir, name))(api, log);
    done.push(name);
    fs.mkdirSync(data.dir, { recursive: true });
    fs.writeFileSync(record, JSON.stringify(done));
  }
}

module.exports = { migrate };
