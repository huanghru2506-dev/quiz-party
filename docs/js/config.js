// 後端（Cloudflare Worker）網址。
// 在 GitHub Pages 上 → 連到正式後端；本機測試或直接用 Worker 網址開網頁 → 用同一個網址。
window.QUIZ_BACKEND = location.hostname.endsWith("github.io")
  ? "https://quiz-party.quiz-party-worker.workers.dev"
  : "";
