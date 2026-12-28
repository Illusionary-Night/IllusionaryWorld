// 本機試玩：供應 docs/，並用假試算表執行 game/Code.gs。
// 用法：node scripts/export.js && node scripts/game-preview.js
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto'), vm = require('vm');
const root = path.join(__dirname, '..'), docs = path.join(root, 'docs'), port = 4750;
const store = path.join(root, 'game', '結算', 'preview-data.json'); // 試玩資料，刪掉就重來

let rows = [];
try { rows = JSON.parse(fs.readFileSync(store, 'utf8')); } catch {}
const keep = () => { fs.mkdirSync(path.dirname(store), { recursive: true }); fs.writeFileSync(store, JSON.stringify(rows)); };
const sheet = {
  getLastRow: () => rows.length,
  getRange: (r, c, n) => ({
    getValues: () => rows.slice(r - 1, r - 1 + n).map(x => [...x]),
    setValues: v => { v.forEach((x, i) => { rows[r - 1 + i] = [...x]; }); keep(); },
  }),
};
const props = { ADMIN_KEY: 'local-key', JOIN_WORD: '試玩' };
const gas = {
  SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  Utilities: {
    getUuid: () => crypto.randomUUID(),
    formatDate: d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(d),
  },
  ContentService: { MimeType: {}, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
};
vm.createContext(gas);
vm.runInContext(fs.readFileSync(path.join(root, 'game', 'Code.gs'), 'utf8'), gas);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  const send = (type, body) => { res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(body); };
  if (url === '/api') {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => send('application/json', gas.doPost({ postData: { contents: body } }).text));
  } else if (url === '/game-config.json') send('application/json', JSON.stringify({ endpoint: '/api' }));
  else {
    const file = path.join(docs, url === '/' ? 'index.html' : path.basename(url));
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    send(TYPES[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file));
  }
}).listen(port, '127.0.0.1', () => console.log(`試玩：http://127.0.0.1:${port}/#/play　加入通關語：試玩`));
