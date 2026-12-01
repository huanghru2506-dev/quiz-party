// 主持人頁
(() => {
  let questions = null, conn = null, game = null; // game = { pin, hostKey, mode }
  const players = new Map(); // id -> name
  let screen = "sSetup", nx = null, lastFin = null;
  const HOST_KEY = "qp_host";
  // ---------- 背景：核心價值角色 ----------
  // 有標核心價值的題目：該角色大圖 + 該價值的顏色；其他畫面：四隻角色一起出場
  const bgLayers = [...document.querySelectorAll("#bg div")];
  let bgIdx = 0, bgCurrent = "";
  const BASE = "linear-gradient(135deg, #283A5A 0%, #3B2C6B 55%, #6E1430 100%)";
  function bgStyle(val) {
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
    const key = val ? val.key : "all";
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
    if (Sound.isOn()) musicFor(screen);
  });
  function musicFor(s) {
    if (s === "sLobby") Sound.startLoop("lobby");
    else if (s === "sQuestion" && !$("#ready").classList.contains("hidden")) Sound.stopLoop();
    else if (s === "sQuestion") Sound.startLoop("think");
    else Sound.stopLoop();
  }
  function go(s) { screen = s; show(s); musicFor(s); }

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
      const nw = res.questions.filter((q) => q.w).length;
      res.questions.forEach((q, i) => {
        const opts = el("td");
        q.o.forEach((o, j) => {
          const oe = q.oe && q.oe[j];
          opts.append(el("span", { class: j === q.a ? "ans" : "", text: `${optLabel(j, q.o.length)}. ${o}${oe ? " / " + oe : ""}${j === q.a ? " ✔" : ""}　` }));
        });
        if (!q.qe) noEn++;
        const v = valueOf(q.v);
        t.append(el("tr", {}, el("td", { text: q.w ? "暖" + (i + 1) : i + 1 - nw }), el("td", {}, v ? mascotImg(v, "mini") : null, v ? " " + v.name : "—"),
          el("td", {}, q.q, q.qe ? el("div", { class: "muted", style: "font-size:.85em", text: "EN: " + q.qe }) : el("div", { class: "err", style: "font-size:.85em", text: "（沒有英文，英文手機會顯示中文）" })), opts,
          el("td", { text: q.sec }), el("td", { class: q.m > 1 ? "x2" : "", text: q.w ? "暖身・不計分" : "×" + q.m })));
      });
      const head = (nw ? `🤸 暖身題 ${nw} 題（不計分）＋ 正式題 ${res.questions.length - nw} 題　` : "") + (noEn ? `⚠ 有 ${noEn} 題沒有英文翻譯` : "✔ 每一題都有英文翻譯");
      box.append(el("div", { class: "muted", style: "font-weight:800;margin-bottom:6px", text: head }), t);
    }
    box.classList.toggle("hidden", !res.questions.length);
    $("#btnCreate").disabled = !questions;
    $("#btnCreate").textContent = questions ? `建立遊戲（${questions.length} 題）` : "建立遊戲";
  }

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
        body: JSON.stringify({ mode, streak: $("#streak").checked, questions, note: $("#note").value.trim(), pz: Number($("#pz").value) || 30, tx: txRead("ts_") }),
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
        if (m.qs) $("#prepMsg").textContent = `目前題目：${countText(m.qs, m.nw)}`;
        players.clear();
        m.players.forEach((p) => players.set(p.id, p.n));
        nx = m.nx;
        renderPlayers();
        renderLobbyInfo();
        renderMult();
        if (m.ph === "question") showQuestion(m.q, m.ac);
        else if (m.ph === "reveal") showReveal(m.rv);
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
    const W = 1080, H = 1560, url = playerUrl();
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
    g.font = font(32, 700); g.fillStyle = "rgba(255,255,255,.92)";
    g.fillText("Scan → enter [Employee ID + name] → wait to start  (English: auto / 🌐 button)", W / 2, 1316);
    g.font = font(28, 600); g.fillStyle = "rgba(255,255,255,.75)";
    g.fillText(url.host + url.pathname.replace(/index\.html$/, ""), W / 2, 1358);
    // 四個核心價值角色（牌子上已有名稱）
    const imgs = await Promise.all(VALUES.map((v) => loadImg(v.mascot)));
    VALUES.forEach((v, i) => {
      const cx = 165 + i * 250, sz = 180;
      if (imgs[i]) g.drawImage(imgs[i], cx - sz / 2, 1374, sz, sz);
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
      $("#prepMsg").textContent = `✔ 題目已更新：${countText(d.n, d.nw)}`;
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
  function tagsFor(q) {
    const span = el("span", { style: "display:inline-flex;gap:10px;align-items:center" });
    const v = valueOf(q.v);
    if (v) span.append(el("span", { class: "vchip", style: `background:${v.color}` }, el("span", { class: "ico" }, mascotImg(v)), v.name, enSub(v.en, "en-in")));
    if (q.w) span.append(el("span", { class: "mchip warm" }, "🤸 暖身・不計分", enSub("Practice", "en-in")));
    else if (q.m > 1) span.append(el("span", { class: "mchip", text: `⚡ ×${q.m} 分數` }));
    return span;
  }
  function renderOpts(box, q, correct) {
    box.innerHTML = "";
    q.o.forEach((text, i) => {
      const cls = "opt " + optClass(i, q.o.length) + (correct !== undefined ? (i === correct ? " right" : " dim") : "");
      const oe = q.oe && q.oe[i];
      const d = el("div", { class: cls }, el("span", { class: "letter", text: optLabel(i, q.o.length) }),
        el("span", { class: "otext" }, text, oe && oe !== text ? enSub(oe) : null));
      if (correct === i) d.append(el("span", { class: "tick", text: "✔" }));
      box.append(d);
    });
  }

  function showQuestion(q, ac) {
    clearInterval(qTimer); clearInterval(readyTimer);
    bgForValue(q.v);
    $("#qNo").textContent = qLabel(q, "zh");
    const tags = $("#qTags"); tags.innerHTML = ""; tags.append(tagsFor(q));
    const qt = $("#qTitle"); qt.textContent = q.q; if (q.qe) qt.append(enSub(q.qe));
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
    const v = valueOf(q.v);
    $("#rdNo").textContent = qLabel(q, "zh", false);
    const vb = $("#rdValue"); vb.innerHTML = "";
    if (v) {
      const pic = el("div", { class: "pic" }); pic.style.backgroundImage = `url("${v.mascot}")`;
      vb.append(pic, el("span", {}, v.name, enSub(v.en, "en-in")));
    }
    const mb = $("#rdMult"); mb.innerHTML = "";
    if (q.w) mb.append(el("span", { class: "mbanner warm" }, "🤸 暖身題・不計分", enSub("Practice – no points", "en-in")));
    else if (q.nw && q.i === q.nw) mb.append(el("div", { class: "mbanner", style: "margin-bottom:10px" }, "🚀 暖身結束，正式開始！", enSub("Warm-up over – now it counts!", "en-in")));
    if (!q.w && q.m > 1) mb.append(el("span", { class: "mbanner", text: `⚡ ×${q.m} ${q.m === 2 ? "雙倍" : "三倍"}分數 ⚡` }));
    $("#ready").classList.remove("hidden");
    ["#rdNo", "#rdValue", "#rdMult"].forEach((s) => { const e = $(s); e.classList.remove("pop"); void e.offsetWidth; e.classList.add("pop"); });
    Sound.stopLoop();
    Sound.play(q.m > 1 ? "multiplier" : "whoosh");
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
    Sound.setTempo(1);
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
        if (urgent) { Sound.play("tickUrgent"); Sound.setTempo(1.35); }
        if (s === 0) { Sound.stopLoop(); Sound.play("timeUp"); }
      }
      if (left <= 0) clearInterval(qTimer);
    };
    tick();
    qTimer = setInterval(tick, 100);
  }

  // ---------- 公布答案 ----------
  function showReveal(rv) {
    clearInterval(qTimer); clearInterval(readyTimer);
    $("#ready").classList.add("hidden");
    bgForValue(rv.v);
    nx = rv.nx;
    $("#rNo").textContent = `${qLabel(rv, "zh")}・答案揭曉`;
    const tags = $("#rTags"); tags.innerHTML = ""; tags.append(tagsFor(rv));
    const rt = $("#rTitle"); rt.textContent = rv.q; if (rv.qe) rt.append(enSub(rv.qe));
    $("#btnNext").textContent = rv.last ? "看最終結果 🏆" : "下一題 ▶";
    const max = Math.max(1, ...rv.cnt);
    const bars = $("#bars");
    bars.innerHTML = "";
    rv.cnt.forEach((c, i) => {
      const fill = el("div", { class: "fill " + optClass(i, rv.o.length) });
      fill.style.height = "0%";
      bars.append(el("div", { class: "bar" }, el("div", { class: "num", text: c }), fill,
        el("div", { class: "lab", text: optLabel(i, rv.o.length) + (i === rv.a ? " ✔" : "") })));
      requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.height = (c / max) * 80 + "%"; }));
    });
    renderBoard($("#top5"), rv.top, 0);
    if (rv.w) { const ol = $("#top5"); ol.innerHTML = ""; ol.append(el("li", {}, el("span", { class: "nm muted", text: "🤸 暖身題不計分，排行榜從正式題開始" }))); }
    renderMult();
    go("sReveal");
    Sound.play("reveal");
    Confetti.burst({ count: 70, x: 0.3, y: 0.55 });
  }

  function renderBoard(ol, list, offset) {
    ol.innerHTML = "";
    list.forEach((p, i) => {
      const chg = p.d > 0 ? el("span", { class: "up", text: `▲${p.d}` }) : p.d < 0 ? el("span", { class: "down", text: `▼${-p.d}` }) : null;
      ol.append(el("li", {}, el("span", { class: "rk", text: offset + i + 1 }), el("span", { class: "nm", text: p.n }), chg, el("span", { text: p.s })));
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
        el("div", { class: "who", text: p.n }), el("div", { class: "pts", text: p.s + " 分" }),
        el("div", { class: "block", text: idx + 1 }));
      steps[idx] = st;
      pod.append(st);
    }
    $("#rest").innerHTML = "";
    $("#btnEnd").classList.add("hidden");
    const more = (fin.more || []).length;
    $("#btnMore").textContent = `🎁 得獎名單 第 6–${5 + more} 名 ▶`;
    $("#btnMore").classList.toggle("hidden", !more);
    go("sFinal");
    const showStep = (idx) => { const s = steps[idx]; if (s) { s.classList.remove("hide"); s.classList.add("pop"); } };
    if (!animate) { renderBoard($("#rest"), fin.top.slice(3), 3); Confetti.rain(2); return; }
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
      Sound.play("fanfare");
      Confetti.rain(5);
      renderBoard($("#rest"), fin.top.slice(3), 3);
    }, t + 2500));
  }

  // ---------- 得獎名單第二頁（第 6 名～得獎名次） ----------
  function showWinners() {
    const fin = lastFin;
    if (!fin) return;
    // 頒獎台動畫還沒跑完就切過來：停止動畫，回去時直接顯示完整頒獎台
    finTimers.forEach(clearTimeout); finTimers = [];
    document.querySelectorAll("#podium .step.hide").forEach((s) => s.classList.remove("hide"));
    renderBoard($("#rest"), fin.top.slice(3), 3);
    const list = fin.more || [];
    const last = 5 + list.length;
    $("#wTitle").textContent = `🎁 得獎名單　第 6–${last} 名`;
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

  // ---------- 下載完整排名（CSV，Excel 可直接開） ----------
  function requestExport() {
    if (!conn || !conn.send({ t: "export" })) toast("連線中斷，請稍候再試");
  }
  function downloadCsv(pin, rows) {
    const esc = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ["名次", "暱稱（工號＋名稱）", "總分", "答對題數", "作答題數", "答對題平均作答秒數"];
    const csv = "﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
    const d = new Date(), pad = (n) => String(n).padStart(2, "0");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `慶生搶答_完整排名_PIN${pin}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast(`已下載完整排名（${rows.length} 人）`);
  }

  // ---------- 按鈕 ----------
  $("#btnMore").addEventListener("click", showWinners);
  $("#btnBack").addEventListener("click", () => go("sFinal"));
  ["#btnExport", "#btnExport2", "#btnExport3"].forEach((s) => $(s).addEventListener("click", requestExport));
  $("#btnStart").addEventListener("click", () => conn.send({ t: "start" }));
  $("#btnReveal").addEventListener("click", () => conn.send({ t: "reveal" }));
  $("#btnNext").addEventListener("click", () => conn.send({ t: "next" }));
  $("#btnEnd").addEventListener("click", () => { if (confirm("確定要結束遊戲並公布名次嗎？")) conn.send({ t: "end" }); });
  $("#btnReplay").addEventListener("click", () => lastFin && showFinal(lastFin, true));
  $("#btnNew").addEventListener("click", () => { if (conn) conn.close(); location.reload(); });
  $("#btnFull").addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  });
  // 鍵盤／簡報筆：空白鍵、右鍵、PageDown = 開始 / 顯示答案 / 下一題
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || !conn || !$("#drawer").classList.contains("hidden") || !$("#txModal").classList.contains("hidden")) return;
    if (e.key !== " " && e.key !== "PageDown" && e.key !== "ArrowRight") return;
    e.preventDefault();
    if (!$("#ready").classList.contains("hidden")) return;
    if (screen === "sLobby" && players.size) conn.send({ t: "start" });
    else if (screen === "sQuestion") conn.send({ t: "reveal" });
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
