// 每次叫 Claude 的用量。主機記在 主機/用量.jsonl，傳到後台給觀測台看。
const fs = require('fs'), path = require('path'), crypto = require('crypto'), data = require('./data');
const log = () => data.file('主機', '用量.jsonl'), sent = () => data.file('主機', '用量已傳.json');

function add(entry) {
  fs.mkdirSync(path.dirname(log()), { recursive: true });
  fs.appendFileSync(log(), JSON.stringify({ uid: crypto.randomUUID(), at: new Date().toISOString(), ...entry }) + '\n');
}
function list() {
  try { return fs.readFileSync(log(), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; }
}
// 傳成功才記下，失敗下次再送
async function sync(call) {
  let done = [];
  try { done = JSON.parse(fs.readFileSync(sent(), 'utf8')); } catch {}
  const has = new Set(done), todo = list().filter(e => !has.has(e.uid));
  for (let i = 0; i < todo.length; i += 50) {
    const items = todo.slice(i, i + 50);
    await call({ op: 'usageAdd', items });
    done.push(...items.map(e => e.uid));
    fs.writeFileSync(sent(), JSON.stringify(done.slice(-5000)));
  }
}

const FIELDS = ['turns', 'ms', 'input', 'write', 'read', 'output'];
function total(items) {
  const t = { count: items.length, failed: items.filter(x => !x.ok).length, capped: items.filter(x => x.capped).length };
  for (const k of FIELDS) t[k] = items.reduce((n, x) => n + (x[k] || 0), 0);
  return t;
}
function summarize(items) {
  const group = key => Object.entries(items.reduce((m, x) => ((m[key(x)] ||= []).push(x), m), {}))
    .map(([name, list]) => ({ name, ...total(list) })).sort((a, b) => b.read - a.read);
  const weight = x => (x.input || 0) + (x.write || 0) * 1.25 + (x.read || 0) * 0.1 + (x.output || 0) * 5;
  return {
    all: total(items),
    byDay: group(x => String(x.at).slice(0, 10)).sort((a, b) => a.name < b.name ? 1 : -1),
    byWho: group(x => `${x.id} ${x.kind === 'question' ? '回答提問' : '結算'}`),
    bySession: group(x => x.fresh ? '開新對話' : '接續對話'),
    top: [...items].sort((a, b) => weight(b) - weight(a)).slice(0, 8),
  };
}
const line = t => `${t.count} 次（沒成 ${t.failed}，讀快取超標換對話 ${t.capped}）　平均每次：步數 ${Math.round(t.turns / t.count)}、新讀 ${Math.round(t.input / t.count)}、寫快取 ${Math.round(t.write / t.count)}、讀快取 ${Math.round(t.read / t.count)}、輸出 ${Math.round(t.output / t.count)}、${Math.round(t.ms / t.count / 1000)} 秒`;
function report(items) {
  if (!items.length) return '還沒有用量紀錄';
  const s = summarize(items);
  return ['全部：' + line(s.all), ...['byDay', 'byWho', 'bySession'].flatMap(k => ['', ...s[k].map(g => `${g.name}：${line(g)}`)])].join('\n');
}
// 讀快取超過這個數就結束這段對話（下一件開新的）
const READ_CAP = 2e6;
const capped = used => (used?.read || 0) > READ_CAP;
// 沒有回應（沒有用量、程式非正常結束）或訊息提到上限：視為額度用完，等一段時間再試，不算失敗
const limited = (out, code, blank) => /usage limit|rate limit|hit your limit/i.test(out || '') || (blank && code !== 0);
module.exports = { add, list, sync, summarize, report, READ_CAP, capped, limited };
