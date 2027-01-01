// 觀測台：本機介面。用法：node scripts/app.js（--no-open 不自動開瀏覽器）
// 只聽 127.0.0.1，資料不離開這台電腦。介面上的操作寫進 review/inbox.json，由 Claude 用 scripts/wait.js 收取。
const fs = require('fs'), path = require('path'), http = require('http');
const { spawn } = require('child_process');
const world = require('./lib/world.js');
const shelve = require('./lib/shelve');
const worldlog = require('./lib/worldlog');

const dir = process.env.REVIEW_DIR || path.join(world.root, 'review');
fs.mkdirSync(dir, { recursive: true });
const P = f => path.join(dir, f);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(P(f), 'utf8')); } catch { return d; } };

let cache = { sig: '', data: null };
const getWorld = () => {
  const sig = world.signature();
  if (cache.sig !== sig) cache = { sig, data: { ...world.build(), sig } };
  return cache.data;
};
const live = () => {
  let hb = 0; try { hb = fs.statSync(P('.heartbeat')).mtimeMs; } catch {}
  return {
    sig: cache.sig, online: Date.now() - hb < 6000,
    questions: readJson('questions.json', { batch: '', title: '', questions: [] }),
    inbox: readJson('inbox.json', []), proposals: world.loadProposals(), shelved: { proposals: world.loadProposals('封存'), questions: shelve.shelvedQuestions() }, decisions: world.loadDecisions(),
  };
};

const clients = new Set();
let lastSig = '', ticks = 0;
setInterval(() => {
  if (!clients.size) return;
  ticks++;
  getWorld();
  const l = live(); delete l.online;
  const s = JSON.stringify(l);
  const msg = s !== lastSig ? 'data: changed\n\n' : (ticks % 15 === 0 ? ': ping\n\n' : '');
  lastSig = s;
  if (msg) for (const r of clients) r.write(msg);
}, 1000);

// 冒險總覽：用管理金鑰向試算表要全部角色，附上本機的 GM 筆記。
// GAME_URL / GAME_KEY 可指向本機試玩伺服器。
const readGame = f => { try { return fs.readFileSync(path.join(world.root, 'game', f), 'utf8').trim(); } catch { return ''; } };
async function backend(body) {
  const url = process.env.GAME_URL || JSON.parse(readGame('config.json') || '{}').endpoint;
  const key = process.env.GAME_KEY || readGame('admin.key');
  if (!url || !key) return { ok: false, error: '缺 game/config.json 或 game/admin.key' };
  return fetch(url, { method: 'POST', body: JSON.stringify({ ...body, key }), signal: AbortSignal.timeout(30000) }).then(r => r.json());
}
async function adventure() {
  const read = readGame;
  const res = await backend({ op: 'overview' });
  if (res.ok) for (const p of res.players) p.notes = /^p\d+$/.test(p.player.id) ? read(path.join('結算', `筆記-${p.player.id}.md`)) : '';
  return res;
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let origin = '';
const server = http.createServer((req, res) => {
  const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(body); };
  if ('http://' + req.headers.host !== origin) return send(403, 'text/plain', 'forbidden');
  const url = req.url.split('?')[0];

  if (req.method === 'GET') {
    if (url === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (url === '/api/reports') {
      backend({ op: 'reports' }).catch(e => ({ ok: false, error: e.message })).then(r => send(200, 'application/json', JSON.stringify(r)));
      return;
    }
    if (url === '/api/adventure') {
      adventure().catch(e => ({ ok: false, error: '連不上試算表：' + e.message })).then(r => ({ ...r, world: worldlog.read(), actions: require('./lib/actionlog').read() })).then(r => send(200, 'application/json', JSON.stringify(r)));
      return;
    }
    if (url === '/api/world') return send(200, 'application/json', JSON.stringify(getWorld()));
    if (url === '/api/live') { getWorld(); return send(200, 'application/json', JSON.stringify(live())); }
    const file = url === '/' ? 'index.html' : url.slice(1);
    if (/^[\w.-]+$/.test(file) && types[path.extname(file)]) {
      try { return send(200, types[path.extname(file)], fs.readFileSync(path.join(__dirname, 'app', file))); } catch {}
    }
    return send(404, 'text/plain', 'not found');
  }

  if (req.method === 'POST' && url === '/api/resolve') {
    if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') return send(403, 'text/plain', 'forbidden');
    let body = '';
    req.on('data', d => { body += d; if (body.length > 2000) req.destroy(); });
    req.on('end', () => {
      let data; try { data = JSON.parse(body); } catch { return send(400, 'text/plain', 'bad json'); }
      backend({ op: 'resolve', uid: data.uid, done: data.done }).catch(e => ({ ok: false, error: e.message })).then(r => send(200, 'application/json', JSON.stringify(r)));
    });
    return;
  }

  if (req.method === 'POST' && (url === '/api/send' || url === '/api/cancel')) {
    if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') return send(403, 'text/plain', 'forbidden');
    let body = '';
    req.setEncoding('utf8');
    req.on('data', d => { body += d; if (body.length > 2e5) req.destroy(); });
    req.on('end', () => {
      let data; try { data = JSON.parse(body); } catch { return send(400, 'text/plain', 'bad json'); }
      const inbox = readJson('inbox.json', []);
      if (url === '/api/send') {
        const items = Array.isArray(data?.items) ? data.items : [data];
        if (!items.length || items.length > 50 || items.some(x => !x || typeof x.type !== 'string')) return send(400, 'text/plain', 'bad request');
        let n = inbox.reduce((m, x) => Math.max(m, x.n), 0);
        for (const it of items) {
          const msg = { n: ++n, at: new Date().toISOString(), type: it.type, payload: it.payload || {}, done: false };
          try { shelve.apply(msg); } catch (e) { console.error(e); }
          inbox.push(msg);
        }
        fs.writeFileSync(P('inbox.json'), JSON.stringify(inbox, null, 2) + '\n');
        return send(200, 'application/json', JSON.stringify({ n }));
      }
      const it = inbox.find(x => x.n === data.n && !x.done);
      if (it) { it.done = true; it.cancelled = true; fs.writeFileSync(P('inbox.json'), JSON.stringify(inbox, null, 2) + '\n'); }
      send(200, 'application/json', '{}');
    });
    return;
  }
  send(404, 'text/plain', 'not found');
});

const listen = port => server.listen(port, '127.0.0.1');
server.on('error', e => { if (e.code === 'EADDRINUSE') listen(0); else throw e; });
server.on('listening', () => {
  origin = 'http://127.0.0.1:' + server.address().port;
  console.log('觀測台：' + origin);
  if (process.argv.includes('--no-open')) return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', origin]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [origin]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
});
listen(4747);
