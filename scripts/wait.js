// Claude 用：等介面送來新的訊息。
//   node scripts/wait.js               有未處理訊息就印出並結束（沒有就一直等，並讓介面顯示「Claude 在線」）
//   node scripts/wait.js --done 1,2 "回覆"  把訊息標為已處理，附上給作者看的回覆
const fs = require('fs'), path = require('path');
const dir = process.env.REVIEW_DIR || path.join(__dirname, '..', 'review');
fs.mkdirSync(dir, { recursive: true });
const inbox = path.join(dir, 'inbox.json'), hb = path.join(dir, '.heartbeat');
const read = () => { try { return JSON.parse(fs.readFileSync(inbox, 'utf8')); } catch { return []; } };
const a = process.argv.slice(2);

if (a[0] === '--done') {
  const ids = a[1].split(',').map(Number), list = read();
  for (const it of list) if (ids.includes(it.n)) Object.assign(it, { done: true, reply: a[2] || '', doneAt: new Date().toISOString() });
  fs.writeFileSync(inbox, JSON.stringify(list, null, 2) + '\n');
} else {
  const tick = () => {
    fs.writeFileSync(hb, String(Date.now()));
    const pending = read().filter(x => !x.done);
    if (pending.length) { console.log(JSON.stringify(pending, null, 2)); try { fs.unlinkSync(hb); } catch {} process.exit(0); }
  };
  tick();
  setInterval(tick, 1500);
  process.on('SIGINT', () => { try { fs.unlinkSync(hb); } catch {} process.exit(0); });
}
