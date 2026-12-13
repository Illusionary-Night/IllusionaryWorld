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
const VIEWS = [['sky', '星圖'], ['review', '待審'], ['codex', '圖鑑'], ['issues', '問題'], ['tasks', '指令'], ['log', '紀錄']];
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
  if (!force && v === current && v !== 'codex') return;
  stopSky();
  current = v;
  const main = $('#main');
  main.replaceChildren();
  ({ sky: viewSky, review: viewReview, codex: viewCodex, issues: viewIssues, tasks: viewTasks, log: viewLog })[v](main, arg);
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

// ---------- 星圖 ----------
let skyRaf = 0;
const skyState = { off: new Set(), q: '', sel: null, view: { x: 0, y: 0, k: 1 } };
function stopSky() { cancelAnimationFrame(skyRaf); skyRaf = 0; }

function viewSky(main) {
  const canvas = h('canvas', { id: 'sky' });
  const tip = h('div', { class: 'tip', style: 'display:none' });
  const side = h('div', { class: 'side', style: 'display:none' });
  const rifts = W.issues.filter(i => i.kind === 'rift').length, gaps = W.issues.filter(i => i.kind === 'gap').length;
  const hud = h('div', { class: 'hud' }, h('div', { class: 'stats' },
    h('div', {}, h('b', {}, W.entries.length), h('br'), '條目'),
    h('div', {}, h('b', {}, W.links.length), h('br'), '關係'),
    h('div', { class: 'r' }, h('b', {}, rifts), h('br'), '矛盾裂隙'),
    h('div', { class: 'g' }, h('b', {}, gaps), h('br'), '缺漏'),
    h('div', { class: 'p' }, h('b', {}, openCount()), h('br'), '待你審')));
  const legend = h('div', { class: 'legend' }, Object.entries(KIND).map(([k, [t, c]]) => {
    const n = W.nodes.filter(x => x.kind === k).length;
    if (!n) return null;
    const chip = h('span', { class: 'chip' + (skyState.off.has(k) ? ' off' : ''), onclick: () => { skyState.off.has(k) ? skyState.off.delete(k) : skyState.off.add(k); chip.classList.toggle('off'); } }, h('i', { style: `background:${c}` }), `${t} ${n}`);
    return chip;
  }));
  const search = h('input', { type: 'search', placeholder: '搜尋條目名稱…', value: skyState.q, oninput: e => { skyState.q = e.target.value.trim(); } });
  main.append(canvas, hud, h('div', { class: 'tools' }, legend, search, h('div', { class: 'hint' }, '滾輪縮放・拖曳移動・點星星看條目。紅線是矛盾裂隙，琥珀環是缺漏，虛線圈是被提到卻還沒寫的條目。')), side, tip);

  const ctx = canvas.getContext('2d');
  const nodes = W.nodes;
  const links = W.links;
  const deg = new Array(nodes.length).fill(0);
  for (const [a, b] of links) { deg[a]++; deg[b]++; }
  const ang = { species: 0, region: 1.15, term: 2.3, rule: 3.3, spell: 4.1, canon: 0, ghost: 5.4 };
  const rad = { canon: 50, ghost: 330 };
  let alpha = nodes[0].x === undefined ? 1 : 0.15;
  nodes.forEach((n, i) => {
    n.deg = deg[i]; n.r = 3 + Math.min(8, Math.sqrt(deg[i]) * 1.7);
    if (n.x === undefined) { const a = ang[n.kind] + (Math.random() - .5) * 1.2, r = (rad[n.kind] ?? 240) * (0.5 + Math.random()); n.x = Math.cos(a) * r; n.y = Math.sin(a) * r; n.vx = n.vy = 0; }
  });
  const riftPairs = [], gapSet = new Set(), riftSet = new Set();
  for (const is of W.issues) {
    if (is.kind === 'rift') { is.entries.forEach(k => riftSet.add(k)); for (let i = 1; i < is.entries.length; i++) riftPairs.push([is.entries[0], is.entries[i]]); }
    else is.entries.forEach(k => gapSet.add(k));
  }
  const sy = skyState;
  let dpr = 1, width = 0, height = 0, hover = -1, drag = null, hoverSince = 0, focusKey = -1, focusSince = 0;
  const resize = () => { dpr = devicePixelRatio || 1; width = canvas.clientWidth; height = canvas.clientHeight; canvas.width = width * dpr; canvas.height = height * dpr; };
  resize(); new ResizeObserver(resize).observe(canvas);
  const toWorld = (px, py) => ({ x: (px - width / 2 - sy.view.x) / sy.view.k, y: (py - height / 2 - sy.view.y) / sy.view.k });
  const visible = n => !sy.off.has(n.kind);
  const matches = n => !sy.q || n.name.includes(sy.q);

  function step() {
    if (alpha < 0.02) return;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y; const d2 = dx * dx + dy * dy + 150;
        if (d2 > 90000) continue;
        const f = 1400 / d2 * alpha; dx *= f; dy *= f;
        a.vx += dx; a.vy += dy; b.vx -= dx; b.vy -= dy;
      }
    }
    for (const [i, j] of links) {
      const a = nodes[i], b = nodes[j]; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      const f = (d - 60) * 0.012 * alpha, fx = dx / d * f, fy = dy / d * f;
      a.vx += fx; a.vy += fy; b.vx -= fx; b.vy -= fy;
    }
    for (const n of nodes) {
      const r = rad[n.kind] ?? 250, tx = Math.cos(ang[n.kind]) * r * (n.kind === 'canon' ? 0 : 1), ty = Math.sin(ang[n.kind]) * r * (n.kind === 'canon' ? 0 : 1);
      n.vx += (tx - n.x) * 0.004 * alpha * 2; n.vy += (ty - n.y) * 0.004 * alpha * 2;
      if (n === drag?.node) { n.vx = n.vy = 0; continue; }
      n.vx = Math.max(-25, Math.min(25, n.vx * 0.82)); n.vy = Math.max(-25, Math.min(25, n.vy * 0.82)); n.x += n.vx; n.y += n.vy;
    }
    alpha *= 0.992;
  }

  function draw(t) {
    skyRaf = requestAnimationFrame(draw);
    step();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(width / 2 + sy.view.x, height / 2 + sy.view.y); ctx.scale(sy.view.k, sy.view.k);
    // 停在同一顆星上 1.2 秒才顯示關聯線，並用 0.35 秒淡入，滑過去不會閃爍
    const now = performance.now();
    const focus = sy.sel ?? (hover >= 0 && now - hoverSince > 1200 ? hover : -1);
    if (focus !== focusKey) { focusKey = focus; focusSince = now; }
    const fo = focus >= 0 ? Math.min(1, (now - focusSince) / 350) : 0;
    const near = new Set(focus >= 0 ? [focus, ...(backlinks.get(focus) || [])] : []);
    ctx.lineWidth = 1 / sy.view.k;
    for (const [i, j] of links) {
      const a = nodes[i], b = nodes[j];
      if (!visible(a) || !visible(b)) continue;
      const on = focus >= 0 && (i === focus || j === focus);
      ctx.strokeStyle = on ? `rgba(108,194,168,${.09 + .7 * fo})` : focus >= 0 ? `rgba(255,255,255,${.094 - .06 * fo})` : 'rgba(255,255,255,.094)';
      if (a.kind === 'ghost' || b.kind === 'ghost') ctx.setLineDash([3, 4]); else ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.setLineDash([]);
    const pulse = .55 + .45 * Math.sin(t / 420);
    for (const [i, j] of riftPairs) {
      const a = nodes[i], b = nodes[j]; if (!visible(a) || !visible(b)) continue;
      const mx = (a.x + b.x) / 2 + (b.y - a.y) * .18, my = (a.y + b.y) / 2 - (b.x - a.x) * .18;
      ctx.strokeStyle = `rgba(255,90,95,${.25 + .45 * pulse})`; ctx.lineWidth = 2.2 / sy.view.k;
      ctx.shadowColor = '#ff5a5f'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, b.x, b.y); ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.lineWidth = 1 / sy.view.k;
    for (const n of nodes) {
      if (!visible(n)) continue;
      const k = n.key, col = KIND[n.kind][1], dimF = focus >= 0 && !near.has(k), dim = dimF || !matches(n);
      ctx.globalAlpha = !matches(n) ? .18 : dimF ? 1 - .82 * fo : 1;
      ctx.fillStyle = n.kind === 'ghost' ? '#000' : col;
      if (n.kind === 'canon') { ctx.shadowColor = col; ctx.shadowBlur = 18; }
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 7); ctx.fill();
      ctx.shadowBlur = 0;
      if (n.kind === 'ghost') { ctx.strokeStyle = col; ctx.setLineDash([2, 3]); ctx.stroke(); ctx.setLineDash([]); }
      if (riftSet.has(k)) { ctx.strokeStyle = `rgba(255,90,95,${.5 + .5 * pulse})`; ctx.lineWidth = 2 / sy.view.k; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 4, 0, 7); ctx.stroke(); }
      if (gapSet.has(k)) { ctx.strokeStyle = '#e8b04a'; ctx.lineWidth = 1.6 / sy.view.k; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(n.x, n.y, n.r + (riftSet.has(k) ? 8 : 4), 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      ctx.lineWidth = 1 / sy.view.k;
      if (k === sy.sel) { ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 3, 0, 7); ctx.stroke(); }
      const label = k === hover || k === sy.sel || near.has(k) && focus >= 0 || (sy.q && matches(n)) || riftSet.has(k) || n.deg >= 7 && sy.view.k > .55 || sy.view.k > 1.6;
      if (label) { ctx.fillStyle = dim ? '#ffffff55' : '#e9e7e2'; ctx.font = `${12 / Math.min(sy.view.k, 1.3)}px system-ui, "Microsoft JhengHei"`; ctx.textAlign = 'center'; ctx.fillText(n.name, n.x, n.y - n.r - 6); }
    }
    ctx.globalAlpha = 1;
  }
  if (alpha > .9) for (let i = 0; i < 320; i++) step();
  if (!sy.inited) {
    const q = (arr, p) => arr.slice().sort((a, b) => a - b)[Math.floor(arr.length * p)];
    const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
    const x0 = q(xs, .03), x1 = q(xs, .97), y0 = q(ys, .03), y1 = q(ys, .97);
    sy.view = { k: Math.max(.25, Math.min(1.3, Math.min(width / (x1 - x0 + 200), height / (y1 - y0 + 200)))), x: 0, y: 0 };
    sy.view.x = -(x0 + x1) / 2 * sy.view.k; sy.view.y = -(y0 + y1) / 2 * sy.view.k;
    sy.inited = true;
  }
  skyRaf = requestAnimationFrame(draw);

  const pick = (px, py) => {
    const p = toWorld(px, py); let best = -1, bd = 1e9;
    for (const n of nodes) { if (!visible(n)) continue; const d = Math.hypot(n.x - p.x, n.y - p.y); if (d < Math.max(n.r + 4, 8 / sy.view.k) && d < bd) { bd = d; best = n.key; } }
    return best;
  };
  const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  canvas.onmousedown = e => {
    const [x, y] = pos(e), k = pick(x, y);
    drag = { node: k >= 0 ? nodes[k] : null, sx: x, sy: y, ox: sy.view.x, oy: sy.view.y, moved: false };
    canvas.classList.add('drag');
  };
  window.onmousemove = e => {
    if (current !== 'sky') return;
    const [x, y] = pos(e);
    if (drag) {
      if (Math.hypot(x - drag.sx, y - drag.sy) > 3) drag.moved = true;
      if (drag.node && drag.moved) { const p = toWorld(x, y); drag.node.x = p.x; drag.node.y = p.y; alpha = Math.max(alpha, .25); }
      else if (!drag.node) { sy.view.x = drag.ox + x - drag.sx; sy.view.y = drag.oy + y - drag.sy; }
    }
    const prevHover = hover;
    hover = drag?.moved ? hover : pick(x, y);
    if (hover !== prevHover) hoverSince = performance.now();
    if (hover >= 0 && !drag?.moved) { tip.style.display = 'block'; tip.style.left = x + 'px'; tip.style.top = y + 'px'; tip.textContent = `${nodes[hover].name}・${KIND[nodes[hover].kind][0]}`; }
    else tip.style.display = 'none';
  };
  window.onmouseup = () => {
    if (!drag) return;
    canvas.classList.remove('drag');
    if (!drag.moved) { const [x, y] = [drag.sx, drag.sy], k = pick(x, y); sy.sel = k >= 0 ? k : null; showSide(); }
    drag = null;
  };
  canvas.onwheel = e => {
    e.preventDefault();
    const [x, y] = pos(e), before = toWorld(x, y);
    sy.view.k = Math.min(4, Math.max(.2, sy.view.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    sy.view.x = x - width / 2 - before.x * sy.view.k; sy.view.y = y - height / 2 - before.y * sy.view.k;
  };

  function showSide() {
    const k = sy.sel;
    if (k == null) { side.style.display = 'none'; return; }
    const n = nodes[k], e = W.entries[k], list = issuesOf.get(k) || [];
    side.style.display = 'block';
    side.replaceChildren(
      h('div', { class: 'row' }, h('h3', { class: 'grow' }, n.name), h('button', { class: 'ghost', onclick: () => { sy.sel = null; showSide(); } }, '×')),
      h('div', { class: 'row' }, h('span', { class: 'tag', style: `color:${KIND[n.kind][1]}` }, KIND[n.kind][0]), e?.file ? h('span', { class: 'muted' }, e.file + (e.id ? '・' + e.id : '')) : null),
      e ? h('div', { class: 'snippet' }, e.body.replace(/^(:::.*|---)$/gm, '').trim().slice(0, 500))
        : h('p', { class: 'muted' }, '原文多處提到它，但還沒有條目。'),
      ...list.map(is => h('div', { class: 'card', style: 'padding:10px 12px; margin:8px 0' }, h('span', { class: 'tag ' + is.kind }, is.kind === 'rift' ? '矛盾' : '缺漏'), ' ', h('b', {}, is.title), h('div', { class: 'muted' }, is.text))),
      h('div', { class: 'chips', style: 'margin:10px 0' }, [...new Set(backlinks.get(k) || [])].slice(0, 24).map(j => h('span', { class: 'chip', onclick: () => { sy.sel = j; showSide(); } }, nodes[j].name))),
      h('div', { class: 'row' },
        e ? h('button', { onclick: () => go('#/codex/' + k) }, '打開圖鑑') : h('button', { class: 'fill', onclick: () => stage('task', { task: '內容補全', scope: n.name }, '補全：' + n.name, 'task:補:' + n.name) }, '請 Claude 補這個條目'),
        h('button', { class: 'ghost', onclick: () => noteDialog({ entry: n.name }) }, '留言')));
  }
  showSide();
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
const codexState = { q: '', kind: 'all' };
function viewCodex(main, arg) {
  const items = h('div', { class: 'items' });
  const reader = h('div', { class: 'reader' });
  const sel = arg !== undefined && W.entries[+arg] ? +arg : null;
  const kinds = ['all', ...Object.keys(KIND).filter(k => k !== 'ghost')];
  const search = h('input', { type: 'search', placeholder: '搜尋名稱或內文…', value: codexState.q, oninput: e => { codexState.q = e.target.value.trim(); fill(); } });
  const sel2 = h('select', { onchange: e => { codexState.kind = e.target.value; fill(); }, style: 'background:#000;color:inherit;border:1px solid var(--line);border-radius:8px;padding:6px' },
    kinds.map(k => h('option', { value: k, selected: k === codexState.kind }, k === 'all' ? '全部類型' : KIND[k][0])));
  function fill() {
    const q = codexState.q;
    const list = W.entries.filter(e => (codexState.kind === 'all' || e.kind === codexState.kind) && (!q || e.name.includes(q) || e.body.includes(q)))
      .sort((a, b) => (q ? (b.name.includes(q) - a.name.includes(q)) : 0) || (a.kind === 'canon' ? -1 : b.kind === 'canon' ? 1 : 0));
    items.replaceChildren(...list.slice(0, 400).map(e => h('div', { class: 'item' + (e.key === sel ? ' on' : ''), onclick: () => go('#/codex/' + e.key) },
      h('i', { style: `background:${KIND[e.kind][1]}` }), e.name, (issuesOf.get(e.key) || []).length ? h('small', { style: 'color:var(--rift)' }, '●') : null, h('small', {}, e.id || KIND[e.kind][0]))));
    if (!list.length) items.append(h('div', { class: 'empty' }, '沒有符合的條目'));
  }
  main.append(h('div', { class: 'codex' }, h('div', { class: 'list' }, h('div', { class: 'top' }, search, sel2), items), reader));
  fill();
  const active = items.querySelector('.on'); if (active) active.scrollIntoView({ block: 'center' });

  if (sel == null) { reader.append(h('div', { class: 'empty' }, `從左邊挑一個條目。共 ${W.entries.length} 個，含 ${W.entries.filter(e => e.kind === 'canon').length} 則正典修訂。`)); return; }
  const e = W.entries[sel], is = issuesOf.get(sel) || [];
  const amend = W.entries.filter(x => x.kind === 'canon' && x.key !== sel && (x.name.includes(e.name) || e.name.includes(x.name)));
  reader.append(h('div', { class: 'doc' },
    h('div', { class: 'row' }, h('h1', { class: 'grow' }, e.name), h('span', { class: 'tag', style: `color:${KIND[e.kind][1]}` }, KIND[e.kind][0])),
    h('p', { class: 'sub' }, e.file + (e.id ? '・編號 ' + e.id : '') + '　（選取文字可以留言給 Claude）'),
    ...amend.map(a => h('div', { class: 'amend' }, h('span', { class: 'tag gold' }, '正典已修訂'), ' ', h('b', {}, a.name), md(a.body.split('\n> ')[0].trim()), h('a', { class: 'ref', onclick: () => go('#/codex/' + a.key) }, '看正典條目'))),
    ...is.map(i => h('div', { class: 'amend', style: `border-color:${i.kind === 'rift' ? 'var(--rift)' : 'var(--gap)'}; background:transparent` }, h('span', { class: 'tag ' + i.kind }, i.kind === 'rift' ? '矛盾' : '缺漏'), ' ', h('b', {}, i.title), h('div', { class: 'muted' }, i.text))),
    md(e.body.replace(new RegExp("^\\s*#{1,3}\\s+\\[?" + e.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[^\\n]*\\n"), "")),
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
  const d = draft[p.id] ||= { keep: p.added.map(() => true), note: '', full: false };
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
