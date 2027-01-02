// 冒險分頁的後端。整份貼到 Google 試算表的 Apps Script，步驟見 game/設定步驟.md。
// 所有資料放在「data」工作表，一列一筆：A 欄是鍵，B 欄是 JSON。
var FIELDS = ['goal', 'plan', 'experiment'];
var MAX_IFS = 8;
var MAX_PLAYERS = 20;
// 玩家可自行加開的欄位：只寫今天的、每天沿用的
var DAILY_EXTRA = ['thought', 'say', 'guess'];
var KEPT_EXTRA = ['attitude', 'gamble'];
var TOGGLES = ['experiment', 'ifs', 'thought', 'say', 'guess', 'attitude', 'gamble', 'combat'];

// 在編輯器裡手動執行一次，會在執行紀錄印出管理金鑰與加入通關語
function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_KEY')) props.setProperty('ADMIN_KEY', Utilities.getUuid());
  if (!props.getProperty('JOIN_WORD')) props.setProperty('JOIN_WORD', Utilities.getUuid().slice(0, 6));
  sheet();
  Logger.log('管理金鑰：' + props.getProperty('ADMIN_KEY'));
  Logger.log('加入通關語：' + props.getProperty('JOIN_WORD'));
}

function doGet() { return reply({ ok: true }); }

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var q = JSON.parse(e.postData.contents);
    var ops = { state: opState, create: opCreate, submit: opSubmit, pull: opPull, publish: opPublish, patch: opPatch, overview: opOverview, forget: opForget, ask: opAsk, archive: opArchive, slots: opSlots, alert: opAlert, report: opReport, reports: opReports, resolve: opResolve, usageAdd: opUsageAdd, usage: opUsage, answer: opAnswer, novel: opNovel, read: opRead, portrait: opPortrait, portraitGet: opPortraitGet };
    if (!ops.hasOwnProperty(q.op)) throw new Error('不認得的操作');
    return reply(ops[q.op](q));
  } catch (err) {
    return reply({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function sheet() {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  return book.getSheetByName('data') || book.insertSheet('data');
}
function load() {
  var s = sheet(), n = s.getLastRow(), map = {};
  if (n) s.getRange(1, 1, n, 2).getValues().forEach(function (r, i) { map[r[0]] = { row: i + 1, value: JSON.parse(r[1]) }; });
  return map;
}
function save(db, key, value) {
  var s = sheet(), row = db[key] ? db[key].row : s.getLastRow() + 1;
  s.getRange(row, 1, 1, 2).setValues([[key, JSON.stringify(value)]]);
  db[key] = { row: row, value: value };
}
function list(db, prefix) {
  return Object.keys(db).filter(function (k) { return k.indexOf(prefix) === 0; }).sort().map(function (k) { return db[k].value; });
}
function text(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
function player(db, code) {
  var c = list(db, 'c:').filter(function (p) { return p.code === text(code, 40).toUpperCase(); })[0];
  if (!c) throw new Error('角色代碼不對');
  return c;
}
function admin(q) {
  if (!q.key || q.key !== PropertiesService.getScriptProperties().getProperty('ADMIN_KEY')) throw new Error('管理金鑰不對');
}
function open(c) { var o = {}; Object.keys(c).forEach(function (k) { if (k !== 'code') o[k] = c[k]; }); return o; }
// 主持人端不需要 Discord ID
function forGm(c) { var o = open(c); delete o.discord; return o; }

// 每個角色各玩各的：劇情鍵是 s:角色:天數，待結算的行動鍵是 a:角色
function storyOf(db, id) { return list(db, 's:' + id + ':'); }
function pending(db, id) { var a = db['a:' + id]; return a && !a.value.resolved ? a.value : null; }

function opState(q) {
  var db = load(), out = { ok: true, v: 10, gm: gmStatus(db) }; // v 讓網頁知道後端收得下哪些欄位
  if (q.code) {
    var c = player(db, q.code);
    out.me = open(c);
    out.portraitAt = portraitAt(db, c.id);
    out.questions = questions(db, c.id);
    out.novels = db['N:' + c.id] ? db['N:' + c.id].value : [];
    out.story = storyOf(db, c.id);
    out.day = out.story.length + 1;
    out.action = pending(db, c.id);
    var last = db['a:' + c.id];
    out.last = last && last.value.resolved ? last.value : null;
  }
  return out;
}

// 主持人多久沒來看、最久的行動等了多久（秒）。網頁靠這兩個數字判斷主持人是不是睡著了
function gmStatus(db) {
  var seen = Number(PropertiesService.getScriptProperties().getProperty('GM_SEEN')) || 0, now = Date.now();
  var at = list(db, 'a:').filter(function (a) { return !a.resolved && a.at; }).concat(unanswered(db)).map(function (a) { return a.at; });
  return {
    idle: seen ? Math.round((now - seen) / 1000) : null,
    waiting: at.length ? Math.round((now - Math.min.apply(null, at)) / 1000) : 0
  };
}

function opCreate(q) {
  var db = load();
  if (text(q.join, 40) !== PropertiesService.getScriptProperties().getProperty('JOIN_WORD')) throw new Error('加入通關語不對');
  var name = text(q.name, 20), all = list(db, 'c:');
  if (!name) throw new Error('角色要有名字');
  if (all.length >= MAX_PLAYERS) throw new Error('人數已滿');
  if (all.some(function (c) { return c.name === name; })) throw new Error('這個名字有人用了');
  var id = 'p' + ('0' + (all.length + 1)).slice(-2);
  var code = 'C-' + Utilities.getUuid().slice(0, 8).toUpperCase();
  save(db, 'c:' + id, {
    id: id, code: code, name: name, look: text(q.look, 300), motive: text(q.motive, 300), focus: text(q.focus, 300),
    standing: { persona: text(q.persona, 500), never: '', ifs: [] },
    state: { health: '完好', mana: 10, concepts: [], skills: [], insight: [], observe: [], note: '' }
  });
  return { ok: true, code: code };
}

function cleanIfs(v) {
  return (Array.isArray(v) ? v : []).slice(0, MAX_IFS)
    .map(function (x) { return { cond: text(x && x.cond, 300), then: text(x && x.then, 500) }; })
    .filter(function (x) { return x.cond || x.then; });
}

// 結算前重送會覆蓋前一次。standing 是每天沿用的固定準則，存在角色上。
// 行動標籤：最多 3 個，格式是「種類:名稱」，種類要在清單裡；不合格的直接丟掉
var TAG_KINDS = ['研究', '招式', '概念', '據點', '遠征', '跨線'];
function cleanTags(v) {
  var out = [];
  if (!Array.isArray(v)) return out;
  v.forEach(function (x) {
    var t = text(x, 60), i = t.indexOf(':');
    if (out.length < 3 && i > 0 && TAG_KINDS.indexOf(t.slice(0, i)) >= 0 && t.length > i + 1 && out.indexOf(t) < 0) out.push(t);
  });
  return out;
}

function opSubmit(q) {
  var db = load(), c = player(db, q.code);
  var a = { id: c.id, day: storyOf(db, c.id).length + 1, sent: Utilities.getUuid(), at: Date.now(), resolved: false };
  FIELDS.forEach(function (f) { a[f] = text(q[f], 1500); });
  a.tags = cleanTags(q.tags);
  a.ifs = cleanIfs(q.ifs);
  a.extra = {};
  DAILY_EXTRA.forEach(function (f) { var v = text(q.extra && q.extra[f], 500); if (v) a.extra[f] = v; });
  if (!a.goal && !a.plan) throw new Error('至少寫下想做什麼或打算怎麼做');
  if (q.standing) {
    // 想在 Discord 被標記的人才填；只收數字 ID
    if (q.standing.discord != null) c.discord = /^\d{15,22}$/.test(text(q.standing.discord, 30)) ? text(q.standing.discord, 30) : '';
    var s = q.standing, old = c.standing || {}, k = s.combat || old.combat || {};
    c.standing = {
      // 夢想：可改可清空；舊版網頁沒送就保留原本的
      dream: text(s.dream == null ? old.dream : s.dream, 500),
      persona: text(s.persona == null ? old.persona : s.persona, 500), never: text(s.never, 1500), ifs: cleanIfs(s.ifs),
      combat: { style: text(k.style, 500), ifs: cleanIfs(k.ifs), retreat: text(k.retreat, 500), risk: text(k.risk, 500) },
      notes: {},
      // 玩家平常要顯示哪些欄位
      fields: Array.isArray(s.fields) ? s.fields.filter(function (f) { return TOGGLES.indexOf(f) >= 0; }) : old.fields
    };
    KEPT_EXTRA.forEach(function (f) { c.standing.notes[f] = text(s.notes ? s.notes[f] : (old.notes || {})[f], 500); });
    save(db, 'c:' + c.id, c);
  }
  save(db, 'a:' + c.id, a);
  return { ok: true, day: a.day };
}

// 玩家刪掉自己的一條個人檔案詞條（只能刪不能加）。記在角色上而不是 state 裡，結算才不會蓋掉。
// 記下刪除時走到第幾天，之後又演出夠多次才會重新出現。
function opForget(q) {
  var db = load(), c = player(db, q.code), name = text(q.name, 40);
  var hit = (c.state.profile || []).filter(function (x) { return x.name === name; })[0];
  if (!hit) throw new Error('沒有這個詞條');
  if (hit.cat === '名聲') throw new Error('名聲是別人的看法，不能刪');
  c.forgot = c.forgot || {};
  c.forgot[name] = storyOf(db, c.id).length;
  save(db, 'c:' + c.id, c);
  return { ok: true };
}

// 玩家把研究或猜想收起來、拿回來。放在角色資料而不是 state，結算整包換掉 state 時不會被蓋掉
function opArchive(q) {
  var db = load(), c = player(db, q.code), kind = String(q.kind), key = text(q.key, 600);
  if (kind !== 'research' && kind !== 'guess') throw new Error('不認得的種類');
  if (!key) throw new Error('沒有指定項目');
  c.archive = c.archive || {};
  var list = (c.archive[kind] || []).filter(function (x) { return x !== key; });
  if (q.on) list.push(key);
  c.archive[kind] = list.slice(-100);
  save(db, 'c:' + c.id, c);
  return { ok: true };
}

// 玩家免費挑手邊招式或要留著的概念。只有第一次、或招式概念滿了剛拿到新的時候能挑；
// 之後要換得在行動裡花時段溫習。規則同 scripts/lib/slots.js
function opSlots(q) {
  var db = load(), c = player(db, q.code), st = c.state, kind = String(q.kind);
  var pick = [];
  (q.list || []).slice(0, 20).forEach(function (x) { x = text(x, 40); if (x && pick.indexOf(x) < 0) pick.push(x); });
  var slots = st.slots || {}, open = slots.open || [];
  var hand = kind === 'hand';
  if (!hand && kind !== 'concept') throw new Error('不認得的種類');
  var max = hand ? 6 : 4;
  var all = hand ? (st.skills || []).filter(function (k) { return !k.body && !/^(武藝|固骨)/.test(k.name); }).map(function (k) { return k.name; }) : (st.concepts || []);
  if (all.length <= max) throw new Error('還沒超過格數，不用挑');
  if ((hand ? slots.hand : slots.sealed) && open.indexOf(kind) < 0) throw new Error('已經挑過了，要換請在行動裡花一個時段溫習');
  if (pick.length !== max || pick.some(function (x) { return all.indexOf(x) < 0; })) throw new Error('要剛好挑 ' + max + ' 個');
  if (hand) slots.hand = pick;
  else slots.sealed = all.filter(function (x) { return pick.indexOf(x) < 0; });
  slots.open = open.filter(function (x) { return x !== kind; });
  st.slots = slots;
  save(db, 'c:' + c.id, c);
  return { ok: true };
}

// 取出待結算的行動，附上該角色的資料與過去劇情
function opPull(q) {
  admin(q);
  var props = PropertiesService.getScriptProperties();
  props.setProperty('GM_SEEN', String(Date.now()));
  // 發成功才記成上線；被 Discord 擋下就留著，隔一分鐘的下一次讀取再試
  if (props.getProperty('GM_ONLINE') !== '1' && Date.now() - (Number(props.getProperty('GM_TRIED')) || 0) > 60 * 1000) {
    props.setProperty('GM_TRIED', String(Date.now()));
    if (notifyRole('主持人上線了，送出的行動會開始結算。')) props.setProperty('GM_ONLINE', '1');
  }
  var db = load();
  return {
    ok: true,
    questions: unanswered(db),
    waiting: list(db, 'c:').map(function (c) {
      return { player: forGm(c), action: pending(db, c.id), story: storyOf(db, c.id), portraitAt: portraitAt(db, c.id) };
    }).filter(function (x) { return x.action; })
  };
}

// 主持人總覽：所有角色的狀態與劇情（不含角色代碼）
function opOverview(q) {
  admin(q);
  var db = load();
  return {
    ok: true,
    players: list(db, 'c:').map(function (c) {
      return { player: forGm(c), action: pending(db, c.id), story: storyOf(db, c.id) };
    })
  };
}

// { id, sent, title, text, report, state }；sent 要和取出時一致，避免蓋掉玩家後來改的行動
function opPublish(q) {
  admin(q);
  var db = load(), id = text(q.id, 10), c = db['c:' + id], a = c && pending(db, id);
  if (!c) throw new Error('沒有這個角色：' + id);
  if (!a) throw new Error('這個角色沒有待結算的行動');
  if (a.sent !== q.sent) throw new Error('玩家改過行動了，請重新取出');
  if (!text(q.text, 1)) throw new Error('沒有劇情內容');
  save(db, 's:' + id + ':' + ('00' + a.day).slice(-3), { day: a.day, title: text(q.title, 80), text: text(q.text, 20000), report: text(q.report, 3000) });
  if (q.state) { c.value.state = q.state; save(db, 'c:' + id, c.value); }
  a.resolved = true;
  save(db, 'a:' + id, a);
  var clock = q.state && q.state.clock, label = (clock && clock.labels && clock.labels[a.day]) || a.day;
  notify('「' + c.value.name + '」第 ' + label + ' 天的結果出來了。', c.value.discord);
  return { ok: true, day: a.day };
}

// 玩家向主持人提問：不推進劇情、不佔天數。每個角色一格，只留最近 15 則
function questions(db, id) { return db['q:' + id] ? db['q:' + id].value : []; }
function unanswered(db) {
  return list(db, 'c:').reduce(function (all, c) {
    return all.concat(questions(db, c.id).filter(function (x) { return !x.answer; })
      .map(function (x) { return { id: c.id, name: c.name, n: x.n, day: x.day, text: x.text, at: x.at }; }));
  }, []);
}
function opAsk(q) {
  var db = load(), c = player(db, q.code), asked = questions(db, c.id), words = text(q.question, 500);
  if (!words) throw new Error('先寫下想問什麼');
  if (asked.filter(function (x) { return !x.answer; }).length >= 3) throw new Error('還有三個問題沒回答，等主持人回了再問');
  var n = asked.length ? asked[asked.length - 1].n + 1 : 1;
  asked = asked.concat({ n: n, day: storyOf(db, c.id).length, at: Date.now(), text: words, answer: '' }).slice(-15);
  save(db, 'q:' + c.id, asked);
  return { ok: true, n: n };
}
// { id, n, answer }
function opAnswer(q) {
  admin(q);
  var db = load(), id = text(q.id, 10), c = db['c:' + id], asked = c ? questions(db, id) : [];
  var hit = asked.filter(function (x) { return x.n === q.n; })[0];
  if (!hit) throw new Error('沒有這個問題');
  if (!text(q.answer, 1)) throw new Error('沒有回答內容');
  hit.answer = text(q.answer, 1500);
  save(db, 'q:' + id, asked);
  notify('「' + c.value.name + '」問主持人的事有回覆了。', c.value.discord);
  return { ok: true };
}

// 章節小說：一節一格。{ id, chapter, title, sections: [{ title, text }] }
function opNovel(q) {
  admin(q);
  var db = load(), id = text(q.id, 10), chapter = Number(q.chapter), parts = Array.isArray(q.sections) ? q.sections.slice(0, 60) : [];
  if (!db['c:' + id]) throw new Error('沒有這個角色：' + id);
  if (!chapter || !parts.length) throw new Error('缺章節編號或內容');
  parts.forEach(function (p, i) { save(db, 'n:' + id + ':' + chapter + ':' + ('0' + i).slice(-2), { title: text(p.title, 80), text: text(p.text, 30000) }); });
  var index = (db['N:' + id] ? db['N:' + id].value : []).filter(function (x) { return x.chapter !== chapter; });
  index.push({ chapter: chapter, title: text(q.title, 80), count: parts.length });
  save(db, 'N:' + id, index.sort(function (a, b) { return a.chapter - b.chapter; }));
  return { ok: true, count: parts.length };
}
// 只能讀自己角色的小說
function opRead(q) {
  var db = load(), c = player(db, q.code), chapter = Number(q.chapter);
  var meta = (db['N:' + c.id] ? db['N:' + c.id].value : []).filter(function (x) { return x.chapter === chapter; })[0];
  if (!meta) throw new Error('這一章還沒寫好');
  var sections = [];
  for (var i = 0; i < meta.count; i++) sections.push(db['n:' + c.id + ':' + chapter + ':' + ('0' + i).slice(-2)].value);
  return { ok: true, sections: sections };
}

// 角色外貌圖：只給主持人看。瀏覽器先縮成小圖再傳，一格試算表放得下
function portraitAt(db, id) { return db['p:' + id] ? db['p:' + id].value.at : 0; }
function opPortrait(q) {
  var db = load(), c = player(db, q.code), data = String(q.data || '');
  if (data.length > 45000 || !/^[A-Za-z0-9+\/]+=*$/.test(data)) throw new Error('圖片太大或格式不對');
  save(db, 'p:' + c.id, { data: data, at: Date.now() });
  return { ok: true };
}
function opPortraitGet(q) {
  admin(q);
  var db = load(), hit = db['p:' + text(q.id, 10)];
  if (!hit) throw new Error('這個角色沒有上傳圖片');
  return { ok: true, data: hit.value.data, at: hit.value.at };
}

// 不等行動就補角色狀態裡的欄位（人物、約定、提醒等）：{ id, patch }
function opPatch(q) {
  admin(q);
  var db = load(), id = text(q.id, 10), c = db['c:' + id];
  if (!c) throw new Error('沒有這個角色：' + id);
  Object.keys(q.patch || {}).forEach(function (k) { c.value.state[k] = q.patch[k]; });
  save(db, 'c:' + id, c.value);
  return { ok: true };
}

// 送一則到 Discord。被限流或暫時失敗就等一下再試，最多三次；
// 還是失敗，把時間和回應碼記在指令碼屬性 NOTIFY_ERROR。發不出去不影響結算
function send(content, allowed) {
  var props = PropertiesService.getScriptProperties(), url = props.getProperty('DISCORD_WEBHOOK');
  if (!url) return false;
  var last = '';
  for (var i = 0; i < 3; i++) {
    var wait = 1500;
    try {
      var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ content: content, allowed_mentions: allowed }) });
      var code = res.getResponseCode();
      if (code < 300) return true;
      last = 'HTTP ' + code;
      if (code !== 429 && code < 500) break;
      var after = Number(res.getHeaders()['Retry-After']);
      if (after) wait = Math.min(after * 1000, 5000);
    } catch (err) {
      last = String(err.message || err);
    }
    if (i < 2) Utilities.sleep(wait);
  }
  // 錯誤訊息可能帶網址，網址等於發言權限，不能留下
  props.setProperty('NOTIFY_ERROR', new Date().toISOString() + ' ' + last.split(url).join('<webhook>'));
  return false;
}

