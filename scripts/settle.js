// 固定結算工具。自動結算的 Claude 只能用這支和擲骰。
//   node scripts/settle.js context <角色id>      印出結算需要的資料（精簡版）
//   node scripts/settle.js apply <結算.json>      檢查、套用、發布、記筆記與紀事
//   node scripts/settle.js answer <回答.json>     回覆玩家提問 { id, n, answer }
//   node scripts/settle.js pause|resume [角色id|all] [原因]   維護時暫停、恢復
//   node scripts/settle.js accept <角色id>        確認伺服器上的狀態是對的，重記快照
//   node scripts/settle.js issues                 列出最近的結算問題
//   node scripts/settle.js note <角色id> <種類> <內容> [怎麼處理]   記一筆疑問（host 會傳到後台）
//   node scripts/settle.js reports                從後台列出還沒處理的疑問（開發用電腦）
// 加 --local 改連本機試玩伺服器。結算檔格式見 game/自動結算.md。
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const api = require('./lib/api'), data = require('./lib/data'), worldlog = require('./lib/worldlog'), place = require('./lib/place'), { season } = require('./lib/season'), { forGM } = require('./lib/memo'), guard = require('./lib/guard'), issues = require('./lib/issues');
const { apply } = require('./lib/apply');
const dice = require('./lib/dice');
const args = process.argv.slice(2), local = args.includes('--local'), call = api(local);
const [cmd, a, ...rest] = args.filter(x => !x.startsWith('--'));
const tail = (file, n) => { try { return fs.readFileSync(file, 'utf8').replace(/\r/g, '').split('\n').filter(Boolean).slice(-n); } catch { return []; } };
const find = async id => {
  const x = (await call({ op: 'overview' })).players.find(x => x.player.id === id);
  if (!x) throw new Error('找不到角色 ' + id);
  return x;
};

// 要人處理的事：暫停該角色、記下來、通知管理者。其他角色照常
async function hold(id, what) {
  issues.pause(id, what);
  issues.add({ id, kind: '暫停', what, handled: '已暫停這個角色' });
  await call({ op: 'alert', message: `${id} 已暫停結算：${what}` }).catch(e => console.error('通知失敗：' + e.message));
}

async function publish(file) {
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (issues.isPaused(r.id)) throw new Error(r.id + ' 暫停中');
  const me = await find(r.id);
  if (!me.action || me.action.sent !== r.sent) throw new Error('沒有對應的待結算行動（可能玩家改了行動，重新讀 context）');
  const moved = guard.check(r.id, me.player.state);
  if (moved.length) {
    await hold(r.id, `伺服器上的狀態和上次發布後不一樣（${moved.join('、')}）`);
    process.exitCode = 3;
    return;
  }
  // 大成功要給附加效果，每一擲寫一句；寫在結算欄讓玩家看得到
  const great = dice.pending(r.id).filter(x => x.total >= 12), given = (r.bonus || []).filter(x => String(x).trim());
  if (given.length < great.length) throw new Error(`有 ${great.length} 次大成功（${great.map(x => x.note).join('、')}），bonus 要各寫一個附加效果`);
  if (given.length) r.report = `${r.report}\n大成功附加效果：${given.join('；')}`;
  const at = place.locate(r.place);
  if (at && !place.OPEN.includes(at.region)) throw new Error(`「${at.region || '沒填地區'}」還沒開放：角色停在邊界，place 填開放地區裡的地點，照手冊記「邊界」`);
  const names = place.approved();
  if (at && names && !names.includes(at.place)) throw new Error(`「${at.place}」不在核准的地點名單：改成名單裡地點的小位置（記在該地點底下），需要新地點就用 note 記「規則空缺」`);
  const state = apply(me.player.state, r, me.story.length + 1, at?.place);
  const out = data.file('收件', `發布-${r.id}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ id: r.id, sent: r.sent, days: r.days, title: r.title, place: r.place, text: r.text, report: r.report, state }));
  try {
    execFileSync(process.execPath, [path.join(__dirname, 'game.js'), 'publish', out, ...(local ? ['--local'] : [])], { stdio: 'inherit' });
  } catch (e) {
    // 劇情可能已經發出去、只有後面的步驟失敗；看伺服器上有沒有多一篇
    const after = await find(r.id).catch(() => null);
    if (!after || after.story.length === me.story.length) { await hold(r.id, '發布失敗'); process.exitCode = 3; return; }
    issues.add({ id: r.id, kind: '發布後步驟失敗', what: '劇情已發布，迴響、足跡或地圖可能沒更新', handled: '照常繼續' });
  }
  try { execFileSync(process.execPath, [path.join(__dirname, 'game.js'), 'echoes', ...(local ? ['--local'] : [])], { stdio: 'inherit' }); }
  catch { issues.add({ id: r.id, kind: '發布後步驟失敗', what: '迴響沒更新', handled: '照常繼續' }); }
  const after = await find(r.id), day = after.player.state.clock?.now ?? after.story.length;
  if (r.gm) fs.appendFileSync(data.file(`筆記-${r.id}.md`), `- 第 ${after.story.length} 次（故事第 ${day} 天）：${r.gm}\n`);
  if (r.chronicle) {
    const c = r.chronicle, cell = v => String(v || '').replace(/[｜\n]/g, '、');
    const old = worldlog.read(), id = Math.max(0, ...old.map(e => e.id)) + 1, where = cell(c.place || r.place);
    const level = ['地點', '地區', '世界'].includes(c.level) ? c.level : '地點';
    const follows = [].concat(c.follows || []).map(v => Number(String(v).replace('#', ''))).filter(f => old.some(e => e.id === f));
    const link = follows.length ? `｜接:${follows.map(f => '#' + f).join(',')}` : '';
    fs.appendFileSync(data.file('世界紀事.md'), `- 第 ${day} 天｜${where}｜${cell(c.what)}｜${cell(c.seen)}｜${after.player.name}｜#${id}｜級:${level}${link}\n`);
    if (!place.remember(where)) issues.add({ id: r.id, kind: '地圖缺地點', what: where, handled: '紀事照記；要補進地圖資料' });
  }
  for (const i of r.issues || []) issues.add({ id: r.id, kind: i.kind, what: i.what, handled: i.handled });
  if (state.health === '死亡') {
    issues.add({ id: r.id, kind: '角色死亡', what: r.title, handled: '已照常發布，角色暫停，等轉生開發' });
    issues.pause(r.id, '死亡，等轉生開發');
    await call({ op: 'alert', message: `${after.player.name} 在這次結算死亡` }).catch(e => console.error('通知失敗：' + e.message));
  }
  fs.rmSync(out, { force: true });
}

