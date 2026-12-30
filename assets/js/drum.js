/* The washing machine on the sign-in page. Every piece of laundry is a soft blob that the drum lifts and drops.
   const drum = Blau.drum(canvas);  drum.speed(9)  drum.nudge()  */
(() => {
  'use strict';
  const Blau = (window.Blau ??= {});
  const STEP = 1 / 60;
  const POINTS = 14;
  const LAUNDRY = [
    ['#ffc527', 0.29, 'plain'], ['#ffffff', 0.31, 'fine'], ['#ff6242', 0.27, 'check'], ['#8fdf6a', 0.25, 'plain'],
    ['#ff86a5', 0.28, 'dots'], ['#4fd0f2', 0.24, 'band'], ['#ef93dd', 0.22, 'plain'], ['#ffffff', 0.2, 'band'],
  ];

  Blau.drum = canvas => {
    const c = canvas.getContext('2d');
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    let size = 0;
    let angle = 0;
    let turn = 0.9; // radians per second
    let wanted = 0.9;
    let push = 0;
    let time = 0;

    const blobs = LAUNDRY.map(([color, radius, pattern], n) => {
      const around = (n / LAUNDRY.length) * Math.PI * 2;
      const [cx, cy] = [Math.cos(around) * 0.45, Math.sin(around) * 0.3 + 0.2];
      const points = Array.from({ length: POINTS }, (_, i) => {
        const a = (i / POINTS) * Math.PI * 2;
        const [x, y] = [cx + Math.cos(a) * radius, cy + Math.sin(a) * radius];
        return { x, y, px: x, py: y };
      });
      return { color, radius, pattern, points, x: cx, y: cy, edge: 2 * radius * Math.sin(Math.PI / POINTS) * 1.1, area: Math.PI * radius * radius * 0.86 };
    });

    function advance() {
      time += STEP;
      push *= 0.965;
      turn += (wanted + push - turn) * 0.05;
      angle += turn * STEP;
      for (const blob of blobs) {
        for (const p of blob.points) {
          const [vx, vy] = [(p.x - p.px) * 0.992, (p.y - p.py) * 0.992];
          p.px = p.x;
          p.py = p.y;
          p.x += vx;
          p.y += vy + 3.4 * STEP * STEP;
        }
      }
      for (let round = 0; round < 5; round++) {
        for (const blob of blobs) {
          const { points } = blob;
          let area = 0;
          for (let i = 0; i < POINTS; i++) {
            const a = points[i];
            const b = points[(i + 1) % POINTS];
            area += (a.x * b.y - b.x * a.y) / 2;
            const [dx, dy] = [b.x - a.x, b.y - a.y];
            const len = Math.hypot(dx, dy) || 1e-6;
            const pull = ((len - blob.edge) / len) * 0.5;
            a.x += dx * pull;
            a.y += dy * pull;
            b.x -= dx * pull;
            b.y -= dy * pull;
          }
          // Pressure keeps the bundle from folding flat.
          const swell = Math.max(-0.02, Math.min(0.02, ((blob.area - area) / (blob.edge * POINTS)) * 0.35));
          for (let i = 0; i < POINTS; i++) {
            const a = points[(i + POINTS - 1) % POINTS];
            const b = points[(i + 1) % POINTS];
            const [nx, ny] = [b.y - a.y, a.x - b.x];
            const len = Math.hypot(nx, ny) || 1e-6;
            points[i].x += (nx / len) * swell;
            points[i].y += (ny / len) * swell;
          }
          blob.x = points.reduce((sum, p) => sum + p.x, 0) / POINTS;
          blob.y = points.reduce((sum, p) => sum + p.y, 0) / POINTS;
        }
        for (const blob of blobs) {
          for (const other of blobs) {
            if (other === blob || Math.hypot(blob.x - other.x, blob.y - other.y) > blob.radius + other.radius + 0.1) continue;
            const room = other.radius * 0.9;
            for (const p of blob.points) {
              const [dx, dy] = [p.x - other.x, p.y - other.y];
              const len = Math.hypot(dx, dy) || 1e-6;
              if (len > room) continue;
              const out = ((room - len) / len) * 0.3;
              p.x += dx * out;
              p.y += dy * out;
              for (const q of other.points) {
                q.x -= (dx * out) / POINTS;
                q.y -= (dy * out) / POINTS;
              }
            }
          }
          for (const p of blob.points) {
            const far = Math.hypot(p.x, p.y);
            if (far < 0.8) continue;
            // Three fins carry the laundry up; the smooth wall only drags it along.
            const fin = Math.abs((((Math.atan2(p.y, p.x) - angle) % (Math.PI * 2 / 3)) + Math.PI * 2) % (Math.PI * 2 / 3) - Math.PI / 3) > 0.86;
            const grip = fin ? 0.5 : far > 0.955 ? 0.1 : 0;
            if (far > 0.97) {
              p.x *= 0.97 / far;
              p.y *= 0.97 / far;
            }
            if (!grip) continue;
            const [vx, vy] = [p.x - p.px, p.y - p.py];
            p.px = p.x - (vx + (-p.y * turn * STEP - vx) * grip);
            p.py = p.y - (vy + (p.x * turn * STEP - vy) * grip);
          }
        }
      }
    }

    const outline = points => {
      const shape = new Path2D();
      const mid = i => {
        const a = points[i % POINTS];
        const b = points[(i + 1) % POINTS];
        return [(a.x + b.x) / 2, (a.y + b.y) / 2];
      };
      shape.moveTo(...mid(0));
      for (let i = 1; i <= POINTS; i++) shape.quadraticCurveTo(points[i % POINTS].x, points[i % POINTS].y, ...mid(i));
      shape.closePath();
      return shape;
    };

    function draw() {
      const box = canvas.clientWidth;
      const sharp = Math.min(2, devicePixelRatio);
      if (!box) return;
      if (size !== box * sharp) canvas.width = canvas.height = size = box * sharp;
      c.setTransform(size / 2, 0, 0, size / 2, size / 2, size / 2);
      c.clearRect(-1, -1, 2, 2);
      c.save();
      c.beginPath();
      c.arc(0, 0, 1, 0, 7);
      c.clip();
      c.fillStyle = '#0d1433';
      c.fillRect(-1, -1, 2, 2);
      // Perforated steel, which is what makes the turning visible.
      c.save();
      c.rotate(angle);
      c.fillStyle = '#27336a';
      for (let ring = 1; ring < 7; ring++) {
        const count = ring * 6;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          c.beginPath();
          c.arc(Math.cos(a) * ring * 0.148, Math.sin(a) * ring * 0.148, 0.019, 0, 7);
          c.fill();
        }
      }
      c.fillStyle = '#3a478a';
      for (let i = 0; i < 3; i++) {
        c.rotate((Math.PI * 2) / 3);
        c.beginPath();
        c.moveTo(1.02, -0.13);
        c.quadraticCurveTo(0.72, 0, 1.02, 0.13);
        c.fill();
      }
      c.restore();

      for (const blob of blobs) {
        const shape = outline(blob.points);
        const lean = Math.atan2(blob.points[0].y - blob.y, blob.points[0].x - blob.x);
        c.fillStyle = blob.color;
        c.fill(shape);
        c.save();
        c.clip(shape);
        c.translate(blob.x, blob.y);
        c.rotate(lean);
        const r = blob.radius * 1.7;
        c.fillStyle = { fine: 'rgba(63,63,212,.45)', check: 'rgba(90,12,0,.5)', dots: '#fff1f4', band: '#3f3fd4' }[blob.pattern] ?? 'transparent';
        if (blob.pattern === 'fine') for (let x = -r; x < r; x += 0.052) c.fillRect(x, -r, 0.012, r * 2);
        if (blob.pattern === 'check') for (let x = -r; x < r; x += 0.13) {
          c.fillRect(x, -r, 0.05, r * 2);
          c.fillRect(-r, x, r * 2, 0.05);
        }
        if (blob.pattern === 'dots') for (let x = -r; x < r; x += 0.12) for (let y = -r; y < r; y += 0.12) {
          c.beginPath();
          c.arc(x + (Math.round(y / 0.12) % 2) * 0.06, y, 0.024, 0, 7);
          c.fill();
        }
        if (blob.pattern === 'band') {
          c.fillRect(-r, -0.02, r * 2, 0.07);
          c.fillRect(-r, 0.08, r * 2, 0.02);
        }
        // Creases, shadow below and light above.
        c.lineCap = 'round';
        c.strokeStyle = 'rgba(16,18,64,.22)';
        c.lineWidth = 0.022;
        for (const [a, b] of [[0.2, 1.5], [2.3, 3.9], [4.4, 5.6]]) {
          c.beginPath();
          c.moveTo(Math.cos(a) * blob.radius * 0.2, Math.sin(a) * blob.radius * 0.2);
          c.quadraticCurveTo(Math.cos(b) * blob.radius * 0.55, Math.sin(b) * blob.radius * 0.55, Math.cos((a + b) / 2) * blob.radius * 1.02, Math.sin((a + b) / 2) * blob.radius * 1.02);
          c.stroke();
        }
        c.rotate(-lean);
        const g = c.createLinearGradient(0, -blob.radius, 0, blob.radius);
        g.addColorStop(0, 'rgba(255,255,255,.3)');
        g.addColorStop(0.45, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(16,18,64,.34)');
        c.fillStyle = g;
        c.fillRect(-r, -r, r * 2, r * 2);
        c.restore();
      }

      // Suds and water; a fast spin throws them out.
      const wet = Math.max(0, 1 - Math.max(0, Math.abs(turn) - 2.5) / 3);
      if (wet > 0) {
        const level = x => 0.5 - turn * 0.05 * x + Math.sin(x * 5 + time * 2.2) * 0.014;
        c.globalAlpha = wet;
        c.fillStyle = 'rgba(120,170,255,.34)';
        c.beginPath();
        c.moveTo(-1, 1);
        for (let x = -1; x <= 1.01; x += 0.1) c.lineTo(x, level(x));
        c.lineTo(1, 1);
        c.fill();
        c.fillStyle = 'rgba(255,255,255,.86)';
        for (let i = 0; i < 17; i++) {
          const x = -0.84 + i * 0.105;
          c.beginPath();
          c.arc(x, level(x) - 0.004 + Math.sin(time * 1.4 + i * 1.9) * 0.008, 0.03 + ((i * 7) % 5) * 0.007, 0, 7);
          c.fill();
        }
        c.globalAlpha = 1;
      }
      c.restore();
      // Glass
      c.strokeStyle = 'rgba(255,255,255,.34)';
      c.lineCap = 'round';
      c.lineWidth = 0.055;
      c.beginPath();
      c.arc(0, 0, 0.84, Math.PI * 1.08, Math.PI * 1.4);
      c.stroke();
      c.beginPath();
      c.arc(0, 0, 0.84, Math.PI * 1.45, Math.PI * 1.49);
      c.stroke();
    }

    for (let i = 0; i < 160; i++) advance();
    let last = performance.now();
    let spare = 0;
    const tick = now => {
      requestAnimationFrame(tick);
      if (document.hidden || calm.matches) return void (last = now);
      spare = Math.min(spare + (now - last) / 1000, STEP * 3);
      last = now;
      while (spare >= STEP) {
        advance();
        spare -= STEP;
      }
      draw();
    };
    draw();
    requestAnimationFrame(tick);
    new ResizeObserver(draw).observe(canvas);

    return {
      speed: value => (wanted = value),
      nudge: () => (push = Math.min(3, push + 0.7)),
    };
  };
})();
