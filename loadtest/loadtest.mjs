// 壓力測試：模擬 N 位玩家用 WebSocket 玩完一整場
// 用法（PowerShell）：
//   $env:HOST_PASSWORD = "主持人密碼"
//   node loadtest/loadtest.mjs --url http://127.0.0.1:8787 --players 50 --questions 5 --seconds 8
// 選項：--ramp 每秒加入人數（預設 50）  --churn 斷線重連比例（預設 0.1）
// 需要 Node.js 22 以上（內建 WebSocket）

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1]]] : acc), [])
);
const URL_BASE = (args.url || "http://127.0.0.1:8787").replace(/\/$/, "");
const WS_BASE = URL_BASE.replace(/^http/, "ws");
const N = Number(args.players || 50);
const QN = Number(args.questions || 5);
const SEC = Number(args.seconds || 8);
const RAMP = Number(args.ramp || 50);
const CHURN = Number(args.churn ?? 0.1);
const PW = process.env.HOST_PASSWORD;
if (!PW) { console.error("請先設定環境變數 HOST_PASSWORD"); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();
const stats = {};
const rec = (k, v) => (stats[k] ||= []).push(v);
const count = {};
const inc = (k, n = 1) => (count[k] = (count[k] || 0) + n);
function pct(a, p) { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; }
function summary(k) {
  const a = stats[k] || [];
  return a.length ? `n=${a.length} p50=${pct(a, 50).toFixed(0)}ms p95=${pct(a, 95).toFixed(0)}ms max=${Math.max(...a).toFixed(0)}ms` : "（無資料）";
}

// ---- 建立遊戲 ----
const qs = Array.from({ length: QN }, (_, i) =>
  i % 3 === 2 ? { q: `壓測是非題 ${i + 1}`, o: ["對", "錯"], a: 0, sec: SEC, m: 2, v: i % 4 } : { q: `壓測題 ${i + 1}`, o: ["甲", "乙", "丙", "丁"], a: i % 4, sec: SEC, m: 1, v: i % 4 });
const res = await fetch(URL_BASE + "/api/games", {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: "Bearer " + PW },
  body: JSON.stringify({ mode: "solo", streak: true, questions: qs }),
});
if (!res.ok) { console.error("建立遊戲失敗", res.status, await res.text()); process.exit(1); }
const { pin, hostKey } = await res.json();
console.log(`遊戲 PIN ${pin}，模擬 ${N} 位玩家、${QN} 題、每題 ${SEC} 秒`);

// ---- 主持人 ----
const host = { ws: null, players: 0, waiters: [] };
function hostWait(pred, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("等待主持人訊息逾時")), timeout);
    host.waiters.push({ pred, done: (m) => { clearTimeout(t); resolve(m); } });
  });
}
await new Promise((resolve, reject) => {
  const ws = new WebSocket(`${WS_BASE}/ws/${pin}?role=host`);
  host.ws = ws;
  ws.onopen = () => ws.send(JSON.stringify({ t: "host", key: hostKey }));
  ws.onmessage = (ev) => {
    if (ev.data === "pong") return;
    const m = JSON.parse(ev.data);
    inc("hostMsgs");
    if (m.t === "st") resolve();
    if (m.t === "pj") host.players = m.cnt;
    host.waiters = host.waiters.filter((w) => (w.pred(m) ? (w.done(m), false) : true));
  };
  ws.onerror = () => reject(new Error("主持人連線失敗"));
});
const hostSend = (o) => host.ws.send(JSON.stringify(o));

// ---- 玩家 ----
class Bot {
  constructor(i) { this.i = i; this.name = "bot" + String(i).padStart(3, "0"); this.tok = null; this.score = 0; this.expected = 0; this.closedUnexpectedly = 0; }
  connect() {
    return new Promise((resolve) => {
      const t0 = now();
      let settled = false;
      const ws = new WebSocket(`${WS_BASE}/ws/${pin}?role=player`);
      this.ws = ws;
      ws.onopen = () => { rec("connect", now() - t0); ws.send(JSON.stringify({ t: "join", name: this.name, tok: this.tok })); };
      ws.onmessage = (ev) => {
        if (ev.data === "pong") return;
        const m = JSON.parse(ev.data);
        inc("playerMsgs");
        this.onMsg(m);
        if (m.t === "hi" && !settled) { settled = true; rec(this.tok ? "rejoin" : "join", now() - t0); this.tok = m.tok; resolve(true); }
        if (m.t === "err" && !settled) { settled = true; inc("joinErrors"); console.log(this.name, m.msg); resolve(false); }
      };
      ws.onerror = () => { inc("wsErrors"); if (!settled) { settled = true; resolve(false); } };
      ws.onclose = () => { if (!this.intentionalClose) { this.closedUnexpectedly++; inc("unexpectedClose"); } };
    });
  }
  onMsg(m) {
    if (m.t === "hi" && this.score && m.sc !== this.score) inc("rejoinScoreMismatch");
    if (m.t === "q") {
      rec("qBroadcast", now() - roundStart);
      this.qi = m.q.i;
      // 隨機在 0.3 秒 ～ 60% 秒數之間作答；約 70% 答對
      const delay = (m.q.lead || 0) + 300 + Math.random() * SEC * 600; // lead = 3 秒準備時間
      const correct = qs[m.q.i].a;
      const c = Math.random() < 0.7 ? correct : (correct + 1) % qs[m.q.i].o.length;
      this.answerTimer = setTimeout(() => { this.ansAt = now(); this.ws.send(JSON.stringify({ t: "ans", q: m.q.i, c })); inc("answersSent"); }, delay);
    }
    if (m.t === "ok") rec("answerAck", now() - this.ansAt);
    if (m.t === "nx") inc("nxReceived");
    if (m.t === "rv") { rvTimes.push(now()); this.score = m.rv.sc; this.lastRank = m.rv.rk; inc("results"); }
    if (m.t === "fin") { inc("finals"); this.final = m.fin; }
  }
  close() { this.intentionalClose = true; try { this.ws.close(); } catch {} }
}