// parse 空陣列：角色名裡就算寫了 @everyone 也不會標到人
function notify(message, userId) {
  return send((userId ? '<@' + userId + '> ' : '') + message, { parse: [], users: userId ? [userId] : [] });
}

// 結算主機回報要人處理的事。標記管理員身分組，ID 放在「指令碼屬性」DISCORD_ADMIN，沒設定就只發訊息
function opAlert(q) {
  admin(q);
  var who = String(PropertiesService.getScriptProperties().getProperty('DISCORD_ADMIN') || '').trim();
  var message = text(q.message, 500);
  if (!message) throw new Error('沒有內容');
  var role = /^\d{15,22}$/.test(who) ? who : '';
  return { ok: true, sent: send((role ? '<@&' + role + '> ' : '') + message, { parse: [], roles: role ? [role] : [] }) };
}

// 主持人記下的疑問與問題。同一筆重送只存一次
function opReport(q) {
  admin(q);
  var db = load(), n = 0;
  (q.items || []).slice(0, 50).forEach(function (x) {
    var uid = text(x.uid, 40);
    if (!uid || db['i:' + uid]) return;
    save(db, 'i:' + uid, { uid: uid, at: text(x.at, 30), id: text(x.id, 10), kind: text(x.kind, 40), what: text(x.what, 1000), handled: text(x.handled, 500), done: false });
    n++;
  });
  return { ok: true, added: n };
}

