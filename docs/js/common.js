// 主持人頁與玩家頁共用
const API = (window.QUIZ_BACKEND || location.origin).replace(/\/$/, "");
const WS_BASE = API.replace(/^http/, "ws");
const FATAL = new Set(["kicked", "nopin", "ended", "auth", "replaced", "full", "reset"]);
const LETTERS = ["A", "B", "C", "D"];
// 四個核心價值（順序 = 題目檔裡的編號 0–3）
// mascot = 代表角色（img/mascot/<img>.png，去背 PNG）；en / animalEn = 英文名稱（要改英文譯名就改這裡）
const VALUES = [
  { key: "speed", name: "速度", en: "Speed", animal: "海豚", animalEn: "Dolphin", img: "speed", color: "#1C7ED6" },
  { key: "execution", name: "執行力", en: "Execution", animal: "鮭魚", animalEn: "Salmon", img: "execution", color: "#0B8A6E" },
  { key: "ownership", name: "當責", en: "Accountability", animal: "企鵝", animalEn: "Penguin", img: "ownership", color: "#E08A00" },
  { key: "learning", name: "持續學習", en: "Continuous Learning", animal: "寄居蟹", animalEn: "Hermit Crab", img: "learning", color: "#E8590C" },
];
VALUES.forEach((v) => (v.mascot = `img/mascot/${v.img}.png`));
// 圖片題「局部」放大的位置（海豚尾巴、鮭魚尾巴、企鵝眼睛和嘴、寄居蟹的殼；避開手上的牌子）
const ZOOM_AT = { speed: "66% 100%", execution: "39% 100%", ownership: "50% 24%", learning: "89% 4%" };
// 選項圖只露出臉（牌子上有核心價值名稱，要切掉）
const HEAD_AT = { speed: "61% 8%", execution: "34% 0%", ownership: "50% 8%", learning: "50% 19%" };
const valueOf = (v) => (v >= 0 && v < VALUES.length ? VALUES[v] : null);
function mascotImg(v, cls = "mascot") { return el("img", { class: cls, src: v.mascot, alt: `${v.animal}（${v.name}）`, draggable: "false" }); }
// 圖片題用的角色圖：s = full 原圖／sil 剪影／zoom 局部／head 只露出頭（選項圖，看不到牌子）
function mascotPic(vi, s, cls = "") {
  const v = valueOf(vi);
  const d = el("div", { class: `mpic ${s} ${cls}`, role: "img", "aria-label": s === "full" || s === "head" ? v.animal : "?" });
  d.style.backgroundImage = `url("${v.mascot}")`;
  if (s === "zoom") d.style.backgroundPosition = ZOOM_AT[v.key];
  if (s === "head") d.style.backgroundPosition = HEAD_AT[v.key];
  return d;
}
// 正確答案：單選 = 數字、複選 = 陣列
const ansArr = (a) => (Array.isArray(a) ? a : [a]);
const isRight = (q, i) => ansArr(q.a).includes(i);
// 圖片題作答時不顯示核心價值（角色和牌子會洩漏答案），公布答案時才顯示
const hideValue = (q) => !!(q.im || q.oi);

// 畫面上可以由主持人修改的文字（空白 = 用預設值）。英文版存在 <k>En。後端 worker/src/index.js 的 TX_KEYS 要同步
const TX_FIELDS = [
  { k: "title", label: "遊戲名稱（左上角、加入頁大標題、海報）", def: "慶生搶答 🎂", defEn: "Birthday Quiz 🎂", max: 30 },
  { k: "namePh", label: "暱稱欄的提示", def: "工號＋名稱（例：A1234 小美）", defEn: "ID + name (e.g. A1234 Anna)", max: 40 },
  { k: "tip", label: "加入頁的說明", def: "請用【工號＋喜歡的名稱】，得獎時才找得到你 🎁", defEn: "Please use your [Employee ID + a name] so we can find you if you win 🎁", max: 80 },
  { k: "lobby", label: "加入後的等待訊息", def: "請看大螢幕，等主持人開始", defEn: "Watch the big screen and wait for the host to start", max: 80 },
  { k: "podium", label: "頒獎台標題", def: "🎉 恭喜得獎 🎉", max: 30 },
  { k: "win", label: "手機上的得獎訊息（{N} = 得獎名次）", def: "🎁 恭喜得獎（前 {N} 名）！請保留此畫面，依主持人說明領獎", defEn: "🎁 Congratulations, you won (top {N})! Keep this screen and follow the host's instructions to claim your prize", max: 80 },
  { k: "lose", label: "手機上的未得獎訊息", def: "謝謝參加，祝壽星生日快樂！🎂", defEn: "Thanks for playing! Happy birthday to our birthday stars! 🎂", max: 80 },
];
// lang = "en" 時讀英文版；英文空白 → 英文預設（頒獎台只在大螢幕，沒有英文版）
// 題號：暖身題「暖身 1 / 2」；正式題從 1 開始重新編號
// q 需要 i（0 起算）、n（總題數）、w（是否暖身）、nw（暖身題數）
function qLabel(q, lang, withTotal = true) {
  if (q.bx) return lang === "en" ? `🔥 Final chance ${q.bx}` : `🔥 翻身賽 ${q.bx}`; // 加碼題
  const nw = q.nw || 0, i = (q.i ?? q.qi) + 1;
  if (q.w) return lang === "en" ? `Warm-up ${i}${withTotal ? " / " + nw : ""}` : `暖身 ${i}${withTotal ? " / " + nw : ""}`;
  const k = i - nw, n = q.n - nw;
  if (lang === "en") return `Question ${k}${withTotal ? " / " + n : ""}`;
  return `第 ${k}${withTotal ? " / " + n : ""} 題`;
}

