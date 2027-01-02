'use strict';
// 冒險分頁。資料全部在 Google 試算表，網頁只負責顯示和送出（後端見 game/Code.gs）。
const ADV_FIELDS = [
  ['goal', '今天想達成什麼'],
  ['plan', '打算怎麼做'],
  ['experiment', '想嘗試的新用法（選填）'],
];
// 還沒有專屬建議時的範例。結算後會換成 state.hints（每次結算由 GM 依角色處境重寫）
const ADV_DEFAULT = {
  goal: '先弄清楚這附近有什麼能做的事', plan: '找人聊聊，順手幫點忙換消息。寫大意就好',
  experiment: '把會的東西換個對象試試看', ifs: [{ cond: '遇到陌生人搭話', then: '先聽對方說完，不急著答應' }],
};
// 還沒有專屬建議時（新角色第 1 天、舊角色）可帶入的通用建議
const ADV_IDEAS = [
  { label: '打聽消息', goal: '弄清楚這是什麼地方、有什麼能做的事', plan: '找人聊聊，順手幫點忙換消息', experiment: '', ifs: [{ cond: '對方打聽我的來歷', then: '簡短帶過' }] },
  { label: '做工換物資', goal: '先掙到今天的吃住', plan: '找需要人手的地方，先問清楚做什麼、給什麼', experiment: '', ifs: [{ cond: '活看起來太危險', then: '回絕，另找別的' }] },
  { label: '練習摸索', goal: '看看自己能做到什麼', plan: '找個沒人打擾的地方練一練', experiment: '把會的東西（或手邊的東西）換個用法試試', ifs: [{ cond: '覺得累或不對勁', then: '停下來休息' }] },
];
// 可以自己加開或收起的欄位。daily 只用在當天，kept 每天沿用
const ADV_EXTRA = [
  ['thought', 'daily', '內心想法', '例如：有點怕，但不想被看出來'],
  ['say', 'daily', '想說的話', '例如：「我只看貨，不問來路。」或某件事絕口不提'],
  ['guess', 'daily', '招式猜想', '例如：這兩招合起來會不會……（不一定當天試）'],
  ['attitude', 'kept', '對某人的態度', '例如：信得過老嚮導；對頭目留一手'],
  ['gamble', 'kept', '賭局／交易準則', '例如：先小押看人；本錢剩一半就收手；書不拿來賭'],
];
const ADV_TOGGLES = [['experiment', '新用法'], ['ifs', '今天的如果'], ...ADV_EXTRA.map(x => [x[0], x[2]]), ['combat', '戰鬥準則']];
const ADV_SHOWN = ['experiment', 'ifs', 'combat'];
// 新手教學：欄位在前三天慢慢出現。數字是第幾天才出現
const ADV_UNLOCK = { ifs: 2, experiment: 3, fixed: 3, combat: 4, settings: 4, extras: 4 };
const ADV_TIPS = [
  '寫大意就好，不會寫可以直接按建議。今天做了什麼，會決定你領悟到的第一個概念。',
  '今天多了「如果」：先想好遇到狀況怎麼辦。嘗試會累積感悟，滿了、再成功一次就成招（第一招只要 2 點）。',
  '今天多了「新用法」和「固定準則」。學到的東西可以自己組合。新手期到今天為止。',
];

// state.ask 裡「鐘｜名稱 ●●○○」的項目單獨排一行，滑鼠移上去看說明
function advClocks(ask) {
  const clocks = (ask || []).filter(x => x.startsWith('鐘｜'));
  if (!clocks.length) return null;
  return h('div', { class: 'adv-line adv-skills' }, h('span', { class: 'muted' }, '進度鐘'), clocks.map(x =>
    advTip(x.slice(2), '一件正在發生的事。黑點是走了幾格，全部塗滿就發生。', h('span', { class: 'adv-trait' }, '擲壞或事情自己往前走都會塗格；出手處理可以讓它停住或消掉。'))));
}

function advHelp(open) {
  const part = (title, items) => [h('h3', {}, title), h('ul', {}, items.map(x => h('li', {}, x)))];
  return h('details', { class: 'adv-help', open }, h('summary', { class: 'more' }, '▸ 怎麼玩'),
    part('每天做什麼', ['寫下角色今天想做什麼、打算怎麼做，送出。結算後看發生了什麼，再寫下一天。', '寫大意就好，劇情依你的意圖發展。吃飯、過夜、包紮角色會自己處理。', '一天三個時段（白天兩個、晚上一個）。晚上拿來做事，就沒辦法好好休息。']),
    part('概念格與招式格', ['手上最多掌握 4 個概念，其餘封存，花一個時段溫習可以換回來。手邊的招練熟了，不受封存影響；用其他招、想新用法、做研究才要掌握概念。', '手邊最多放 6 招，其他招式只能當新用法使用（魔力 4、要擲骰、沒加值）。武藝、固骨這類身體記得的不佔格。', '超過格數的角色，角色欄會讓你免費挑一次；挑之前不限制。']),
    part('擲骰', ['有風險的事才擲兩顆六面骰：12 以上大成功，10～11 成功，7～9 成功但有小代價，5～6 沒成，4 以下大失敗。熟練的招式做熟悉又沒危險的事不用擲。', '打中弱點、用熟練的招式可以加值，兩招各管不同的事各 +1，最多 +2。重傷 −1。', '不能輸的時候可以「加碼」：多扣 3 點，這一擲再 +1。']),
    part('魔法與成長', ['魔力、體力各 10 點。用熟練的招式耗 2 點，嘗試新用法耗 4 點；安穩睡一晚回滿。', '每嘗試一次新用法得 1 點感悟（大成功得 2 點）。滿 3 點且成功，就頓悟成招式（第一招只要 2 點）。安穩練習一個時段 +1，但最後一點要在有風險時擲 7 以上。', '反覆觀察同一種現象 3 次，可以得到新的概念。']),
    part('進度鐘', ['一個鐘代表一件正在發生的事，黑點是已經走了幾格，全部塗滿那件事就發生。', '你擲壞會多塗一格，事情自己往前走時也會塗。出手處理可以讓它停住或消掉。']),
    part('招式缺點', ['缺點可以練掉：花一個時段練，擲出 7 以上進度 +1（有人指點加 1 點加值），滿 3 就拿掉。在行動裡寫明要改哪一招的哪個缺點。']),
    part('危險', ['第 4 天起失敗可能受傷，角色可能重傷甚至死亡，不會暫停確認。', '把撤退線寫在戰鬥準則裡。瀕死時要有人來救。受傷時體力上限 3，再受傷就是重傷。防備要先付出一點什麼，出事時才能少賠一級。']),
    part('其他', ['右上角顯示「主持人睡眠中」時照樣可以送出，醒來就結算。']));
}

// 長期與戰鬥欄位的建議。點了接在後面，不蓋掉原本寫的；GM 可用 state.standingHints 換成角色專屬的
const ADV_STANDING = {
  never: ['不主動招惹怪物', '不為了錢冒生命危險', '欠人情一定還', '不丟下同行的人'],
  persona: ['話少，先看再開口', '好奇心重，看到怪事忍不住靠近', '嘴硬心軟', '算得很清楚，不做虧本事'],
  always: [{ cond: '遇到陌生人', then: '先聽，不急著答應' }, { cond: '晚上要過夜', then: '找有人或有遮蔽的地方' }, { cond: '有人求救', then: '先看清楚狀況，再決定幫不幫' }, { cond: '魔力只剩 1', then: '當天不再練新東西' }],
  style: ['能避就避，非打不可時先觀察再動手', '護住同伴優先，打贏其次', '用地形和手邊的東西，不硬拚', '先發制人，拖久了不利'],
  orders: [{ cond: '敵人很多', then: '找窄的地方，一次只面對一個' }, { cond: '敵人比自己快', then: '不追不跑，靠遮蔽物等牠過來' }, { cond: '看不出牠怎麼攻擊', then: '先退開觀察一輪' }, { cond: '同伴倒下', then: '先把人拖出來，不繼續打' }],
  retreat: ['受傷就退', '魔力剩 2 就走', '對方不追就不打', '同伴撤完之後自己再走'],
  risk: ['實戰中不試新招', '走投無路時可以賭一把', '為了救人可以冒受傷的險', '瀕死時什麼都試'],
};

// 概念的說明（照 game/規則/概念與招式.md；新增概念時一起補，GM 也可用 state.conceptInfo 蓋過）
const ADV_CONCEPTS = {
  堅固: '讓結構不易被破壞。', 穩定: '讓一小範圍的東西較難「發作」。',
  偏斜: '讓正在發生的小事往一邊歪一點。不能憑空造事，也改不了大事。',
  誘引: '分辨念頭有沒有被推；在對方本來就想要的方向上輕推一下。用得越多，自己越容易被推。',
  蓄留: '讓一件東西把周圍的熱、聲、法術慢慢收住，之後放出。收太久會爆放。',
  傳導: '讓震動、熱、力道順著相連的東西傳過去。', 回聲: '讓收過聲響的東西把它原樣放出來。',
  塑形: '讓能改樣子的東西照心裡的模樣成形，要有現成材料；定不定得住另靠別的。',
  留痕: '受過震、挨過力的東西，裡頭細的部分排成那一下的樣子，排住了就留下。翻散、燒軟能清掉。',
  共鳴: '音高一樣的兩樣東西，一個受了震，另一個不碰也跟著應；不必出自同一處。',
  顯流: '碰著一樣東西，讓裡面正在走的靈子或力道顯出一瞬的走向。',
  累積: '把同一件小事反覆做的分量一層層攢在一件東西上，攢夠了才顯出來。',
  熟成: '讓本來就在慢慢變化的東西快一點走到下一步。要碰得到；沒在變的推不動，推過頭會壞。',
  澄: '讓混在一起的東西自己分出清濁。要等得住，不能使勁攪。',
  同化: '讓一樣東西慢慢變得跟挨著的另一樣一個質地；要貼著、要時間。',
  錨定: '固定兩點間的距離。',
};