// 主機的用量紀錄，一天一列，每天最多留 150 筆
function opUsageAdd(q) {
  admin(q);
  var db = load();
  (q.items || []).slice(0, 50).forEach(function (x) {
    var at = text(x.at, 30), key = 'u:' + at.slice(0, 10), uid = text(x.uid, 40);
    var rows = db[key] ? db[key].value : [];
    if (!uid || rows.some(function (r) { return r.uid === uid; })) return;
    var row = { uid: uid, at: at, id: text(x.id, 10), kind: text(x.kind, 10), ok: !!x.ok, fresh: !!x.fresh };
    ['n', 'turns', 'ms', 'input', 'write', 'read', 'output'].forEach(function (k) { row[k] = Number(x[k]) || 0; });
    save(db, key, rows.concat(row).slice(-150));
  });
  return { ok: true };
}

// 最近 14 個有紀錄的日子
function opUsage(q) {
  admin(q);
  return { ok: true, items: [].concat.apply([], list(load(), 'u:').slice(-14)) };
}

// 未處理的全給，處理過的只留最近 50 筆
function opReports(q) {
  admin(q);
  var all = list(load(), 'i:').sort(function (a, b) { return a.at < b.at ? 1 : -1; });
  return { ok: true, items: all.filter(function (x) { return !x.done; }).concat(all.filter(function (x) { return x.done; }).slice(0, 50)) };
}

