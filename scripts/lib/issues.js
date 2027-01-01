// 結算問題與暫停。問題一行一筆存在 問題.jsonl；暫停清單在 暫停.json（鍵是角色 id 或 all）。
const fs = require('fs'), crypto = require('crypto'), data = require('./data');
const log = () => data.file('問題.jsonl'), held = () => data.file('暫停.json');

function add(entry) {
  fs.mkdirSync(data.dir, { recursive: true });
  fs.appendFileSync(log(), JSON.stringify({ uid: crypto.randomUUID(), at: new Date().toISOString(), ...entry }) + '\n');
}

// 還沒傳到後台的送上去；傳成功才記下，失敗下次再送
const sent = () => data.file('問題已傳.json');
const uidOf = e => e.uid || crypto.createHash('sha1').update(JSON.stringify(e)).digest('hex').slice(0, 32);
async function sync(call) {
  let done = [];
  try { done = JSON.parse(fs.readFileSync(sent(), 'utf8')); } catch {}
  const has = new Set(done), todo = list().map(e => ({ ...e, uid: uidOf(e) })).filter(e => !has.has(e.uid));
  for (let i = 0; i < todo.length; i += 50) {
    const items = todo.slice(i, i + 50);
    await call({ op: 'report', items });
    done.push(...items.map(e => e.uid));
    fs.writeFileSync(sent(), JSON.stringify(done));
  }
  return todo.length;
}
function list() {
  try { return fs.readFileSync(log(), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; }
}
function paused() {
  try { return JSON.parse(fs.readFileSync(held(), 'utf8')); } catch { return {}; }
}
function write(map) {
  fs.mkdirSync(data.dir, { recursive: true });
  fs.writeFileSync(held(), JSON.stringify(map, null, 1));
}
const pause = (id, reason) => write({ ...paused(), [id]: reason || '手動暫停' });
function resume(id) { const map = paused(); delete map[id]; write(map); }
const isPaused = id => { const map = paused(); return !!(map.all || map[id]); };
module.exports = { add, sync, list, paused, pause, resume, isPaused };
