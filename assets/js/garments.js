/* The laundry itself: eight garments drawn with canvas paths, in the seven FMS palette colors.
   Used by the clothesline on the landing page, the order tracker and the dashboard. */
(() => {
  'use strict';
  const Blau = (window.Blau ??= {});

  const INK = '#161b3d';
  const CREAM = '#fff6df';

  /* ---------- fabric helpers ---------- */
  const weave = (() => {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 6;
    const c = tile.getContext('2d');
    c.fillStyle = 'rgba(0,0,0,.055)';
    c.fillRect(0, 0, 3, 3);
    c.fillRect(3, 3, 3, 3);
    c.fillStyle = 'rgba(255,255,255,.07)';
    c.fillRect(3, 0, 3, 3);
    c.fillRect(0, 3, 3, 3);
    return tile;
  })();

  const path = d => new Path2D(d);

  /* Fills a shape like cloth: color, pattern, weave, then a slightly darker rim that reads as a hem. */
  function cloth(c, shape, color, pattern) {
    c.save();
    c.clip(shape);
    c.fillStyle = color;
    c.fill(shape);
    pattern?.(c);
    c.save();
    c.scale(0.5, 0.5);
    c.fillStyle = c.createPattern(weave, 'repeat');
    c.fillRect(0, 0, 1400, 1400);
    c.restore();
    c.strokeStyle = 'rgba(18,20,60,.16)';
    c.lineWidth = 2.4;
    c.stroke(shape);
    c.restore();
  }
  function stitch(c, d, color = 'rgba(18,20,60,.38)', dash = [3.2, 2.2]) {
    c.save();
    c.strokeStyle = color;
    c.lineWidth = 0.9;
    c.setLineDash(dash);
    c.stroke(path(d));
    c.restore();
  }
  function line(c, d, color = 'rgba(18,20,60,.26)', width = 1.2) {
    c.save();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke(path(d));
    c.restore();
  }
  function fold(c, x1, y1, x2, y2, spread, strength = 0.13) {
    // A soft crease: a gradient band across the line from (x1, y1) to (x2, y2).
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * spread;
    const ny = (dx / len) * spread;
    const g = c.createLinearGradient(x1 - nx, y1 - ny, x1 + nx, y1 + ny);
    g.addColorStop(0, 'rgba(18,20,60,0)');
    g.addColorStop(0.5, `rgba(18,20,60,${strength})`);
    g.addColorStop(0.62, `rgba(255,255,255,${strength})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    // Pointed at both ends, so the crease fades out instead of stopping at an edge.
    const at = (t, side) => `${x1 + dx * t + nx * side} ${y1 + dy * t + ny * side}`;
    c.save();
    c.fillStyle = g;
    c.fill(path(`M${at(0, 0)}C${at(0.2, 1)} ${at(0.7, 1)} ${at(1, 0)}C${at(0.7, -1)} ${at(0.2, -1)} ${at(0, 0)}Z`));
    c.restore();
  }
  function flower(c, x, y, r, petal, heart, petals = 5, turn = 0) {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.fillStyle = petal;
    for (let i = 0; i < petals; i++) {
      c.rotate((Math.PI * 2) / petals);
      c.beginPath();
      c.ellipse(0, -r * 0.62, r * 0.36, r * 0.5, 0, 0, 7);
      c.fill();
    }
    c.fillStyle = heart;
    c.beginPath();
    c.arc(0, 0, r * 0.27, 0, 7);
    c.fill();
    c.restore();
  }

  /* ---------- the garments ---------- */
  /* w, h: size in design units. pins: where the pegs hold it. grams: weight used by the price estimate. */
  const garments = [
    {
      id: 'kaus', name: 'Kaus', grams: 200, w: 214, h: 226, pins: [[63, 15], [151, 15]],
      paint(c) {
        const yellow = '#ffc527';
        // Inside of the back, seen through the neck opening.
        cloth(c, path('M80 10Q107 5 134 10L132 20Q107 36 82 20Z'), '#d99b00');
        c.fillStyle = CREAM;
        c.fillRect(101, 12, 12, 8);
        const body = path('M80 10C68 14 58 18 48 23C36 38 20 62 6 86L38 104C44 96 49 90 55 85C57 130 56 176 54 220Q107 226 160 220C158 176 157 130 159 85C165 90 170 96 176 104L208 86C194 62 178 38 166 23C156 18 146 14 134 10Q107 40 80 10Z');
        cloth(c, body, yellow, () => {
          fold(c, 58, 80, 84, 128, 16);
          fold(c, 156, 80, 134, 122, 16);
          fold(c, 74, 150, 92, 222, 13, 0.09);
          fold(c, 140, 140, 128, 222, 13, 0.09);
        });
        // Neck rib
        line(c, 'M80 10Q107 40 134 10', 'rgba(120,76,0,.5)', 1);
        line(c, 'M75 12.5Q107 48 139 12.5', 'rgba(120,76,0,.42)', 1);
        stitch(c, 'M9 81L42 99M205 81L172 99M55 214Q107 220 159 214', 'rgba(120,76,0,.6)');
        line(c, 'M48 23C52 44 54 64 55 85M166 23C162 44 160 64 159 85', 'rgba(120,76,0,.3)');
        // Print: sun, hill and sea out of three plain shapes.
        c.save();
        c.beginPath();
        c.arc(107, 118, 31, 0, 7);
        c.clip();
        c.fillStyle = INK;
        c.fillRect(70, 80, 80, 80);
        c.fillStyle = '#ff6242';
        c.beginPath();
        c.arc(107, 116, 14, 0, 7);
        c.fill();
        c.fillStyle = yellow;
        for (const y of [121, 128, 136]) c.fillRect(70, y, 80, y === 121 ? 2.5 : 4);
        c.restore();
      },
    },
    {
      id: 'sarung', name: 'Sarung', grams: 350, w: 196, h: 248, pins: [[20, 9], [98, 9], [176, 9]],
      paint(c) {
        const red = '#d6330f';
        cloth(c, path('M8 14H188L191 244Q98 247 5 244Z'), '#7d1a05');
        const front = path('M5 5Q98 2 191 5C189 80 192 160 189 234Q98 238 7 234C4 160 7 80 5 5Z');
        const plaid = (x0, x1, base) => {
          c.fillStyle = base;
          c.fillRect(x0, 0, x1 - x0, 250);
          c.save();
          c.beginPath();
          c.rect(x0, 0, x1 - x0, 250);
          c.clip();
          for (let i = -1; i < 9; i++) {
            const at = i * 33 + 6;
            c.fillStyle = 'rgba(70,8,0,.36)';
            c.fillRect(at, 0, 13, 250);
            c.fillRect(0, at, 200, 13);
            c.fillStyle = 'rgba(255,240,205,.92)';
            c.fillRect(at + 21, 0, 1.8, 250);
            c.fillRect(0, at + 21, 200, 1.8);
            c.fillStyle = 'rgba(255,197,39,.95)';
            c.fillRect(at + 25.5, 0, 1.2, 250);
            c.fillRect(0, at + 25.5, 200, 1.2);
          }
          c.restore();
        };
        cloth(c, front, red, () => {
          plaid(0, 200, red);
          // "Kepala": the contrasting panel every sarong has.
          c.fillStyle = '#3b0c04';
          c.fillRect(112, 0, 52, 250);
          c.fillStyle = '#ffc527';
          c.fillRect(110, 0, 2.4, 250);
          c.fillRect(164, 0, 2.4, 250);
          c.fillStyle = CREAM;
          for (let y = -8; y < 250; y += 21) {
            c.beginPath();
            c.moveTo(116, y);
            c.lineTo(135, y + 9);
            c.lineTo(116, y + 18);
            c.moveTo(160, y);
            c.lineTo(141, y + 9);
            c.lineTo(160, y + 18);
            c.fill();
          }
          c.fillStyle = '#ff6242';
          for (let y = 11.5; y < 250; y += 21) {
            c.beginPath();
            c.moveTo(138, y - 5);
            c.lineTo(142, y);
            c.lineTo(138, y + 5);
            c.lineTo(134, y);
            c.fill();
          }
          fold(c, 44, 6, 40, 236, 13, 0.16);
          fold(c, 100, 6, 104, 236, 11, 0.12);
        });
        stitch(c, 'M8 228Q98 232 188 228', 'rgba(255,240,205,.7)');
      },
    },
    {
      id: 'kemeja', name: 'Kemeja', grams: 250, w: 236, h: 286, pins: [[78, 20], [158, 20]],
      paint(c) {
        const white = '#ffffff';
        const stripes = (from, to) => () => {
          c.fillStyle = 'rgba(63,63,212,.5)';
          for (let x = from; x < to; x += 8.5) c.fillRect(x, 0, 1.3, 290);
        };
        cloth(c, path('M90 14Q118 4 146 14L122 54H114Z'), '#cfd6f3');
        // Sleeves
        for (const flip of [false, true]) {
          c.save();
          if (flip) {
            c.translate(236, 0);
            c.scale(-1, 1);
          }
          cloth(c, path('M62 24C46 34 38 60 32 96C24 146 18 190 14 226L44 231C50 196 58 150 66 108Z'), '#f6f8ff', () => {
            c.save();
            c.transform(1, 0, -0.2, 1, 24, 0);
            stripes(8, 90)();
            c.restore();
            fold(c, 40, 120, 50, 210, 12, 0.12);
          });
          cloth(c, path('M13 224L45 229L42 251L10 246Z'), white);
          stitch(c, 'M14 229L44 234M11.5 241L42 246');
          c.fillStyle = '#8f9ad8';
          c.beginPath();
          c.arc(35, 239, 2, 0, 7);
          c.fill();
          c.restore();
        }
        const body = path('M88 12C78 16 68 20 60 25C62 60 64 90 64 120C63 170 60 220 58 262Q88 282 118 276Q148 282 178 262C176 220 173 170 172 120C172 90 174 60 176 25C168 20 158 16 148 12L118 44Z');
        cloth(c, body, white, () => {
          stripes(62, 180)();
          fold(c, 74, 120, 80, 270, 13, 0.11);
          fold(c, 160, 110, 152, 270, 13, 0.11);
        });
        // Placket and buttons
        cloth(c, path('M111 42H125V277.5H111Z'), white);
        stitch(c, 'M113 46V276M123 46V276');
        for (const y of [62, 94, 126, 158, 190, 222, 254]) {
          c.fillStyle = '#e9ecfb';
          c.strokeStyle = '#7f8acb';
          c.lineWidth = 0.9;
          c.beginPath();
          c.arc(118, y, 3.2, 0, 7);
          c.fill();
          c.stroke();
          c.fillStyle = '#7f8acb';
          c.fillRect(116.8, y - 0.5, 1, 1);
          c.fillRect(118.4, y - 0.5, 1, 1);
        }
        // Pocket
        cloth(c, path('M136 92H162V120L149 127L136 120Z'), white, () => {
          c.save();
          c.translate(3, 0);
          stripes(134, 166)();
          c.restore();
        });
        stitch(c, 'M138 98H160');
        line(c, 'M136 92H162V120L149 127L136 120Z');
        // Collar
        cloth(c, path('M92 13L118 42L99 60L80 24Q84 16 92 13Z'), white);
        cloth(c, path('M144 13L118 42L137 60L156 24Q152 16 144 13Z'), white);
        stitch(c, 'M84.5 25L99.5 53L113 41M151.5 25L136.5 53L123 41');
        line(c, 'M92 13L118 42L99 60L80 24M144 13L118 42L137 60L156 24', 'rgba(18,20,60,.3)');
      },
    },
    {
      id: 'kaus-kaki', name: 'Kaus kaki', grams: 60, w: 148, h: 132, pins: [[22, 8], [98, 8]],
      paint(c) {
        for (const x of [0, 76]) {
          c.save();
          c.translate(x, 0);
          const sock = path('M4 5Q22 2 40 5C41 28 40 46 42 60C48 74 62 82 66 96C69 110 58 119 44 116C28 112 10 98 5 80C2 54 5 28 4 5Z');
          cloth(c, sock, '#ffffff', () => {
            c.fillStyle = '#ff6242';
            c.fillRect(0, 14, 50, 6);
            c.fillRect(0, 25, 50, 6);
            // Heel and toe
            c.beginPath();
            c.ellipse(5, 88, 17, 19, 0.5, 0, 7);
            c.fill();
            c.beginPath();
            c.ellipse(66, 110, 19, 23, 0.4, 0, 7);
            c.fill();
            fold(c, 26, 40, 24, 82, 9, 0.12);
          });
          for (let i = 0; i < 9; i++) line(c, `M${7 + i * 4} 5V12`, 'rgba(18,20,60,.16)', 0.9);
          line(c, 'M4.5 12.5Q22 10 40 12.5', 'rgba(18,20,60,.22)', 0.9);
          c.restore();
        }
      },
    },
    {
      id: 'daster', name: 'Daster', grams: 250, w: 236, h: 270, pins: [[84, 14], [152, 14]],
      paint(c) {
        const pink = '#ff86a5';
        const bloom = () => {
          let row = 0;
          for (let y = 14; y < 280; y += 25, row++) {
            for (let x = row % 2 ? 4 : 21; x < 240; x += 34) {
              flower(c, x, y, 9.5, '#fff1f4', '#ffc527', 5, x * 0.7 + y);
              c.fillStyle = '#d3245c';
              c.beginPath();
              c.arc(x + 17, y + 3, 2.1, 0, 7);
              c.arc(x + 12.5, y + 9, 1.3, 0, 7);
              c.fill();
            }
          }
        };
        cloth(c, path('M90 12Q118 5 146 12L130 40Q118 46 106 40Z'), '#b3124a');
        for (const flip of [false, true]) {
          c.save();
          if (flip) {
            c.translate(236, 0);
            c.scale(-1, 1);
          }
          cloth(c, path('M76 18C58 24 42 44 38 70Q50 82 72 80Q78 52 80 20Z'), pink, bloom);
          cloth(c, path('M37 68Q50 81 73 78L72 88Q48 90 35 77Z'), '#d3245c');
          c.restore();
        }
        const dress = path('M90 12L74 19C72 44 72 62 71 82C60 130 44 180 30 226Q118 246 206 226C192 180 176 130 165 82C164 62 164 44 162 19L146 12Q118 58 90 12Z');
        cloth(c, dress, pink, () => {
          bloom();
          for (const [x, d] of [[88, -14], [104, -6], [132, 6], [148, 14]]) fold(c, x, 86, x + d * 3, 236, 11, 0.15);
        });
        // Yoke seam with a ribbon, then the ruffle.
        cloth(c, path('M71.5 80Q118 90 164.5 80L165.5 89Q118 99 70.5 89Z'), '#d3245c');
        const ruffle = path('M30 222Q118 242 206 222L216 252Q206 262 196 254Q184 266 172 257Q160 270 146 260Q132 272 118 261Q104 272 90 260Q76 270 64 257Q52 266 40 254Q30 262 20 252Z');
        cloth(c, ruffle, '#d3245c', () => {
          for (let x = 34; x < 210; x += 14) fold(c, x, 228, x + (x - 118) * 0.07, 266, 6, 0.22);
        });
        stitch(c, 'M31 228Q118 248 205 228', 'rgba(255,241,244,.9)');
        line(c, 'M90 12Q118 58 146 12', '#d3245c', 4.5);
        line(c, 'M118 92C108 84 100 90 104 97C108 101 115 97 118 92C121 97 128 101 132 97C136 90 128 84 118 92M118 93L110 113M118 93L126 113', '#fff1f4', 2.4);
      },
    },
    {
      id: 'handuk', name: 'Handuk', grams: 450, w: 160, h: 252, pins: [[16, 9], [144, 9]],
      paint(c) {
        const terry = () => {
          c.fillStyle = 'rgba(0,60,90,.075)';
          for (let y = 3; y < 250; y += 4) for (let x = (y % 8) / 2; x < 170; x += 4) c.fillRect(x, y, 1.7, 1.7);
        };
        cloth(c, path('M9 12H151L154 206H6Z'), '#bfe9f6', terry);
        // Fringe
        c.strokeStyle = '#e8f8fd';
        c.lineWidth = 1.7;
        for (let x = 9; x < 153; x += 3.6) {
          c.beginPath();
          c.moveTo(x, 236);
          c.lineTo(x + Math.sin(x * 3) * 1.3, 247 + Math.sin(x * 1.7) * 1.6);
          c.stroke();
        }
        cloth(c, path('M6 5Q80 2 154 5C152 80 155 160 153 237Q80 240 7 237C5 160 8 80 6 5Z'), '#ffffff', () => {
          terry();
          c.fillStyle = '#4fd0f2';
          c.fillRect(0, 158, 170, 30);
          c.fillRect(0, 194, 170, 6);
          c.fillRect(0, 146, 170, 6);
          c.fillStyle = '#00718f';
          c.fillRect(0, 170, 170, 6);
          c.fillStyle = 'rgba(0,60,90,.1)';
          c.fillRect(0, 222, 170, 2);
          fold(c, 36, 6, 42, 238, 13, 0.1);
          fold(c, 118, 6, 114, 238, 14, 0.1);
        });
      },
    },
    {
      id: 'celana', name: 'Celana', grams: 400, w: 172, h: 280, pins: [[32, 10], [140, 10]],
      paint(c) {
        const green = '#8fdf6a';
        cloth(c, path('M22 7Q86 1 150 7L149 20H23Z'), '#3f8f2b');
        const legs = path('M20 10Q86 20 152 10C156 60 161 100 162 150C163 196 160 236 157 270Q134 276 108 271C106 220 100 160 86 98C72 160 66 220 64 271Q38 276 15 270C12 236 9 196 10 150C11 100 16 60 20 10Z');
        cloth(c, legs, green, () => {
          for (const side of [-1, 1]) {
            c.strokeStyle = '#ffffff';
            c.lineWidth = 5;
            for (const gap of [0, 9]) {
              c.beginPath();
              const x = v => 86 + side * v;
              c.moveTo(x(60 - gap), 8);
              c.bezierCurveTo(x(66 - gap), 70, x(70 - gap), 120, x(69 - gap), 180);
              c.lineTo(x(65 - gap), 280);
              c.stroke();
            }
          }
          fold(c, 86, 60, 46, 112, 13, 0.16);
          fold(c, 86, 60, 126, 112, 13, 0.16);
          fold(c, 38, 130, 42, 262, 12, 0.12);
          fold(c, 132, 130, 128, 262, 12, 0.12);
        });
        line(c, 'M86 18V98', 'rgba(12,47,20,.4)', 1.3);
        // Elastic waistband and drawstring
        cloth(c, path('M20 9Q86 20 152 9L153 25Q86 36 19 25Z'), '#6cc548');
        for (let x = 23; x < 150; x += 4.5) line(c, `M${x} ${13 + Math.sin(((x - 20) / 132) * Math.PI) * 5}v13`, 'rgba(12,47,20,.2)', 1);
        line(c, 'M80 24C76 34 74 44 75 56M92 24C96 36 97 46 95 62', '#ffffff', 2.6);
        stitch(c, 'M16 262Q38 268 64 263M108 263Q134 268 157 262', 'rgba(12,47,20,.5)');
      },
    },
    {
      id: 'seprai', name: 'Seprai', grams: 900, w: 330, h: 262, pins: [[16, 9], [116, 9], [214, 9], [314, 9]],
      paint(c) {
        const blooms = () => {
          const spots = [[40, 52, 25], [112, 30, 17], [98, 108, 28], [176, 74, 24], [238, 34, 20], [262, 104, 29], [316, 62, 22], [38, 158, 22], [122, 196, 24], [186, 152, 28], [236, 206, 22], [304, 172, 26], [58, 226, 20], [172, 238, 18], [326, 238, 20], [6, 104, 16]];
          for (const [x, y, r] of spots) {
            line(c, `M${x} ${y}q${r * 0.7} ${r * 1.1} ${r * 0.2} ${r * 2}`, '#8fdf6a', 2.4);
            c.fillStyle = '#8fdf6a';
            c.beginPath();
            c.ellipse(x + r * 0.95, y + r * 1.15, r * 0.36, r * 0.15, -0.6, 0, 7);
            c.fill();
            flower(c, x, y, r, r > 23 ? '#ef93dd' : r > 19 ? '#a5b0ff' : '#ff86a5', '#ffc527', 6, r);
          }
        };
        cloth(c, path('M8 16H322L326 258Q165 262 4 258Z'), '#e4d9ee');
        cloth(c, path('M4 5Q165 2 326 5C323 84 328 168 324 246Q165 251 6 246C2 168 7 84 4 5Z'), '#ffffff', () => {
          blooms();
          fold(c, 66, 8, 72, 246, 17, 0.1);
          fold(c, 165, 8, 160, 246, 17, 0.1);
          fold(c, 266, 8, 260, 246, 17, 0.1);
        });
        stitch(c, 'M8 238Q165 243 322 238');
      },
    },
  ];

  const byId = Object.fromEntries(garments.map(g => [g.id, g]));

  /* Returns a canvas with the garment at the given scale (pixels per design unit). */
  function paint(id, scale = 2, margin = 0) {
    const g = byId[id];
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((g.w + margin * 2) * scale);
    canvas.height = Math.ceil((g.h + margin * 2) * scale);
    const c = canvas.getContext('2d');
    c.scale(scale, scale);
    c.translate(margin, margin);
    g.paint(c);
    return canvas;
  }

  Blau.garments = { list: garments, byId, paint };
})();
