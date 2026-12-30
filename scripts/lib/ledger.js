// 據點帳本：餘額由程式算，不手算。發布劇情時呼叫。
// 結算檔的 state.base 只要寫：name、lines（每次固定進出，例如 [{what:'賣酒',amount:30},{what:'掌櫃工錢',amount:-10}]）、
// options（可以花在哪 [{name,cost,gain}]）、staff（[{role,name,grudge}]），
// 以及只算這一次的 spend（花掉 [{what,amount}]）和 extra（額外收入）。第一次開帳另寫 open（本金）。
const sum = list => (list || []).reduce((n, x) => {
  if (!Number.isFinite(x.amount)) throw new Error('帳本金額要是數字：' + x.what);
  return n + x.amount;
}, 0);

// prev：伺服器上原本的帳；given：這次結算檔寫的；day：這次的結算次數
function next(prev, given, day) {
  if (!prev && !given) return undefined;
  const { spend, extra, open, balance: _b, log: _l, ...kept } = given || {};
  if (given === null) return undefined; // 據點沒了
  if (!prev) return { ...kept, balance: (open || 0) + sum(extra) - sum(spend), log: [{ day, text: `開帳 ${open || 0}` }] };
  const base = { ...prev, ...kept };
  const income = sum(base.lines), more = sum(extra), out = sum(spend);
  const balance = prev.balance + income + more - out;
  if (balance < 0) throw new Error(`帳本不夠：餘 ${prev.balance}，進 ${income + more}，花 ${out}`);
  const parts = [`進帳 ${income}`, ...(extra || []).map(x => `${x.what} +${x.amount}`), ...(spend || []).map(x => `${x.what} −${x.amount}`)];
  return { ...base, balance, log: [...(prev.log || []), { day, text: parts.join('、') + `＝餘 ${balance}` }].slice(-8) };
}

module.exports = { next };
