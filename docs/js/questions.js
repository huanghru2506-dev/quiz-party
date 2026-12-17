// 題目匯入：CSV（Excel 存檔可能是 UTF-8 或 Big5）或 JSON
// 轉成後端格式 { q, o:[選項...], a:正確索引, sec }

function decodeFile(buf) {
  const bytes = new Uint8Array(buf);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, ""); }
  catch { return new TextDecoder("big5").decode(bytes); } // 中文版 Excel 預設的「CSV」編碼
}

function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function parseAnswer(raw, opts) {
  const s = String(raw ?? "").trim();
  if (/^[A-Da-d]$/.test(s)) return s.toUpperCase().charCodeAt(0) - 65;
  if (/^[1-4]$/.test(s)) return Number(s) - 1;
  if (opts.length === 2) {
    if (/^(O|○|對|是|TRUE|T)$/i.test(s)) return 0;
    if (/^(X|✕|×|錯|否|FALSE|F)$/i.test(s)) return 1;
  }
  const byText = opts.findIndex((o) => o === s);
  if (byText >= 0) return byText;
  // 複選：AC、A,C、A、C、A C → [0, 2]
  const letters = s.toUpperCase().replace(/[\s,，、/＋+]/g, "");
  if (/^[A-D]{2,4}$/.test(letters)) {
    const set = [...new Set([...letters].map((ch) => ch.charCodeAt(0) - 65))].sort((x, y) => x - y);
    return set.length > 1 ? set : set[0];
  }
  return -1; // 找不到
}

// 角色名稱 → 0–3（海豚、速度、speed、dolphin 都可以）
function mascotIndex(s) {
  const t = String(s ?? "").trim().toLowerCase();
  if (!t) return -1;
  return VALUES.findIndex((v) => [v.animal, v.name, v.key, v.en.toLowerCase(), v.animalEn.toLowerCase()].includes(t));
}
// 圖片欄：海豚／海豚剪影／海豚局部／選項圖
function parseImage(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (/^(選項圖|選項圖片|options?)$/i.test(s)) return { opt: true };
  const m = s.match(/^(.+?)(剪影|局部|silhouette|zoom)?$/i);
  const v = mascotIndex(m[1]);
  if (v < 0) return { bad: true };
  const st = !m[2] ? "full" : /剪影|silhouette/i.test(m[2]) ? "sil" : "zoom";
  return { v, s: st };
}
const IMG_LABEL = { full: "", sil: "剪影", zoom: "局部" };

// 核心價值：空白 → -1；看不懂 → -2
function valueIndex(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return -1;
  const i = VALUES.findIndex((v) => v.name === s || v.key === s.toLowerCase() || v.animal === s);
  return i >= 0 ? i : -2;
}

