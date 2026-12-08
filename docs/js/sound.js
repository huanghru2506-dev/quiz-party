// 原創音效：全部用 Web Audio API 即時合成，沒有任何音樂檔
const Sound = (() => {
  let ctx = null, master = null, musicGain = null, enabled = false;
  let loop = null, step = 0, nextTime = 0, timer = null;
  const midi = (n) => 440 * 2 ** ((n - 69) / 12);

  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.45; musicGain.connect(master);
  }
  function enable(on) {
    enabled = on;
    if (on) { if (!ctx) init(); ctx.resume(); }
    else stopLoop();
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

  // ---------- 單發音效 ----------
  const fx = {
    join() { const t = ctx.currentTime; tone(midi(84), t, 0.12, { vol: 0.15 }); tone(midi(91), t + 0.07, 0.18, { vol: 0.15 }); },
    tick() { tone(1200, ctx.currentTime, 0.05, { type: "square", vol: 0.08 }); },
    tickUrgent() { const t = ctx.currentTime; tone(1600, t, 0.06, { type: "square", vol: 0.14 }); },
    count() { tone(midi(72), ctx.currentTime, 0.25, { type: "square", vol: 0.15 }); },
    go() { const t = ctx.currentTime; [72, 76, 79, 84].forEach((n, i) => tone(midi(n), t + i * 0.06, 0.3, { type: "square", vol: 0.14 })); },
    whoosh() { const t = ctx.currentTime; noise(t, 0.4, { vol: 0.25, hp: 1500 }); tone(300, t, 0.4, { type: "sine", vol: 0.1, slide: 3 }); },
    reveal() {
      const t = ctx.currentTime; kick(t);
      [60, 64, 67, 72].forEach((n) => tone(midi(n), t, 0.9, { type: "sawtooth", vol: 0.07 }));
      tone(midi(84), t + 0.05, 0.6, { vol: 0.15 });
    },
    timeUp() { const t = ctx.currentTime; tone(midi(67), t, 0.25, { type: "square", vol: 0.15 }); tone(midi(60), t + 0.2, 0.5, { type: "square", vol: 0.15 }); },
    correct() { const t = ctx.currentTime; [76, 79, 84].forEach((n, i) => tone(midi(n), t + i * 0.08, 0.25, { vol: 0.2 })); },
    wrong() { const t = ctx.currentTime; tone(midi(52), t, 0.35, { type: "sawtooth", vol: 0.08, slide: 0.8 }); },
    multiplier() {
      const t = ctx.currentTime;
      tone(200, t, 0.6, { type: "sawtooth", vol: 0.08, slide: 6 });
      [84, 88, 91, 96].forEach((n, i) => tone(midi(n), t + 0.5 + i * 0.05, 0.4, { vol: 0.12 }));
      kick(t + 0.5); noise(t + 0.5, 0.5, { vol: 0.2 });
    },
    roll() { // 輪盤轉動的喀喀聲
      tone(900 + Math.random() * 400, ctx.currentTime, 0.03, { type: "square", vol: 0.06 });
    },
    drumroll(sec = 2) {
      const t = ctx.currentTime;
      for (let i = 0; i < sec * 22; i++) noise(t + i / 22, 0.06, { vol: 0.05 + (i / (sec * 22)) * 0.2, hp: 2500 });
      kick(t + sec); noise(t + sec, 0.8, { vol: 0.3, hp: 4000 });
    },
    fanfare() {
      const t = ctx.currentTime;
      const seq = [[67, 0, 0.15], [67, 0.15, 0.15], [67, 0.3, 0.15], [72, 0.45, 0.9], [76, 1.0, 0.3], [79, 1.3, 1.2]];
      seq.forEach(([n, s, d]) => { tone(midi(n), t + s, d, { type: "square", vol: 0.12 }); tone(midi(n - 12), t + s, d, { type: "triangle", vol: 0.12 }); });
      [0.45, 1.3].forEach((s) => { kick(t + s); noise(t + s, 0.6, { vol: 0.2 }); });
    },
  };
  function play(name, ...a) { if (enabled && ctx && fx[name]) try { fx[name](...a); } catch {} }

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
  let speed = 1;
  function startLoop(name) {
    if (!enabled || !ctx) return;
    if (loop === LOOPS[name]) return;
    stopLoop();
    loop = LOOPS[name]; step = 0; speed = 1; nextTime = ctx.currentTime + 0.05;
    timer = setInterval(schedule, 50);
  }
  function setTempo(mult) { speed = mult; }
  function stopLoop() { clearInterval(timer); timer = null; loop = null; }
  function schedule() {
    if (!loop) return;
    const stepDur = 60 / (loop.bpm * speed) / 4;
    while (nextTime < ctx.currentTime + 0.15) {
      const t = nextTime, b = loop.bass[step % loop.bass.length], l = loop.lead[step % loop.lead.length];
      if (b) tone(midi(b), t, stepDur * 1.8, { type: "triangle", vol: 0.3, out: musicGain });
      if (l) tone(midi(l), t, stepDur * 1.6, { type: "square", vol: 0.07, out: musicGain });
      if (loop.kick[step % loop.kick.length]) kick(t, musicGain);
      if (loop.hat[step % loop.hat.length]) noise(t, 0.03, { vol: 0.06, out: musicGain });
      nextTime += stepDur; step++;
    }
  }
  const isLooping = () => !!loop;
  function musicVolume(v) { if (!ctx) init(); musicGain.gain.value = v; }
  return { enable, isOn, play, startLoop, stopLoop, setTempo, isLooping, musicVolume };
})();
