// 遊戲曆：一年 360 天，第 1 天是入夏。季節看角色當天是第幾天，跟何時走進某地無關。
const yearDay = day => ((Math.max(1, day) - 1) % 360) + 1;

function season(day, region) {
  const d = yearDay(day), name = d <= 90 ? '夏' : d <= 180 ? '秋' : d <= 270 ? '冬' : '春';
  const local = {
    '灰井一帶': { 夏: '酷熱', 秋: '風季', 冬: '寒', 春: '起沙' },
    '兩河下游': { 夏: '行船旺季', 秋: '行船', 冬: '河面結冰斷航', 春: '解凍開航' },
    '迷霧山陵': d >= 160 && d <= 270 ? '靈火季（空氣轉乾、驚雷果爆炸、降神祭，迷鹿退進深山）' : '白霧季（濃霧、迷鹿最活躍）',
  }[region];
  const here = typeof local === 'string' ? local : local?.[name];
  return name + (here ? `，${region}：${here}` : '');
}

module.exports = { season };
