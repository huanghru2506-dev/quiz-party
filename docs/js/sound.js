// 原創音效：全部用 Web Audio API 即時合成，沒有任何音樂檔
const Sound = (() => {
  let ctx = null, master = null, musicGain = null, enabled = false;
  let loop = null, step = 0, nextTime = 0, timer = null;
  const midi = (n) => 440 * 2 ** ((n - 69) / 12);

  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.7;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 8; // 多個音疊在一起時不爆音
    master.connect(comp); comp.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.45; musicGain.connect(master);
  }
  function enable(on) {
    enabled = on;
    if (on) { if (!ctx) init(); ctx.resume(); }
    else stopLoop(0.05);
  }
  const isOn = () => enabled;

  function tone(freq, t, dur, { type = "triangle", vol = 0.25, slide = 0, out = master, attack = 0.005 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  let noiseBuf = null;
  function noise(t, dur, { vol = 0.2, hp = 6000, out = master } = {}) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = "highpass"; f.frequency.value = hp;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 0.05);
  }
  function kick(t, out = master) { tone(150, t, 0.18, { type: "sine", vol: 0.6, slide: 0.3, out }); }

  // 8-bit 小工具：seq = [[音高, 開始秒, 長度], …]，用方波彈出來
  function chip(seq, { vol = 0.13, type = "square", at = 0, slide = 0 } = {}) {
    const t = ctx.currentTime + at;
    if (type === "square") vol *= 2.4;
    seq.forEach(([n, s, d]) => tone(midi(n), t + s, d, { type, vol, slide }));
  }
  const run = (notes, gap, dur) => notes.map((n, i) => [n, i * gap, dur]); // 連續音
  // ---------- 音效變化版（每次輪流播，不會一直重複同一種） ----------
  const up = (notes, gap, dur, add, at) => run(notes, gap, dur).map(([n, s, d]) => [n + add, s + at, d]);
  const VAR = {
    ready: [ // 每題開場
      () => { const t = ctx.currentTime; noise(t, 0.4, { vol: 0.25, hp: 1500 }); tone(300, t, 0.4, { type: "sine", vol: 0.15, slide: 3 }); },
      () => chip([[62, 0, 0.08], [69, 0.1, 0.08], [74, 0.2, 0.25]]), // 登場
      () => { const t = ctx.currentTime; [0, 0.28].forEach((s, i) => tone(240 + i * 60, t + s, 0.24, { type: "square", vol: 0.28, slide: 3.2 })); }, // 跳、跳
      () => { for (let k = 0; k < 3; k++) tone(190, ctx.currentTime + k * 0.17, 0.15, { type: "square", vol: 0.28, slide: 0.35 }); }, // 鑽進水管
      () => { tone(180, ctx.currentTime, 0.3, { type: "square", vol: 0.25, slide: 4 }); chip([[86, 0.3, 0.2]]); }, // 彈跳
      () => chip([[78, 0, 0.05], [73, 0.07, 0.05], [78, 0.14, 0.05], [81, 0.21, 0.22]]), // 開門
      () => { chip(run([50, 57, 62, 66, 69], 0.06, 0.08), { vol: 0.12 }); noise(ctx.currentTime + 0.3, 0.3, { vol: 0.2, hp: 3000 }); }, // 鑽水管
      () => { [0, 0.16, 0.32].forEach((s) => kick(ctx.currentTime + s)); chip([[57, 0.48, 0.3], [64, 0.48, 0.3]]); }, // 鼓聲進場
    ],
    multiplier: [ // 加倍題警報
      () => { const t = ctx.currentTime; tone(200, t, 0.6, { type: "sawtooth", vol: 0.15, slide: 6 }); chip(run([84, 88, 91, 96], 0.05, 0.3), { vol: 0.1, at: 0.5 }); kick(t + 0.5); noise(t + 0.5, 0.5, { vol: 0.2 }); },
      () => { chip([0, 1, 2].flatMap((k) => [[81, k * 0.3, 0.13], [74, k * 0.3 + 0.15, 0.13]])); chip([[86, 0.92, 0.4], [82, 0.92, 0.4]], { vol: 0.1 }); kick(ctx.currentTime + 0.92); },
      () => { chip(run([60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71], 0.055, 0.06)); chip([[84, 0.7, 0.4], [78, 0.7, 0.4]], { vol: 0.1 }); kick(ctx.currentTime + 0.7); },
    ],
    hurry: [ // 快沒時間了！
      () => chip([[83, 0, 0.07], [83, 0.1, 0.07], [83, 0.2, 0.07], [87, 0.32, 0.07], [87, 0.42, 0.07], [87, 0.52, 0.07], [90, 0.64, 0.22]], { vol: 0.15 }),
      () => chip([0, 1, 2, 3].flatMap((k) => [[76 + k * 2, k * 0.16, 0.07], [70 + k * 2, k * 0.16 + 0.08, 0.07]]), { vol: 0.15 }),
      () => chip([[88, 0, 0.1], [82, 0.12, 0.1], [88, 0.24, 0.1], [82, 0.36, 0.1], [92, 0.5, 0.25]], { vol: 0.15 }),
    ],
    star: [ // 一半以上答對／連對 3 題
      () => chip([...run([74, 78, 81, 86], 0.06, 0.07), ...up([74, 78, 81, 86], 0.06, 0.07, 2, 0.26), ...up([74, 78, 81, 86], 0.06, 0.07, 4, 0.52), [93, 0.8, 0.45]]),
      () => { chip([[72, 0, 0.1], [72, 0.12, 0.05], [79, 0.2, 0.1], [77, 0.32, 0.1], [81, 0.44, 0.4]]); chip([[48, 0, 0.18], [53, 0.2, 0.2], [41, 0.44, 0.4]], { type: "triangle", vol: 0.3 }); },
      () => { for (let k = 0; k < 3; k++) chip(run([80, 85, 89, 85], 0.05, 0.06).map(([n, s, d]) => [n + k, s + k * 0.22, d])); chip([[92, 0.68, 0.4], [87, 0.68, 0.4]], { vol: 0.09 }); },
      () => chip([[67, 0, 0.08], [71, 0.09, 0.08], [74, 0.18, 0.08], [71, 0.27, 0.08], [74, 0.36, 0.08], [79, 0.45, 0.08], [83, 0.54, 0.4]]),
    ],
    perfect: [ // 八成以上答對：大滿貫
      () => { const t = ctx.currentTime; chip(run([67, 71, 74, 79, 83, 86, 91], 0.07, 0.09)); chip([[83, 0.52, 0.9], [86, 0.52, 0.9], [91, 0.52, 0.9]], { vol: 0.09 }); kick(t + 0.52); noise(t + 0.52, 0.8, { vol: 0.25 }); },
      () => { const t = ctx.currentTime; chip([[76, 0, 0.1], [76, 0.14, 0.1], [80, 0.28, 0.1], [83, 0.42, 0.1], [80, 0.56, 0.1], [88, 0.7, 0.8]]); chip([[40, 0, 0.25], [45, 0.28, 0.25], [47, 0.56, 0.12], [40, 0.7, 0.8]], { type: "triangle", vol: 0.3 }); kick(t + 0.7); noise(t + 0.7, 0.7, { vol: 0.22 }); },
    ],
    wipeout: [ // 不到兩成答對：全軍覆沒
      () => { const t = ctx.currentTime; chip(run([72, 71, 70, 69, 68, 67, 66, 65, 64, 63, 62, 61], 0.06, 0.07)); chip([[48, 0.8, 0.25], [47, 1.08, 0.25], [46, 1.36, 0.9]]); tone(120, t + 1.36, 0.9, { type: "sawtooth", vol: 0.2, slide: 0.4 }); noise(t + 1.36, 0.6, { vol: 0.25, hp: 400 }); },
      () => { const t = ctx.currentTime; [0, 0.25, 0.5].forEach((s, i) => { tone(700 - i * 150, t + s, 0.22, { type: "square", vol: 0.25, slide: 0.3 }); }); kick(t + 0.85); noise(t + 0.85, 0.9, { vol: 0.35, hp: 300 }); chip([[38, 0.9, 0.9]], { type: "triangle", vol: 0.4 }); },
    ],
    join: [
      () => chip([[81, 0, 0.06], [88, 0.06, 0.4]], { vol: 0.11 }), // 叮！
      () => chip([[76, 0, 0.06], [81, 0.06, 0.06], [88, 0.12, 0.12]], { vol: 0.08 }),
      () => chip([[84, 0, 0.05], [80, 0.06, 0.05], [87, 0.12, 0.14]], { vol: 0.08 }),
    ],
    correct: [ // 答對：往上跳的亮音
      () => chip([[81, 0, 0.06], [88, 0.06, 0.14], [81, 0.2, 0.06], [88, 0.26, 0.14], [86, 0.4, 0.06], [93, 0.46, 0.45]]), // 連吃三枚金幣
      () => { tone(260, ctx.currentTime, 0.16, { type: "square", vol: 0.25, slide: 2.5 }); chip([[84, 0.18, 0.07], [89, 0.26, 0.3]]); },
      () => chip([[83, 0, 0.06], [78, 0.07, 0.06], [83, 0.14, 0.06], [87, 0.21, 0.06], [95, 0.28, 0.3]]),
      () => chip([...run([72, 76, 79, 83, 86], 0.055, 0.09), [91, 0.28, 0.3]]),
      () => chip([[81, 0, 0.08], [81, 0.1, 0.08], [85, 0.2, 0.08], [90, 0.3, 0.3]]),
      () => { chip(run([69, 74, 78, 81, 86, 90], 0.045, 0.08)); chip([[86, 0.3, 0.3], [78, 0.3, 0.3]], { vol: 0.08 }); },
    ],
    wrong: [ // 答錯：跌倒、漏氣
      () => { tone(140, ctx.currentTime, 0.12, { type: "square", vol: 0.3 }); tone(110, ctx.currentTime + 0.16, 0.35, { type: "square", vol: 0.3, slide: 0.8 }); },
      () => chip([[70, 0, 0.07], [64, 0.08, 0.07], [58, 0.16, 0.07], [52, 0.24, 0.07], [46, 0.32, 0.3]]),
      () => chip([[64, 0, 0.12], [61, 0.13, 0.12], [58, 0.26, 0.12], [51, 0.39, 0.35]], { vol: 0.1 }),
      () => tone(520, ctx.currentTime, 0.55, { type: "square", vol: 0.35, slide: 0.18 }),
      () => chip([[57, 0, 0.1], [56, 0.14, 0.1], [57, 0.28, 0.1], [47, 0.42, 0.4]], { vol: 0.1, slide: 0.94 }),
    ],
    dead: [ // 掛掉了：先彈起、停一拍，再一路往下掉
      () => { const t = ctx.currentTime; tone(1400, t, 1.0, { type: "square", vol: 0.22, slide: 0.08 }); kick(t + 1.0); noise(t + 1.0, 0.4, { vol: 0.3, hp: 500 }); chip([[45, 1.15, 0.1], [39, 1.28, 0.4]]); }, // 掉進洞裡
      () => chip([[69, 0, 0.1], [68, 0.12, 0.1], [67, 0.24, 0.1], [66, 0.36, 0.5], [54, 0.36, 0.5]], { slide: 0.97 }), // 失望
      () => { const t = ctx.currentTime; tone(300, t, 0.14, { type: "square", vol: 0.15, slide: 2.6 });
        chip(run([73, 70, 66, 63, 58, 54], 0.12, 0.13), { vol: 0.13, at: 0.32 }); chip([[42, 0, 0.5]], { type: "triangle", vol: 0.3, at: 1.06 }); noise(t + 1.06, 0.25, { vol: 0.12, hp: 900 }); },
      () => { const t = ctx.currentTime; chip([[80, 0, 0.07], [74, 0.09, 0.07], [80, 0.18, 0.07]], { vol: 0.12 });
        tone(900, t + 0.36, 0.8, { type: "square", vol: 0.12, slide: 0.09 }); kick(t + 1.16); noise(t + 1.16, 0.3, { vol: 0.15, hp: 700 }); },
      () => { chip([[67, 0, 0.16], [62, 0.2, 0.16], [65, 0.4, 0.16], [59, 0.6, 0.16], [55, 0.84, 0.6]], { vol: 0.13 }); chip([[43, 0, 0.3], [41, 0.4, 0.3], [36, 0.84, 0.7]], { type: "triangle", vol: 0.25 }); },
    ],
    reveal: [
      () => { const t = ctx.currentTime; kick(t); [60, 64, 67, 72].forEach((n) => tone(midi(n), t, 0.9, { type: "sawtooth", vol: 0.14 })); tone(midi(84), t + 0.05, 0.6, { vol: 0.25 }); },
      () => { kick(ctx.currentTime); chip(run([62, 69, 74, 78], 0.04, 0.7), { vol: 0.08 }); },
      () => { kick(ctx.currentTime); chip([[65, 0, 0.1], [65, 0.12, 0.1], [69, 0.24, 0.7], [72, 0.24, 0.7], [77, 0.24, 0.7]], { vol: 0.08 }); },
    ],
    fanfare: [
      () => { const t = ctx.currentTime;
        [[67, 0, 0.15], [67, 0.15, 0.15], [67, 0.3, 0.15], [72, 0.45, 0.9], [76, 1.0, 0.3], [79, 1.3, 1.2]].forEach(([n, s, d]) => { tone(midi(n), t + s, d, { type: "square", vol: 0.12 }); tone(midi(n - 12), t + s, d, { type: "triangle", vol: 0.12 }); });
        [0.45, 1.3].forEach((s) => { kick(t + s); noise(t + s, 0.6, { vol: 0.2 }); }); },
      () => { const t = ctx.currentTime; // 過關
        chip([...run([62, 66, 69, 74], 0.09, 0.1), ...run([64, 68, 71, 76], 0.09, 0.1).map(([n, s, d]) => [n, s + 0.42, d]), ...run([66, 70, 73, 78], 0.09, 0.1).map(([n, s, d]) => [n, s + 0.84, d])], { vol: 0.11 });
        chip([[81, 1.26, 1.3], [78, 1.26, 1.3], [74, 1.26, 1.3]], { vol: 0.08 }); chip([[38, 0, 0.35], [40, 0.42, 0.35], [42, 0.84, 0.35], [38, 1.26, 1.2]], { type: "triangle", vol: 0.28 });
        kick(t + 1.26); noise(t + 1.26, 0.8, { vol: 0.2 }); },
    ],
  };
  const turn = {};
  // 輪流播：從隨機一種開始，之後依序換
  function vary(k) { const a = VAR[k]; turn[k] = turn[k] == null ? (Math.random() * a.length) | 0 : (turn[k] + 1) % a.length; a[turn[k]](); }

  // ---------- 單發音效 ----------
  const fx = {
    join() { vary("join"); },
    tick() { tone(1200, ctx.currentTime, 0.08, { type: "square", vol: 0.3 }); },
    tickUrgent() { const t = ctx.currentTime; tone(1600, t, 0.1, { type: "square", vol: 0.45 }); tone(800, t, 0.1, { type: "square", vol: 0.2 }); },
    count() { tone(midi(72), ctx.currentTime, 0.25, { type: "square", vol: 0.3 }); },
    go() { const t = ctx.currentTime; [72, 76, 79, 84].forEach((n, i) => tone(midi(n), t + i * 0.06, 0.3, { type: "square", vol: 0.14 })); },
    whoosh() { vary("ready"); },
    hurry() { vary("hurry"); },
    perfect() { vary("perfect"); },
    wipeout() { vary("wipeout"); },
    reveal() { vary("reveal"); },
    timeUp() { const t = ctx.currentTime; tone(midi(67), t, 0.25, { type: "square", vol: 0.15 }); tone(midi(60), t + 0.2, 0.5, { type: "square", vol: 0.15 }); },
    correct() { vary("correct"); },
    wrong() { vary("wrong"); },
    dead() { vary("dead"); },
    star() { vary("star"); },
    powerup() { // 變身：開啟翻身賽
      const t = ctx.currentTime;
      for (let k = 0; k < 4; k++) chip(run([55, 59, 62, 67, 71, 74], 0.045, 0.06).map(([n, s, d]) => [n + k * 3, s + k * 0.3, d]), { vol: 0.12 });
      chip([[79, 1.22, 0.7], [83, 1.22, 0.7], [88, 1.22, 0.7]], { vol: 0.08 }); kick(t + 1.22); noise(t + 1.22, 0.7, { vol: 0.2 });
    },
    multiplier() { vary("multiplier"); },
    roll() { // 輪盤轉動的喀喀聲
      tone(900 + Math.random() * 400, ctx.currentTime, 0.03, { type: "square", vol: 0.06 });
    },
    drumroll(sec = 2) {
      const t = ctx.currentTime;
      for (let i = 0; i < sec * 22; i++) noise(t + i / 22, 0.06, { vol: 0.05 + (i / (sec * 22)) * 0.2, hp: 2500 });
      kick(t + sec); noise(t + sec, 0.8, { vol: 0.3, hp: 4000 });
    },
    fanfare() { vary("fanfare"); },
  };
  function play(name, ...a) { if (enabled && ctx && ctx.state === "suspended") ctx.resume(); if (enabled && ctx && fx[name]) try { fx[name](...a); } catch (e) { console.warn("音效", name, e); } }

  // ---------- 背景音樂（步進式編曲，循環播放） ----------
  // 每一格 = 16 分音符；null = 休止
  const LOOPS = {
    lobby: {
      bpm: 118,
      bass: [48, null, null, 48, null, null, 55, null, 45, null, null, 45, null, null, 52, null, 41, null, null, 41, null, null, 48, null, 43, null, null, 43, null, 47, null, 50],
      lead: [72, null, 76, null, 79, null, 76, 74, 72, null, 69, null, 72, null, null, null, 69, null, 72, null, 77, null, 76, 72, 74, null, 79, null, 76, null, 74, null],
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
    },
    think: {
      bpm: 132,
      bass: [45, null, 45, 57, 45, null, 45, 55, 43, null, 43, 55, 43, null, 44, 56],
      lead: [null, null, null, null, 81, null, null, null, null, null, null, null, 79, null, 76, null],
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      hat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    },
  };
  // 作答音樂變化：每題輪流換一首；power = 翻身賽專用（無敵狀態的快節奏）
  const K4 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], _ = null;
  LOOPS.think2 = { // 地下城探險
    bpm: 126,
    bass: [38, _, 50, _, 38, _, 50, 48, 36, _, 48, _, 36, _, 43, 45],
    lead: [_, _, 74, _, _, 77, _, _, _, _, 76, _, _, 72, _, _, _, _, 74, _, _, 81, _, _, 79, _, _, 76, _, _, _, _],
    kick: K4, hat: [0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1],
  };
  LOOPS.think3 = { // 躡手躡腳
    bpm: 120,
    bass: [40, _, _, 40, _, _, 47, _, 41, _, _, 41, _, _, 46, _],
    lead: [_, _, 76, _, _, 75, _, _, _, _, 77, _, _, 76, _, 71],
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0], hat: [0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1],
  };
  // 用和弦＋節奏型產生 32 格的曲子。roots = 4 個小節的根音；q = 大（4）小（3）三度；型：r 根音 t 三度 f 五度 o 高八度 . 休止
  function tune(bpm, roots, q, bass, lead, { kick = K4, hat = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], wave = "square", oct = 24 } = {}) {
    const val = (c, root, th) => (c === "." ? null : root + { r: 0, t: th, f: 7, o: 12, s: 10, d: 2 }[c]);
    const b = [], l = [];
    for (let i = 0; i < 32; i++) { const k = i >> 3; b.push(val(bass[i % bass.length], roots[k], q[k])); const n = val(lead[i % lead.length], roots[k], q[k]); l.push(n == null ? null : n + oct); }
    return { bpm, bass: b, lead: l, kick, hat, wave };
  }
  LOOPS.think4 = tune(112, [43, 40, 48, 50], [4, 3, 4, 4], "r...f...", "r.t.f.t.o.f.t...", { wave: "sine", hat: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0] }); // 水底漂浮
  LOOPS.think5 = tune(138, [45, 45, 50, 52], [3, 3, 3, 4], "r.rr.rr.", "o.f.t.f.o.o.s.f.", { hat: [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1] }); // 火車出發
  LOOPS.think6 = tune(122, [40, 41, 43, 41], [4, 4, 4, 4], "r..r..f.", "r..t..d.r...f...", { kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0] }); // 沙漠神殿
  LOOPS.think7 = tune(116, [46, 43, 39, 41], [4, 3, 4, 4], "r...r.o.", "..o...f.t...o...", { wave: "triangle", oct: 36 }); // 太空漫步
  LOOPS.think8 = tune(128, [48, 53, 50, 43], [4, 4, 3, 4], "r.f.o.f.", "t.t.f...r.t.f.o.", {}); // 森林散步
  LOOPS.think9 = tune(134, [36, 37, 36, 35], [3, 4, 3, 4], "rrorrror", "r...t...f.s.o...", { wave: "sawtooth", kick: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1] }); // 魔王城堡
  LOOPS.think10 = tune(146, [42, 47, 44, 49], [3, 4, 3, 4], "r.o.r.of", "rtfotfo.rtfosfo.", { hat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }); // 賽車衝刺
  LOOPS.power = {
    bpm: 160,
    bass: [45, 57, 45, 57, 45, 57, 45, 57, 41, 53, 41, 53, 41, 53, 41, 53, 43, 55, 43, 55, 43, 55, 43, 55, 40, 52, 40, 52, 44, 56, 44, 56],
    lead: [81, 84, 88, 84, 93, 88, 84, 81, 77, 81, 84, 81, 89, 84, 81, 77, 79, 83, 86, 83, 91, 86, 83, 79, 80, 83, 88, 83, 92, 88, 83, 80],
    kick: K4, hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
  };
  let speed = 1;
  let bus = null, after = null; // bus = 這首音樂自己的音量（淡入淡出用）；after = 播完接哪一首
  function startLoop(name, { vol = 1, then = null, thenVol = 1, fadeIn = 0 } = {}) {
    if (!enabled || !ctx) return;
    const t = ctx.currentTime;
    if (loop === LOOPS[name]) { bus.gain.setTargetAtTime(vol, t, 0.3); return; }
    stopLoop();
    bus = ctx.createGain(); bus.connect(musicGain);
    if (fadeIn) { bus.gain.setValueAtTime(0.0001, t); bus.gain.setTargetAtTime(vol, t, fadeIn / 3); } else bus.gain.value = vol;
    loop = LOOPS[name]; after = then ? [then, thenVol] : null; step = 0; speed = 1; nextTime = t + 0.05;
    timer = setInterval(schedule, 50);
  }
  // ---------- 經典名曲 8-bit 版（作曲者都已過世百年以上或為傳統歌曲，著作權已過期；編曲為自製） ----------
  // 旋律寫法：「音名/長度」，長度單位 = 16 分音符（省略 = 1），R = 休止
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function parse(str) {
    const n = [], len = [];
    for (const w of str.trim().split(/\s+/)) {
      if (w === "|") continue;
      const m = w.match(/^(?:R|([A-G])([#b]?)(\d))(?:\/(\d+))?$/);
      if (!m) throw new Error("看不懂音符 " + w);
      const d = Number(m[4] || 1);
      n.push(m[1] ? NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) + 1) * 12 : null); len.push(d);
      for (let i = 1; i < d; i++) { n.push(null); len.push(0); }
    }
    return { n, len };
  }
  // 伴奏：每小節一個和弦（Am、G…），bar = 每小節幾格；pickup = 弱起拍的格數
  function chords(list, bar, pickup) {
    const b = Array(pickup).fill(null);
    list.trim().split(/\s+/).forEach((c) => {
      const m = c.match(/^([A-G])([#b]?)(m?)$/), r = 36 + NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0), th = m[3] ? 3 : 4;
      const root = r > 43 ? r - 12 : r, pat = [root, root + 12 + th, root + 7, root + 12 + th], st = bar / 4;
      for (let i = 0; i < bar; i++) b.push(i % st === 0 ? pat[i / st] : null);
    });
    return b;
  }
  function classic(bpm, melody, acc, { bar = 8, pickup = 0, wave = "square", kick = K4, hat = [0, 0, 1, 0], once = false, shift = 0 } = {}) {
    const p = parse(melody), L = p.n.length;
    const b = typeof acc === "string" ? chords(acc, bar, pickup).slice(0, L) : acc.n;
    if (b.length !== L) throw new Error("旋律 " + L + " 格、伴奏 " + b.length + " 格，對不起來");
    return { bpm, lead: p.n.map((x) => (x == null ? null : x + shift)), ll: p.len, bass: b, kick, hat, wave, once };
  }
  const POLKA = { kick: [1, 0, 0, 0], hat: [0, 0, 1, 0] };
  LOOPS.twinkle = classic(116, "C5/4 C5/4 G5/4 G5/4 A5/4 A5/4 G5/8 F5/4 F5/4 E5/4 E5/4 D5/4 D5/4 C5/8 G5/4 G5/4 F5/4 F5/4 E5/4 E5/4 D5/8 G5/4 G5/4 F5/4 F5/4 E5/4 E5/4 D5/8", "C C F C F C G C C F C G C F C G"); // 小星星
  LOOPS.ode = classic(138, "E5/4 E5/4 F5/4 G5/4 G5/4 F5/4 E5/4 D5/4 C5/4 C5/4 D5/4 E5/4 E5/6 D5/2 D5/8 E5/4 E5/4 F5/4 G5/4 G5/4 F5/4 E5/4 D5/4 C5/4 C5/4 D5/4 E5/4 D5/6 C5/2 C5/8", "C G C G C G C C", { bar: 16 }); // 貝多芬：歡樂頌
  LOOPS.rag = classic(84, "E5 C6/2 E5 C6/2 E5 C6/6 C6 D6 D#6 E6 C6 D6 E6/2 B5 D6/2 C6/6 D5 D#5 E5 C6/2 E5 C6/2 E5 C6/6 A5 G5 F#5 A5 C6 E6/2 D6 C6 A5 D6/7 D5 D#5", "C C G C C C D G", POLKA); // 喬普林：演藝人
  LOOPS.jingle = classic(184, "E5/4 E5/4 E5/8 E5/4 E5/4 E5/8 E5/4 G5/4 C5/6 D5/2 E5/16 F5/4 F5/4 F5/6 F5/2 F5/4 E5/4 E5/4 E5/2 E5/2 E5/4 D5/4 D5/4 E5/4 D5/8 G5/8 E5/4 E5/4 E5/8 E5/4 E5/4 E5/8 E5/4 G5/4 C5/6 D5/2 E5/16 F5/4 F5/4 F5/6 F5/2 F5/4 E5/4 E5/4 E5/2 E5/2 G5/4 G5/4 F5/4 D5/4 C5/16", "C C C C F C D G C C C C F C G C", { bar: 16, hat: [1, 0, 1, 0] }); // 聖誕鈴聲
  LOOPS.swan = classic(104, "E5/8 A4/2 B4/2 C5/2 D5/2 E5/6 C5/2 E5/6 C5/2 E5/6 A4/2 C5/2 A4/2 F4/2 C5/2 A4/12 R/4", "Am Am F Am", { bar: 16, shift: 12, hat: [0, 0, 0, 0, 1, 0, 0, 0] }); // 柴可夫斯基：天鵝湖
  LOOPS.night = classic(132, "G5/4 R/2 D5/2 G5/4 R/2 D5/2 G5/2 D5/2 G5/2 B5/2 D6/4 R/4 C6/4 R/2 A5/2 C6/4 R/2 A5/2 C6/2 A5/2 F#5/2 A5/2 D5/4 R/4", "G G D D", { bar: 16 }); // 莫札特：小夜曲
  LOOPS.elise = classic(82, "E5 D#5 E5 D#5 E5 B4 D5 C5 A4/2 R C4 E4 A4 B4/2 R E4 G#4 B4 C5/2 R E4 E5 D#5 E5 D#5 E5 B4 D5 C5 A4/2 R C4 E4 A4 B4/2 R E4 C5 B4 A4/2 R/2",
    parse("R/8 A2 E3 A3 R/3 E2 E3 G#3 R/3 A2 E3 A3 R/3 R/6 A2 E3 A3 R/3 E2 E3 G#3 R/3 A2 E3 A3 R"), { shift: 12, kick: [0, 0, 1, 0, 0, 0], hat: [0, 0, 0, 0, 1, 0] }); // 貝多芬：給愛麗絲
  Object.assign(LOOPS.elise, { beat: 6, off: 2 });
  LOOPS.cancan =classic(150, "C5/8 D5/2 F5/2 E5/2 D5/2 G5/4 G5/4 G5/2 A5/2 E5/2 F5/2 D5/4 D5/4 D5/2 F5/2 E5/2 D5/2 C5/2 C6/2 B5/2 A5/2 G5/2 F5/2 E5/2 D5/2 C5/8 D5/2 F5/2 E5/2 D5/2 G5/4 G5/4 G5/2 A5/2 E5/2 F5/2 D5/4 D5/4 D5/2 F5/2 E5/2 D5/2 C5/2 G5/2 D5/2 E5/2 C5/4 R/4", "C G C C G G C G C G C C G G C C", POLKA); // 奧芬巴哈：天堂與地獄（康康）
  LOOPS.turkish = classic(126, "B4 A4 G#4 A4 C5/2 R/2 D5 C5 B4 C5 E5/2 R/2 F5 E5 D#5 E5 B5 A5 G#5 A5 B5 A5 G#5 A5 C6/4 A5/2 C6/2 B5/2 A5/2 G5/2 A5/2 B5/2 A5/2 G5/2 A5/2 B5/2 A5/2 G5/2 F#5/2 E5/4", "Am Am Am Am Em Em B Em", { pickup: 4, ...POLKA }); // 莫札特：土耳其進行曲
  LOOPS.toreador = classic(122, "C5/4 D5/3 C5 A4/4 A4/4 A4/3 G4 A4/3 Bb4 A4/8 Bb4/4 G4/3 C5 A4/8 F4/4 D4/3 G4 C4/8", "F F C C", { bar: 16, shift: 12 }); // 比才：鬥牛士之歌
  LOOPS.king = classic(124, "B4/2 C#5/2 D5/2 E5/2 F#5/2 D5/2 F#5/4 F5/2 C#5/2 F5/4 E5/2 C5/2 E5/4 B4/2 C#5/2 D5/2 E5/2 F#5/2 D5/2 F#5/2 B5/2 A5/2 F#5/2 D5/2 F#5/2 A5/8 F#5/2 G#5/2 A#5/2 B5/2 C#6/2 A#5/2 C#6/4 D6/2 A#5/2 D6/4 C#6/2 A#5/2 C#6/4 F#5/2 G#5/2 A#5/2 B5/2 C#6/2 A#5/2 C#6/4 D6/2 A#5/2 D6/4 C#6/8", "Bm Bm Bm D F# F# F# F#", { bar: 16, wave: "sawtooth" }); // 葛利格：山魔王的宮殿
  LOOPS.tell = classic(146, "G4 G4 G4/2 G4 G4 G4/2 G4 G4 C5/2 D5/2 E5/2 G4 G4 G4/2 G4 G4 C5/2 E5 E5 D5/2 B4/2 G4/2 G4 G4 G4/2 G4 G4 G4/2 G4 G4 C5/2 D5/2 E5/2 C5 E5 G5/5 F5 E5 D5 C5/2 E5/2 C5/2", "C C C G C C G C", { pickup: 2, shift: 12, kick: [0, 0, 1, 0], hat: [1, 0, 0, 0] }); // 羅西尼：威廉泰爾序曲（前面有半拍弱起，鼓點要對在第 3 格）
  LOOPS.tell.off = 2;
  // 德弗札克：新世界交響曲第四樂章。開頭半音逼近（3 小節，只播一次，第 3 小節的加速為自製編曲）→ 銅管主題 8 小節循環
  {
    const theme = "E4/8 F#4/4 G4/4 F#4/6 E4/2 E4/8 E4/8 D4/4 B3/2 D4/2 E4/12 E4/4 E4/8 F#4/4 G4/4 F#4/6 E4/2 E4/8 E4/4 G4/4 B4/4 B3/4 E4/8 E4/2 R/6 ";
    const eighth = (s) => s.trim().split(/\s+/).map((x) => x + "/2").join(" ") + " ", E = "E2 E2 E2 E2 E2 E2 E2 E2 ", J = "E2 E3 E2 E3 E2 E3 E2 E3 ";
    const w = classic(152, "B3/6 C4/2 R/8 B3/6 C4/2 R/8 B3/2 C4/2 B3/2 C4/2 B4 C5 B4 C5 B4 C5 B4 C5 " + theme + theme,
      parse("B2/6 C3/2 R/8 B2/6 C3/2 R/8 B2/2 C3/2 B2/2 C3/2 B2 C3 B2 C3 B2 C3 B2 C3 " +
        eighth(E + E + "E2 E2 E2 E2 D2 D2 B1 B1 " + E + E + E + "E2 E2 E2 E2 B1 B1 B1 B1 E2 E2 E2 E2 E2 E2 G2 B2 ") +
        eighth(J + J + "E2 E3 E2 E3 D2 D3 B1 B2 " + J + J + J + "E2 E3 E2 E3 B1 B2 B1 B2 E2 E3 E2 E3 E2 E2 G2 B2 ")), { shift: 12, wave: "sawtooth" });
    const head = [...Array(16).fill(0), 1, ...Array(15).fill(0), 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 1, 1, 1], L = w.lead.length;
    w.kick = [...head, ...Array(L - 48).fill(0).map((_x, i) => (i % 4 === 0 ? 1 : 0))];
    w.hat = [...Array(48).fill(0), ...Array(L - 48).fill(0).map((_x, i) => (i % 4 === 2 || i >= 128 && i % 4 === 3 ? 1 : 0))];
    w.from = 48; w.dbl = 1; w.extra = {};
    [148, 276].forEach((i) => { w.ll[i] = 4 / 3; w.extra[i] = [[76, 4 / 3, 4 / 3], [79, 8 / 3, 4 / 3]]; }); // 三連音 G-E-G
    LOOPS.newworld = w;
  }
  // 貝多芬：命運交響曲第一樂章快速循環版（翻身賽）。依原譜第 1～4 小節當開場（播一次），第 6～21、33～52 小節循環；低音改成連續敲擊
  {
    const e = (s) => s.trim().split(/\s+/).map((x) => (x.includes("/") ? x : x + "/2")).join(" ") + " ", rep = (n, k) => (n + " ").repeat(4 * k);
    const f = classic(172, e("R G4 G4 G4 Eb4/8 R F4 F4 F4 D4/8 " +
      "R G4 G4 G4 Eb4 Ab4 Ab4 Ab4 G4 Eb5 Eb5 Eb5 C5/8 R G4 G4 G4 D4 Ab4 Ab4 Ab4 G4 F5 F5 F5 D5/8 " +
      "R G5 G5 F5 Eb5/8 D5 G5 G5 F5 Eb5/8 D5 G5 G5 F5 Eb5/8 C5/8 G5/8 " +
      "R G4 C5 C5 C5/8 B4 B4 B4 D5 D5/8 C5 C5 C5 Eb5 Eb5 D5 D5 F5 F5 E5 E5 G5 G5 F5 F5 Ab5 Ab5 G5 G5 Bb5 Bb5 Ab5 Ab5 C6 C6 B5 B5 D6 " +
      "C6 Eb6 Eb6 Eb6 C6 G5 G5 G5 Eb5 C5 G4 G4 Eb4 C4 C4 C4 B3 F6 D6 D6 B5 G5 F5 F5 D5 B4 G4 F4 D4 B3 C4 C4 C4 R R R"),
      parse(e("R G2 G2 G2 Eb2/8 R F2 F2 F2 D2/8 " + rep("C3", 4) + rep("B2", 4) + rep("C3", 2) + rep("B2", 1) + rep("C3", 1) + rep("B2", 1) + rep("C3", 1) + rep("Ab2", 1) + rep("G2", 1) +
        "C2 C3 C2 C3 ".repeat(15) + "G2 G3 G2 G3 ".repeat(3) + "G2 G2 C3 C3 C3 R G2 G2")), { wave: "sawtooth" });
    f.kick = [...Array(32).fill(0), ...Array(f.lead.length - 32).fill(0).map((_x, i) => (i % 4 ? 0 : 1))];
    f.hat = [...Array(32).fill(0), ...Array(f.lead.length - 32).fill(0).map((_x, i) => (i % 4 === 2 ? 1 : 0))];
    f.from = 32; f.dbl = 1; LOOPS.fatefast = f;
  }
  // 活動前慶生：生日快樂歌（圓舞曲＋雪橇鈴）→ 聖誕鈴聲副歌，循環。兩首都是公版旋律，編曲自製
  {
    const hb = "G4/3 G4 A4/4 G4/4 C5/4 B4/8 G4/3 G4 A4/4 G4/4 D5/4 C5/8 G4/3 G4 G5/4 E5/4 C5/4 B4/4 A4/4 F5/3 F5 E5/4 C5/4 D5/4 C5/8 R/4";
    const hbBass = "R/4 C3/4 E3/4 G3/4 G2/4 B2/4 D3/4 G2/4 B2/4 D3/4 C3/4 E3/4 G3/4 C3/4 E3/4 G3/4 F2/4 A2/4 C3/4 C3/4 E3/4 G2/4 C3/4 G2/4 C3/4";
    const jb = "E5/4 E5/4 E5/8 E5/4 E5/4 E5/8 E5/4 G5/4 C5/6 D5/2 E5/16 F5/4 F5/4 F5/6 F5/2 F5/4 E5/4 E5/4 E5/2 E5/2 E5/4 D5/4 D5/4 E5/4 D5/8 G5/8 E5/4 E5/4 E5/8 E5/4 E5/4 E5/8 E5/4 G5/4 C5/6 D5/2 E5/16 F5/4 F5/4 F5/6 F5/2 F5/4 E5/4 E5/4 E5/2 E5/2 G5/4 G5/4 F5/4 D5/4 C5/16";
    const mk = (bpm, wave, pop) => {
      const L1 = parse(hb).n.length;
      const m = classic(bpm, hb + " " + jb, { n: [...parse(hbBass).n, ...chords("C C C C F C D G C C C C F C G C", 16, 0)] }, { wave });
      const L = m.lead.length;
      // 生日快樂：每小節第 1 拍一下大鼓；聖誕鈴聲：每拍（流行版）或每 2 拍一下
      m.kick = Array.from({ length: L }, (_x, i) => (i < L1 ? i >= 4 && (i - 4) % 12 === 0 : pop ? i % 4 === 0 : (i - L1) % 8 === 0) ? 1 : 0);
      m.hat = Array.from({ length: L }, (_x, i) => (i % 2 === 0 ? 1 : 0)); // 雪橇鈴：每個 8 分音符
      if (pop) m.dbl = 1;
      return m;
    };
    LOOPS.bdayxmasOld = mk(140, "triangle", false); // 上一版：先生日再聖誕（比較用）
  }
  // 活動前慶生：生日快樂 × 聖誕鈴聲 流行融合版（Dance-pop：四拍大鼓、拍手、反拍和弦、雪橇鈴）
  // 前奏：鈴鐺彈聖誕鈴聲 → 主唱彈生日快樂（鈴鐺在空檔接「Jingle bells」）→ 主唱彈聖誕鈴聲（鈴鐺在長音接「Happy birthday」）→ 循環
  {
    const lead = "R/16 R/16 R/16 R/12 G5/2 G5/2 " +
      "A5/4 G5/4 C6/8 B5/12 G5/2 G5/2 A5/4 G5/4 D6/8 C6/12 G5/2 G5/2 G6/4 E6/4 C6/8 B5/4 A5/8 F6/2 F6/2 E6/4 C6/4 D6/8 C6/12 R/4 " +
      "E5/4 E5/4 E5/8 E5/4 E5/4 E5/8 E5/4 G5/4 C5/6 D5/2 E5/16 F5/4 F5/4 F5/6 F5/2 F5/4 E5/4 E5/4 E5/2 E5/2 E5/4 D5/4 D5/4 E5/4 D5/8 G5/8 " +
      "E5/4 E5/4 E5/8 E5/4 E5/4 E5/8 E5/4 G5/4 C5/6 D5/2 E5/16 F5/4 F5/4 F5/6 F5/2 F5/4 E5/4 E5/4 E5/2 E5/2 G5/4 G5/4 F5/4 D5/4 C5/16";
    const JB = "E6/2 E6/2 E6/4 E6/2 E6/2 E6/4 ", R = "R/16 ";
    const counter = JB + "E6/2 G6/2 C6/3 D6 E6/8 " + JB + "E6/2 G6/2 C6/3 D6 E6/4 R/4 " +
      R + "R/4 E6/2 E6/2 E6/4 R/4 " + R + "R/4 E6/2 E6/2 E6/4 R/4 " + R + R + R + "R/4 E6/2 G6/2 C6/3 D6 E6/4 " +
      R + R + R + "G5/2 G5/2 A5/4 G5/4 C6/4 " + R.repeat(7) + "G5/2 G5/2 A5/4 G5/4 D6/4 " + R.repeat(3) + "G5/2 G5/2 G6/4 E6/4 C6/4";
    const halves = ("C C C C F F G G " + "C C G G G G C C C C7 G7 F C G C C " +
      "C C C C C C C C F F C C D7 D7 G G C C C C C C C C F F C C G G C C").trim().split(/\s+/);
    const P = parse(lead), Q = parse(counter), N = P.n.length;
    if (Q.n.length !== N || halves.length * 8 !== N) throw new Error("融合版長度對不起來 " + N + "/" + Q.n.length + "/" + halves.length * 8);
    const pc = (c) => NOTE[c[0]] + (c[1] === "#" ? 1 : c[1] === "b" ? -1 : 0);
    const bass = [], pad = [], kickA = [], snare = [], hat = [], bell = [], crash = [];
    const BASS = [0, null, null, 0, null, null, 12, null, 0, null, null, 7, null, null, 12, null]; // 切分音低音
    for (let i = 0; i < N; i++) {
      const c = halves[i >> 3], p = pc(c), bar = i >> 4, s = i % 16, minor7 = c.endsWith("7");
      let root = 36 + p; if (root > 41) root -= 12;
      bass.push(BASS[s] == null ? null : root + BASS[s]);
      let r4 = 60 + p; if (r4 > 66) r4 -= 12;
      pad.push(s % 4 === 2 ? [r4, r4 + 4, r4 + 7, ...(minor7 ? [r4 + 10] : [])] : null); // 反拍和弦（流行舞曲的鋼琴）
      const intro = bar < 2, roll = bar === 3 && s >= 8;
      kickA.push(!intro && s % 4 === 0 ? 1 : 0);
      snare.push(roll ? 1 : !intro && (s === 4 || s === 12) ? 1 : 0);
      hat.push(s % 4 === 2 ? 1 : 0);
      bell.push(1); // 雪橇鈴：每個 16 分音符
      crash.push(i === 64 || i === 192 || i === 320 ? 1 : 0); // 進生日快樂、進聖誕鈴聲時敲一下
    }
    LOOPS.bdayxmas = { bpm: 124, lead: P.n, ll: P.len, counter: Q.n, cl: Q.len, bass, pad, kick: kickA, snare, hat, bell, crash, wave: "square", shine: 1 };
  }
  // ---------- 原創派對慶生曲（流行舞曲風；全新旋律，只在預備段藏一小段「Jingle bells」鈴鐺彩蛋） ----------
  // 用比較真實的合成器音色：3 層微走音鋸齒波＋低通濾波、殘響、跟著大鼓起伏的和弦（sidechain）
  {
    let IR = null;
    const FX = new WeakMap();
    function fx(out) { // 每一首音樂自己的殘響與 sidechain
      if (FX.has(out)) return FX.get(out);
      if (!IR) {
        const len = ctx.sampleRate * 2.2; IR = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let c = 0; c < 2; c++) { const d = IR.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
      }
      const verb = ctx.createConvolver(); verb.buffer = IR;
      const wet = ctx.createGain(); wet.gain.value = 0.28; verb.connect(wet); wet.connect(out);
      const duck = ctx.createGain(); duck.connect(out); duck.connect(verb);
      const f = { verb, duck }; FX.set(out, f); return f;
    }
    function saws(freq, t, dur, { vol = 0.05, cut = 3000, cutTo = 0, out, det = 12, rel = 0.12, verb = null }) {
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 0.9; f.frequency.setValueAtTime(cut, t);
      if (cutTo) f.frequency.exponentialRampToValueAtTime(cutTo, t + Math.min(dur, 0.35));
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.setValueAtTime(vol, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
      f.connect(g); g.connect(out); if (verb) g.connect(verb);
      for (const d of [-det, 0, det]) { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = freq; o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dur + rel + 0.05); }
    }
    function bellNote(n, t, out, verb) { // 鐘琴：基音＋泛音，快速衰減
      [[1, 0.16, 0.9], [2, 0.06, 0.5], [3, 0.03, 0.25]].forEach(([h, v, d]) => { tone(midi(n) * h, t, d, { type: h === 1 ? "triangle" : "sine", vol: v, out }); tone(midi(n) * h, t, d, { type: "sine", vol: v * 0.5, out: verb }); });
    }
    function riser(t, dur, out) {
      if (!noiseBuf) noise(t, 0.001, { vol: 0.0001, out });
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; s.loop = true; f.type = "bandpass"; f.Q.value = 2;
      f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(7000, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
      s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 0.1);
    }
    // 段落：i 前奏（只播一次）、v 主歌、b 預備、d 副歌（drop）
    const SEC = "iiii" + "vvvvvvvv" + "bbbb" + "dddddddd";
    const CH = "C G Am F C G Am F C G Am F F F G G C G Am F C G Am F".split(" ");
    const CHORD = { C: [60, 64, 67], G: [59, 62, 67], Am: [57, 60, 64], F: [57, 60, 65] };
    const ROOT = { C: 36, G: 43, Am: 45, F: 41 };
    const R = "R/16 ";
    const LEAD = parse(R.repeat(4) +
      "G4/4 C5/4 E5/6 D5/2 D5/4 B4/4 G4/8 A4/4 C5/4 E5/6 G5/2 F5/4 E5/4 C5/8 G4/4 C5/4 E5/6 D5/2 D5/4 B4/4 G4/8 A4/4 C5/4 E5/6 G5/2 C5/4 D5/4 E5/4 G5/4 " +
      "A5/4 G5/4 F5/4 E5/4 A5/4 C6/4 D6/4 E6/4 " + R + R +
      "E5/2 G5/2 A5/3 G5/3 E5/2 C5/4 D5/2 E5/2 D5/3 B4/3 G4/6 C5/2 E5/2 A5/3 G5/3 E5/2 D5/4 C5/4 A4/2 C5/2 E5/2 E5/2 E5/4 " +
      "E5/2 G5/2 A5/3 G5/3 E5/2 C6/4 B5/2 A5/2 G5/3 D5/3 B4/2 D5/4 C5/2 E5/2 A5/3 B5/3 C6/2 E6/4 D6/3 C6/3 A5/2 G5/8");
    const JB1 = "E6/2 E6/2 E6/4 E6/2 E6/2 E6/4 ", JB2 = "E6/2 G6/2 C6/3 D6 E6/8 ";
    const BELL = parse(R + R + JB1 + JB2 + R.repeat(8) + R + R + JB1 + JB2 + R + R + R + "R/8 E6/2 E6/2 E6/4 " + R + R + R + R);
    const N = SEC.length * 16;
    if (LEAD.n.length !== N || BELL.n.length !== N) throw new Error("派對曲長度不對 " + LEAD.n.length + "/" + BELL.n.length + "/" + N);
    const song = { bpm: 122, lead: LEAD.n, kick: [], hat: [], bass: [], from: 64 };
    song.render = (si, t, sd, out) => {
      const bar = si >> 4, s = si % 16, sec = SEC[bar], ch = CH[bar], { verb, duck } = fx(out);
      const kickOn = (sec === "v" || sec === "d") ? s % 4 === 0 : sec === "b" ? (bar < 14 ? s % 4 === 0 : bar === 14 ? s % 2 === 0 : s < 12) : false;
      if (kickOn) {
        tone(160, t, 0.28, { type: "sine", vol: 0.85, slide: 0.28, out }); noise(t, 0.012, { vol: 0.12, hp: 3000, out });
        duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(0.3, t); duck.gain.linearRampToValueAtTime(1, t + sd * 3.2); // 和弦跟著大鼓「呼吸」
      }
      const clapOn = sec === "d" ? s === 4 || s === 12 : sec === "v" ? bar >= 8 && (s === 4 || s === 12) : sec === "b" ? (bar < 14 ? s % 4 === 0 : bar === 14 ? s % 2 === 0 : s < 14) : false;
      if (clapOn) { const v = sec === "b" ? 0.08 + 0.1 * ((bar - 12) * 16 + s) / 64 : 0.2; [0, 0.011, 0.022].forEach((o) => noise(t + o, o ? 0.02 : 0.14, { vol: v, hp: 1300, out })); noise(t, 0.2, { vol: v * 0.4, hp: 1300, out: verb }); }
      if (sec !== "i" || bar >= 1) noise(t, 0.035, { vol: s % 2 ? 0.018 : 0.03, hp: 9500, out }); // 雪橇鈴
      if (s % 4 === 2 && sec !== "i") noise(t, sec === "d" ? 0.13 : 0.035, { vol: 0.06, hp: 7000, out }); // 反拍 hi-hat（副歌開放）
      if (sec === "d" && bar === 16 && s === 0) noise(t, 1.6, { vol: 0.16, hp: 3500, out }); // 進副歌敲鈸
      if (sec === "b" && bar === 12 && s === 0) riser(t, sd * 64, out); // 預備段：越來越高的「咻」
      // 和弦：前奏／主歌是悶的，預備段濾波慢慢打開，副歌全開
      if (s === 0 && !(sec === "b" && bar === 15)) {
        const cut = sec === "d" ? 5200 : sec === "b" ? 900 + (bar - 12) * 900 : sec === "i" ? 500 + bar * 250 : 1300;
        CHORD[ch].forEach((n) => saws(midi(n), t, sd * 15.5, { vol: sec === "d" ? 0.05 : 0.04, cut, out: duck, det: sec === "d" ? 16 : 10 }));
        if (sec === "d") CHORD[ch].forEach((n) => saws(midi(n + 12), t, sd * 15.5, { vol: 0.018, cut: 6000, out: duck, det: 20 }));
      }
      // 低音：主歌切分、預備段 8 分音符、副歌 house 反拍
      const r = ROOT[ch];
      const bassOn = sec === "v" ? [0, 3, 6, 8, 11, 14].includes(s) : sec === "b" ? s % 2 === 0 && !(bar === 15 && s >= 12) : sec === "d" ? s % 4 === 2 || s === 0 : bar >= 2 && s === 0;
      if (bassOn) {
        const len = sec === "i" ? sd * 15 : sd * 1.7;
        tone(midi(r), t, len, { type: "sine", vol: 0.42, out: duck });
        saws(midi(r + 12), t, len, { vol: 0.03, cut: 700, out: duck, det: 6, rel: 0.05 });
      }
      // 琶音（plucky）：主歌、副歌每個 16 分音符
      if (sec === "v" || sec === "d" || (sec === "b" && bar < 15)) {
        const arp = [0, 1, 2, 1, 0, 2, 1, 2], c = CHORD[ch], n = c[arp[s % 8]] + 12 + (s % 8 >= 4 && sec === "d" ? 12 : 0);
        saws(midi(n), t, sd * 0.6, { vol: sec === "d" ? 0.022 : 0.026, cut: 4500, cutTo: 500, out: duck, det: 7, rel: 0.15, verb });
      }
      // 主旋律
      const ln = LEAD.n[si], ll = LEAD.len[si];
      if (ln) {
        const dur = sd * ll * 0.92;
        saws(midi(ln), t, dur, { vol: sec === "d" ? 0.07 : 0.055, cut: sec === "d" ? 4200 : 2600, out, det: 9, rel: 0.18, verb });
        if (sec === "d") tone(midi(ln + 12), t, dur, { type: "sine", vol: 0.05, out });
      }
      const bn = BELL.n[si]; if (bn) bellNote(bn, t, out, verb);
    };
    LOOPS.bdayparty = song;
  }
  // 公布答案、頒獎用：播一次就停；換畫面時會自動中斷
  const TIMP = { kick: [], hat: [] };
  LOOPS.hallelujah = classic(126, "D5/6 A4/2 B4/2 A4/6 D5/6 A4/2 B4/2 A4/6 D5/2 D5 D5 A4 B4 A4/2 D5/2 D5 D5 A4 B4 A4/2 D5/8", "D D D D D D D", { shift: 12, once: true, ...POLKA }); // 韓德爾：哈利路亞
  LOOPS.fate = classic(120, "R/2 G4/2 G4/2 G4/2 Eb4/10 R/2 F4/2 F4/2 F4/2 D4/14", parse("R/2 G2/2 G2/2 G2/2 Eb2/10 R/2 F2/2 F2/2 F2/2 D2/14"), { wave: "sawtooth", once: true, ...TIMP }); // 貝多芬：命運
  LOOPS.funeral = classic(92, "Bb4/4 Bb4/3 Bb4 Bb4/4 Db5/3 C5 C5/3 Bb4 Bb4/3 A4 Bb4/8", parse("Bb2/4 F2/4 Bb2/4 F2/4 Bb2/4 F2/4 Bb2/8"), { once: true, kick: [1, 0, 0, 0], hat: [] }); // 蕭邦：送葬進行曲
  LOOPS.award = classic(150, "D5/8 B4/6 C5/2 D5/8 G4/8 A4/2 B4/2 C5/2 D5/2 C5/4 B4/4 A4/8 R/4 " + // 韓德爾：看哪，英雄凱旋歸（頒獎樂）
    "D4/3 D4 E4/4 D4/4 G4/4 F#4/8 D4/3 D4 E4/4 D4/4 A4/4 G4/8 D4/3 D4 D5/4 B4/4 G4/4 F#4/4 E4/4 C5/3 C5 B4/4 G4/4 A4/4 G4/12", // 生日快樂歌
    parse("G2/4 D3/4 G2/4 D3/4 G2/4 D3/4 G2/4 D3/4 D2/4 A2/4 D3/4 G2/4 D2/8 R/4 R/4 G2/4 B2/4 D3/4 D2/4 A2/4 R/4 D2/4 A2/4 D3/4 G2/4 D3/4 R/4 G2/4 B2/4 D3/4 C3/4 C3/4 R/4 G2/4 D3/4 D2/4 G2/12"), { shift: 12, once: true, kick: [1, 0, 0, 0, 0, 0, 0, 0], hat: [0, 0, 0, 0, 1, 0, 0, 0] });
  let tense = 0; // 緊張程度：1 = ×2 題、2 = ×3 題或翻身賽（多一層心跳和警報聲）
  function setTense(n) { tense = n; }
  function setTempo(mult) { speed = mult; }
  function stopLoop(fade = 0.4) { // 淡出，不要硬切
    clearInterval(timer);
    if (bus) { const b = bus; b.gain.cancelScheduledValues(ctx.currentTime); b.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); setTimeout(() => b.disconnect(), (fade + 1) * 1000); }
    timer = loop = bus = after = null;
  }
  function schedule() {
    if (!loop) return;
    const stepDur = 60 / (loop.bpm * speed) / 4;
    if (nextTime < ctx.currentTime - 0.1) nextTime = ctx.currentTime + 0.05; // 被確認視窗卡住過：從現在接著播，不要一次補播一堆音
    while (nextTime < ctx.currentTime + (document.hidden ? 1.6 : 0.15)) { // 切到別的視窗時計時器會變慢，多排一點才不會斷
      if (loop.once && step >= loop.lead.length) { // 播完一次：讓尾音自然收掉，再接下一首
        const a = after, b = bus; clearInterval(timer); timer = loop = bus = after = null; setTimeout(() => b.disconnect(), 4000);
        if (a) startLoop(a[0], { vol: a[1], fadeIn: 0.8 });
        return;
      }
      // from = 前奏只播一次，之後從這一格開始循環
      const N = loop.lead.length, si = loop.from && step >= N ? loop.from + (step - loop.from) % (N - loop.from) : step;
      if (loop.render) { loop.render(si % N, nextTime, stepDur, bus); nextTime += stepDur; step++; continue; } // 自訂編曲（派對慶生曲）
      const li = si % N, ld = loop.ll ? loop.ll[li] * 0.95 + 0.15 : 1.6, tn = loop.once ? 0 : tense;
      const t = nextTime, b = loop.bass[si % loop.bass.length], l = loop.lead[li];
      if (b) tone(midi(b), t, stepDur * 1.8, { type: "triangle", vol: 0.3, out: bus });
      const wv = loop.wave || "square";
      if (l) tone(midi(l), t, stepDur * ld, { type: wv, vol: (loop.once ? 2.6 : 1) * (wv === "square" ? 0.12 : wv === "sawtooth" ? 0.12 : 0.28), out: bus });
      const bt = loop.beat || 4, bs = step - (loop.off || 0) + bt * 4; // 三拍子的曲子（給愛麗絲）心跳和警報要跟著它的拍子
      if (l && loop.dbl) tone(midi(l - 12), t, stepDur * ld, { type: "square", vol: 0.09, out: bus }); // 低八度疊一層，像銅管
      if (l && loop.shine) tone(midi(l + 12), t, stepDur * ld, { type: "sine", vol: 0.06, out: bus }); // 高八度一層，比較亮
      const cn = loop.counter && loop.counter[li];
      if (cn) { const cd = stepDur * (loop.cl[li] * 0.95 + 0.4); tone(midi(cn), t, cd, { type: "triangle", vol: 0.22, out: bus }); tone(midi(cn + 12), t, Math.min(cd, 0.3), { type: "sine", vol: 0.07, out: bus }); } // 鈴鐺副旋律
      if (loop.pad && loop.pad[li]) loop.pad[li].forEach((n) => tone(midi(n), t, stepDur * 1.5, { type: "square", vol: 0.03, out: bus }));
      if (loop.snare && loop.snare[li]) { noise(t, 0.16, { vol: 0.22, hp: 1800, out: bus }); tone(210, t, 0.08, { type: "triangle", vol: 0.18, slide: 0.5, out: bus }); } // 拍手
      if (loop.bell && loop.bell[li]) noise(t, 0.04, { vol: 0.028, hp: 9000, out: bus }); // 雪橇鈴
      if (loop.crash && loop.crash[li]) noise(t, 1.2, { vol: 0.12, hp: 4000, out: bus });
      if (loop.extra && loop.extra[li]) loop.extra[li].forEach(([n, o, d]) => { tone(midi(n), t + o * stepDur, stepDur * d, { type: wv, vol: 0.12, out: bus }); tone(midi(n - 12), t + o * stepDur, stepDur * d, { type: "square", vol: 0.09, out: bus }); });
      if (tn && bs % bt === 0) tone(58, t, 0.14, { type: "sine", vol: 0.7, slide: 0.6, out: bus }); // 心跳
      if (tn && bs % bt === 1) tone(52, t, 0.1, { type: "sine", vol: 0.45, slide: 0.6, out: bus });
      if (tn > 1 && bs % (bt * 2) === bt + 2) tone(midi(bs % (bt * 4) === bt + 2 ? 88 : 87), t, stepDur * 1.5, { type: "square", vol: 0.08, out: bus }); // 警報
      if (loop.kick[si % loop.kick.length]) kick(t, bus);
      if (loop.hat[si % loop.hat.length]) noise(t, 0.03, { vol: 0.06, out: bus });
      nextTime += stepDur; step++;
    }
  }
  const isLooping = () => !!loop;
  function musicVolume(v) { if (!ctx) init(); musicGain.gain.value = v; }
  return { count: (k) => (VAR[k] ? VAR[k].length : 1), enable, isOn, play, startLoop, stopLoop, setTempo, setTense, isLooping, musicVolume };
})();