// 減少每次要讀的量：做完的研究只留標題、定案的猜想和上次的提示不帶、天數不帶對照表、
// 招式只有這次行動提到的才帶說明
function slim(state, action) {
  delete state.hints;
  if (state.clock) state.clock = { now: state.clock.now, sub: state.clock.sub };
  if (state.research) {
    const done = state.research.filter(r => r.stage >= 3).map(r => r.title);
    state.research = state.research.filter(r => !(r.stage >= 3));
    if (done.length) state.researchDone = done;
  }
  if (state.guesses) state.guesses = state.guesses.filter(g => !['成立', '不成立'].includes(g.status));
  if (state.skills) {
    const asked = JSON.stringify(action || {});
    state.skills = state.skills.map(k => asked.includes(k.name) ? k : k.name);
  }
}

// 角色現在在哪：足跡最後一個地圖認得的地點
function hereOf(id) {
  let feet;
  try { feet = JSON.parse(fs.readFileSync(data.file('足跡.json'), 'utf8'))[id]?.points || []; } catch { return null; }
  for (let i = feet.length - 1; i >= 0; i--) { const at = place.locate(feet[i][1]); if (at) return at; }
  return null;
}

async function context(id) {
  const x = await find(id), { player: p, action: ac, story } = x;
  const { map: _m, trail: _t, echoes, standingHints: _s, ...state } = p.state;
  // 只改主持讀到的內容，角色資料不動
  if (!process.argv.includes('--full')) {
    slim(state, ac);
    if (state.memo) { state.memo = forGM(state.memo, place.near(hereOf(id)?.place)); delete state.note; }
  }
  console.log(JSON.stringify({
    player: { id: p.id, name: p.name, look: p.look, motive: p.motive, focus: p.focus, standing: p.standing },
    action: ac, state, echoes: (echoes || []).slice(-6),
    story: story.slice(-2).map(s => ({ day: s.day, title: s.title, text: s.text, report: s.report })),
    // 已分三塊的角色只附最近 5 則；舊紀錄的機制細節已在 state，裁定留在 memo 與最近幾則
    notes: tail(data.file(`筆記-${id}.md`), p.state.memo && !process.argv.includes('--full') ? 5 : 40),
    here: hereOf(id),
    season: season(p.state.clock?.now ?? story.length, hereOf(id)?.region),
    chronicle: worldlog.relevant(p.name, p.state.clock?.now ?? story.length, hereOf(id), place.locate),
  }, null, 1));
}

// 結算檔和答案檔只能放在主持資料夾裡，免得被指去讀金鑰等別的檔案
function checkFile(file) {
  const rel = path.relative(fs.realpathSync(data.dir), fs.realpathSync(file));
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('檔案要放在主持資料夾裡');
}

(async () => {
  if ((cmd === 'apply' || cmd === 'answer') && a) checkFile(a);
  if (cmd === 'context' && a) await context(a);
  else if (cmd === 'apply' && a) await publish(a);
  else if (cmd === 'answer' && a) {
    const r = JSON.parse(fs.readFileSync(a, 'utf8'));
    await call({ op: 'answer', id: r.id, n: r.n, answer: r.answer });
    console.log('已回覆');
  } else if (cmd === 'pause') { issues.pause(a || 'all', rest.join(' ')); console.log('已暫停 ' + (a || 'all')); }
  else if (cmd === 'resume') { issues.resume(a || 'all'); console.log('已恢復 ' + (a || 'all')); }
  else if (cmd === 'accept' && a) { guard.save(a, (await find(a)).player.state); console.log('已重記 ' + a + ' 的快照'); }
  else if (cmd === 'note' && a && rest[0] && rest[1]) { issues.add({ id: a, kind: rest[0], what: rest[1], handled: rest[2] || '' });
    if (rest[0] === '邊界') await call({ op: 'alert', message: `${a} 走到未開放地區的邊界：${rest[1]}` }).catch(e => console.error('通知失敗：' + e.message));
    console.log('已記下'); }
  else if (cmd === 'reports') console.log((await call({ op: 'reports' })).items.filter(i => !i.done).map(i => `${i.at}｜${i.id}｜${i.kind}｜${i.what}｜${i.handled}｜${i.uid}`).join('\n') || '沒有未處理的');
  else if (cmd === 'usage') console.log(require('./lib/usage').report((await call({ op: 'usage' })).items));
  else if (cmd === 'issues') console.log(issues.list().slice(-30).map(i => `${i.at}｜${i.id}｜${i.kind}｜${i.what}｜${i.handled || ''}`).join('\n') || '沒有');
  else console.log('用法：node scripts/settle.js context|apply|answer|pause|resume|accept|issues|note|reports（說明見檔案開頭）');
})().catch(e => { console.error(e.message); process.exitCode = 1; });