// 名字加彈出說明：滑鼠移上去或點一下
const advTip = (label, ...text) => h('span', { class: 'adv-skill', tabindex: '0' }, label, h('span', { class: 'adv-pop' }, text));

const advStore = {
  get: k => { try { return localStorage.getItem('adv:' + k) || ''; } catch { return ''; } },
  set: (k, v) => { try { v ? localStorage.setItem('adv:' + k, v) : localStorage.removeItem('adv:' + k); } catch {} },
};
let advUrl = null;

async function advApi(body) {
  if (advUrl === null) advUrl = (await fetch('game-config.json', { cache: 'no-store' }).then(r => r.json())).endpoint || '';
  if (!advUrl) throw new Error('冒險還沒開放。');
  // 不指定 Content-Type，瀏覽器就不會先送預檢請求，Apps Script 才收得到
  const res = await fetch(advUrl, { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
  if (!res.ok) throw new Error(res.error);
  return res;
}

// 電腦版寬螢幕分三欄：左邊狀態、中間劇情與行動、右邊資料分頁
const ADV_WIDE = window.matchMedia('(min-width:1100px)');
ADV_WIDE.addEventListener('change', () => { const w = document.querySelector('.wrap.adv'); if (w) advDraw(w); });

function advColumns(left, mid, tabs) {
  const panes = tabs.filter(x => x[1]);
  let pick = advStore.get('tab');
  if (!panes.some(x => x[0] === pick)) pick = panes[0]?.[0];
  const body = h('div', { class: 'adv-tab-body' });
  const buttons = panes.map(([name, node]) => {
    // 分頁裡一律攤開，不改動手機版記住的收合狀態
    if (node.tagName === 'DETAILS') { node.ontoggle = null; node.open = true; node.classList.add('adv-pane'); }
    body.append(node);
    const b = h('button', { type: 'button', class: 'adv-tab' + (node.classList.contains('adv-fresh') ? ' fresh' : ''), onclick: () => show(name) }, name);
    return [name, node, b];
  });
  const show = name => {
    advStore.set('tab', name);
    for (const [n, node, b] of buttons) {
      node.style.display = n === name ? '' : 'none';
      b.classList.toggle('on', n === name);
      // 迴響看過就取消標記
      if (n === name && node.classList.contains('adv-fresh')) { node.querySelector('summary').dispatchEvent(new Event('click')); b.classList.remove('fresh'); }
    }
  };
  if (pick) show(pick);

  // 左右兩欄的寬度可以拖分隔線調整，記在這台裝置；中欄吃剩下的
  const DEFAULT = [280, 420], MIN = [200, 260], MID = 360;
  let size = DEFAULT;
  try { const kept = JSON.parse(advStore.get('cols')); if (kept?.length === 2 && kept.every(Number.isFinite)) size = kept; } catch {}
  size = [...size];
  const grid = h('div', { class: 'adv-cols' });
  const paint = () => { grid.style.setProperty('--left', size[0] + 'px'); grid.style.setProperty('--right', size[1] + 'px'); };
  const set = (i, width) => {
    const room = (grid.clientWidth || window.innerWidth) - size[1 - i] - MID - 28;
    size[i] = Math.round(Math.max(MIN[i], Math.min(width, Math.max(MIN[i], room))));
    paint();
  };
  const save = () => advStore.set('cols', JSON.stringify(size));
  const handle = i => {
    const sign = i ? -1 : 1;
    const bar = h('div', { class: 'adv-split', tabindex: '0', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': i ? '調整右欄寬度' : '調整左欄寬度', title: '拖曳調整寬度，點兩下還原' });
    bar.onpointerdown = e => {
      e.preventDefault();
      const x = e.clientX, from = size[i];
      bar.setPointerCapture(e.pointerId);
      bar.classList.add('drag');
      bar.onpointermove = m => set(i, from + sign * (m.clientX - x));
      bar.onlostpointercapture = () => { bar.onpointermove = null; bar.classList.remove('drag'); save(); };
    };
    bar.ondblclick = () => { size[i] = DEFAULT[i]; paint(); save(); };
    bar.onkeydown = e => {
      const step = { ArrowLeft: -20, ArrowRight: 20 }[e.key];
      if (step) { e.preventDefault(); set(i, size[i] + sign * step); save(); }
    };
    return bar;
  };
  paint();
  grid.append(
    h('div', { class: 'adv-col' }, left.filter(Boolean)), handle(0),
    h('div', { class: 'adv-col' }, mid.filter(Boolean)), handle(1),
    h('div', { class: 'adv-col' }, h('div', { class: 'adv-tabs' }, buttons.map(x => x[2])), body));
  return grid;
}

function viewAdventure(main) {
  const wrap = h('div', { class: 'wrap home adv' });
  main.append(h('div', { class: 'page' }, wrap));
  advDraw(wrap);
}

async function advDraw(wrap, notice) {
  wrap.replaceChildren(h('h1', {}, '冒險'), h('p', { class: 'muted' }, '讀取中…'));
  const code = advStore.get('code');
  let s, bad = '';
  try {
    try { s = await advApi({ op: 'state', code }); }
    catch (e) {
      if (!code || !/代碼/.test(e.message)) throw e;
      advStore.set('code', ''); bad = e.message;
      s = await advApi({ op: 'state' });
    }
  } catch (e) {
    wrap.replaceChildren(h('h1', {}, '冒險'), h('p', { class: 'muted' }, e.message),
      h('button', { onclick: () => advDraw(wrap) }, '重新讀取'));
    return;
  }
  const wide = ADV_WIDE.matches && !!s.me && s.me.state.health !== '死亡';
  wrap.classList.toggle('wide', wide);
  const head = [
    h('div', { class: 'adv-head' }, h('h1', {}, '冒險'), advStatus(s)),
    wide ? null : h('p', { class: 'lead' }, '寫下角色今天想做什麼，結算後看發生了什麼，再決定下一天。'),
    advHelp(!wide && (!s.me || s.day === 1)),
    notice || bad ? h('p', { class: 'adv-note' }, notice || bad) : null,
  ];
  const body = s.me ? advMine(wrap, s, wide) : advJoin(wrap, s);
  wrap.replaceChildren(...(wide ? [advColumns([...head, ...body.left], body.mid, body.tabs)] : [...head, ...body].filter(Boolean)));
  if (s.me && (s.action || advOpenQuestions(s))) advWatch(wrap, s);
}

const advOpenQuestions = s => (s.questions || []).filter(x => !x.answer).length;

// 等結算時每 20 秒看一次，劇情出來才重畫，不打斷正在打的字
function advWatch(wrap, s) {
  setTimeout(async () => {
    if (!wrap.isConnected) return;
    let now = null;
    try { now = await advApi({ op: 'state', code: advStore.get('code') }); } catch {}
    if (!wrap.isConnected) return;
    if (now?.gm) wrap.querySelector('.adv-gm')?.replaceWith(advStatus({ ...s, gm: now.gm }));
    if (now?.story && now.story.length > s.story.length) advDraw(wrap, '新的結果出來了。');
    else if (now && advOpenQuestions(now) < advOpenQuestions(s)) advDraw(wrap, '主持人回覆了你的問題。');
    else advWatch(wrap, s);
  }, 20000);
}

// 主持人醒著嗎：超過 5 分鐘沒來看，或有行動等超過 10 分鐘，就當作睡著了
function advStatus(s) {
  if (!s.gm) return null;
  const asleep = s.gm.idle == null || s.gm.idle > 300 || s.gm.waiting > 600;
  if (!asleep) return h('div', { class: 'adv-gm' }, h('span', { class: 'adv-pill' }, '● 主持人醒著'));
  const t = s.gm.idle, ago = t == null || t <= 300 ? '' : t < 3600 ? `（${Math.round(t / 60)} 分鐘前還在）` : t < 86400 ? `（${Math.round(t / 3600)} 小時前還在）` : `（${Math.round(t / 86400)} 天前還在）`;
  const kept = s.me?.standing || {}, combat = kept.combat || {};
  // 新手期還沒開放的欄位不提醒
  const open = k => s.me && (advStore.get(`all:${s.me.id}`) || s.day >= ADV_UNLOCK[k]);
  const todo = !s.me ? ['先建立角色，想想他的性格和在意的事'] : [
    open('combat') && !(combat.style || combat.retreat || combat.ifs?.length) && '補戰鬥準則：打法、什麼時候撤退、能不能冒險（目前是空的）',
    open('fixed') && !kept.never && '寫固定準則：絕對不做的事、平常的習慣（目前是空的）',
    open('fixed') && !kept.persona && '寫角色性格，沒寫到的事會照性格判斷（目前是空的）',
    open('ifs') && '把今天行動的「如果」想周全：最壞會發生什麼、到時怎麼辦',
    '回頭看劇情和招式，想想哪些能合起來用、哪條線想追下去',
  ].filter(Boolean);
  return h('details', { class: 'adv-gm' }, h('summary', { class: 'adv-pill asleep' }, '☾ 主持人睡眠中' + ago),
    h('div', { class: 'adv-gm-tips' }, h('p', {}, '行動照樣可以送，主持人醒來就結算。這段時間可以：'), h('ul', {}, todo.map(x => h('li', {}, x))),
      h('p', { class: 'muted' }, '準則要按「送出行動」或「更新行動」才會存起來。')));
}

// 可收合的區塊；開著或收著記在瀏覽器裡
function advFold(key, title, count, ...body) {
  return h('details', { class: 'adv-fold', open: advStore.get('open:' + key) === '1', ontoggle: e => advStore.set('open:' + key, e.target.open ? '1' : '') },
    h('summary', {}, h('span', {}, title), h('small', {}, count)), h('div', { class: 'adv-fold-body' }, body.flat(Infinity)));
}

// 概念格 4 格、手邊招式 6 格（規則同 scripts/lib/slots.js）。超過而且還沒挑、或剛滿出來時可以免費挑
const advBody = k => !!k.body || /^(武藝|固骨)/.test(k.name);
function advSlots(wrap, s, st) {
  const slots = st.slots || {}, open = slots.open || [];
  const row = (label, kids) => h('div', { class: 'adv-line adv-skills' }, h('span', { class: 'muted' }, label), kids);
  const concept = x => advTip(x, st.conceptInfo?.[x] || ADV_CONCEPTS[x] || '這個概念還沒寫說明。');
  // 滑鼠移上去或點一下顯示效果；手機靠 tabindex 取得焦點
  const skill = x => h('span', { class: 'adv-skill', tabindex: '0' }, x.name, x.plus || x.minus ? '＊' : null, x.desc ? h('span', { class: 'adv-pop' }, x.desc,
    x.plus ? h('span', { class: 'adv-trait' }, '你的優點：' + x.plus) : null,
    x.minus ? h('span', { class: 'adv-trait' }, '你的缺點：' + x.minus) : null) : null);

  const picker = (kind, names, max, chosen, title) => {
    if (s.v < 10 || names.length <= max || (chosen && !open.includes(kind))) return null;
    const picked = new Set((chosen || []).filter(n => names.includes(n)));
    const button = h('button', { class: 'fill', type: 'button', onclick: async () => {
      try { await advApi({ op: 'slots', code: advStore.get('code'), kind, list: [...picked] }); advDraw(wrap, '挑好了。'); }
      catch (e) { advDraw(wrap, e.message); }
    } });
    const count = () => { button.textContent = `確定（${picked.size}／${max}）`; button.disabled = picked.size !== max; };
    const boxes = names.map(n => h('label', { class: 'adv-check' }, h('input', { type: 'checkbox', checked: picked.has(n), onchange: e => { e.target.checked ? picked.add(n) : picked.delete(n); count(); } }), n));
    count();
    return h('div', { class: 'adv-ask' }, h('b', {}, title), h('div', { class: 'adv-line' }, boxes), button);
  };

  const names = st.concepts, sealed = slots.sealed || [], held = names.filter(x => !sealed.includes(x));
  const body = st.skills.filter(advBody), mind = st.skills.filter(k => !advBody(k));
  const hand = slots.hand;
  return [
    row(hand || slots.sealed ? `概念 ${held.length}／4` : '概念', names.length ? held.map(concept) : h('span', { class: 'muted' }, '還沒有')),
    sealed.length ? row('封存', sealed.map(concept)) : null,
    picker('concept', names, 4, slots.sealed && held, '概念最多掌握 4 個：挑要留著的，其餘封存。封存的不會消失，花一個時段溫習就能換回來。這次挑選免費。'),
    ...(hand ? [row(`手邊 ${mind.filter(k => hand.includes(k.name)).length}／6`, mind.filter(k => hand.includes(k.name)).map(skill)),
      row('記得', mind.filter(k => !hand.includes(k.name)).map(skill))] : [row('招式', st.skills.length ? mind.map(skill) : h('span', { class: 'muted' }, '還沒有'))]),
    body.length ? row('身體', body.map(skill)) : null,
    picker('hand', mind.map(k => k.name), 6, hand, '手邊最多放 6 招：沒放進來的只能當新用法使用（魔力 4、要擲骰、沒加值）。花一個時段溫習可以換一招。這次挑選免費。'),
  ].filter(Boolean);
}

// 舊筆記：一行一則「類別｜內容」，同類放一起
// 三塊筆記：身上、手上的事、知道的事（按地區 → 地點收合）
function advMemo(memo, map) {
  const list = items => items.map(x => h('p', {}, x.replace(/｜/g, '：')));
  const open = memo.todo.filter(t => !t.result), closed = memo.todo.filter(t => t.result);
  const groups = Object.entries(memo.know);
  const regionOf = place => map?.places?.find(p => p.name === place)?.region || '其他';
  const byRegion = new Map();
  for (const [place, v] of groups) if (place !== '通用') byRegion.set(regionOf(place), [...(byRegion.get(regionOf(place)) || []), [place, v]]);
  const fold = (place, v) => advFold('memo-know:' + place, place, v.length + ' 則', list(v));
  const count = memo.now.length + memo.todo.length + groups.reduce((n, [, v]) => n + v.length, 0);
  const block = (title, body) => h('section', { class: 'adv-group' }, h('h4', {}, title), [body].flat(Infinity));
  return advFold('notes', '筆記', `${count} 則`, [
    memo.now.length ? block('身上', list(memo.now)) : null,
    memo.todo.length ? block('手上的事', [list(open.map(t => t.text)),
      closed.length ? advFold('memo-closed', '已了結', closed.length + ' 件', list(closed.map(t => `${t.text} → ${t.result}`))) : null]) : null,
    groups.length ? block('知道的事', [
      memo.know['通用'] ? fold('通用', memo.know['通用']) : null,
      [...byRegion].map(([region, places]) => advFold('memo-region:' + region, region,
        places.reduce((n, [, v]) => n + v.length, 0) + ' 則', places.map(([place, v]) => fold(place, v)))),
    ]) : null,
  ]);
}
function advNotes(note, memo, map) {
  if (memo) return advMemo(memo, map);
  if (!note) return null;
  const groups = new Map(), items = note.split('\n').map(x => x.trim()).filter(Boolean);
  for (const item of items) {
    const [kind, rest] = item.includes('｜') ? item.split('｜') : ['其他', item];
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind).push(rest);
  }
  return advFold('notes', '筆記', `${items.length} 則`, [...groups].map(([kind, list]) =>
    h('section', { class: 'adv-group' }, h('h4', {}, kind), list.map(x => h('p', {}, x)))));
}

// 故事天數：舊紀錄沒有標籤，照原本的數字
let advClock = null;
const advDay = n => advClock?.labels?.[n] ?? n;

// 迴響：自己留下的事被別人遇到了。只說被聽到或看到，不說是誰、在做什麼
function advEchoes(id, echoes) {
  if (!echoes?.length) return null;
  const key = 'echoes:' + id, seen = Number(advStore.get(key)) || 0, fresh = echoes.length - seen;
  const node = advFold('echoes', '迴響', fresh > 0 ? `新的 ${fresh} 則` : `${echoes.length} 則`,
    h('p', { class: 'muted' }, '你做過的事，傳到了別人那裡。'),
    h('section', { class: 'adv-group' }, [...echoes].reverse().map(x => h('p', {}, h('span', { class: 'muted' }, `第 ${x.day} 天　`), x.text))));
  if (fresh > 0) { node.classList.add('adv-fresh'); node.querySelector('summary').addEventListener('click', () => advStore.set(key, String(echoes.length))); }
  return node;
}

// 別人在你接下來這一天走到哪裡（主持人依天數對齊後寫入）
function advTrail(trail, day) {
  // 剛發布時足跡會晚幾秒才更新，先顯示上一份並標明它是第幾天，不整塊藏掉
  if (!trail?.others?.length) return null;
  return advFold('trail', '旅人足跡', `第 ${trail.day} 天${trail.day === day ? '' : '（重新整理可更新）'}`,
    h('p', { class: 'muted' }, `其他人走到第 ${trail.day} 天時在哪裡。想去找誰，寫進行動裡。`),
    h('section', { class: 'adv-group' }, trail.others.map(x => h('p', {}, h('span', { class: 'muted' }, `${x.name}　`),
      x.place ? x.place + (x.place === trail.here ? '（你現在也在這裡）' : '') : h('span', { class: 'muted' }, `還沒走到這一天（走到第 ${x.reached} 天）`)))));
}

// 個人檔案：從實際演出整理的詞條。刪掉之後，要在那一天以後又演出 3 次才會回來
// 方子：做過的手藝（state.recipes）
function advRecipes(list) {
  if (!list?.length) return null;
  return advFold('recipes', '方子', list.length + ' 張',
    list.map(x => h('section', { class: 'adv-group' },
      h('p', {}, h('b', {}, x.name), h('span', { class: 'muted' }, '　' + x.level)),
      h('p', {}, x.how),
      x.mat ? h('p', { class: 'muted' }, '材料：' + x.mat) : null,
      x.trait ? h('p', { class: 'muted' }, '特點：' + x.trait) : null)));
}

// 詞彙本：聽過的外族詞。猜測只存在這個瀏覽器，意思要在遊戲裡用對了才確認（state.words[].meaning）
function advWords(id, words) {
  if (!words?.length) return null;
  const row = x => {
    const key = 'word:' + id + ':' + x.w;
    let right;
    if (x.meaning) right = h('span', {}, h('b', {}, x.meaning), h('span', { class: 'muted' }, '　已確認'));
    else {
      right = h('input', { type: 'text', maxlength: 40, placeholder: '你猜是什麼意思', 'aria-label': x.w + ' 的意思', oninput: e => advStore.set(key, e.target.value) });
      right.value = advStore.get(key) || '';
    }
    return h('div', { class: 'adv-word' }, h('b', {}, x.w), right, x.heard ? h('p', { class: 'muted' }, x.heard) : null);
  };
  return advFold('words', '詞彙本', `${words.filter(x => x.meaning).length} / ${words.length} 已確認`,
    h('p', { class: 'muted' }, '猜測只存在這台裝置。想知道猜得對不對，就在行動裡用用看。'),
    words.map(row));
}

function advProfile(wrap, me, st, canForget) {
  const shown = (st.profile || []).map(x => ({ ...x, days: x.days.filter(d => d > (me.forgot?.[x.name] || 0)) })).filter(x => x.days.length >= 3);
  if (!st.profile?.length) return null;
  const drop = x => {
    let armed = false;
    const b = h('button', { class: 'adv-drop', onclick: async () => {
      if (!armed) { armed = true; b.textContent = '確定刪除'; return; }
      b.disabled = true;
      try { await advApi({ op: 'forget', code: advStore.get('code'), name: x.name }); advDraw(wrap, `已刪掉「${x.name}」。`); }
      catch (e) { b.disabled = false; b.textContent = e.message; }
    } }, '刪除');
    return b;
  };
  return advFold('profile', '個人檔案', `${shown.length} 條`,
    h('p', { class: 'muted' }, '從角色實際做過的事整理出來的，你沒寫到的地方會照這些反應。性格和習慣可以刪，之後又一直這樣做會再出現。'),
    ['性格', '習慣', '名聲'].map(cat => {
      const list = shown.filter(x => x.cat === cat);
      return list.length ? h('section', { class: 'adv-group' }, h('h4', {}, cat), list.map(x => h('p', {}, h('b', {}, x.name), '　' + x.desc,
        h('span', { class: 'muted' }, `　第 ${x.days.map(advDay).join('、')} 天`), canForget && cat !== '名聲' ? drop(x) : null))) : null;
    }));
}

// 認識的人和答應過的事，由主持人結算時整理
function advBonds(st, day) {
  const people = st.people || [], promises = st.promises || [];
  if (!people.length && !promises.length) return null;
  const due = x => !x.due ? '' : x.due >= day ? `（第 ${x.due} 天前，還有 ${x.due - day} 天）` : `（原定第 ${x.due} 天，已過期）`;
  return advFold('bonds', '人物與約定', `${people.length} 人・${promises.length} 件事`,
    promises.length ? h('section', { class: 'adv-group' }, h('h4', {}, '約定與期限'), promises.map(x => h('p', {}, x.text, h('span', { class: 'muted' }, due(x))))) : null,
    people.length ? h('section', { class: 'adv-group' }, h('h4', {}, '認識的人'), people.map(x => h('p', {}, h('b', {}, x.name), h('span', { class: 'muted' }, '　' + x.note)))) : null);
}

function advForm(button, send) {
  const msg = h('span', { class: 'adv-note' });
  const btn = h('button', { onclick: async () => {
    btn.disabled = true; msg.textContent = '送出中…';
    try { const done = await send(); if (done) { msg.textContent = done; btn.disabled = false; } } catch (e) { msg.textContent = e.message; btn.disabled = false; }
  } }, button);
  return h('div', { class: 'row' }, btn, msg);
}
const advLabel = (text, control) => h('label', { class: 'adv-field' }, h('span', {}, text), control);

// 問主持人：和每天的行動分開送，不推進劇情
function advAsk(wrap, s) {
  if (s.v < 6) return null;
  const draft = 'ask:' + s.me.id;
  // 按過「清掉」的問答不再顯示（只記在這個瀏覽器）
  const goneKey = x => `ask-gone:${s.me.id}:${x.n}:${x.at}`;
  const asked = [...(s.questions || [])].reverse().filter(x => !x.answer || !advStore.get(goneKey(x)));
  const box = h('textarea', { rows: 2, maxlength: 500, 'aria-label': '想問主持人的事', placeholder: '例如：這招現在耗多少魔力？我的角色知道那件事嗎？', oninput: e => advStore.set(draft, e.target.value) });
  box.value = advStore.get(draft) || '';
  const note = h('p', { class: 'adv-note', hidden: '' });
  const send = h('button', { type: 'button', onclick: async () => {
    if (!box.value.trim()) return;
    send.disabled = true;
    try {
      await advApi({ op: 'ask', code: advStore.get('code'), question: box.value });
      advStore.set(draft, '');
      advStore.set('open:ask', '1');
      advDraw(wrap, '問題送出了，主持人看到就回。');
    } catch (e) { send.disabled = false; note.hidden = false; note.textContent = e.message; }
  } }, '送出問題');
  const waiting = asked.filter(x => !x.answer).length;
  const latest = asked.find(x => x.answer);
  const shown = asked.filter(x => !x.answer || x === latest), older = asked.filter(x => x.answer && x !== latest);
  const qa = x => {
    const row = h('div', { class: 'adv-qa' }, h('p', {}, h('b', {}, '問　'), x.text), h('p', { class: x.answer ? '' : 'muted' }, h('b', {}, '答　'), x.answer || '等主持人回覆'),
      x.answer ? h('button', { type: 'button', class: 'adv-qa-clear', onclick: () => { advStore.set(goneKey(x), '1'); row.hidden = true; } }, '清掉') : null);
    return row;
  };
  const fold = advFold('ask', '問主持人', waiting ? `${waiting} 則等回覆` : asked.length ? `${asked.length} 則` : '不推進劇情',
    h('p', { class: 'muted' }, '規則、招式、角色知道什麼，都可以在這裡問。不佔天數，也不影響今天的行動。'),
    box, send, note,
    // 攤開的只有還沒回覆的和最新一則回覆，其餘收進「先前的問答」
    shown.map(qa), older.length ? advFold('ask-old', '先前的問答', `${older.length} 則`, older.map(qa)) : null);
  return fold;
}

// 章節小說：點開才讀內容
function advNovels(novels) {
  return (novels || []).map(n => {
    const body = h('div', { class: 'adv-fold-body adv-novel' }, h('p', { class: 'muted' }, '讀取中…'));
    let loaded = false;
    return h('details', { class: 'adv-fold', ontoggle: async e => {
      if (!e.target.open || loaded) return;
      loaded = true;
      try {
        const r = await advApi({ op: 'read', code: advStore.get('code'), chapter: n.chapter });
        body.replaceChildren(...r.sections.flatMap(x => [h('h3', {}, x.title), ...x.text.split('\n').filter(t => t.trim() && t !== '---').map(t => h('p', {}, t))]));
      } catch (err) { loaded = false; body.replaceChildren(h('p', { class: 'muted' }, err.message + '（收起再點開可重試）')); }
    } }, h('summary', {}, '章節小說', h('small', {}, n.title)), body);
  });
}

function advStory(s) {
  const paras = t => (t || '').split('\n').filter(x => x.trim()).map(x => h('p', {}, x));
  const entry = x => h('div', { class: 'adv-turn' }, h('h3', {}, `第 ${advDay(x.day)} 天・${x.title}`), paras(x.text),
    x.report ? h('div', { class: 'adv-report' }, h('b', {}, '結算'), paras(x.report)) : null);
  const story = [...s.story].reverse();
  return [
    h('h2', {}, '目前劇情'),
    ...advNovels(s.novels),
    // 只攤開最新一天，之前的收在上面這一列
    story.length > 1 ? advFold('history', `之前的劇情`, `${story.length - 1} 天`, story.slice(1).map(entry)) : null,
    story.length ? entry(story[0]) : h('p', { class: 'muted' }, '你在荒漠邊緣的商隊營地：幾頂帳篷、一口深井，再過去就是半沙半土的地面。故事從你的第一個行動開始。'),
  ];
}

// 圖片縮成 JPEG 的 base64。從大到小試，直到後端放得下
async function advShrink(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('讀不了這張圖，請換 JPG 或 PNG'); });
  for (const [size, quality] of [[512, .85], [448, .75], [384, .7], [320, .6], [256, .5]]) {
    const k = Math.min(1, size / Math.max(img.width, img.height));
    const canvas = h('canvas', {});
    canvas.width = Math.max(1, Math.round(img.width * k));
    canvas.height = Math.max(1, Math.round(img.height * k));
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; // 透明背景轉 JPEG 會變黑
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
    if (data.length <= 45000) return data;
  }
  throw new Error('這張圖縮不下來，請換一張');
}

// 外貌圖只給主持人看。頁尾一個小連結，不佔版面
function advPortrait(at) {
  const note = h('span', { class: 'muted' },
    at ? `　✓ 主持人收得到你的圖（${new Date(at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 上傳）` : '');
  const link = h('a', { class: 'more', onclick: () => pick.click() }, at ? '換角色圖片' : '傳角色圖片');
  const pick = h('input', { type: 'file', accept: 'image/*', hidden: '', onchange: async () => {
    if (!pick.files[0]) return;
    note.textContent = '　上傳中…';
    try {
      await advApi({ op: 'portrait', code: advStore.get('code'), data: await advShrink(pick.files[0]) });
      note.textContent = '　✓ 圖片上傳好了（只有主持人看得到）';
      link.textContent = '換角色圖片';
    } catch (e) { note.textContent = '　' + e.message; }
    pick.value = '';
  } });
  return [link, pick, note];
}

function advMine(wrap, s, wide) {
  const me = s.me, st = me.state;
  advClock = st.clock || null;
  const today = st.clock?.now ?? s.day - 1;
  const tags = list => list.length ? list.map(x => h('span', { class: 'chip' }, x)) : h('span', { class: 'muted' }, '還沒有');
  const line = (name, ...kids) => h('div', { class: 'adv-line' }, h('span', { class: 'muted' }, name), ...kids.flat());

  const inputs = {}, hints = st.hints?.length ? st.hints : ADV_IDEAS, sample = st.hints?.[0] || ADV_DEFAULT;
  // 昨天結算過的那份行動；今天還沒送出時，每一欄都能單獨沿用
  const last = s.last && !s.action ? s.last : null;
  const ifsText = list => list.map(x => `如果${x.cond}，${x.then}`).join('\n');
  const again = (value, fill) => value?.length ? h('button', { class: 'ghost', type: 'button', title: Array.isArray(value) ? ifsText(value) : value, onclick: () => fill(value) }, '沿用昨天') : null;
  // 點建議、沿用昨天都是接在已寫的後面，不蓋掉；重複的不加，超過欄位字數就不加
  const addTo = (box, draft, text) => {
    const now = box.value.trim();
    if (!text || now.includes(text)) return;
    const next = now ? now + '\n' + text : text;
    if (next.length > (box.maxLength > 0 ? box.maxLength : 1500)) return;
    box.value = next; advStore.set(draft, next);
  };
  const addIfs = list => {
    const now = ifs.value();
    const fresh = (list || []).filter(x => !now.some(y => y.cond === x.cond && y.then === x.then));
    if (fresh.length) ifs.fill([...now, ...fresh].slice(0, 8));
  };
  // 每一欄各自挑建議：列出有填這一欄的那幾組
  const picks = (k, fill) => h('div', { class: 'adv-line adv-picks' }, again(last?.[k], fill), h('span', {}, '建議：'),
    ...hints.filter(o => o[k]?.length).map(o => h('button', { class: 'ghost', type: 'button', title: k === 'ifs' ? ifsText(o.ifs) : o[k], onclick: () => fill(o[k]) }, o.label)));
  const tagPick = advTags(`draft:${me.id}:${s.day}:tags`, st, s.action?.tags || []);
  const fields = ADV_FIELDS.map(([k, label]) => {
    const draft = `draft:${me.id}:${s.day}:${k}`;
    const box = h('textarea', { rows: k === 'plan' ? 4 : 2, placeholder: sample[k] ? '例如：' + sample[k] : '', maxlength: 1500, oninput: e => {
      if (e.target.value.endsWith('#')) { e.target.value = e.target.value.slice(0, -1); tagPick.open(); }
      advStore.set(draft, e.target.value);
    } });
    box.value = advStore.get(draft) || s.action?.[k] || '';
    inputs[k] = [box, draft];
    return h('div', {}, advLabel(label, box), picks(k, v => addTo(box, draft, v)));
  });
  const ifs = advIfs(`draft:${me.id}:${s.day}:ifs`, s.action?.ifs || [], '今天的「如果」（選填，沒發生就略過）', sample.ifs?.[0]);

  const kept = me.standing || {}, neverDraft = `draft:${me.id}:standing:never`;
  const never = h('textarea', { rows: 3, maxlength: 1500, placeholder: '例如：不主動招惹怪物；幫人之前先分析', oninput: e => advStore.set(neverDraft, e.target.value) });
  never.value = advStore.get(neverDraft) || kept.never || '';
  const always = advIfs(`draft:${me.id}:standing:ifs`, kept.ifs || [], '長期的「如果」（選填）');
  const dreamDraft = `draft:${me.id}:standing:dream`;
  const dream = h('textarea', { rows: 2, maxlength: 500, placeholder: '例如：讓新來的人買酒都聽過我的名字', oninput: e => advStore.set(dreamDraft, e.target.value) });
  dream.value = advStore.get(dreamDraft) || kept.dream || '';

  const copyLast = last ? h('button', { class: 'ghost', onclick: () => {
    for (const [k, [box, draft]] of Object.entries(inputs)) { box.value = s.last[k] || ''; advStore.set(draft, box.value); }
    ifs.fill(s.last.ifs || []);
    for (const x of extras) if (x.kind === 'daily') { x.box.value = s.last.extra?.[x.k] || ''; advStore.set(x.draft, x.box.value); }
  } }, '沿用昨天的行動') : null;

  // 研究卡、猜想本的按鈕：加進「想嘗試的新用法」，接在已寫的後面
  const tryIt = text => {
    const [box, draft] = inputs.experiment;
    addTo(box, draft, text);
    blocks.experiment.hidden = false;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // 打算欄：加一句，接在已寫的後面
  const addPlan = text => {
    const [box, draft] = inputs.plan;
    addTo(box, draft, text);
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const shelf = kind => ({
    keys: me.archive?.[kind] || [],
    build: addPlan,
    set: s.v >= 9 ? async (key, on) => {
      try { await advApi({ op: 'archive', code: advStore.get('code'), kind, key, on }); advDraw(wrap, on ? '收起來了，在「已歸檔」裡。' : '拿回來了。'); }
      catch (e) { advDraw(wrap, e.message); }
    } : null,
  });

  const apply = o => {
    // 收起來的欄位不帶入，免得送出看不到的內容
    const skip = k => blocks[k]?.hidden;
    for (const [k, [box, draft]] of Object.entries(inputs)) if (!skip(k)) addTo(box, draft, o[k]);
    // 建議帶了還沒開放的欄位（新用法）時讓它露出來，不要默默丟掉
    for (const [k, [box]] of Object.entries(inputs)) if (skip(k) && locked(k) && o[k]) addTo(box, inputs[k][1], o[k]);
    applyShown();
  };
  const ideas = h('div', { class: 'adv-line' }, h('span', {}, '沒靈感？帶入大方向（「如果」自己決定）：'), hints.map(o => h('button', { class: 'ghost', onclick: () => apply(o) }, o.label)));

  // 欄位設定與加開欄位。舊版後端收不下，v 不到 3 就不顯示
  const custom = s.v >= 3, shownKey = `fields:${me.id}`;
  let shown;
  try { shown = JSON.parse(advStore.get(shownKey)); } catch {}
  shown = new Set(shown || kept.fields || ADV_SHOWN);
  const extras = !custom ? [] : ADV_EXTRA.map(([k, kind, label, hint]) => {
    const draft = kind === 'kept' ? `draft:${me.id}:standing:${k}` : `draft:${me.id}:${s.day}:${k}`;
    const box = h('textarea', { rows: 2, maxlength: 500, placeholder: hint, oninput: e => advStore.set(draft, e.target.value) });
    box.value = advStore.get(draft) || (kind === 'kept' ? kept.notes?.[k] : s.action?.extra?.[k]) || '';
    const copy = kind === 'daily' ? again(last?.extra?.[k], v => { box.value = v; advStore.set(draft, v); }) : null;
    const field = advLabel(label + (kind === 'kept' ? '（每天沿用）' : ''), box);
    return { k, kind, box, draft, node: copy ? h('div', {}, field, h('div', { class: 'adv-line adv-picks' }, copy)) : field };
  });

  // 性格與戰鬥準則。舊版後端會丟掉這些欄位，所以 v 不到 2 就不顯示
  const more = s.v >= 2, combat = kept.combat || {};
  const blocks = {}; // 可收起的區塊：名稱 → 節點
  const keptBox = (key, saved, label, hint) => {
    const draft = `draft:${me.id}:standing:${key}`;
    const box = h('textarea', { rows: 2, maxlength: 500, placeholder: hint, oninput: e => advStore.set(draft, e.target.value) });
    box.value = advStore.get(draft) || saved || '';
    return { box, draft, node: advLabel(label, box) };
  };
  const persona = keptBox('persona', kept.persona, '性格（選填）', '例如：話少、謹慎，欠人情一定還，被看不起時會硬撐');
  const style = keptBox('style', combat.style, '打法傾向', '例如：能避就避；非打不可時先觀察再動手');
  const retreat = keptBox('retreat', combat.retreat, '撤退線', '例如：受傷就退，魔力剩 2 就跑');
  const risk = keptBox('risk', combat.risk, '冒險許可', '例如：實戰中不試新招；瀕死時可以賭一把');
  const orders = advIfs(`draft:${me.id}:standing:combat`, combat.ifs || [], '戰鬥指令（由上往下優先）', { cond: '敵人動作很慢', then: '繞到背後，不從正面打' });

  blocks.experiment = fields[2];
  blocks.ifs = h('div', {}, ifs.node, picks('ifs', addIfs));
  const tips = { ...ADV_STANDING, ...st.standingHints };
  const chips = (items, label, pick) => h('div', { class: 'adv-line adv-picks' }, h('span', {}, '加一條：'),
    items.map(x => h('button', { class: 'ghost', type: 'button', title: x.then ? `如果${x.cond}，${x.then}` : x, onclick: () => pick(x) }, label(x))));
  const addText = (key, box, draft) => chips(tips[key], x => x, x => {
    if (!box.value.includes(x)) box.value = box.value.trim() ? box.value.trim() + '\n' + x : x;
    advStore.set(draft, box.value);
  });
  const addIf = (key, block) => chips(tips[key], x => x.cond, x => {
    const now = block.value();
    if (!now.some(y => y.cond === x.cond) && now.length < 8) block.fill([...now, x]);
  });
  const fixedBox = h('div', {}, h('h2', {}, '固定準則'),
    h('p', { class: 'muted' }, '寫一次，每天都生效。要改的話改完跟行動一起送出。'),
    s.v >= 8 ? [advLabel('夢想（選填）', dream), h('p', { class: 'muted' }, '最後想變成什麼、做成什麼。不影響擲骰，只影響你會遇到什麼；隨時可以改。')] : null,
    advLabel('行動準則與絕對不做的事（GM 一定遵守）', never), addText('never', never, neverDraft),
    always.node, addIf('always', always),
    more ? [persona.node, addText('persona', persona.box, persona.draft)] : null);
  blocks.fixed = fixedBox;
  const combatBox = more ? h('div', {}, h('h2', {}, '戰鬥準則'),
    h('p', { class: 'muted' }, '全部選填。打起來時角色照這些行動，沒寫到的依性格和經驗判斷。注意：角色可能重傷或死亡，不會暫停確認，請想好什麼時候該退。'),
    style.node, addText('style', style.box, style.draft), orders.node, addIf('orders', orders),
    retreat.node, addText('retreat', retreat.box, retreat.draft), risk.node, addText('risk', risk.box, risk.draft)) : null;
  for (const x of extras) blocks[x.k] = x.node;
  if (combatBox) blocks.combat = combatBox;
  // 收起只是藏起來，打過的字和已存的準則都還在
  // 新手期還沒解鎖的先不顯示；老角色和按了「全部打開」的人不受影響
  const allKey = `all:${me.id}`;
  const locked = k => !advStore.get(allKey) && s.day < (ADV_UNLOCK[ADV_EXTRA.some(x => x[0] === k) ? 'extras' : k] || 1);
  const applyShown = () => { for (const [k, node] of Object.entries(blocks)) node.hidden = (locked(k) && !inputs[k]?.[0].value) || (custom && k !== 'fixed' && !shown.has(k)); };
  applyShown();
  const tip = s.day <= ADV_TIPS.length && !advStore.get(allKey) ? h('div', { class: 'adv-ask' }, h('b', {}, `新手提示・第 ${s.day} 次行動`), h('p', {}, ADV_TIPS[s.day - 1]),
    h('button', { class: 'ghost', onclick: () => { advStore.set(allKey, '1'); advDraw(wrap); } }, '我會玩了，全部打開')) : null;
  const dcDraft = `draft:${me.id}:standing:discord`;
  const dc = h('input', { type: 'text', inputmode: 'numeric', maxlength: 22, placeholder: '一串數字', oninput: e => advStore.set(dcDraft, e.target.value) });
  dc.value = advStore.get(dcDraft) || me.discord || '';
  const settings = custom ? h('details', { class: 'adv-settings' }, h('summary', { class: 'more' }, '＋ 加欄位／設定平常顯示哪些'),
    h('div', { class: 'adv-line' }, ADV_TOGGLES.map(([k, label]) => h('label', { class: 'adv-check' },
      h('input', { type: 'checkbox', checked: shown.has(k), onchange: e => { e.target.checked ? shown.add(k) : shown.delete(k); advStore.set(shownKey, JSON.stringify([...shown])); applyShown(); } }), label))),
    s.v >= 4 ? [advLabel('Discord 使用者 ID（選填，結果出來時想被標記才填）', dc),
      h('p', { class: 'muted' }, 'Discord 設定 → 進階 → 開啟開發者模式，再對自己的名字按右鍵「複製使用者 ID」。清空就不標記。')] : null,
    h('p', { class: 'muted' }, '收起的欄位內容不會刪掉。設定跟下一次送出的行動一起存起來。')) : null;

  if (st.health === '死亡') return [
    ...advStory(s),
    advAsk(wrap, s),
    h('h2', {}, me.name),
    h('p', {}, '這個角色的故事到這裡結束了。'),
    h('button', { onclick: () => { advStore.set('code', ''); advDraw(wrap); } }, '建立新角色'),
  ].filter(Boolean);

  const story = [...advStory(s), advAsk(wrap, s)];
  const who = [
    h('h2', {}, me.name),
    line('狀態', h('b', {}, st.health)),
    line('魔力', h('b', {}, '●'.repeat(Math.max(0, st.mana)) + '○'.repeat(Math.max(0, 10 - st.mana)))),
    line('體力', h('b', {}, '●'.repeat(Math.max(0, st.stamina ?? 10)) + '○'.repeat(Math.max(0, 10 - (st.stamina ?? 10))))),
    ...advSlots(wrap, s, st),
    h('div', { class: 'adv-line adv-skills' }, h('span', { class: 'muted' }, '感悟'), st.insight.length
      ? st.insight.map(x => advTip(`${x.name} ${x.points}/${x.need ?? 3}`, x.desc || '正在摸索的新用法。',
        h('span', { class: 'adv-trait' }, x.points >= (x.need ?? 3) ? '已經滿了，下次成功就頓悟。' : `還差 ${(x.need ?? 3) - x.points} 點。`)))
      : h('span', { class: 'muted' }, '還沒有')),
    st.observe.length ? h('div', { class: 'adv-line adv-skills' }, h('span', { class: 'muted' }, '觀察中'), st.observe.map(x =>
      advTip(`${x.concept} ${x.count}/3`, x.desc || '反覆觀察同一種現象。', h('span', { class: 'adv-trait' }, `再觀察 ${3 - x.count} 次可以得到這個概念。`)))) : null,
  ];
  const sheets = [
    ['研究', advResearch(st.research, tryIt, shelf('research'))],
    ['猜想', advGuesses(st.guesses, tryIt, text => addPlan('把猜想立為研究課題：' + text), shelf('guess'))],
    ['人物', advBonds(st, today + 1)],
    ['筆記', advNotes(st.note, st.memo, st.map)],
    ['背包', advBag(st.bag, st.store)],
    ['據點', advBase(st.base)],
    ['地圖', advMap(st.map)],
    ['足跡', advTrail(st.trail, today + 1)],
    ['迴響', advEchoes(me.id, st.echoes)],
    ['詞彙', advWords(me.id, st.words)],
    ['方子', advRecipes(st.recipes)],
    ['檔案', advProfile(wrap, me, st, s.v >= 5)],
  ];
  const remind = [
    advClocks(st.ask),
    st.ask?.some(x => !x.startsWith('鐘｜')) ? h('div', { class: 'adv-ask' }, h('b', {}, '主持人提醒'), h('ul', {}, st.ask.filter(x => !x.startsWith('鐘｜')).map(x => h('li', {}, x)))) : null,
  ];
  const action = [
    h('h2', {}, `下一步行動（目前第 ${today} 天）` + (s.action ? '（已送出，等主持人結算）' : '')),
    h('p', {}, h('b', {}, '懶得寫？只填「今天想達成什麼」就能送出'), '，怎麼做由角色照性格和固定準則決定。'),
    h('p', { class: 'muted' }, '寫大意就好，劇情會依你的意圖發展，不一定照字面。吃飯、過夜、包紮這類常識角色會自己處理，不用寫。'),
    h('p', { class: 'muted' }, '一天三個時段（白天兩個、晚上一個），練功、探索、打聽、做工、趕路各佔一個。魔法和武藝都能練。寫超過就照順序做。'),
    tip,
    ideas,
    h('div', { class: 'adv-line' }, h('button', { class: 'ghost', onclick: () => {
      const [box, draft] = inputs.plan;
      box.value = box.value.includes('【加碼】') ? box.value.replace(/\n?【加碼】/g, '') : (box.value + '\n【加碼】').trim();
      advStore.set(draft, box.value);
    } }, '加碼：多扣 3 點，這次 +1'), h('span', { class: 'muted' }, ' 再按一次取消，可在後面寫怎麼拚')),
    hints.some(o => o.risk) ? h('ul', { class: 'adv-risk' }, hints.filter(o => o.risk).map(o => h('li', {}, h('b', {}, o.label), '：' + o.risk))) : null,
    copyLast,
    locked('settings') ? null : settings,
    ...fields,
    tagPick.node,
    ...extras.filter(x => x.kind === 'daily').map(x => x.node),
    blocks.ifs,
  ];
  const fixed = [fixedBox, ...extras.filter(x => x.kind === 'kept').map(x => x.node), combatBox].filter(Boolean);
  const send = [
    advForm(s.action ? '更新行動' : '送出行動', async () => {
      const body = { op: 'submit', code: advStore.get('code') };
      for (const [k, [box]] of Object.entries(inputs)) body[k] = box.value;
      body.tags = tagPick.value();
      body.ifs = ifs.value();
      body.standing = { never: never.value, ifs: always.value() };
      if (s.v >= 8) body.standing.dream = dream.value;
      if (custom) {
        body.extra = {};
        body.standing.notes = {};
        for (const x of extras) (x.kind === 'kept' ? body.standing.notes : body.extra)[x.k] = x.box.value;
        body.standing.fields = [...shown];
        if (s.v >= 4) body.standing.discord = dc.value.trim();
      }
      if (more) Object.assign(body.standing, { persona: persona.box.value, combat: { style: style.box.value, ifs: orders.value(), retreat: retreat.box.value, risk: risk.box.value } });
      await advApi(body);
      for (const [, draft] of Object.values(inputs)) advStore.set(draft, '');
      ifs.clearDraft();
      always.clearDraft();
      advStore.set(neverDraft, '');
      advStore.set(dreamDraft, '');
      for (const f of [persona, style, retreat, risk]) advStore.set(f.draft, '');
      orders.clearDraft();
      for (const x of extras) advStore.set(x.draft, '');
      advStore.set(dcDraft, '');
      await advDraw(wrap, `✓ 已收到你的行動。結算前都可以再改，結果出來這頁會自己更新。`);
    }),
    h('p', { class: 'foot-note' }, `角色代碼 ${advStore.get('code')}（換裝置要用，請抄下來）　`,
      h('a', { class: 'more', onclick: () => { advStore.set('code', ''); advDraw(wrap); } }, '換角色'),
      s.v >= 7 ? ['　', ...advPortrait(s.portraitAt)] : null),
  ];
  if (wide) return {
    left: [...who, ...remind],
    mid: [...story, ...action, ...send],
    tabs: [...sheets, ['準則', h('div', {}, h('p', { class: 'muted' }, '改完按中欄的「送出行動」一起存。'), fixed)]],
  };
  // 手機與窄螢幕照原本的單欄順序
  const folds = ['檔案', '迴響', '足跡', '地圖', '據點', '背包', '研究', '猜想', '詞彙', '方子', '筆記', '人物'].map(n => sheets.find(x => x[0] === n)[1]);
  return [...story, ...who, ...folds, ...remind, ...action, ...fixed, ...send].filter(Boolean);
}

// 地圖：只畫走過（實心）和聽過（空心、虛線）的地方；點地點看從那裡能去哪
function advMap(map) {
  if (!map?.places?.length) return null;
  const s = (tag, attrs, ...kids) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs || {})) if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v);
    e.append(...kids);
    return e;
  };
  const at = Object.fromEntries(map.places.map(p => [p.name, p]));
  const xs = map.places.map(p => p.x), ys = map.places.map(p => p.y);
  // 地點少的時候也留一塊夠大的畫布，字才不會被放得很大
  const w = Math.max(520, Math.max(...xs) - Math.min(...xs) + 120), ht = Math.max(260, Math.max(...ys) - Math.min(...ys) + 80);
  const view = [(Math.max(...xs) + Math.min(...xs) - w) / 2, (Math.max(...ys) + Math.min(...ys) - ht) / 2, w, ht];
  const side = h('div', { class: 'adv-map-side' }), nodes = {};
  const pick = name => {
    for (const [n, g] of Object.entries(nodes)) g.classList.toggle('on', n === name);
    const p = at[name];
    const ways = map.roads.filter(r => r.a === name || r.b === name);
    side.replaceChildren(...[h('h3', {}, name, name === map.here ? h('small', {}, '　你在這裡') : null),
      p.region ? h('p', { class: 'muted' }, '地區：' + p.region) : null,
      h('p', { class: 'muted' }, p.seen ? p.note || '' : '只聽人提過，還沒去過。'),
      p.spots ? h('p', {}, '去過的位置：' + p.spots.join('、')) : null,
      ways.length ? h('ul', {}, ways.map(r => {
        const to = r.a === name ? r.b : r.a;
        return h('li', {}, h('a', { class: 'more', onclick: () => pick(to) }, to),
          `　${r.days}　水：${r.water}`, r.far ? h('span', { class: 'adv-map-far' }, '冒險遠征') : null, r.seen ? null : h('small', { class: 'muted' }, '　沒走過'));
      })) : h('p', { class: 'muted' }, '還不知道從這裡能去哪。')].filter(Boolean));
  };
  const svg = s('svg', { viewBox: view.join(' '), class: 'adv-map-svg' },
    ...map.roads.map(r => s('line', { x1: at[r.a].x, y1: at[r.a].y, x2: at[r.b].x, y2: at[r.b].y, class: 'road' + (r.seen ? '' : ' heard') + (r.far ? ' far' : '') })),
    ...map.places.map(p => nodes[p.name] = s('g', { class: 'spot' + (p.seen ? '' : ' heard') + (p.name === map.here ? ' here' : ''), onclick: () => pick(p.name) },
      s('circle', { cx: p.x, cy: p.y, r: p.name === map.here ? 9 : 6 }),
      s('text', { x: p.x, y: p.y - 13, 'text-anchor': 'middle' }, p.name))));
  pick(map.here && at[map.here] ? map.here : map.places[0].name);
  // 世界 → 地區 → 地點 → 小位置；只列走過和聽過的
  const regions = new Map();
  for (const p of map.places) if (p.region) regions.set(p.region, [...(regions.get(p.region) || []), p]);
  const tree = [...regions].map(([region, list]) => advFold('map-region:' + region, region,
    `走過 ${list.filter(p => p.seen).length}／知道 ${list.length}`,
    h('ul', {}, list.map(p => h('li', {},
      h('a', { class: 'more', onclick: () => pick(p.name) }, p.name),
      p.name === map.here ? h('small', {}, '　你在這裡') : p.seen ? null : h('small', { class: 'muted' }, '　聽來的'),
      p.spots ? h('ul', {}, p.spots.map(x => h('li', { class: 'muted' }, x))) : null)))));
  return advFold('map', '地圖', `走過 ${map.places.filter(p => p.seen).length} 處`,
    h('div', { class: 'adv-map' }, svg, side),
    h('p', { class: 'muted' }, '實心是走過的，空心虛線是聽來的。天數和水是大概。'),
    tree.length ? h('section', { class: 'adv-group' }, h('h4', {}, '世界'), tree) : null);
}

