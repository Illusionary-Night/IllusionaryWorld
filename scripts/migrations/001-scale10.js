// 魔力、體力改 10 點：現有角色的數值和招式裡的消耗乘 2
const twice = t => t.replace(/多回 2 格/g, '多回 4 點')
  .replace(/耗(魔力|體力) ?([0-9]+)/g, (m, k, n) => `耗${k} ${n * 2}`)
  .replace(/(魔力|體力)(和(魔力|體力))?各耗 ?([0-9]+)/g, (m, a, b, c, n) => `${a}${b || ''}各耗 ${n * 2}`);

module.exports = async (api, log) => {
  const { players } = await api({ op: 'overview' });
  for (const { player } of players) {
    const s = player.state;
    if (s.scale === 10) continue;
    const skills = (s.skills || []).map(k => Object.fromEntries(Object.entries(k).map(([f, v]) => [f, typeof v === 'string' && f !== 'name' ? twice(v) : v])));
    await api({ op: 'patch', id: player.id, patch: { scale: 10, mana: (s.mana ?? 5) * 2, stamina: (s.stamina ?? 5) * 2, skills } });
    log('已換算', player.id);
  }
};