let roundStart = 0, rvTimes = [];
const bots = Array.from({ length: N }, (_, i) => new Bot(i + 1));
const tJoin = now();
const joins = [];
for (let i = 0; i < N; i++) {
  joins.push(bots[i].connect());
  if ((i + 1) % RAMP === 0) await sleep(1000);
  else await sleep(1000 / RAMP);
}
const joined = (await Promise.all(joins)).filter(Boolean).length;
console.log(`加入：${joined}/${N} 成功，花 ${((now() - tJoin) / 1000).toFixed(1)} 秒；主持人看到 ${host.players} 人`);

const memStart = process.memoryUsage().rss;
for (let qi = 0; qi < QN; qi++) {
  roundStart = now();
  const qP = hostWait((m) => m.t === "q");
  hostSend({ t: qi === 0 ? "start" : "next" });
  await qP;
  // 等全部作答（會自動公布）或時間到
  const rvP = hostWait((m) => m.t === "rv", SEC * 1000 + 10000);
  rvTimes = [];
  const rv = await rvP;
  const hostRvAt = now();
  const answered = rv.rv.cnt.reduce((a, b) => a + b, 0);
  await sleep(1500);
  // 公布結果：最後一位玩家比主持人晚多久收到（看廣播 400 份個人結果的耗時）
  for (const t of rvTimes) rec("revealBroadcast", Math.max(0, t - hostRvAt));
  console.log(`第 ${qi + 1} 題：作答 ${answered}/${rv.rv.total}，收到個人結果 ${rvTimes.length}，前 5 名 ${rv.rv.top.map((t) => t.n + ":" + t.s).join(", ")}`);
  // 第 2 題後：主持人把下一題改成 ×3，所有玩家應收到預告
  if (qi === 1 && QN > 2) { hostSend({ t: "mult", m: 3, fx: true }); await sleep(800); console.log(`倍數預告：${count.nxReceived || 0}/${N} 位玩家收到`); }
  // 第 1 題後：讓一部分玩家斷線並用 token 重連
  if (qi === 0 && CHURN > 0) {
    const victims = bots.filter(() => Math.random() < CHURN);
    for (const b of victims) b.close();
    await sleep(500);
    const r = await Promise.all(victims.map((b) => { b.intentionalClose = false; return b.connect(); }));
    console.log(`斷線重連測試：${r.filter(Boolean).length}/${victims.length} 成功`);
  }
}
const finP = hostWait((m) => m.t === "fin");
hostSend({ t: "next" });
const fin = await finP;
await sleep(2000);
console.log("最終前 3 名：", fin.fin.top.slice(0, 3).map((t) => `${t.n} ${t.s}`).join("、"));

// 檢查：每個玩家的最終分數與名次一致
const finals = bots.filter((b) => b.final);
const sorted = [...finals].sort((a, b) => b.final.sc - a.final.sc);
let rankErrors = 0;
sorted.forEach((b, i) => { if (i > 0 && b.final.sc === sorted[i - 1].final.sc ? b.final.rk !== sorted[i - 1].final.rk : b.final.rk !== i + 1) rankErrors++; });

console.log("\n====== 結果 ======");
console.log("WebSocket 連線：     ", summary("connect"));
console.log("加入（連線→收到 hi）：", summary("join"));
console.log("斷線重連：           ", summary("rejoin"));
console.log("題目廣播延遲：       ", summary("qBroadcast"));
console.log("作答回應延遲：       ", summary("answerAck"));
console.log("公布結果廣播延遲：   ", summary("revealBroadcast"));
console.log("收到最終名次：       ", `${count.finals || 0}/${N}`);
console.log("錯誤：", JSON.stringify({ joinErrors: count.joinErrors || 0, wsErrors: count.wsErrors || 0, unexpectedClose: count.unexpectedClose || 0, rankErrors, rejoinScoreMismatch: count.rejoinScoreMismatch || 0 }));
const incoming = (count.answersSent || 0) + N + QN + 2; // 作答 + join + 主持人指令
console.log(`估計 DO 計費請求數：連線 ${N + 1 + Math.round(N * CHURN)} + 傳入訊息 ${incoming}/20 ≈ ${Math.ceil(N + 1 + N * CHURN + incoming / 20)}`);
console.log(`本機記憶體增加：${((process.memoryUsage().rss - memStart) / 1e6).toFixed(0)} MB`);

for (const b of bots) b.close();
host.ws.close();
setTimeout(() => process.exit(0), 500);