// 據點帳本：餘額和進出由結算工具算好
function advBase(base) {
  if (!base) return null;
  const money = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
  const income = (base.lines || []).reduce((n, x) => n + x.amount, 0);
  return advFold('base', base.name || '據點', `錢匣 ${base.balance}${base.cap != null ? '/' + base.cap : ''}　每 3 天 ${money(income)}`,
    base.stockMax ? h('p', {}, '存貨　' + '●'.repeat(Math.max(0, base.stock)) + '○'.repeat(Math.max(0, base.stockMax - base.stock)),
      h('span', { class: 'muted' }, base.stock ? '　3 天用一格，空了就停收' : '　空了，補貨才有進帳')) : null,
    base.helper ? h('p', {}, `${base.helper.name}（${{ 3: '生手', 2: '熟手', 1: '老手' }[base.helper.every || 3]}）　每 ${(base.helper.every || 3) * 3} 天補一格`,
      h('span', { class: 'muted' }, `　做成 ${base.helper.made || 0} 次`)) : null,
    base.lines?.length ? h('ul', {}, base.lines.map(x => h('li', {}, `${x.what}　${money(x.amount)}`))) : null,
    base.staff?.length ? [h('h4', {}, '人手'), h('ul', {}, base.staff.map(x => h('li', {}, `${x.role}　${x.name}　不滿 ${'●'.repeat(x.grudge || 0)}${'○'.repeat(Math.max(0, 3 - (x.grudge || 0)))}`)))] : null,
    base.options?.length ? [h('h4', {}, '錢可以花在哪'), h('ul', {}, base.options.map(x => h('li', {}, h('b', {}, x.name), `　${x.cost}　${x.gain}`))), h('p', { class: 'muted' }, '想做哪一項，寫在今天的行動裡。')] : null,
    base.log?.length ? [h('h4', {}, '最近的帳'), h('ul', {}, base.log.slice().reverse().map(x => h('li', {}, `第 ${advDay(x.day)} 天　${x.text}`)))] : null);
}

