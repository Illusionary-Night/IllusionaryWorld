// 把專案資料整理成介面用的結構：條目、關係圖、問題、提案、決策。只讀，不改任何檔案。
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const rd = p => { try { return fs.readFileSync(path.join(root, p), 'utf8').replace(/\r/g, ''); } catch { return ''; } };
const ls = (d, re) => { try { return fs.readdirSync(path.join(root, d)).filter(f => re.test(f)).map(f => d + '/' + f); } catch { return []; } };
const jread = (p, d) => { try { return JSON.parse(rd(p)); } catch { return d; } };

const clean = s => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[{}*`]/g, '').replace(/[（(].*$/, '').trim();

// 依標題層級切段
function byHeading(text, level, skip, cutAtSub) {
  const out = []; let cur = null;
  for (const l of text.split('\n')) {
    const m = l.match(/^(#{1,6})\s+(.*)$/);
    if (m && m[1].length <= level) {
      if (cur) out.push(cur);
      cur = null;
      if (m[1].length === level && !(skip && skip.test(m[2].trim()))) cur = { name: clean(m[2]), body: [] };
      continue;
    }
    if (cur) { if (cutAtSub && m) { out.push(cur); cur = null; } else cur.body.push(l); }
  }
  if (cur) out.push(cur);
  return out.filter(e => e.name).map(e => ({ name: e.name, body: e.body.join('\n').trim() }));
}

// 一頁一條目的檔案（魔物圖鑑、異界魔域）
function pages(text, kind, file) {
  const out = [];
  for (const p of text.replace(/\f/g, '').split(/^(?=---\n(?:title|tags|disqus):)/m)) {
    let title = '', body = p;
    const fm = p.match(/^\s*---\n([\s\S]*?)\n---\n/);
    if (fm) { title = ((fm[1].match(/^title:[ \t]*(.*)$/m) || [])[1] || '').trim(); body = p.slice(fm[0].length); }
    const heads = [...body.matchAll(/^#{1,3}\s+(.*)$/gm)].map(m => clean(m[1])).filter(h => h && !/^(編號|別名|別稱|影響等級|傳說故事|背景介紹)/.test(h));
    const id = (body.match(/編號\s*[：:]?\s*([A-Z]\d{4})/) || [])[1] || '';
    const name = heads[0] || title || id;
    if (!name || !body.trim() || body.trim().length < 20) continue;
    out.push({ name, kind, file, id, body: body.trim(), title });
  }
  return out;
}

function loadEntries() {
  const E = [];
  const src = f => rd('source/' + f);
  E.push(...pages(src('魔物圖鑑.txt'), 'species', '魔物圖鑑.txt'));
  E.push(...pages(src('異界魔域.txt'), 'region', '異界魔域.txt'));
  const enc = src('百科辭典.txt');
  for (const e of byHeading(enc, 3)) E.push({ ...e, kind: 'term', file: '百科辭典.txt', id: '' });
  for (const e of byHeading(enc, 2, /^[ㄅ-ㄩ]$|^百科辭典$/, true)) E.push({ ...e, kind: 'term', file: '百科辭典.txt', id: '' });
  for (const e of byHeading(src('法則問答.txt'), 2)) E.push({ ...e, kind: 'rule', file: '法則問答.txt', id: '' });
  E.push(...pages(src('術式.txt'), 'spell', '術式.txt'));
  const spell = src('法術概論.txt');
  for (const e of byHeading(spell, 1, /^法術概論$/)) E.push({ ...e, kind: 'spell', file: '法術概論.txt', id: '' });
  for (const e of byHeading(spell, 3)) E.push({ ...e, kind: 'spell', file: '法術概論.txt', id: '' });
  for (const f of ls('canon', /\.md$/).filter(f => !/README/.test(f)))
    for (const e of byHeading(rd(f), 2)) E.push({ ...e, kind: 'canon', file: f.replace('canon/', '正典／'), id: '' });
  E.forEach((e, i) => { e.key = i; e.aliases = [...e.name.split(/[．・]/), e.title || ''].filter(a => a.length > 1 && a !== e.name); });
  return E;
}

function loadIssues() {
  const out = [];
  let sec = '';
  for (const l of rd('issues.md').split('\n')) {
    const h = l.match(/^##\s+(.+)/);
    if (h) { sec = h[1].trim(); continue; }
    const m = l.match(/^\|\s*([^|]+?)\s*\|\s*(.+?)\s*\|\s*$/);
    if (m && m[1] !== '項目' && !/^-+$/.test(m[1])) out.push({ id: sec + '-' + (out.length + 1), kind: sec === '矛盾' ? 'rift' : 'gap', title: m[1], text: m[2] });
  }
  return out;
}

function loadProposals(want = '待審') {
  return ls('proposals', /^P\d+.*\.md$/).map(f => {
    const t = rd(f);
    const sec = {};
    for (const s of t.split(/^## /m).slice(1)) { const i = s.indexOf('\n'); sec[s.slice(0, i).trim()] = s.slice(i + 1).trim(); }
    const list = s => (s || '').split('\n').filter(x => /^\s*[-*\d]/.test(x)).map(x => x.replace(/^\s*(?:[-*]|\d+\.)\s*/, ''));
    return {
      id: (path.basename(f).match(/^P\d+/) || [''])[0], file: f, title: (t.match(/^#\s+(.+)/) || [, f])[1],
      status: (t.match(/狀態：\s*(.+)/) || [, ''])[1].trim(), type: (t.match(/類型：\s*(.+)/) || [, ''])[1].trim(),
      ask: sec['要你決定的事'] || '', content: sec['內容'] || '', basis: list(sec['依據原文']), added: list(sec['新增的設定']), doubts: list(sec['衝突與疑慮']),
    };
  }).filter(p => p.status.startsWith(want));
}

function loadDecisions() {
  return rd('decisions.md').split('\n').map(l => l.match(/^\|\s*(\d{4}-\d\d-\d\d)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/)).filter(Boolean).map(m => ({ date: m[1], text: m[2], by: m[3] })).reverse();
}

function loadReport() {
  return [...rd('report.md').matchAll(/^##\s+(.+?)（(\d+)）/gm)].map(m => ({ name: m[1], n: +m[2] }));
}

function build() {
  const entries = loadEntries();
  const issues = loadIssues();
  const variants = jread('scripts/variants.json', []);

  // 名稱 → 條目
  const byName = new Map();
  for (const e of entries) if (!byName.has(e.name)) byName.set(e.name, e.key);
  for (const e of entries) for (const a of e.aliases) if (!byName.has(a)) byName.set(a, e.key);
  for (const e of entries) if (e.id && !byName.has(e.id)) byName.set(e.id, e.key);
  for (const g of variants) { const hit = g.map(w => byName.get(w)).find(k => k !== undefined); if (hit !== undefined) for (const w of g) if (!byName.has(w)) byName.set(w, hit); }

  // 關係：明確的連結與【名詞】
  const edges = new Set(), ghosts = new Map();
  for (const e of entries) {
    if (e.kind === 'canon') continue;
    for (const m of e.body.matchAll(/\[([^\]\n]{1,14})\]\((\/[^)]*)\)|【([^】\n]{1,14})】/g)) {
      const w = (m[1] || m[3]).replace(/\s/g, '');
      const seg = m[2] ? decodeURIComponent(m[2].split('/').pop()) : '';
      const k = byName.has(w) ? byName.get(w) : byName.get(seg);
      if (k !== undefined) { if (k !== e.key) edges.add(Math.min(k, e.key) + '|' + Math.max(k, e.key)); }
      else if (m[1]) { if (!ghosts.has(w)) ghosts.set(w, { name: w, from: [] }); ghosts.get(w).from.push(e.key); }
    }
  }
  const nodes = entries.map(e => ({ key: e.key, name: e.name, kind: e.kind }));
  const gh = [...ghosts.values()].map((g, i) => ({ key: entries.length + i, name: g.name, kind: 'ghost', from: [...new Set(g.from)] }));
  const links = [...edges].map(s => s.split('|').map(Number));
  for (const g of gh) for (const f of g.from) links.push([f, g.key]);

  // 每條關係的出處：哪一頁、哪個小節、旁邊那句話
  const rel = {};
  const clean = s => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*>`]/g, '').replace(/^\s*[-\d.]+\s*/, '').trim();
  for (const e of entries) {
    if (e.kind === 'canon') continue;
    const lines = e.body.split('\n');
    let section = '';
    lines.forEach((line, i) => {
      const head = line.match(/^\s*(#{1,6})\s+(.*)$/);
      const hits = [...line.matchAll(/\[([^\]\n]{1,14})\]\((\/[^)]*)\)|【([^】\n]{1,14})】/g)];
      if (head && !hits.length) section = clean(head[2]);
      for (const m of hits) {
        const w = (m[1] || m[3]).replace(/\s/g, '');
        const k = byName.has(w) ? byName.get(w) : byName.get(m[2] ? decodeURIComponent(m[2].split('/').pop()) : '');
        const g = k === undefined ? gh.find(x => x.name === w) : null;
        const to = k !== undefined ? k : g?.key;
        if (to === undefined || to === e.key) continue;
        let text = clean(line);
        const bare = text.replace(w, '').replace(/[\s【】<>]/g, '').length < 4; // 整行只有連結時，往下取一句
        if (bare) { text = ''; for (const next of lines.slice(i + 1, i + 4)) { if (/^\s*(#|:::|---)/.test(next)) break; if (next.trim()) { text = clean(next); break; } } }
        const list = rel[e.key + '>' + to] ||= [];
        if (!list.some(x => x.section === section)) list.push({ section, text: text.slice(0, 80) });
      }
    });
  }

  // 問題對到條目
  const names = entries.filter(e => e.name.length > 1 && e.kind !== 'canon');
  for (const is of issues) {
    const inItem = names.filter(e => is.title.includes(e.name)).map(e => e.key);
    const inText = names.filter(e => is.text.includes(e.name)).map(e => e.key);
    is.entries = (inItem.length ? [...inItem, ...inText.filter(k => !inItem.includes(k)).slice(0, 3)] : inText.slice(0, 4));
    if (!is.entries.length) { const g = gh.find(x => is.title.includes(x.name) || is.text.includes(x.name)); if (g) is.entries = [g.key]; }
  }

  return { nodes: [...nodes, ...gh], links, entries: entries.map(({ key, name, kind, file, id, body, aliases }) => ({ key, name, kind, file, id, body, aliases })), issues, report: loadReport(), rel };
}

function signature() {
  const files = [...ls('source', /\.txt$/), ...ls('canon', /\.md$/), 'issues.md', 'report.md', 'scripts/variants.json'];
  return files.map(f => { try { return fs.statSync(path.join(root, f)).mtimeMs; } catch { return 0; } }).join('-');
}

module.exports = { build, signature, loadProposals, loadDecisions, root, jread };
