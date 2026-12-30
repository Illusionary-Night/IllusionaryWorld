// 據點帳本：餘額由程式算，不手算。發布劇情時呼叫。
// 進帳照故事天數：每 ROUND 天算一輪，不滿一輪的天數記著下次併算。
// 結算檔的 state.base 只要寫：name、days（這次故事裡過了幾天）、lines（每一輪固定進出，例如
// [{what:'零賣',amount:18},{what:'料錢',amount:-6}]）、cap（錢匣上限）、stock／stockMax（存貨幾格，
// 一輪用一格，空了就停收）、helper（學做貨的幫手 {name}，做得越多補得越快）、options [{name,cost,gain}]、
// staff [{role,name,grudge}]，以及只算這一次的 spend（花掉 [{what,amount}]）和 extra（額外收入）。
// 第一次開帳另寫 open（本金）。補貨就直接改 stock。身上的錢不在這本帳裡。
const ROUND = 3;
// 幫手做成幾次之後，幾輪補一格：生手 3、熟手 2、老手 1
const interval = made => made >= 10 ? 1 : made >= 4 ? 2 : 3;
const sum = list => (list || []).reduce((n, x) => {
  if (!Number.isFinite(x.amount)) throw new Error('帳本金額要是數字：' + x.what);
  return n + x.amount;
}, 0);
const capped = (balance, cap) => cap != null && balance > cap ? { balance: cap, lost: balance - cap } : { balance, lost: 0 };

// prev：伺服器上原本的帳；given：這次結算檔寫的；day：這次的結算次數
function next(prev, given, day) {
  if (given === null) return undefined; // 據點沒了
  if (!prev && !given) return undefined;
  const { spend, extra, open, days, balance: _b, log: _l, carry: _c, ...kept } = given || {};
  if (!prev) {
    const c = capped((open || 0) + sum(extra) - sum(spend), kept.cap);
    return { ...kept, balance: c.balance, carry: 0, log: [{ day, text: `開帳 ${c.balance}` }] };
  }
  if (!Number.isFinite(days) || days < 0) throw new Error('帳本要寫 base.days（這次故事裡過了幾天）');
  const base = { ...prev, ...kept };
  const total = (prev.carry || 0) + days, rounds = Math.floor(total / ROUND);
  // 有存貨限制時，只有還有貨的那幾輪有收支；幫手一輪一輪地補
  let paid = rounds, brewed = 0;
  if (Number.isFinite(base.stock)) {
    paid = 0;
    const helper = base.helper && { made: 0, wait: 0, ...prev.helper, ...base.helper };
    for (let i = 0; i < rounds; i++) {
      if (base.stock > 0) { base.stock--; paid++; }
      if (helper && ++helper.wait >= interval(helper.made) && base.stock < base.stockMax) { base.stock++; helper.made++; helper.wait = 0; brewed++; }
    }
    if (helper) base.helper = { ...helper, every: interval(helper.made) };
  }
  const income = sum(base.lines) * paid, out = sum(spend);
  const raw = prev.balance + income + sum(extra) - out;
  if (raw < 0) throw new Error(`帳本不夠：餘 ${prev.balance}，進 ${income + sum(extra)}，花 ${out}`);
  const c = capped(raw, base.cap);
  const parts = [`過 ${days} 天`, `進帳 ${income}`, ...(extra || []).map(x => `${x.what} +${x.amount}`), ...(spend || []).map(x => `${x.what} −${x.amount}`)];
  if (brewed) parts.push(`${base.helper.name}補了 ${brewed} 格`);
  if (paid < rounds) parts.push(`存貨不夠，${rounds - paid} 輪沒收入`);
  if (c.lost) parts.push(`錢匣滿了，${c.lost} 進不來`);
  return { ...base, balance: c.balance, carry: total % ROUND, log: [...(prev.log || []), { day, text: parts.join('、') + `＝餘 ${c.balance}` }].slice(-8) };
}

module.exports = { next, ROUND };
