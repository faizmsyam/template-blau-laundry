/* The clothesline: every garment is a small cloth simulation (Verlet) drawn with WebGL.
   Blau.clothesline(host, { onPick }) fills the host with one button per garment, so it also works
   with a keyboard, a screen reader, or without WebGL. */
(() => {
  'use strict';
  const Blau = (window.Blau ??= {});

  const CELL = 14; // design units between two cloth points
  const STEP = 1 / 60;
  const GRAVITY = 1500;
  const PEGS = ['#ffc527', '#ff6242', '#8fdf6a', '#4fd0f2', '#ff86a5'];

  const VERTEX = `
    attribute vec3 pos; attribute vec3 normal; attribute vec2 uv;
    uniform vec2 view; varying vec2 vUv; varying vec3 vN;
    void main() {
      float near = 1.0 / (1.0 - pos.z * 0.0007);
      vec2 p = vec2((pos.x - view.x * .5) * near + view.x * .5, pos.y * near);
      gl_Position = vec4(p.x / view.x * 2.0 - 1.0, 1.0 - p.y / view.y * 2.0, 0.0, 1.0);
      vUv = uv; vN = normal;
    }`;
  const FRAGMENT = `
    precision mediump float;
    uniform sampler2D map; uniform float night; varying vec2 vUv; varying vec3 vN;
    const vec3 SUN = vec3(-.42, -.52, .74);
    void main() {
      vec4 t = texture2D(map, vUv);
      if (t.a < .02) discard;
      vec3 n = normalize(vec3(vN.xy * 1.9, vN.z));
      float back = step(n.z, 0.0);
      n = mix(n, -n, back);
      float light = clamp(.36 + dot(n, SUN) * .9, .3, 1.1) * mix(1.0, .82, back);
      vec3 shade = mix(vec3(.60, .56, .78), vec3(1.0), smoothstep(.3, .98, light)) * max(light, .92);
      gl_FragColor = vec4(min(t.rgb * shade * mix(vec3(1.0), vec3(.70, .76, .98), night), t.a), t.a);
    }`;

  /* ---------- cloth ---------- */
  class Cloth {
    constructor(garment, scale, x) {
      this.garment = garment;
      this.scale = scale;
      this.x = x; // left edge, in the scrolling content
      this.state = 'hang';
      this.lift = 0; // how far above the line it still is while being hung
      this.liftSpeed = 0;
      this.dip = 0;
      this.dipSpeed = 0;
      const { w, h } = garment;
      const nx = (this.nx = Math.round(w / CELL) + 1);
      const ny = (this.ny = Math.round(h / CELL) + 1);
      const at = (i, j) => j * nx + i;

      // Cells without any fabric are left out, so sleeves and legs hang on their own.
      const probe = Blau.garments.paint(garment.id, 1).getContext('2d').getImageData(0, 0, Math.ceil(w), Math.ceil(h));
      const filled = (i, j) => {
        for (let y = Math.floor((j / (ny - 1)) * h); y < Math.min(h, ((j + 1) / (ny - 1)) * h); y += 2) {
          for (let x = Math.floor((i / (nx - 1)) * w); x < Math.min(w, ((i + 1) / (nx - 1)) * w); x += 2) {
            if (probe.data[(y * probe.width + x) * 4 + 3] > 30) return true;
          }
        }
        return false;
      };
      const cells = [];
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) if (filled(i, j)) cells.push([i, j]);

      const count = (this.count = nx * ny);
      this.rest = new Float32Array(count * 2);
      this.uv = new Float32Array(count * 2);
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const k = at(i, j) * 2;
          const u = i / (nx - 1);
          const v = j / (ny - 1);
          this.rest.set([u * w * scale, v * h * scale], k);
          this.uv.set([(u * w + 2) / (w + 4), (v * h + 2) / (h + 4)], k);
        }
      }

      const used = new Set();
      const links = new Map();
      const link = (a, b, stiff) => {
        const key = a < b ? a * count + b : b * count + a;
        if (links.has(key)) return;
        links.set(key, [a, b, Math.hypot(this.rest[a * 2] - this.rest[b * 2], this.rest[a * 2 + 1] - this.rest[b * 2 + 1]), stiff]);
      };
      const index = [];
      for (const [i, j] of cells) {
        const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
        for (const k of [a, b, c, d]) used.add(k);
        index.push(a, c, b, b, c, d);
        link(a, b, 1); link(c, d, 1); link(a, c, 1); link(b, d, 1);
        link(a, d, 0.55); link(b, c, 0.55);
      }
      // Links across two cells resist sharp creases.
      for (const [i, j] of cells) {
        const a = at(i, j);
        if (used.has(a + 2) && i + 2 < nx) link(a, a + 2, 0.1);
        if (used.has(a + 2 * nx)) link(a, a + 2 * nx, 0.1);
      }
      this.index = new Uint16Array(index);
      this.sorted = new Uint16Array(index.length);
      this.order = Array.from({ length: index.length / 3 }, (_, n) => n);
      this.far = new Float32Array(this.order.length);
      this.used = Uint16Array.from(used);
      const list = [...links.values()];
      this.linkA = Uint16Array.from(list, l => l[0]);
      this.linkB = Uint16Array.from(list, l => l[1]);
      this.linkRest = Float32Array.from(list, l => l[2]);
      this.linkStiff = Float32Array.from(list, l => l[3]);

      this.free = new Float32Array(count).fill(1);
      const middle = garment.w / 2;
      this.pins = garment.pins.map(([px, py]) => {
        let node = 0;
        let best = Infinity;
        for (const k of used) {
          const d = Math.hypot(this.rest[k * 2] / scale - px, this.rest[k * 2 + 1] / scale - py);
          if (d < best) [best, node] = [d, k];
        }
        // Pegs sit a little closer together than the fabric is wide, which makes it drape.
        return { node, x: (middle + (this.rest[node * 2] / scale - middle) * 0.94) * scale, y: this.rest[node * 2 + 1] };
      });
      this.pos = new Float32Array(count * 3);
      this.old = new Float32Array(count * 3);
      this.normal = new Float32Array(count * 3);
      this.reset();
    }

    get middle() {
      return this.x + (this.garment.w * this.scale) / 2;
    }

    reset(lift = 0) {
      this.lift = lift;
      this.liftSpeed = 0;
      for (let k = 0; k < this.count; k++) {
        const x = this.x + this.rest[k * 2];
        const y = this.rest[k * 2 + 1] - lift + 20;
        const z = Math.sin(this.rest[k * 2] * 0.09 + this.garment.w) * 3;
        this.pos.set([x, y, z], k * 3);
        this.old.set([x, y, z], k * 3);
      }
      this.free.fill(1);
      for (const pin of this.pins) this.free[pin.node] = 0;
      this.state = 'hang';
    }

    drop() {
      this.free.fill(1);
      this.state = 'fall';
      for (const k of this.used) {
        this.old[k * 3 + 1] += 2.5; // a small upward tug, as if pulled off the pegs
        this.old[k * 3 + 2] -= Math.sin(this.rest[k * 2] * 0.03) * 3;
      }
    }

    simulate(time, ropeY) {
      const { pos, old, free, used, normal } = this;
      const dt2 = STEP * STEP;
      const falling = this.state === 'fall';
      const drag = falling ? 0.992 : 0.975;
      for (const k of used) {
        const i = k * 3;
        if (!free[k]) continue;
        const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
        const gust = 0.55 + 0.45 * Math.sin(time * 0.55 + x * 0.0021) * Math.sin(time * 0.21 + 1.3);
        const windZ = (Math.sin(time * 1.55 + x * 0.0105) + 0.6 * Math.sin(time * 2.7 + x * 0.021 + y * 0.013)) * 900 * gust;
        const windX = (190 + 260 * Math.sin(time * 0.8 + x * 0.004)) * gust;
        const push = (normal[i] * windX + normal[i + 2] * windZ) * (falling ? 0.5 : 1);
        const ax = normal[i] * push * 0.8 + windX * 0.22;
        const ay = GRAVITY + normal[i + 1] * push * 0.8;
        const az = normal[i + 2] * push - z * 5;
        pos[i] = x + (x - old[i]) * drag + ax * dt2;
        pos[i + 1] = y + (y - old[i + 1]) * drag + ay * dt2;
        pos[i + 2] = z + (z - old[i + 2]) * drag + az * dt2;
        old[i] = x;
        old[i + 1] = y;
        old[i + 2] = z;
      }
      if (!falling) {
        for (const pin of this.pins) {
          const i = pin.node * 3;
          const x = this.x + pin.x;
          pos[i] = old[i] = x;
          pos[i + 1] = old[i + 1] = ropeY(x) + 3 - this.lift;
          pos[i + 2] = old[i + 2] = 0;
        }
      }
      const { linkA, linkB, linkRest, linkStiff } = this;
      for (let round = 0; round < 9; round++) {
        for (let n = 0; n < linkA.length; n++) {
          const a = linkA[n];
          const b = linkB[n];
          const wa = free[a];
          const wb = free[b];
          if (wa + wb === 0) continue;
          const i = a * 3;
          const j = b * 3;
          const dx = pos[j] - pos[i];
          const dy = pos[j + 1] - pos[i + 1];
          const dz = pos[j + 2] - pos[i + 2];
          const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.001;
          const pull = (((len - linkRest[n]) / len) * linkStiff[n]) / (wa + wb);
          pos[i] += dx * pull * wa;
          pos[i + 1] += dy * pull * wa;
          pos[i + 2] += dz * pull * wa;
          pos[j] -= dx * pull * wb;
          pos[j + 1] -= dy * pull * wb;
          pos[j + 2] -= dz * pull * wb;
        }
      }
      this.shade();
    }

    /* Smooth normals from the current surface. */
    shade() {
      const { pos, normal, index } = this;
      normal.fill(0);
      for (let n = 0; n < index.length; n += 3) {
        const a = index[n] * 3;
        const b = index[n + 1] * 3;
        const c = index[n + 2] * 3;
        const ux = pos[b] - pos[a];
        const uy = pos[b + 1] - pos[a + 1];
        const uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a];
        const vy = pos[c + 1] - pos[a + 1];
        const vz = pos[c + 2] - pos[a + 2];
        const x = -(uy * vz - uz * vy);
        const y = -(uz * vx - ux * vz);
        const z = -(ux * vy - uy * vx);
        for (const k of [a, b, c]) {
          normal[k] += x;
          normal[k + 1] += y;
          normal[k + 2] += z;
        }
      }
      for (let k = 0; k < normal.length; k += 3) {
        const len = Math.hypot(normal[k], normal[k + 1], normal[k + 2]) || 1;
        normal[k] /= len;
        normal[k + 1] /= len;
        normal[k + 2] /= len;
      }
    }

    /* Triangles from back to front, so overlapping sleeves and legs blend cleanly. */
    arrange() {
      const { pos, index, order, far, sorted } = this;
      for (let n = 0; n < far.length; n++) far[n] = pos[index[n * 3] * 3 + 2] + pos[index[n * 3 + 1] * 3 + 2] + pos[index[n * 3 + 2] * 3 + 2];
      order.sort((a, b) => far[a] - far[b]);
      order.forEach((n, at) => {
        sorted[at * 3] = index[n * 3];
        sorted[at * 3 + 1] = index[n * 3 + 1];
        sorted[at * 3 + 2] = index[n * 3 + 2];
      });
      return sorted;
    }

    brush(x, y, dx, dy, reach = 60) {
      const speed = Math.hypot(dx, dy);
      if (speed > 34) [dx, dy] = [(dx / speed) * 34, (dy / speed) * 34]; // a flick of the mouse is not a storm
      for (const k of this.used) {
        const i = k * 3;
        const away = Math.hypot(this.pos[i] - x, this.pos[i + 1] - y);
        if (away > reach || !this.free[k]) continue;
        const force = (1 - away / reach) * 0.35;
        this.old[i] -= dx * force;
        this.old[i + 1] -= dy * force * 0.5;
        this.old[i + 2] += Math.min(10, Math.hypot(dx, dy)) * force;
      }
    }
  }

  /* ---------- WebGL ---------- */
  function renderer(canvas) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: false, premultipliedAlpha: true });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    const attribute = Object.fromEntries(['pos', 'normal', 'uv'].map(name => [name, gl.getAttribLocation(program, name)]));
    const uniform = Object.fromEntries(['view', 'night'].map(name => [name, gl.getUniformLocation(program, name)]));
    for (const place of Object.values(attribute)) gl.enableVertexAttribArray(place);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

    const buffers = { pos: gl.createBuffer(), normal: gl.createBuffer(), uv: gl.createBuffer(), index: gl.createBuffer() };
    const send = (name, data, size) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
      gl.vertexAttribPointer(attribute[name], size, gl.FLOAT, false, 0, 0);
    };
    return {
      gl,
      texture(source) {
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        for (const [name, value] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) {
          gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${name}`], gl[value]);
        }
        return texture;
      },
      begin(width, height, night) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(uniform.view, width, height);
        gl.uniform1f(uniform.night, night);
      },
      mesh(texture, pos, normal, uv, index) {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        send('pos', pos, 3);
        send('normal', normal, 3);
        send('uv', uv, 2);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.index);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STREAM_DRAW);
        gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0);
      },
    };
  }

  /* ---------- pegs and rope ---------- */
  function paintPeg(color, scale) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(16 * scale);
    canvas.height = Math.ceil(40 * scale);
    const c = canvas.getContext('2d');
    c.scale(scale, scale);
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(3, 2, 10, 36, [3.5, 3.5, 2.5, 2.5]);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,.4)';
    c.fillRect(4.4, 4, 1.6, 31);
    c.fillStyle = 'rgba(20,20,60,.34)';
    c.fillRect(7.4, 2, 1.2, 10);
    c.fillRect(7.4, 21, 1.2, 17);
    c.fillStyle = '#e9ecf6';
    c.beginPath();
    c.roundRect(1.6, 13, 12.8, 4.4, 2);
    c.fill();
    c.fillStyle = 'rgba(20,20,60,.4)';
    c.fillRect(1.6, 15, 12.8, 0.9);
    return canvas;
  }
  const FLAT = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const QUAD_UV = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
  const QUAD = new Uint16Array([0, 2, 1, 1, 2, 3]);

  /* ---------- the line ---------- */
  Blau.clothesline = (host, { onPick }) => {
    const list = Blau.garments.list;
    const canvas = host.querySelector('canvas');
    const scroller = host.querySelector('.line-scroll');
    const rail = scroller.querySelector('ul');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const kilo = grams => (grams / 1000).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 2 });

    for (const garment of list) {
      const item = document.createElement('li');
      const button = Object.assign(document.createElement('button'), { type: 'button' });
      button.dataset.garment = garment.id;
      const label = document.createElement('span');
      label.append(garment.name, ' ', Object.assign(document.createElement('b'), { hidden: true }));
      button.append(label);
      item.append(button);
      rail.append(item);
    }
    const buttons = [...rail.querySelectorAll('button')];
    // Spoken: "Kaus 2, tambah ke keranjang, sekitar 0,2 kg".
    const name = (button, n) => {
      const garment = Blau.garments.byId[button.dataset.garment];
      button.setAttribute('aria-label', `${garment.name}${n ? ` ${n}` : ''}, tambah ke keranjang, sekitar ${kilo(garment.grams)} kg`);
    };
    for (const button of buttons) name(button, 0);

    let engine = renderer(canvas);
    const flat = engine ? null : canvas.getContext('2d');
    let cloths = [];
    let textures = [];
    let pegs = [];
    let ropeTexture;
    let width = 0;
    let height = 0;
    let scale = 1;
    let ratio = 1;
    let total = 0;
    let time = 4;

    const ropeY = x => {
      let y = 16 * scale + 10 * Math.sin((Math.PI * x) / total);
      for (const cloth of cloths) {
        const away = (x - cloth.middle) / (cloth.garment.w * scale * 0.62);
        y += cloth.dip * Math.exp(-away * away);
      }
      return y;
    };

    function layout() {
      const box = host.getBoundingClientRect();
      if (!box.width || (box.width === width && box.height === height && devicePixelRatio === ratio)) return;
      width = box.width;
      height = box.height;
      ratio = devicePixelRatio;
      const sharp = Math.min(2, ratio);
      canvas.width = Math.round(width * sharp);
      canvas.height = Math.round(height * sharp);
      const tallest = Math.max(...list.map(g => g.h));
      const floor = parseFloat(getComputedStyle(host).getPropertyValue('--floor')) || 0; // covered by the basket
      scale = Math.min(1.5, Math.max(0.78, width / 1200), (height - floor - 66) / tallest);
      const gap = Math.max(4, 20 * scale);
      const edge = Math.max(18, (width - 1240) / 2 - 20);
      let x = edge;
      cloths = list.map((garment, i) => {
        const cloth = new Cloth(garment, scale, x);
        Object.assign(buttons[i].parentElement.style, { left: `${x}px`, width: `${garment.w * scale}px`, height: `${garment.h * scale + 58}px` });
        x += garment.w * scale + gap;
        return cloth;
      });
      total = x - gap + edge;
      rail.style.width = `${total}px`;
      for (const cloth of cloths) cloth.dip = cloth.garment.grams / 90;
      upload();
      // Let the fabric settle before anyone sees it.
      if (engine) for (let n = 0; n < 70; n++) advance();
      draw();
    }

    /* Hands the drawings to the graphics card. Runs again after a resize or a lost context. */
    function upload() {
      if (engine) {
        const sharp = Math.min(2, ratio);
        for (const texture of [...textures, ...pegs]) engine.gl.deleteTexture(texture);
        textures = list.map(g => engine.texture(Blau.garments.paint(g.id, Math.max(1, scale * sharp), 2)));
        pegs = PEGS.map(color => engine.texture(paintPeg(color, Math.max(1.5, sharp * 1.3))));
      } else textures = [];
      paintRope();
    }
    // Phones drop the context of pages in the background; without this the line would stay empty.
    canvas.addEventListener('webglcontextlost', event => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      engine = renderer(canvas);
      textures = [];
      pegs = [];
      ropeTexture = null;
      upload();
      draw();
    });

    function paintRope() {
      if (!engine) return;
      const dot = document.createElement('canvas');
      dot.width = dot.height = 2;
      const c = dot.getContext('2d');
      c.fillStyle = getComputedStyle(host).getPropertyValue('--rope').trim() || '#fff';
      c.fillRect(0, 0, 2, 2);
      if (ropeTexture) engine.gl.deleteTexture(ropeTexture);
      ropeTexture = engine.texture(dot);
    }

    function advance() {
      time += STEP;
      const left = scroller.scrollLeft - 260;
      const right = left + width + 520;
      for (const cloth of cloths) {
        const target = cloth.state === 'hang' && cloth.lift < 30 ? cloth.garment.grams / 90 : 0;
        cloth.dipSpeed += ((target - cloth.dip) * 190 - cloth.dipSpeed * 7) * STEP;
        cloth.dip += cloth.dipSpeed * STEP;
        if (cloth.state === 'hang' && cloth.lift) {
          cloth.liftSpeed += (-cloth.lift * 130 - cloth.liftSpeed * 17) * STEP;
          cloth.lift += cloth.liftSpeed * STEP;
          if (Math.abs(cloth.lift) < 0.2 && Math.abs(cloth.liftSpeed) < 2) cloth.lift = 0;
        }
        if (cloth.x > right || cloth.x + cloth.garment.w * scale < left) continue;
        cloth.simulate(time, ropeY);
        if (cloth.state === 'fall') {
          let top = Infinity;
          for (const k of cloth.used) top = Math.min(top, cloth.pos[k * 3 + 1]);
          if (top > height + 10) cloth.reset(cloth.garment.h * scale + 80);
        }
      }
    }

    function draw() {
      const shift = scroller.scrollLeft;
      if (flat) return drawFlat(shift);
      engine.begin(width, height, +(getComputedStyle(host).getPropertyValue('--night') || 0));
      // Rope: a thin strip that follows ropeY.
      const parts = Math.ceil(width / 24) + 2;
      const strip = new Float32Array(parts * 6);
      const normals = new Float32Array(parts * 6);
      const uv = new Float32Array(parts * 4);
      const index = new Uint16Array((parts - 1) * 6);
      for (let i = 0; i < parts; i++) {
        const x = i * 24;
        const y = ropeY(x + shift);
        strip.set([x, y - 1.4, 0, x, y + 1.4, 0], i * 6);
        normals.set([0, 0, 1, 0, 0, 1], i * 6);
        if (i) index.set([i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1], (i - 1) * 6);
      }
      engine.mesh(ropeTexture, strip, normals, uv, index);
      cloths.forEach((cloth, i) => {
        if (cloth.x - shift > width + 80 || cloth.x + cloth.garment.w * scale - shift < -80) return;
        const moved = cloth.pos.slice();
        for (let k = 0; k < moved.length; k += 3) moved[k] -= shift;
        engine.mesh(textures[i], moved, cloth.normal, cloth.uv, cloth.arrange());
      });
      let n = 0;
      for (const cloth of cloths) {
        for (const pin of cloth.pins) {
          const color = pegs[n++ % pegs.length];
          if (cloth.state !== 'hang' || cloth.lift > 6) continue;
          const x = cloth.x + pin.x;
          const y = ropeY(x);
          const tilt = Math.atan2(ropeY(x + 8) - ropeY(x - 8), 16);
          const size = Math.max(0.72, Math.min(1.1, scale));
          const quad = new Float32Array(12);
          [[-8, -13], [8, -13], [-8, 27], [8, 27]].forEach(([dx, dy], i) => {
            quad.set([x - shift + (dx * Math.cos(tilt) - dy * Math.sin(tilt)) * size, y + (dx * Math.sin(tilt) + dy * Math.cos(tilt)) * size, 0], i * 3);
          });
          engine.mesh(color, quad, FLAT, QUAD_UV, QUAD);
        }
      }
    }

    /* No WebGL: the same drawings, hanging still. */
    function drawFlat(shift) {
      const sharp = canvas.width / width;
      flat.setTransform(sharp, 0, 0, sharp, 0, 0);
      flat.clearRect(0, 0, width, height);
      flat.strokeStyle = getComputedStyle(host).getPropertyValue('--rope').trim() || '#fff';
      flat.lineWidth = 2.6;
      flat.beginPath();
      for (let x = 0; x <= width + 20; x += 20) flat.lineTo(x, ropeY(x + shift));
      flat.stroke();
      let n = 0;
      cloths.forEach((cloth, i) => {
        textures[i] ??= Blau.garments.paint(cloth.garment.id, scale * sharp);
        const { w, h, pins } = cloth.garment;
        flat.drawImage(textures[i], cloth.x - shift, ropeY(cloth.middle) - pins[0][1] * scale + 3, w * scale, h * scale);
        for (const pin of cloth.pins) flat.drawImage(paintPeg(PEGS[n++ % PEGS.length], 2), cloth.x + pin.x - shift - 7, ropeY(cloth.x + pin.x) - 12, 14, 35);
      });
    }

    /* Pulling the line leaves the clothes behind, stopping it swings them on. */
    let scrolled = 0;
    let speed = 0;
    function drag(seconds) {
      const at = scroller.scrollLeft;
      const pull = seconds > 0 ? Math.max(-40, Math.min(40, ((at - scrolled) / seconds) * STEP)) : 0;
      const change = (pull - speed) * 0.5;
      scrolled = at;
      speed += change;
      if (Math.abs(change) < 0.02) return;
      for (const cloth of cloths) {
        const reach = cloth.garment.h * scale;
        for (const k of cloth.used) cloth.old[k * 3] -= change * 0.3 * (cloth.rest[k * 2 + 1] / reach);
      }
    }

    /* ---------- loop: only while visible ---------- */
    let frame = 0;
    let last = 0;
    let spare = 0;
    let visible = false;
    const tick = now => {
      frame = requestAnimationFrame(tick);
      const seconds = (now - last) / 1000;
      drag(seconds);
      spare = Math.min(spare + seconds, STEP * 3);
      last = now;
      while (spare >= STEP) {
        advance();
        spare -= STEP;
      }
      draw();
    };
    const play = () => {
      const run = visible && !document.hidden && engine && !still.matches;
      if (run === Boolean(frame)) return;
      if (run) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      } else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      play();
    }).observe(host);
    new ResizeObserver(layout).observe(host);
    document.addEventListener('visibilitychange', play);
    still.addEventListener('change', play);

    scroller.addEventListener('scroll', () => {
      if (!frame) draw();
    }, { passive: true });

    let hand = null;
    host.addEventListener('pointermove', event => {
      const box = host.getBoundingClientRect();
      const x = event.clientX - box.left + scroller.scrollLeft;
      const y = event.clientY - box.top;
      if (hand && event.pointerType !== 'touch') for (const cloth of cloths) cloth.brush(x, y, x - hand.x, y - hand.y);
      hand = { x, y };
    });
    host.addEventListener('pointerleave', () => (hand = null));

    rail.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      const cloth = cloths[buttons.indexOf(button)];
      if (frame && cloth.state === 'hang' && cloth.lift < 30) cloth.drop();
      onPick(button.dataset.garment);
    });

    return {
      ropeY,
      /* counts: { kaus: 2 } writes the small number next to each name. */
      count(counts) {
        for (const button of buttons) {
          const n = counts[button.dataset.garment] || 0;
          const badge = button.querySelector('b');
          badge.hidden = !n;
          badge.textContent = n;
          name(button, n);
        }
      },
      repaint() {
        paintRope();
        if (!frame && width) draw();
      },
    };
  };
})();
