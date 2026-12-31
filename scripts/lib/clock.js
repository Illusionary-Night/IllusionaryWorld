// 故事天數。結算次數（一天結算一次的序號）照舊是系統的鍵，畫面上顯示的是故事裡實際過的天數。
// state.clock＝{ now: 目前第幾天, sub: 這一天的第幾次, labels: { 結算次數: 顯示的天數 } }
// 沒有標籤的舊紀錄照原本的數字顯示，不回頭改。
const now = (state, count) => state?.clock?.now ?? count;

// prev：伺服器上原本的 clock；n：這次的結算次數；days：這次故事裡過了幾天（0＝還在同一天）
function next(prev, n, days = 1) {
  if (!Number.isInteger(days) || days < 0) throw new Error('days 要是 0 以上的整數（0＝同一天又結算一次）');
  const old = prev || { now: n - 1, sub: 1, labels: {} };
  const day = old.now + days, sub = days ? 1 : (old.sub || 1) + 1;
  return { now: day, sub, labels: { ...old.labels, [n]: sub > 1 ? `${day}-${sub}` : String(day) } };
}

module.exports = { now, next };