function normalize(list, defSec) {
  const out = [], errs = [];
  list.forEach((r, idx) => {
    const n = idx + 1;
    const q = String(r.q ?? "").trim();
    const rawO = (r.o || []).map((x) => String(x ?? "").trim());
    const keep = rawO.map((x, j) => (x !== "" ? j : -1)).filter((j) => j >= 0);
    const o = keep.map((j) => rawO[j]);
    // 英文版（選填）：跟著中文選項的位置對齊
    const qe = String(r.qe ?? "").trim();
    const oe = keep.map((j) => String((r.oe || [])[j] ?? "").trim());
    let a = r.rawIndex ? r.a : parseAnswer(r.a, o);
    if (Array.isArray(a)) a = a.length === 1 ? a[0] : [...new Set(a)].sort((x, y) => x - y);
    let sec = Number(String(r.sec ?? "").trim() || defSec);
    if (!q) return errs.push(`第 ${n} 題：沒有題目文字`);
    if (o.length < 2 || o.length > 4) return errs.push(`第 ${n} 題：選項要 2–4 個`);
    const al = Array.isArray(a) ? a : [a];
    if (al.some((x) => !Number.isInteger(x) || x < 0 || x >= o.length)) return errs.push(`第 ${n} 題：看不懂答案「${r.a}」（單選填 A、B、C、D；複選填 AC 這種，例如 ABD）`);
    if (al.length > 1 && o.length === 2) return errs.push(`第 ${n} 題：是非題只能有一個答案`);
    if (!(sec >= 5 && sec <= 120)) return errs.push(`第 ${n} 題：秒數要在 5–120 之間`);
    const mRaw = String(r.m ?? "").trim().replace(/^[x×X＊*]/, "");
    const m = mRaw === "" ? 1 : Number(mRaw);
    if (![0, 1, 2, 3].includes(m)) return errs.push(`第 ${n} 題：倍數只能是 0（暖身題）、1、2、3（看到「${r.m}」）`);
    if (m === 0 && out.some((x) => !x.w)) return errs.push(`第 ${n} 題：暖身題（倍數 0）要放在所有正式題目前面`);
    const v = valueIndex(r.v);
    if (v === -2) return errs.push(`第 ${n} 題：看不懂核心價值「${r.v}」（請填 速度／執行力／當責／持續學習）`);
    const item = { q, o, a, sec: Math.round(sec), m: m || 1, v };
    if (m === 0) item.w = 1;
    if (qe) item.qe = qe;
    if (oe.some((x) => x)) item.oe = oe;
    // 圖片
    const img = parseImage(r.img);
    if (img && img.bad) return errs.push(`第 ${n} 題：看不懂圖片「${r.img}」（填 海豚、海豚剪影、海豚局部 或 選項圖）`);
    if (img && img.opt) {
      const oi = o.map(mascotIndex);
      if (oi.some((x) => x < 0)) return errs.push(`第 ${n} 題：選項圖的選項要填角色名稱（海豚／鮭魚／企鵝／寄居蟹）`);
      item.oi = oi;
    } else if (img) item.im = { v: img.v, s: img.s };
    // 答案解說
    const ex = String(r.ex ?? "").trim(), exe = String(r.exe ?? "").trim();
    if (ex) item.ex = ex;
    if (exe) item.exe = exe;
    // 必出：Y／是／1／V／✔ → 隨機抽題時一定入選
    const req = r.req === true || /^(y|yes|是|1|v|✔|✓|o|必出|true)$/i.test(String(r.req ?? "").trim());
    if (req && !item.w) item.req = true;
    // 加碼題（翻身賽）：「必出」欄填「加碼」；要放在最後面
    const bx = r.bx === true || /^(加碼|翻身|翻身賽|bonus)$/i.test(String(r.req ?? "").trim());
    if (bx && item.w) return errs.push(`第 ${n} 題：暖身題不能同時是加碼題`);
    if (bx) item.bx = true;
    else if (out.some((x) => x.bx)) return errs.push(`第 ${n} 題：加碼題要放在所有題目的最後面`);
    out.push(item);
  });
  if (!errs.length && out.length && out.every((x) => x.w || x.bx)) errs.push("除了暖身題（倍數 0）和加碼題，至少還要有 1 題正式題目");
  return { questions: out, errors: errs };
}

function parseQuestionFile(name, buf, defSec) {
  const text = decodeFile(buf);
  if (/\.json$/i.test(name) || /^\s*[\[{]/.test(text)) {
    let data;
    try { data = JSON.parse(text); } catch { return { questions: [], errors: ["JSON 格式錯誤"] }; }
    const list = Array.isArray(data) ? data : data.questions;
    if (!Array.isArray(list)) return { questions: [], errors: ["JSON 需要是題目陣列"] };
    // 支援 {question, options, answer, seconds} 或 {q, o, a, sec}；answer 可為 0 起算數字或 A–D
    return normalize(list.map((r) => {
      const o = r.options || r.o || [];
      const ans = r.answer ?? r.a;
      const raw = typeof ans === "number" || (Array.isArray(ans) && ans.every((x) => typeof x === "number"));
      return { q: r.question ?? r.q, o, a: ans, rawIndex: raw, sec: r.seconds ?? r.sec, m: r.warmup || r.w ? 0 : r.multiplier ?? r.m, v: r.value ?? r.v,
        qe: r.question_en ?? r.qe, oe: r.options_en ?? r.oe, img: r.image ?? r.img, ex: r.explain ?? r.ex, exe: r.explain_en ?? r.exe, req: r.required ?? r.req, bx: r.bonus ?? r.bx };
    }), defSec);
  }
  let rows = parseCSV(text);
  if (rows.length && /題目|question/i.test(rows[0][0] || "")) rows = rows.slice(1);
  // 第 10–14 欄（選填）：題目EN, 選項A_EN～選項D_EN；第 15–18 欄：圖片, 解說, 解說EN, 必出
  return normalize(rows.map((c) => ({ q: c[0], o: [c[1], c[2], c[3], c[4]], a: c[5], sec: c[6], m: c[7], v: c[8],
    qe: c[9], oe: [c[10], c[11], c[12], c[13]], img: c[14], ex: c[15], exe: c[16], req: c[17] })), defSec);
}
