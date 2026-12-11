// 產生條目索引 index.md 與機械檢查報告 report.md。用法：node scripts/check.js
// 只能找出形式上的問題；設定之間意思是否矛盾，仍要靠閱讀
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const files = d => fs.existsSync(path.join(root, d))
  ? fs.readdirSync(path.join(root, d)).filter(f => /\.(md|txt)$/.test(f) && f !== 'README.md').map(f => d + '/' + f) : [];

const sources = files('source'), canon = files('canon'), proposals = files('proposals');
const all = [...sources, ...canon].map(f => ({ f, t: read(f).replace(/\r|\f/g, '').replace(/^[ \t]+/gm, '') }));
const variants = JSON.parse(read('scripts/variants.json'));

// ---- 條目索引 ----
const entries = [];
for (const { f, t } of all) {
  const re = /編號\s*[：:]?\s*([A-Z]\d{4})/g;
  let m;
  while ((m = re.exec(t))) {
    const before = t.slice(Math.max(0, m.index - 300), m.index);
    const heads = [...before.matchAll(/(?:^|[\s-])#{1,2}\s+(?!#)\[?([^\s\[\]#:（(]+)/g)].map(x => x[1])
      .filter(n => !/^(編號|別稱|別名|影響等級|背景介紹)/.test(n));
    entries.push({ id: m[1], name: heads.pop() || '（無法判讀）', file: f });
  }
}
entries.sort((a, b) => a.id.localeCompare(b.id));

const report = [];
const section = (title, rows) => report.push(`## ${title}（${rows.length}）`, '', ...(rows.length ? rows.map(r => '- ' + r) : ['無']), '');

const byId = {};
for (const e of entries) (byId[e.id] = byId[e.id] || []).push(e);
section('重複的編號', Object.entries(byId).filter(([, v]) => v.length > 1).map(([id, v]) => `${id}：${v.map(e => e.name).join('、')}`));

const gaps = [];
for (const p of [...new Set(entries.map(e => e.id[0]))]) {
  const n = entries.filter(e => e.id[0] === p).map(e => +e.id.slice(1));
  for (let i = 1; i <= Math.max(...n); i++) if (!n.includes(i)) gaps.push(p + String(i).padStart(4, '0'));
}
section('缺號', gaps);

// ---- 名稱寫法 ----
const count = (s, w) => s.split(w).length - 1;
section('名稱寫法不一', variants.flatMap(group => {
  const hits = group.map(w => [w, all.reduce((n, x) => n + count(x.t, w), 0)]).filter(([, n]) => n);
  return hits.length > 1 ? [hits.map(([w, n]) => `${w}×${n}`).join('、')] : [];
}));

// ---- 名詞定義 ----
const defined = new Set(all.flatMap(x => [...x.t.matchAll(/^#{2,3}\s+([^\n]+)$/gm)].flatMap(m => {
  const h = m[1].trim();
  return [h, ...h.split(/[．・]/)];
})));
const used = {};
for (const x of all) for (const m of x.t.matchAll(/【([^】]{1,14})】/g)) {
  const w = m[1].replace(/\s/g, '');
  used[w] = (used[w] || 0) + 1;
}
section('用【】標記但沒有同名標題的名詞', Object.entries(used).filter(([w]) => !defined.has(w)).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w}（出現 ${n} 次）`));

// ---- 被連結但沒有條目的名稱 ----
const names = new Set(entries.map(e => e.name));
const linked = {};
for (const x of all) for (const m of x.t.matchAll(/\[([^\]\n]{1,12})\]\(\//g)) (linked[m[1]] = linked[m[1]] || new Set()).add(path.basename(x.f, path.extname(x.f)));
section('有連結但圖鑑沒有同名條目', Object.entries(linked).filter(([w]) => !names.has(w) && !defined.has(w)).map(([w, v]) => `${w}（見 ${[...v].join('、')}）`));

// ---- 空章節 ----
const empty = [];
for (const { f, t } of all) {
  const lines = t.split('\n').map(s => s.trim()).filter(x => x && !/^(:::|---|\{%)/.test(x));
  lines.forEach((l, i) => {
    // 下一行是同級或更高級的標題，代表這個標題底下沒有東西
    const h = l.match(/^(#{2,4})\s+(.+)$/), n = (lines[i + 1] || '# ').match(/^(#{1,4})(\s|$)/);
    if (h && n && n[1].length <= h[1].length && !/^([ㄅ-ㄩ]$|\[|編號|影響等級|別名|別稱)/.test(h[2])
      && !/^##\s+\[?(編號|別稱|別名|傳說故事)/.test(lines[i + 1] || '')) empty.push(`${path.basename(f)}：${h[2]}`);
  });
}
section('只有標題沒有內文的小節', empty);

// ---- 提案格式 ----
const bad = [];
let pending = 0;
for (const f of proposals) {
  const t = read(f);
  for (const need of ['狀態：', '## 依據原文', '## 新增的設定', '## 衝突與疑慮']) if (!t.includes(need)) bad.push(`${f} 缺「${need}」`);
  if (/狀態：\s*待審/.test(t)) pending++;
}
section('提案格式問題', bad);

fs.writeFileSync(path.join(root, 'index.md'), ['# 條目索引', '', '由 `scripts/check.js` 產生，不要手改。', '', '| 編號 | 名稱 | 出處 |', '|---|---|---|',
  ...entries.map(e => `| ${e.id} | ${e.name} | ${e.file} |`), ''].join('\n'));
fs.writeFileSync(path.join(root, 'report.md'), ['# 機械檢查報告', '', '由 `scripts/check.js` 產生，不要手改。可能有誤判，使用前對照原文。', '',
  `條目 ${entries.length}；待審提案 ${pending}`, '', ...report].join('\n'));
console.log(`條目 ${entries.length}，待審提案 ${pending}`);
console.log(report.filter(l => l.startsWith('## ')).join('\n'));