// 研究：大型課題分原理、雛形、實用三段。state.research＝[{ title, stage（完成幾段 0～3）, now, need, how, log:[{day,text}] }]
const ADV_STAGES = ['原理', '雛形', '實用'];
// shelf＝{ keys: 玩家手動收起的, set(key, on), build(text): 把一句話加進打算欄 }；set 是 null 代表後端還不支援手動收
function advResearch(list, tryIt, shelf) {
  if (!list?.length) return null;
  const done = x => x.stage >= 3, kept = x => !done(x) && shelf.keys.includes(x.title);
  const stages = x => h('span', { class: 'adv-stages' }, ADV_STAGES.map((name, i) => h('span', { class: i < x.stage ? 'done' : i === x.stage ? 'doing' : '' }, name)));
  const body = x => [
    x.now ? h('p', {}, h('span', { class: 'muted' }, '現在能用　'), x.now) : null,
    x.need && !done(x) ? h('p', {}, h('span', { class: 'muted' }, '還缺　'), x.need) : null,
    x.how ? h('p', {}, h('span', { class: 'muted' }, '可以怎麼補　'), x.how) : null,
    x.log?.length ? advFold('research:' + x.title, '研究紀錄', x.log.length + ' 則',
      h('ul', {}, x.log.map(l => h('li', {}, h('b', {}, '第 ' + advDay(l.day) + ' 天'), '　' + l.text)))) : null,
  ];
  const card = x => h('div', { class: 'adv-research' },
    h('div', { class: 'adv-research-head' }, h('b', {}, x.title), stages(x)), body(x),
    h('button', { class: 'ghost', type: 'button', onclick: () => tryIt(x.title + (x.need ? '：想補上「' + x.need + '」' : '')) }, '這次研究這個'),
    shelf.set ? h('button', { class: 'ghost', type: 'button', onclick: () => shelf.set(x.title, true) }, '收起來') : null);
  const stored = x => advFold('shelved:research:' + x.title, x.title, done(x) ? '已完成' : '收起來的', stages(x), body(x),
    done(x) ? h('button', { class: 'ghost', type: 'button', onclick: () => shelf.build('以「' + x.title + '」的成果為基礎，立一個新的研究課題：') }, '以此立新課題')
      : h('button', { class: 'ghost', type: 'button', onclick: () => shelf.set(x.title, false) }, '拿回來'));
  const open = list.filter(x => !done(x) && !kept(x)), archived = list.filter(x => done(x) || kept(x));
  return advFold('research', '研究', `${open.length} 項進行中`, open.map(card),
    open.length ? h('p', { class: 'muted' }, '按「這次研究這個」會加進「想嘗試的新用法」，送出行動才算。') : null,
    archived.length ? advFold('research-archive', '已歸檔', archived.length + ' 項', archived.map(stored)) : null);
}

