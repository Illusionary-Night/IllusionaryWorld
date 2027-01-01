// 擲骰與加值：加值由角色資料算，不靠記憶（規則草案「擲骰」）。
const slots = require('./slots');
const usageText = 'roll <角色id或名字> "<說明>" --招=<招式[:面向]，多個用逗號；沒用招填 無> [--弱點] [--加碼]';

function parseSkills(raw) {
  if (raw === undefined) throw new Error('缺 --招=。沒用招也要寫 --招=無\n' + usageText);
  const list = raw.split(/[,，、]/).map(x => x.trim()).filter(Boolean);
  if (!list.length) throw new Error('--招= 是空的\n' + usageText);
  return list.length === 1 && list[0] === '無' ? [] : list;
}

// 招式名稱，或招式說明裡的用法「名稱：」，都算已頓悟
const learned = (state, name) => (state.skills || []).some(k => k.name === name || String(k.desc || '').includes(name + '：'));

// used 的每一項是「招式」或「招式:面向」；面向不同的招式各算 +1
function bonus(state, used, weak, boost) {
  const names = used.map(x => x.split(/[:：]/)[0].trim());
  const unknown = names.filter(n => !learned(state, n));
  if (unknown.length) throw new Error(`還沒頓悟或打錯：${unknown.join('、')}。這個角色的招式：${(state.skills || []).map(k => k.name).join('、') || '（沒有）'}`);
  // 挑過手邊之後，不在手邊的招當新用法：沒有加值
  const hand = state.slots?.hand;
  const away = used.filter((x, i) => {
    const k = (state.skills || []).find(s => s.name === names[i] || String(s.desc || '').includes(names[i] + '：'));
    return hand && k && !slots.isBody(k) && !hand.includes(k.name);
  });
  const ready = used.filter(x => !away.includes(x)), aspects = ready.map(x => (x.split(/[:：]/)[1] || '').trim());
  const parts = [];
  if (ready.length) parts.push([ready.join('、'), Math.max(1, Math.min(2, new Set(aspects.filter(Boolean)).size))]);
  if (away.length) parts.push([`${away.join('、')}（不在手邊，照新用法算）`, 0]);
  if (weak) parts.push(['敵人弱點', 1]);
  if (String(state.health || '').includes('重傷')) parts.push(['重傷', -1]);
  const total = Math.min(2, parts.reduce((s, p) => s + p[1], 0)) + (boost ? 1 : 0);
  if (boost) parts.push(['加碼（另扣 3 點）', 1]);
  return { parts, total };
}

function format(label, d, b) {
  const total = d[0] + d[1] + b.total;
  const extra = b.parts.map(([n, v]) => `，${n} ${v > 0 ? '＋' : '−'}${Math.abs(v)}`).join('');
  return `${label} ${d[0]}＋${d[1]}${extra} ＝ ${total} ${total >= 12 ? '大成功（要給附加效果）' : total >= 10 ? '成功（沒有代價）' : total >= 7 ? '勉強成功（一個輕代價）' : total >= 5 ? '失敗（一個輕代價，給缺什麼的線索）' : '大失敗（一個重代價）'}`;
}

// 擲骰紀錄：擲骰.jsonl，一行一筆。發布後記一筆分隔，之後的擲骰算下一次結算的
const fs = require('fs'), data = require('./data');
const logFile = () => data.file('擲骰.jsonl');
function record(entry) {
  fs.mkdirSync(data.dir, { recursive: true });
  fs.appendFileSync(logFile(), JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
}
// 這個角色上次發布之後擲出的
function pending(id) {
  let lines = [];
  try { lines = fs.readFileSync(logFile(), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(x => x.id === id); } catch {}
  return lines.slice(lines.map(x => !!x.published).lastIndexOf(true) + 1);
}

module.exports = { usageText, parseSkills, bonus, format, record, pending };
