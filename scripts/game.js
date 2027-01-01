// 冒險結算工具。
//   node scripts/game.js pull                取出待結算的行動
//   node scripts/game.js wait                等到有人交行動，印出後結束
//   node scripts/game.js roll <角色> <說明> --招=<招式|無> [--弱點]   擲 2d6，加值照角色資料算
//   node scripts/game.js publish <檔案.json>  發布劇情與角色狀態
//   node scripts/game.js patch <檔案.json>    不等行動，只補角色狀態的欄位 { id, patch }
//   node scripts/game.js answer <檔案.json>  回覆玩家的提問 { id, n, answer }
//   node scripts/game.js novel <角色id> <章> <檔案.md>  上傳章節小說（第一行 # 標題，每節 ## 開頭）
//   node scripts/game.js portrait <角色id>    把玩家上傳的角色圖存到 game/結算/外貌/
//   node scripts/game.js trail                更新「旅人足跡」（publish 後會自動做）
//   node scripts/game.js map                  更新各角色的地圖（publish 後會自動做）
// 加 --local 改連本機試玩伺服器（scripts/game-preview.js）。
const fs = require('fs'), path = require('path');
const worldlog = require('./lib/worldlog');
const actionlog = require('./lib/actionlog');
const trail = require('./lib/trail');
const ledger = require('./lib/ledger');
const guesses = require('./lib/guesses');
const clock = require('./lib/clock');
const dice = require('./lib/dice');
const playermap = require('./lib/playermap');
const guard = require('./lib/guard');
const api = require('./lib/api');
const root = path.join(__dirname, '..');
const args = process.argv.slice(2), local = args.includes('--local');
const [cmd, a, b, c] = args.filter(x => !x.startsWith('--'));
const call = api(local);

// 依世界紀事的跨線紀錄，更新各角色的「迴響」
async function syncEchoes() {
  const log = worldlog.read(), { players } = await call({ op: 'overview' });
  for (const { player } of players) {
    const echoes = log.filter(x => player.name.startsWith(x.who) && x.cross.length)
      .map(x => ({ day: x.day, text: x.what.startsWith('【禮】') ? x.what : x.what + '——有人聽說了。' }));
    if (JSON.stringify(echoes) === JSON.stringify(player.state.echoes || [])) continue;
    await call({ op: 'patch', id: player.id, patch: { echoes } });
    console.log('迴響更新：' + player.name);
  }
}

// 更新各角色的「旅人足跡」
async function syncTrail() {
  const { players } = await call({ op: 'overview' });
  for (const { player, trail: next } of trail.views(players)) {
    if (JSON.stringify(next) === JSON.stringify(player.state.trail)) continue;
    await call({ op: 'patch', id: player.id, patch: { trail: next } });
    console.log('足跡更新：' + player.name);
  }
}

// 更新各角色的地圖（只含走過和聽過的地方）
async function syncMap() {
  const { players } = await call({ op: 'overview' });
  for (const { player, map } of playermap.views(players)) {
    if (JSON.stringify(map) === JSON.stringify(player.state.map)) continue;
    await call({ op: 'patch', id: player.id, patch: { map } });
    console.log('地圖更新：' + player.name);
  }
}