// 猜想本：寫過但還沒驗證的招式猜想。成立、不成立的也留著，免得重複試
function advGuesses(list, tryIt, promote, shelf) {
  if (!list?.length) return null;
  const done = x => x.status === '成立' || x.status === '不成立', kept = x => !done(x) && shelf.keys.includes(x.text);
  const btn = (label, onclick) => h('button', { class: 'ghost', type: 'button', onclick }, label);
  const item = x => h('li', {}, h('b', {}, x.status), '　' + x.text,
    x.need ? h('span', { class: 'muted' }, (done(x) ? '　' : '　缺：') + x.need) : null,
    done(x) || kept(x) ? null : btn('今天試', () => tryIt(x.text)),
    x.status === '不成立' || kept(x) ? null : btn('立為研究課題', () => promote(x.text)),
    kept(x) ? btn('拿回來', () => shelf.set(x.text, false)) : !done(x) && shelf.set ? btn('收起來', () => shelf.set(x.text, true)) : null);
  const newest = list.slice().reverse(), open = newest.filter(x => !done(x) && !kept(x)), archived = newest.filter(x => done(x) || kept(x));
  return advFold('guesses', '猜想本', `${open.length} 則待驗證`,
    open.length ? [h('ul', {}, open.map(item)), h('p', { class: 'muted' }, '按「今天試」會加進「想嘗試的新用法」，送出行動才算。記在這裡不給感悟。')] : null,
    archived.length ? advFold('guesses-archive', '已歸檔', archived.length + ' 則', h('ul', {}, archived.map(item))) : null);
}

