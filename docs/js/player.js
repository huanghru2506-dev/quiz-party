// 玩家頁（中文／English 自動切換）
(() => {
  const params = new URLSearchParams(location.search);
  let conn = null, pin = "", mode = "solo", curQ = null, qTimer = null, readyTimer = null, fromLast = false;
  const tokKey = (p) => "qp_player_" + p;
  const app = $("#app");

  // ---------- 語言 ----------
  // 手機系統語言是中文 → 中文，其他 → English；同仁手動切換後會記住
  let lang = (() => {
    try { const s = localStorage.getItem("qp_lang"); if (s === "zh" || s === "en") return s; } catch {}
    const l = (navigator.languages && navigator.languages[0]) || navigator.language || "";
    return /^zh/i.test(l) ? "zh" : "en";
  })();
  const EN = () => lang === "en";
  const L = {
    zh: {
      conn: "連線中斷，正在重新連線…", pinPh: "遊戲 PIN", join: "加入遊戲！", privacy: "只需要暱稱，不會收集任何個人資料", help: "❓ 怎麼玩？",
      musicOn: "🎵 播放等待音樂", musicOff: "⏸ 停止音樂",
      connecting: "連線中…", joined: "你已加入！🎉", sent: "答案送出！", over: "遊戲結束！", back: "回到加入畫面",
      early: "💡 提前加入的話，可以先關掉網頁。<br>活動當天再打開同一個連結，就會自動回到遊戲。<br>換了手機或瀏覽器，輸入同一個暱稱即可。",
      langBtn: "🌐 English", teamPh: "桌號／隊名",
      qNo: (i, n) => `第 ${i} / ${n} 題`, ready: "準備好了嗎？", multBanner: (m) => `⚡ ×${m} 分數 ⚡`,
      next: (m) => `⚡ 下一題是 ×${m} ${m === 2 ? "雙倍" : "三倍"}分數！準備搶分！`,
      waitNext: "請看大螢幕，下一題即將開始", timeUp: "時間到", timeUpLook: "時間到！看大螢幕揭曉 👀", lostTap: "連線中斷，請稍候再按",
      pts: (s) => `${s} 分`, ok: "答對了！", late: "時間到", bad: "答錯了", bonus: (m) => `⚡ ×${m} 加倍！`, streak: (n) => `🔥 連對 ${n} 題`, total: (s) => `總分 ${s}`,
      rank: (rk, of, team) => `第 ${rk} 名（共 ${of} ${team ? "桌" : "人"}）`, up: (d) => `　▲ 上升 ${d} 名`, down: (d) => `　▼ ${d}`,
      answer: (l, t) => `正確答案：${l}　${t}`, myRankT: "你們這桌的名次", myRank: "你的名次", fRank: (rk) => `第 ${rk} 名`,
      fScore: (s, of, team) => `${s} 分（共 ${of} ${team ? "桌" : "人"}）`, top3: "🏆 恭喜得獎！請看大螢幕",
      badPin: "PIN 是 6 位數字", noName: "請輸入暱稱",
      multi: "☑ 複選題：選出所有正確答案", submit: "送出答案", pickOne: "請至少選一個", picture: "🖼 圖片題", ex: "💡 ",
      lucky: "🎉 你抽中加碼獎！請保留此畫面，依主持人說明領獎",
      part: "🎁 你獲得參加獎！謝謝參與，祝壽星生日快樂 🎂",
      przTitle: "🏆 獎項（禮券）", przRank: (i) => `第 ${i} 名`, przRange: (a, b) => `第 ${a}～${b} 名`, przLucky: (n) => `🍀 加碼抽 ${n} 位`,
      przAmt: (a, each) => `${each ? "各 " : ""}${a} 元`,
      gotTop: (rk, a) => `🏆 恭喜！第 ${rk} 名：${a} 元禮券！請看大螢幕`, gotWin: (a) => `🎁 恭喜得獎：${a} 元禮券！`,
      gotLucky: (a) => `🍀 你抽中加碼獎：${a} 元禮券！請保留此畫面，依主持人說明領獎`,
      gotPart: (a) => `🎁 你獲得參加獎：${a} 元禮券！謝謝參與，祝壽星生日快樂 🎂`,
      waitPart: "🙏 感謝參與！最後還有驚喜，請看大螢幕 👀",
      hideRank: "🤫 名次保密中，最後在大螢幕揭曉！",
      k1: "👑 你現在是第一名！", passed: (n) => `😱 你被超車了！往下掉 ${n} 名`,
      bonus2: "🔥 最後翻身賽！🔥",
      warm: "🤸 暖身題・不計分", warmGo: "🚀 暖身結束，正式開始！", warmOver: "🚀 暖身結束，下一題開始計分！", warmRank: "練習一下～正式題目才開始計分與排名",
    },
    en: {
      conn: "Connection lost, reconnecting…", pinPh: "Game PIN", join: "Join!", privacy: "Only a nickname is needed. No personal data is collected.", help: "❓ How to play",
      musicOn: "🎵 Play waiting music", musicOff: "⏸ Stop music",
      connecting: "Connecting…", joined: "You're in! 🎉", sent: "Answer sent!", over: "Game over!", back: "Back to the join page",
      early: "💡 Joined early? You can close this page now.<br>On the event day, open the same link and you'll be back in the game.<br>New phone or browser? Just enter the same nickname.",
      langBtn: "🌐 中文", teamPh: "Table no. / team name",
      qNo: (i, n) => `Question ${i} / ${n}`, ready: "Get ready!", multBanner: (m) => `⚡ ×${m} points ⚡`,
      next: (m) => `⚡ Next question: ×${m} ${m === 2 ? "double" : "triple"} points! Get ready!`,
      waitNext: "Watch the big screen. Next question coming soon", timeUp: "Time's up", timeUpLook: "Time's up! Watch the big screen 👀", lostTap: "Connection lost. Please try again in a moment",
      pts: (s) => `${s} pts`, ok: "Correct!", late: "Time's up", bad: "Wrong", bonus: (m) => `⚡ ×${m} bonus!`, streak: (n) => `🔥 ${n} in a row`, total: (s) => `Total ${s}`,
      rank: (rk, of, team) => `Rank ${rk} of ${of}${team ? " tables" : ""}`, up: (d) => `  ▲ up ${d}`, down: (d) => `  ▼ ${d}`,
      answer: (l, t) => `Correct answer: ${l}  ${t}`, myRankT: "Your table's rank", myRank: "Your rank", fRank: (rk) => `#${rk}`,
      fScore: (s, of, team) => `${s} pts (${of} ${team ? "table" : "player"}${of === 1 ? "" : "s"})`, top3: "🏆 You won! Watch the big screen",
      badPin: "The PIN has 6 digits", noName: "Please enter a nickname",
      multi: "☑ Select ALL correct answers", submit: "Submit", pickOne: "Pick at least one", picture: "🖼 Picture question", ex: "💡 ",
      lucky: "🎉 You won a bonus prize! Keep this screen and follow the host's instructions to claim it",
      part: "🎁 You get a participation prize! Thanks for playing. Happy birthday to our birthday stars 🎂",
      przTitle: "🏆 Prizes (gift vouchers)", przRank: (i) => `#${i}`, przRange: (a, b) => `#${a}–${b}`, przLucky: (n) => `🍀 Lucky draw (${n} people)`,
      przAmt: (a, each) => `${each ? "each " : ""}NT$${a}`,
      gotTop: (rk, a) => `🏆 Congratulations! #${rk}: NT$${a} gift voucher! Watch the big screen`, gotWin: (a) => `🎁 You won a NT$${a} gift voucher!`,
      gotLucky: (a) => `🍀 You won the lucky draw: NT$${a} gift voucher! Keep this screen and follow the host's instructions to claim it`,
      gotPart: (a) => `🎁 You get a participation prize: NT$${a} gift voucher! Thanks for playing. Happy birthday to our birthday stars 🎂`,
      waitPart: "🙏 Thanks for playing! One more surprise is coming – watch the big screen 👀",
      hideRank: "🤫 Rankings are secret – revealed on the big screen at the end!",
      k1: "👑 You're now #1!", passed: (n) => `😱 You've been overtaken! Down ${n} place${n === 1 ? "" : "s"}`,
      bonus2: "🔥 Final chance to come back! 🔥",
      warm: "🤸 Practice – no points", warmGo: "🚀 Warm-up over – now it counts!", warmOver: "🚀 Warm-up over – the next question counts!", warmRank: "Just practice – points and ranking start with the real questions",
    },
  };
  const T = (k, ...a) => { const v = L[lang][k]; return typeof v === "function" ? v(...a) : v; };
  // 後端的錯誤訊息是中文，英文版依代碼翻譯
  const ERR_EN = {
    kicked: "The host removed you from the game", replaced: "You are signed in on another window", ended: "This game has ended",
    full: "The game is full", nopin: "PIN not found. Please check the number on the big screen", reset: "The host reset the game. Please join again",
    auth: "Not allowed",
  };
  function errText(m) {
    if (!EN()) return m.msg;
    if (m.code === "name") return /已有人使用/.test(m.msg || "") ? (/桌名/.test(m.msg) ? "This table name is taken. Please choose another" : "This nickname is taken. Please choose another") : "Please enter a nickname";
    return ERR_EN[m.code] || m.msg;
  }
  const vName = (v) => (EN() ? v.en : v.name);
  const qText = (q) => (EN() && q.qe) || q.q;
  const oText = (q, i) => (EN() && q.oe && q.oe[i]) || q.o[i];

  // [文字, 搭配的核心價值角色（0–3，-1 = 不放圖）]
  const LINES = {
    zh: {
      ok: [["海豚等級的速度！", 0], ["執行力滿分！", 1], ["當責擔當就是你！", 2], ["學無止境，越來越強！", 3], ["太神啦！✨", -1], ["壽星都要嫉妒了！🎂", -1]],
      bad: [["寄居蟹也是換了好幾個殼才長大的", 3], ["鮭魚也是逆流而上！下一題扳回來", 1], ["沒關係，企鵝會守護你的分數", 2], ["深呼吸，下一題海豚速度衝！", 0]],
      wait: ["手速驚人！", "看看大家怎麼選…", "心跳加速中…", "等待揭曉！"],
    },
    en: {
      ok: [["Dolphin-level speed!", 0], ["Perfect execution!", 1], ["That's real ownership!", 2], ["Always learning, always growing!", 3], ["Amazing! ✨", -1], ["Even the birthday stars are jealous! 🎂", -1]],
      bad: [["Hermit crabs change many shells before they grow", 3], ["Salmon swim upstream too! Win the next one", 1], ["Don't worry, the penguin is guarding your score", 2], ["Deep breath. Dolphin speed on the next one!", 0]],
      wait: ["Lightning fast!", "Let's see what everyone picked…", "Heart racing…", "Waiting for the answer!"],
    },
  };
  document.querySelectorAll(".mascot-row").forEach((r) => VALUES.forEach((v) => r.append(mascotImg(v))));

  // 主持人可修改的畫面文字
  let tx = {}, gotHi = false, myName = "", myScore = null, note = "";
  function applyTx(t) {
    tx = t || {};
    const title = txt(tx, "title", lang);
    document.title = title;
    $("#joinTitle").textContent = title;
    if (!gotHi) $("#hdrName").textContent = title; // 加入後左上角改顯示自己的暱稱
    $("#name").placeholder = params.get("mode") === "team" ? T("teamPh") : txt(tx, "namePh", lang);
    $("#joinTip").textContent = txt(tx, "tip", lang);
    $("#lobbyMsg").textContent = txt(tx, "lobby", lang);
  }

  // 畫面上固定的文字
  function applyStatic() {
    document.documentElement.lang = EN() ? "en" : "zh-Hant";
    document.querySelectorAll("[data-i18n]").forEach((e) => (e.textContent = T(e.dataset.i18n)));
    document.querySelectorAll("[data-i18n-html]").forEach((e) => (e.innerHTML = T(e.dataset.i18nHtml)));
    document.querySelectorAll("[data-i18n-ph]").forEach((e) => (e.placeholder = T(e.dataset.i18nPh)));
    $("#btnLang").textContent = T("langBtn");
    $("#helpLink").href = "help.html" + (EN() ? "?lang=en" : "");
    renderMusic();
    renderPrizes();
  }
  // 等待畫面的獎項表（不含參加獎：參加獎最後才公布）
  function renderPrizes() {
    const box = $("#lobbyPrize"), P = window.PRIZES;
    if (!box || !P) return;
    box.innerHTML = "";
    const row = (l, a, big) => { const d = document.createElement("div"); d.className = "pb-row" + (big ? " big" : ""); const s = document.createElement("span"); s.textContent = l; const b = document.createElement("b"); b.textContent = a; d.append(s, b); box.append(d); };
    const t = document.createElement("div"); t.className = "pb-title"; t.textContent = T("przTitle"); box.append(t);
    const medal = ["🥇 ", "🥈 ", "🥉 ", "", ""];
    P.top.forEach((a, i) => row(medal[i] + T("przRank", i + 1), T("przAmt", money(a)), i === 0));
    row(T("przRange", P.top.length + 1, P.restTo), T("przAmt", money(P.rest), true));
    row(T("przLucky", P.luckyN), T("przAmt", money(P.lucky), true));
  }

  // 切換語言：目前畫面立即換成另一種語言（不重播動畫、音效）
  let view = {}; // 目前畫面的資料，切換語言時用來重畫
  function setLang(l) {
    lang = l;
    try { localStorage.setItem("qp_lang", l); } catch {}
    applyStatic();
    applyTx(tx);
    if (myScore !== null) setScore(myScore);
    renderNote();
    $("#joinErr").textContent = "";
    const cur = document.querySelector("[data-screen]:not(.hidden)");
    const id = cur && cur.id;
    if (id === "sQuestion" && curQ) renderQuestionText(curQ);
    else if (id === "sReady" && curQ) renderReadyText(curQ);
    else if (id === "sResult" && view.r) showResult(view.r, view.nx, true);
    else if (id === "sFinal" && view.f) showFinal(view.f, true);
    else if (id === "sAnswered") $("#ansLine").textContent = pick(LINES[lang].wait);
    else if (id === "sWait" && view.wait) $("#waitText").textContent = T(view.wait);
    else if (id === "sError" && view.err) $("#errText").textContent = errText(view.err);
    nextNote("#lobbyNext", view.lobbyNx);
    nextNote("#rNext", view.nx);
  }
  $("#btnLang").addEventListener("click", () => setLang(EN() ? "zh" : "en"));

  // 手機預設靜音；按喇叭可開啟小音效
  function renderSnd() { $("#btnSnd").textContent = Sound.isOn() ? "🔊" : "🔇"; }
  $("#btnSnd").addEventListener("click", () => {
    Sound.enable(!Sound.isOn());
    try { localStorage.setItem("qp_snd", Sound.isOn() ? "1" : "0"); } catch {}
    renderSnd();
    renderMusic();
    if (Sound.isOn()) Sound.play("correct");
  });
  renderSnd();
  // 等待頁背景音樂：預設關閉，自己按才播；離開等待頁（遊戲開始）就自動停止
  function renderMusic() { $("#btnMusic").textContent = T(Sound.isLooping() ? "musicOff" : "musicOn"); }
  $("#btnMusic").addEventListener("click", () => {
    if (Sound.isLooping()) Sound.stopLoop();
    else { if (!Sound.isOn()) { Sound.enable(true); renderSnd(); } Sound.musicVolume(0.3); Sound.startLoop("lobby"); }
    renderMusic();
  });
  window.onScreen = (id) => { if (id !== "sLobby" && Sound.isLooping()) Sound.stopLoop(); if (id === "sLobby") renderMusic(); };
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

  function setTheme(cls) { app.classList.remove("result-ok", "result-bad"); if (cls) app.classList.add(cls); }
  function setScore(sc) { myScore = sc; const s = $("#hdrScore"); s.textContent = T("pts", sc); s.classList.remove("hidden"); }
  function stopTimers() { clearInterval(qTimer); clearInterval(readyTimer); }
  function replay(sel) { const e = $(sel); e.classList.remove("pop"); void e.offsetWidth; e.classList.add("pop"); }
  function nextNote(box, nx) {
    const b = $(box);
    const first = nx && !nx.w && nx.nw && nx.i === nx.nw; // 暖身後的第一題正式題
    const parts = [];
    if (first) parts.push(T("warmOver"));
    if (nx && !nx.w && nx.m > 1) parts.push(T("next", nx.m));
    b.textContent = parts.join("\n");
    b.style.whiteSpace = "pre-line";
    b.classList.toggle("hidden", !parts.length);
  }
  function renderNote() {
    $("#lobbyNote").textContent = note ? "📅 " + note : "";
    $("#lobbyNote").classList.toggle("hidden", !note);
  }

  function connect(p, name) {
    pin = p;
    show("sConnecting");
    if (conn) conn.close();
    conn = new Conn(pin, "player", {
      open: () => {
        const s = store(tokKey(pin));
        conn.send({ t: "join", name: name || (s && s.name) || "", tok: s && s.tok });
      },
      status: (ok) => $("#connBanner").classList.toggle("hidden", ok),
      msg: onMsg,
    });
    conn.open();
  }

  function onMsg(m) {
    switch (m.t) {
      case "hi":
        mode = m.mode;
        gotHi = true;
        myName = m.name;
        note = m.note || "";
        applyTx(m.tx);
        store(tokKey(pin), { tok: m.tok, name: m.name });
        store("qp_last", pin); // 之後只打開網址（沒有 ?pin=）也能自動回到這場遊戲
        $("#hdrName").textContent = m.name;
        setScore(m.sc);
        history.replaceState(null, "", "?pin=" + pin);
        if (m.ph === "q") { if (m.done) { curQ = m.q; answered(); } else showQuestion(m.q); }
        else if (m.ph === "rv") { if (m.rv) showResult(m.rv, m.nx); else waitScreen("waitNext"); }
        else if (m.ph === "end") { showFinal(m.fin); if (m.sv) openSurvey(true); }
        else {
          $("#lobbyName").textContent = m.name;
          renderNote();
          view.lobbyNx = m.nx && m.nx.i === 0 ? m.nx : null;
          nextNote("#lobbyNext", view.lobbyNx); setTheme(); show("sLobby");
        }
        break;
      case "q": showQuestion(m.q); break;
      case "ok": answered(); break;
      case "rv": showResult(m.rv, m.nx); break;
      case "nx":
        view.nx = m.nx; view.lobbyNx = m.nx;
        nextNote("#rNext", m.nx);
        nextNote("#lobbyNext", m.nx);
        if (m.nx && m.nx.m > 1) { buzz([60, 40, 60]); Sound.play("multiplier"); }
        break;
      case "fin": showFinal(m.fin); break;
      case "lucky":
        if (view.f) { view.f.lk = 1; view.f.pr = "bonus"; showFinal(view.f); buzz([80, 50, 80, 50, 200]); Sound.play("correct"); }
        break;
      case "sv": openSurvey(); break;
      case "pt": // 主持人公布參加獎
        view.f = m.fin; showFinal(m.fin, true);
        if (m.fin && m.fin.pr === "part") { buzz([80, 50, 80, 50, 200]); Sound.play("correct"); Confetti.rain(4); }
        break;
      case "tx":
        note = m.note || "";
        applyTx(m.tx);
        renderNote();
        break;
      case "err": onErr(m); break;
    }
  }

  function onErr(m) {
    if (m.code === "name") {
      conn.close();
      store(tokKey(pin), null);
      show("sJoin");
      $("#joinErr").textContent = errText(m);
      return;
    }
    if (FATAL.has(m.code)) {
      if (m.code !== "replaced") store(tokKey(pin), null);
      // 沒帶 PIN、自動回到上次的遊戲，但那場已經不在了（例如上一季的）：直接顯示加入畫面，不顯示錯誤
      if (fromLast && !gotHi && (m.code === "nopin" || m.code === "ended")) {
        store("qp_last", null);
        conn.close();
        $("#pin").value = "";
        show("sJoin");
        return;
      }
      stopTimers();
      setTheme();
      view.err = m;
      $("#errText").textContent = errText(m);
      show("sError");
    }
  }

  // ---------- 題目 ----------
  function showQuestion(q) {
    curQ = q;
    stopTimers();
    setTheme();
    const t0 = performance.now();
    if (q.lead > 300) showReady(q, t0);
    else openAnswers(q, t0);
  }

  function renderReadyText(q) {
    const v = hideValue(q) ? null : valueOf(q.v);
    $("#rdNo").textContent = qLabel(q, lang);
    $("#rdValue").textContent = v ? vName(v) : hideValue(q) ? T("picture") : T("ready");
    const mb = $("#rdMult"); mb.innerHTML = "";
    if (q.bx) mb.append(el("div", { class: "bonus-title", text: T("bonus2") }));
    if (q.mu) mb.append(el("div", { class: "pill", style: "margin-bottom:8px", text: T("multi") }));
    if (q.w) mb.append(el("span", { class: "mbanner warm", text: T("warm") }));
    else if (q.nw && q.i === q.nw) mb.append(el("div", { class: "pill", style: "margin-bottom:8px", text: T("warmGo") }));
    if (!q.w && q.m > 1) mb.append(el("span", { class: "mbanner", text: T("multBanner", q.m) }));
  }
  function showReady(q, t0) {
    const v = hideValue(q) ? null : valueOf(q.v);
    const pic = $("#rdPic");
    if (v) { pic.style.backgroundImage = `url("${v.mascot}")`; pic.classList.remove("hidden"); }
    else pic.classList.add("hidden");
    renderReadyText(q);
    if (q.bx) buzz([100, 60, 100, 60, 250]);
    else if (q.m > 1) buzz([80, 50, 80]);
    show("sReady");
    replay("#rdNo");
    let last = null;
    const tick = () => {
      const left = q.lead - (performance.now() - t0);
      const s = Math.ceil(left / 1000);
      if (s !== last && s > 0) { last = s; $("#rdNum").textContent = s; replay("#rdNum"); Sound.play("count"); }
      if (left <= 0) { clearInterval(readyTimer); Sound.play("go"); buzz(30); openAnswers(q, t0); }
    };
    tick();
    readyTimer = setInterval(tick, 100);
  }

  function renderQuestionText(q) {
    $("#qNo").textContent = qLabel(q, lang);
    const qt = $("#qText"); qt.innerHTML = "";
    if (q.im) qt.append(mascotPic(q.im.v, q.im.s, "qimg"));
    if (q.mu) qt.append(el("div", { class: "pill gold", style: "display:inline-block;margin-bottom:6px;font-size:.9rem", text: T("multi") }), el("br"));
    qt.append(qText(q));
    $("#answers").querySelectorAll("button .txt").forEach((s, i) => (s.textContent = oText(q, i)));
    const sb = $("#mSubmit"); if (sb) sb.textContent = T("submit");
  }
  let picked = new Set(); // 複選題目前選了哪些
  function openAnswers(q, t0) {
    const v = hideValue(q) ? null : valueOf(q.v);
    const tag = $("#qTag"); tag.innerHTML = "";
    if (v) tag.append(mascotImg(v, "mini"));
    if (q.w) tag.append("🤸");
    else if (q.m > 1) tag.append(`⚡×${q.m}`);
    const box = $("#answers");
    box.innerHTML = "";
    box.classList.toggle("two", q.o.length === 2);
    picked = new Set();
    q.o.forEach((_, i) => {
      const b = el("button", { class: optClass(i, q.o.length), type: "button" },
        el("span", { class: "letter", text: optLabel(i, q.o.length) }), q.oi ? mascotPic(q.oi[i], "head") : null, el("span", { class: "txt" }));
      b.addEventListener("click", () => (q.mu ? toggle(i, b) : answer(i)));
      box.append(b);
    });
    const old = $("#mSubmit"); if (old) old.remove();
    if (q.mu) box.after(el("button", { class: "btn gold msubmit", id: "mSubmit", type: "button", onclick: () => submitMulti() }));
    renderQuestionText(q);
    const endAt = t0 + q.rem, total = q.sec * 1000;
    if (endAt - performance.now() <= 0) { waitScreen("timeUp"); return; }
    show("sQuestion");
    let last = null;
    const tick = () => {
      const left = Math.max(0, endAt - performance.now());
      const s = Math.ceil(left / 1000);
      $("#qBar").style.width = (left / total) * 100 + "%";
      $("#qBar").style.background = s <= 5 ? "#FF5A6A" : "";
      if (s !== last) { last = s; $("#qTimer").textContent = s; if (s <= 3 && s > 0) Sound.play("tick"); }
      if (left <= 0) {
        clearInterval(qTimer);
        // 複選題時間到：已經選了就自動送出（後端有 0.5 秒寬限）
        if (q.mu && picked.size && conn.send({ t: "ans", q: q.i, c: [...picked] })) { answered(); return; }
        waitScreen("timeUpLook");
      }
    };
    tick();
    qTimer = setInterval(tick, 100);
  }

  function answer(i) {
    if (!curQ) return;
    if (conn.send({ t: "ans", q: curQ.i, c: i })) { buzz(40); answered(); }
    else toast(T("lostTap"));
  }
  function toggle(i, b) {
    if (picked.has(i)) picked.delete(i); else picked.add(i);
    b.classList.toggle("sel", picked.has(i));
    buzz(15);
  }
  function submitMulti() {
    if (!curQ) return;
    if (!picked.size) { toast(T("pickOne")); return; }
    if (conn.send({ t: "ans", q: curQ.i, c: [...picked].sort((x, y) => x - y) })) { buzz(40); answered(); }
    else toast(T("lostTap"));
  }
  function answered() {
    stopTimers();
    $("#ansLine").textContent = pick(LINES[lang].wait);
    show("sAnswered");
  }
  function waitScreen(key) { stopTimers(); setTheme(); view.wait = key; $("#waitText").textContent = T(key); show("sWait"); }

  // ---------- 結果 ----------
  // quiet = 只是切換語言重畫，不放彩帶和音效
  function showResult(r, nx, quiet) {
    stopTimers();
    view.r = r; view.nx = nx;
    setTheme(r.ok ? "result-ok" : "result-bad");
    setScore(r.sc);
    $("#rEmoji").textContent = r.ok ? (r.st >= 3 ? "🔥" : "🎉") : r.my === null ? "⏰" : "😵";
    $("#rTitle").textContent = r.ok ? T("ok") : r.my === null ? T("late") : T("bad");
    $("#rPts").textContent = r.w ? "" : "+" + r.pts;
    const tags = $("#rTags"); tags.innerHTML = "";
    if (r.w) {
      // 暖身題：只顯示對錯，不顯示分數與名次
      tags.append(el("span", { class: "pill warm", text: T("warm") }));
      $("#rRank").textContent = T("warmRank");
    } else {
      if (r.ok && r.m > 1) tags.append(el("span", { class: "pill gold", text: T("bonus", r.m) }));
      if (r.st >= 2) tags.append(el("span", { class: "pill", text: T("streak", r.st) }));
      tags.append(el("span", { class: "pill", text: T("total", r.sc) }));
      const chg = r.d > 0 ? T("up", r.d) : r.d < 0 ? T("down", -r.d) : "";
      $("#rRank").textContent = r.hr ? T("hideRank") : T("rank", r.rk, r.of, mode === "team") + chg; // 最後一題：名次保密
    }
    // 戲劇效果：衝上第一名／被超車（最後一題保密，不顯示）
    const dr = $("#rDrama");
    const king = !r.w && !r.hr && r.k1, passed = !r.w && !r.hr && !king && r.d < 0;
    dr.className = "drama" + (king ? " king" : passed ? " passed" : " hidden");
    dr.textContent = king ? T("k1") : passed ? T("passed", -r.d) : "";
    if (!quiet && king) { buzz([100, 60, 100, 60, 300]); Confetti.rain(3); }
    else if (!quiet && passed) buzz([250, 120, 250]);
    if (!quiet || !view.line || view.line.lang !== lang) {
      // 同一題切換語言時，換成同一句話的另一種語言
      const set = LINES[lang][r.ok ? "ok" : "bad"];
      const idx = quiet && view.line && view.line.ok === r.ok ? view.line.idx : (Math.random() * set.length) | 0;
      view.line = { lang, idx, ok: r.ok };
      const [line, lv] = set[idx];
      const rl = $("#rLine"); rl.innerHTML = "";
      if (valueOf(lv)) rl.append(mascotImg(valueOf(lv), "mascot-line"));
      rl.append(el("span", { text: line }));
    }
    $("#rAns").textContent = r.ok ? "" : T("answer", ansArr(r.a).map((j) => optLabel(j, r.no)).join(""), (EN() && r.ate) || r.at);
    const ex = $("#rEx"); ex.innerHTML = "";
    const exText = (EN() && r.exe) || r.ex;
    ex.classList.toggle("hidden", !exText);
    if (exText) ex.textContent = T("ex") + exText;
    nextNote("#rNext", nx);
    show("sResult");
    if (quiet) return;
    replay("#rEmoji"); replay("#rPts");
    if (r.ok) { Confetti.burst({ count: 80 }); Sound.play(r.st >= 3 ? "star" : "correct"); buzz([40, 30, 40]); }
    else { Sound.play("wrong"); buzz(200); }
  }

  function showFinal(f, quiet) {
    stopTimers();
    view.f = f;
    setTheme();
    const team = mode === "team";
    $("#fLabel").textContent = team ? T("myRankT") : T("myRank");
    $("#fRank").textContent = (f.rk === 1 ? "🥇 " : f.rk === 2 ? "🥈 " : f.rk === 3 ? "🥉 " : "") + T("fRank", f.rk);
    $("#fScore").textContent = T("fScore", f.sc, f.of, team);
    const win = f.rk <= (f.pz || 30);
    const P = window.PRIZES, amt = win ? window.prizeForRank(f.rk, f.pz) : 0;
    $("#fMsg").textContent = win && amt ? (f.rk <= P.top.length ? T("gotTop", f.rk, money(amt)) : T("gotWin", money(amt)))
      : win ? txt(tx, "win", lang).replace(/\{N\}/g, f.pz || 30)
      : f.lk ? T("gotLucky", money(P.lucky)) : f.pr === "part" ? T("gotPart", money(P.part)) : f.pr === "wait" ? T("waitPart") : txt(tx, "lose", lang);
    $("#fMsg").classList.toggle("pill", !!f.lk && !win);
    $("#fMsg").classList.toggle("gold", !!f.lk && !win);
    setScore(f.sc);
    show("sFinal");
    if (quiet) return;
    if (win || f.lk) Confetti.rain(4); else Confetti.burst({ count: 60 });
  }

  // ---------- 滿意度問卷（主持人頒獎後開啟；自動帶入加入時的名稱） ----------
  let svOn = false;
  function openSurvey(reconnect) {
    if (!window.surveyUrl("")) return;
    $("#fSurvey").classList.remove("hidden");
    // 重新連線時，如果先前已自己關掉問卷就不再跳出
    if (reconnect && store("qp_svx_" + pin)) return;
    if (svOn) return;
    svOn = true;
    const fr = $("#svFrame");
    if (!fr.src) fr.src = window.surveyUrl(myName, true);
    $("#svLink").href = window.surveyUrl(myName, false);
    $("#svBox").classList.remove("hidden");
    if (!reconnect) buzz([60, 40, 60]);
  }
  $("#fSurvey").addEventListener("click", () => { store("qp_svx_" + pin, null); openSurvey(); });
  $("#svClose").addEventListener("click", () => { svOn = false; $("#svBox").classList.add("hidden"); store("qp_svx_" + pin, 1); });

  // ---------- 加入 ----------
  $("#joinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const p = $("#pin").value.trim();
    const n = $("#name").value.trim();
    if (!/^\d{6}$/.test(p)) { $("#joinErr").textContent = T("badPin"); return; }
    if (!n) { $("#joinErr").textContent = T("noName"); return; }
    $("#joinErr").textContent = "";
    const s = store(tokKey(p));
    if (s && s.name !== n) store(tokKey(p), null);
    connect(p, n);
  });
  $("#errBack").addEventListener("click", () => { if (conn) conn.close(); show("sJoin"); });

  // 網址有 ?pin= 就用它；沒有的話，用這支手機上次加入的遊戲（有記住身分才會自動回去）
  const lastPin = (() => { const p = String(store("qp_last") || ""); return /^\d{6}$/.test(p) && store(tokKey(p)) ? p : ""; })();
  const urlPin = (params.get("pin") || "").replace(/\D/g, "").slice(0, 6) || lastPin;
  fromLast = !params.get("pin") && !!lastPin;
  if (urlPin) $("#pin").value = urlPin;
  applyStatic();
  applyTx({});
  // 從 QR code 進來：先抓這場遊戲的名稱與說明（加入前就顯示）
  if (urlPin) fetch(`${API}/api/games/${urlPin}/info`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && d.tx && !gotHi) applyTx(d.tx); }).catch(() => {});
  if (urlPin && store(tokKey(urlPin))) connect(urlPin, "");
  else { show("sJoin"); (urlPin ? $("#name") : $("#pin")).focus(); }
})();
