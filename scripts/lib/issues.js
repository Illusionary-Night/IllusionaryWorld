// 結算問題與暫停。問題一行一筆存在 問題.jsonl；暫停清單在 暫停.json（鍵是角色 id 或 all）。
const fs = require('fs'), data = require('./data');
const log = () => data.file('問題.jsonl'), held = () => data.file('暫停.json');

function add(entry) {
  fs.mkdirSync(data.dir, { recursive: true });
  fs.appendFileSync(log(), JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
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
module.exports = { add, list, paused, pause, resume, isPaused };
