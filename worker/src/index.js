// 即時搶答遊戲後端：Cloudflare Worker + Durable Object（WebSocket Hibernation API）
// 一場遊戲 = 一個 Durable Object（用 PIN 當名字）。
import { DurableObject } from "cloudflare:workers";

const MAX_PLAYERS = 600;
const NAME_MAX = 20; // 工號＋暱稱
const MAX_QUESTIONS = 100;
const CLEANUP_AFTER_CREATE_MS = 30 * 24 * 3600 * 1000; // 建立（或重置）後 30 天自動刪除，可提前發 QR code
const CLEANUP_AFTER_END_MS = 7 * 24 * 3600 * 1000; // 結束後保留 7 天（可下載完整排名），之後自動刪除
const STREAK_STEP = 200;   // 連續答對加成：第 2 題起每題 +200
const STREAK_MAX = 1000;   // 加成上限
const SPEED_WEIGHTS = [0, 25, 50]; // 速度影響（%）：答對得分 = 1000 × (1 − 權重 × 作答時間比例)
const IMG_STYLES = ["full", "sil", "zoom"]; // 題目圖片：原圖、剪影、局部放大
const LEAD_MS = 3000;      // 每題開始前的「準備」時間

// ---------- 小工具 ----------
const enc = new TextEncoder();
function safeEqual(a, b) {
  const x = enc.encode(String(a)), y = enc.encode(String(b));
  if (x.length !== y.length) return false;
  return crypto.subtle.timingSafeEqual(x, y);
}
function randomId(bytes = 16) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");
}
function randInt(n) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % n;
}
function cleanText(s, max) {
  return String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
}
function corsHeaders(req, env) {
  const allowed = (env.ALLOWED_ORIGIN || "*").split(",").map((s) => s.trim());
  const origin = req.headers.get("Origin") || "";
  let allow = "*";
  if (!allowed.includes("*")) allow = allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

// 主持人可修改的畫面文字（與 docs/js/common.js 的 TX_FIELDS 對應）
const TX_KEYS = {
  title: 30, namePh: 40, tip: 80, lobby: 80, podium: 30, win: 80, lose: 80,
  titleEn: 40, namePhEn: 50, tipEn: 120, lobbyEn: 120, winEn: 120, loseEn: 120, // 英文版
};
function cleanTx(tx) {
  const out = {};
  if (tx && typeof tx === "object") for (const [k, max] of Object.entries(TX_KEYS)) { const v = cleanText(tx[k], max); if (v) out[k] = v; }
  return out;
}

const MULTS = [1, 2, 3];
function clampMult(x) {
  const n = Math.round(Number(x) || 1);
  return MULTS.includes(n) ? n : 1;
}

// 正確答案：單選 = 數字；複選 = 排序過的數字陣列（2 個以上）
const ansList = (a) => (Array.isArray(a) ? a : [a]);
const isMulti = (q) => Array.isArray(q.a);
function sameSet(x, y) {
  const a = [...x].sort(), b = [...y].sort();
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// 選項隨機：正確答案的位置一定和題目預告（原檔順序）不同；是非題（2 個選項）不換
function shuffleOptions(q) {
  const n = q.o.length;
  if (n <= 2) return q;
  const orig = ansList(q.a);
  if (orig.length >= n) return q; // 全部都是正確答案，換了也一樣
  let perm = null;
  for (let t = 0; t < 200 && !perm; t++) {
    const p = shuffled([...Array(n).keys()]); // 新位置 i 放原本的第 p[i] 個選項
    const pos = orig.map((j) => p.indexOf(j));
    if (!sameSet(pos, orig)) perm = p;
  }
  if (!perm) return q;
  const out = { ...q, o: perm.map((j) => q.o[j]) };
  if (q.oe) out.oe = perm.map((j) => q.oe[j]);
  if (q.oi) out.oi = perm.map((j) => q.oi[j]);
  const na = orig.map((j) => perm.indexOf(j)).sort((x, y) => x - y);
  out.a = isMulti(q) ? na : na[0];
  return out;
}
// 從題庫產生這場的題目：暖身題全部保留；正式題隨機抽 pick 題（「必出」的題目一定入選，其餘隨機補滿；照原本順序）；選項隨機
function buildQuestions(pool, pick) {
  const warm = pool.filter((q) => q.w), real = pool.filter((q) => !q.w);
  let chosen = real;
  if (pick > 0 && pick < real.length) {
    const must = [...real.keys()].filter((i) => real[i].req);
    const rest = shuffled([...real.keys()].filter((i) => !real[i].req)).slice(0, Math.max(0, pick - must.length));
    const keep = new Set([...must, ...rest]);
    chosen = real.filter((_, i) => keep.has(i));
  }
  return [...warm, ...chosen].map(shuffleOptions);
}

// 檢查主持人上傳的題目
function validateGame(body) {
  if (!body || typeof body !== "object") return { error: "格式錯誤" };
  const mode = body.mode === "team" ? "team" : "solo";
  const streak = body.streak !== false;
  const list = Array.isArray(body.questions) ? body.questions : null;
  if (!list || list.length === 0) return { error: "沒有題目" };
  if (list.length > MAX_QUESTIONS) return { error: `題目最多 ${MAX_QUESTIONS} 題` };
  const qs = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i] || {};
    const q = cleanText(r.q, 300);
    const o = Array.isArray(r.o) ? r.o.map((x) => cleanText(x, 100)) : [];
    const sec = Math.round(Number(r.sec) || 20);
    if (!q) return { error: `第 ${i + 1} 題沒有題目文字` };
    if (o.length < 2 || o.length > 4 || o.some((x) => !x)) return { error: `第 ${i + 1} 題選項需 2–4 個且不可空白` };
    // 答案：數字（單選）或陣列（複選，2 個以上）
    const al = [...new Set(ansList(r.a).map(Number))].sort((x, y) => x - y);
    if (!al.length || al.some((x) => !Number.isInteger(x) || x < 0 || x >= o.length)) return { error: `第 ${i + 1} 題答案不正確` };
    if (al.length > 1 && o.length === 2) return { error: `第 ${i + 1} 題：是非題只能有一個答案` };
    const a = al.length > 1 ? al : al[0];
    if (sec < 5 || sec > 120) return { error: `第 ${i + 1} 題秒數需在 5–120 之間` };
    // 暖身題：倍數填 0（或 w: true）→ 不計分；只能放在最前面
    const warm = r.w === true || r.w === 1 || (r.m !== undefined && r.m !== null && r.m !== "" && Number(r.m) === 0);
    if (warm && qs.some((x) => !x.w)) return { error: `第 ${i + 1} 題是暖身題（倍數 0），暖身題要放在所有正式題目前面` };
    const m = warm ? 1 : clampMult(r.m);
    const v = Number.isInteger(r.v) && r.v >= 0 && r.v <= 3 ? r.v : -1; // 核心價值 0–3，-1 = 無
    const item = { q, o, a, sec, m, v };
    if (warm) item.w = 1;
    if (!warm && (r.req === true || r.req === 1)) item.req = 1; // 必出：隨機抽題時一定入選
    // 英文版（選填）：題目 qe、選項 oe（與 o 同長度，空白 = 顯示中文）
    const qe = cleanText(r.qe, 400);
    const oe = Array.isArray(r.oe) ? o.map((_, j) => cleanText(r.oe[j], 150)) : [];
    if (qe) item.qe = qe;
    if (oe.some((x) => x)) item.oe = oe;
    // 圖片（選填）：題目圖 im = { v: 核心價值 0–3, s: full/sil/zoom }；選項圖 oi = 每個選項對應的角色 0–3
    if (r.im && Number.isInteger(r.im.v) && r.im.v >= 0 && r.im.v <= 3 && IMG_STYLES.includes(r.im.s)) item.im = { v: r.im.v, s: r.im.s };
    if (Array.isArray(r.oi)) {
      if (r.oi.length !== o.length || r.oi.some((x) => !Number.isInteger(x) || x < 0 || x > 3)) return { error: `第 ${i + 1} 題：選項圖的每個選項都要是角色名稱（海豚／鮭魚／企鵝／寄居蟹）` };
      item.oi = [...r.oi];
    }
    // 答案解說（選填）
    const ex = cleanText(r.ex, 200), exe = cleanText(r.exe, 300);
    if (ex) item.ex = ex;
    if (exe) item.exe = exe;
    qs.push(item);
  }
  const realN = qs.filter((x) => !x.w).length;
  if (!realN) return { error: "除了暖身題，至少還要有 1 題正式題目" };
  const pz = Math.min(200, Math.max(1, Math.round(Number(body.pz) || 20))); // 得獎名次
  const ld = Math.min(100, Math.max(0, Math.round(Number(body.ld ?? 5) || 0))); // 參加獎人數
  const sw = SPEED_WEIGHTS.includes(Number(body.sw)) ? Number(body.sw) : 25; // 速度影響
  let pick = Math.round(Number(body.pick) || 0); // 隨機抽幾題（0 = 全部）
  if (pick < 0 || pick >= realN) pick = 0;
  return { game: { mode, streak, pool: qs, pick, note: cleanText(body.note, 60), pz, ld, sw, tx: cleanTx(body.tx) } };
}

