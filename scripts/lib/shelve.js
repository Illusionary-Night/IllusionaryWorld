// 封存：待審的提案或題目移到「問題」頁，暫不處理；可再拿回待審。
const fs = require('fs'), path = require('path');
const { root, jread } = require('./world');
const at = (...p) => path.join(root, ...p);
const save = (f, v) => fs.writeFileSync(at('review', f), JSON.stringify(v, null, 2));
const shelvedQuestions = () => jread('review/shelved.json', []);
const today = () => new Date().toLocaleDateString('sv');
const log = text => {
  const f = at('decisions.md'), t = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, t + (t.endsWith('\n') ? '' : '\n') + `| ${today()} | ${text} | 作者（介面操作） |\n`);
};

function proposalFile(id) {
  if (!/^P\d+$/.test(id)) return null;
  const f = fs.readdirSync(at('proposals')).find(n => n.startsWith(id + '-') && n.endsWith('.md'));
  return f ? at('proposals', f) : null;
}
function setStatus(id, from, to) {
  const f = proposalFile(id);
  if (!f) return false;
  const t = fs.readFileSync(f, 'utf8'), next = t.replace(new RegExp('^(- 狀態：)' + from + '.*$', 'm'), '$1' + to);
  if (next === t) return false;
  fs.writeFileSync(f, next);
  return true;
}

// 處理一則剛收到的訊息；完全由這裡處理完的，直接標為已處理。
function apply(msg) {
  const p = msg.payload;
  const finish = reply => { msg.done = true; msg.reply = reply; };
  if (msg.type === 'proposal' && p.verdict === '封存') {
    if (!setStatus(p.id, '待審', '封存')) return finish('找不到待審中的 ' + p.id + '，沒有封存。');
    log(`封存提案 ${p.id}，暫不處理${p.note ? '：' + p.note.replace(/[|\n]/g, ' ') : ''}`);
    return finish(p.id + ' 已封存，在「問題」頁。');
  }
  if (msg.type === 'unshelve' && p.kind === 'proposal') {
    if (!setStatus(p.id, '封存', '待審')) return finish('找不到封存中的 ' + p.id + '。');
    log(`提案 ${p.id} 從封存拿回待審`);
    return finish(p.id + ' 已回到「待審」。');
  }
  if (msg.type === 'unshelve' && p.kind === 'question') {
    const list = shelvedQuestions(), i = list.findIndex(x => x.key === p.id);
    if (i < 0) return finish('找不到這一題。');
    const [{ question }] = list.splice(i, 1);
    const q = jread('review/questions.json', { batch: '', title: '', questions: [] });
    if (!q.questions.length) { q.batch = 'restore-' + Date.now(); q.title = '待答題目'; }
    if (q.questions.some(x => x.id === question.id)) question.id += '-' + Date.now();
    q.questions.push(question);
    save('questions.json', q); save('shelved.json', list);
    log(`題目「${question.question.replace(/[|\n]/g, ' ')}」從封存拿回待審`);
    return finish('題目已回到「待審」。');
  }
  if (msg.type === 'answers') {
    const q = jread('review/questions.json', { questions: [] });
    if (q.batch !== p.batch) return;
    const ids = new Set(p.answers.filter(a => a.choice === 'shelve').map(a => a.id));
    if (!ids.size) return;
    const list = shelvedQuestions();
    for (const question of q.questions.filter(x => ids.has(x.id))) {
      const note = p.answers.find(a => a.id === question.id).note || '';
      list.push({ key: q.batch + ':' + question.id, at: today(), note, question });
      log(`封存題目「${question.question.replace(/[|\n]/g, ' ')}」，暫不處理${note ? '：' + note.replace(/[|\n]/g, ' ') : ''}`);
    }
    q.questions = q.questions.filter(x => !ids.has(x.id));
    save('questions.json', q); save('shelved.json', list);
    if (ids.size === p.answers.length) finish(`${ids.size} 題已封存，在「問題」頁。`);
  }
}
module.exports = { apply, shelvedQuestions };
