# 慶生搶答（自製即時搶答遊戲）

公司活動用的即時搶答遊戲，原創設計。前端是靜態網頁，後端是 Cloudflare Worker + Durable Object（WebSocket）。

## 資料夾

| 路徑 | 內容 |
|---|---|
| `docs/` | 網頁（GitHub Pages 會發布這個資料夾）。`index.html` 玩家手機頁、`host.html` 主持人大螢幕頁 |
| `docs/js/config.js` | 後端網址設定（部署後要改） |
| `docs/samples/` | 範例題目與 CSV 範本（**只放範例，正式題目不要放進來**） |
| `worker/` | 後端程式與 `wrangler.toml` |
| `loadtest/loadtest.mjs` | 壓力測試腳本 |
| `private/` | 放正式題目的地方，已被 `.gitignore` 排除，不會上傳 |

## 怎麼玩

1. 主持人開 `host.html` → 輸入主持人密碼 → 選比賽方式 → 上傳題目（CSV 或 JSON）→ 確認預覽 → 建立遊戲。
2. 大螢幕顯示 PIN 與 QR code，同仁用手機掃描、輸入暱稱加入。
3. 主持人按「開始」。每題時間到、或所有在線玩家都答完，會自動公布答案；也可以按「顯示答案」提早公布。
4. 公布時大螢幕顯示各選項人數與前 5 名；每支手機只看到自己的對錯、得分與名次。
5. 最後一題後按「看最終結果」→ 頒獎台。
6. 簡報筆：空白鍵／右鍵／PageDown = 開始、顯示答案、下一題。

**計分**：答對 `round(1000 × (1 − (作答秒數 / 題目秒數) / 2)) × 倍數`，答錯或沒答 0 分；勾選連續答對加成時，第 2 題起每連對一題 +100（上限 +500，不加倍）。

**倍數題**：題目檔可預設每題倍數（1／2／3）。公布答案時，大螢幕下方可以臨時把「下一題」改成 ×1／×2／×3，或按「🎲 隨機」抽（×1 30%、×2 45%、×3 25%）。設定後大螢幕和所有手機都會立刻預告「下一題是加倍題」。

**核心價值**：速度🐬、執行力🐟、當責🐧、持續學習🦀。每題可標記一個核心價值，大螢幕背景會換成對應的圖（`docs/img/big/`），手機準備畫面顯示小圖（`docs/img/small/`，每張約 30 KB）。

**音效**：全部由程式即時合成（`docs/js/sound.js`），沒有音樂檔。主持人頁需先按「🔇 開啟音效」（瀏覽器規定）。手機預設靜音，只震動，可自行按 🔇 開啟。

**每題流程**：3 秒準備畫面（題號、核心價值、倍數）→ 開放作答 → 公布答案（長條圖、前 5 名與名次升降）→ 預告下一題。

**以桌為單位**：一桌一支手機，暱稱欄改填桌號／隊名，名次以桌計。

**斷線重連**：手機會記住身分（localStorage），重新整理或網路斷掉都會自動回到原本的分數；遊戲中途也可以加入。主持人頁重新整理後按「回到遊戲」即可。

**隱私**：只收暱稱。遊戲結束 6 小時後（或建立後 24 小時）後端自動刪除整場資料。

## 題目格式

CSV（可用 Excel 編輯，存成 CSV UTF-8 或一般 CSV 都可以）：

```
題目,選項A,選項B,選項C,選項D,答案,秒數,倍數,核心價值
一年有幾個月有 31 天？,5 個,6 個,7 個,8 個,C,20,1,速度
閏年的 2 月有 29 天。,對,錯,,,A,15,2,當責
```

- 倍數空白 = 1；核心價值可空白（背景改為四張圖輪播）。

- 是非題只填選項A、B，答案填 A／B（也接受 O／X、對／錯）。
- 秒數空白就用主持人頁設定的預設秒數（預設 20）。

JSON：`[{ "question": "...", "options": ["...","..."], "answer": "A", "seconds": 20 }]`

## 本機測試

```powershell
cd worker
npm install
# worker/.dev.vars 內寫一行 HOST_PASSWORD=本機測試密碼（此檔不會進 git）
npx wrangler dev
```

打開 http://127.0.0.1:8787/host.html（主持人）與 http://127.0.0.1:8787/（玩家）。

壓力測試：

```powershell
$env:HOST_PASSWORD = "主持人密碼"
node loadtest/loadtest.mjs --url http://127.0.0.1:8787 --players 400 --questions 15 --seconds 8
```

## 部署

```powershell
cd worker
npx wrangler login                     # 會開瀏覽器，請自己登入
npx wrangler secret put HOST_PASSWORD  # 輸入正式主持人密碼（不會存在程式碼裡）
npx wrangler deploy                    # 會顯示 https://quiz-party.xxxx.workers.dev
```

把 `docs/js/config.js` 的 `QUIZ_BACKEND` 改成上面的網址，推上 GitHub，在儲存庫 Settings → Pages 選 `main` 分支的 `/docs` 資料夾。

備註：Worker 本身也會提供同一份網頁（`https://quiz-party.xxxx.workers.dev/host.html`），可以當 GitHub Pages 的備援網址。
