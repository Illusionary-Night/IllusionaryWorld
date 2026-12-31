// 呼叫遊戲後端。local 連本機試玩伺服器（scripts/game-preview.js）。
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const read = p => { try { return fs.readFileSync(path.join(root, p), 'utf8').trim(); } catch { return ''; } };

module.exports = local => async body => {
  const url = local ? 'http://127.0.0.1:4750/api' : JSON.parse(read('game/config.json') || '{}').endpoint;
  const key = local ? 'local-key' : read('game/admin.key');
  if (!url || !key) throw new Error('缺 game/config.json 的 endpoint 或 game/admin.key，見 game/設定步驟.md');
  const res = await fetch(url, { method: 'POST', body: JSON.stringify({ ...body, key }) }).then(r => r.json());
  if (!res.ok) throw new Error(res.error);
  return res;
};
