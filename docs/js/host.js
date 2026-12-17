// 主持人頁
(() => {
  let questions = null, conn = null, game = null; // game = { pin, hostKey, mode }
  const players = new Map(); // id -> name
  let screen = "sSetup", nx = null, lastFin = null, lucky = null;
  let bdTimer = null, przTimers = [], przPrev = "sLobby", partShown = false;
  const BDAY_MUSIC = "bdayxmas"; // 活動前慶生的背景音樂：生日快樂 × 聖誕鈴聲 融合版（使用者 12/17 選定；bdayparty = 原創派對曲備選）
  const HOST_KEY = "qp_host";
  // ---------- 背景：核心價值角色 ----------
  // 有標核心價值的題目：該角色大圖 + 該價值的顏色；其他畫面：四隻角色一起出場
  const bgLayers = [...document.querySelectorAll("#bg div")];
  let bgIdx = 0, bgCurrent = "";
  const BASE = "linear-gradient(135deg, #283A5A 0%, #3B2C6B 55%, #6E1430 100%)";
  function bgStyle(val) {
    if (val === "plain") return { backgroundImage: BASE, backgroundSize: "cover", backgroundPosition: "center" };
    if (val) return {
      backgroundImage: `url("${val.mascot}"), url("${val.mascot}"), radial-gradient(circle at 12% 85%, ${val.color}cc 0, transparent 55%), radial-gradient(circle at 92% 15%, ${val.color}99 0, transparent 45%), ${BASE}`,
      backgroundSize: "auto 62vh, auto 30vh, cover, cover, cover",
      backgroundPosition: "left 1vw bottom -3vh, right 3vw top 9vh, center, center, center",
    };
    return {
      backgroundImage: VALUES.map((v) => `url("${v.mascot}")`).join(", ") + `, ${BASE}`,
      backgroundSize: "auto 34vh, auto 34vh, auto 34vh, auto 34vh, cover",
      backgroundPosition: "left 4vw bottom 2vh, left 31vw bottom 4vh, right 31vw bottom 4vh, right 4vw bottom 2vh, center",
    };
  }
  function setBg(val) {
    const key = val === "plain" ? "plain" : val ? val.key : "all";
    if (key === bgCurrent) return;
    bgCurrent = key;
    const next = bgLayers[1 - bgIdx];
    Object.assign(next.style, { backgroundRepeat: "no-repeat" }, bgStyle(val));
    next.classList.add("on");
    bgLayers[bgIdx].classList.remove("on");
    bgIdx = 1 - bgIdx;
  }
  const cycleBg = (on) => { if (on) setBg(null); };
  function bgForValue(v) { setBg(valueOf(v)); }
  VALUES.forEach((v) => { const i = new Image(); i.src = v.mascot; }); // 預先載入

  // ---------- 音效開關 ----------
  function renderSoundBtn() {
    const b = $("#btnSound");
    b.textContent = Sound.isOn() ? "🔊 音效開" : "🔇 開啟音效";
    b.classList.toggle("on", Sound.isOn());
  }
  $("#btnSound").addEventListener("click", () => {
    Sound.enable(!Sound.isOn());
    renderSoundBtn();
    if (Sound.isOn()) musicFor(screen, true);
  });
  // 作答音樂：暖身 = 威廉泰爾（一般版）、正式題 = 威廉泰爾（緊張快速版）、翻身賽 = 命運（緊張快速版）
  const thinkFor = (q) => (q.bx ? "fatefast" : "tell");
  let thinkLoop = "tell"; // 這題的作答音樂
  let finAnim = false; // 頒獎台正在依序揭曉：先安靜，留給鼓聲
  // 等待音樂：加入畫面正常音量；公布答案後、頒獎後小聲一點，不干擾主持人講話
  const waitMusic = () => { Sound.setTense(0); Sound.startLoop("lobby", { vol: 0.6, fadeIn: 0.8 }); };
  function musicFor(s, toggled) {
    if (s === "sLobby") { Sound.setTense(0); Sound.startLoop("lobby"); }
    else if (s === "sQuestion" && !$("#ready").classList.contains("hidden")) Sound.stopLoop(1);
    else if (s === "sQuestion") Sound.startLoop(thinkLoop);
    else if (s === "sReveal" && toggled) waitMusic();
    else if (s === "sBday") { Sound.setTense(0); Sound.startLoop(BDAY_MUSIC, { fadeIn: 0.8 }); }
    else if (s === "sPrize") { if (!Sound.isLooping()) waitMusic(); } // 公布獎項：音樂照原本的繼續播
    else if (["sFinal", "sWinners", "sLucky", "sSurvey", "sPart"].includes(s) && !finAnim) { if (!Sound.isLooping()) waitMusic(); }
    else Sound.stopLoop();
  }
  function go(s) {
    if (s !== "sBday") clearInterval(bdTimer);
    if (s !== "sPrize") { przTimers.forEach(clearTimeout); przTimers = []; }
    if (s !== "sReveal" && typeof rvTimers !== "undefined") { rvTimers.forEach(clearTimeout); rvTimers = []; $("#kingBanner").classList.add("hidden"); }
    screen = s; show(s); musicFor(s);
  }

  // ---------- 顯示文字 ----------
  // 每一欄：中文 + 英文（英文給手機切到 English 的同仁看；頒獎台只在大螢幕，沒有英文欄）
  const txKeys = () => TX_FIELDS.flatMap((f) => (f.defEn ? [f.k, f.k + "En"] : [f.k]));
  function txForm(box, prefix) {
    box.innerHTML = "";
    TX_FIELDS.forEach((f) => box.append(el("div", {},
      el("label", { for: prefix + f.k, text: f.label }),
      el("input", { class: "field", id: prefix + f.k, maxlength: f.max, placeholder: "預設：" + f.def }),
      f.defEn ? el("input", { class: "field en", id: prefix + f.k + "En", maxlength: Math.round(f.max * 1.5), placeholder: "English (default: " + f.defEn + ")" }) : null)));
  }
  function txRead(prefix) {
    const tx = {};
    txKeys().forEach((k) => { const v = $("#" + prefix + k).value.trim(); if (v) tx[k] = v; });
    return tx;
  }
  // 大螢幕英文字幕開關（記在這台電腦）
  let showEn = (() => { try { return localStorage.getItem("qp_en") !== "0"; } catch { return true; } })();
  function renderEnBtn() {
    $("#host").classList.toggle("no-en", !showEn);
    $("#btnEn").textContent = showEn ? "EN 字幕：開" : "EN 字幕：關";
    $("#btnEn").classList.toggle("on", showEn);
  }
  $("#btnEn").addEventListener("click", () => {
    showEn = !showEn;
    try { localStorage.setItem("qp_en", showEn ? "1" : "0"); } catch {}
    renderEnBtn();
  });
  renderEnBtn();
  const enSub = (text, cls = "en-sub") => (text ? el("span", { class: cls, text }) : null);
  function applyTx() {
    const tx = (game && game.tx) || {};
    $("#topTitle").textContent = txt(tx, "title");
    $("#podiumTitle").textContent = txt(tx, "podium");
    document.title = txt(tx, "title") + "・主持人";
  }
  txForm($("#txSetup"), "ts_");
  txForm($("#txEdit"), "te_");
  $("#btnTexts").addEventListener("click", () => {
    const tx = game.tx || {};
    txKeys().forEach((k) => ($("#te_" + k).value = tx[k] || ""));
    $("#txNote").value = game.note || "";
    $("#txModal").classList.remove("hidden");
  });
  $("#txCancel").addEventListener("click", () => $("#txModal").classList.add("hidden"));
  // 計分／獎項設定（等待加入時）
  $("#btnSet").addEventListener("click", () => {
    const s = game.set || {};
    $("#s_sw").value = String(s.sw ?? 25);
    $("#s_streak").checked = s.streak !== false;
    $("#s_pz").value = s.pz ?? 20;
    $("#s_ld").value = s.ld ?? 5;
    $("#setModal").classList.remove("hidden");
  });
  $("#setCancel").addEventListener("click", () => $("#setModal").classList.add("hidden"));
  $("#setSave").addEventListener("click", () => {
    const msg = { t: "set", sw: Number($("#s_sw").value), streak: $("#s_streak").checked, pz: Number($("#s_pz").value) || 20, ld: Math.max(0, Number($("#s_ld").value) || 0) };
    if (!conn.send(msg)) { toast("連線中斷，請稍候再試"); return; }
    $("#setModal").classList.add("hidden");
    toast("計分／獎項設定已更新");
  });
  $("#txSave").addEventListener("click", () => {
    if (!conn.send({ t: "tx", tx: txRead("te_"), note: $("#txNote").value.trim() })) { toast("連線中斷，請稍候再試"); return; }
    $("#txModal").classList.add("hidden");
    toast("顯示文字已更新，同仁手機也會同步");
  });

  // ---------- 建立遊戲 ----------
  try { $("#pw").value = sessionStorage.getItem("qp_pw") || ""; } catch {}
  // 密碼：去掉前後空白、全形英數字轉半形（中文輸入法打出來的也能用）
  const cleanPw = (s) => String(s || "").normalize("NFKC").trim();
  $("#pw").addEventListener("change", () => ($("#pw").value = cleanPw($("#pw").value)));
  $("#pwEye").addEventListener("click", () => {
    const f = $("#pw"), show = f.type === "password";
    f.type = show ? "text" : "password";
    $("#pwEye").textContent = show ? "🙈 隱藏" : "👁 顯示";
  });
  const defSec = () => Number($("#defSec").value) || 20;

  function setQuestions(res) {
    $("#qErr").textContent = res.errors.slice(0, 5).join("；") + (res.errors.length > 5 ? `…（共 ${res.errors.length} 個問題）` : "");
    questions = res.errors.length ? null : res.questions;
    const box = $("#qList");
    box.innerHTML = "";
    if (res.questions.length) {
      const t = el("table", {}, el("tr", {}, ...["#", "核心價值", "題目", "選項", "秒", "倍數"].map((h) => el("th", { text: h }))));
      let noEn = 0;
      const nw = res.questions.filter((q) => q.w).length, nb = res.questions.filter((q) => q.bx).length;
      res.questions.forEach((q, i) => {
        const opts = el("td");
        q.o.forEach((o, j) => {
          const oe = q.oe && q.oe[j], ok = isRight(q, j);
          opts.append(el("span", { class: ok ? "ans" : "", text: `${optLabel(j, q.o.length)}. ${o}${oe ? " / " + oe : ""}${ok ? " ✔" : ""}　` }));
        });
        if (!q.qe) noEn++;
        const v = valueOf(q.v);
        const kind = [q.bx ? "🔥 加碼題（由主持人決定要不要開）" : "", q.req ? "📌 必出" : "", Array.isArray(q.a) ? "☑ 複選" : "", q.oi ? "🖼 選項圖" : q.im ? `🖼 ${valueOf(q.im.v).animal}${IMG_LABEL[q.im.s]}` : ""].filter(Boolean).join("　");
        t.append(el("tr", {}, el("td", { text: q.w ? "暖" + (i + 1) : q.bx ? "🔥" : i + 1 - nw }), el("td", {}, v ? mascotImg(v, "mini") : null, v ? " " + v.name : "—"),
          el("td", {}, kind ? el("div", { style: "font-weight:800;color:var(--navy)", text: kind }) : null, q.q,
            q.qe ? el("div", { class: "muted", style: "font-size:.85em", text: "EN: " + q.qe }) : el("div", { class: "err", style: "font-size:.85em", text: "（沒有英文，英文手機會顯示中文）" }),
            q.ex ? el("div", { style: "font-size:.85em;color:#8A5A00", text: "💡 " + q.ex }) : null), opts,
          el("td", { text: q.sec }), el("td", { class: q.m > 1 ? "x2" : "", text: q.w ? "暖身・不計分" : "×" + q.m })));
      });
      const real = res.questions.length - nw - nb;
      const head = (nw ? `🤸 暖身題 ${nw} 題（不計分）＋ ` : "") + `正式題 ${real} 題` + (nb ? ` ＋ 🔥 加碼題 ${nb} 題` : "") + "　" + (noEn ? `⚠ 有 ${noEn} 題沒有英文翻譯` : "✔ 每一題都有英文翻譯");
      box.append(el("div", { class: "muted", style: "font-weight:800;margin-bottom:6px", text: head }), t);
      $("#pick").max = Math.max(1, real - 1);
      $("#pick").placeholder = `全部（${real} 題）`;
    }
    box.classList.toggle("hidden", !res.questions.length);
    $("#btnPreview").disabled = !questions;
    renderCreateBtn();
  }
  // 隨機抽題的題數（空白或超過題庫 = 全部）
  function pickCount() {
    const n = Math.round(Number($("#pick").value) || 0);
    const real = questions ? questions.filter((q) => !q.w && !q.bx).length : 0;
    return n > 0 && n < real ? n : 0;
  }
  function renderCreateBtn() {
    $("#btnCreate").disabled = !questions;
    if (!questions) { $("#btnCreate").textContent = "建立遊戲"; return; }
    const nw = questions.filter((q) => q.w).length, nb = questions.filter((q) => q.bx).length, real = questions.length - nw - nb, k = pickCount();
    const must = questions.filter((q) => q.req).length;
    $("#btnCreate").textContent = `建立遊戲（${nw ? `暖身 ${nw} ＋ ` : ""}${k ? `從 ${real} 題抽 ${Math.max(k, must)} 題${must ? `，含必出 ${must} 題` : ""}` : `${real} 題`}${nb ? ` ＋ 加碼 ${nb}` : ""}）`;
    $("#pickWarn").textContent = k && must > k ? `⚠ 必出的題目有 ${must} 題，比抽題數 ${k} 多，會出全部 ${must} 題必出題` : k && must ? `📌 必出 ${must} 題一定會出，其餘 ${k - must} 題從另外 ${real - must} 題隨機抽` : "";
  }
  $("#pick").addEventListener("input", renderCreateBtn);

  $("#file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    setQuestions(parseQuestionFile(f.name, await f.arrayBuffer(), defSec()));
  });
  $("#btnSample").addEventListener("click", async () => {
    const r = await fetch("samples/sample.json");
    setQuestions(parseQuestionFile("sample.json", await r.arrayBuffer(), defSec()));
  });

  $("#btnCreate").addEventListener("click", async () => {
    const pw = cleanPw($("#pw").value);
    if (!pw) { $("#createErr").textContent = "請輸入主持人密碼"; return; }
    const mode = document.querySelector("input[name=mode]:checked").value;
    $("#btnCreate").disabled = true;
    $("#createErr").textContent = "";
    try {
      const r = await fetch(API + "/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + pw },
        body: JSON.stringify({ mode, streak: $("#streak").checked, questions, note: $("#note").value.trim(), pz: Number($("#pz").value) || 20,
          ld: Math.max(0, Number($("#ld").value) || 0), sw: Number($("#sw").value), pick: pickCount(), tx: txRead("ts_") }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "建立失敗（" + r.status + "）");
      try { sessionStorage.setItem("qp_pw", pw); } catch {}
      game = { pin: data.pin, hostKey: data.hostKey, mode, note: $("#note").value.trim(), tx: txRead("ts_") };
      store(HOST_KEY, game);
      startHost();
    } catch (err) {
      $("#createErr").textContent = err.message === "Failed to fetch" ? "連不上後端，請確認網路或後端網址設定" : err.message;
    } finally {
      $("#btnCreate").disabled = !questions;
    }
  });

  const saved = store(HOST_KEY);
  if (saved && saved.pin) {
    $("#resumePin").textContent = saved.pin;
    $("#resumeBox").classList.remove("hidden");
  }
  $("#btnResume").addEventListener("click", () => { game = saved; startHost(); });

  // 用 PIN + 密碼接手（換電腦、活動當天）
  const hostPw = () => cleanPw($("#pw").value || (() => { try { return sessionStorage.getItem("qp_pw"); } catch { return ""; } })() || prompt("請輸入主持人密碼") || "");
  async function api(path, body) {
    const r = await fetch(API + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + hostPw() },
      body: JSON.stringify(body || {}),
    }).catch(() => null);
    if (!r) throw new Error("連不上後端，請確認網路");
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "失敗（" + r.status + "）");
    return data;
  }
  $("#btnTake").addEventListener("click", async () => {
    const pin = $("#takePin").value.replace(/\D/g, "");
    $("#takeErr").textContent = "";
    if (pin.length !== 6) { $("#takeErr").textContent = "PIN 是 6 位數字"; return; }
    if (!$("#pw").value) { $("#takeErr").textContent = "請先在上面輸入主持人密碼"; return; }
    try {
      const d = await api(`/api/games/${pin}/resume`);
      try { sessionStorage.setItem("qp_pw", cleanPw($("#pw").value)); } catch {}
      game = { pin: d.pin, hostKey: d.hostKey, mode: d.mode };
      store(HOST_KEY, game);
      startHost();
    } catch (e) { $("#takeErr").textContent = e.message; }
  });
  $("#btnForget").addEventListener("click", () => { store(HOST_KEY, null); $("#resumeBox").classList.add("hidden"); });

  // ---------- 連線 ----------
  function startHost() {
    $("#host").classList.remove("setup-mode");
    $("#btnPlayers").classList.remove("hidden");
    $("#btnExport").classList.remove("hidden");
    $("#btnEnd").classList.remove("hidden");
    renderLobbyInfo();
    renderValues();
    cycleBg(true);
    go("sLobby");
    conn = new Conn(game.pin, "host", {
      open: () => conn.send({ t: "host", key: game.hostKey }),
      status: (ok) => $("#connState").classList.toggle("hidden", ok),
      msg: onMsg,
    });
    conn.open();
  }

  let joinSoundAt = 0;
  function onMsg(m) {
    switch (m.t) {
      case "st":
        game.mode = m.mode;
        game.note = m.note;
        game.tx = m.tx || {};
        applyTx();
        setOnline(m.on);
        $("#btnEnd").classList.toggle("hidden", m.ph === "end" || m.ph === "lobby");
        game.set = m.set || {};
        lucky = m.lucky;
        partShown = !!m.pt;
        if (m.qs) $("#prepMsg").textContent = `目前題目：${countText(m.qs, m.nw)}${m.nb ? " ★" + m.nb : ""}｜速度影響 ${game.set.sw}%｜得獎前 ${game.set.pz} 名｜加碼獎 ${game.set.ld} 位`;
        players.clear();
        m.players.forEach((p) => players.set(p.id, p.n));
        nx = m.nx;
        renderPlayers();
        renderLobbyInfo();
        renderMult();
        if (m.ph === "question") showQuestion(m.q, m.ac);
        else if (m.ph === "reveal") showReveal(m.rv, true);
        else if (m.ph === "end") showFinal(m.fin, false);
        else { cycleBg(true); go("sLobby"); }
        break;
      case "pj":
        players.set(m.p.id, m.p.n);
        renderPlayers(m.p);
        if (performance.now() - joinSoundAt > 150) { joinSoundAt = performance.now(); Sound.play("join"); }
        break;
      case "pl": players.delete(m.id); renderPlayers(); break;
      case "on": setOnline(m.n); break;
      case "q": showQuestion(m.q, m.ac); break;
      case "ac": $("#aCount").textContent = m.n; break;
      case "rv": showReveal(m.rv); break;
      case "nx":
        nx = m.nx;
        renderMult();
        if (nx && nx.m > 1) { Sound.play("multiplier"); Confetti.burst({ count: 60, y: 0.8 }); }
        break;
      case "fin": showFinal(m.fin, true); break;
      case "tx":
        game.tx = m.tx || {}; game.note = m.note || "";
        store(HOST_KEY, game);
        applyTx(); renderLobbyInfo();
        break;
      case "export": downloadCsv(m.pin, m.rows); break;
      case "lucky": lucky = m.lucky; showLucky(m.anim, m.pool); break;
      case "sv": showSurvey(); break;
      case "part": partShown = true; renderPartBtns(); showPart(m.n, m.anim); break;
      case "err":
        toast(m.msg, 5000);
        if (m.code === "auth" || m.code === "nopin" || m.code === "ended") {
          store(HOST_KEY, null);
          setTimeout(() => location.reload(), 2500);
        }
        break;
    }
  }

  // ---------- 等待加入 ----------
  const unit = () => (game.mode === "team" ? "桌" : "人");

  function playerUrl() {
    const url = new URL("index.html", location.href);
    url.search = "?pin=" + game.pin + (game.mode === "team" ? "&mode=team" : "");
    return url;
  }
  function setOnline(n) { $("#pOnline").textContent = n == null ? "" : `（在線 ${n}）`; }

  // ---------- 事前作業：QR 海報、邀請文字、更換題目、重置 ----------
  const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  async function makePoster() {
    if (!window.QRCode) { toast("QR code 元件載入失敗，請重新整理"); return; }
    const prz = prizeRows(), PY = 1395, PH = 92 + prz.length * 58 + 18; // 獎項卡（不含參加獎：最後才公布）
    const W = 1080, H = PY + PH + 220, url = playerUrl();
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    const grad = g.createLinearGradient(0, 0, W, H); grad.addColorStop(0, "#283A5A"); grad.addColorStop(0.6, "#3B2C6B"); grad.addColorStop(1, "#8A1630");
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = "#E60A14"; g.fillRect(0, 0, W, 22); g.fillStyle = "#FFC233"; g.fillRect(W * 0.3, 0, W * 0.04, 22);
    const font = (s, w = 900) => `${w} ${s}px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif`;
    g.textAlign = "center"; g.fillStyle = "#fff";
    const title = txt(game.tx, "title");
    g.font = font(title.length > 9 ? Math.max(56, Math.floor(940 / title.length)) : 104); g.fillText(title, W / 2, 170);
    if (game.note) { g.font = font(48, 800); g.fillStyle = "#FFC233"; g.fillText(game.note, W / 2, 250); }
    // QR 白卡
    g.fillStyle = "#fff"; roundRect(g, 170, 300, 740, 900, 40); g.fill();
    const tmp = document.createElement("div");
    new QRCode(tmp, { text: url.href, width: 600, height: 600, colorDark: "#15213A", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.M });
    const qc = tmp.querySelector("canvas");
    g.drawImage(qc, 240, 360, 600, 600);
    g.fillStyle = "#5B6478"; g.font = font(40, 800); g.fillText("遊戲 PIN", W / 2, 1035);
    g.fillStyle = "#E60A14"; g.font = font(130); g.fillText(game.pin, W / 2, 1160);
    g.fillStyle = "#fff"; g.font = font(44, 800);
    g.fillText("📱 掃描 → 輸入【工號＋名稱】→ 等待開始", W / 2, 1268);
    g.fillStyle = "rgba(255,255,255,.92)";
    const enLine = "Scan → enter [Employee ID + name] → wait to start  (English: auto / 🌐 button)";
    let fs = 32; g.font = font(fs, 700); while (g.measureText(enLine).width > W - 80 && fs > 20) { fs--; g.font = font(fs, 700); } // 太長就縮小字，不要被切掉
    g.fillText(enLine, W / 2, 1316);
    g.font = font(28, 600); g.fillStyle = "rgba(255,255,255,.75)";
    g.fillText(url.host + url.pathname.replace(/index\.html$/, ""), W / 2, 1358);
    // 獎項卡
    g.fillStyle = "#fff"; roundRect(g, 110, PY, 860, PH, 36); g.fill();
    g.textAlign = "center"; g.fillStyle = "#C0392B"; g.font = font(50); g.fillText("🏆 獎項（禮券）", W / 2, PY + 64);
    g.fillStyle = "#8A94A8"; g.font = font(26, 700); g.fillText("Prizes (gift vouchers)", W / 2, PY + 96);
    const pz = (game.set && game.set.pz) || PRIZES.restTo;
    prz.forEach((r, i) => {
      const y = PY + 150 + i * 58, en = i < PRIZES.top.length ? `#${i + 1}` : r.label.includes("加碼") ? "Lucky draw" : `#${PRIZES.top.length + 1}–${pz}`;
      if (r.big) { g.fillStyle = "#FFF4D6"; roundRect(g, 140, y - 42, 800, 56, 16); g.fill(); }
      g.textAlign = "left"; g.fillStyle = r.big ? "#C0392B" : "#15213A"; g.font = font(r.big ? 42 : 38);
      g.fillText(r.label.trim(), 170, y); const lw = g.measureText(r.label.trim()).width;
      g.fillStyle = "#8A94A8"; g.font = font(24, 700); g.fillText(en, 170 + lw + 14, y);
      g.textAlign = "right"; g.fillStyle = r.big ? "#C0392B" : "#283A5A"; g.font = font(r.big ? 44 : 40);
      g.fillText(`${r.each ? "各 " : ""}${money(r.amt)} 元`, 910, y);
    });
    g.textAlign = "center";
    // 四個核心價值角色（牌子上已有名稱）
    const imgs = await Promise.all(VALUES.map((v) => loadImg(v.mascot)));
    VALUES.forEach((v, i) => {
      const cx = 165 + i * 250, sz = 180;
      if (imgs[i]) g.drawImage(imgs[i], cx - sz / 2, PY + PH + 20, sz, sz);
    });
    const a = document.createElement("a");
    a.download = `${title.replace(/[\\/:*?"<>|\s]/g, "")}_PIN${game.pin}.png`;
    a.href = c.toDataURL("image/png");
    a.click();
    toast("QR 海報已下載，可以貼到 LINE、Email 或印出來");
  }
  function inviteText() {
    const url = playerUrl().href;
    return `【${txt(game.tx, "title")}】${game.note ? game.note : ""}\n用手機打開連結就能加入（可以先加入，活動當天再打開同一個連結就會自動回到遊戲）：\n${url}\n遊戲 PIN：${game.pin}\n暱稱請用【工號＋喜歡的名稱】（例：A1234 小美），得獎時才找得到你 🎁\n\n` +
      `[${txt(game.tx, "title", "en")}] Open the link on your phone to join (you can join early; on the event day, open the same link and you'll be back in the game). The page switches to English automatically, or tap 🌐 English.\n${url}\nGame PIN: ${game.pin}\nNickname: your Employee ID + a name (e.g. A1234 Anna), so we can find you if you win 🎁`;
  }
  $("#btnPoster").addEventListener("click", () => makePoster().catch((e) => toast("海報產生失敗：" + e.message)));
  $("#btnInvite").addEventListener("click", async () => {
    const t = inviteText();
    try { await navigator.clipboard.writeText(t); }
    catch { const ta = el("textarea"); ta.value = t; document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    toast("邀請文字已複製，可以直接貼到 LINE 或 Email");
  });
  $("#reFile").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    const res = parseQuestionFile(f.name, await f.arrayBuffer(), defSec());
    if (res.errors.length) { $("#prepMsg").textContent = "⚠ " + res.errors.slice(0, 3).join("；"); return; }
    if (!confirm(`要把題目換成「${f.name}」（${res.questions.length} 題）嗎？PIN 和 QR code 不變。`)) return;
    try {
      const d = await api(`/api/games/${game.pin}/questions`, { questions: res.questions });
      $("#prepMsg").textContent = `✔ 題目已更新：${countText(d.n, d.nw)}${d.nb ? " ★" + d.nb : ""}`;
      toast("題目已更新");
    } catch (err) { $("#prepMsg").textContent = "⚠ " + err.message; }
  });
  const doReset = () => {
    if (confirm("重置會清空所有已加入的同仁和分數，回到等待加入。\nPIN、QR code 和題目都不變，同仁用同一個連結重新加入即可。\n\n確定要重置嗎？")) conn.send({ t: "reset" });
  };
  $("#btnReset").addEventListener("click", doReset);
  $("#btnReset2").addEventListener("click", doReset);

  const countText = (n, nw) => (nw ? `暖身 ${nw} 題 ＋ 正式 ${n - nw} 題` : `${n} 題`);
  function renderLobbyInfo() {
    const url = playerUrl();
    $("#pinBig").textContent = game.pin;
    $("#lobbyNote").textContent = game.note || "";
    $("#joinUrl").textContent = url.host + url.pathname.replace(/index\.html$/, "");
    const qr = $("#qr");
    qr.innerHTML = "";
    if (window.QRCode) new QRCode(qr, { text: url.href, width: 260, height: 260, colorDark: "#15213A", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.M });
    else qr.textContent = "（QR code 載入失敗，請用上面的網址）";
    renderPrizeBox($("#lobbyPrizes"));
    renderPrizeBox($("#bdPrizes"));
    // 慶生頁旁邊也放一份，同仁可以邊看壽星邊掃描加入
    $("#bdPin").textContent = game.pin;
    const bq = $("#bdQr");
    bq.innerHTML = "";
    if (window.QRCode) new QRCode(bq, { text: url.href, width: 230, height: 230, colorDark: "#15213A", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.M });
    else bq.textContent = url.host + url.pathname;
  }
  function renderValues() {
    const box = $("#values");
    box.innerHTML = "";
    VALUES.forEach((v) => {
      const pic = el("div", { class: "pic" }, mascotImg(v));
      pic.style.background = `radial-gradient(circle at 50% 70%, #fff 0, ${v.color}55 70%), ${v.color}33`;
      box.append(el("div", { class: "vcard" }, pic, el("div", { class: "nm" }, el("b", {}, v.name, enSub(v.en, "en-in")), el("span", {}, v.animal, enSub(v.animalEn, "en-in")))));
    });
  }

  let chipTimer = null;
  function renderPlayers(added) {
    $("#pCount").textContent = players.size;
    $("#pUnit").textContent = unit() + "已加入";
    $("#dCount").textContent = players.size;
    $("#btnStart").disabled = players.size === 0;
    $("#bdStart").disabled = players.size === 0;
    $("#przStart").disabled = players.size === 0;
    $("#bdCount").textContent = `${players.size} ${unit()}已加入`;
    if (added && chipTimer) return;
    clearTimeout(chipTimer);
    chipTimer = setTimeout(() => {
      chipTimer = null;
      const box = $("#chips");
      box.innerHTML = "";
      const names = [...players.entries()].reverse().slice(0, 200);
      for (const [id, n] of names) box.append(el("button", { class: "chip", text: n, title: "點一下移出", onclick: () => kick(id, n) }));
      if (players.size > 200) box.append(el("span", { style: "opacity:.8", text: `…還有 ${players.size - 200} ${unit()}` }));
      renderDrawer();
    }, 300);
  }
  function kick(id, name) {
    if (confirm(`要把「${name}」移出遊戲嗎？`)) conn.send({ t: "kick", id });
  }

  // ---------- 翻身賽（加碼題）：正式題出完後，主持人看氣氛決定要不要開 ----------
  let bonusPending = false;
  function renderBonus(rv) {
    const box = $("#bonusBox");
    box.innerHTML = "";
    bonusPending = !!(rv.last && rv.nb);
    box.classList.toggle("hidden", !bonusPending);
    if (!bonusPending) return;
    let mult = rv.nbm || 1;
    const btns = [1, 2, 3].map((k) => el("button", { class: "mb" + (k === mult ? " on" : ""), type: "button", text: "×" + k, onclick: () => {
      mult = k; btns.forEach((b, i) => b.classList.toggle("on", i + 1 === k)); } }));
    box.append(el("span", { class: "lab", text: rv.bx ? "🔥 還要再拚一題嗎？" : "🔥 要不要來一場最後翻身賽？" }), ...btns,
      el("button", { class: "btn bonus-go", type: "button", id: "btnBonus", text: rv.bx ? "再拚一題！🔥" : "開始翻身賽！🔥", onclick: () => {
        if (!conn.send({ t: "bonus", m: mult })) toast("連線中斷，請稍候再試"); } }));
  }

  // ---------- 下一題倍數（可手動或隨機） ----------
  let rolling = false;
  function renderMult() {
    document.querySelectorAll("[data-mult]").forEach((box) => {
      box.innerHTML = "";
      box.classList.toggle("hidden", !nx);
      if (!nx) return;
      const v = valueOf(nx.v);
      box.append(el("span", { class: "lab", text: `下一題（${qLabel(nx, "zh", false)}）` }));
      if (nx.w) {
        // 暖身題：不計分，不能調倍數
        box.append(el("div", { class: "preview" }, el("span", { class: "mbanner warm", style: "font-size:1.3rem;padding:8px 22px", text: "🤸 暖身題・不計分" })));
        return;
      }
      if (nx.nw && nx.i === nx.nw) box.append(el("span", { class: "mbanner", style: "font-size:1.1rem;padding:6px 16px", text: "🚀 暖身結束，正式開始！" }));
      if (v) box.append(el("span", { class: "vchip", style: `background:${v.color}` }, el("span", { class: "ico" }, mascotImg(v)), v.name));
      [1, 2, 3].forEach((k) => box.append(el("button", { class: "mb" + (nx.m === k ? " on" : ""), text: "×" + k, onclick: () => !rolling && conn.send({ t: "mult", m: k }) })));
      box.append(el("button", { class: "mb dice", text: "🎲 隨機", onclick: () => rollMult(box) }));
      const pv = el("div", { class: "preview" });
      if (nx.m > 1) pv.append(el("span", { class: "mbanner", style: "font-size:1.5rem;padding:8px 22px", text: `⚡ ${nx.m === 2 ? "雙倍" : "三倍"}分數！` }));
      else pv.append(el("span", { style: "opacity:.8;font-weight:700", text: "一般分數" }));
      box.append(pv);
    });
  }
  function rollMult(box) {
    if (rolling || !nx) return;
    rolling = true;
    const pv = box.querySelector(".preview");
    pv.innerHTML = "";
    const r = el("span", { class: "roll" });
    pv.append(r);
    // 機率：×1 30%、×2 45%、×3 25%
    const x = Math.random();
    const result = x < 0.3 ? 1 : x < 0.75 ? 2 : 3;
    let n = 0, delay = 50;
    const spin = () => {
      r.textContent = "×" + ((n++ % 3) + 1);
      Sound.play("roll");
      delay *= 1.12;
      if (delay < 380) setTimeout(spin, delay);
      else { r.textContent = "×" + result; rolling = false; conn.send({ t: "mult", m: result, fx: true }); }
    };
    spin();
  }

  // ---------- 題目 ----------
  let qTimer = null, readyTimer = null;
  // reveal = 公布答案畫面（圖片題這時才顯示核心價值）
  function tagsFor(q, reveal) {
    const span = el("span", { style: "display:inline-flex;gap:10px;align-items:center;flex-wrap:wrap" });
    const v = !reveal && hideValue(q) ? null : valueOf(q.v);
    if (q.mu) span.append(el("span", { class: "mtag" }, "☑ 複選", enSub("Select all", "en-in")));
    if (hideValue(q)) span.append(el("span", { class: "mtag" }, "🖼 圖片題", enSub("Picture", "en-in")));
    if (v) span.append(el("span", { class: "vchip", style: `background:${v.color}` }, el("span", { class: "ico" }, mascotImg(v)), v.name, enSub(v.en, "en-in")));
    if (q.w) span.append(el("span", { class: "mchip warm" }, "🤸 暖身・不計分", enSub("Practice", "en-in")));
    else if (q.m > 1) span.append(el("span", { class: "mchip", text: `⚡ ×${q.m} 分數` }));
    return span;
  }
  function renderOpts(box, q) {
    box.innerHTML = "";
    q.o.forEach((text, i) => {
      const oe = q.oe && q.oe[i];
      const d = el("div", { class: "opt " + optClass(i, q.o.length) }, el("span", { class: "letter", text: optLabel(i, q.o.length) }),
        q.oi ? mascotPic(q.oi[i], "head") : null,
        el("span", { class: "otext" }, text, oe && oe !== text ? enSub(oe) : null));
      box.append(d);
    });
  }
  // 題目區：圖片（作答時剪影／局部；公布時換成原圖）+ 題目文字 + 英文
  function renderTitle(box, q, reveal) {
    box.innerHTML = "";
    box.classList.toggle("hasimg", !!q.im);
    if (q.im) box.append(mascotPic(q.im.v, reveal ? "full" : q.im.s, "qimg"));
    box.append(el("div", {}, q.q, enSub(q.qe)));
  }

  function showQuestion(q, ac) {
    clearInterval(qTimer); clearInterval(readyTimer);
    thinkLoop = thinkFor(q);
    Sound.setTense(q.w ? 0 : 2);
    // 圖片題：背景不放角色（牌子上的字會洩漏答案）
    if (hideValue(q)) setBg("plain"); else bgForValue(q.v);
    $("#qNo").textContent = qLabel(q, "zh");
    const tags = $("#qTags"); tags.innerHTML = ""; tags.append(tagsFor(q));
    renderTitle($("#qTitle"), q, false);
    $("#aCount").textContent = ac || 0;
    $("#qOpts").innerHTML = "";
    const t0 = performance.now();
    if (q.lead > 300) {
      showReady(q, t0);
      go("sQuestion");
    } else {
      $("#ready").classList.add("hidden");
      go("sQuestion");
      startQuestionClock(q, t0);
    }
  }

  function showReady(q, t0) {
    const v = hideValue(q) ? null : valueOf(q.v);
    $("#rdNo").textContent = qLabel(q, "zh", false);
    const vb = $("#rdValue"); vb.innerHTML = "";
    if (v) {
      const pic = el("div", { class: "pic" }); pic.style.backgroundImage = `url("${v.mascot}")`;
      vb.append(pic, el("span", {}, v.name, enSub(v.en, "en-in")));
    } else if (hideValue(q)) vb.append(el("span", {}, "🖼 圖片題", enSub("Picture question", "en-in")));
    if (q.bx) vb.prepend(el("div", { class: "bonus-title" }, "🔥 最後翻身賽！🔥", enSub("Final chance to come back!")));
    if (q.mu) vb.append(el("span", { class: "mtag", style: "font-size:1.6rem" }, "☑ 複選題", enSub("Select all that apply", "en-in")));
    const mb = $("#rdMult"); mb.innerHTML = "";
    if (q.w) mb.append(el("span", { class: "mbanner warm" }, "🤸 暖身題・不計分", enSub("Practice – no points", "en-in")));
    else if (q.nw && q.i === q.nw) mb.append(el("div", { class: "mbanner", style: "margin-bottom:10px" }, "🚀 暖身結束，正式開始！", enSub("Warm-up over – now it counts!", "en-in")));
    if (!q.w && q.m > 1) mb.append(el("span", { class: "mbanner", text: `⚡ ×${q.m} ${q.m === 2 ? "雙倍" : "三倍"}分數 ⚡` }));
    $("#ready").classList.remove("hidden");
    ["#rdNo", "#rdValue", "#rdMult"].forEach((s) => { const e = $(s); e.classList.remove("pop"); void e.offsetWidth; e.classList.add("pop"); });
    Sound.stopLoop(1);
    Sound.play(q.bx ? "powerup" : q.m > 1 ? "multiplier" : "whoosh");
    let last = null;
    const tick = () => {
      const left = q.lead - (performance.now() - t0);
      const s = Math.ceil(left / 1000);
      if (s !== last && s > 0) {
        last = s;
        const n = $("#rdNum"); n.textContent = s; n.classList.remove("pop"); void n.offsetWidth; n.classList.add("pop");
        Sound.play("count");
      }
      if (left <= 0) {
        clearInterval(readyTimer);
        $("#ready").classList.add("hidden");
        Sound.play("go");
        musicFor(screen);
        startQuestionClock(q, t0);
      }
    };
    tick();
    readyTimer = setInterval(tick, 100);
  }

  function startQuestionClock(q, t0) {
    renderOpts($("#qOpts"), q);
    const endAt = t0 + q.rem, total = q.sec * 1000;
    const ring = $("#ring"), arc = $("#ringArc");
    let last = null;
    // 音樂速度：正式題和翻身賽一開始就比較快，剩一半時間再加速；最後 5 秒一秒比一秒快
    const base = q.w ? 1 : 1.2, hot = !q.w;
    let hurried = false;
    Sound.setTempo(base);
    const tick = () => {
      const left = Math.max(0, endAt - performance.now());
      const s = Math.ceil(left / 1000);
      arc.style.strokeDashoffset = 402 * (1 - Math.min(1, left / total));
      if (s !== last) {
        last = s;
        $("#clock").textContent = s;
        const urgent = s <= 5 && s > 0;
        ring.classList.toggle("urgent", urgent);
        arc.style.stroke = urgent ? "#E60A14" : "#FFC233";
        const mark = hot ? Math.max(6, Math.ceil(q.sec / 2)) : 5; // 幾秒時響「快沒時間了」
        if (s > 0 && s <= mark && !hurried) { hurried = true; Sound.play("hurry"); }
        if (urgent) { Sound.play("tickUrgent"); Sound.setTempo(base * (1.3 + (5 - s) * 0.08)); }
        else if (s > 0 && s <= mark) Sound.setTempo(base * 1.2);
        if (s === 0) { Sound.stopLoop(); Sound.play("timeUp"); }
      }
      if (left <= 0) clearInterval(qTimer);
    };
    tick();
    qTimer = setInterval(tick, 100);
  }

  // ---------- 公布答案 ----------
  let crowdTimer = null;
  // ---------- 每題排行榜的戲劇效果 ----------
  // A 先顯示上一題的前 5 名 → 分數往上跳、名字滑到新位置（往上綠光、往下紅光、新進榜從下面衝進來）
  // B 第一名換人／奪回／連續稱霸／翻身成功：大橫幅　C 本題最大黑馬
  let rvTimers = [];
  const boardRow = (rank, name, score) => el("li", { "data-n": name }, el("span", { class: "rk", text: rank }), el("span", { class: "nm", text: name }), el("span", { class: "chg" }), el("span", { class: "sc", text: score }));
  function countUp(span, from, to, ms) {
    const t0 = performance.now();
    const tick = (t) => { const k = Math.min(1, (t - t0) / ms); span.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  function animateBoard(rv) {
    const ol = $("#top5"), prev = rv.prev || [];
    ol.innerHTML = ""; ol.classList.toggle("still", !!prev.length);
    if (!prev.length) { renderBoard(ol, rv.top, 0); rvTimers.push(setTimeout(() => { showHot(rv); showKing(rv); }, 1600)); return; } // 第一題：直接出現
    prev.forEach((p, i) => ol.append(boardRow(i + 1, p.n, p.s)));
    rvTimers.push(setTimeout(() => {
      if (screen !== "sReveal") return;
      const old = new Map([...ol.children].map((li) => [li.dataset.n, li.getBoundingClientRect().top]));
      const oldLi = new Map([...ol.children].map((li) => [li.dataset.n, li]));
      const prevScore = new Map(prev.map((p) => [p.n, p.s]));
      ol.innerHTML = "";
      const rows = rv.top.map((p, i) => {
        let li = oldLi.get(p.n), fresh = false;
        if (!li) { li = boardRow(i + 1, p.n, p.s - (p.g || 0)); fresh = true; }
        li.className = "";
        li.querySelector(".rk").textContent = i + 1;
        const chg = li.querySelector(".chg"); chg.innerHTML = "";
        if (fresh) chg.append(el("span", { class: "tag-in", text: "🚀 衝進前 5！" }));
        else if (p.d > 0) chg.append(el("span", { class: "up", text: `▲${p.d}` }));
        else if (p.d < 0) chg.append(el("span", { class: "down", text: `▼${-p.d}` }));
        ol.append(li);
        return { li, p, fresh };
      });
      // FLIP：從舊位置滑到新位置
      rows.forEach(({ li, p, fresh }) => {
        const top = li.getBoundingClientRect().top;
        const dy = fresh ? 160 : (old.get(p.n) ?? top) - top;
        li.style.transition = "none"; li.style.transform = `translateY(${dy}px)`; if (fresh) li.style.opacity = "0";
        requestAnimationFrame(() => requestAnimationFrame(() => {
          li.style.transition = "transform .9s cubic-bezier(.2,.9,.25,1.1), opacity .6s";
          li.style.transform = ""; li.style.opacity = "";
          li.classList.add(fresh || p.d > 0 ? "rise" : p.d < 0 ? "fall" : "stay");
        }));
        const from = prevScore.has(p.n) ? prevScore.get(p.n) : p.s - (p.g || 0);
        if (from !== p.s) countUp(li.querySelector(".sc"), from, p.s, 1000);
      });
      Sound.play("whoosh");
      rvTimers.push(setTimeout(() => { showHot(rv); showKing(rv); }, 1300));
    }, 2200));
  }
  function showHot(rv) {
    const h = $("#hotLine");
    if (!rv.hot) { h.classList.add("hidden"); return; }
    h.textContent = `🚀 本題黑馬：${rv.hot.n} 一口氣往上 ${rv.hot.d} 名！（現在第 ${rv.hot.rk} 名）`;
    h.classList.remove("hidden");
  }
  const KING = {
    new: (n) => ["👑 新王誕生！", `${n} 搶下第一名！`],
    back: (n) => ["🔥 奪回第一名！", `${n} 搶回王座！`],
    streak: (n, c) => ["👑 連續稱霸！", `${n} 連續 ${c} 題第一名！`],
    flip: (n) => ["💥 翻身成功！", `${n} 逆轉登上第一名！`],
  };
  function showKing(rv) {
    if (!rv.lead || screen !== "sReveal" || !KING[rv.lead.k]) return;
    const [a, b] = KING[rv.lead.k](rv.lead.n, rv.lead.c);
    $("#kbTitle").textContent = a; $("#kbSub").textContent = b;
    const kb = $("#kingBanner"); kb.classList.remove("hidden"); kb.classList.remove("show"); void kb.offsetWidth; kb.classList.add("show");
    Sound.play("fanfare"); Confetti.rain(2);
    rvTimers.push(setTimeout(() => kb.classList.add("hidden"), 3200));
  }
  $("#kingBanner").addEventListener("click", () => $("#kingBanner").classList.add("hidden"));

  function showReveal(rv, fromSnap) {
    clearInterval(qTimer); clearInterval(readyTimer);
    $("#ready").classList.add("hidden");
    bgForValue(rv.v);
    nx = rv.nx;
    $("#rNo").textContent = `${qLabel(rv, "zh")}・答案揭曉`;
    const tags = $("#rTags"); tags.innerHTML = ""; tags.append(tagsFor(rv, true));
    renderTitle($("#rTitle"), rv, true);
    const ex = $("#rExplain"); ex.innerHTML = "";
    ex.classList.toggle("hidden", !rv.ex);
    if (rv.ex) ex.append("💡 " + rv.ex, enSub(rv.exe));
    $("#btnNext").textContent = rv.last ? "看最終結果 🏆" : "下一題 ▶";
    const max = Math.max(1, ...rv.cnt);
    const bars = $("#bars");
    bars.innerHTML = "";
    rv.cnt.forEach((c, i) => {
      const fill = el("div", { class: "fill " + optClass(i, rv.o.length) });
      fill.style.height = "0%";
      bars.append(el("div", { class: "bar" }, el("div", { class: "num", text: c }), fill,
        el("div", { class: "lab", text: optLabel(i, rv.o.length) + (isRight(rv, i) ? " ✔" : "") })));
      requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.height = (c / max) * 80 + "%"; }));
    });
    rvTimers.forEach(clearTimeout); rvTimers = [];
    $("#kingBanner").classList.add("hidden"); $("#hotLine").classList.add("hidden");
    if (rv.w) { const ol = $("#top5"); ol.innerHTML = ""; ol.classList.remove("still"); ol.append(el("li", {}, el("span", { class: "nm muted", text: "🤸 暖身題不計分，排行榜從正式題開始" }))); }
    else if (rv.last) {
      // 最後一題（第 10 題、翻身賽）：先不公布名次，等主持人按「看最終結果」；要接翻身賽時可以手動顯示
      const ol = $("#top5"); ol.innerHTML = ""; ol.classList.remove("still");
      ol.append(el("li", { class: "secret" }, el("span", { class: "nm", text: "🤫 名次保密中…按「看最終結果」揭曉！" })));
      ol.append(el("li", { class: "secret-btn" }, el("button", { class: "btn small secondary", type: "button", text: "👀 顯示目前排名", onclick: () => { $("#top5").innerHTML = ""; animateBoard(rv); } })));
    }
    else if (fromSnap) { $("#top5").classList.remove("still"); renderBoard($("#top5"), rv.top, 0); showHot(rv); }
    else animateBoard(rv);
    renderMult();
    renderBonus(rv);
    go("sReveal");
    Sound.play("reveal");
    // 依全場答對率加一個音效：八成以上 → 哈利路亞；一半以上 → 過關音效；兩成以上 → 命運；更少 → 送葬進行曲（複選題看不出答對人數，不播）
    clearTimeout(crowdTimer);
    const answered = rv.cnt.reduce((a, b) => a + b, 0);
    const right = !rv.mu && answered ? rv.cnt[rv.a] / answered : null;
    crowdTimer = setTimeout(() => {
      if (screen !== "sReveal") return;
      Sound.setTense(0);
      if (right === null) return waitMusic();
      if (right >= 0.5 && right < 0.8) { Sound.play("star"); crowdTimer = setTimeout(() => { if (screen === "sReveal") waitMusic(); }, 1300); }
      else Sound.startLoop(right >= 0.8 ? "hallelujah" : right >= 0.2 ? "fate" : "funeral", { then: "lobby", thenVol: 0.6 }); // 播完自動接等待音樂
    }, 1100);
    Confetti.burst({ count: 70, x: 0.3, y: 0.55 });
  }

  function renderBoard(ol, list, offset, pz) {
    ol.innerHTML = "";
    list.forEach((p, i) => {
      const chg = p.d > 0 ? el("span", { class: "up", text: `▲${p.d}` }) : p.d < 0 ? el("span", { class: "down", text: `▼${-p.d}` }) : null;
      const amt = pz ? window.prizeForRank(offset + i + 1, pz) : 0; // 頒獎時標上禮券金額
      ol.append(el("li", {}, el("span", { class: "rk", text: offset + i + 1 }), el("span", { class: "nm", text: p.n }), chg, amt ? el("span", { class: "prz-tag", text: `${money(amt)} 元禮券` }) : null, el("span", { text: p.s })));
    });
    if (!list.length && offset === 0) ol.append(el("li", {}, el("span", { class: "nm muted", text: "還沒有人得分" })));
  }

  // ---------- 頒獎（第 3 → 2 → 1 名依序揭曉） ----------
  let finTimers = [];
  function showFinal(fin, animate) {
    lastFin = fin;
    clearInterval(qTimer); clearInterval(readyTimer);
    finTimers.forEach(clearTimeout); finTimers = [];
    $("#ready").classList.add("hidden");
    cycleBg(true);
    const pod = $("#podium");
    pod.innerHTML = "";
    const steps = {};
    for (const idx of [1, 0, 2]) {
      const p = fin.top[idx];
      if (!p) continue;
      const st = el("div", { class: "step p" + (idx + 1) + (animate ? " hide" : "") },
        idx === 0 ? el("div", { class: "crown", text: "👑" }) : null,
        el("div", { class: "who", text: p.n }), el("div", { class: "pts", text: p.s + " 分" }), el("div", { class: "prz", text: `🎁 ${money(window.prizeForRank(idx + 1, fin.pz))} 元禮券` }),
        el("div", { class: "block", text: idx + 1 }));
      steps[idx] = st;
      pod.append(st);
    }
    $("#rest").innerHTML = "";
    $("#btnEnd").classList.add("hidden");
    const more = (fin.more || []).length;
    $("#btnMore").textContent = `🎁 得獎名單 第 6–${5 + more} 名 ▶`;
    $("#btnMore").classList.toggle("hidden", !more);
    renderLuckyBtns(); renderPartBtns();
    finAnim = animate; go("sFinal"); finAnim = false;
    const showStep = (idx) => { const s = steps[idx]; if (s) { s.classList.remove("hide"); s.classList.add("pop"); } };
    if (!animate) { renderBoard($("#rest"), fin.top.slice(3), 3, fin.pz); Confetti.rain(2); return; }
    let t = 600;
    for (const idx of [2, 1]) {
      if (!steps[idx]) continue;
      finTimers.push(setTimeout(() => Sound.play("drumroll", 1.4), t));
      finTimers.push(setTimeout(() => { showStep(idx); Confetti.burst({ count: 50, x: idx === 2 ? 0.65 : 0.35, y: 0.5 }); }, t + 1400));
      t += 2800;
    }
    finTimers.push(setTimeout(() => Sound.play("drumroll", 2.5), t));
    finTimers.push(setTimeout(() => {
      showStep(0);
      Sound.play("reveal"); Sound.setTense(0); Sound.startLoop("award", { then: "lobby", thenVol: 0.6 }); // 頒獎樂 → 生日快樂歌
      Confetti.rain(5);
      renderBoard($("#rest"), fin.top.slice(3), 3, fin.pz);
    }, t + 2500));
  }

  // ---------- 得獎名單第二頁（第 6 名～得獎名次） ----------
  function showWinners() {
    const fin = lastFin;
    if (!fin) return;
    // 頒獎台動畫還沒跑完就切過來：停止動畫，回去時直接顯示完整頒獎台
    finTimers.forEach(clearTimeout); finTimers = [];
    document.querySelectorAll("#podium .step.hide").forEach((s) => s.classList.remove("hide"));
    renderBoard($("#rest"), fin.top.slice(3), 3, fin.pz);
    const list = fin.more || [];
    const last = 5 + list.length;
    $("#wTitle").textContent = `🎁 得獎名單　第 6–${last} 名｜每人 ${money(PRIZES.rest)} 元禮券`;
    const g = $("#wGrid");
    g.innerHTML = "";
    g.style.gridTemplateRows = `repeat(${Math.max(1, Math.ceil(list.length / 3))}, auto)`;
    list.forEach((p, i) => {
      const row = el("div", { class: "wr" }, el("span", { class: "rk", text: i + 6 }), el("span", { class: "nm", text: p.n }), el("span", { class: "sc", text: p.s }));
      row.style.animationDelay = (i * 0.04) + "s";
      g.append(row);
    });
    go("sWinners");
    Sound.play("reveal");
    Confetti.burst({ count: 90, y: 0.2 });
  }

  // ---------- 加碼獎（看最終結果時後端已自動抽好，這裡只是在大螢幕公布） ----------
  function luckyCount() { return (lastFin && lastFin.ld) ?? 0; }
  function renderLuckyBtns() {
    const n = luckyCount();
    ["#btnLucky", "#btnLucky2"].forEach((s) => {
      $(s).classList.toggle("hidden", !n);
      $(s).textContent = lucky ? "🍀 加碼獎名單" : `🍀 公布加碼獎（${n} 位）`;
    });
  }
  function askLucky() {
    if (lucky) { showLucky(false); return; }
    if (!conn.send({ t: "draw" })) toast("連線中斷，請稍候再試");
  }
  let luckyTimers = [];
  function showLucky(anim, pool) {
    luckyTimers.forEach(clearTimeout); luckyTimers = [];
    finTimers.forEach(clearTimeout); finTimers = [];
    renderLuckyBtns();
    const list = lucky || [];
    const npa = lastFin && lastFin.npa;
    $("#lkTitle").textContent = `🍀 加碼獎（${list.length} 位）｜每人 ${money(PRIZES.lucky)} 元禮券`;
    $("#lkNote").textContent = (!list.length ? "沒有符合資格的同仁（需要每一題都有作答、且沒進得獎名次）" :
      pool != null ? `從 ${pool} 位「每一題都有作答、沒進前 ${lastFin ? lastFin.pz : ""} 名」的同仁中隨機抽出` : "") +
      ""; // 參加獎改成最後另外公布（驚喜）
    const box = $("#lkList");
    box.innerHTML = "";
    const cards = list.map(() => { const c = el("div", { class: "lk rolling", text: "？" }); box.append(c); return c; });
    go("sLucky");
    if (!anim) { cards.forEach((c, i) => { c.textContent = list[i]; c.className = "lk done"; }); return; }
    // 一位一位揭曉：名字滾動 → 停下
    const names = list.length ? list : [];
    let t = 300;
    cards.forEach((c, i) => {
      const start = t;
      luckyTimers.push(setTimeout(() => Sound.play("drumroll", 1.2), start));
      for (let k = 0; k < 14; k++) luckyTimers.push(setTimeout(() => { c.textContent = pick([...players.values()].concat(names)); }, start + k * 90));
      luckyTimers.push(setTimeout(() => { c.textContent = names[i]; c.className = "lk done"; Sound.play("reveal"); Confetti.burst({ count: 50, y: 0.4 }); }, start + 1400));
      t += 1900;
    });
    luckyTimers.push(setTimeout(() => { Sound.play("fanfare"); Confetti.rain(3); }, t));
  }

  // ---------- 活動前慶生：壽星名單依月份分頁輪播（名單只存在這台電腦的瀏覽器，不會上傳） ----------
  const BDAY_KEY = "qp_bday", BDAY_SEC = 6, BDAY_PER_PAGE = 40;
  let bdPages = [], bdPage = 0;
  // 讀 CSV：姓名／中文名、生日／出生日期、最大單位／部門名稱（部門只取「-」前面）
  function parseBday(text) {
    const rows = parseCSV(text);
    if (rows.length < 2) throw new Error("檔案是空的");
    const h = rows[0].map((x) => x.trim());
    const find = (...names) => h.findIndex((x) => names.includes(x));
    const ci = find("姓名", "中文名", "名字"), di = find("生日", "出生日期", "生日月日"), ui = find("最大單位", "部門名稱", "部門", "單位");
    if (ci < 0 || di < 0) throw new Error("找不到「姓名」或「生日」欄");
    const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    const month = (s) => {
      s = String(s).trim();
      let m = s.match(/[A-Za-z]{3}/); if (m && MON[m[0].toLowerCase()]) return MON[m[0].toLowerCase()];
      const p = s.split(/[\/\-.年月日\s]+/).filter(Boolean).map(Number);
      if (p.length >= 3) return p[0] > 31 ? p[1] : p[1]; // 1990/10/5 或 5-10-90 → 取中間；一般都是 年/月/日
      if (p.length === 2) return p[0]; // 10/5（月/日）
      return NaN;
    };
    const list = rows.slice(1).map((r) => ({ n: (r[ci] || "").trim(), m: month(r[di] || ""), u: ui >= 0 ? (r[ui] || "").split("-")[0].trim() : "" }))
      .filter((x) => x.n && x.m >= 1 && x.m <= 12);
    // 如果是全公司名單：只留這一季的壽星
    const ms = new Set(list.map((x) => x.m));
    const qMonths = ms.size > 3 ? (() => { const q = Math.floor(new Date().getMonth() / 3) * 3; return [q + 1, q + 2, q + 3]; })() : null;
    return qMonths ? list.filter((x) => qMonths.includes(x.m)) : list;
  }
  function buildBdayPages(list) {
    bdPages = [];
    const byM = {};
    list.forEach((x) => (byM[x.m] = byM[x.m] || []).push(x));
    for (const m of Object.keys(byM).map(Number).sort((a, b) => a - b)) {
      const L = byM[m], parts = Math.ceil(L.length / BDAY_PER_PAGE);
      for (let i = 0; i < parts; i++) bdPages.push({ m, total: L.length, part: parts > 1 ? `（${i + 1}/${parts}）` : "", names: L.slice(i * BDAY_PER_PAGE, (i + 1) * BDAY_PER_PAGE) });
    }
    $("#btnBday").classList.toggle("hidden", !bdPages.length);
    $("#btnBday").textContent = `🎂 慶生（${list.length} 位壽星）`;
  }
  function renderBdayPage(i, fx) {
    if (!bdPages.length) return;
    bdPage = (i + bdPages.length) % bdPages.length;
    const p = bdPages[bdPage];
    $("#bdMonth").innerHTML = "";
    $("#bdMonth").append(`🎉 ${p.m} 月壽星`, el("small", { text: `${p.total} 位${p.part}` }));
    const g = $("#bdGrid");
    g.innerHTML = "";
    p.names.forEach((x, k) => { const c = el("div", { class: "bd-card" }, el("b", { text: x.n }), x.u ? el("span", { text: x.u }) : null); c.style.animationDelay = (k * 0.025) + "s"; g.append(c); });
    $("#bdDots").innerHTML = "";
    bdPages.forEach((_x, k) => $("#bdDots").append(el("i", { class: k === bdPage ? "on" : "" })));
    if (fx) Confetti.burst({ count: 70, y: 0.3 });
  }
  function showBday() {
    if (!bdPages.length) { toast("請先用「🎂 壽星名單」匯入名單"); return; }
    go("sBday");
    renderBdayPage(0, true);
    clearInterval(bdTimer);
    bdTimer = setInterval(() => renderBdayPage(bdPage + 1, true), BDAY_SEC * 1000);
  }
  function bdayStep(d) { clearInterval(bdTimer); renderBdayPage(bdPage + d, true); bdTimer = setInterval(() => renderBdayPage(bdPage + 1, true), BDAY_SEC * 1000); }
  $("#bdFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    try {
      const list = parseBday(decodeFile(await f.arrayBuffer()));
      if (!list.length) throw new Error("沒有找到這一季的壽星");
      store(BDAY_KEY, list);
      buildBdayPages(list);
      toast(`已匯入 ${list.length} 位壽星（${bdPages.length} 頁），按「🎂 慶生」顯示在大螢幕`, 5000);
    } catch (err) { toast("壽星名單讀取失敗：" + err.message, 6000); }
  });
  $("#btnBday").addEventListener("click", showBday);
  $("#bdPrev").addEventListener("click", () => bdayStep(-1));
  $("#bdNext").addEventListener("click", () => bdayStep(1));
  $("#bdBack").addEventListener("click", () => { cycleBg(true); go("sLobby"); });
  $("#bdStart").addEventListener("click", () => { if (players.size && conn) conn.send({ t: "start" }); }); // 慶生頁直接開始遊戲
  { const saved = store(BDAY_KEY); if (Array.isArray(saved) && saved.length) buildBdayPages(saved); }

  // ---------- 獎項（開始前秀獎金；參加獎最後才公布） ----------
  function prizeRows() {
    const P = window.PRIZES, set = (game && game.set) || {}, pz = set.pz || P.restTo, ld = set.ld ?? P.luckyN;
    const medal = ["🥇", "🥈", "🥉", "", ""];
    const rows = P.top.map((a, i) => ({ label: `${medal[i]} 第 ${i + 1} 名`, amt: a, big: i === 0 }));
    if (pz > P.top.length) rows.push({ label: `第 ${P.top.length + 1}～${pz} 名`, amt: P.rest, each: true });
    if (ld > 0) rows.push({ label: `🍀 加碼抽 ${ld} 位`, amt: P.lucky, each: true, note: "每題都有作答、沒進得獎名次的同仁抽出" });
    return rows;
  }
  function renderPrizeBox(box) {
    if (!box) return;
    box.innerHTML = "";
    box.append(el("div", { class: "pb-title", text: "🏆 獎項（禮券）" }));
    prizeRows().forEach((r) => box.append(el("div", { class: "pb-row" + (r.big ? " big" : "") }, el("span", { text: r.label }), el("b", { text: `${r.each ? "各 " : ""}${money(r.amt)} 元` }))));
  }
  // 全螢幕公布：由下往上一個一個跳出來，最後第 1 名
  function showPrize() {
    if (screen !== "sPrize") przPrev = screen;
    go("sPrize");
    const rows = prizeRows(), box = $("#przList");
    box.innerHTML = "";
    const els = rows.map((r) => {
      const e = el("div", { class: "prz-row hide" + (r.big ? " big" : "") }, el("span", { class: "lb", text: r.label }), el("span", { class: "am", text: `${r.each ? "每人 " : ""}${money(r.amt)} 元禮券` }), r.note ? el("small", { text: r.note }) : null);
      box.append(e); return e;
    });
    let t = 400;
    for (let i = els.length - 1; i >= 0; i--) {
      const e = els[i], last = i === 0;
      if (last) { przTimers.push(setTimeout(() => Sound.play("drumroll", 1.4), t)); t += 1500; }
      przTimers.push(setTimeout(() => {
        e.classList.remove("hide"); e.classList.add("pop");
        if (last) { Sound.play("fanfare"); Confetti.rain(4); } else { Sound.play("reveal"); Confetti.burst({ count: 30, y: 0.6 }); }
      }, t));
      t += 650;
    }
  }
  $("#btnPrize").addEventListener("click", showPrize);
  $("#bdPrize").addEventListener("click", showPrize);
  $("#przBack").addEventListener("click", () => { if (przPrev === "sBday") showBday(); else { cycleBg(true); go("sLobby"); } });
  $("#przStart").addEventListener("click", () => { if (players.size && conn) conn.send({ t: "start" }); });

  // 參加獎：頒獎、加碼獎都結束後，主持人按「🎁 公布參加獎」
  function renderPartBtns() { ["#btnPart", "#btnPart2", "#btnPart3"].forEach((s) => ($(s).textContent = partShown ? "🎁 參加獎" : "🎁 公布參加獎")); }
  function askPart() {
    if (partShown) { showPart(lastFin ? lastFin.npa : 0, false); return; }
    if (!conn || !conn.send({ t: "part" })) toast("連線中斷，請稍候再試");
  }
  function showPart(n, anim) {
    luckyTimers.forEach(clearTimeout); luckyTimers = [];
    finTimers.forEach(clearTimeout); finTimers = [];
    $("#ptLine1").textContent = `其餘 ${n || 0} 位有作答的同仁`;
    $("#ptAmt").textContent = `每人 ${money(PRIZES.part)} 元禮券！`;
    go("sPart");
    if (anim) { Sound.play("fanfare"); Confetti.rain(5); }
  }
  ["#btnPart", "#btnPart2", "#btnPart3"].forEach((s) => $(s).addEventListener("click", askPart));
  $("#ptBack").addEventListener("click", () => go("sFinal"));

  // ---------- 滿意度問卷：大螢幕顯示 QR code，同仁手機同時自動跳出問卷 ----------
  function askSurvey() {
    if (!window.surveyUrl("")) { toast("問卷網址還沒設定（js/config.js 的 SURVEY）", 5000); return; }
    if (!conn || !conn.send({ t: "survey" })) toast("連線中斷，請稍候再試");
  }
  function showSurvey() {
    const url = window.surveyUrl("");
    if (!url) return;
    luckyTimers.forEach(clearTimeout); luckyTimers = [];
    finTimers.forEach(clearTimeout); finTimers = [];
    document.querySelectorAll("#podium .step.hide").forEach((s) => s.classList.remove("hide"));
    const box = $("#svQr");
    box.innerHTML = "";
    if (window.QRCode) new QRCode(box, { text: url, width: 380, height: 380, colorDark: "#15213A", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.M });
    else box.textContent = url;
    go("sSurvey");
  }

  // ---------- 下載完整排名（Excel .xlsx，分頁：全部排名／得獎名次／加碼獎／參加獎） ----------
  function requestExport() {
    if (!conn || !conn.send({ t: "export" })) toast("連線中斷，請稍候再試");
  }
  const PRIZE = { win: "🏆 得獎名次", bonus: "🍀 加碼獎", part: "🎁 參加獎" };
  function downloadCsv(pin, rows) {
    const head = ["名次", "暱稱（工號＋名稱）", "總分", "答對題數", "作答題數", "答對題平均作答秒數", "獎項"];
    const all = rows.map((r) => [...r.slice(0, 6), PRIZE[r[6]] || ""]);
    const only = (k) => rows.filter((r) => r[6] === k).map((r) => r.slice(0, 6));
    const head6 = head.slice(0, 6);
    const blob = makeXlsx([
      { name: "全部排名", rows: [head, ...all] },
      { name: "得獎名次", rows: [head6, ...only("win")] },
      { name: "加碼獎", rows: [head6, ...only("bonus")] },
      { name: "參加獎", rows: [head6, ...only("part")] },
    ]);
    const d = new Date(), pad = (n) => String(n).padStart(2, "0");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `慶生搶答_完整排名_PIN${pin}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast(`已下載完整排名（${rows.length} 人）`);
  }
  // 自己產生 .xlsx（不壓縮的 zip + 最少量的 XML），不需要外部套件
  function makeXlsx(sheets) {
    const xe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const col = (i) => String.fromCharCode(65 + i);
    const sheetXml = (rows) => {
      const widths = [8, 26, 10, 10, 10, 18, 14];
      const body = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => {
        const ref = col(ci) + (ri + 1), st = ri === 0 ? ' s="1"' : "";
        if (typeof v === "number" && isFinite(v)) return `<c r="${ref}"${st}><v>${v}</v></c>`;
        if (v === "" || v == null) return "";
        return `<c r="${ref}" t="inlineStr"${st}><is><t>${xe(v)}</t></is></c>`;
      }).join("") + "</row>").join("");
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
        `<cols>${widths.slice(0, rows[0].length).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` +
        `<sheetData>${body}</sheetData></worksheet>`;
    };
    const files = [
      ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
      ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xe(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="11"/><name val="Microsoft JhengHei"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows)]),
    ];
    return zipStore(files.map(([n, t]) => [n, new TextEncoder().encode(t)]));
  }
  function zipStore(files) {
    const crcT = zipStore.t || (zipStore.t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }));
    const crc = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    const parts = [], cen = [];
    let off = 0;
    for (const [name, data] of files) {
      const nb = new TextEncoder().encode(name), c = crc(data);
      const h = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [8, 0, 2], [12, 0x21, 2], [14, c, 4], [18, data.length, 4], [22, data.length, 4], [26, nb.length, 2]].forEach(([o, v, s]) => s === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true));
      const ch = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [14, 0x21, 2], [16, c, 4], [20, data.length, 4], [24, data.length, 4], [28, nb.length, 2], [42, off, 4]].forEach(([o, v, s]) => s === 4 ? ch.setUint32(o, v, true) : ch.setUint16(o, v, true));
      parts.push(h, nb, data);
      cen.push(ch, nb);
      off += 30 + nb.length + data.length;
    }
    const cenSize = cen.reduce((s, x) => s + x.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, cenSize, 4], [16, off, 4]].forEach(([o, v, s]) => s === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true));
    return new Blob([...parts, ...cen, end], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  // ---------- 題目預告（含答案與解說，中英對照；選項是原檔順序，正式遊戲會打亂） ----------
  // 把角色圖先畫成一般圖片（剪影、局部、臉）：列印／存 PDF 時背景圖和濾鏡常常印不出來，一般圖片一定印得出來
  async function previewPics() {
    const imgs = await Promise.all(VALUES.map((v) => loadImg(v.mascot)));
    const out = {};
    const pct = (s) => s.split(" ").map((x) => parseFloat(x) / 100);
    VALUES.forEach((v, i) => {
      const im = imgs[i];
      if (!im) return;
      const W = im.naturalWidth, H = im.naturalHeight;
      const draw = (cw, ch, sx, sy, sw, sh, sil) => {
        const c = document.createElement("canvas"); c.width = cw; c.height = ch;
        const g = c.getContext("2d");
        g.drawImage(im, sx, sy, sw, sh, 0, 0, cw, ch);
        if (sil) { g.globalCompositeOperation = "source-in"; g.fillStyle = "#000"; g.fillRect(0, 0, cw, ch); }
        return c.toDataURL("image/png");
      };
      // 局部：和遊戲一樣放大 4.2 倍；臉：寬 1/2.2、高 0.8/2.2（5:4）
      const [zx, zy] = pct(ZOOM_AT[v.key]), zf = 1 / 4.2;
      const [hx, hy] = pct(HEAD_AT[v.key]), hw = 1 / 2.2, hh = 0.8 / 2.2;
      out[i] = {
        full: draw(W, H, 0, 0, W, H),
        sil: draw(W, H, 0, 0, W, H, true),
        zoom: draw(300, 300, zx * (1 - zf) * W, zy * (1 - zf) * H, zf * W, zf * H),
        head: draw(250, 200, hx * (1 - hw) * W, hy * (1 - hh) * H, hw * W, hh * H),
      };
    });
    return out;
  }
  async function openPreview(all) {
    const qs = all.filter((q) => !q.bx); // 加碼題是驚喜，不放進題目預告
    // 新視窗要在按下按鈕時馬上開（否則會被當成彈出視窗擋掉），圖片畫好再寫入內容
    const w = window.open("", "_blank");
    if (!w) { toast("瀏覽器擋住了新視窗，請允許彈出視窗後再按一次"); return; }
    w.document.write("<p style='font-family:sans-serif;padding:20px'>產生中… Loading…</p>");
    const P = await previewPics();
    const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const title = txt(game ? game.tx : txRead("ts_"), "title");
    const note = $("#note").value.trim() || (game && game.note) || "";
    const real = qs.filter((q) => !q.w), nw = qs.length - real.length, k = pickCount();
    const pic = (vi, s) => (P[vi] ? `<img class="pic ${s}" src="${P[vi][s]}" alt="">` : "");
    let n = 0;
    const cards = qs.map((q) => {
      const v = valueOf(q.v);
      const label = q.w ? `暖身 Warm-up` : `Q${++n}`;
      const tags = [q.w ? "🤸 暖身・不計分" : "", Array.isArray(q.a) ? "☑ 複選 Select all" : q.o.length === 2 ? "⭕ 是非 True/False" : "", q.im || q.oi ? "🖼 圖片題 Picture" : "",
        v ? `${v.name} ${v.en}` : ""].filter(Boolean).map((t) => `<span class="tag"${v && t.startsWith(v.name) ? ` style="background:${v.color};color:#fff"` : ""}>${esc(t)}</span>`).join("");
      const img = q.im ? `<div class="imgs">${pic(q.im.v, q.im.s)}${q.im.s !== "full" ? `<span class="arrow">➜</span>${pic(q.im.v, "full")}` : ""}</div>` : "";
      const opts = q.o.map((o, j) => {
        const ok = isRight(q, j), oe = q.oe && q.oe[j];
        return `<li class="${ok ? "ok" : ""}">${q.oi ? pic(q.oi[j], "head") : ""}<b>${optLabel(j, q.o.length)}</b> ${esc(o)}${oe && oe !== o ? ` <i>${esc(oe)}</i>` : ""}${ok ? ' <span class="mark">✔</span>' : ""}</li>`;
      }).join("");
      const ans = ansArr(q.a).map((j) => `${q.o[j]}${q.oe && q.oe[j] ? " / " + q.oe[j] : ""}`).join("、");
      return `<section class="card"><div class="head"><span class="no">${label}</span>${tags}</div>${img}
        <h3>${esc(q.q)}${q.qe ? `<i>${esc(q.qe)}</i>` : ""}</h3><ul class="${q.oi ? "picopts" : ""}">${opts}</ul>
        <div class="ans">✅ 答案 Answer：${esc(ans)}</div>${q.ex ? `<div class="ex">💡 ${esc(q.ex)}${q.exe ? `<i>${esc(q.exe)}</i>` : ""}</div>` : ""}</section>`;
    }).join("");
    const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}・題目預告</title><style>
      body{margin:0;font-family:"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif;color:#1E2A40;background:#F3F6FB}
      .wrap{max-width:860px;margin:0 auto;padding:24px 16px 60px}
      header{background:linear-gradient(135deg,#283A5A,#3B2C6B 60%,#8A1630);color:#fff;border-radius:18px;padding:22px 26px;margin-bottom:18px;border-top:8px solid #E60A14}
      header h1{margin:0 0 6px;font-size:1.9rem} header p{margin:4px 0;opacity:.92;font-weight:700}
      .mascots{display:flex;gap:10px;margin-top:10px}.mascots img{width:76px;height:76px;object-fit:contain;background:#fff;border-radius:14px}
      .card{background:#fff;border-radius:16px;padding:16px 20px;margin:0 0 14px;box-shadow:0 2px 10px rgba(0,0,0,.08);break-inside:avoid}
      .head{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.no{background:#E60A14;color:#fff;font-weight:900;border-radius:999px;padding:3px 12px}
      .tag{background:#EEF1F7;border-radius:999px;padding:3px 10px;font-size:.85rem;font-weight:800}
      h3{margin:10px 0 8px;font-size:1.2rem}h3 i,li i,.ex i{display:block;font-style:normal;font-weight:600;color:#5B6478;font-size:.9em}
      ul{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:6px}ul li{background:#F6F8FC;border-radius:10px;padding:7px 10px;font-weight:700}
      li.ok{background:#E3F6EA;outline:2px solid #2B9348}.mark{color:#2B9348;font-weight:900}
      .picopts li{display:flex;flex-direction:column;align-items:center;text-align:center}
      .pic{width:120px;height:120px;object-fit:contain;display:block}
      .pic.zoom{border-radius:12px;background:#fff;outline:2px solid #E3E7EF}
      .pic.head{width:100px;height:80px;object-fit:cover}
      *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .imgs{display:flex;align-items:center;gap:14px;margin-top:10px}.arrow{font-size:1.6rem;color:#8A94A8}
      .ans{margin-top:10px;font-weight:900;color:#2B9348}.ex{margin-top:6px;background:#FFF7DD;border-radius:10px;padding:8px 12px;font-weight:700}
      .bar{position:sticky;top:0;background:#F3F6FB;padding:10px 0;display:flex;gap:10px;justify-content:flex-end}
      .bar button{font:inherit;font-weight:800;border:0;border-radius:10px;padding:10px 18px;background:#283A5A;color:#fff;cursor:pointer}
      @media print{.bar{display:none}body{background:#fff}.card{box-shadow:none;border:1px solid #DDE2EC}header{-webkit-print-color-adjust:exact;print-color-adjust:exact}.no,.tag,li.ok,.ex{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
      @media (max-width:560px){ul{grid-template-columns:1fr}}
    </style></head><body><div class="wrap">
      <div class="bar"><button onclick="print()">🖨 列印／另存 PDF</button></div>
      <header><h1>📖 ${esc(title)}・題目預告 Question Preview</h1>${note ? `<p>📅 ${esc(note)}</p>` : ""}
        <p>共 ${real.length} 題${nw ? `（另有暖身 ${nw} 題）` : ""}${k ? `，當天隨機出其中 ${k} 題` : ""}。先把答案記起來，當天搶答更快！</p>
        <p>${real.length} questions${nw ? ` (+${nw} warm-up)` : ""}${k ? `; ${k} of them will be picked at random on the day` : ""}. Learn the answers now and be faster on the day!</p>
        <p style="opacity:.8;font-size:.9rem">※ 正式遊戲的選項順序會打亂，請記住「答案內容」，不要只記 A、B、C、D。<br>※ Options will be shuffled in the game, so remember the answer itself, not the letter.</p>
        <div class="mascots">${VALUES.map((v, i) => (P[i] ? `<img src="${P[i].full}" alt="${esc(v.animal)}">` : "")).join("")}</div></header>
      ${cards}</div></body></html>`;
    w.document.open(); w.document.write(html); w.document.close();
  }

  // ---------- 按鈕 ----------
  $("#btnMore").addEventListener("click", showWinners);
  $("#btnBack").addEventListener("click", () => go("sFinal"));
  $("#lkBack").addEventListener("click", () => { luckyTimers.forEach(clearTimeout); luckyTimers = []; lastFin && (lastFin.more || []).length ? showWinners() : go("sFinal"); });
  ["#btnLucky", "#btnLucky2"].forEach((s) => $(s).addEventListener("click", askLucky));
  ["#btnExport", "#btnExport2", "#btnExport3", "#btnExport4", "#btnExport5"].forEach((s) => $(s).addEventListener("click", requestExport));
  ["#btnSurvey", "#btnSurvey2", "#btnSurvey3", "#btnSurvey4"].forEach((s) => $(s).addEventListener("click", askSurvey));
  $("#svBack").addEventListener("click", () => go("sFinal"));
  $("#btnPreview").addEventListener("click", () => questions && openPreview(questions));
  $("#btnStart").addEventListener("click", () => conn.send({ t: "start" }));
  $("#btnReveal").addEventListener("click", () => conn.send({ t: "reveal" }));
  $("#btnNext").addEventListener("click", () => {
    if (bonusPending && !confirm("確定要直接看最終結果嗎？\n公布名次後，就不能再開翻身賽了。")) return;
    conn.send({ t: "next" });
  });
  $("#btnEnd").addEventListener("click", () => { if (confirm("確定要結束遊戲並公布名次嗎？")) conn.send({ t: "end" }); });
  $("#btnReplay").addEventListener("click", () => lastFin && showFinal(lastFin, true));
  $("#btnNew").addEventListener("click", () => { if (conn) conn.close(); location.reload(); });
  $("#btnFull").addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  });
  // 鍵盤／簡報筆：空白鍵、右鍵、PageDown = 開始 / 顯示答案 / 下一題
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || !conn || !$("#drawer").classList.contains("hidden") || !$("#txModal").classList.contains("hidden") || !$("#setModal").classList.contains("hidden")) return;
    if (e.key !== " " && e.key !== "PageDown" && e.key !== "ArrowRight") return;
    e.preventDefault();
    if (!$("#ready").classList.contains("hidden")) return;
    if (screen === "sBday") { if (e.key !== " ") bdayStep(1); return; }
    if (screen === "sPrize" || screen === "sPart") return; // 公布獎項／參加獎畫面：不會誤按開始 // 慶生畫面：簡報筆換頁，不會誤按開始遊戲
    if (screen === "sLobby" && players.size) conn.send({ t: "start" });
    else if (screen === "sQuestion") conn.send({ t: "reveal" });
    else if (screen === "sReveal" && bonusPending) toast("請用滑鼠選擇「翻身賽」或「看最終結果」"); // 避免簡報筆誤按就結束
    else if (screen === "sReveal") conn.send({ t: "next" });
  });

  // 名單抽屜
  function renderDrawer() {
    const kw = $("#dSearch").value.trim().toLowerCase();
    const list = $("#dList");
    list.innerHTML = "";
    for (const [id, n] of players) {
      if (kw && !n.toLowerCase().includes(kw)) continue;
      list.append(el("div", {}, el("span", { text: n }), el("button", { class: "btn small", text: "移出", onclick: () => kick(id, n) })));
    }
  }
  $("#btnPlayers").addEventListener("click", () => { renderDrawer(); $("#drawer").classList.remove("hidden"); });
  $("#dClose").addEventListener("click", () => $("#drawer").classList.add("hidden"));
  $("#dSearch").addEventListener("input", renderDrawer);

  renderSoundBtn();
  show("sSetup");
})();
