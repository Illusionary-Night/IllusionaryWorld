// 一次寫完的結算：主機先把角色資料和規則備好，Claude 只回一份結算 JSON，不使用工具。
// 之後由 settle.js apply 套用（不需要 Claude）。比逐步查資料便宜很多。
const fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process');
const data = require('./data');
const root = path.join(__dirname, '..', '..');
const RULES = ['game/自動結算.md', 'game/GM手冊.md', 'game/規則草案.md', 'game/新概念與法術.md'];

// 角色資料照 settle.js context 的輸出（不叫 Claude）
function context(id) {
  return execFileSync(process.execPath, [path.join(root, 'scripts', 'settle.js'), 'context', id], { cwd: root, encoding: 'utf8', maxBuffer: 50e6 });
}

function prompt(id, ctx) {
  const rules = RULES.map(f => `\n\n===== ${f} =====\n` + fs.readFileSync(path.join(root, f), 'utf8')).join('');
  return `你是這個冒險的主持人。這次只做一件事：依下面的資料寫出這次行動的結算。

規則：
- **只回覆一份 JSON**，放在 \`\`\`json 區塊裡。不要說明，不要其他文字。
- 你**不能使用工具，也不能改任何檔案**。需要另外記的事、找不到的地點、規則空缺，都寫進 \`issues\`。
- \`id\` 和 \`sent\` 照 context 裡 action 的值原樣填。
- 格式照「自動結算.md」的結算檔欄位。劇情（text）500 字以上。
- 擲骰與裁定都照規則寫完。需要的規則與資料都已附上，不必再查。
${rules}

===== 角色資料（settle.js context ${id}）=====
${ctx}`;
}

// 一次呼叫。model 沒給就用 claude 的預設
function call(text, model) {
  return new Promise(resolve => {
    const args = ['-p', '--output-format', 'json', '--tools', '', '--setting-sources', 'project', ...(model ? ['--model', model] : [])];
    const child = spawn('claude', args, { cwd: root, stdio: ['pipe', 'pipe', 'pipe'], timeout: 15 * 60e3 });
    let out = '', err = '';
    child.stdout.on('data', d => out += d);
    child.stderr.on('data', d => err += d);
    child.on('error', e => resolve({ code: -1, out: e.message, blank: true }));
    child.on('close', code => {
      let res = null;
      try { res = JSON.parse(out); } catch { }
      resolve({ code, res, usage: res?.usage, err, blank: !res?.usage });
    });
    child.stdin.end(text);
  });
}

// 從回覆取出 JSON：優先 ```json 區塊，其次整段
function parse(text) {
  const m = String(text).match(/```json\s*([\s\S]*?)```/);
  const raw = m ? m[1] : String(text).slice(String(text).indexOf('{'), String(text).lastIndexOf('}') + 1);
  return JSON.parse(raw);
}

// 給 host.js 用：回傳和 runClaude 一樣的形狀
async function run(job, model = process.env.HOST_MODEL) {
  const ctx = context(job.id);
  const r = await call(prompt(job.id, ctx), model);
  const used = { fresh: true, n: 1, turns: r.res?.num_turns || 0, ms: r.res?.duration_ms || 0, input: r.usage?.input_tokens || 0, write: r.usage?.cache_creation_input_tokens || 0, read: r.usage?.cache_read_input_tokens || 0, output: r.usage?.output_tokens || 0 };
  let settlement;
  try { settlement = parse(r.res?.result ?? ''); }
  catch (e) { return { code: 2, out: `回覆不是有效的 JSON：${e.message}\n${String(r.res?.result ?? r.out ?? '').slice(0, 500)}`, used, blank: r.blank }; }
  if (settlement.id !== job.id || settlement.sent !== job.key) return { code: 3, out: `回覆的 id 或 sent 對不上（${settlement.id} ${settlement.sent}）`, used, blank: false };
  const file = data.file('主機', '結算檔', `${job.id}-${String(job.key).slice(0, 8)}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settlement, null, 1));
  try {
    const out = execFileSync(process.execPath, [path.join(root, 'scripts', 'settle.js'), 'apply', file], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, out, used, blank: false };
  } catch (e) {
    return { code: e.status || 1, out: String(e.stdout || '') + String(e.stderr || e.message), used, blank: false };
  }
}

// 只預覽：照同樣的資料叫一次，結果存到 主機/預覽，不套用
async function preview(id, model = process.env.HOST_MODEL) {
  const r = await call(prompt(id, context(id)), model);
  const file = data.file('主機', '預覽', `${id}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let s = null;
  try { s = parse(r.res?.result ?? ''); } catch { }
  fs.writeFileSync(file, JSON.stringify({ usage: r.usage, turns: r.res?.num_turns, result: r.res?.result ?? r.out, parsed: s }, null, 1));
  return { file, ok: !!s, usage: r.usage, turns: r.res?.num_turns, title: s?.title, days: s?.days, length: String(s?.text || '').replace(/\s/g, '').length, issues: (s?.issues || []).length };
}

module.exports = { run, preview, context, prompt, parse };
