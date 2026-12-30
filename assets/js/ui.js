/* Small helpers shared by every page: safe HTML, formatting, forms, toasts, the session guard and the order tracker. */
(() => {
  'use strict';
  const { api, garments } = Blau;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- safe HTML ---------- */
  /* html`<b>${name}</b>` escapes every value, so names and notes can never turn into markup.
     Only strings built by html`` itself are inserted as they are. */
  class Markup {
    constructor(text) {
      this.text = text;
    }
  }
  const escape = value => String(value).replace(/[&<>"'`]/g, c => `&#${c.charCodeAt(0)};`);
  const show = value => {
    if (value instanceof Markup) return value.text;
    if (Array.isArray(value)) return value.map(show).join('');
    return value === null || value === undefined || value === false ? '' : escape(value);
  };
  const html = (parts, ...values) => new Markup(parts.reduce((out, part, i) => out + show(values[i - 1]) + part));
  const put = (element, markup) => {
    if (!(markup instanceof Markup)) throw new TypeError('put() only takes html``');
    element.innerHTML = markup.text;
    FMS.mount(element);
    return element;
  };

  /* ---------- icons: 24px grid, from the FMS set ---------- */
  const ICONS = {
    home: '<path d="M4 11l8-7 8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5z"/>',
    basket: '<path d="M3.5 9.5h17l-1.8 9.7a1 1 0 0 1-1 .8H6.3a1 1 0 0 1-1-.8zM7.5 9.5 10 4M16.5 9.5 14 4M9 13v3.5M12 13v3.5M15 13v3.5"/>',
    tag: '<path d="M12.5 3.5h8v8L11 21l-8-8zM16.8 7.2h.01"/>',
    users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.5c.7-3.4 3.4-5.2 6.5-5.2s5.8 1.8 6.5 5.2M15.5 5.3a3.5 3.5 0 0 1 0 6.4M18 14.7c1.9.8 3.1 2.4 3.5 4.8"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c.9-4 4-6 7.5-6s6.6 2 7.5 6"/>',
    key: '<circle cx="8" cy="15.5" r="4.5"/><path d="M11.3 12.3 20 3.5M16.5 7l3 3M14 9.5l2 2"/>',
    tune: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    back: '<path d="M19 12H5.5M11 6l-6 6 6 6"/>',
    next: '<path d="M5 12h13.5M13 6l6 6-6 6"/>',
    edit: '<path d="M4.5 19.5l.8-4L16 4.8a1.5 1.5 0 0 1 2.1 0l1.1 1.1a1.5 1.5 0 0 1 0 2.1L8.5 18.7z"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m4 7.5 8 6 8-6"/>',
    chat: '<path d="M12 4a8 8 0 0 0-6.9 12L4 20l4.2-1.1A8 8 0 1 0 12 4zM9 10.5h6M9 13.5h4"/>',
    pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    receipt: '<path d="m6 3.5 2 1.5 2-1.5L12 5l2-1.5L16 5l2-1.5v17L16 19l-2 1.5-2-1.5-2 1.5L8 19l-2 1.5zM9 9.5h6M9 13.5h6"/>',
    download: '<path d="M12 4.5v11M7.5 11l4.5 4.5 4.5-4.5M4.5 15.5v4h15v-4"/>',
    logout: '<path d="M10 4.5H5v15h5M9.5 12H20M16 7.5l4.5 4.5-4.5 4.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  };
  const icon = name => new Markup(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`);
  for (const spot of $$('[data-icon]')) spot.outerHTML = icon(spot.dataset.icon).text;

  /* ---------- formatting ---------- */
  const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
  const fine = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
  const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });
  const dateOf = options => new Intl.DateTimeFormat('id-ID', options);
  const shortDay = dateOf({ day: 'numeric', month: 'short' });
  const fullDay = dateOf({ day: 'numeric', month: 'long', year: 'numeric' });
  const stamp = dateOf({ dateStyle: 'short', timeStyle: 'short' });
  const daysFromToday = ms => Math.round((new Date(ms).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  const dayName = ms => ({ '-1': 'Kemarin', 0: 'Hari ini', 1: 'Besok' })[daysFromToday(ms)] ?? shortDay.format(ms);
  const format = {
    rupiah: n => `Rp ${number.format(Math.round(n))}`,
    number: n => number.format(n),
    kilo: grams => `${number.format(grams / 1000)} kg`,
    grams: grams => `${fine.format(grams / 1000)} kg`, // two decimals, for single garments
    amount: item => (item.unit === 'kg' ? format.kilo(item.qty) : `${item.qty} potong`),
    price: service => `${format.rupiah(service.price)} per ${service.unit === 'kg' ? 'kg' : 'potong'}`,
    when: ms => `${dayName(ms)}, ${clock.format(ms)}`,
    day: value => dayName(typeof value === 'string' ? new Date(`${value}T00:00`) : value),
    /* The same words in the middle of a sentence: "besok, 08.00", but still "25 Des". */
    mid: words => words.replace(/^(Hari ini|Besok|Kemarin)/, word => word.toLowerCase()),
    fullDay: value => fullDay.format(value),
    stamp: ms => stamp.format(ms), // for paper, where "hari ini" goes stale
    phone: digits => digits.replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3'),
    slot: start => (start ? `${start} sampai ${String(+start.slice(0, 2) + 2).padStart(2, '0')}.00` : ''),
    hours: h => (h < 24 ? `${h} jam` : `${number.format(h / 24)} hari`),
    chat: (digits, message) => `https://wa.me/${digits.replace(/^0/, '62')}?text=${encodeURIComponent(message)}`,
  };

  const STAGE = {
    waiting: 'Menunggu dijemput', received: 'Sudah ditimbang', washing: 'Dicuci', ironing: 'Disetrika', ready: 'Siap diantar', done: 'Selesai', cancelled: 'Dibatalkan',
  };
  const ROLE = { owner: 'Pemilik', staff: 'Kasir', customer: 'Pelanggan' };

  /* ---------- notes for this tab: drafts, the basket, the step someone is on ---------- */
  const spare = {};
  const tab = {
    get(key) {
      try {
        return JSON.parse(sessionStorage.getItem(key));
      } catch {
        return spare[key] ?? null;
      }
    },
    set(key, value) {
      try {
        sessionStorage.setItem(key, JSON.stringify(value));
      } catch {
        spare[key] = value; // blocked storage: good enough until the page closes
      }
    },
  };

  /* ---------- toasts ---------- */
  const stack = $('.fms-toasts');
  const toast = (text, options = {}) => stack?.push({ text, ...options });

  /* ---------- numbers that roll to their new value ---------- */
  const rolling = new WeakMap();
  function roll(element, to, write = format.number) {
    const from = rolling.get(element)?.now ?? 0;
    const state = { now: from };
    rolling.set(element, state);
    if (calm.matches || from === to) {
      state.now = to;
      element.textContent = write(to);
      return;
    }
    const start = performance.now();
    const step = now => {
      if (rolling.get(element) !== state) return; // a newer value took over
      const t = Math.min(1, (now - start) / 520);
      state.now = from + (to - from) * (1 - (1 - t) ** 4);
      element.textContent = write(t < 1 ? state.now : to);
      if (t < 1) requestAnimationFrame(step);
      else state.now = to;
    };
    requestAnimationFrame(step);
  }

  /* ---------- forms ---------- */
  /* Every field sits in an element with data-field="name" that also holds a <p> for help and errors. */
  const noteOf = box => $(':scope > p', box) ?? $('p', box);
  const helps = new WeakMap(); // the original help, kept as elements because it can hold a button
  function setError(form, name, message) {
    const box = $(`[data-field="${name}"]`, form);
    if (!box) return false;
    const note = noteOf(box);
    if (!helps.has(note)) helps.set(note, [...note.childNodes]);
    note.replaceChildren(...(message ? [message] : helps.get(note)));
    box.classList.toggle('is-error', Boolean(message));
    for (const input of $$('input, textarea', box)) {
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
    return true;
  }
  const clearErrors = form => {
    for (const box of $$('[data-field].is-error', form)) setError(form, box.dataset.field, '');
    const summary = $('.form-error', form);
    if (summary) summary.hidden = true;
  };
  function showErrors(form, error) {
    let first = null;
    for (const [name, message] of Object.entries(error.fields ?? {})) {
      if (setError(form, name, message)) first ??= $(`[data-field="${name}"]`, form);
    }
    const summary = $('.form-error', form);
    if (summary && !first) {
      summary.textContent = error.message;
      summary.hidden = false;
    }
    $('input:not([type="hidden"]), textarea, button', first ?? form)?.focus();
  }
  /* What the browser itself can tell: empty or malformed fields. */
  function complete(form) {
    clearErrors(form);
    const fields = {};
    for (const input of $$('[data-field] input, [data-field] textarea', form)) {
      if (input.disabled || input.validity.valid) continue;
      const box = input.closest('[data-field]');
      fields[box.dataset.field] ??= noteOf(box).dataset.error ?? 'Isian ini wajib.';
    }
    if (!Object.keys(fields).length) return true;
    showErrors(form, { fields, message: '' });
    return false;
  }
  /* submitWith(form, values => promise): runs once per press, with the button showing its progress. */
  function submitWith(form, run) {
    form.noValidate = true;
    let busy = false;
    form.addEventListener('submit', event => event.preventDefault());
    form.addEventListener('input', event => {
      const box = event.target.closest('[data-field].is-error');
      if (box) setError(form, box.dataset.field, '');
      const summary = $('.form-error', form);
      if (summary) summary.hidden = true;
    });
    const work = async () => {
      busy = true;
      try {
        return await run(Object.fromEntries(new FormData(form)));
      } catch (error) {
        report(error, form);
        throw error;
      } finally {
        busy = false;
      }
    };
    const button = $('[type="submit"]', form) ?? $(`[type="submit"][form="${form.id}"]`);
    // Stop the press before the button starts its animation when something is still missing.
    (button.form === form && form.contains(button) ? form : button.parentElement).addEventListener('click', event => {
      if (event.target.closest('[type="submit"]') !== button) return;
      if (busy || !complete(form)) {
        event.stopPropagation();
        event.preventDefault();
      }
    }, true);
    if (button.matches('.fms-async')) button.addEventListener('fms:run', event => event.detail.until(work()));
    else {
      button.addEventListener('click', async () => {
        button.setAttribute('aria-busy', 'true');
        await work().catch(() => {});
        button.removeAttribute('aria-busy');
      });
    }
  }

  /* One place that decides what an error looks like. */
  function report(error, form) {
    if (!(error instanceof api.ApiError)) {
      console.error(error);
      toast('Ada yang tidak beres. Muat ulang halaman, lalu coba lagi.', { tone: 'danger' });
    } else if (error.code === 'signed-out') leave();
    else if (form) showErrors(form, error);
    else toast(error.message, { tone: 'danger' });
  }

  /* ---------- session ---------- */
  const home = user => (user.role === 'customer' ? 'akun.html' : 'admin.html');
  let leaving = false; // the first reason to leave decides where to
  const leave = () => {
    if (leaving) return;
    leaving = true;
    const page = location.pathname.split('/').pop() || 'index.html';
    location.replace(`masuk.html?lanjut=${encodeURIComponent(page + location.hash)}`);
  };
  /* Shows the page only to these roles. Everyone else is sent to the right place. */
  async function guard(...roles) {
    const me = await api.auth.me();
    if (me && roles.includes(me.role)) {
      document.documentElement.dataset.ready = '';
      api.on('session', async () => (await api.auth.me())?.id === me.id || leave());
      setInterval(async () => document.hidden || (await api.auth.me()) || leave(), 30e3); // sessions also end by themselves
      return me;
    }
    if (me) location.replace(home(me));
    else if (location.protocol === 'file:' && location.search === '?masuk') separated();
    else leave();
    return new Promise(() => {}); // the page is on its way out
  }
  /* Some browsers give every file:// page its own storage, so the sign-in does not carry over. */
  function separated() {
    document.documentElement.dataset.ready = '';
    document.body.innerHTML = '';
    document.body.append(Object.assign(document.createElement('main'), { className: 'notice' }));
    put($('.notice'), html`<h1>Buka lewat server lokal</h1>
      <p>Browser ini memisahkan penyimpanan tiap berkas kalau halaman dibuka langsung dari folder, jadi status masukmu tidak terbawa. Jalankan salah satu perintah ini di folder project, lalu buka <b>http://localhost:8000</b>.</p>
      <pre>python3 -m http.server 8000
php -S localhost:8000</pre>`);
  }
  async function signOut() {
    leaving = true;
    await api.auth.logout();
    location.href = 'index.html';
  }

  /* ---------- light and dark ---------- */
  const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  const labelMode = () => {
    for (const button of $$('[data-mode]')) {
      put(button, icon(isDark() ? 'sun' : 'moon'));
      button.setAttribute('aria-label', isDark() ? 'Pakai mode terang' : 'Pakai mode gelap');
    }
  };
  function switchMode(button) {
    const apply = () => {
      document.documentElement.dataset.theme = isDark() ? 'light' : 'dark';
      try {
        localStorage.setItem('blau.mode', document.documentElement.dataset.theme);
      } catch {
        /* the choice then only lasts for this page */
      }
      labelMode();
      dispatchEvent(new Event('blau:mode'));
    };
    if (!document.startViewTransition || calm.matches) return apply();
    // The new mode opens as a circle from the button.
    const box = button.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.documentElement.classList.add('is-switching');
    const change = document.startViewTransition(apply);
    change.ready.then(() => document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
      { duration: 560, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' },
    )).catch(() => {});
    change.finished.finally(() => document.documentElement.classList.remove('is-switching'));
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-mode]');
    if (button) switchMode(button);
    if (event.target.closest('[data-sign-out]')) signOut();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', labelMode);
  labelMode();

  /* ---------- each order has its own garment ---------- */
  const images = {};
  const garmentOf = code => garments.list[[...code].reduce((sum, c) => sum + c.charCodeAt(0) * 7, 0) % garments.list.length];
  const garmentImage = (id, className = '') => {
    images[id] ??= garments.paint(id, 0.62).toDataURL();
    const { w, h } = garments.byId[id];
    return html`<img class="${className}" src="${images[id]}" width="${Math.round(w * 0.62)}" height="${Math.round(h * 0.62)}" alt="" draggable="false">`;
  };

  /* ---------- the tracker: a garment that travels along five pegs ---------- */
  const PEGS = [
    ['Dijemput', 'Kurir datang di jam yang kamu pilih.'],
    ['Ditimbang', 'Berat dicatat, harganya jadi pasti.'],
    ['Dicuci', 'Satu pesanan satu mesin, tidak dicampur.'],
    ['Disetrika', 'Lalu dilipat dan dibungkus.'],
    ['Diantar', 'Bayar saat cucianmu sampai.'],
  ];
  const pegOf = status => ({ waiting: 0, received: 1, washing: 2, ironing: 3, ready: 4, done: 4 })[status] ?? -1;
  /* tracker(element, order): without an order it explains the five stages. */
  function tracker(element, order) {
    const at = order ? pegOf(order.status) : 0;
    const times = {};
    for (const { status, at: ms } of order?.log ?? []) times[pegOf(status)] = ms;
    if (!element.firstElementChild) {
      put(element, html`<svg class="rope-line" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0Q50 20 100 0" /></svg>
        <span class="rope-cloth" aria-hidden="true"></span>
        <ol>${PEGS.map(([name]) => html`<li><b>${name}</b><span></span></li>`)}</ol>`);
    }
    const cloth = $('.rope-cloth', element);
    const id = garmentOf(order?.code ?? 'kaus').id;
    if (cloth.dataset.id !== id) {
      cloth.dataset.id = id;
      put(cloth, garmentImage(id));
    }
    cloth.hidden = order?.status === 'cancelled';
    element.style.setProperty('--at', Math.max(0, at));
    cloth.classList.remove('is-moving');
    void cloth.offsetWidth;
    cloth.classList.add('is-moving');
    $$('li', element).forEach((peg, i) => {
      peg.toggleAttribute('data-done', Boolean(order) && (i < at || order.status === 'done'));
      if (order && i === at && order.status !== 'done') peg.setAttribute('aria-current', 'step');
      else peg.removeAttribute('aria-current');
      $('span', peg).textContent = !order ? PEGS[i][1] : times[i] && i <= at ? format.when(times[i]) : i > at ? 'Menunggu' : '';
    });
  }

  /* Files can be saved from a normal page. Inside a sandboxed frame that is blocked, so the text is copied instead. */
  async function saveText(filename, text, type = 'text/csv') {
    if (window.top !== window.self) {
      try {
        await navigator.clipboard.writeText(text);
        toast('Pratinjau ini tidak bisa mengunduh berkas, jadi isinya disalin.');
      } catch {
        toast('Pratinjau ini tidak bisa mengunduh berkas.', { tone: 'danger' });
      }
      return;
    }
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` })), download: filename });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  Object.assign(Blau, { $, $$, html, put, icon, format, tab, STAGE, ROLE, toast, roll, submitWith, setError, showErrors, clearErrors, report, guard, home, signOut, garmentOf, garmentImage, tracker, saveText, calm, isDark });

  /* The shop's own details, wherever a page mentions them. */
  api.settings.get().then(shop => {
    for (const spot of $$('[data-shop]')) spot.textContent = spot.dataset.shop === 'phone' ? format.phone(shop.phone) : shop[spot.dataset.shop];
    for (const logo of $$('.logo')) {
      logo.classList.toggle('is-text', shop.name !== 'Blau');
      logo.dataset.name = shop.name;
    }
    document.title = document.title.replace(/^Blau/, shop.name);
    if (api.blocked()) toast('Browser memblokir penyimpanan, jadi pesanan dan status masuk tidak bisa disimpan.', { tone: 'danger', life: 9000 });
  });
})();
