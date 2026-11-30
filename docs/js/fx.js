// 彩帶動畫（原創、無外部套件）
const Confetti = (() => {
  let canvas, c2d, parts = [], raf = null;
  const COLORS = ["#E60A14", "#283A5A", "#FFC233", "#00A6A6", "#7B4FA0", "#FFFFFF", "#2E9CDB"];
  function ensure() {
    if (canvas) return;
    canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60";
    document.body.append(canvas);
    c2d = canvas.getContext("2d");
    const fit = () => { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; };
    fit(); addEventListener("resize", fit);
  }
  function burst({ count = 120, x = 0.5, y = 0.35, spread = 1 } = {}) {
    ensure();
    const W = canvas.width, H = canvas.height, s = devicePixelRatio;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * spread;
      const v = (8 + Math.random() * 10) * s;
      parts.push({ x: x * W, y: y * H, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, w: (6 + Math.random() * 8) * s, h: (4 + Math.random() * 6) * s,
        r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: COLORS[(Math.random() * COLORS.length) | 0], life: 0 });
    }
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function rain(sec = 3) { // 從上方持續落下
    const end = performance.now() + sec * 1000;
    const go = () => { burst({ count: 12, x: Math.random(), y: -0.05, spread: 0.6 }); if (performance.now() < end) setTimeout(go, 120); };
    go();
  }
  function tick() {
    const s = devicePixelRatio;
    c2d.clearRect(0, 0, canvas.width, canvas.height);
    parts = parts.filter((p) => p.y < canvas.height + 50 && p.life < 400);
    for (const p of parts) {
      p.vy += 0.35 * s; p.vx *= 0.99; p.vy *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life++;
      c2d.save(); c2d.translate(p.x, p.y); c2d.rotate(p.r); c2d.fillStyle = p.c;
      c2d.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.life / 8))); c2d.restore();
    }
    raf = parts.length ? requestAnimationFrame(tick) : (c2d.clearRect(0, 0, canvas.width, canvas.height), null);
  }
  return { burst, rain };
})();