// ---------- Worker 入口 ----------
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);

    if (url.pathname.startsWith("/api/")) {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      if (url.pathname === "/api/health") return json({ ok: true }, 200, cors);
      // 公開：加入頁先顯示這場遊戲的名稱與說明（只有畫面文字，不含題目或名單）
      const im = url.pathname.match(/^\/api\/games\/(\d{6})\/info$/);
      if (im && req.method === "GET") {
        const r = await env.GAME.get(env.GAME.idFromName(im[1])).info();
        return r ? json(r, 200, { ...cors, "Cache-Control": "public, max-age=30" }) : json({ error: "not found" }, 404, cors);
      }

      // 以下 API 都需要主持人密碼
      if (req.method !== "POST") return json({ error: "not found" }, 404, cors);
      if (!env.HOST_PASSWORD) return json({ error: "伺服器尚未設定主持人密碼（HOST_PASSWORD）" }, 500, cors);
      // 前後空白、全形英數字（中文輸入法）都視為相同
      const norm = (s) => String(s || "").normalize("NFKC").trim();
      const pw = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!safeEqual(norm(pw), norm(env.HOST_PASSWORD))) return json({ error: "主持人密碼錯誤（請檢查大小寫、Caps Lock，或按 👁 看看輸入的內容）" }, 401, cors);
      let body = {};
      try { body = await req.json(); } catch {}

      // 接手已建立的遊戲（換電腦時用 PIN + 密碼取回主持人身分）
      const rm = url.pathname.match(/^\/api\/games\/(\d{6})\/(resume|questions)$/);
      if (rm) {
        const stub = env.GAME.get(env.GAME.idFromName(rm[1]));
        if (rm[2] === "resume") {
          const r = await stub.resume();
          return r.ok ? json(r, 200, cors) : json({ error: "找不到這個 PIN 的遊戲（可能已過期）" }, 404, cors);
        }
        // 開始前更換題目（PIN 與 QR code 不變）
        const v = validateGame(body);
        if (v.error) return json({ error: v.error }, 400, cors);
        const r = await stub.replaceQuestions(v.game, body.pick !== undefined);
        return r.ok ? json(r, 200, cors) : json({ error: r.error }, 409, cors);
      }

      if (url.pathname === "/api/games") {
        const v = validateGame(body);
        if (v.error) return json({ error: v.error }, 400, cors);
        for (let i = 0; i < 8; i++) {
          const pin = String(100000 + randInt(900000));
          const stub = env.GAME.get(env.GAME.idFromName(pin));
          const r = await stub.init(pin, v.game);
          if (r.ok) return json({ pin, hostKey: r.hostKey }, 200, cors);
        }
        return json({ error: "無法產生 PIN，請再試一次" }, 503, cors);
      }
      return json({ error: "not found" }, 404, cors);
    }

    const m = url.pathname.match(/^\/ws\/(\d{6})$/);
    if (m) {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("需要 WebSocket", { status: 426 });
      const stub = env.GAME.get(env.GAME.idFromName(m[1]));
      return stub.fetch(req);
    }

    if (env.ASSETS) return env.ASSETS.fetch(req);
    return new Response("Not found", { status: 404 });
  },
};

