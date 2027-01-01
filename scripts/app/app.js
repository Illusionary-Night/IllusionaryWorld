'use strict';
// ---------- 基礎 ----------
const $ = (s, r = document) => r.querySelector(s);
const h = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const KIND = {
  species: ['物種', '#6cc2a8'], region: ['地區', '#6aa7e8'], term: ['百科名詞', '#cfc9bd'], rule: ['法則問答', '#b79df0'],
  spell: ['法術', '#f0a35e'], canon: ['正典修訂', '#f5e08a'], ghost: ['尚無條目', '#8f8d87'],
};
const TASK = { 矛盾偵測: '查矛盾', 內容補全: '補全', 創意開發: '創意開發' };
let W = null, L = null, byName = new Map(), backlinks = new Map(), issuesOf = new Map();

function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2200); }
// 所有操作先暫存，按「送出全部」才一次送給 Claude
let outbox = JSON.parse(localStorage.getItem('outbox') || '[]'), outOpen = false;
const saveOut = () => localStorage.setItem('outbox', JSON.stringify(outbox));
const staged = key => outbox.find(x => x.key === key);
function stage(type, payload, label, key) {
  outbox = outbox.filter(x => x.key !== key);
  outbox.push({ type, payload, label, key });
  saveOut(); toast('已暫存，還沒送出'); rerender();
}
function unstage(key) { outbox = outbox.filter(x => x.key !== key); saveOut(); rerender(); }
function rerender() {
  renderOutbar();
  if (current === 'review' || current === 'tasks') renderLiveParts();
  else if (current === 'issues') route(true);
}
async function flush() {
  if (!outbox.length) return;
  const r = await fetch('/api/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: outbox.map(({ type, payload }) => ({ type, payload })) }) });
  if (!r.ok) { toast('送出失敗'); return; }
  const n = outbox.length;
  outbox = []; outOpen = false; saveOut();
  toast(`已送出 ${n} 項，` + (L?.online ? 'Claude 在線，馬上處理' : 'Claude 上線時會處理'));
  await refreshLive(); rerender();
}
function renderOutbar() {
  const bar = $('#outbar');
  if (!outbox.length) { bar.style.display = 'none'; return; }
  bar.style.display = 'block';
  bar.replaceChildren(
    outOpen ? h('ul', {}, outbox.map(x => h('li', {}, h('span', { class: 'tag mute' }, LABEL[x.type] || x.type), h('span', { class: 'grow' }, x.label), h('button', { class: 'ghost', onclick: () => unstage(x.key) }, '移除')))) : null,
    h('div', { class: 'row' }, h('b', { class: 'grow' }, `待送出 ${outbox.length} 項`),
      h('button', { class: 'ghost', onclick: () => { outOpen = !outOpen; renderOutbar(); } }, outOpen ? '收起' : '檢視'),
      h('button', { class: 'ghost', onclick: () => { if (confirm('清空所有暫存？')) { outbox = []; saveOut(); rerender(); } } }, '清空'),
      h('button', { class: 'fill', onclick: flush }, '送出全部')));
}
const answeredBy = q => (L?.inbox || []).find(x => x.type === 'answers' && !x.cancelled && x.payload.batch === L.questions.batch && x.payload.answers.some(a => a.id === q.id));
const pendingOf = (type, pred) => (L?.inbox || []).find(x => !x.done && x.type === type && pred(x.payload));

// ---------- 資料 ----------
function indexWorld() {
  byName = new Map(); backlinks = new Map(); issuesOf = new Map();
  for (const e of W.entries) if (!byName.has(e.name)) byName.set(e.name, e.key);
  for (const e of W.entries) for (const a of e.aliases || []) if (!byName.has(a)) byName.set(a, e.key);
  for (const e of W.entries) if (e.id && !byName.has(e.id)) byName.set(e.id, e.key);
  for (const n of W.nodes) if (n.kind === 'ghost' && !byName.has(n.name)) byName.set(n.name, n.key);
  for (const [a, b] of W.links) { (backlinks.get(b) || backlinks.set(b, []).get(b)).push(a); (backlinks.get(a) || backlinks.set(a, []).get(a)).push(b); }
  for (const is of W.issues) for (const k of is.entries) (issuesOf.get(k) || issuesOf.set(k, []).get(k)).push(is);
}
async function refreshWorld() { W = await (await fetch('/api/world')).json(); indexWorld(); }
let liveSig = '';
async function refreshLive() {
  L = await (await fetch('/api/live')).json();
  detectNew();
  if (W && L.sig !== W.sig) { await refreshWorld(); route(true); }
  renderChrome();
  const sig = JSON.stringify([L.inbox, L.questions, L.proposals, L.shelved, L.decisions]);
  if (sig === liveSig) return;
  liveSig = sig;
  if (current === 'tasks' || current === 'review') renderLiveParts();
  else if (current === 'issues' || current === 'log') route(true);
}

// ---------- 外框 ----------
const VIEWS = [['sky', '關係圖'], ['review', '待審'], ['codex', '圖鑑'], ['issues', '問題'], ['tasks', '指令'], ['log', '紀錄'], ['play', '冒險']];
let current = '';
function openCount() {
  const q = L?.questions?.questions?.length || 0;
  const open = (L?.questions?.questions || []).filter(x => !answeredBy(x)).length;
  return open + (L?.proposals?.length || 0);
}
function renderChrome() {
  if (!L) return;
  const nav = $('#nav');
  nav.replaceChildren(...VIEWS.map(([k, t]) => {
    const a = h('a', { href: '#/' + k, class: k === current ? 'on' : '' }, t);
    if (k === 'review' && openCount()) a.append(h('span', { class: 'badge' }, openCount()));
    return a;
  }));
  const wait = (L.inbox || []).filter(x => !x.done).length;
  $('#status').replaceChildren(...[h('span', { class: 'dot' + (L.online ? ' on' : '') }),
    L.online ? 'Claude 在線' : 'Claude 離線（訊息會保留）', wait ? h('span', { class: 'tag mute' }, `${wait} 則等待處理`) : null].filter(Boolean));
}

// ---------- 路由 ----------
function route(force) {
  if (!W || !L) return;
  const [, view = 'sky', arg] = location.hash.split('/');
  const v = VIEWS.find(x => x[0] === view) ? view : 'sky';
  if (!force && v === current && v !== 'codex' && v !== 'sky' && v !== 'play') return;
  stopSky();
  current = v;
  const main = $('#main');
  main.replaceChildren();
  ({ sky: viewSky, review: viewReview, codex: viewCodex, issues: viewIssues, tasks: viewTasks, log: viewLog, play: viewPlay })[v](main, arg);
  renderChrome();
}
window.addEventListener('hashchange', () => route());
const go = hash => { location.hash = hash; };

// ---------- 簡易 Markdown ----------
function resolve(w, url) {
  w = w.replace(/\s/g, '');
  if (byName.has(w)) return byName.get(w);
  if (url) { try { const s = decodeURIComponent(url.split('/').pop()); if (byName.has(s)) return byName.get(s); } catch {} }
  return undefined;
}
function inline(text) {
  const out = [];
  for (const part of text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]*\)|【[^】]+】)/)) {
    if (!part) continue;
    let m;
    if ((m = part.match(/^\*\*([^*]+)\*\*$/))) out.push(h('strong', {}, m[1]));
    else if ((m = part.match(/^\[([^\]]+)\]\(([^)]*)\)$/))) out.push(ref(m[1], m[1], m[2]));
    else if ((m = part.match(/^【([^】]+)】$/))) out.push(ref(part, m[1]));
    else out.push(part);
  }
  return out;
}
function ref(label, name, url) {
  const k = resolve(name, url);
  if (k === undefined) return url ? h('span', { class: 'miss', title: '尚無此條目' }, label) : label;
  return h('a', { class: 'ref', onclick: () => go('#/codex/' + k) }, label);
}
function md(text) {
  const box = h('div', { class: 'doc' });
  let list = null;
  for (const raw of text.split('\n')) {
    const l = raw.trimEnd();
    if (/^(:::|---|\{%)/.test(l.trim()) || !l.trim()) { list = null; continue; }
    let m;
    if ((m = l.match(/^(#{3,6})\s+(\[[^\]]+\]\([^)]*\))\s*$/))) { list = null; let c = box.lastChild; if (!c || !c.classList || !c.classList.contains('chips')) { c = h('div', { class: 'chips' }); box.append(c); } c.append(...inline(m[2]).map(x => x.nodeType ? (x.classList.add('chip'), x) : x)); continue; }
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) { list = null; box.append(h('h' + Math.min(4, Math.max(2, m[1].length + 1)), {}, inline(m[2].replace(/^編號\s*/, '編號 ')))); continue; }
    if ((m = l.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/))) {
      const ord = /^\s*\d/.test(l);
      if (!list || list.tagName !== (ord ? 'OL' : 'UL')) { list = h(ord ? 'ol' : 'ul'); box.append(list); }
      list.append(h('li', {}, inline(m[1]))); continue;
    }
    list = null;
    const last = box.lastChild;
    if (last && last.tagName === 'P' && !/[。！？」）]$/.test(last.textContent)) last.append(...inline(l));
    else box.append(h('p', {}, inline(l)));
  }
  return box;
}

// ---------- 關係圖 ----------
// 一次看一個條目。有明確連結的按類型分組並寫出出處；只在內文提到名字的，收成一排名字。
let skyLast = null;
function stopSky() {}
const plain = n => n.replace(/（.*$/, '');

const GROUPS = [
  ['region', '地區'], ['species', '物種'], ['rule', '法則問答'], ['term', '百科名詞'], ['spell', '法術'], ['canon', '正典修訂'], ['ghost', '提到了但還沒有條目'],
];

function neighbours(k) {
  const out = new Map();
  const add = (j, tag) => { if (j === k) return; (out.get(j) || out.set(j, []).get(j)).push(tag); };
  for (const [key, list] of Object.entries(W.rel)) {
    const [a, b] = key.split('>').map(Number);
    if (a === k) for (const x of list) add(b, { dir: '→', ...x });
    if (b === k) for (const x of list) add(a, { dir: '←', ...x });
  }
  const names = [W.nodes[k].name, ...(W.entries[k]?.aliases || [])].filter(n => n.length > 1);
  for (const e of W.entries) {
    if (e.key === k || out.has(e.key)) continue;
    const inOther = names.find(n => e.body.includes(n));
    const inMine = e.name.length > 1 && W.entries[k]?.body.includes(e.name);
    if (inOther || inMine) add(e.key, { weak: true });
  }
  return out;
}

function skySearch() {
  const box = h('div', { class: 'sky-results' });
  const input = h('input', { type: 'search', placeholder: '換一個條目：輸入名稱…', oninput: e => {
    const q = e.target.value.trim();
    box.replaceChildren(...(q ? W.nodes.filter(n => n.name.includes(q)).slice(0, 12).map(n => h('span', { class: 'chip', onclick: () => go('#/sky/' + n.key) }, h('i', { style: `background:${KIND[n.kind][1]}` }), plain(n.name))) : []));
  }, onkeydown: e => { if (e.key === 'Enter') box.querySelector('.chip')?.click(); } });
  return h('div', { class: 'sky-search' }, input, box);
}

function viewSky(main, arg) {
  const k = arg !== undefined && W.nodes[+arg] ? +arg : skyLast != null && W.nodes[skyLast] ? skyLast : null;
  const page = h('div', { class: 'page' });
  main.append(page);
  const chip = n => h('span', { class: 'chip', onclick: () => go('#/sky/' + n.key) }, h('i', { style: `background:${KIND[n.kind][1]}` }), plain(n.name));
  if (k == null) {
    const count = W.nodes.map(() => 0);
    for (const [a, b] of W.links) { count[a]++; count[b]++; }
    const troubled = [...new Set(W.issues.flatMap(i => i.entries))].map(i => W.nodes[i]);
    page.append(h('div', { class: 'wrap' }, h('h1', {}, '關係圖'), h('p', { class: 'sub' }, '挑一個條目，看它和哪些設定相連。寫新設定前可以先看會牽動什麼。'), skySearch(),
      h('h3', {}, '有矛盾或缺漏的'), h('div', { class: 'chips' }, troubled.length ? troubled.map(chip) : h('span', { class: 'muted' }, '沒有')),
      h('h3', {}, '地區'), h('div', { class: 'chips' }, W.nodes.filter(n => n.kind === 'region').map(chip)),
      h('h3', {}, '關係最多的'), h('div', { class: 'chips' }, [...W.nodes].sort((a, b) => count[b.key] - count[a.key]).slice(0, 16).map(chip))));
    return;
  }
  skyLast = k;
  const node = W.nodes[k], entry = W.entries[k], problems = issuesOf.get(k) || [], near = neighbours(k);
  const strong = [...near].filter(([, t]) => t.some(x => !x.weak)), weak = [...near].filter(([, t]) => t.every(x => x.weak));
  const card = ([j, tags]) => {
    const n = W.nodes[j], real = tags.filter(t => !t.weak);
    const labels = [...new Set(real.map(t => (t.section || '內文') + ' ' + t.dir))].slice(0, 3);
    const text = real.find(t => t.text)?.text.replace(/\]\([^)]*\)?/g, '').replace(/[\[*|]/g, ' ').replace(/ {2,}/g, ' ').trim();
    return h('div', { class: 'node', style: `--c:${KIND[n.kind][1]}`, onclick: () => go('#/sky/' + j) },
      h('div', { class: 'row' }, h('b', {}, plain(n.name)), (issuesOf.get(j) || []).length ? h('span', { style: 'color:var(--rift)' }, '●') : null),
      h('div', { class: 'rels' }, labels.map(l => h('span', { class: 'rel' }, l))), text ? h('div', { class: 'why' }, text) : null);
  };
  const groups = GROUPS.map(([kind, title]) => [title, strong.filter(([j]) => W.nodes[j].kind === kind)]).filter(([, l]) => l.length);
  page.append(h('div', { class: 'wrap' }, skySearch(),
    h('div', { class: 'centre2', style: `--c:${KIND[node.kind][1]}` },
      h('span', { class: 'tag', style: `color:${KIND[node.kind][1]}` }, KIND[node.kind][0]), h('h2', {}, plain(node.name)),
      entry ? h('div', { class: 'muted' }, entry.file + (entry.id ? '・' + entry.id : '') + `　${strong.length} 個明確相連、${weak.length} 個只在內文提到`) : h('div', { class: 'muted' }, '原文提到它，但還沒有條目。'),
      ...problems.map(p => h('div', { class: 'why' }, h('span', { class: 'tag ' + p.kind }, p.kind === 'rift' ? '矛盾' : '缺漏'), ' ', p.text.slice(0, 60))),
      h('div', { class: 'row', style: 'margin-top:10px' },
        entry ? h('button', { onclick: () => go('#/codex/' + k) }, '打開圖鑑') : h('button', { class: 'fill', onclick: () => stage('task', { task: '內容補全', scope: node.name }, '補全：' + node.name, 'task:補:' + node.name) }, '請 Claude 補這個條目'),
        h('button', { class: 'ghost', onclick: () => noteDialog({ entry: node.name }) }, '留言'))),
    h('p', { class: 'muted' }, '→ 這一頁提到對方　← 對方頁面提到這一頁。點任一個換焦點。'),
    groups.length ? groups.map(([title, list]) => h('div', { class: 'group' }, h('h3', {}, `${title}（${list.length}）`), h('div', { class: 'cards' }, list.map(card)))) : h('p', { class: 'muted' }, '沒有明確連結的條目。'),
    weak.length ? h('div', { class: 'group' }, h('h3', {}, `只在內文提到名字（${weak.length}）`), h('div', { class: 'chips' }, weak.map(([j]) => chip(W.nodes[j])))) : null));
}

// ---------- 留言對話框 ----------
function noteDialog(ctx) {
  const ta = h('textarea', { placeholder: ctx.entry || ctx.quote ? '想對 Claude 說的話：哪裡怪、想怎麼改、想要什麼…' : '任何想法都可以：介面哪裡不順、想要新功能、想補哪個設定、突然冒出的點子…', onkeydown: e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send1(); } });
  ta.style.minHeight = '110px';
  const send1 = () => { if (!ta.value.trim()) return; const t = ta.value.trim(); stage('note', { ...ctx, text: t }, (ctx.entry ? ctx.entry + '：' : '') + t.slice(0, 30), 'note:' + Date.now()); dlg.close(); };
  const dlg = h('dialog', {}, h('h2', { style: 'margin:0 0 6px' }, ctx.entry || ctx.quote ? '留言給 Claude' : '給 Claude 的建議'),
    ctx.entry ? h('div', { class: 'muted' }, '條目：' + ctx.entry) : null,
    ctx.quote ? h('blockquote', { style: 'margin:10px 0' }, ctx.quote) : null, ta,
    h('div', { class: 'row', style: 'margin-top:12px; justify-content:flex-end' },
      h('button', { class: 'ghost', onclick: () => dlg.close() }, '取消'),
      h('span', { class: 'muted grow' }, 'Ctrl+Enter 送出'), h('button', { class: 'fill', onclick: send1 }, '送出')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal(); ta.focus();
}

// ---------- 圖鑑 ----------
const LEVEL = { 白: '#e9e7e2', 紅: '#ff6b6b', 橙: '#f0a35e', 黃: '#f5e08a', 綠: '#6cc2a8', 藍: '#6aa7e8', 紫: '#b79df0', 黑: '#8f8d87' };
const ORDER = ['species', 'region', 'rule', 'term', 'spell', 'canon'];
const codexState = { q: '', kind: 'all' };

// 物種頁開頭的「編號」「影響等級」從內文拿掉，改放在標題下的資訊列
function splitEntry(e) {
  let body = e.body, level = '';
  if (e.kind === 'species') {
    const m = body.match(/^\s*#+\s*影響等級\s*[:：]\s*(\S+?)色?\s*$/m);
    if (m) { level = m[1]; body = body.replace(m[0], ''); }
    body = body.replace(/^\s*#+\s*編號\s*[A-Z]\d{4}\s*$/m, '');
  }
  return { body, level };
}
function metaRow(e, level) {
  const row = h('div', { class: 'meta' });
  if (e.id) row.append(h('span', { class: 'tag' }, '編號 ' + e.id));
  if (level) row.append(h('span', { class: 'tag', style: `color:${LEVEL[level] || '#8f8d87'}` }, '影響等級 ' + level));
  const regions = e.kind === 'species' ? [...new Set(backlinks.get(e.key) || [])].filter(j => W.nodes[j].kind === 'region') : [];
  if (regions.length) row.append(h('span', { class: 'muted' }, '分佈：'), ...regions.map(j => h('span', { class: 'chip', onclick: () => go('#/codex/' + j) }, plain(W.nodes[j].name))));
  return row.childNodes.length ? row : null;
}

function viewCodex(main, arg) {
  const items = h('div', { class: 'items' });
  const reader = h('div', { class: 'reader' });
  const sel = arg !== undefined && W.entries[+arg] ? +arg : null;
  if (sel != null && codexState.kind !== 'all' && W.entries[sel].kind !== codexState.kind) codexState.kind = 'all';
  const search = h('input', { type: 'search', placeholder: '搜尋名稱或內文…', value: codexState.q, oninput: e => { codexState.q = e.target.value.trim(); fill(); } });
  const count = k => W.entries.filter(e => k === 'all' || e.kind === k).length;
  const tabs = h('div', { class: 'tabs' });
  const drawTabs = () => tabs.replaceChildren(...['all', ...ORDER].map(k => h('a', { class: k === codexState.kind ? 'on' : '', onclick: () => { codexState.kind = k; drawTabs(); fill(); } },
    k === 'all' ? '全部' : KIND[k][0], h('small', {}, count(k)))));
  const row = e => h('div', { class: 'item' + (e.key === sel ? ' on' : ''), onclick: () => go('#/codex/' + e.key) },
    h('i', { style: `background:${KIND[e.kind][1]}` }), plain(e.name), (issuesOf.get(e.key) || []).length ? h('small', { style: 'color:var(--rift)' }, '●') : null, h('small', {}, e.id || ''));
  function fill() {
    const q = codexState.q;
    const list = W.entries.filter(e => (codexState.kind === 'all' || e.kind === codexState.kind) && (!q || e.name.includes(q) || e.body.includes(q)));
    if (q) list.sort((a, b) => (b.name.includes(q) - a.name.includes(q)));
    else if (codexState.kind === 'species') list.sort((a, b) => a.id.localeCompare(b.id));
    items.replaceChildren();
    if (!list.length) { items.append(h('div', { class: 'empty' }, '沒有符合的條目')); return; }
    if (codexState.kind === 'all' && !q) {
      for (const k of ORDER) { const g = list.filter(e => e.kind === k); if (g.length) items.append(h('div', { class: 'gh', style: `color:${KIND[k][1]}` }, `${KIND[k][0]}　${g.length}`), ...g.map(row)); }
    } else items.append(...list.slice(0, 400).map(row));
  }
  main.append(h('div', { class: 'codex' }, h('div', { class: 'list' }, h('div', { class: 'top' }, search, tabs), items), reader));
  drawTabs(); fill();
  const active = items.querySelector('.on'); if (active) active.scrollIntoView({ block: 'center' });

  if (sel == null) { reader.append(h('div', { class: 'empty' }, `從左邊挑一個條目。共 ${W.entries.length} 個，含 ${W.entries.filter(e => e.kind === 'canon').length} 則正典修訂。`)); return; }
  const e = W.entries[sel], is = issuesOf.get(sel) || [], { body, level } = splitEntry(e);
  const amend = W.entries.filter(x => x.kind === 'canon' && x.key !== sel && (x.name.includes(e.name) || e.name.includes(x.name)));
  reader.append(h('div', { class: 'doc ' + e.kind },
    h('div', { class: 'row' }, h('h1', { class: 'grow' }, plain(e.name)), h('span', { class: 'tag', style: `color:${KIND[e.kind][1]}` }, KIND[e.kind][0]), h('button', { class: 'ghost', onclick: () => go('#/sky/' + sel) }, '看關係圖')),
    h('p', { class: 'sub' }, e.file + '　（選取文字可以留言給 Claude）'), metaRow(e, level),
    ...amend.map(a => h('div', { class: 'amend' }, h('span', { class: 'tag gold' }, '正典已修訂'), ' ', h('b', {}, a.name), md(a.body.split('\n> ')[0].trim()), h('a', { class: 'ref', onclick: () => go('#/codex/' + a.key) }, '看正典條目'))),
    ...is.map(i => h('div', { class: 'amend', style: `border-color:${i.kind === 'rift' ? 'var(--rift)' : 'var(--gap)'}; background:transparent` }, h('span', { class: 'tag ' + i.kind }, i.kind === 'rift' ? '矛盾' : '缺漏'), ' ', h('b', {}, i.title), h('div', { class: 'muted' }, i.text))),
    md(body.replace(new RegExp('^\\s*#{1,3}\\s+\\[?' + e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^\\n]*\\n'), '')),
    backlinks.get(sel)?.length ? h('div', {}, h('h3', {}, '相關條目'), h('div', { class: 'chips' }, [...new Set(backlinks.get(sel))].map(j => h('span', { class: 'chip', onclick: () => go('#/codex/' + j) }, W.nodes[j].name)))) : null));
  reader.scrollTop = 0;
  reader.onmouseup = () => setTimeout(() => {
    const s = getSelection(), t = s.toString().trim(), btn = $('#selbtn');
    if (btn) btn.remove();
    if (t.length < 2 || !reader.contains(s.anchorNode)) return;
    const r = s.getRangeAt(0).getBoundingClientRect();
    const b = h('button', { id: 'selbtn', style: `display:block; left:${Math.min(r.left, innerWidth - 150)}px; top:${r.bottom + 6}px`, onmousedown: ev => ev.preventDefault(), onclick: () => { b.remove(); noteDialog({ entry: e.name, quote: t.slice(0, 300) }); } }, '留言給 Claude');
    document.body.append(b);
  }, 0);
}
document.addEventListener('mousedown', e => { if (e.target.id !== 'selbtn') $('#selbtn')?.remove(); });

// ---------- 待審 ----------
const draft = {};
function viewReview(main) {
  const page = h('div', { class: 'page' }, h('div', { class: 'wrap', id: 'review' }));
  main.append(page);
  renderLiveParts();
}
function renderLiveParts() {
  const box = $('#review'), tasks = $('#taskbox');
  if (box) { const y = box.parentNode.scrollTop; box.replaceChildren(...reviewParts()); box.parentNode.scrollTop = y; }
  if (tasks) renderInbox(tasks);
}
function reviewParts() {
  const out = [h('h1', {}, '待審'), h('p', { class: 'sub' }, '點選就好。你選的內容，Claude 會照寫進正典。')];
  const props = L.proposals;
  const qs = L.questions;
  if (!props.length && !(qs.questions || []).length) out.push(h('div', { class: 'empty' }, '目前沒有待審項目。到「指令」叫 Claude 查矛盾、補全或開發新內容。'));
  for (const p of props) out.push(proposalCard(p));
  if ((qs.questions || []).length) out.push(...questionCards(qs));
  return out;
}

function proposalCard(p) {
  const sent = (L.inbox || []).find(x => x.type === 'proposal' && x.payload.id === p.id && !x.done);
  const d = draft[p.id + '\n' + p.content] ||= // 提案改版後，舊的勾選和留言不沿用
    { keep: p.added.map(() => true), note: '', full: false };
  const note = h('textarea', { placeholder: '退回的原因，或要怎麼修改…', value: d.note, oninput: e => { d.note = e.target.value; } });
  note.value = d.note;
  const key = 'proposal:' + p.id, st = staged(key);
  const act = verdict => () => {
    if (verdict !== '收' && verdict !== '封存' && !d.note.trim()) { toast('請在框裡寫原因或修改方向'); note.focus(); return; }
    stage('proposal', { id: p.id, verdict, note: d.note.trim(), dropped: p.added.filter((_, i) => !d.keep[i]) }, `${p.id}：${verdict}`, key);
  };
  return h('div', { class: 'card' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, `${p.id}　${p.title.replace(/^P\d+\s*/, '')}`), h('span', { class: 'tag mint' }, p.type || '提案')),
    p.ask && !/^無/.test(p.ask) ? h('div', { style: 'margin-top:8px' }, h('b', {}, '要你決定：'), md(p.ask)) : null,
    p.added.length ? h('div', {}, h('div', { class: 'muted', style: 'margin-top:10px' }, '這份提案新增了這些設定（取消勾選＝不要這一點）'),
      h('ul', { class: 'checks' }, p.added.map((a, i) => h('li', {}, h('input', { type: 'checkbox', checked: d.keep[i], onchange: e => { d.keep[i] = e.target.checked; } }), h('span', {}, a))))) : null,
    p.doubts.length ? h('div', { class: 'muted' }, '疑慮：', p.doubts.join('；')) : null,
    h('div', { style: 'margin:8px 0' }, h('a', { class: 'ref', style: 'color:var(--mint);cursor:pointer', onclick: () => { d.full = !d.full; renderLiveParts(); } }, d.full ? '收起全文' : '看全文與依據')),
    d.full ? h('div', { style: 'border-top:1px solid var(--line); padding-top:8px' }, md(p.content), h('div', { class: 'muted' }, '依據原文：'), h('ul', {}, p.basis.map(b => h('li', { class: 'muted' }, b)))) : null,
    sent ? h('div', { class: 'row' }, h('span', { class: 'tag mute' }, `已送出「${sent.payload.verdict}」，等 Claude 處理`), h('button', { class: 'ghost', onclick: async () => { await fetch('/api/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ n: sent.n }) }); refreshLive(); } }, '撤回'))
      : st ? h('div', { class: 'row' }, h('span', { class: 'tag gap' }, `已暫存「${st.payload.verdict}」，還沒送出`), h('button', { class: 'ghost', onclick: () => unstage(key) }, '取消暫存'))
      : h('div', {}, note, h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'fill', onclick: act('收') }, '收（採納打勾的）'), h('button', { onclick: act('改') }, '照我寫的修改再收'), h('button', { class: 'danger', onclick: act('退') }, '退回'), h('button', { class: 'ghost', title: '移到「問題」頁，暫時不處理', onclick: act('封存') }, '封存'))));
}

function questionCards(qs) {
  const d = draft['q:' + qs.batch] ||= {};
  const open = qs.questions.filter(q => !answeredBy(q));
  const cards = qs.questions.map((q, i) => {
    const a = d[q.id] ||= { choice: null, note: '' };
    const sent = answeredBy(q);
    const note = h('textarea', { placeholder: '補充或其他答案（可不填）', disabled: !!sent, oninput: e => { a.note = e.target.value; } });
    note.value = a.note;
    return h('div', { class: 'card', id: 'q-' + q.id, style: sent ? 'opacity:.55' : '' },
      h('div', { class: 'row' }, h('h2', { class: 'grow' }, `${i + 1}　${q.question}`), sent ? h('span', { class: 'tag mute' }, sent.done ? '已處理' : '已送出，等 Claude 處理') : q.scope ? h('span', { class: 'tag mute' }, q.scope) : null),
      h('div', { class: 'quotes' }, (q.quotes || []).map(x => h('blockquote', {}, h('cite', {}, x.source), x.text))),
      [...q.options, { key: 'later', label: '先放著' }, { key: 'shelve', label: '封存', detail: '移到「問題」頁，暫時不處理；之後可以拿回來。' }].map(o => h('label', { class: 'opt' },
        h('input', { type: 'radio', name: q.id, checked: a.choice === o.key, disabled: !!sent, onchange: () => { a.choice = o.key; updateCount(); } }),
        h('div', {}, h('div', {}, o.label, o.key === q.recommend ? h('span', { class: 'tag mint', style: 'margin-left:8px' }, '建議') : null),
          o.detail ? h('div', { class: 'muted' }, o.detail) : null, o.writes ? h('div', { class: 'writes' }, '寫入正典：「' + o.writes + '」') : null))),
      note);
  });
  const count = h('span', { class: 'muted', id: 'qcount' });
  function updateCount() { const n = open.filter(q => d[q.id]?.choice || d[q.id]?.note).length; count.textContent = `已答 ${n}／${open.length}`; }
  updateCount();
  const foot = !open.length
    ? h('div', { class: 'foot' }, h('span', { class: 'tag mute' }, '這批答案都已送出'))
    : h('div', { class: 'foot' }, count,
      h('button', { onclick: () => { for (const q of open) if (q.recommend && !d[q.id].choice) d[q.id].choice = q.recommend; renderLiveParts(); } }, '未答的全部照建議'),
      h('button', { class: 'fill', onclick: () => {
        const i = open.findIndex(q => !(d[q.id].choice || d[q.id].note.trim()));
        if (i >= 0) { toast(`有題目還沒答（可選「先放著」）`); $('#q-' + open[i].id).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
        stage('answers', { batch: qs.batch, answers: open.map(q => ({ id: q.id, choice: d[q.id].choice, note: d[q.id].note.trim() })) }, `答案 ${open.length} 題`, 'answers:' + qs.batch);
      } }, staged('answers:' + qs.batch) ? '更新暫存的答案' : '確認答案（加入待送出）'));
  return [h('h2', { style: 'margin:24px 0 10px' }, qs.title || '待答題目'), ...cards, foot];
}

// ---------- 問題 ----------
function viewIssues(main) {
  const wrap = h('div', { class: 'wrap' }, h('h1', {}, '問題'), h('p', { class: 'sub' }, '來自 issues.md。解決後 Claude 會把它移除，並寫進紀錄。'));
  for (const [kind, title] of [['rift', '矛盾'], ['gap', '缺漏']]) {
    const list = W.issues.filter(i => i.kind === kind);
    wrap.append(h('h2', { style: 'margin:22px 0 10px' }, `${title}（${list.length}）`));
    if (!list.length) wrap.append(h('div', { class: 'muted' }, '沒有'));
    for (const is of list) {
      const act = kind === 'rift' ? '出選項' : '補全提案', key = 'issue:' + is.id, st = staged(key);
      const ask = () => stage('issue', { id: is.id, title: is.title, action: act }, `${is.title}：${act}`, key);
      wrap.append(h('div', { class: 'card', style: 'padding:14px 18px' },
        h('div', { class: 'row' }, h('span', { class: 'tag ' + kind }, title), h('b', { class: 'grow' }, is.title),
          pendingOf('issue', p => p.id === is.id) ? h('span', { class: 'tag mute' }, '已請 Claude 處理') : st ? h('span', {}, h('span', { class: 'tag gap' }, '已暫存'), ' ', h('a', { class: 'ref', style: 'color:var(--muted);cursor:pointer', onclick: () => unstage(key) }, '取消')) : h('button', { onclick: ask }, kind === 'rift' ? '請 Claude 出選項' : '請 Claude 補全')),
        h('div', { class: 'muted' }, is.text),
        h('div', { class: 'chips', style: 'margin-top:6px' }, is.entries.map(k => h('span', { class: 'chip', onclick: () => go('#/codex/' + k) }, W.nodes[k].name)))));
    }
  }
  const sh = L?.shelved || { proposals: [], questions: [] };
  const back = (kind, id, title) => {
    const key = 'unshelve:' + id;
    return staged(key) ? h('span', {}, h('span', { class: 'tag gap' }, '已暫存'), ' ', h('a', { class: 'ref', style: 'color:var(--muted);cursor:pointer', onclick: () => unstage(key) }, '取消'))
      : h('button', { onclick: () => stage('unshelve', { kind, id }, '拿回待審：' + title, key) }, '拿回待審');
  };
  wrap.append(h('h2', { style: 'margin:22px 0 10px' }, `封存（${sh.proposals.length + sh.questions.length}）`));
  if (!sh.proposals.length && !sh.questions.length) wrap.append(h('div', { class: 'muted' }, '沒有'));
  for (const p of sh.proposals) wrap.append(h('div', { class: 'card', style: 'padding:14px 18px' },
    h('div', { class: 'row' }, h('span', { class: 'tag mute' }, '提案'), h('b', { class: 'grow' }, p.title), back('proposal', p.id, p.id)),
    h('details', {}, h('summary', { class: 'muted' }, '看內容'), md(p.content))));
  for (const x of sh.questions) wrap.append(h('div', { class: 'card', style: 'padding:14px 18px' },
    h('div', { class: 'row' }, h('span', { class: 'tag mute' }, '題目'), h('b', { class: 'grow' }, x.question.question), back('question', x.key, x.question.question.slice(0, 20))),
    x.note ? h('div', { class: 'muted' }, '備註：' + x.note) : null));
  wrap.append(h('h2', { style: 'margin:26px 0 10px' }, '機械檢查（report.md）'),
    h('table', {}, W.report.map(r => h('tr', {}, h('td', {}, r.name), h('td', { style: `color:${r.n ? 'var(--gap)' : 'var(--muted)'}` }, r.n)))),
    h('p', { class: 'muted' }, '這些是形式上的問題（寫法不一、重號等），可能有誤判。要整批處理，到「指令」。'));
  main.append(h('div', { class: 'page' }, wrap));
}

// ---------- 指令 ----------
function viewTasks(main) {
  const card = (task, desc, placeholder, label) => {
    const inp = h('input', { type: 'text', placeholder });
    return h('div', { class: 'card' }, h('h2', {}, label), h('div', { class: 'muted grow' }, desc), inp,
      h('button', { class: 'fill', onclick: () => { const scope = inp.value.trim(); stage('task', { task, scope }, TASK[task] + (scope ? '：' + scope : ''), 'task:' + Date.now()); inp.value = ''; } }, '加入待送出'));
  };
  main.append(h('div', { class: 'page' }, h('div', { class: 'wrap' }, h('h1', {}, '指令'), h('p', { class: 'sub' }, '三項主要工作。結果會出現在「待審」。'),
    h('div', { class: 'task' },
      card('矛盾偵測', '比對正典，找出互相衝突的設定，整理成選擇題給你。', '範圍（可不填），例如：靈晶族', '查矛盾'),
      card('內容補全', '補沒寫完的段落、被引用但不存在的條目。', '想補什麼（可不填）', '補全'),
      card('創意開發', '依正典發展原文沒有的新內容。', '主題，例如：水晶森林的節日', '創意開發')),
    h('h2', {}, '收件匣'), h('div', { id: 'taskbox' }))));
  renderLiveParts();
}
const LABEL = { answers: '送出答案', proposal: '提案回覆', note: '留言', task: '指令', issue: '問題', unshelve: '拿回待審' };
function summary(x) {
  const p = x.payload;
  if (x.type === 'task') return `${TASK[p.task] || p.task}${p.scope ? '：' + p.scope : ''}`;
  if (x.type === 'answers') return `第 ${p.batch} 批，${p.answers.length} 題`;
  if (x.type === 'proposal') return `${p.id}：${p.verdict}${p.note ? '（' + p.note.slice(0, 30) + '）' : ''}`;
  if (x.type === 'note') return `${p.entry || ''}${p.quote ? '「' + p.quote.slice(0, 20) + '…」' : ''}：${p.text.slice(0, 40)}`;
  if (x.type === 'issue') return `${p.title}：${p.action}`;
  if (x.type === 'unshelve') return `${p.kind === 'proposal' ? p.id : '題目'}：拿回待審`;
  return '';
}
function renderInbox(box) {
  const list = [...(L.inbox || [])].reverse();
  box.replaceChildren(list.length ? h('table', {}, h('tr', {}, ['#', '類型', '內容', '狀態'].map(t => h('th', {}, t))),
    list.map(x => h('tr', {}, h('td', {}, x.n), h('td', {}, LABEL[x.type] || x.type), h('td', {}, summary(x), x.reply ? h('div', { class: 'muted' }, '→ ' + x.reply) : null),
      h('td', {}, x.cancelled ? h('span', { class: 'tag mute' }, '已撤回') : x.done ? h('span', { class: 'tag mint' }, '已處理')
        : h('span', {}, h('span', { class: 'tag gap' }, '等待'), ' ', h('a', { class: 'ref', style: 'color:var(--muted);cursor:pointer', onclick: async () => { await fetch('/api/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ n: x.n }) }); refreshLive(); } }, '撤回'))))))
    : h('div', { class: 'muted' }, '還沒有送出過任何東西。'));
}

// ---------- 紀錄 ----------
function viewLog(main) {
  const canon = W.entries.filter(e => e.kind === 'canon');
  main.append(h('div', { class: 'page' }, h('div', { class: 'wrap' },
    h('h1', {}, '紀錄'), h('p', { class: 'sub' }, '你做過的每個決定，新的在上面。'),
    h('table', {}, h('tr', {}, ['日期', '決定', '決定者'].map(t => h('th', {}, t))), L.decisions.map(d => h('tr', {}, h('td', { style: 'white-space:nowrap' }, d.date), h('td', {}, d.text), h('td', { class: 'muted' }, d.by)))),
    h('h2', { style: 'margin:28px 0 10px' }, `正典修訂（${canon.length}）`),
    h('div', { class: 'chips' }, canon.map(c => h('span', { class: 'chip', style: 'border-color:var(--gold)', onclick: () => go('#/codex/' + c.key) }, c.name))))));
}

// ---------- 啟動 ----------
(async () => {
  await refreshWorld();
  await refreshLive();
  route(true);
  setInterval(() => refreshLive().catch(() => {}), 5000);
  if (!location.search.includes('nosse')) new EventSource('/api/events').onmessage = () => refreshLive().catch(() => {});
  $('#suggest').onclick = () => noteDialog({});
  $('#bell').onclick = settingsDialog;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { unseen = 0; attention(); } });
  addEventListener('focus', () => { unseen = 0; attention(); });
  attention();
  renderOutbar();
})();

// ---------- 通知 ----------
const prefs = { sound: localStorage.getItem('n.sound') !== '0', desktop: localStorage.getItem('n.desktop') === '1' };
let unseen = 0, seen = null, audio = null;
function snapshot() {
  return {
    done: new Set(L.inbox.filter(x => x.done && !x.cancelled).map(x => x.n)),
    qs: new Set((L.questions.questions || []).map(q => L.questions.batch + ':' + q.id)),
    props: new Set(L.proposals.map(p => p.id)),
  };
}
function detectNew() {
  const cur = snapshot();
  if (!seen) { seen = cur; return; }
  const msgs = [];
  for (const x of L.inbox) if (x.done && !x.cancelled && !seen.done.has(x.n)) msgs.push({ title: 'Claude 已處理', body: summary(x) + (x.reply ? '\n' + x.reply : '') });
  const nq = [...cur.qs].filter(k => !seen.qs.has(k)).length;
  if (nq) msgs.push({ title: '有新題目待審', body: nq + ' 題' });
  for (const id of cur.props) if (!seen.props.has(id)) msgs.push({ title: '有新提案待審', body: id });
  seen = cur;
  if (msgs.length) notify(msgs);
}
function notify(msgs) {
  const first = msgs[0], text = first.body.split('\n')[0];
  if (document.hidden) { unseen += msgs.length; attention(); } else toast(first.title + '：' + text);
  if (prefs.sound) beep();
  if (prefs.desktop && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    const n = new Notification(msgs.length > 1 ? `觀測台：${msgs.length} 則新消息` : '觀測台：' + first.title, { body: first.body, tag: 'autoworld' });
    n.onclick = () => { focus(); n.close(); };
  }
}
function beep() {
  try {
    audio ||= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    [[880, 0], [1175, .13]].forEach(([f, t]) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = f; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(.0001, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(.12, audio.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + t + .22);
      o.start(audio.currentTime + t); o.stop(audio.currentTime + t + .25);
    });
  } catch {}
}
function attention() {
  document.title = (unseen ? `(${unseen}) 有新消息・` : '') + '觀測台 · AutoWorld';
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 32, 32);
  x.fillStyle = '#6cc2a8'; x.beginPath(); x.arc(16, 16, 9, 0, 7); x.fill();
  if (unseen) { x.fillStyle = '#ff5a5f'; x.beginPath(); x.arc(24, 8, 8, 0, 7); x.fill(); }
  let l = $('link[rel=icon]'); if (!l) { l = h('link', { rel: 'icon' }); document.head.append(l); }
  l.href = c.toDataURL();
}
function settingsDialog() {
  const sound = h('input', { type: 'checkbox', checked: prefs.sound, onchange: e => { prefs.sound = e.target.checked; localStorage.setItem('n.sound', prefs.sound ? '1' : '0'); if (prefs.sound) beep(); } });
  const state = h('div', { class: 'muted' });
  const showState = () => { state.textContent = !('Notification' in window) ? '這個瀏覽器不支援桌面通知。' : Notification.permission === 'denied' ? '瀏覽器已封鎖通知，要到網址列左邊的設定裡開啟。' : Notification.permission === 'granted' ? '桌面通知已允許。' : '勾選後，瀏覽器會問你是否允許。'; };
  const desk = h('input', { type: 'checkbox', checked: prefs.desktop, onchange: async e => {
    prefs.desktop = e.target.checked;
    if (prefs.desktop && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    if (prefs.desktop && Notification.permission !== 'granted') { prefs.desktop = false; e.target.checked = false; }
    localStorage.setItem('n.desktop', prefs.desktop ? '1' : '0'); showState();
  } });
  showState();
  const dlg = h('dialog', {}, h('h2', { style: 'margin:0 0 10px' }, '通知'),
    h('div', { class: 'muted' }, 'Claude 處理完你的操作、或有新題目與提案時：'),
    h('ul', { class: 'checks' },
      h('li', {}, h('span', { class: 'muted' }, '分頁標題會出現 (1)，分頁圖示會出現紅點（一律開啟）')),
      h('li', {}, sound, h('label', {}, '播放提示音')),
      h('li', {}, desk, h('label', {}, '桌面通知（切到別的分頁或視窗時）'))),
    state,
    h('div', { class: 'row', style: 'margin-top:14px; justify-content:flex-end' },
      h('button', { class: 'ghost', onclick: () => { toast('這是測試通知'); beep(); if (prefs.desktop && Notification.permission === 'granted') new Notification('觀測台：測試', { body: '收到回覆時會像這樣', tag: 'autoworld' }); } }, '測試'),
      h('button', { class: 'fill', onclick: () => dlg.close() }, '完成')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}

// ---------- 冒險總覽 ----------
// 左邊名單、右邊詳情。資料向 Google 後端要，比較慢，所以留在記憶體，按「重新整理」才重抓。
let advData = null, advTab = 'now', advNewestFirst = true, advWho = '', advOnlyCross = false;
function viewPlay(main, arg) {
  const root = h('div', { class: 'play' });
  main.append(root);
  const paras = t => (t || '').split('\n').filter(x => x.trim()).map(x => h('p', {}, x));
  const fold = (title, ...kids) => h('details', { class: 'play-fold' }, h('summary', {}, title), ...kids);
  const field = (name, v) => v ? h('p', {}, h('span', { class: 'muted' }, name + '：'), v) : null;
  const ifs = list => (list || []).map(x => field('如果 ' + x.cond, x.then));
  const gauge = n => '●'.repeat(Math.max(0, n)) + '○'.repeat(Math.max(0, 10 - n));
  const block = (title, ...kids) => { const body = kids.flat().filter(Boolean); return body.length ? h('section', { class: 'card' }, h('h3', {}, title), ...body) : null; };
  const actionFields = a => [field('目標', a.goal), field('做法', a.plan), field('新用法', a.experiment), ...ifs(a.ifs), field('內心想法', a.extra?.thought), field('想說的話', a.extra?.say), field('招式猜想', a.extra?.guess)];
  const lastDay = x => x.story.length ? x.story[x.story.length - 1].day : 0;
  const dayName = (x, n) => x.player.state.clock?.labels?.[n] ?? n;
  const sorted = () => [...advData.players].sort((a, b) => !!b.action - !!a.action || lastDay(b) - lastDay(a));
  const involved = (x, name) => x.who === name || (x.cross || []).some(c => c.includes(name));
  const worldLine = x => h('li', {}, h('b', {}, `第 ${x.day} 天`), `　${x.who}　`, x.what,
    h('div', { class: 'muted' }, [x.place, x.seen && '旁人看到：' + x.seen].filter(Boolean).join('　')),
    (x.cross || []).map(c => h('div', { class: 'play-cross' }, c)));

  // 總覽：每個角色一列，加上最近互相牽動的事
  function overview() {
    const cross = (advData.world || []).filter(x => x.cross?.length).sort((a, b) => b.day - a.day).slice(0, 12);
    return [h('h1', {}, '近況'),
      ...sorted().map(x => { const p = x.player, s = p.state, asks = s.ask || [];
        return h('a', { class: 'card play-row', href: '#/play/' + p.id },
          h('div', { class: 'row' }, h('h2', { class: 'grow' }, p.name),
            x.action ? h('span', { class: 'tag gold' }, '待結算') : null,
            h('span', { class: 'muted' }, `第 ${dayName(x, lastDay(x))} 天　${s.health}`)),
          ...asks.slice(0, 2).map(a => h('div', { class: 'muted' }, a.replace('｜', '　')))); }),
      block('最近的連動', cross.length ? h('ul', {}, cross.map(worldLine)) : null)];
  }

  function chronicle() {
    const list = advData.world || [];
    const shown = list.filter(x => (!advWho || involved(x, advWho)) && (!advOnlyCross || x.cross?.length)).sort((a, b) => b.day - a.day);
    const pick = (on, label, set) => h('button', { class: on ? 'fill' : 'ghost', onclick: () => { set(); draw(); } }, label);
    return [h('h1', {}, '世界紀事'), h('p', { class: 'sub' }, `${shown.length} 則，只在本機`),
      h('div', { class: 'row' }, ...['', ...new Set(list.map(x => x.who))].map(w => pick(advWho === w, w || '全部', () => { advWho = w; }))),
      h('div', { class: 'row', style: 'margin-top:8px' }, pick(advOnlyCross, '只看連動', () => { advOnlyCross = !advOnlyCross; })),
      h('ul', {}, shown.map(worldLine))];
  }

  function now({ player: p, action: a, story }) {
    const s = p.state, last = story[story.length - 1];
    const cross = (advData.world || []).filter(x => x.cross?.length && involved(x, p.name)).sort((x, y) => y.day - x.day).slice(0, 6);
    return [
      block('眼前的事', (s.ask || []).map(x => h('p', { class: x.startsWith('鐘｜') ? 'play-clock' : '' }, x.replace('｜', '　')))),
      a ? block('等待結算的行動', actionFields(a)) : null,
      last ? block(`最近一次：第 ${dayName({ player: p }, last.day)} 天・${last.title}`, paras(last.text), fold('結算', paras(last.report))) : block('劇情', h('p', { class: 'muted' }, '還沒開始。')),
      block('連動', cross.length ? h('ul', {}, cross.map(worldLine)) : null),
      block('約定', (s.promises || []).map(x => field(x.due ? `第 ${x.due} 天前` : '約定', x.text)))];
  }

  function reading({ player: p, story }, filled) {
    if (!story.length) return [h('p', { class: 'muted' }, '還沒開始。')];
    const list = advNewestFirst ? [...story].reverse() : story;
    const asked = day => { const r = filled[day]; if (!r) return null; const st = r.standing || {};
      return fold('當天填寫', ...actionFields(r), field('性格', st.persona), field('不做', st.never), ...ifs(st.ifs), field('打法', st.combat?.style), ...ifs(st.combat?.ifs), field('撤退線', st.combat?.retreat), field('冒險許可', st.combat?.risk)); };
    return [h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: () => { advNewestFirst = !advNewestFirst; draw(); } }, advNewestFirst ? '目前：新的在上' : '目前：從頭讀')),
      h('div', { class: 'play-story' }, list.map(x => h('article', {}, h('h3', {}, `第 ${dayName({ player: p }, x.day)} 天・${x.title}`), paras(x.text), fold('結算', paras(x.report)), asked(x.day))))];
  }

  function sheet({ player: p, notes }) {
    const s = p.state, st = p.standing;
    const chips = (name, list) => list?.length ? h('div', { class: 'row adv-skills', style: 'margin:.6em 0' }, h('span', { class: 'muted' }, name), ...list.map(([label, pop, plus, minus]) =>
      h('span', { class: 'adv-skill', tabindex: '0' }, label, plus || minus ? '＊' : null, pop ? h('span', { class: 'adv-pop' }, pop,
        plus ? h('span', { class: 'adv-trait' }, '個人優點：' + plus) : null, minus ? h('span', { class: 'adv-trait' }, '個人缺點：' + minus) : null) : null))) : null;
    return [
      block('能力', field('概念', s.concepts?.join('、') || '還沒有'),
        chips('招式', (s.skills || []).map(x => [x.name, x.desc, x.plus, x.minus])),
        chips('感悟', (s.insight || []).map(x => [`${x.name} ${x.points}/${x.need ?? 3}`, x.desc]))),
      block('身上', s.base ? field(s.base.name || '據點', `錢匣 ${s.base.balance}${s.base.stock != null ? '　存貨 ' + s.base.stock : ''}`) : null, (s.bag || []).map(x => field(x.name, x.note || '—'))),
      block('筆記', s.memo ? h('div', { style: 'white-space:pre-line' }, [...s.memo.now, ...s.memo.todo.filter(t => !t.result).map(t => '待辦：' + t.text), ...Object.entries(s.memo.know).flatMap(([g, v]) => ['〔' + g + '〕', ...v])].join('\n').replace(/｜/g, '：'))
        : s.note ? h('div', { style: 'white-space:pre-line' }, s.note.replace(/｜/g, '：')) : null),
      block('人物', (s.people || []).map(x => field(x.name, x.note))),
      block('迴響', (s.echoes || []).map(x => field(`第 ${x.day} 天`, x.text))),
      block('來歷與固定準則', field('外貌', p.look), field('為什麼上路', p.motive), field('在意', p.focus), field('性格', st?.persona), field('不做', st?.never), ...ifs(st?.ifs),
        field('打法', st?.combat?.style), ...ifs(st?.combat?.ifs), field('撤退線', st?.combat?.retreat), field('冒險許可', st?.combat?.risk), field('對人的態度', st?.notes?.attitude), field('賭局／交易準則', st?.notes?.gamble)),
      notes ? h('section', { class: 'card' }, fold('GM 伏筆（會爆雷）', ...paras(notes))) : null];
  }

  function detail(x) {
    const p = x.player;
    const tabs = [['now', '近況'], ['story', `劇情（${x.story.length}）`], ['sheet', '角色']];
    return [h('div', { class: 'row' }, h('h1', { class: 'grow' }, p.name), x.action ? h('span', { class: 'tag gold' }, '待結算') : null),
      h('p', { class: 'sub' }, `第 ${dayName(x, lastDay(x))} 天　${p.state.health}　魔力 ${gauge(p.state.mana)}　體力 ${gauge(p.state.stamina ?? 10)}`),
      h('div', { class: 'row play-tabs' }, tabs.map(([k, label]) => h('button', { class: advTab === k ? 'fill' : 'ghost', onclick: () => { advTab = k; draw(); } }, label))),
      advTab === 'story' ? reading(x, advData.actions?.[p.id] || {}) : advTab === 'sheet' ? sheet(x) : now(x)];
  }

  // 主機結算時記下的疑問
  let reports = null, reportsAll = false;
  async function loadReports() {
    try { reports = await (await fetch('/api/reports')).json(); } catch { reports = { ok: false, error: '觀測台沒有回應' }; }
    if (root.isConnected && advData) draw();
  }
  function questions() {
    const title = h('h1', {}, '主持疑問');
    if (!reports) return [title, h('p', { class: 'muted' }, '讀取中…')];
    if (!reports.ok) return [title, h('p', {}, reports.error === '不認得的操作' ? 'Google 上的後端還是舊版，請重新貼上 game/Code.gs 並部署新版本。' : reports.error), h('button', { class: 'ghost', onclick: () => loadReports() }, '重試')];
    const shown = reports.items.filter(x => reportsAll || !x.done);
    const mark = async x => {
      const res = await (await fetch('/api/resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: x.uid, done: !x.done }) })).json();
      if (res.ok) { x.done = !x.done; draw(); } else alert(res.error);
    };
    return [title, h('p', { class: 'sub' }, `${reports.items.filter(x => !x.done).length} 筆未處理`),
      h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: () => { reportsAll = !reportsAll; draw(); } }, reportsAll ? '目前：含已處理' : '目前：只看未處理'), h('button', { class: 'ghost', onclick: () => loadReports() }, '重新讀取')),
      ...(shown.length ? shown.map(x => h('section', { class: 'card' },
        h('div', { class: 'row' }, h('span', { class: 'tag gold' }, x.kind), h('span', { class: 'muted grow' }, `${advData.players.find(p => p.player.id === x.id)?.player.name || x.id}　${new Date(x.at).toLocaleString('zh-TW')}`), h('button', { class: 'ghost', onclick: () => mark(x) }, x.done ? '拿回未處理' : '標已處理')),
        h('p', {}, x.what), x.handled ? field('當時怎麼處理', x.handled) : null)) : [h('p', { class: 'muted' }, '目前沒有。')])];
  }

  function draw() {
    const chosen = advData.players.find(x => x.player.id === arg);
    const item = (href, on, ...kids) => h('a', { href, class: on ? 'on' : '' }, ...kids);
    const side = h('aside', {},
      item('#/play', !arg, h('b', {}, '近況總覽')),
      ...sorted().map(x => item('#/play/' + x.player.id, chosen === x, h('span', { class: 'grow' }, x.action ? '● ' : '', x.player.name), h('span', { class: 'muted' }, lastDay(x)))),
      item('#/play/world', arg === 'world', h('span', {}, '世界紀事')),
      item('#/play/issues', arg === 'issues', h('span', { class: 'grow' }, '主持疑問'), h('span', { class: 'muted' }, reports?.ok ? reports.items.filter(x => !x.done).length || '' : '')),
      h('button', { class: 'ghost', onclick: () => { load(); loadReports(); } }, '重新整理'));
    const body = arg === 'issues' ? questions() : arg === 'world' ? chronicle() : chosen ? detail(chosen) : overview();
    const page = root.querySelector('.page'), top = page && page.dataset.key === `${arg}|${advTab}` ? page.scrollTop : 0;
    const next = h('div', { class: 'page' }, h('div', { class: 'wrap' }, body.flat().filter(Boolean)));
    next.dataset.key = `${arg}|${advTab}`;
    root.replaceChildren(side, next);
    next.scrollTop = top;
  }

  async function load() {
    root.replaceChildren(h('div', { class: 'page' }, h('p', { class: 'muted' }, '讀取中…')));
    let res;
    try { res = await (await fetch('/api/adventure')).json(); } catch { res = { ok: false, error: '觀測台沒有回應' }; }
    if (!root.isConnected) return;
    if (!res.ok || !res.players.length) {
      const error = res.error === '不認得的操作' ? 'Google 上的後端還是舊版，請重新貼上 game/Code.gs 並部署新版本。' : res.error || '還沒有人建角色。';
      root.replaceChildren(h('div', { class: 'page' }, h('p', {}, error), h('button', { class: 'ghost', onclick: () => load() }, '重試')));
      return;
    }
    advData = res;
    draw();
  }
  if (advData) draw(); else load();
  loadReports();
}