(async () => {
  if (cmd === 'roll') {
    if (!a || !b) throw new Error('用法：' + dice.usageText);
    const flag = args.find(x => x.startsWith('--招='));
    const used = dice.parseSkills(flag?.slice('--招='.length));
    const who = (await call({ op: 'overview' })).players.find(x => x.player.id === a || x.player.name === a);
    if (!who) throw new Error('找不到角色：' + a);
    const extra = dice.bonus(who.player.state || {}, used, args.includes('--弱點'), args.includes('--加碼'));
    const d = [1, 2].map(() => require('crypto').randomInt(1, 7));
    console.log(`${who.player.name}｜${dice.format(b, d, extra)}`);
    if (!local || process.env.GAME_DATA) dice.record({ id: who.player.id, note: b, total: d[0] + d[1] + extra.total });
  } else if (cmd === 'pull') {
    const res = await call({ op: 'pull' });
    if (!local) actionlog.save(res.waiting);
    console.log(JSON.stringify(res, null, 2));
  } else if (cmd === 'wait') {
    let res;
    while (!(res = await call({ op: 'pull' }).catch(e => { console.error(e.message); return null; }))?.waiting.length && !res?.questions?.length) await new Promise(r => setTimeout(r, 15000));
    if (!local) actionlog.save(res.waiting);
    console.log(JSON.stringify(res, null, 2));
  } else if (cmd === 'publish' && a) {
    const file = JSON.parse(fs.readFileSync(a, 'utf8'));
    // 劇情太短先擋下來（玩家反映過）；確定要短就加 --short
    const length = (file.text || '').replace(/\s/g, '').length;
    if (length < 500 && !args.includes('--short')) throw new Error(`劇情只有 ${length} 字，要 500 字以上（確定要短加 --short）`);
    if (file.state) {
      // 據點帳本的餘額照伺服器上原本的帳算，不手算
      const me = (await call({ op: 'overview' })).players.find(x => x.player.id === file.id);
      if (!me) throw new Error('找不到角色 ' + file.id);
      const moved = local && !process.env.GAME_DATA ? [] : guard.check(file.id, me.player.state);
      if (moved.length && !args.includes('--force')) throw new Error(`伺服器上的狀態和上次發布後不一樣（${moved.join('、')}），先查清楚；確定沒問題用 node scripts/settle.js accept ${file.id}`);
      // 天數：結算檔寫 days（沒寫就看帳本的 days，再沒有算 1 天）
      const days = file.days ?? file.state.base?.days ?? 1;
      file.state.clock = clock.next(me.player.state.clock, me.story.length + 1, days);
      if (file.state.base && me.player.state.base) file.state.base.days ??= days;
      const base = ledger.next(me.player.state.base, file.state.base, me.story.length + 1);
      if (base) file.state.base = base; else delete file.state.base;
      const list = guesses.next(me.player.state.guesses, file.state.guesses, me.action, me.story.length + 1);
      if (list) file.state.guesses = list;
    }
    const res = await call({ ...file, op: 'publish' });
    if (file.state && (!local || process.env.GAME_DATA)) { guard.save(file.id, file.state); dice.record({ id: file.id, published: true }); }
    if (!local) trail.record(file.id, file.id, file.state?.clock?.now ?? res.day, file.place);
    worldlog.sort();
    console.log(`已發布第 ${res.day} 天`);
    await syncEchoes();
    if (!local) await syncTrail();
    if (!local) await syncMap();
  } else if (cmd === 'answer' && a) {
    await call({ ...JSON.parse(fs.readFileSync(a, 'utf8')), op: 'answer' });
    console.log('已回覆');
  } else if (cmd === 'novel' && a && b && c) {
    const [head, ...parts] = fs.readFileSync(c, 'utf8').replace(/\r\n/g, '\n').split(/\n(?=## )/);
    const sections = parts.map(p => ({ title: p.split('\n')[0].replace(/^## /, ''), text: p.split('\n').slice(1).join('\n').trim() }));
    const res = await call({ op: 'novel', id: a, chapter: Number(b), title: head.split('\n')[0].replace(/^# /, ''), sections });
    console.log(`已上傳 ${res.count} 節`);
  } else if (cmd === 'portrait' && a) {
    if (!/^p\d+$/.test(a)) throw new Error('角色 id 像 p01');
    const res = await call({ op: 'portraitGet', id: a });
    const file = path.join(root, 'game/結算/外貌', a + '.jpg');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
    console.log(file);
  } else if (cmd === 'echoes') {
    await syncEchoes();
  } else if (cmd === 'trail') {
    await syncTrail();
  } else if (cmd === 'map') {
    await syncMap();
  } else if (cmd === 'patch' && a) {
    const patch = JSON.parse(fs.readFileSync(a, 'utf8'));
    await call({ ...patch, op: 'patch' });
    // 手動補狀態後重記快照，下次發布才不會誤判倒退
    if (!local || process.env.GAME_DATA) guard.save(patch.id, (await call({ op: 'overview' })).players.find(x => x.player.id === patch.id).player.state);
    console.log('已更新角色狀態');
  } else console.log('用法：node scripts/game.js pull|wait|roll|publish|patch|answer|novel|echoes（說明見檔案開頭）');
})().catch(e => { console.error(e.message); process.exitCode = 1; });