function txt(tx, k, lang) {
  const f = TX_FIELDS.find((x) => x.k === k);
  if (lang === "en" && f && f.defEn) return (tx && tx[k + "En"]) || f.defEn;
  return (tx && tx[k]) || (f ? f.def : "");
}
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

const $ = (sel) => document.querySelector(sel);
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) e.append(k);
  return e;
}
function show(id) {
  document.querySelectorAll("[data-screen]").forEach((s) => s.classList.toggle("hidden", s.id !== id));
  if (typeof window.onScreen === "function") window.onScreen(id);
}
function toast(msg, ms = 2500) {
  const t = el("div", { class: "toast", text: msg });
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
function store(key, val) {
  try {
    if (val === undefined) return JSON.parse(localStorage.getItem(key) || "null");
    if (val === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(val));
  } catch { return null; }
}
// 選項的顏色 class：是非題（2 個選項）用 O / X
function optClass(i, n) { return n === 2 ? "tf" + i : "c" + i; }
function optLabel(i, n) { return n === 2 ? (i === 0 ? "O" : "X") : LETTERS[i]; }

// 倒數計時：以伺服器給的「剩餘毫秒」計算，避免手機時鐘不準
class Countdown {
  constructor(onTick) { this.onTick = onTick; this.timer = null; }
  start(remMs) {
    this.stop();
    const end = performance.now() + remMs;
    const tick = () => {
      const left = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      this.onTick(left);
      if (left <= 0) this.stop();
    };
    tick();
    this.timer = setInterval(tick, 250);
  }
  stop() { clearInterval(this.timer); this.timer = null; }
}

// WebSocket 連線：自動重連、心跳
class Conn {
  constructor(pin, role, handlers) {
    this.pin = pin; this.role = role; this.h = handlers;
    this.stopped = false; this.tries = 0; this.ws = null;
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !this.stopped && (!this.ws || this.ws.readyState > 1)) this.open();
    });
    window.addEventListener("online", () => { if (!this.stopped && (!this.ws || this.ws.readyState > 1)) this.open(); });
  }
  open() {
    clearTimeout(this.retryTimer);
    if (this.ws && this.ws.readyState <= 1) return;
    const ws = new WebSocket(`${WS_BASE}/ws/${this.pin}?role=${this.role}`);
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0;
      this.h.status && this.h.status(true);
      this.h.open && this.h.open();
      clearInterval(this.ping);
      this.ping = setInterval(() => { if (ws.readyState === 1) ws.send("ping"); }, 20000);
    };
    ws.onmessage = (ev) => {
      if (ev.data === "pong") return;
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "err" && FATAL.has(m.code)) this.stopped = true;
      this.h.msg(m);
    };
    ws.onclose = () => {
      clearInterval(this.ping);
      if (this.ws !== ws) return;
      this.h.status && this.h.status(false);
      if (this.stopped) return;
      const wait = Math.min(1000 * 2 ** this.tries, 8000) + Math.random() * 1000;
      this.tries++;
      this.retryTimer = setTimeout(() => this.open(), wait);
    };
  }
  send(obj) {
    if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(obj)); return true; }
    return false;
  }
  close() { this.stopped = true; clearInterval(this.ping); try { this.ws && this.ws.close(); } catch {} }
}
