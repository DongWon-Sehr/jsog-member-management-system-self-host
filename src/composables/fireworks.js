// 돌아보기의 폭죽. 캔버스 하나에 그리고, 조각이 다 사라지면 스스로 멈춘다.
const GRAVITY = 420;
const DRAG = 1.9;

export function createFireworks(canvas) {
  const ctx = canvas.getContext('2d');
  let sparks = [];
  let timers = [];
  let frame = 0;
  let last = 0;

  const draw = (now) => {
    const dt = Math.min(0.04, Math.max(0, now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    sparks = sparks.filter((s) => (s.age += dt) < s.life);
    const slow = Math.exp(-DRAG * dt);
    for (const s of sparks) {
      s.vx *= slow;
      s.vy = s.vy * slow + GRAVITY * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1 - s.age / s.life) * 2);
      ctx.fillStyle = s.color;
      ctx.translate(s.x, s.y);
      ctx.rotate(s.turn + s.age * s.spin);
      if (s.color.startsWith('#')) ctx.fillRect(-s.size / 2, -s.size, s.size, s.size * 2);
      else ctx.fillText(s.color, 0, 0);
      ctx.restore();
    }
    frame = sparks.length ? requestAnimationFrame(draw) : 0;
  };

  /** x, y = 0~1(화면 비율), power = 퍼지는 빠르기(px/s), colors = '#…' 색이나 이모지. */
  const burst = (x, y, count, power, colors) => {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const { clientWidth, clientHeight } = canvas;
    canvas.width = clientWidth * ratio;
    canvas.height = clientHeight * ratio;
    ctx.scale(ratio, ratio);
    ctx.font = '20px sans-serif';
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = power * (0.35 + Math.random() * 0.65);
      sparks.push({
        x: x * clientWidth, y: y * clientHeight, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - power * 0.25,
        age: 0, life: 0.9 + Math.random() * 0.8, size: 3 + Math.random() * 4, turn: angle, spin: Math.random() * 10 - 5, color: colors[i % colors.length],
      });
    }
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(draw);
    }
  };

  const stop = () => {
    timers.forEach(clearTimeout);
    cancelAnimationFrame(frame);
    timers = [];
    sparks = [];
    frame = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  /** 앞의 것을 지우고 shots = [[ms, x, y, count, power], …] 를 차례로 터뜨린다. */
  const play = (shots, colors) => {
    stop();
    timers = shots.map(([ms, ...shot]) => setTimeout(() => burst(...shot, colors), ms));
  };
  return { play, stop };
}
