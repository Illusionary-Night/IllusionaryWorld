// 建立主持人的合成配方表（玩家介面不顯示）
const fs = require('fs'), data = require('../lib/data');

module.exports = async (api, log) => {
  const file = data.file('合成配方.md');
  if (fs.existsSync(file)) return;
  fs.writeFileSync(file, `# 合成配方（只給主持人）

表上沒有的組合遇到才定，定了記在這裡、不改。不主動告訴玩家配方。

| 原料 | 得到 |
|---|---|
| 堅固＋同化 | 流動（原文） |
| 堅固＋延續 | 彈性（原文） |
| 同化＋距離 | 推進 |
| 異化＋距離 | 牽引 |
| 異化＋延續 | 吸收 |
| 吸收＋穩定 | 蓄留 |
`);
  log('已建立合成配方表');
};
