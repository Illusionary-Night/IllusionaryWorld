// 一次寫完的結算：主機先把角色資料和規則備好，Claude 只回一份結算 JSON，不使用工具。
// 之後由 settle.js apply 套用（不需要 Claude）。比逐步查資料便宜很多。
const fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process');
const data = require('./data'), dice = require('./dice');
const { randomInt } = require('crypto');
const POOL = 10;
const root = path.join(__dirname, '..', '..');
const RULE_DIR = 'game/規則';
const MANIFEST = JSON.parse(fs.readFileSync(path.join(root, RULE_DIR, '清單.json'), 'utf8'));
// 每次都讀的檔；其餘依行動標籤（清單.json）附上，沒有標籤就不附
const rulesFor = (tags, health) => {
  const files = [...MANIFEST.每次都讀, ...(MANIFEST.依狀態附上?.[health] || [])];
  for (const t of tags || []) { const kind = String(t).split(':')[0]; const f = MANIFEST.標籤[kind]?.附上規則 || []; files.push(...f); }
  return [...new Set(files)].map(f => path.join(RULE_DIR, f).split(path.sep).join('/'));
};

// 角色資料照 settle.js context 的輸出（不叫 Claude）
function context(id) {
  return execFileSync(process.execPath, [path.join(root, 'scripts', 'settle.js'), 'context', id], { cwd: root, encoding: 'utf8', maxBuffer: 50e6 });
}

// 骰子由程式先擲好：P＝這次之前已擲、還沒結算的；Q＝待用的擲骰池。模型只能依序選用，不能自己編
function rollPool() { return Array.from({ length: POOL }, () => [randomInt(1, 7), randomInt(1, 7)]); }
function priorRolls(id) { return dice.pending(id); }
function diceText(prior, pool) {
  const p = prior.length ? prior.map((x, i) => `  P${i + 1}：${x.note || '擲骰'}，${x.d ? `點數 ${x.d[0]}＋${x.d[1]}` : ''} 總和 ${x.total}`).join('\n') : '  （沒有）';
  const q = pool.map((d, i) => `  Q${i + 1} = ${d[0]}＋${d[1]}`).join('\n');
  return `===== 擲骰（機器已先擲好，照用）=====
已擲、還沒結算的（P，必須全部依序用完）：
${p}
待用的擲骰池（Q，需要時依序用，用了幾個就列幾個）：
${q}

規則：
- 需要擲骰時只能用 P 和 Q 的數字，不能自己編、不能跳過。順序必須是 P1…P全部，接著 Q1、Q2…。
- 結算欄要單獨一行，照這個格式列出每一次用到的擲骰：「擲骰：Q1 2＋4」（P 也一樣寫「擲骰：P1 2＋4」）。數字必須和上面的 P 或 Q 一樣，順序照 rolls。沒擲骰就不寫這一行。
- 在 JSON 的 \`rolls\` 欄列出用過的，例如 [{"src":"P1","note":"…"},{"src":"Q1","note":"守缸擲骰"}]。沒用到擲骰就填 []。`;
}

function prompt(id, ctx, prior = priorRolls(id), pool = rollPool()) {
  const rules = rulesFor(JSON.parse(ctx).action?.tags, JSON.parse(ctx).state?.health).map(f => `\n\n===== ${f} =====\n` + fs.readFileSync(path.join(root, f), 'utf8')).join('');
  return `你是這個冒險的主持人。這次只做一件事：依下面的資料寫出這次行動的結算。

規則：
- **只回覆一份 JSON**，放在 \`\`\`json 區塊裡。不要說明，不要其他文字。
- 你**不能使用工具，也不能改任何檔案**。需要另外記的事、找不到的地點、規則空缺，都寫進 \`issues\`。
- \`id\` 和 \`sent\` 照 context 裡 action 的值原樣填。
- 格式照「結算格式.md」的結算檔欄位。劇情（text）500 字以上。
- 擲骰與裁定都照規則寫完。需要的規則與資料都已附上，不必再查。
${rules}

${diceText(prior, pool)}

===== 帳本格式 =====
base 裡的 lines、spend、extra、options、staff 一律寫成陣列，例如 spend: [{"what":"…","amount":35}]，不可以寫單一物件。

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

// 帳本欄位必須是陣列（ledger.js 的 sum() 只接受陣列）；單一物件會在發布時炸掉
const LEDGER_LISTS = ['lines', 'spend', 'extra', 'options', 'staff'];
function checkBase(base) {
  if (!base || typeof base !== 'object') return null;
  const bad = LEDGER_LISTS.filter(k => base[k] !== undefined && !Array.isArray(base[k]));
  return bad.length ? `帳本欄位要寫成陣列（[{...}]）：${bad.join('、')}` : null;
}

// 檢查 rolls：順序必須是全部 P 再接 Q1、Q2…；Q 的點數要在報告裡出現
function checkRolls(rolls, prior, pool, report) {
  const want = [...prior.map((_, i) => 'P' + (i + 1))];
  let k = 0, seenQ = false;
  for (const r of rolls) {
    const src = String(r.src || '');
    if (!/^[PQ]\d+$/.test(src)) return `rolls 的 src 不對：${src}`;
    if (src[0] === 'P') { if (seenQ || src !== want[k] || k >= prior.length) return `P 要在 Q 之前依序用：${src}`; k++; }
    else {
      seenQ = true;
      const n = Number(src.slice(1));
      if (n !== (rolls.filter(x => String(x.src)[0] === 'Q').indexOf(r) + 1) || n > pool.length) return `Q 要從 Q1 依序用：${src}`;
      const [a, b] = pool[n - 1];
      if (!String(report || '').includes(`${a}＋${b}`) && !String(report || '').includes(`${a}+${b}`)) return `結算欄沒有寫出 ${src} 的點數 ${a}＋${b}`;
    }
  }
  if (k !== prior.length) return `P 要全部用完（${k}／${prior.length}）`;
  return null;
}

// 失敗時保留模型原文與擲骰資料，方便之後查「為什麼對不上」。只寫檔，不影響結算
function keepFailure(job, reason, raw, prior, pool, parsed) {
  try {
    const dir = data.file('主機', '失敗');
    fs.mkdirSync(dir, { recursive: true });
    const name = `${job.id}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    fs.writeFileSync(path.join(dir, name), JSON.stringify({ at: new Date().toISOString(), id: job.id, sent: job.key, reason, prior, pool, parsed: parsed ?? null, raw: String(raw ?? '') }, null, 1));
  } catch (e) { /* 保存失敗不影響主流程 */ }
}