function opResolve(q) {
  admin(q);
  var db = load(), key = 'i:' + text(q.uid, 40), row = db[key];
  if (!row) throw new Error('找不到這筆');
  row.value.done = q.done !== false;
  save(db, key, row.value);
  return { ok: true };
}

// 主持人上線、下線時標記身分組。身分組 ID 放在「指令碼屬性」DISCORD_ROLE，沒設定就只發訊息不標人
function notifyRole(message) {
  var role = String(PropertiesService.getScriptProperties().getProperty('DISCORD_ROLE') || '').trim();
  if (!/^\d{15,22}$/.test(role)) role = '';
  return send((role ? '<@&' + role + '> ' : '') + message, { parse: [], roles: role ? [role] : [] });
}

// 定時執行：超過 20 分鐘沒來看就當作下線。門檻比網頁的睡眠提示長，免得結算中途被當成下線
function gmWatch() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('GM_ONLINE') !== '1') return;
  if (Date.now() - (Number(props.getProperty('GM_SEEN')) || 0) < 20 * 60 * 1000) return;
  // 同上：沒發出去就等五分鐘後再試
  if (notifyRole('主持人下線了。行動照樣可以送，回來就結算。')) props.setProperty('GM_ONLINE', '0');
}

// 在編輯器裡手動執行一次：建立每 5 分鐘檢查一次的觸發條件
function setupWatch() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'gmWatch') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('gmWatch').timeBased().everyMinutes(5).create();
  notifyRole('上下線通知設定好了。');
}

// 在編輯器裡手動執行一次：授權對外連線，並送一則測試訊息
function testDiscord() {
  var url = PropertiesService.getScriptProperties().getProperty('DISCORD_WEBHOOK');
  if (!url) throw new Error('還沒設定指令碼屬性 DISCORD_WEBHOOK');
  var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ content: '冒險通知測試' }) });
  Logger.log('已送出，回應碼 ' + res.getResponseCode());
}
