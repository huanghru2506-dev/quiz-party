// 玩家頁
(() => {
  const params = new URLSearchParams(location.search);
  let conn = null, pin = "", me = null, mode = "solo", curQ = null;
  const timer = new Countdown((s) => { $("#qTimer").textContent = s; });
  const tokKey = (p) => "qp_player_" + p;
  const app = $("#app");

  function setTheme(cls) { app.classList.remove("result-ok", "result-bad"); if (cls) app.classList.add(cls); }
  function setScore(sc) { const s = $("#hdrScore"); s.textContent = sc + " 分"; s.classList.remove("hidden"); }

  function connect(p, name) {
    pin = p;
    const saved = store(tokKey(pin));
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
        me = { name: m.name };
        mode = m.mode;
        store(tokKey(pin), { tok: m.tok, name: m.name });
        $("#hdrName").textContent = m.name;
        setScore(m.sc);
        history.replaceState(null, "", "?pin=" + pin);
        if (m.ph === "q") { if (m.done) { curQ = m.q; show("sAnswered"); } else showQuestion(m.q); }
        else if (m.ph === "rv") { if (m.rv) showResult(m.rv); else waitScreen("請看大螢幕，下一題即將開始"); }
        else if (m.ph === "end") showFinal(m.fin);
        else { $("#lobbyName").textContent = m.name; setTheme(); show("sLobby"); }
        break;
      case "q": showQuestion(m.q); break;
      case "ok": timer.stop(); show("sAnswered"); break;
      case "rv": showResult(m.rv); break;
      case "fin": showFinal(m.fin); break;
      case "err": onErr(m); break;
    }
  }

  function onErr(m) {
    if (m.code === "name") {
      // 暱稱重複：回到加入畫面
      conn.close();
      store(tokKey(pin), null);
      show("sJoin");
      $("#joinErr").textContent = m.msg;
      return;
    }
    if (FATAL.has(m.code)) {
      if (m.code !== "replaced") store(tokKey(pin), null);
      timer.stop();
      setTheme();
      $("#errText").textContent = m.msg;
      show("sError");
    }
  }

  function showQuestion(q) {
    curQ = q;
    setTheme();
    $("#qNo").textContent = `第 ${q.i + 1} / ${q.n} 題`;
    $("#qText").textContent = q.q;
    const box = $("#answers");
    box.innerHTML = "";
    box.classList.toggle("two", q.o.length === 2);
    q.o.forEach((text, i) => {
      const b = el("button", { class: optClass(i, q.o.length), type: "button" },
        el("span", { class: "letter", text: optLabel(i, q.o.length) }),
        el("span", { text }));
      b.addEventListener("click", () => answer(i));
      box.append(b);
    });
    if (q.rem <= 0) { waitScreen("時間到"); return; }
    timer.start(q.rem);
    show("sQuestion");
  }

  function answer(i) {
    if (!curQ) return;
    if (conn.send({ t: "ans", q: curQ.i, c: i })) {
      if (navigator.vibrate) navigator.vibrate(40);
      show("sAnswered");
    } else toast("連線中斷，請稍候再按");
  }

  function waitScreen(text) { setTheme(); $("#waitText").textContent = text; show("sWait"); }

  function showResult(r) {
    timer.stop();
    setTheme(r.ok ? "result-ok" : "result-bad");
    setScore(r.sc);
    $("#rTitle").textContent = r.ok ? "答對了！" : (r.my === null ? "時間到" : "答錯了");
    $("#rPts").textContent = "+" + r.pts;
    const st = $("#rStreak");
    st.textContent = r.st >= 2 ? `連續答對 ${r.st} 題 🔥` : `總分 ${r.sc}`;
    $("#rRank").textContent = `目前第 ${r.rk} 名（共 ${r.of} ${mode === "team" ? "桌" : "人"}）`;
    $("#rAns").textContent = r.ok ? "" : `正確答案：${optLabel(r.a, r.no)}　${r.at}`;
    show("sResult");
  }

  function showFinal(f) {
    timer.stop();
    setTheme();
    $("#fLabel").textContent = mode === "team" ? "你們這桌的名次" : "你的名次";
    $("#fRank").textContent = `第 ${f.rk} 名`;
    $("#fScore").textContent = `${f.sc} 分（共 ${f.of} ${mode === "team" ? "桌" : "人"}）`;
    $("#fMsg").textContent = f.rk <= 3 ? "恭喜得獎！請看大螢幕 🎉" : "謝謝參加，祝壽星生日快樂！";
    setScore(f.sc);
    show("sFinal");
  }

  // 加入表單
  $("#joinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const p = $("#pin").value.trim();
    const n = $("#name").value.trim();
    if (!/^\d{6}$/.test(p)) { $("#joinErr").textContent = "PIN 是 6 位數字"; return; }
    if (!n) { $("#joinErr").textContent = "請輸入暱稱"; return; }
    $("#joinErr").textContent = "";
    // 換了暱稱就當成新玩家
    const s = store(tokKey(p));
    if (s && s.name !== n) store(tokKey(p), null);
    connect(p, n);
  });
  $("#errBack").addEventListener("click", () => { if (conn) conn.close(); show("sJoin"); });

  // 啟動：網址帶 PIN 就先填好；有存過的身分就自動重連
  const urlPin = (params.get("pin") || "").replace(/\D/g, "").slice(0, 6);
  if (urlPin) $("#pin").value = urlPin;
  if (params.get("mode") === "team") $("#name").placeholder = "桌號／隊名";
  if (urlPin && store(tokKey(urlPin))) connect(urlPin, "");
  else { show("sJoin"); (urlPin ? $("#name") : $("#pin")).focus(); }
})();
