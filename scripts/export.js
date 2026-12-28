// 產生對外的靜態網頁到 docs/。只放正典（source + canon），不含提案、問題、決策紀錄。
// 用法：node scripts/export.js
const fs = require('fs'), path = require('path');
const { build, root } = require('./lib/world');

const out = path.join(root, 'docs');
const rd = p => { try { return fs.readFileSync(path.join(root, p), 'utf8').replace(/\r/g, ''); } catch { return ''; } };

const W = build();

// 正典檔：沒有二級標題的整份當一個條目；名稱太籠統的，前面加上檔案標題
for (const f of fs.readdirSync(path.join(root, 'canon')).filter(f => f.endsWith('.md') && f !== 'README.md')) {
  const text = rd('canon/' + f), title = (text.match(/^#\s+(.+)/m) || [, f.replace('.md', '')])[1].trim();
  const mine = W.entries.filter(e => e.kind === 'canon' && e.file === '正典／' + f);
  if (!mine.length) W.entries.push({ key: W.entries.length, name: title, kind: 'canon', file: '正典／' + f, id: '', aliases: [], body: text.replace(/^#\s+.*\n/, '').trim() });
  else if (/^(背景介紹|地域分佈|成因|其他用途)/.test(mine[0].name)) for (const e of mine) if (!e.name.startsWith(title)) e.name = title + '：' + e.name;
}
const hidden = new Set(rd('site-hidden.txt').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#')));
const kept = W.entries.filter(e => !hidden.has(e.name));
const remap = new Map(kept.map((e, i) => [e.key, i]));

const FILE = f => f.replace(/\.txt$/, '').replace(/^正典／.*/, '補充設定');
const entries = kept.map((e, i) => ({ key: i, name: e.name, kind: e.kind, file: FILE(e.file), id: e.id, body: e.body, aliases: e.aliases }));
const nodes = entries.map(e => ({ key: e.key, name: e.name, kind: e.kind }));
const links = W.links.filter(([a, b]) => remap.has(a) && remap.has(b)).map(([a, b]) => [remap.get(a), remap.get(b)]);
const rel = {};
for (const [k, v] of Object.entries(W.rel)) {
  const [a, b] = k.split('>').map(Number);
  if (remap.has(a) && remap.has(b)) rel[remap.get(a) + '>' + remap.get(b)] = v;
}

// 公開更新紀錄
const byName = new Map();
for (const e of entries) if (!byName.has(e.name)) byName.set(e.name, e.key);
const updates = [], missing = [];
for (const l of rd('changelog.md').split('\n')) {
  const m = l.match(/^-\s*(\d{4}-\d\d-\d\d)｜(新增|修訂)｜([^｜]+)｜(.+)$/);
  if (!m) continue;
  const key = byName.get(m[3].trim());
  if (key === undefined) { missing.push(m[3]); }
  updates.push({ date: m[1], type: m[2], name: m[3].trim(), text: m[4].trim(), key: key ?? null });
}

const intro = rd('source/幻想世界簡介.txt').split(/^## /m).slice(1).map(s => { const i = s.indexOf('\n'); return { q: s.slice(0, i).trim(), a: s.slice(i + 1).trim() }; });
const start = ['世界', '世界核', '世界法則', '想子', '靈子', '印子', '概念', '靈體', '魔素', '魔法', '潛因', '生命體種類（應有九類目前缺一）']
  .map(n => byName.get(n)).filter(k => k !== undefined);

const data = { entries, nodes, links, rel, updates, intro, start, built: new Date().toISOString().slice(0, 10) };

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'data.json'), JSON.stringify(data));
for (const f of ['index.html', 'site.js', 'adventure.js']) fs.copyFileSync(path.join(__dirname, 'site', f), path.join(out, f));
fs.writeFileSync(path.join(out, 'site.css'), fs.readFileSync(path.join(__dirname, 'app', 'app.css'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'site', 'site.css'), 'utf8'));
// 檔名後面加內容雜湊，改版後瀏覽器不會繼續用暫存的舊檔
const stamp = f => f + '?v=' + require('crypto').createHash('sha1').update(fs.readFileSync(path.join(out, f))).digest('hex').slice(0, 8);
const page = fs.readFileSync(path.join(out, 'index.html'), 'utf8').replace(/(href|src)="(site\.css|site\.js|adventure\.js)"/g, (m, k, f) => `${k}="${stamp(f)}"`);
// 開著的分頁靠版本號發現網頁更新了
const ver = require('crypto').createHash('sha1').update(page).digest('hex').slice(0, 8);
fs.writeFileSync(path.join(out, 'index.html'), page.replace('<title>', `<meta name="ver" content="${ver}">\n<title>`));
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ v: ver }));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.writeFileSync(path.join(out, 'game-config.json'), rd('game/config.json') || '{ "endpoint": "" }\n');

console.log(`已輸出 docs/：${entries.length} 個條目（隱藏 ${W.entries.length - kept.length}），${links.length} 條關聯，${updates.length} 則更新`);
if (missing.length) console.log('更新紀錄裡找不到的條目名：' + missing.join('、'));
const miss2 = start.length;
console.log(`導讀入口 ${miss2} 個`);
