// 寒冷是獨立的概念，不是抽走熱：改掉角色身上主機自擬的說明。
// conceptInfo 是防呆快照比對的欄位，快照原本一致的要一起更新
const guard = require('../lib/guard');
const NEW = '讓碰著的東西帶上寒冷，變冷、凍住。要碰得到；量越大越慢、越費力；水凍了會脹，封住四周的容器會被撐裂。';

module.exports = async (api, log) => {
  const { players } = await api({ op: 'overview' });
  for (const { player } of players) {
    const s = player.state, info = s.conceptInfo;
    if (!info?.寒冷?.startsWith('把碰著的東西的熱抽走')) continue;
    const clean = !guard.check(player.id, s).length, conceptInfo = { ...info, 寒冷: NEW };
    await api({ op: 'patch', id: player.id, patch: { conceptInfo } });
    if (clean) guard.save(player.id, { ...s, conceptInfo });
    log('已改寒冷說明', player.id);
  }
};