// 背包：身上最多 5 件大件；據點倉庫不限
function advBag(bag, store) {
  if (!bag?.length && !store?.length) return null;
  const list = items => h('ul', {}, items.map(x => h('li', {}, x.name, x.note ? h('span', { class: 'muted' }, '　' + x.note) : null)));
  return advFold('bag', '背包', `身上 ${bag?.length || 0}/5` + (store?.length ? `　倉庫 ${store.length}` : ''),
    h('h4', {}, '身上'), bag?.length ? list(bag) : h('p', { class: 'muted' }, '沒有大件。'),
    store?.length ? [h('h4', {}, '據點倉庫'), list(store)] : null);
}

// 「如果⋯⋯就⋯⋯」區塊：可自由增減，沒遇到就不會用上
function advIfs(draft, saved, title, hint) {
  let start = saved;
  try { start = JSON.parse(advStore.get(draft)) || saved; } catch {}
  const list = h('div', {}), blocks = () => [...list.children];
  const value = () => blocks().map(b => { const [c, t] = b.querySelectorAll('textarea'); return { cond: c.value, then: t.value }; }).filter(x => x.cond.trim() || x.then.trim());
  const keep = () => advStore.set(draft, JSON.stringify(value()));
  const area = (text, hint, max) => { const a = h('textarea', { rows: 2, placeholder: hint, maxlength: max, oninput: keep }); a.value = text || ''; return a; };
  const add = x => {
    const block = h('div', { class: 'adv-if' },
      advLabel('如果', area(x?.cond, '例如：' + (hint?.cond || '遇到陌生人搭話'), 300)),
      advLabel('就', area(x?.then, '例如：' + (hint?.then || '先聽對方說完，不急著答應'), 500)),
      h('button', { class: 'ghost', onclick: () => { block.remove(); keep(); } }, '移除'));
    list.append(block);
  };
  const show = items => { list.replaceChildren(); (items.length ? items : [null]).forEach(add); };
  show(start);
  const node = h('div', { class: 'adv-ifs' }, h('p', {}, title), list,
    h('button', { class: 'ghost', onclick: () => { if (blocks().length < 8) add(); } }, '＋ 再加一個如果'));
  return { node, value, fill: items => { show(items); keep(); }, clearDraft: () => advStore.set(draft, '') };
}

