// 主持人頁與玩家頁共用
const API = (window.QUIZ_BACKEND || location.origin).replace(/\/$/, "");
const WS_BASE = API.replace(/^http/, "ws");
const FATAL = new Set(["kicked", "nopin", "ended", "auth", "replaced", "full", "reset"]);
const LETTERS = ["A", "B", "C", "D"];
// 四個核心價值（順序 = 題目檔裡的編號 0–3）
const VALUES = [
  { key: "speed", name: "速度", animal: "海豚", emoji: "🐬", img: "speed", color: "#1C7ED6" },
  { key: "execution", name: "執行力", animal: "鮭魚", emoji: "🐟", img: "execution", color: "#0B8A6E" },
  { key: "ownership", name: "當責", animal: "企鵝", emoji: "🐧", img: "ownership", color: "#E08A00" },
  { key: "learning", name: "持續學習", animal: "寄居蟹", emoji: "🦀", img: "learning", color: "#E8590C" },
];
const valueOf = (v) => (v >= 0 && v < VALUES.length ? VALUES[v] : null);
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
