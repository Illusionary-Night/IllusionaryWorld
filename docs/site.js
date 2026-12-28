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
const VIEWS = [['home', '首頁'], ['updates', '最近更新'], ['codex', '圖鑑'], ['sky', '關係圖'], ['play', '冒險']];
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
  ({ home: viewHome, updates: viewUpdates, codex: viewCodex, sky: viewSky, play: viewAdventure })[current](main, arg);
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
const LEVEL = { 白: '#e9e7e2', 紅: '#ff6b6b', 橙: '#f0a35e', 黃: '#f5e08a', 綠: '#6cc2a8', 藍: '#6aa7e8', 紫: '#b79df0', 黑: '#8f8d87' };
const ORDER = ['species', 'region', 'rule', 'term', 'spell', 'canon'];
const codexState = { q: '', kind: 'all' };
const plain = n => n.replace(/（.*$/, '');

// 取出物種頁開頭的「編號」「影響等級」，從內文拿掉，改放在標題下的資訊列
function split(e) {
  let body = e.body, level = '';
  if (e.kind === 'species') {
    const m = body.match(/^\s*#+\s*影響等級\s*[:：]\s*(\S+?)色?\s*$/m);
    if (m) { level = m[1]; body = body.replace(m[0], ''); }
    body = body.replace(/^\s*#+\s*編號\s*[A-Z]\d{4}\s*$/m, '');
  }
  return { body, level };
}

function meta(e, level) {
  const row = h('div', { class: 'meta' });
  if (e.id) row.append(h('span', { class: 'tag' }, '編號 ' + e.id));
  if (level) row.append(h('span', { class: 'tag', style: `color:${LEVEL[level] || '#8f8d87'}` }, '影響等級 ' + level));
  const near = kind => [...new Set(backlinks.get(e.key) || [])].filter(j => W.nodes[j].kind === kind);
  const regions = e.kind === 'species' ? near('region') : [];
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
    (k === 'all' ? '全部' : KIND[k][0]), h('small', {}, count(k)))));
  function row(e) {
    return h('div', { class: 'item' + (e.key === sel ? ' on' : ''), onclick: () => go('#/codex/' + e.key) },
      h('i', { style: `background:${KIND[e.kind][1]}` }), plain(e.name), h('small', {}, e.id || ''));
  }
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
  if (sel == null) { reader.append(h('div', { class: 'empty' }, `從左邊挑一個條目，共 ${W.entries.length} 個。`)); return; }
  const e = W.entries[sel], { body, level } = split(e);
  const amend = W.entries.filter(x => x.kind === 'canon' && x.key !== sel && (x.name.includes(e.name) || e.name.includes(x.name)));
  const kc = KIND[e.kind][1];
  reader.append(h('div', { class: 'doc ' + e.kind },
    h('div', { class: 'row' }, h('h1', { class: 'grow' }, plain(e.name)), h('span', { class: 'tag', style: `color:${kc}` }, KIND[e.kind][0]), h('button', { class: 'ghost', onclick: () => go('#/sky/' + sel) }, '看關係圖')),
    h('p', { class: 'sub' }, e.file), meta(e, level),
    ...amend.map(a => h('div', { class: 'amend' }, h('span', { class: 'tag gold' }, '補充設定'), ' ', h('b', {}, a.name), md(a.body.split('\n> ')[0].trim()), h('a', { class: 'ref', onclick: () => go('#/codex/' + a.key) }, '看這則補充'))),
    md(body.replace(new RegExp('^\\s*#{1,3}\\s+\\[?' + e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^\\n]*\\n'), '')),
    backlinks.get(sel)?.length ? h('div', {}, h('h3', {}, '相關條目'), h('div', { class: 'chips' }, [...new Set(backlinks.get(sel))].map(j => h('span', { class: 'chip', onclick: () => go('#/codex/' + j) }, W.nodes[j].name)))) : null));
  reader.scrollTop = 0;
}

// ---------- 關係圖 ----------
// 一次看一個條目。有明確連結的，按類型分組並寫出出處；只在內文提到名字的，收成一排名字。
let skyLast = null;
function stopSky() {}
const GROUPS = [
  ['region', '地區'], ['species', '物種'], ['rule', '法則問答'], ['term', '百科名詞'], ['spell', '法術'], ['canon', '補充設定'],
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
    page.append(h('div', { class: 'wrap' }, h('h1', {}, '關係圖'), h('p', { class: 'sub' }, '挑一個條目，看它和哪些設定相連。'), skySearch(),
      h('h3', {}, '地區'), h('div', { class: 'chips' }, W.nodes.filter(n => n.kind === 'region').map(chip)),
      h('h3', {}, '關係最多的'), h('div', { class: 'chips' }, [...W.nodes].sort((a, b) => count[b.key] - count[a.key]).slice(0, 16).map(chip))));
    return;
  }
  skyLast = k;
  const node = W.nodes[k], entry = W.entries[k], near = neighbours(k);
  const strong = [...near].filter(([, t]) => t.some(x => !x.weak)), weak = [...near].filter(([, t]) => t.every(x => x.weak));
  const card = ([j, tags]) => {
    const n = W.nodes[j], real = tags.filter(t => !t.weak);
    const labels = [...new Set(real.map(t => (t.section || '內文') + ' ' + t.dir))].slice(0, 3);
    const text = real.find(t => t.text)?.text.replace(/\]\([^)]*\)?/g, '').replace(/[\[*|]/g, ' ').replace(/ {2,}/g, ' ').trim();
    return h('div', { class: 'node', style: `--c:${KIND[n.kind][1]}`, onclick: () => go('#/sky/' + j) },
      h('b', {}, plain(n.name)), h('div', { class: 'rels' }, labels.map(l => h('span', { class: 'rel' }, l))), text ? h('div', { class: 'why' }, text) : null);
  };
  const groups = GROUPS.map(([kind, title]) => [title, strong.filter(([j]) => W.nodes[j].kind === kind)]).filter(([, l]) => l.length);
  page.append(h('div', { class: 'wrap' }, skySearch(),
    h('div', { class: 'centre2', style: `--c:${KIND[node.kind][1]}` },
      h('span', { class: 'tag', style: `color:${KIND[node.kind][1]}` }, KIND[node.kind][0]), h('h2', {}, plain(node.name)),
      h('div', { class: 'muted' }, entry.file + (entry.id ? '・' + entry.id : '') + `　${strong.length} 個明確相連、${weak.length} 個只在內文提到`),
      h('button', { onclick: () => go('#/codex/' + k) }, '打開條目')),
    h('p', { class: 'muted' }, '→ 這一頁提到對方　← 對方頁面提到這一頁。點任一個換焦點。'),
    groups.length ? groups.map(([title, list]) => h('div', { class: 'group' }, h('h3', {}, `${title}（${list.length}）`), h('div', { class: 'cards' }, list.map(card)))) : h('p', { class: 'muted' }, '沒有明確連結的條目。'),
    weak.length ? h('div', { class: 'group' }, h('h3', {}, `只在內文提到名字（${weak.length}）`), h('div', { class: 'chips' }, weak.map(([j]) => chip(W.nodes[j])))) : null));
}

fetch('data.json').then(r => r.json()).then(d => { W = d; indexWorld(); route(); });

// 網頁改版時在最上面提示重新整理（打到一半的行動有存在瀏覽器，重整不會不見）
async function checkVersion() {
  const mine = $('meta[name=ver]')?.content;
  if (!mine || $('#newver')) return;
  try {
    const { v } = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json();
    if (v !== mine && !$('#newver')) document.body.append(h('button', { id: 'newver', onclick: () => location.reload() }, '網頁有新版，按這裡重新整理'));
  } catch {}
}
setInterval(checkVersion, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
