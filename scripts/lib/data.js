// 主持資料放哪裡。預設 game/結算/；測試時用環境變數 GAME_DATA 指到別處。
const path = require('path');
const dir = process.env.GAME_DATA || path.join(__dirname, '..', '..', 'game', '結算');
module.exports = { dir, file: (...p) => path.join(dir, ...p) };
