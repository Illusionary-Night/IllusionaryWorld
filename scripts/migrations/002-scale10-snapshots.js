// 001 改了角色資料卻沒更新防呆快照，結算被當成狀態倒退而暫停。
// 只認點數和招式的差異：更新快照，解除因此暫停的角色。其他欄位有差就維持原狀。
const guard = require('../lib/guard'), issues = require('../lib/issues');
const OWN = ['mana', 'stamina', 'skills'];

module.exports = async (api, log) => {
  const { players } = await api({ op: 'overview' });
  for (const { player } of players) {
    const moved = guard.check(player.id, player.state);
    if (moved.some(k => !OWN.includes(k))) { log('快照另有差異，不動', player.id, moved.join('、')); continue; }
    if (moved.length) guard.save(player.id, player.state);
    const why = issues.paused()[player.id] || '';
    const named = why.startsWith('伺服器上的狀態') ? (why.match(/（(.*)）/)?.[1] || '').split('、') : [];
    if (named.length && named.every(k => OWN.includes(k))) { issues.resume(player.id); log('解除暫停', player.id); }
  }
};