function advJoin(wrap, s) {
  const input = (attrs) => h('input', { type: 'text', ...attrs });
  const code = input({ placeholder: 'C-XXXXXXXX' });
  const join = input({}), name = input({ maxlength: 20 }), look = input({ maxlength: 300 }), motive = input({ maxlength: 300 }), persona = input({ maxlength: 500, placeholder: '例如：話少、謹慎，欠人情一定還' });
  const picture = h('input', { type: 'file', accept: 'image/*' });
  const focus = input({ maxlength: 300, placeholder: '例如：東西是怎麼固定住的、火、怎麼保護自己' });
  return [
    h('h2', {}, '我已經有角色'),
    advLabel('角色代碼', code),
    advForm('進入', async () => {
      const value = code.value.trim().toUpperCase();
      await advApi({ op: 'state', code: value });
      advStore.set('code', value);
      await advDraw(wrap);
    }),
    h('h2', {}, '建立新角色'),
    advLabel('加入通關語（問主持人）', join),
    advLabel('名字', name),
    advLabel('外貌（選填）', look),
    s.v >= 7 ? advLabel('角色圖片（選填）', picture) : null,
    s.v >= 7 ? h('p', { class: 'muted' }, '圖片只給主持人看，畫面上不顯示。') : null,
    advLabel('為什麼上路（選填）', motive),
    advLabel('對什麼特別在意（選填）', focus),
    s.v >= 2 ? advLabel('性格（選填，之後可以改）', persona) : null,
    h('p', { class: 'muted' }, '角色一開始不會任何魔法。第 1 天做了什麼，會決定領悟到的第一個概念。'),
    advForm('建立角色', async () => {
      const res = await advApi({ op: 'create', join: join.value, name: name.value, look: look.value, motive: motive.value, focus: focus.value, persona: persona.value });
      advStore.set('code', res.code);
      // 圖片傳失敗不影響建角色，之後可以在角色頁補傳
      let failed = '';
      if (picture.files[0]) try { await advApi({ op: 'portrait', code: res.code, data: await advShrink(picture.files[0]) }); }
      catch (e) { failed = `圖片沒傳成功（${e.message}），可以在下面補傳。`; }
      await advDraw(wrap, `角色建好了。你的代碼是 ${res.code}，請抄下來。${failed}`);
    }),
  ].filter(Boolean);
}

