// 主持人頁
(() => {
  let questions = null, conn = null, game = null; // game = { pin, hostKey, mode }
  const players = new Map(); // id -> name
  let curQ = null;
  const clock = new Countdown((s) => { $("#clock").textContent = s; });
  const HOST_KEY = "qp_host";

  // ---------- 建立遊戲 ----------
  try { $("#pw").value = sessionStorage.getItem("qp_pw") || ""; } catch {}
  const defSec = () => Number($("#defSec").value) || 20;

  function setQuestions(res) {
    $("#qErr").textContent = res.errors.slice(0, 5).join("；") + (res.errors.length > 5 ? `…（共 ${res.errors.length} 個問題）` : "");
    questions = res.errors.length ? null : res.questions;
    const box = $("#qList");
    box.innerHTML = "";
    if (res.questions.length) {
      const t = el("table", {}, el("tr", {}, el("th", { text: "#" }), el("th", { text: "題目" }), el("th", { text: "選項" }), el("th", { text: "秒" })));
      res.questions.forEach((q, i) => {
        const opts = el("td");
        q.o.forEach((o, j) => opts.append(el("span", { class: j === q.a ? "ans" : "", text: `${optLabel(j, q.o.length)}. ${o}${j === q.a ? " ✔" : ""}　` })));
        t.append(el("tr", {}, el("td", { text: i + 1 }), el("td", { text: q.q }), opts, el("td", { text: q.sec })));
      });
      box.append(t);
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
    const pw = $("#pw").value;
    if (!pw) { $("#createErr").textContent = "請輸入主持人密碼"; return; }
    const mode = document.querySelector("input[name=mode]:checked").value;
    $("#btnCreate").disabled = true;
    $("#createErr").textContent = "";
    try {
      const r = await fetch(API + "/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + pw },
        body: JSON.stringify({ mode, streak: $("#streak").checked, questions }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "建立失敗（" + r.status + "）");
      try { sessionStorage.setItem("qp_pw", pw); } catch {}
      game = { pin: data.pin, hostKey: data.hostKey, mode };
      store(HOST_KEY, game);
      startHost();
    } catch (err) {
      $("#createErr").textContent = err.message === "Failed to fetch" ? "連不上後端，請確認網路或後端網址設定" : err.message;
    } finally {
      $("#btnCreate").disabled = !questions;
    }
  });

  // 上一場還沒結束 → 可回到遊戲
  const saved = store(HOST_KEY);
  if (saved && saved.pin) {
    $("#resumePin").textContent = saved.pin;
    $("#resumeBox").classList.remove("hidden");
  }
  $("#btnResume").addEventListener("click", () => { game = saved; startHost(); });
  $("#btnForget").addEventListener("click", () => { store(HOST_KEY, null); $("#resumeBox").classList.add("hidden"); });

  // ---------- 連線 ----------
  function startHost() {
    $("#btnPlayers").classList.remove("hidden");
    $("#btnEnd").classList.remove("hidden");
    renderLobbyInfo();
    show("sLobby");
    conn = new Conn(game.pin, "host", {
      open: () => conn.send({ t: "host", key: game.hostKey }),
      status: (ok) => $("#connState").classList.toggle("hidden", ok),
      msg: onMsg,
    });
    conn.open();
  }

  function onMsg(m) {
    switch (m.t) {
      case "st": // 完整狀態（剛連上或重新連線）
        game.mode = m.mode;
        players.clear();
        m.players.forEach((p) => players.set(p.id, p.n));
        renderPlayers();
        renderLobbyInfo();
        if (m.ph === "question") showQuestion(m.q, m.ac);
        else if (m.ph === "reveal") showReveal(m.rv);
        else if (m.ph === "end") showFinal(m.fin);
        else show("sLobby");
        break;
      case "pj": players.set(m.p.id, m.p.n); renderPlayers(m.p); break;
      case "pl": players.delete(m.id); renderPlayers(); break;
      case "q": showQuestion(m.q, m.ac); break;
      case "ac": $("#aCount").textContent = m.n; break;
      case "rv": showReveal(m.rv); break;
      case "fin": showFinal(m.fin); break;
      case "err":
        toast(m.msg, 5000);
        if (m.code === "auth" || m.code === "nopin" || m.code === "ended") {
          store(HOST_KEY, null);
          setTimeout(() => location.reload(), 2500);
        }
        break;
    }
  }

  // ---------- 畫面 ----------
  const unit = () => (game.mode === "team" ? "桌" : "人");

  function renderLobbyInfo() {
    const url = new URL("index.html", location.href);
    url.search = "?pin=" + game.pin + (game.mode === "team" ? "&mode=team" : "");
    $("#pinBig").textContent = game.pin;
    $("#joinUrl").textContent = url.host + url.pathname.replace(/index\.html$/, "");
    const qr = $("#qr");
    qr.innerHTML = "";
    if (window.QRCode) new QRCode(qr, { text: url.href, width: 300, height: 300, colorDark: "#1B2840", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.M });
    else qr.textContent = "（QR code 載入失敗，請用上面的網址）";
  }

  let chipTimer = null;
  function renderPlayers(added) {
    $("#pCount").textContent = players.size;
    $("#pUnit").textContent = unit() + "已加入";
    $("#dCount").textContent = players.size;
    $("#btnStart").disabled = players.size === 0;
    // 400 人連續加入時，合併成每 300ms 重畫一次
    if (added && chipTimer) return;
    clearTimeout(chipTimer);
    chipTimer = setTimeout(() => {
      chipTimer = null;
      const box = $("#chips");
      box.innerHTML = "";
      const names = [...players.entries()].reverse().slice(0, 300);
      for (const [id, n] of names) box.append(el("button", { class: "chip", text: n, title: "點一下移出", onclick: () => kick(id, n) }));
      if (players.size > 300) box.append(el("span", { class: "muted", text: `…還有 ${players.size - 300} ${unit()}` }));
      renderDrawer();
    }, 300);
  }

  function kick(id, name) {
    if (confirm(`要把「${name}」移出遊戲嗎？`)) conn.send({ t: "kick", id });
  }

  function renderOpts(box, q, correct) {
    box.innerHTML = "";
    q.o.forEach((text, i) => {
      const d = el("div", { class: "opt " + optClass(i, q.o.length) + (correct !== undefined && i !== correct ? " dim" : "") },
        el("span", { class: "letter", text: optLabel(i, q.o.length) }), el("span", { text }));
      if (correct === i) d.append(el("span", { class: "tick", text: "✔" }));
      box.append(d);
    });
  }

  function showQuestion(q, ac) {
    curQ = q;
    $("#qNo").textContent = `第 ${q.i + 1} / ${q.n} 題`;
    $("#qTitle").textContent = q.q;
    $("#aCount").textContent = ac || 0;
    renderOpts($("#qOpts"), q);
    clock.start(q.rem);
    show("sQuestion");
  }

  function showReveal(rv) {
    clock.stop();
    $("#rNo").textContent = `第 ${rv.qi + 1} / ${rv.n} 題・答案`;
    $("#rTitle").textContent = rv.q;
    $("#btnNext").textContent = rv.last ? "看最終結果 🏆" : "下一題";
    const q = { o: rv.o };
    renderOpts($("#rOpts"), q, rv.a);
    const max = Math.max(1, ...rv.cnt);
    const bars = $("#bars");
    bars.innerHTML = "";
    rv.cnt.forEach((c, i) => {
      const fill = el("div", { class: "fill " + optClass(i, rv.o.length) });
      fill.style.height = "0%";
      bars.append(el("div", { class: "bar" }, el("div", { class: "num", text: c }), fill,
        el("div", { class: "lab", text: optLabel(i, rv.o.length) + (i === rv.a ? " ✔" : "") })));
      requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.height = (c / max) * 82 + "%"; }));
    });
    renderBoard($("#top5"), rv.top, 0);
    show("sReveal");
  }

  function renderBoard(ol, list, offset) {
    ol.innerHTML = "";
    list.forEach((p, i) => ol.append(el("li", {}, el("span", { class: "rk", text: offset + i + 1 }), el("span", { class: "nm", text: p.n }), el("span", { text: p.s }))));
    if (!list.length && offset === 0) ol.append(el("li", {}, el("span", { class: "nm muted", text: "還沒有人得分" })));
  }

  function showFinal(fin) {
    clock.stop();
    const pod = $("#podium");
    pod.innerHTML = "";
    const order = [1, 0, 2]; // 2 名、1 名、3 名
    for (const idx of order) {
      const p = fin.top[idx];
      if (!p) continue;
      pod.append(el("div", { class: "step p" + (idx + 1) },
        el("div", { class: "who", text: p.n }), el("div", { class: "pts", text: p.s + " 分" }),
        el("div", { class: "block", text: idx + 1 })));
    }
    renderBoard($("#rest"), fin.top.slice(3), 3);
    $("#btnEnd").classList.add("hidden");
    store(HOST_KEY, null);
    show("sFinal");
  }

  // ---------- 按鈕 ----------
  $("#btnStart").addEventListener("click", () => conn.send({ t: "start" }));
  $("#btnReveal").addEventListener("click", () => conn.send({ t: "reveal" }));
  $("#btnNext").addEventListener("click", () => conn.send({ t: "next" }));
  $("#btnEnd").addEventListener("click", () => { if (confirm("確定要結束遊戲並公布名次嗎？")) conn.send({ t: "end" }); });
  $("#btnNew").addEventListener("click", () => { if (conn) conn.close(); location.reload(); });
  $("#btnFull").addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  });
  // 鍵盤：空白鍵 = 開始 / 顯示答案 / 下一題（方便用簡報筆）
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || !conn || !$("#drawer").classList.contains("hidden")) return;
    if (e.key !== " " && e.key !== "PageDown" && e.key !== "ArrowRight") return;
    e.preventDefault();
    if (!$("#sLobby").classList.contains("hidden") && players.size) conn.send({ t: "start" });
    else if (!$("#sQuestion").classList.contains("hidden")) conn.send({ t: "reveal" });
    else if (!$("#sReveal").classList.contains("hidden")) conn.send({ t: "next" });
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

  show("sSetup");
})();
