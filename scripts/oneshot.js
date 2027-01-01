// 一次寫完的結算：預覽。不套用、不發布。
//   node scripts/oneshot.js preview <角色id>
const { preview } = require('./lib/oneshot');
const [cmd, id] = process.argv.slice(2);
if (cmd !== 'preview' || !id) { console.log('用法：node scripts/oneshot.js preview <角色id>'); process.exit(1); }
preview(id).then(r => console.log(JSON.stringify(r, null, 1))).catch(e => { console.error(e.message); process.exitCode = 1; });