// 行動標籤：從角色現有的研究、招式、概念、據點中選，最多 3 個。存成 ID（例如 研究:遠距通訊），顯示成 #研究-遠距通訊
function advTags(key, st, initial) {
  const LIMIT = 3;
  let picked = initial.slice(0, LIMIT);
  try { const v = JSON.parse(advStore.get(key) || 'null'); if (Array.isArray(v)) picked = v.slice(0, LIMIT); } catch { }
  const options = () => {
    const out = [];
    for (const x of st.research || []) if (x.title) out.push(['研究', x.title]);
    for (const k of st.skills || []) if (k.name) out.push(['招式', k.name]);
    for (const c of st.concepts || []) { const n = typeof c === 'string' ? c : c?.name; if (n) out.push(['概念', n]); }
    if (st.base?.name) out.push(['據點', st.base.name]);
    return out;
  };
  const save = () => advStore.set(key, picked.length ? JSON.stringify(picked) : '');
  const chips = h('div', { class: 'adv-tags' }), list = h('div', { class: 'adv-tag-list' });
  list.style.display = 'none';
  const draw = () => {
    chips.replaceChildren(...picked.map(id => h('button', { class: 'chip', type: 'button', title: '點一下取消', onclick: () => { picked = picked.filter(x => x !== id); save(); draw(); } }, '#' + id.replace(':', '-') + ' ×')),
      h('button', { class: 'ghost', type: 'button', onclick: () => { list.style.display = list.style.display === 'none' ? '' : 'none'; } }, picked.length >= LIMIT ? '已滿 ' + LIMIT + ' 個' : '加標籤'));
    const all = options();
    list.replaceChildren(...(all.length ? all : [[null, null]]).map(([kind, name]) => {
      if (!kind) return h('span', { class: 'muted' }, '還沒有可以選的項目（研究要先從猜想立項）');
      const id = kind + ':' + name, on = picked.includes(id);
      return h('button', { class: 'ghost', type: 'button', disabled: !on && picked.length >= LIMIT, onclick: () => { picked = on ? picked.filter(x => x !== id) : [...picked, id]; save(); draw(); } }, (on ? '✓ ' : '') + '#' + kind + '-' + name);
    }));
  };
  draw();
  return {
    node: h('div', { class: 'adv-line adv-tags-wrap' }, h('span', { class: 'muted' }, '標籤'), chips, list),
    value: () => picked.slice(),
    open: () => { list.style.display = ''; },
  };
}
