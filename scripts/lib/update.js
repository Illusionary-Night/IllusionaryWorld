// 主機自動更新：origin 有新版就拉下來，過不了自我檢查就退回原版。
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');

let rejected = null; // 驗不過的版本不重試，等下一個版本

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? jsFiles(path.join(dir, e.name))
    : e.name.endsWith('.js') && dir.split(path.sep).pop() !== 'site' ? [path.join(dir, e.name)] : []);
}

// 回傳 {status:'same'|'updated'|'rejected', rev, error}
function update(root) {
  const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'pipe', timeout: 120e3 }).toString().trim();
  const git = (...a) => run('git', a);
  git('fetch', '-q');
  const old = git('rev-parse', 'HEAD'), rev = git('rev-parse', '@{u}');
  if (old === rev || rev === rejected) return { status: 'same' };
  // 本機領先 origin（還沒推送的提交）時，origin 不是新版，不重啟
  try { git('merge-base', '--is-ancestor', rev, old); return { status: 'same' }; } catch { }
  git('merge', '-q', '--ff-only', rev);
  try {
    for (const f of jsFiles(path.join(root, 'scripts'))) run(process.execPath, ['--check', f]);
    run(process.execPath, ['scripts/host.js', '--selftest']);
  } catch (e) {
    git('reset', '-q', '--keep', old);
    rejected = rev;
    return { status: 'rejected', rev, error: String(e.stderr || e.message).slice(-300) };
  }
  return { status: 'updated', rev };
}

module.exports = { update };
