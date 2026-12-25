'use strict';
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
  spell: ['法術', '#f0a35e'], canon: ['補充設定', '#f5e08a'],
};
const VIEWS = [['home', '首頁'], ['updates', '最近更新'], ['codex', '圖鑑'], ['sky', '關係圖']];
let W = null, byName = new Map(), backlinks = new Map(), current = '';

function indexWorld() {
  for (const e of W.entries) if (!byName.has(e.name)) byName.set(e.name, e.key);
  for (const e of W.entries) for (const a of e.aliases || []) if (!byName.has(a)) byName.set(a, e.key);
  for (const e of W.entries) if (e.id && !byName.has(e.id)) byName.set(e.id, e.key);
  for (const [a, b] of W.links) { (backlinks.get(b) || backlinks.set(b, []).get(b)).push(a); (backlinks.get(a) || backlinks.set(a, []).get(a)).push(b); }
}
const go = hash => { location.hash = hash; };

function renderNav() {
  $('#nav').replaceChildren(...VIEWS.map(([k, t]) => h('a', { href: '#/' + k, class: k === current ? 'on' : '' }, t)));
}
function route() {
  if (!W) return;
  const [, view = 'home', arg] = location.hash.split('/');
  current = VIEWS.find(x => x[0] === view) ? view : 'home';
  stopSky();
  const main = $('#main');
  main.replaceChildren();
  ({ home: viewHome, updates: viewUpdates, codex: viewCodex, sky: viewSky })[current](main, arg);
  renderNav();
}
window.addEventListener('hashchange', route);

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

// ---------- 首頁 ----------
function viewHome(main) {
  const chip = k => { const e = W.entries[k], c = KIND[e.kind][1];
    return h('div', { class: 'node', style: `--c:${c}`, onclick: () => go('#/codex/' + k) }, h('b', {}, e.name.replace(/（.*$/, '')), h('div', { class: 'why' }, KIND[e.kind][0])); };
  const regions = W.entries.filter(e => e.kind === 'region').map(e => e.key);
  const recent = W.updates.slice(0, 8);
  main.append(h('div', { class: 'page' }, h('div', { class: 'wrap home' },
    h('h1', {}, '幻想世界'),
    h('p', { class: 'lead' }, '一個憑依於文字構成的世界：記錄法則、存在與族群，而不是單一個體的故事。'),
    ...W.intro.filter(s => !/^參與/.test(s.q)).flatMap(s => [h('h2', {}, s.q), ...s.a.split('\n').filter(Boolean).map(p => h('p', {}, p))]),
    h('h2', {}, '從這裡開始讀'),
    h('p', { class: 'muted' }, '世界由三種基本粒子構成，法則大多由它們推出來。先讀這幾條，再看物種與地區會順很多。'),
    h('div', { class: 'start' }, W.start.map(chip)),
    h('h2', {}, '地區'),
    h('div', { class: 'start' }, regions.map(chip)),
    h('h2', {}, '最近更新'),
    recent.length ? recent.map(updRow) : h('p', { class: 'muted' }, '還沒有更新。'),
    h('a', { class: 'more', onclick: () => go('#/updates') }, '看全部更新 →'),
    h('p', { class: 'foot-note' }, `共 ${W.entries.length} 個條目，網頁產生於 ${W.built}。`))));
}
const updRow = u => h('div', { class: 'upd' }, h('span', { class: 'date' }, u.date), h('span', { class: 'tag ' + (u.type === '新增' ? 'mint' : 'gold') }, u.type),
  u.key != null ? h('a', { onclick: () => go('#/codex/' + u.key) }, u.name) : h('b', {}, u.name), h('span', { class: 'muted' }, u.text));

function viewUpdates(main) {
  const byDate = new Map();
  for (const u of W.updates) (byDate.get(u.date) || byDate.set(u.date, []).get(u.date)).push(u);
  main.append(h('div', { class: 'page' }, h('div', { class: 'wrap home' }, h('h1', {}, '最近更新'), h('p', { class: 'sub' }, '只收新建的條目與較大的修訂，小修不列。'),
    ...[...byDate].flatMap(([d, list]) => [h('h2', {}, d), ...list.map(updRow)]))));
}