// ---------- 一場遊戲 ----------
// 儲存：'meta' = 遊戲設定與進度；'p:<id>' = 每位玩家（暱稱、分數、本題作答）
// WebSocket attachment：{ r: 'h' } 主持人；{ r: 'p', pid } 玩家
export class Game extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.meta = null;
    this.players = new Map(); // id -> player
    this.byTok = new Map();   // token -> id
    this.ansCount = null;     // 本題作答人數（記憶體快取，休眠後重算）
    // 心跳 ping/pong 由平台自動回覆，不會喚醒物件、不計費
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      const all = await ctx.storage.list();
      for (const [k, v] of all) {
        if (k === "meta") this.meta = v;
        else if (k.startsWith("p:")) { this.players.set(v.id, v); this.byTok.set(v.tok, v.id); }
      }
    });
  }

  // 由 Worker 以 RPC 呼叫：建立遊戲
  async init(pin, game) {
    if (this.meta) return { ok: false };
    const now = Date.now();
    this.meta = {
      pin, hostKey: randomId(24), mode: game.mode, streak: game.streak, qs: buildQuestions(game.pool, game.pick), pick: game.pick,
      note: game.note || "", pz: game.pz, ld: game.ld, sw: game.sw, tx: game.tx || {},
      phase: "lobby", qi: -1, qStart: 0, qEnd: 0, created: now,
      cleanupAt: now + CLEANUP_AFTER_CREATE_MS, lastRv: null, fin: null, lucky: null,
    };
    await this.ctx.storage.put("meta", this.meta);
    await this.scheduleAlarm();
    return { ok: true, hostKey: this.meta.hostKey };
  }

  // RPC：用密碼接手（Worker 已驗證密碼）
  async resume() {
    if (!this.meta) return { ok: false };
    return { ok: true, pin: this.meta.pin, hostKey: this.meta.hostKey, mode: this.meta.mode };
  }

  // RPC（公開）：畫面文字
  async info() {
    if (!this.meta) return null;
    return { tx: this.meta.tx || {}, note: this.meta.note || "", mode: this.meta.mode };
  }

  // RPC：開始前更換題目
  // hasPick = 這次有指定抽幾題；沒有就沿用建立時的設定
  async replaceQuestions(game, hasPick) {
    const M = this.meta;
    if (!M) return { ok: false, error: "找不到這個 PIN 的遊戲" };
    if (M.phase !== "lobby") return { ok: false, error: "遊戲已經開始，不能更換題目（可先「重置遊戲」）" };
    const realN = game.pool.filter((q) => !q.w).length;
    let pick = hasPick ? game.pick : M.pick || 0;
    if (pick >= realN) pick = 0;
    M.pick = pick;
    M.qs = buildQuestions(game.pool, pick); // 只換題目（重新抽題、重新排選項）；比賽方式、計分設定不變
    await this.ctx.storage.put("meta", M);
    this.toHosts(this.hostSnapshot());
    this.toPlayers({ t: "nx", nx: this.nextInfo() });
    return { ok: true, n: M.qs.length, nw: this.warmCount(), pool: realN };
  }

  // 重置：清空玩家與分數，回到等待加入（PIN、QR code、題目不變）
  async resetGame() {
    const M = this.meta;
    for (const ws of this.sockets("p")) {
      this.send(ws, { t: "err", code: "reset", msg: "主持人已重置遊戲，請重新加入" });
      try { ws.close(4007, "reset"); } catch {}
    }
    await this.ctx.storage.delete([...this.players.keys()].map((id) => "p:" + id));
    this.players.clear();
    this.byTok.clear();
    this.ansCount = null;
    Object.assign(M, { phase: "lobby", qi: -1, qStart: 0, qEnd: 0, lastRv: null, fin: null, lucky: null, luckyShown: undefined, cleanupAt: Date.now() + CLEANUP_AFTER_CREATE_MS });
    await this.ctx.storage.put("meta", M);
    await this.scheduleAlarm();
    this.toHosts(this.hostSnapshot());
  }

  isOnline(pid, except) {
    for (const ws of this.sockets("p")) if (ws !== except && ws.deserializeAttachment()?.pid === pid) return true;
    return false;
  }

  async fetch(req) {
    const url = new URL(req.url);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const role = url.searchParams.get("role") === "host" ? "h" : "p";
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ r: null });
    if (!this.meta) {
      server.send(JSON.stringify({ t: "err", code: "nopin", msg: "找不到這個 PIN，請確認大螢幕上的號碼" }));
      server.close(4004, "no game");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---- 傳送工具 ----
  sockets(tag) { return this.ctx.getWebSockets(tag); }
  send(ws, obj) { try { ws.send(typeof obj === "string" ? obj : JSON.stringify(obj)); } catch {} }
  toHosts(obj) {
    const s = JSON.stringify(obj);
    for (const ws of this.sockets("h")) if (ws.deserializeAttachment()?.r === "h") this.send(ws, s);
  }
  toPlayers(obj) {
    const s = JSON.stringify(obj);
    for (const ws of this.sockets("p")) if (ws.deserializeAttachment()?.pid) this.send(ws, s);
  }
  activePlayers() { return [...this.players.values()].filter((p) => !p.kicked); }
  connectedPlayerCount(except) {
    let n = 0;
    for (const ws of this.sockets("p")) if (ws !== except && ws.deserializeAttachment()?.pid) n++;
    return n;
  }

  // ---- WebSocket 事件（Hibernation API）----
  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 4000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!this.meta) return;
    const att = ws.deserializeAttachment() || {};
    if (m.t === "host") return this.onHostAuth(ws, m);
    if (m.t === "join") return this.onJoin(ws, m);
    if (att.r === "h") return this.onHostCmd(m, ws);
    if (att.r === "p" && m.t === "ans") return this.onAnswer(ws, att.pid, m);
  }
  async webSocketClose(ws, code) {
    try { ws.close(1000, "bye"); } catch {}
    // 只在等待加入時更新主持人的「在線人數」（遊戲中不需要，省資源）
    if (this.meta && this.meta.phase === "lobby" && ws.deserializeAttachment()?.pid) {
      this.toHosts({ t: "on", n: this.connectedPlayerCount(ws) });
    }
  }
  async webSocketError(ws) {
    try { ws.close(1011, "error"); } catch {}
  }

  // ---- 主持人 ----
  onHostAuth(ws, m) {
    if (!safeEqual(m.key || "", this.meta.hostKey)) {
      this.send(ws, { t: "err", code: "auth", msg: "主持人金鑰錯誤" });
      ws.close(4003, "auth");
      return;
    }
    ws.serializeAttachment({ r: "h" });
    this.send(ws, this.hostSnapshot());
  }
  hostSnapshot() {
    const M = this.meta;
    const snap = {
      t: "st", pin: M.pin, mode: M.mode, n: M.qs.length, ph: M.phase, qi: M.qi,
      players: this.activePlayers().map((p) => ({ id: p.id, n: p.name })),
      nx: this.nextInfo(), note: M.note || "", tx: M.tx || {}, on: this.connectedPlayerCount(),
      qs: M.phase === "lobby" ? M.qs.length : undefined, nw: this.warmCount(),
      set: { pz: M.pz || 30, ld: M.ld ?? 0, sw: M.sw ?? 50, pick: M.pick || 0, streak: M.streak },
      lucky: M.lucky && M.luckyShown !== false ? M.lucky.map((x) => x.n) : null,
    };
    if (M.phase === "question") {
      snap.q = this.hostQuestion();
      snap.ac = this.getAnsCount();
    } else if (M.phase === "reveal") {
      snap.rv = M.lastRv;
    } else if (M.phase === "end") {
      snap.fin = M.fin;
    }
    return snap;
  }
  hostQuestion() { return this.playerQuestion(); }
  // 下一題的預告（倍數、核心價值）；沒有下一題時為 null
  nextInfo() {
    const M = this.meta, q = M.qs[M.qi + 1];
    // 圖片題（h）先不預告核心價值，免得洩漏答案
    return q ? { i: M.qi + 1, m: q.m || 1, v: q.im || q.oi ? -1 : q.v ?? -1, w: q.w ? 1 : 0, nw: this.warmCount() } : null;
  }
  // 暖身題數量（都在最前面）
  warmCount() {
    return this.meta.qs.filter((q) => q.w).length;
  }
  async onHostCmd(m, ws) {
    const M = this.meta;
    switch (m.t) {
      case "start":
      case "next":
        if (M.phase === "lobby" || M.phase === "reveal") {
          if (M.qi + 1 < M.qs.length) await this.startQuestion(M.qi + 1);
          else await this.finish();
        }
        break;
      case "reveal":
        if (M.phase === "question") await this.reveal();
        break;
      case "end":
        if (M.phase !== "end") await this.finish();
        break;
      case "kick":
        await this.kick(String(m.id || ""));
        break;
      case "reset":
        await this.resetGame();
        break;
      case "export":
        this.send(ws, { t: "export", pin: M.pin, rows: this.exportRows() });
        break;
      case "set": {
        // 等待加入時修改計分設定（得獎名次、參加獎人數、速度影響、連續答對加成）
        if (M.phase !== "lobby") break;
        M.pz = Math.min(200, Math.max(1, Math.round(Number(m.pz) || M.pz || 20)));
        M.ld = Math.min(100, Math.max(0, Math.round(Number(m.ld) || 0)));
        if (SPEED_WEIGHTS.includes(Number(m.sw))) M.sw = Number(m.sw);
        M.streak = m.streak !== false;
        await this.ctx.storage.put("meta", M);
        this.toHosts(this.hostSnapshot());
        break;
      }
      case "draw":
        if (M.phase === "end") await this.showLucky();
        break;
      case "tx": {
        // 修改畫面文字與活動說明（任何階段都可以）
        M.tx = cleanTx(m.tx);
        M.note = cleanText(m.note, 60);
        await this.ctx.storage.put("meta", M);
        const msg = { t: "tx", tx: M.tx, note: M.note };
        this.toHosts(msg);
        this.toPlayers(msg);
        break;
      }
      case "mult": {
        // 主持人在題目開始前調整「下一題」的倍數，並預告給所有人
        const q = M.qs[M.qi + 1];
        if (!q || q.w || (M.phase !== "lobby" && M.phase !== "reveal")) break; // 暖身題不能調倍數
        q.m = clampMult(m.m);
        if (M.lastRv) M.lastRv.nx = this.nextInfo();
        await this.ctx.storage.put("meta", M);
        const msg = { t: "nx", nx: this.nextInfo(), fx: !!m.fx };
        this.toHosts(msg);
        this.toPlayers(msg);
        break;
      }
    }
  }

  // ---- 玩家 ----
  async onJoin(ws, m) {
    const M = this.meta;
    let p = null;
    if (m.tok && this.byTok.has(m.tok)) p = this.players.get(this.byTok.get(m.tok));
    if (p && p.kicked) {
      this.send(ws, { t: "err", code: "kicked", msg: "主持人已將你移出遊戲" });
      ws.close(4001, "kicked");
      return;
    }
    if (p) {
      // 斷線重連：關掉同一位玩家的舊連線
      for (const o of this.sockets("p")) {
        if (o !== ws && o.deserializeAttachment()?.pid === p.id) {
          this.send(o, { t: "err", code: "replaced", msg: "你已在其他視窗登入" });
          try { o.close(4002, "replaced"); } catch {}
        }
      }
    } else {
      if (M.phase === "end") {
        this.send(ws, { t: "err", code: "ended", msg: "這場遊戲已結束" });
        ws.close(4005, "ended");
        return;
      }
      const name = cleanText(m.name, NAME_MAX);
      if (!name) return this.send(ws, { t: "err", code: "name", msg: "請輸入暱稱" });
      const lower = name.toLowerCase();
      const same = this.activePlayers().find((x) => x.name.toLowerCase() === lower);
      // 提前加入的同仁當天換了瀏覽器：遊戲還沒開始、且原本那支不在線上 → 用同一個暱稱取回身分
      if (same && M.phase === "lobby" && !this.isOnline(same.id, ws)) p = same;
      else if (same) {
        return this.send(ws, { t: "err", code: "name", msg: M.mode === "team" ? "這個桌名已有人使用" : "這個暱稱已有人使用，請換一個" });
      }
    }
    if (!p) {
      const name = cleanText(m.name, NAME_MAX);
      if (this.activePlayers().length >= MAX_PLAYERS) {
        this.send(ws, { t: "err", code: "full", msg: "人數已滿" });
        ws.close(4006, "full");
        return;
      }
      p = { id: randomId(6), tok: randomId(16), name, score: 0, streak: 0, a: null, last: null, joined: Date.now() };
      this.players.set(p.id, p);
      this.byTok.set(p.tok, p.id);
      await this.ctx.storage.put("p:" + p.id, p);
      this.toHosts({ t: "pj", p: { id: p.id, n: p.name }, cnt: this.activePlayers().length });
    }
    ws.serializeAttachment({ r: "p", pid: p.id });
    this.send(ws, { t: "hi", tok: p.tok, name: p.name, mode: M.mode, sc: p.score, nx: this.nextInfo(), note: M.note || "", tx: M.tx || {}, ...this.playerState(p) });
    if (M.phase === "lobby") this.toHosts({ t: "on", n: this.connectedPlayerCount() });
  }

  // lead = 距離開放作答還有幾毫秒；rem = 距離時間到還有幾毫秒
  playerQuestion() {
    const M = this.meta, q = M.qs[M.qi], now = Date.now();
    return {
      i: M.qi, n: M.qs.length, q: q.q, o: q.o, qe: q.qe, oe: q.oe, sec: q.sec, m: q.m || 1, v: q.v ?? -1,
      w: q.w ? 1 : 0, nw: this.warmCount(), mu: isMulti(q) ? 1 : 0, im: q.im, oi: q.oi,
      lead: Math.max(0, M.qStart - now), rem: Math.max(0, M.qEnd - now),
    };
  }
  playerState(p) {
    const M = this.meta;
    if (M.phase === "question") return { ph: "q", q: this.playerQuestion(), done: !!(p.a && p.a.qi === M.qi) };
    if (M.phase === "reveal") return { ph: "rv", rv: p.last && p.last.qi === M.qi ? this.playerResult(p) : null };
    if (M.phase === "end") return { ph: "end", fin: this.playerFinal(p) };
    return { ph: "lobby" };
  }

  getAnsCount() {
    if (this.ansCount === null) {
      const qi = this.meta.qi;
      this.ansCount = this.activePlayers().filter((p) => p.a && p.a.qi === qi).length;
    }
    return this.ansCount;
  }

  async onAnswer(ws, pid, m) {
    const M = this.meta;
    if (M.phase !== "question" || m.q !== M.qi) return;
    const p = this.players.get(pid);
    if (!p || p.kicked) return;
    if (p.a && p.a.qi === M.qi) return; // 已作答
    const q = M.qs[M.qi];
    let c;
    if (isMulti(q)) {
      // 複選：送來選項陣列
      if (!Array.isArray(m.c) || !m.c.length || m.c.length > q.o.length) return;
      c = [...new Set(m.c.map(Number))].sort((x, y) => x - y);
      if (c.some((x) => !Number.isInteger(x) || x < 0 || x >= q.o.length)) return;
    } else {
      c = Number(m.c);
      if (!Number.isInteger(c) || c < 0 || c >= q.o.length) return;
    }
    const now = Date.now();
    if (now < M.qStart - 200) return; // 還在準備時間
    if (now > M.qEnd + 500) return; // 超過時間（給 0.5 秒網路寬限）
    const ms = Math.max(0, Math.min(now - M.qStart, q.sec * 1000));
    const n = this.getAnsCount();
    p.a = { qi: M.qi, c, ms };
    this.ansCount = n + 1;
    await this.ctx.storage.put("p:" + pid, p);
    this.send(ws, { t: "ok", q: M.qi });
    this.toHosts({ t: "ac", n: this.ansCount });
    // 所有在線玩家都答完 → 提早公布
    const active = this.activePlayers().length;
    const allIn = this.ansCount >= active ||
      (this.ansCount >= (this.connAtStart ?? Infinity) && this.ansCount >= this.connectedPlayerCount());
    if (allIn) await this.reveal();
  }

  async startQuestion(qi) {
    const M = this.meta;
    const q = M.qs[qi];
    const now = Date.now();
    M.phase = "question";
    M.qi = qi;
    M.qStart = now + LEAD_MS;
    M.qEnd = M.qStart + q.sec * 1000;
    this.ansCount = 0;
    this.connAtStart = this.connectedPlayerCount();
    await this.ctx.storage.put("meta", M);
    await this.scheduleAlarm();
    const pq = this.playerQuestion();
    this.toPlayers({ t: "q", q: pq });
    this.toHosts({ t: "q", q: this.hostQuestion(), ac: 0 });
  }

  // 排名：總分高者在前；同分時「答對題目的作答總時間」較短者在前；再相同則先加入者在前 → 名次不重複
  ranking() {
    return this.activePlayers().sort((a, b) => b.score - a.score || (a.tms || 0) - (b.tms || 0) || a.joined - b.joined);
  }
  assignRanks(list) {
    list.forEach((p, i) => {
      p.prk = p.rk || null; // 上一次的名次，用來顯示 ↑↓
      p.rk = i + 1;
    });
  }
  // 完整排名（給主持人下載）
  exportRows() {
    const ranked = this.ranking();
    if (this.meta.phase === "lobby") this.assignRanks(ranked);
    return ranked.map((p, i) => [i + 1, p.name, p.score, p.nc || 0, p.na || 0, p.nc ? Math.round((p.tms || 0) / p.nc / 100) / 10 : "", this.prizeOf(p, i + 1)]);
  }
  // 獎項：win 得獎名次／bonus 加碼獎／part 參加獎（不在前 N 名、至少答一題正式題）／"" 沒有
  // 加碼獎在「看最終結果」時就抽好，但要等主持人在大螢幕公布後，同仁手機才會知道
  prizeOf(p, rk, forPlayer = false) {
    const M = this.meta;
    if (M.phase !== "end") return "";
    if (rk <= (M.pz || 30)) return "win";
    const bonus = (M.lucky || []).some((x) => x.id === p.id);
    if (bonus && (!forPlayer || M.luckyShown !== false)) return "bonus";
    return (p.na || 0) >= 1 ? "part" : "";
  }
  // 已經出過的正式題數（主持人提早結束時，以實際出過的題數為準）
  playedRealCount() {
    const M = this.meta;
    return M.qs.slice(0, M.qi + 1).filter((q) => !q.w).length;
  }
  // 加碼獎：從「沒進得獎名次、而且每一題正式題都有作答」的人隨機抽（在 finish 自動抽，只抽一次、結果保留）
  drawLucky(ranked) {
    const M = this.meta;
    if (M.lucky) return;
    const pz = M.pz || 30, need = this.playedRealCount();
    const pool = ranked.filter((p, i) => i + 1 > pz && need > 0 && (p.na || 0) >= need);
    M.lucky = shuffled(pool).slice(0, M.ld ?? 0).map((p) => ({ id: p.id, n: p.name }));
    M.luckyPool = pool.length;
    M.luckyShown = false;
  }
  // 主持人在大螢幕公布加碼獎：抽中的手機這時才收到通知
  async showLucky() {
    const M = this.meta;
    if (!M.lucky) return;
    const first = M.luckyShown === false;
    if (first) {
      M.luckyShown = true;
      await this.ctx.storage.put("meta", M);
      const ids = new Set(M.lucky.map((x) => x.id));
      for (const ws of this.sockets("p")) {
        const pid = ws.deserializeAttachment()?.pid;
        if (pid && ids.has(pid)) this.send(ws, { t: "lucky" });
      }
    }
    this.toHosts({ t: "lucky", lucky: M.lucky.map((x) => x.n), pool: M.luckyPool ?? 0, anim: first });
  }
  async savePlayers(list) {
    for (let i = 0; i < list.length; i += 128) {
      const batch = {};
      for (const p of list.slice(i, i + 128)) batch["p:" + p.id] = p;
      await this.ctx.storage.put(batch);
    }
  }
  playerResult(p) {
    const L = p.last;
    const q = this.meta.qs[L.qi];
    const al = ansList(L.a);
    return {
      ok: L.ok, pts: L.pts, sc: p.score, rk: p.rk, of: L.of, st: p.streak, a: L.a, my: L.my,
      no: q.o.length, at: al.map((j) => q.o[j]).join("、"), ate: q.oe ? al.map((j) => q.oe[j] || q.o[j]).join(", ") : undefined,
      m: q.m || 1, d: p.prk ? p.prk - p.rk : 0, w: q.w ? 1 : 0, ex: q.ex, exe: q.exe,
    };
  }
  playerFinal(p) {
    const pr = this.prizeOf(p, p.rk, true);
    return { rk: p.rk, sc: p.score, of: this.activePlayers().length, pz: this.meta.pz || 30, lk: pr === "bonus" ? 1 : 0, pr };
  }

  async reveal() {
    const M = this.meta;
    if (M.phase !== "question") return;
    const qi = M.qi, q = M.qs[qi];
    M.phase = "reveal";
    const cnt = new Array(q.o.length).fill(0);
    const list = this.activePlayers();
    const sw = (M.sw ?? 50) / 100; // 速度影響
    // 複選：選的組合和答案完全相同才算對
    const correct = (c) => (isMulti(q) ? Array.isArray(c) && sameSet(c, q.a) : c === q.a);
    const tally = (c) => ansList(c).forEach((j) => { if (j >= 0 && j < cnt.length) cnt[j]++; });
    for (const p of list) {
      let ok = false, pts = 0, my = null;
      if (q.w) {
        // 暖身題：只統計選項、顯示對錯，不計分、不算作答數、不影響連續答對
        if (p.a && p.a.qi === qi) { my = p.a.c; tally(my); ok = correct(my); }
        p.last = { qi, ok, pts: 0, my, a: q.a, of: list.length };
        continue;
      }
      if (p.a && p.a.qi === qi) {
        my = p.a.c;
        tally(my);
        p.na = (p.na || 0) + 1; // 作答題數
        if (correct(my)) {
          ok = true;
          p.nc = (p.nc || 0) + 1;            // 答對題數
          p.tms = (p.tms || 0) + p.a.ms;     // 答對題目的作答總時間（同分比較用）
          p.streak = (p.streak || 0) + 1;
          // 倍數只乘在答題分數上，連續答對加成不加倍
          pts = Math.round(1000 * (1 - sw * p.a.ms / (q.sec * 1000))) * (q.m || 1);
          if (M.streak) pts += Math.min((p.streak - 1) * STREAK_STEP, STREAK_MAX);
        }
      }
      if (!ok) p.streak = 0;
      p.score += pts;
      p.last = { qi, ok, pts, my, a: q.a, of: list.length };
    }
    // 暖身題不排名（大家都 0 分），排行榜從第一題正式題開始
    let top = [];
    if (!q.w) {
      const ranked = this.ranking();
      this.assignRanks(ranked);
      top = ranked.slice(0, 5).map((p) => ({ n: p.name, s: p.score, d: p.prk ? p.prk - p.rk : 0 }));
    }
    M.lastRv = { qi, n: M.qs.length, q: q.q, o: q.o, qe: q.qe, oe: q.oe, a: q.a, m: q.m || 1, v: q.v ?? -1, w: q.w ? 1 : 0, nw: this.warmCount(),
      mu: isMulti(q) ? 1 : 0, im: q.im, oi: q.oi, ex: q.ex, exe: q.exe, cnt, top, total: list.length, last: qi === M.qs.length - 1, nx: this.nextInfo() };
    await this.ctx.storage.put("meta", M);
    await this.savePlayers(list);
    await this.scheduleAlarm();
    this.toHosts({ t: "rv", rv: M.lastRv });
    // 個人結果只送給本人
    for (const ws of this.sockets("p")) {
      const pid = ws.deserializeAttachment()?.pid;
      const p = pid && this.players.get(pid);
      if (p && !p.kicked && p.last) this.send(ws, { t: "rv", rv: this.playerResult(p), nx: M.lastRv.nx });
    }
  }

  async finish() {
    const M = this.meta;
    if (M.phase === "question") await this.reveal();
    M.phase = "end";
    const ranked = this.ranking();
    this.assignRanks(ranked);
    const pz = M.pz || 30;
    this.drawLucky(ranked); // 名次確定的同時自動抽加碼獎
    const bonus = new Set((M.lucky || []).map((x) => x.id));
    M.fin = {
      top: ranked.slice(0, 5).map((p) => ({ n: p.name, s: p.score })),
      more: ranked.slice(5, pz).map((p) => ({ n: p.name, s: p.score })), // 第 6 名～得獎名次
      pz, total: ranked.length, ld: (M.lucky || []).length,
      npa: ranked.filter((p, i) => i + 1 > pz && !bonus.has(p.id) && (p.na || 0) >= 1).length, // 參加獎人數
    };
    M.cleanupAt = Date.now() + CLEANUP_AFTER_END_MS;
    await this.ctx.storage.put("meta", M);
    await this.savePlayers(ranked);
    await this.scheduleAlarm();
    this.toHosts({ t: "fin", fin: M.fin });
    for (const ws of this.sockets("p")) {
      const pid = ws.deserializeAttachment()?.pid;
      const p = pid && this.players.get(pid);
      if (p && !p.kicked) this.send(ws, { t: "fin", fin: this.playerFinal(p) });
    }
  }

  async kick(id) {
    const p = this.players.get(id);
    if (!p || p.kicked) return;
    p.kicked = true;
    if (this.ansCount !== null && p.a && p.a.qi === this.meta.qi) this.ansCount--;
    await this.ctx.storage.put("p:" + id, p);
    for (const ws of this.sockets("p")) {
      if (ws.deserializeAttachment()?.pid === id) {
        this.send(ws, { t: "err", code: "kicked", msg: "主持人已將你移出遊戲" });
        try { ws.close(4001, "kicked"); } catch {}
      }
    }
    this.toHosts({ t: "pl", id, cnt: this.activePlayers().length });
  }

  // ---- 計時：用 Alarm（不用 setTimeout，物件才能休眠）----
  async scheduleAlarm() {
    const M = this.meta;
    if (!M) return;
    let t = M.cleanupAt;
    if (M.phase === "question") t = Math.min(t, M.qEnd);
    await this.ctx.storage.setAlarm(t);
  }
  async alarm() {
    const M = this.meta;
    if (!M) return;
    const now = Date.now();
    if (now >= M.cleanupAt) {
      for (const ws of this.ctx.getWebSockets()) {
        this.send(ws, { t: "err", code: "ended", msg: "這場遊戲已結束" });
        try { ws.close(4005, "cleanup"); } catch {}
      }
      await this.ctx.storage.deleteAll();
      this.meta = null;
      this.players.clear();
      this.byTok.clear();
      return;
    }
    if (M.phase === "question" && now >= M.qEnd - 50) await this.reveal();
    else await this.scheduleAlarm();
  }
}
