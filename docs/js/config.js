// 後端（Cloudflare Worker）網址。
// 在 GitHub Pages 上 → 連到正式後端；本機測試或直接用 Worker 網址開網頁 → 用同一個網址。
window.QUIZ_BACKEND = location.hostname.endsWith("github.io")
  ? "https://quiz-party.quiz-party-worker.workers.dev"
  : "";

// 獎項（元禮券）：前 5 名各自金額；第 6～restTo 名、加碼抽 luckyN 位、參加獎（參加獎在最後才公布）
// ※ 主持人頁「⚙ 計分／獎項」的得獎名次、加碼獎人數要跟這裡一致（20 名、5 位）
window.PRIZES = { top: [5000, 4000, 3000, 2000, 1000], rest: 500, restTo: 20, lucky: 300, luckyN: 5, part: 100 };
window.money = (n) => Number(n).toLocaleString("en-US");
// 名次對應的禮券金額（沒有 = 0）
window.prizeForRank = (rk, pz) => { const P = window.PRIZES; return rk <= P.top.length ? P.top[rk - 1] : rk <= (pz || P.restTo) ? P.rest : 0; };

// 滿意度問卷（Google 表單）。url = 表單填寫網址（.../viewform）；nameEntry = 「工號＋名稱」題目的 entry 編號（自動帶入加入時的名稱）
window.SURVEY = {
  url: "https://docs.google.com/forms/d/e/1FAIpQLSfRSOBKlnZ1DaXdq1s6vPHhf9Tu4J6gC6VirQT__ll4ri_tFg/viewform",
  nameEntry: "entry.430663001",
};
// 問卷網址：帶入名稱（name 為空就不帶）；embed = 嵌在手機畫面裡
window.surveyUrl = (name, embed) => {
  const s = window.SURVEY;
  if (!s || !s.url) return "";
  const u = new URL(s.url);
  if (embed) u.searchParams.set("embedded", "true");
  if (name && s.nameEntry) { u.searchParams.set("usp", "pp_url"); u.searchParams.set(s.nameEntry, name); }
  return u.href;
};