// ---------- 圖鑑 ----------
const codexState = { q: '', kind: 'all' };
function viewCodex(main, arg) {
  const items = h('div', { class: 'items' });
  const reader = h('div', { class: 'reader' });
  const sel = arg !== undefined && W.entries[+arg] ? +arg : null;
  const search = h('input', { type: 'search', placeholder: '搜尋名稱或內文…', value: codexState.q, oninput: e => { codexState.q = e.target.value.trim(); fill(); } });
  const sel2 = h('select', { onchange: e => { codexState.kind = e.target.value; fill(); }, style: 'background:#000;color:inherit;border:1px solid var(--line);border-radius:8px;padding:6px' },
    ['all', ...Object.keys(KIND)].map(k => h('option', { value: k, selected: k === codexState.kind }, k === 'all' ? '全部類型' : KIND[k][0])));
  function fill() {
    const q = codexState.q;
    const list = W.entries.filter(e => (codexState.kind === 'all' || e.kind === codexState.kind) && (!q || e.name.includes(q) || e.body.includes(q)))
      .sort((a, b) => (q ? (b.name.includes(q) - a.name.includes(q)) : 0));
    items.replaceChildren(...list.slice(0, 400).map(e => h('div', { class: 'item' + (e.key === sel ? ' on' : ''), onclick: () => go('#/codex/' + e.key) },
      h('i', { style: `background:${KIND[e.kind][1]}` }), e.name, h('small', {}, e.id || KIND[e.kind][0]))));
    if (!list.length) items.append(h('div', { class: 'empty' }, '沒有符合的條目'));
  }
  main.append(h('div', { class: 'codex' }, h('div', { class: 'list' }, h('div', { class: 'top' }, search, sel2), items), reader));
  fill();
  const active = items.querySelector('.on'); if (active) active.scrollIntoView({ block: 'center' });
  if (sel == null) { reader.append(h('div', { class: 'empty' }, `從左邊挑一個條目，共 ${W.entries.length} 個。`)); return; }
  const e = W.entries[sel];
  const amend = W.entries.filter(x => x.kind === 'canon' && x.key !== sel && (x.name.includes(e.name) || e.name.includes(x.name)));
  reader.append(h('div', { class: 'doc' },
    h('div', { class: 'row' }, h('h1', { class: 'grow' }, e.name), h('span', { class: 'tag', style: `color:${KIND[e.kind][1]}` }, KIND[e.kind][0]), h('button', { class: 'ghost', onclick: () => go('#/sky/' + sel) }, '看關係圖')),
    h('p', { class: 'sub' }, e.file + (e.id ? '・編號 ' + e.id : '')),
    ...amend.map(a => h('div', { class: 'amend' }, h('span', { class: 'tag gold' }, '補充設定'), ' ', h('b', {}, a.name), md(a.body.split('\n> ')[0].trim()), h('a', { class: 'ref', onclick: () => go('#/codex/' + a.key) }, '看這則補充'))),
    md(e.body.replace(new RegExp('^\\s*#{1,3}\\s+\\[?' + e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^\\n]*\\n'), '')),
    backlinks.get(sel)?.length ? h('div', {}, h('h3', {}, '相關條目'), h('div', { class: 'chips' }, [...new Set(backlinks.get(sel))].map(j => h('span', { class: 'chip', onclick: () => go('#/codex/' + j) }, W.nodes[j].name)))) : null));
  reader.scrollTop = 0;
}

// ---------- 關係圖 ----------
let skyLast = null, skyObserver = null;
function stopSky() { skyObserver?.disconnect(); skyObserver = null; }
const GROUPS = [
  { side: 'left', title: '地區', kinds: ['region'] },
  { side: 'left', title: '法則與名詞', kinds: ['rule', 'term', 'spell'] },
  { side: 'right', title: '物種', kinds: ['species'] },
  { side: 'right', title: '補充設定', kinds: ['canon'] },
];
function neighbours(k) {
  const out = new Map();
  const add = (j, tag) => { if (j === k) return; (out.get(j) || out.set(j, []).get(j)).push(tag); };
  for (const [key, list] of Object.entries(W.rel)) {
    const [a, b] = key.split('>').map(Number);
    if (a === k) for (const x of list) add(b, { dir: '→', ...x });
    if (b === k) for (const x of list) add(a, { dir: '←', ...x });
  }
  const me = W.nodes[k], names = [me.name, ...(W.entries[k]?.aliases || [])].filter(n => n.length > 1);
  for (const e of W.entries) {
    if (e.key === k || out.has(e.key)) continue;
    const inOther = names.find(n => e.body.includes(n));
    const inMine = e.name.length > 1 && W.entries[k]?.body.includes(e.name);
    if (!inOther && !inMine) continue;
    const body = inOther ? e.body : W.entries[k].body, word = inOther || e.name;
    const line = body.split('\n').find(l => l.includes(word) && !/^\s*#/.test(l)) || '';
    const at = line.indexOf(word);
    add(e.key, { dir: inOther ? '←' : '→', section: '內文提到', weak: true, text: line.slice(Math.max(0, at - 30), at + 50).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') });
  }
  return out;
}
function skySearch() {
  const box = h('div', { class: 'sky-results' });
  const input = h('input', { type: 'search', placeholder: '換一個條目：輸入名稱…', oninput: e => {
    const q = e.target.value.trim();
    box.replaceChildren(...(q ? W.nodes.filter(n => n.name.includes(q)).slice(0, 12).map(n => h('span', { class: 'chip', onclick: () => go('#/sky/' + n.key) }, h('i', { style: `background:${KIND[n.kind][1]}` }), n.name)) : []));
  }, onkeydown: e => { if (e.key === 'Enter') box.querySelector('.chip')?.click(); } });
  return h('div', { class: 'sky-search' }, input, box);
}
function viewSky(main, arg) {
  const k = arg !== undefined && W.nodes[+arg] ? +arg : skyLast != null && W.nodes[skyLast] ? skyLast : null;
  const page = h('div', { class: 'page' });
  main.append(page);
  if (k == null) {
    const count = W.nodes.map(() => 0);
    for (const [a, b] of W.links) { count[a]++; count[b]++; }
    const chip = n => h('span', { class: 'chip', onclick: () => go('#/sky/' + n.key) }, h('i', { style: `background:${KIND[n.kind][1]}` }), n.name);
    page.append(h('div', { class: 'wrap' }, h('h1', {}, '關係圖'), h('p', { class: 'sub' }, '挑一個條目，看它和哪些設定相連。'), skySearch(),
      h('h3', {}, '地區'), h('div', { class: 'chips' }, W.nodes.filter(n => n.kind === 'region').map(chip)),
      h('h3', {}, '關係最多的'), h('div', { class: 'chips' }, [...W.nodes].sort((a, b) => count[b.key] - count[a.key]).slice(0, 16).map(chip))));
    return;
  }
  skyLast = k;
  const node = W.nodes[k], entry = W.entries[k], near = neighbours(k);
  const cards = [];
  const card = (j, tags) => {
    const n = W.nodes[j], strong = tags.filter(t => !t.weak), shown = strong.length ? strong : tags.slice(0, 1);
    const labels = [...new Set(shown.map(t => (t.weak ? t.section : (t.section || '內文')) + ' ' + t.dir))].slice(0, 3);
    const text = shown.find(t => t.text)?.text;
    const el = h('div', { class: 'node' + (strong.length ? '' : ' weak'), style: `--c:${KIND[n.kind][1]}`, onclick: () => go('#/sky/' + j) },
      h('div', { class: 'row' }, h('b', {}, n.name)),
      h('div', { class: 'rels' }, labels.map(l => h('span', { class: 'rel' }, l))),
      text ? h('div', { class: 'why' }, text.replace(/\]\([^)]*\)?/g, '').replace(/[\[*|]/g, ' ').replace(/ {2,}/g, ' ').trim()) : null);
    cards.push({ el, side: null, weak: !strong.length, color: KIND[n.kind][1] });
    return el;
  };
  const columns = { left: h('div', { class: 'col' }), right: h('div', { class: 'col' }) };
  for (const g of GROUPS) {
    const list = [...near].filter(([j]) => g.kinds.includes(W.nodes[j].kind)).sort((a, b) => a[1].every(t => t.weak) - b[1].every(t => t.weak));
    if (!list.length) continue;
    const start = cards.length;
    columns[g.side].append(h('div', { class: 'group' }, h('h3', {}, `${g.title}（${list.length}）`), list.map(([j, t]) => card(j, t))));
    for (const c of cards.slice(start)) c.side = g.side;
  }
  const centre = h('div', { class: 'centre', style: `--c:${KIND[node.kind][1]}` },
    h('span', { class: 'tag', style: `color:${KIND[node.kind][1]}` }, KIND[node.kind][0]), h('h2', {}, node.name),
    h('div', { class: 'muted' }, entry.file + (entry.id ? '・' + entry.id : '')),
    h('div', { class: 'muted' }, near.size ? `${near.size} 個相關條目` : '沒有任何相連的條目'),
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { onclick: () => go('#/codex/' + k) }, '打開條目')));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const map = h('div', { class: 'map' }, svg, columns.left, h('div', { class: 'mid' }, centre), columns.right);
  page.append(skySearch(), h('div', { class: 'muted', style: 'text-align:center; margin-bottom:10px' }, '→ 這一頁提到對方　← 對方頁面提到這一頁　虛線＝只在內文出現名字　點任一個換焦點'), map);
  const draw = () => {
    const base = map.getBoundingClientRect(), c = centre.getBoundingClientRect();
    svg.setAttribute('width', base.width); svg.setAttribute('height', map.scrollHeight);
    svg.replaceChildren(...cards.map(x => {
      const r = x.el.getBoundingClientRect(), left = x.side === 'left';
      const x1 = (left ? c.left : c.right) - base.left, y1 = c.top + c.height / 2 - base.top;
      const x2 = (left ? r.right : r.left) - base.left, y2 = r.top + r.height / 2 - base.top, m = (x1 + x2) / 2;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', `M${x1} ${y1} C${m} ${y1} ${m} ${y2} ${x2} ${y2}`);
      path.setAttribute('stroke', x.color);
      if (x.weak) path.setAttribute('stroke-dasharray', '4 5');
      return path;
    }));
  };
  skyObserver = new ResizeObserver(draw);
  skyObserver.observe(map);
  page.onscroll = draw;
  draw();
}

fetch('data.json').then(r => r.json()).then(d => { W = d; indexWorld(); route(); });
