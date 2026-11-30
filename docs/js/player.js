// 玩家頁
(() => {
  const params = new URLSearchParams(location.search);
  let conn = null, pin = "", mode = "solo", curQ = null, qTimer = null, readyTimer = null;
  const tokKey = (p) => "qp_player_" + p;
  const app = $("#app");

  // [文字, 搭配的核心價值角色（0–3，-1 = 不放圖）]
  const OK_LINES = [["海豚等級的速度！", 0], ["執行力滿分！", 1], ["當責擔當就是你！", 2], ["學無止境，越來越強！", 3], ["太神啦！✨", -1], ["壽星都要嫉妒了！🎂", -1]];
  const BAD_LINES = [["寄居蟹也是換了好幾個殼才長大的", 3], ["鮭魚也是逆流而上！下一題扳回來", 1], ["沒關係，企鵝會守護你的分數", 2], ["深呼吸，下一題海豚速度衝！", 0]];
  const WAIT_LINES = ["手速驚人！", "看看大家怎麼選…", "心跳加速中…", "等待揭曉！"];
  document.querySelectorAll(".mascot-row").forEach((r) => VALUES.forEach((v) => r.append(mascotImg(v))));

  // 主持人可修改的畫面文字
  let tx = {}, gotHi = false;
  function applyTx(t) {
    tx = t || {};
    const title = txt(tx, "title");
    document.title = title;
    $("#joinTitle").textContent = title;
    if (!gotHi) $("#hdrName").textContent = title; // 加入後左上角改顯示自己的暱稱
    $("#name").placeholder = params.get("mode") === "team" ? "桌號／隊名" : txt(tx, "namePh");
    $("#joinTip").textContent = txt(tx, "tip");
    $("#lobbyMsg").textContent = txt(tx, "lobby");
  }

  // 手機預設靜音；按喇叭可開啟小音效
  function renderSnd() { $("#btnSnd").textContent = Sound.isOn() ? "🔊" : "🔇"; }
  $("#btnSnd").addEventListener("click", () => {
    Sound.enable(!Sound.isOn());
    try { localStorage.setItem("qp_snd", Sound.isOn() ? "1" : "0"); } catch {}
    renderSnd();
    if (Sound.isOn()) Sound.play("correct");
  });
  renderSnd();
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

  function setTheme(cls) { app.classList.remove("result-ok", "result-bad"); if (cls) app.classList.add(cls); }
  function setScore(sc) { const s = $("#hdrScore"); s.textContent = sc + " 分"; s.classList.remove("hidden"); }
  function stopTimers() { clearInterval(qTimer); clearInterval(readyTimer); }
  function replay(sel) { const e = $(sel); e.classList.remove("pop"); void e.offsetWidth; e.classList.add("pop"); }
  function nextNote(box, nx) {
    const b = $(box);
    if (nx && nx.m > 1) {
      b.textContent = `⚡ 下一題是 ×${nx.m} ${nx.m === 2 ? "雙倍" : "三倍"}分數！準備搶分！`;
      b.classList.remove("hidden");
    } else b.classList.add("hidden");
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
        applyTx(m.tx);
        store(tokKey(pin), { tok: m.tok, name: m.name });
        $("#hdrName").textContent = m.name;
        setScore(m.sc);
        history.replaceState(null, "", "?pin=" + pin);
        if (m.ph === "q") { if (m.done) { curQ = m.q; answered(); } else showQuestion(m.q); }
        else if (m.ph === "rv") { if (m.rv) showResult(m.rv, m.nx); else waitScreen("請看大螢幕，下一題即將開始"); }
        else if (m.ph === "end") showFinal(m.fin);
        else {
          $("#lobbyName").textContent = m.name;
          $("#lobbyNote").textContent = m.note ? "📅 " + m.note : "";
          $("#lobbyNote").classList.toggle("hidden", !m.note); nextNote("#lobbyNext", m.nx && m.nx.i === 0 ? m.nx : null); setTheme(); show("sLobby"); }
        break;
      case "q": showQuestion(m.q); break;
      case "ok": answered(); break;
      case "rv": showResult(m.rv, m.nx); break;
      case "nx":
        nextNote("#rNext", m.nx);
        nextNote("#lobbyNext", m.nx);
        if (m.nx && m.nx.m > 1) { buzz([60, 40, 60]); Sound.play("multiplier"); }
        break;
      case "fin": showFinal(m.fin); break;
      case "tx":
        applyTx(m.tx);
        $("#lobbyNote").textContent = m.note ? "📅 " + m.note : "";
        $("#lobbyNote").classList.toggle("hidden", !m.note);
        break;
      case "err": onErr(m); break;
    }
  }

  function onErr(m) {
    if (m.code === "name") {
      conn.close();
      store(tokKey(pin), null);
      show("sJoin");
      $("#joinErr").textContent = m.msg;
      return;
    }
    if (FATAL.has(m.code)) {
      if (m.code !== "replaced") store(tokKey(pin), null);
      stopTimers();
      setTheme();
      $("#errText").textContent = m.msg;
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

  function showReady(q, t0) {
    const v = valueOf(q.v);
    $("#rdNo").textContent = `第 ${q.i + 1} / ${q.n} 題`;
    const pic = $("#rdPic");
    if (v) { pic.style.backgroundImage = `url("${v.mascot}")`; pic.classList.remove("hidden"); }
    else pic.classList.add("hidden");
    $("#rdValue").textContent = v ? v.name : "準備好了嗎？";
    const mb = $("#rdMult"); mb.innerHTML = "";
    if (q.m > 1) { mb.append(el("span", { class: "mbanner", text: `⚡ ×${q.m} 分數 ⚡` })); buzz([80, 50, 80]); }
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

  function openAnswers(q, t0) {
    $("#qNo").textContent = `第 ${q.i + 1} / ${q.n} 題`;
    const v = valueOf(q.v);
    const tag = $("#qTag"); tag.innerHTML = "";
    if (v) tag.append(mascotImg(v, "mini"));
    if (q.m > 1) tag.append(`⚡×${q.m}`);
    $("#qText").textContent = q.q;
    const box = $("#answers");
    box.innerHTML = "";
    box.classList.toggle("two", q.o.length === 2);
    q.o.forEach((text, i) => {
      const b = el("button", { class: optClass(i, q.o.length), type: "button" },
        el("span", { class: "letter", text: optLabel(i, q.o.length) }), el("span", { text }));
      b.addEventListener("click", () => answer(i));
      box.append(b);
    });
    const endAt = t0 + q.rem, total = q.sec * 1000;
    if (endAt - performance.now() <= 0) { waitScreen("時間到"); return; }
    show("sQuestion");
    let last = null;
    const tick = () => {
      const left = Math.max(0, endAt - performance.now());
      const s = Math.ceil(left / 1000);
      $("#qBar").style.width = (left / total) * 100 + "%";
      $("#qBar").style.background = s <= 5 ? "#FF5A6A" : "";
      if (s !== last) { last = s; $("#qTimer").textContent = s; if (s <= 3 && s > 0) Sound.play("tick"); }
      if (left <= 0) { clearInterval(qTimer); waitScreen("時間到！看大螢幕揭曉 👀"); }
    };
    tick();
    qTimer = setInterval(tick, 100);
  }

  function answer(i) {
    if (!curQ) return;
    if (conn.send({ t: "ans", q: curQ.i, c: i })) { buzz(40); answered(); }
    else toast("連線中斷，請稍候再按");
  }
  function answered() {
    stopTimers();
    $("#ansLine").textContent = pick(WAIT_LINES);
    show("sAnswered");
  }
  function waitScreen(text) { stopTimers(); setTheme(); $("#waitText").textContent = text; show("sWait"); }

  // ---------- 結果 ----------
  function showResult(r, nx) {
    stopTimers();
    setTheme(r.ok ? "result-ok" : "result-bad");
    setScore(r.sc);
    $("#rEmoji").textContent = r.ok ? (r.st >= 3 ? "🔥" : "🎉") : r.my === null ? "⏰" : "😵";
    $("#rTitle").textContent = r.ok ? "答對了！" : r.my === null ? "時間到" : "答錯了";
    $("#rPts").textContent = "+" + r.pts;
    replay("#rEmoji"); replay("#rPts");
    const tags = $("#rTags"); tags.innerHTML = "";
    if (r.ok && r.m > 1) tags.append(el("span", { class: "pill gold", text: `⚡ ×${r.m} 加倍！` }));
    if (r.st >= 2) tags.append(el("span", { class: "pill", text: `🔥 連對 ${r.st} 題` }));
    tags.append(el("span", { class: "pill", text: `總分 ${r.sc}` }));
    const chg = r.d > 0 ? `　▲ 上升 ${r.d} 名` : r.d < 0 ? `　▼ ${-r.d}` : "";
    $("#rRank").textContent = `第 ${r.rk} 名（共 ${r.of} ${mode === "team" ? "桌" : "人"}）${chg}`;
    const [line, lv] = pick(r.ok ? OK_LINES : BAD_LINES);
    const rl = $("#rLine"); rl.innerHTML = "";
    if (valueOf(lv)) rl.append(mascotImg(valueOf(lv), "mascot-line"));
    rl.append(el("span", { text: line }));
    $("#rAns").textContent = r.ok ? "" : `正確答案：${optLabel(r.a, r.no)}　${r.at}`;
    nextNote("#rNext", nx);
    show("sResult");
    if (r.ok) { Confetti.burst({ count: 80 }); Sound.play("correct"); buzz([40, 30, 40]); }
    else { Sound.play("wrong"); buzz(200); }
  }

  function showFinal(f) {
    stopTimers();
    setTheme();
    $("#fLabel").textContent = mode === "team" ? "你們這桌的名次" : "你的名次";
    $("#fRank").textContent = (f.rk === 1 ? "🥇 " : f.rk === 2 ? "🥈 " : f.rk === 3 ? "🥉 " : "") + `第 ${f.rk} 名`;
    $("#fScore").textContent = `${f.sc} 分（共 ${f.of} ${mode === "team" ? "桌" : "人"}）`;
    const win = f.rk <= (f.pz || 30);
    $("#fMsg").textContent = f.rk <= 3 ? "🏆 恭喜得獎！請看大螢幕" : win ? txt(tx, "win").replace(/\{N\}/g, f.pz || 30) : txt(tx, "lose");
    setScore(f.sc);
    show("sFinal");
    if (win) Confetti.rain(4); else Confetti.burst({ count: 60 });
  }

  // ---------- 加入 ----------
  $("#joinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const p = $("#pin").value.trim();
    const n = $("#name").value.trim();
    if (!/^\d{6}$/.test(p)) { $("#joinErr").textContent = "PIN 是 6 位數字"; return; }
    if (!n) { $("#joinErr").textContent = "請輸入暱稱"; return; }
    $("#joinErr").textContent = "";
    const s = store(tokKey(p));
    if (s && s.name !== n) store(tokKey(p), null);
    connect(p, n);
  });
  $("#errBack").addEventListener("click", () => { if (conn) conn.close(); show("sJoin"); });

  const urlPin = (params.get("pin") || "").replace(/\D/g, "").slice(0, 6);
  if (urlPin) $("#pin").value = urlPin;
  applyTx({});
  // 從 QR code 進來：先抓這場遊戲的名稱與說明（加入前就顯示）
  if (urlPin) fetch(`${API}/api/games/${urlPin}/info`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && d.tx && !gotHi) applyTx(d.tx); }).catch(() => {});
  if (urlPin && store(tokKey(urlPin))) connect(urlPin, "");
  else { show("sJoin"); (urlPin ? $("#name") : $("#pin")).focus(); }
})();
