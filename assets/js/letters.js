/* F, M and S as theme controls, the way the FMS gallery uses them:
   F(orm) sets the radius, M(otion) the bounce, S(hade) the palette.
   const letters = Blau.letters(host, state, patch => ...);  letters.draw()  */
(() => {
  'use strict';
  const T = window.FmsTheme;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const NS = 'http://www.w3.org/2000/svg';
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const set = (el, attrs) => {
    for (const key in attrs) el.setAttribute(key, attrs[key]);
  };
  const make = (tag, attrs, parent) => {
    const el = document.createElementNS(NS, tag);
    set(el, attrs);
    parent.append(el);
    return el;
  };
  const point = (svg, event) => {
    const box = svg.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  function knob(svg, label, min, max) {
    const g = make('g', { class: 'knob', tabindex: 0, role: 'slider', 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max }, svg);
    make('circle', { class: 'hit', r: 34 }, g);
    const face = make('rect', { class: 'face' }, g);
    const core = make('rect', { class: 'core' }, g);
    return {
      g, core,
      place(x, y, size, round) {
        g.setAttribute('transform', `translate(${x} ${y})`);
        set(face, { x: -size / 2, y: -size / 2, width: size, height: size, rx: (size / 2) * round });
        const c = size * 0.3;
        set(core, { x: -c / 2, y: -c / 2, width: c, height: c, rx: (c / 2) * round });
      },
    };
  }

  /* Drag from the knob, or click anywhere on the letter to jump there. */
  function draggable(svg, handle, { move, end, key }) {
    handle.g.addEventListener('pointerdown', event => {
      event.preventDefault();
      handle.g.focus({ preventScroll: true });
      handle.g.setPointerCapture(event.pointerId);
      const onMove = e => move(point(svg, e), true);
      const onEnd = () => {
        handle.g.removeEventListener('pointermove', onMove);
        end?.();
      };
      handle.g.addEventListener('pointermove', onMove);
      handle.g.addEventListener('pointerup', onEnd, { once: true });
      handle.g.addEventListener('pointercancel', onEnd, { once: true });
    });
    svg.addEventListener('click', event => {
      if (handle.g.contains(event.target)) return;
      move(point(svg, event), false);
      end?.();
    });
    handle.g.addEventListener('keydown', event => {
      const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
      if (!dir) return;
      event.preventDefault();
      key(dir);
    });
  }

  Blau.letters = (host, state, change) => {
    const figure = (letter, name) => {
      const box = host.appendChild(document.createElement('figure'));
      const svg = make('svg', { role: 'group', 'aria-label': `Huruf ${letter}` }, box);
      const caption = box.appendChild(document.createElement('figcaption'));
      caption.append(Object.assign(document.createElement('b'), { textContent: `${name} ` }));
      return { svg, out: caption.appendChild(document.createElement('output')) };
    };
    const round = () => state.radius / 28;

    const letterF = (() => {
      const { svg, out } = figure('F', 'Form');
      const bars = [0, 1, 2].map(() => make('rect', { class: 'body' }, svg));
      const groove = make('path', { class: 'groove' }, svg);
      const handle = knob(svg, 'Form: radius sudut', 0, 28);
      let rail = [0, 1];
      const pick = radius => change({ radius: clamp(Math.round(radius), 0, 28) });
      draggable(svg, handle, { move: p => pick(((p.x - rail[0]) / (rail[1] - rail[0])) * 28), key: dir => pick(state.radius + dir) });
      return () => {
        const [w, h] = [svg.clientWidth, svg.clientHeight];
        const t = h / 5;
        const rx = (t / 2) * round();
        set(bars[0], { x: 0, y: 0, width: t, height: h, rx });
        set(bars[1], { x: 0, y: 0, width: w, height: t, rx });
        set(bars[2], { x: 0, y: 2 * t, width: w * 0.74, height: t, rx });
        rail = [t * 0.5, w - t * 0.5];
        set(groove, { d: `M${rail[0]} ${t / 2}H${rail[1]}`, 'stroke-width': Math.max(3, t * 0.09) });
        handle.place(lerp(rail[0], rail[1], round()), t / 2, Math.max(26, t * 0.7), round());
        set(handle.g, { 'aria-valuenow': state.radius, 'aria-valuetext': `${state.radius} piksel` });
        out.textContent = `radius ${state.radius} px`;
      };
    })();

    const letterM = (() => {
      const MAX = 0.7;
      const { svg, out } = figure('M', 'Motion');
      const stems = [0, 1].map(() => make('rect', { class: 'body' }, svg));
      const string = make('path', { class: 'body-line' }, svg);
      const handle = knob(svg, 'Motion: pantulan pegas', 0, 70);
      const at = { x: 0, y: 0, vx: 0, vy: 0 };
      let held = false;
      let frame = 0;
      const shape = () => ({ w: svg.clientWidth, h: svg.clientHeight, t: svg.clientHeight / 5, top: svg.clientHeight * 0.42, bottom: svg.clientHeight * 0.86 });
      const rest = g => ({ x: g.w / 2, y: lerp(g.top, g.bottom, state.bounce / MAX) });
      function draw() {
        const g = shape();
        const { w, h, t } = g;
        if (!held && !frame) Object.assign(at, rest(g), { vx: 0, vy: 0 });
        const stretch = Math.hypot(at.x - w / 2, at.y - t / 2) / h;
        const thick = Math.min(t * 0.92, (w - t * 1.3) * 0.5) * (1.12 - stretch * 0.34);
        const rx = (t / 2) * round();
        set(stems[0], { x: 0, y: 0, width: t, height: h, rx });
        set(stems[1], { x: w - t, y: 0, width: t, height: h, rx });
        const y0 = thick / 2 + rx * 0.35;
        set(string, { d: `M${t * 0.5} ${y0}L${at.x} ${at.y}L${w - t * 0.5} ${y0}`, 'stroke-width': thick, 'stroke-linejoin': round() > 0.2 ? 'round' : 'miter' });
        handle.place(at.x, at.y, Math.max(26, t * 0.7), round());
        const percent = Math.round(state.bounce * 100);
        set(handle.g, { 'aria-valuenow': percent, 'aria-valuetext': `${percent} persen` });
        out.textContent = `pantulan ${percent}%`;
      }
      function release() {
        cancelAnimationFrame(frame);
        frame = 0;
        if (calm.matches) return draw();
        const speed = (2 * Math.PI) / (state.duration / 1000);
        const damping = 2 * speed * Math.max(0.08, 1 - state.bounce);
        let last = performance.now();
        const step = now => {
          const home = rest(shape());
          const dt = Math.min(0.032, (now - last) / 1000) / 4;
          last = now;
          for (let i = 0; i < 4; i++) {
            for (const [p, v] of [['x', 'vx'], ['y', 'vy']]) {
              at[v] += (-speed * speed * (at[p] - home[p]) - damping * at[v]) * dt;
              at[p] += at[v] * dt;
            }
          }
          const still = Math.abs(at.x - home.x) + Math.abs(at.y - home.y) < 0.3 && Math.abs(at.vx) + Math.abs(at.vy) < 6;
          frame = still ? 0 : requestAnimationFrame(step);
          draw();
        };
        frame = requestAnimationFrame(step);
      }
      const pick = bounce => change({ bounce: clamp(Math.round(bounce * 20) / 20, 0, MAX) });
      draggable(svg, handle, {
        move(p, drag) {
          const g = shape();
          if (drag) {
            held = true;
            cancelAnimationFrame(frame);
            frame = 0;
            Object.assign(at, { x: clamp(p.x, g.t, g.w - g.t), y: clamp(p.y, g.t, g.h * 1.02), vx: 0, vy: 0 });
          }
          pick(((p.y - g.top) / (g.bottom - g.top)) * MAX);
        },
        end() {
          held = false;
          release();
        },
        key(dir) {
          pick(state.bounce + dir * 0.05);
          at.y -= 18;
          release();
        },
      });
      return draw;
    })();

    const letterS = (() => {
      const { svg, out } = figure('S', 'Shade');
      const body = make('path', { class: 'body-line' }, svg);
      const caps = [0, 1].map(() => make('rect', { class: 'body' }, svg));
      const channel = make('path', { class: 'channel' }, svg);
      const bands = T.PALETTES.map(palette => make('path', { fill: 'none', stroke: palette.bright }, svg));
      const tips = [0, 1].map(() => make('circle', {}, svg));
      const handle = knob(svg, 'Shade: palet warna', 1, T.PALETTES.length);
      let length = 1;
      let at = null;
      let held = false;
      let frame = 0;
      const index = () => Math.max(0, T.PALETTES.findIndex(palette => palette.id === state.palette));
      const middle = i => ((i + 0.5) / T.PALETTES.length) * length;
      const snake = (w, h, inset) => {
        const t = h / 5;
        const r = (h - t) / 4;
        const left = r + t / 2;
        const right = Math.max(w - r - t / 2, left + 1);
        return `M${w - inset} ${t / 2}H${left}A${r} ${r} 0 0 0 ${left} ${h / 2}H${right}A${r} ${r} 0 0 1 ${right} ${h - t / 2}H${inset}`;
      };
      function draw() {
        const [w, h] = [svg.clientWidth, svg.clientHeight];
        if (!w) return;
        const t = h / 5;
        const rx = (t / 2) * round();
        set(body, { d: snake(w, h, rx), 'stroke-width': t });
        set(caps[0], { x: w - t, y: 0, width: t, height: t, rx });
        set(caps[1], { x: 0, y: h - t, width: t, height: t, rx });
        const d = snake(w, h, t * 0.5);
        const ribbon = t * 0.42;
        set(channel, { d, 'stroke-width': t * 0.62 });
        const before = length;
        length = channel.getTotalLength() || 1;
        const part = length / bands.length;
        bands.forEach((band, i) => set(band, { d, 'stroke-width': ribbon, 'stroke-dasharray': `${part + (i < bands.length - 1 ? 0.6 : 0)} ${length}`, 'stroke-dashoffset': -part * i }));
        set(tips[0], { cx: w - t * 0.5, cy: t / 2, r: ribbon / 2, fill: T.PALETTES[0].bright });
        set(tips[1], { cx: t * 0.5, cy: h - t / 2, r: ribbon / 2, fill: T.PALETTES.at(-1).bright });
        if (at === null || (!held && !frame)) at = middle(index());
        else if (before !== length && before > 1) at = (at / before) * length;
        const p = channel.getPointAtLength(clamp(at, 0, length));
        const { palette } = T.build(state);
        handle.place(p.x, p.y, Math.max(26, t * 0.7), round());
        handle.core.style.fill = palette.brand;
        const name = state.brand ? `warna sendiri ${state.brand}` : palette.name;
        set(handle.g, { 'aria-valuenow': index() + 1, 'aria-valuetext': name });
        out.textContent = name;
      }
      const nearest = (p, local) => {
        let [best, score] = [at, Infinity];
        for (let i = 0; i <= 160; i++) {
          const l = (i / 160) * length;
          if (local && Math.abs(l - at) > length * 0.16) continue;
          const q = channel.getPointAtLength(l);
          const s = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
          if (s < score) [score, best] = [s, l];
        }
        return best;
      };
      function glide() {
        cancelAnimationFrame(frame);
        frame = 0;
        const from = at;
        const to = middle(index());
        const spring = T.spring(state.bounce, state.duration);
        if (calm.matches) {
          at = to;
          return draw();
        }
        const start = performance.now();
        const step = now => {
          const elapsed = (now - start) / 1000;
          at = lerp(from, to, spring.at(elapsed));
          frame = elapsed * 1000 < spring.settle ? requestAnimationFrame(step) : 0;
          draw();
        };
        frame = requestAnimationFrame(step);
      }
      const pick = i => change({ palette: T.PALETTES[clamp(i, 0, T.PALETTES.length - 1)].id, brand: null });
      draggable(svg, handle, {
        move(p, drag) {
          const l = nearest(p, drag);
          if (drag) {
            held = true;
            cancelAnimationFrame(frame);
            frame = 0;
            at = l;
          }
          pick(Math.floor((l / length) * T.PALETTES.length));
          if (drag) draw();
        },
        end() {
          held = false;
          glide();
        },
        key(dir) {
          pick(index() + dir);
          glide();
        },
      });
      return draw;
    })();

    const draw = () => host.clientWidth && [letterF, letterM, letterS].forEach(letter => letter()); // nothing to measure while hidden
    new ResizeObserver(draw).observe(host);
    return { draw };
  };
})();