// 給 host.js 用：回傳和 runClaude 一樣的形狀
async function run(job, model = process.env.HOST_MODEL) {
  const ctx = context(job.id), prior = priorRolls(job.id), pool = rollPool();
  const r = await call(prompt(job.id, ctx, prior, pool), model);
  const used = { fresh: true, n: 1, turns: r.res?.num_turns || 0, ms: r.res?.duration_ms || 0, input: r.usage?.input_tokens || 0, write: r.usage?.cache_creation_input_tokens || 0, read: r.usage?.cache_read_input_tokens || 0, output: r.usage?.output_tokens || 0 };
  // 失敗時先保存模型原文與擲骰資料，方便查；回傳的內容不變
  const fail = (code, out, parsed) => { keepFailure(job, out, r.res?.result ?? r.out, prior, pool, parsed); return { code, out, used, blank: false }; };
  let settlement;
  try { settlement = parse(r.res?.result ?? ''); }
  catch (e) { const out = `回覆不是有效的 JSON：${e.message}\n${String(r.res?.result ?? r.out ?? '').slice(0, 500)}`; keepFailure(job, out, r.res?.result ?? r.out, prior, pool); return { code: 2, out, used, blank: r.blank }; }
  if (settlement.id !== job.id || settlement.sent !== job.key) return fail(3, `回覆的 id 或 sent 對不上（${settlement.id} ${settlement.sent}）`, settlement);
  const rolls = Array.isArray(settlement.rolls) ? settlement.rolls : [];
  delete settlement.rolls; // 不是結算檔的欄位，套用前拿掉
  const bad = checkRolls(rolls, prior, pool, settlement.report);
  if (bad) return fail(4, `擲骰對不上，沒有套用：${bad}`, settlement);
  const shape = checkBase(settlement.base);
  if (shape) return fail(5, `帳本格式不對，沒有套用：${shape}`, settlement);
  // 用到的 Q 先記進擲骰紀錄（要在發布前記，發布才會把它們標成已結算）
  for (const x of rolls.filter(x => String(x.src)[0] === 'Q')) {
    const [a, b] = pool[Number(String(x.src).slice(1)) - 1];
    dice.record({ id: job.id, note: x.note || '擲骰', total: a + b, d: [a, b], src: 'oneshot' });
  }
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
  const prior = priorRolls(id), pool = rollPool();
  const r = await call(prompt(id, context(id), prior, pool), model);
  const file = data.file('主機', '預覽', `${id}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let s = null;
  try { s = parse(r.res?.result ?? ''); } catch { }
  const bad = s ? checkRolls(Array.isArray(s.rolls) ? s.rolls : [], prior, pool, s.report) : 'JSON 解析失敗';
  fs.writeFileSync(file, JSON.stringify({ usage: r.usage, turns: r.res?.num_turns, result: r.res?.result ?? r.out, parsed: s, rollCheck: bad || 'OK' }, null, 1));
  return { file, ok: !!s, rollCheck: bad || 'OK', usage: r.usage, turns: r.res?.num_turns, title: s?.title, days: s?.days, length: String(s?.text || '').replace(/\s/g, '').length, issues: (s?.issues || []).length };
}

module.exports = { run, preview, context, prompt, parse, checkRolls, checkBase, rollPool };
