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
  return byText; // -1 = 找不到
}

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
    const a = typeof r.a === "number" && r.rawIndex ? r.a : parseAnswer(r.a, o);
    let sec = Number(String(r.sec ?? "").trim() || defSec);
    if (!q) return errs.push(`第 ${n} 題：沒有題目文字`);
    if (o.length < 2 || o.length > 4) return errs.push(`第 ${n} 題：選項要 2–4 個`);
    if (a < 0 || a >= o.length) return errs.push(`第 ${n} 題：看不懂答案「${r.a}」（請填 A、B、C、D）`);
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
    out.push(item);
  });
  if (!errs.length && out.length && out.every((x) => x.w)) errs.push("除了暖身題（倍數 0），至少還要有 1 題正式題目");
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
      return { q: r.question ?? r.q, o, a: ans, rawIndex: typeof ans === "number", sec: r.seconds ?? r.sec, m: r.warmup || r.w ? 0 : r.multiplier ?? r.m, v: r.value ?? r.v,
        qe: r.question_en ?? r.qe, oe: r.options_en ?? r.oe };
    }), defSec);
  }
  let rows = parseCSV(text);
  if (rows.length && /題目|question/i.test(rows[0][0] || "")) rows = rows.slice(1);
  // 第 10–14 欄（選填）：題目EN, 選項A_EN, 選項B_EN, 選項C_EN, 選項D_EN
  return normalize(rows.map((c) => ({ q: c[0], o: [c[1], c[2], c[3], c[4]], a: c[5], sec: c[6], m: c[7], v: c[8],
    qe: c[9], oe: [c[10], c[11], c[12], c[13]] })), defSec);
}
