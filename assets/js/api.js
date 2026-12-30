/* The data layer: accounts, sign-in, orders, services and settings.
   It plays the part of a server and keeps everything in localStorage, so the project runs without one.

   Going live? The pages only talk to Blau.api. Keep the names, arguments and results of the calls below
   (auth, services, orders, customers, users, stats, settings) and replace their bodies with fetch().
   Nothing in a browser can be trusted: a visitor can edit localStorage, so passwords, codes, roles and
   prices must be checked again on the server. README.md has an example. */
(() => {
  'use strict';
  const Blau = (window.Blau ??= {});

  const DB = 'blau.db';
  const TOKEN = 'blau.token';
  const MINUTE = 6e4;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;
  const RULES = {
    codeLife: 10 * MINUTE,
    codeTries: 5,
    resendAfter: 30 * 1000,
    loginTries: 5,
    loginPause: 60 * 1000,
    session: 8 * HOUR,
    remembered: 30 * DAY,
    slots: ['08.00', '10.00', '13.00', '16.00', '18.00'],
    pickupDays: 7,
  };

  /* Order of the stages. "waiting" needs a weighing first, "done" needs a payment. */
  const STAGES = ['waiting', 'received', 'washing', 'ironing', 'ready', 'done'];
  const IN_HOUSE = ['received', 'washing', 'ironing', 'ready'];
  const PAYMENTS = ['Tunai', 'QRIS', 'Transfer'];
  const ROLES = ['owner', 'staff', 'customer'];

  class ApiError extends Error {
    constructor(message, { fields = {}, code = 'invalid', wait = 0 } = {}) {
      super(message);
      Object.assign(this, { fields, code, wait });
    }
  }
  const fail = (message, extra) => {
    throw new ApiError(message, extra);
  };

  /* ---------- storage ---------- */
  let memory = null; // used when localStorage is blocked or full; lasts until the page closes
  const store = {
    get(key) {
      if (memory && key in memory) return memory[key];
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
        if (memory) delete memory[key];
      } catch {
        (memory ??= {})[key] = value;
      }
    },
  };
  const read = () => JSON.parse(store.get(DB));
  const listeners = {};
  const emit = (name, detail) => listeners[name]?.forEach(run => run(detail));

  /* Every change goes through here: read the latest copy, change it, write it back. */
  const write = change => {
    const db = read();
    const result = change(db);
    store.set(DB, JSON.stringify(db));
    emit('change');
    return result;
  };
  addEventListener('storage', event => {
    if (event.key === DB && event.newValue) emit('change', { other: true });
    if (event.key === TOKEN) emit('session');
  });

  const ready = (async () => {
    let db = null;
    try {
      db = read();
    } catch {
      /* damaged data: start over below */
    }
    if (db?.version !== 1) store.set(DB, JSON.stringify(await Blau.seed()));
  })();

  /* ---------- checks ---------- */
  const text = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const mailbox = value => text(value).toLowerCase();
  const phoneNumber = value => {
    const digits = String(value ?? '').replace(/[^\d+]/g, '');
    return digits.replace(/^(\+?62)/, '0');
  };
  const checks = {
    name: v => (v.length < 3 || v.length > 60) && 'Tulis nama, 3 sampai 60 huruf.',
    email: v => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && 'Alamat email belum lengkap. Contoh: rani@toko.id',
    phone: v => !/^08[1-9]\d{7,10}$/.test(v) && 'Tulis nomor yang diawali 08, 10 sampai 13 angka.',
    address: v => (v.length < 8 || v.length > 160) && 'Tulis alamat yang bisa dicari kurir, minimal 8 huruf.',
    password: v => (v.length < 8 || v.length > 128 || !/[a-z]/i.test(v) || !/\d/.test(v)) && 'Minimal 8 karakter, ada huruf dan angka.',
  };
  /* check({ name: 'Rani' }) stops with one message per wrong field. */
  const check = (values, extra = {}) => {
    const fields = { ...extra };
    for (const [key, value] of Object.entries(values)) {
      const problem = checks[key]?.(value);
      if (problem) fields[key] = problem;
    }
    for (const key of Object.keys(fields)) if (!fields[key]) delete fields[key];
    if (Object.keys(fields).length) fail('Periksa lagi isian yang ditandai.', { fields });
    return values;
  };
  const day = (ms = Date.now()) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  /* ---------- who is asking ---------- */
  const shown = user => user && { id: user.id, name: user.name, email: user.email, phone: user.phone, address: user.address ?? '', role: user.role, twoStep: user.twoStep, active: user.active, verified: user.verified, createdAt: user.createdAt, seenAt: user.seenAt };
  const visitor = db => {
    const token = store.get(TOKEN);
    const session = token && db.sessions.find(s => s.token === token && s.until > Date.now());
    const user = session && db.users.find(u => u.id === session.userId);
    return user?.active ? user : null;
  };
  const need = (db, ...roles) => {
    const user = visitor(db);
    if (!user) fail('Sesi sudah berakhir. Masuk lagi untuk melanjutkan.', { code: 'signed-out' });
    if (roles.length && !roles.includes(user.role)) fail('Akunmu tidak punya izin untuk ini.', { code: 'forbidden' });
    return user;
  };

  /* ---------- codes and sessions ---------- */
  const newCode = () => Blau.hash.random(6, '0123456789');
  const MAIL = {
    verify: code => ['Kode verifikasi akunmu', `${code} adalah kode untuk mengaktifkan akunmu. Berlaku 10 menit.`],
    login: code => ['Kode masuk', `${code} adalah kode untuk masuk ke akunmu. Berlaku 10 menit. Abaikan kalau bukan kamu.`],
    reset: code => ['Atur ulang kata sandi', `${code} adalah kode untuk mengganti kata sandimu. Berlaku 10 menit.`],
  };
  /* No mail server here, so "sent" mail is kept in the database and announced with an event. */
  const sendCode = (db, challenge, user) => {
    if (!user) return;
    const [subject, body] = MAIL[challenge.purpose](challenge.code);
    const mail = { to: user.email, subject, body, code: challenge.code, challenge: challenge.id, at: Date.now() };
    db.mails = [...db.mails, mail].slice(-10);
    setTimeout(() => emit('mail', mail), 500);
  };
  const challenge = (db, purpose, user, extra) => {
    const now = Date.now();
    db.challenges = db.challenges.filter(c => c.until > now && !(user && c.userId === user.id));
    const item = { id: Blau.hash.random(20), purpose, userId: user?.id ?? null, code: newCode(), tries: 0, sentAt: now, until: now + RULES.codeLife, ...extra };
    db.challenges.push(item);
    sendCode(db, item, user);
    return { step: 'code', purpose, challenge: item.id, email: extra?.email ?? user.email, resendAt: now + RULES.resendAfter };
  };
  const openSession = (db, user, remember) => {
    const now = Date.now();
    const token = Blau.hash.random(40);
    db.sessions = [...db.sessions.filter(s => s.until > now), { token, userId: user.id, at: now, until: now + (remember ? RULES.remembered : RULES.session) }];
    user.seenAt = now;
    store.set(TOKEN, token);
    return { step: 'done', user: shown(user) };
  };
  const secretFor = async password => {
    const salt = Blau.hash.random(16);
    return { salt, rounds: Blau.hash.ROUNDS, hash: await Blau.hash.password(password, salt, Blau.hash.ROUNDS) };
  };
  const matches = async (password, secret) => {
    // Unknown accounts take just as long, so timing does not reveal who is registered.
    const { salt, rounds, hash } = secret ?? { salt: 'tidak-ada', rounds: Blau.hash.ROUNDS, hash: '' };
    return (await Blau.hash.password(password, salt, rounds)) === hash;
  };

  const auth = {
    async register(input) {
      const values = check({ name: text(input.name), email: mailbox(input.email), phone: phoneNumber(input.phone), password: String(input.password ?? '') });
      const secret = await secretFor(values.password);
      return write(db => {
        const taken = db.users.find(u => u.email === values.email);
        if (taken?.verified) fail('Periksa lagi isian yang ditandai.', { fields: { email: 'Email ini sudah terdaftar. Masuk saja.' } });
        db.users = db.users.filter(u => u !== taken); // an earlier attempt that was never verified
        const user = { id: `u${Blau.hash.random(8)}`, name: values.name, email: values.email, phone: values.phone, role: 'customer', secret, verified: false, twoStep: false, active: true, createdAt: Date.now(), seenAt: null };
        db.users.push(user);
        return challenge(db, 'verify', user, { remember: true });
      });
    },

    async login({ email, password, remember }) {
      const address = mailbox(email);
      check({ email: address }, { password: !password && 'Tulis kata sandimu.' });
      const guard = read().guard[address];
      if (guard?.until > Date.now()) fail('Terlalu banyak percobaan.', { code: 'locked', wait: guard.until - Date.now() });
      const found = read().users.find(u => u.email === address);
      const right = await matches(String(password), found?.secret);
      return write(db => {
        const now = Date.now();
        const user = db.users.find(u => u.email === address);
        if (!right || !user?.secret) {
          const past = db.guard[address];
          const tries = (past && now - past.at < 15 * MINUTE ? past.tries : 0) + 1;
          const until = tries >= RULES.loginTries ? now + RULES.loginPause : 0;
          db.guard[address] = { tries: until ? 0 : tries, at: now, until };
          return { error: until ? ['Terlalu banyak percobaan.', { code: 'locked', wait: RULES.loginPause }] : ['Email atau kata sandi salah.', { code: 'wrong' }] };
        }
        delete db.guard[address];
        if (!user.active) return { error: ['Akun ini dinonaktifkan. Hubungi pemilik usaha.', { code: 'inactive' }] };
        if (!user.verified) return challenge(db, 'verify', user, { remember });
        if (user.twoStep) return challenge(db, 'login', user, { remember });
        return openSession(db, user, remember);
      });
    },

    /* The answer is the same whether or not the email is registered. */
    async forgot({ email }) {
      const address = mailbox(email);
      check({ email: address });
      return write(db => challenge(db, 'reset', db.users.find(u => u.email === address && u.active), { email: address }));
    },

    async confirm({ challenge: id, code }) {
      return write(db => {
        const item = db.challenges.find(c => c.id === id);
        if (!item || item.until < Date.now()) return { error: ['Kode sudah kedaluwarsa. Minta kode baru.', { code: 'expired' }] };
        if (item.tries >= RULES.codeTries) return { error: ['Terlalu banyak percobaan. Minta kode baru.', { code: 'expired' }] };
        const user = db.users.find(u => u.id === item.userId);
        if (!user || String(code) !== item.code) {
          item.tries++;
          const left = RULES.codeTries - item.tries;
          return { error: [left ? `Kode salah. Sisa ${left} percobaan.` : 'Terlalu banyak percobaan. Minta kode baru.', { code: left ? 'wrong' : 'expired' }] };
        }
        if (item.purpose === 'reset') {
          item.passed = true;
          item.until = Date.now() + RULES.codeLife;
          return { step: 'password', challenge: id };
        }
        db.challenges = db.challenges.filter(c => c !== item);
        user.verified = true;
        return openSession(db, user, item.remember);
      });
    },

    async resend({ challenge: id }) {
      return write(db => {
        const item = db.challenges.find(c => c.id === id);
        if (!item) fail('Mulai lagi dari awal, permintaannya sudah kedaluwarsa.', { code: 'restart' });
        const wait = item.sentAt + RULES.resendAfter - Date.now();
        if (wait > 0) fail('Tunggu sebentar sebelum meminta kode lagi.', { code: 'wait', wait });
        Object.assign(item, { code: newCode(), tries: 0, sentAt: Date.now(), until: Date.now() + RULES.codeLife });
        sendCode(db, item, db.users.find(u => u.id === item.userId));
        return { resendAt: Date.now() + RULES.resendAfter };
      });
    },

    async reset({ challenge: id, password }) {
      check({ password: String(password ?? '') });
      const secret = await secretFor(password);
      return write(db => {
        const item = db.challenges.find(c => c.id === id && c.passed && c.until > Date.now());
        if (!item) fail('Waktunya habis. Minta kode baru.', { code: 'restart' });
        const user = db.users.find(u => u.id === item.userId);
        Object.assign(user, { secret, verified: true });
        delete db.guard[user.email];
        db.challenges = db.challenges.filter(c => c !== item);
        db.sessions = db.sessions.filter(s => s.userId !== user.id); // sign out everywhere
        return openSession(db, user, false);
      });
    },

    async me() {
      return shown(visitor(read()));
    },

    async logout() {
      const token = store.get(TOKEN);
      write(db => void (db.sessions = db.sessions.filter(s => s.token !== token)));
      store.set(TOKEN, null);
    },

    async updateProfile(input) {
      const values = check({ name: text(input.name), phone: phoneNumber(input.phone) });
      const address = text(input.address);
      if (address) check({ address });
      return write(db => shown(Object.assign(need(db), values, { address })));
    },

    async changePassword({ current, password }) {
      const me = need(read());
      check({ password: String(password ?? '') });
      if (!(await matches(String(current ?? ''), me.secret))) fail('Periksa lagi isian yang ditandai.', { fields: { current: 'Kata sandi sekarang tidak cocok.' } });
      const secret = await secretFor(password);
      const token = store.get(TOKEN);
      return write(db => {
        const user = need(db);
        user.secret = secret;
        db.sessions = db.sessions.filter(s => s.userId !== user.id || s.token === token); // other devices sign in again
      });
    },

    async setTwoStep(on) {
      return write(db => shown(Object.assign(need(db), { twoStep: Boolean(on) })));
    },
  };

  /* ---------- services ---------- */
  const services = {
    async list({ all = false } = {}) {
      const db = read();
      if (all) need(db, 'owner', 'staff');
      return db.services.filter(s => all || s.active);
    },
    async save(input) {
      return write(db => {
        need(db, 'owner');
        const values = { name: text(input.name), note: text(input.note), unit: input.unit === 'pcs' ? 'pcs' : 'kg', price: Math.round(+input.price), hours: Math.round(+input.hours) };
        check({}, {
          name: (values.name.length < 3 || values.name.length > 40) && 'Tulis nama layanan, 3 sampai 40 huruf.',
          note: values.note.length > 80 && 'Maksimal 80 huruf.',
          price: !(values.price >= 500 && values.price <= 1e7) && 'Isi harga antara Rp 500 dan Rp 10.000.000.',
          hours: !(values.hours >= 1 && values.hours <= 720) && 'Isi lama pengerjaan, 1 sampai 720 jam.',
        });
        const twin = db.services.find(s => s.id !== input.id && s.name.toLowerCase() === values.name.toLowerCase());
        if (twin) fail('Periksa lagi isian yang ditandai.', { fields: { name: 'Sudah ada layanan dengan nama ini.' } });
        const old = db.services.find(s => s.id === input.id);
        if (old) return Object.assign(old, values);
        const item = { id: `l${Blau.hash.random(8)}`, active: true, ...values };
        db.services.push(item);
        return item;
      });
    },
    async setActive(id, active) {
      return write(db => {
        need(db, 'owner');
        const item = db.services.find(s => s.id === id) ?? fail('Layanan tidak ditemukan.');
        if (!active && db.services.filter(s => s.active && s.unit === 'kg').length === 1 && item.unit === 'kg' && item.active) fail('Sisakan minimal satu layanan kiloan, karena form jemput memakainya.');
        item.active = Boolean(active);
        return item;
      });
    },
    /* Old orders keep their own copy of the name and price, so removing a service is safe. */
    async remove(id) {
      return write(db => {
        need(db, 'owner');
        const item = db.services.find(s => s.id === id) ?? fail('Layanan tidak ditemukan.');
        if (item.unit === 'kg' && item.active && db.services.filter(s => s.active && s.unit === 'kg').length === 1) fail('Sisakan minimal satu layanan kiloan, karena form jemput memakainya.');
        db.services = db.services.filter(s => s !== item);
      });
    },
  };

  /* ---------- orders ---------- */
  const lineTotal = item => Math.round(item.unit === 'kg' ? (item.price * item.qty) / 1000 : item.price * item.qty);
  const find = (db, id) => db.orders.find(o => o.id === id) ?? fail('Pesanan tidak ditemukan.', { code: 'missing' });
  const note = (order, status, by) => {
    order.status = status;
    order.log.push({ status, at: Date.now(), by });
  };
  const freshCode = db => {
    for (;;) {
      const code = `BL-${Blau.hash.random(6)}`;
      if (!db.orders.some(o => o.code === code)) return code;
    }
  };
  const buildItems = (db, picked, order) => {
    const items = [];
    for (const { serviceId, qty } of picked ?? []) {
      const amount = Math.round(+qty);
      if (!amount) continue;
      // Prices come from the price list, never from the page.
      const service = db.services.find(s => s.id === serviceId) ?? fail('Layanan tidak ditemukan.');
      if (!(amount > 0 && amount <= (service.unit === 'kg' ? 100000 : 200))) fail(service.unit === 'kg' ? 'Berat paling banyak 100 kg per layanan.' : 'Jumlah paling banyak 200 potong per layanan.');
      items.push({ serviceId, name: service.name, unit: service.unit, price: service.price, qty: amount });
    }
    if (!items.length) fail('Isi berat atau jumlahnya dulu.', { code: 'empty' });
    order.items = items;
    order.total = items.reduce((sum, item) => sum + lineTotal(item), 0);
    order.dueAt = Date.now() + Math.max(...items.map(item => db.services.find(s => s.id === item.serviceId).hours)) * HOUR;
  };
  const SORTS = {
    code: o => o.code, name: o => o.name.toLowerCase(), total: o => o.total, status: o => STAGES.indexOf(o.status), createdAt: o => o.createdAt,
    paid: o => (o.paidAt ? 1 : 0),
  };
  const search = (db, { q = '', status = '', phone = '', sort = 'createdAt', dir = 'desc' } = {}) => {
    const words = q.toLowerCase().trim();
    const digits = words.replace(/\D/g, '');
    const key = SORTS[sort] ?? SORTS.createdAt;
    return db.orders
      .filter(o => (!status || (status === 'active' ? !['done', 'cancelled'].includes(o.status) : status === 'unpaid' ? !o.paidAt && o.total && o.status !== 'cancelled' : o.status === status)) && (!phone || o.phone === phone))
      .filter(o => !words || o.code.toLowerCase().includes(words) || o.name.toLowerCase().includes(words) || (digits.length > 3 && o.phone.includes(digits)))
      .sort((a, b) => {
        const [x, y] = [key(a), key(b)];
        return (x < y ? -1 : x > y ? 1 : b.createdAt - a.createdAt) * (dir === 'asc' ? 1 : -1);
      });
  };

  const orders = {
    /* Pickup request from the website. Anyone may send one; a signed-in customer also finds it in their account. */
    async create(input) {
      return write(db => {
        const me = visitor(db);
        const values = { name: text(input.name), phone: phoneNumber(input.phone), address: text(input.address) };
        const service = db.services.find(s => s.id === input.serviceId && s.active && s.unit === 'kg');
        const grams = Math.round(+input.grams);
        const last = day(Date.now() + (RULES.pickupDays - 1) * DAY);
        const slotOpen = RULES.slots.includes(input.slot) && new Date(`${input.date}T${String(input.slot).replace('.', ':')}`) > Date.now();
        check(values, {
          serviceId: !service && 'Pilih layanan yang tersedia.',
          grams: !(grams >= 500 && grams <= 50000) && 'Isi perkiraan 0,5 sampai 50 kg.',
          date: !(input.date >= day() && input.date <= last) && 'Pilih tanggal dalam 7 hari ke depan.',
          slot: !slotOpen && 'Jam ini sudah lewat. Pilih jam lain.',
          note: text(input.note).length > 160 && 'Maksimal 160 huruf.',
        });
        const order = {
          id: `o${Blau.hash.random(10)}`, code: freshCode(db), userId: me?.role === 'customer' ? me.id : null, ...values,
          serviceId: service.id, grams, date: input.date, slot: input.slot, note: text(input.note), status: 'waiting',
          items: [], total: 0, payment: null, paidAt: null, createdAt: Date.now(), dueAt: null, log: [],
        };
        note(order, 'waiting', null);
        db.orders.push(order);
        return { code: order.code, estimate: Math.round((service.price * grams) / 1000) };
      });
    },

    /* Public tracking: enough to follow the laundry, nothing that identifies the customer. */
    async track(code) {
      const wanted = text(code).toUpperCase().replace(/^BL[\s-]*/, '');
      const db = read();
      const order = wanted && db.orders.find(o => o.code === `BL-${wanted}`);
      if (!order) fail('Kode ini tidak ditemukan. Periksa lagi hurufnya.', { fields: { code: 'Kode ini tidak ditemukan. Periksa lagi hurufnya.' }, code: 'missing' });
      return {
        code: order.code, name: order.name.split(' ')[0], status: order.status, log: order.log.map(({ status, at }) => ({ status, at })),
        items: order.items, total: order.total, paid: Boolean(order.paidAt), dueAt: order.dueAt, date: order.date, slot: order.slot,
        service: db.services.find(s => s.id === order.serviceId)?.name ?? order.items[0]?.name ?? '', grams: order.grams,
      };
    },

    async mine() {
      const db = read();
      const me = need(db);
      return db.orders.filter(o => o.userId === me.id).sort((a, b) => b.createdAt - a.createdAt);
    },
    async cancelMine(id) {
      return write(db => {
        const me = need(db);
        const order = find(db, id);
        if (order.userId !== me.id) fail('Pesanan tidak ditemukan.', { code: 'missing' });
        if (order.status !== 'waiting') fail('Cucian sudah dijemput, jadi pesanan ini tidak bisa dibatalkan.');
        note(order, 'cancelled', me.name);
        return order;
      });
    },

    async list({ page = 1, per = 10, ...query } = {}) {
      const db = read();
      need(db, 'owner', 'staff');
      const rows = search(db, query);
      const pages = Math.max(1, Math.ceil(rows.length / per));
      const at = Math.min(Math.max(1, page), pages);
      return { rows: rows.slice((at - 1) * per, at * per), total: rows.length, pages, page: at };
    },
    async all(query) {
      const db = read();
      need(db, 'owner', 'staff');
      return search(db, query);
    },
    async get(id) {
      const db = read();
      need(db, 'owner', 'staff');
      return find(db, id);
    },

    /* The moment the scale decides: the estimate becomes a real price. */
    async weigh(id, picked) {
      return write(db => {
        const me = need(db, 'owner', 'staff');
        const order = find(db, id);
        if (order.paidAt) fail('Pesanan ini sudah dibayar, jadi timbangannya tidak bisa diubah.');
        if (!['waiting', 'received'].includes(order.status)) fail('Cucian sudah masuk mesin, jadi timbangannya tidak bisa diubah.');
        buildItems(db, picked, order);
        if (order.status === 'waiting') note(order, 'received', me.name);
        return order;
      });
    },
    async walkIn(input) {
      return write(db => {
        const me = need(db, 'owner', 'staff');
        const values = check({ name: text(input.name), phone: phoneNumber(input.phone) });
        const now = Date.now();
        const order = {
          id: `o${Blau.hash.random(10)}`, code: freshCode(db), userId: db.users.find(u => u.role === 'customer' && u.phone === values.phone)?.id ?? null, ...values,
          address: text(input.address) || 'Antar sendiri ke toko', serviceId: null, grams: 0, date: day(now), slot: null, note: text(input.note).slice(0, 160),
          status: 'waiting', items: [], total: 0, payment: null, paidAt: null, createdAt: now, dueAt: null, log: [],
        };
        buildItems(db, input.items, order);
        order.serviceId = order.items[0].serviceId;
        note(order, 'received', me.name);
        db.orders.push(order);
        return order;
      });
    },
    async move(id, status) {
      return write(db => {
        const me = need(db, 'owner', 'staff');
        const order = find(db, id);
        if (order.status === status) return order;
        if (['done', 'cancelled'].includes(order.status)) fail('Pesanan ini sudah ditutup.');
        if (order.status === 'waiting') fail('Timbang dulu cuciannya, baru bisa dipindah.', { code: 'weigh' });
        if (status === 'done') {
          if (order.status !== 'ready') fail('Tandai siap diantar dulu.');
          if (!order.paidAt) fail('Catat pembayarannya dulu.', { code: 'pay' });
        } else if (!IN_HOUSE.includes(status)) fail('Tahap ini tidak bisa dipilih.');
        note(order, status, me.name);
        return order;
      });
    },
    async pay(id, method) {
      return write(db => {
        need(db, 'owner', 'staff');
        const order = find(db, id);
        if (!PAYMENTS.includes(method)) fail('Pilih cara bayar.');
        if (!order.total || order.status === 'cancelled') fail('Timbang dulu cuciannya supaya totalnya ada.');
        if (order.paidAt) fail('Pesanan ini sudah dibayar.');
        Object.assign(order, { payment: method, paidAt: Date.now() });
        return order;
      });
    },
    async cancel(id) {
      return write(db => {
        const me = need(db, 'owner', 'staff');
        const order = find(db, id);
        if (['done', 'cancelled'].includes(order.status)) fail('Pesanan ini sudah ditutup.');
        if (order.paidAt) fail('Pesanan yang sudah dibayar tidak bisa dibatalkan.');
        note(order, 'cancelled', me.name);
        return order;
      });
    },
  };

  /* ---------- people ---------- */
  const customers = {
    async list({ q = '', sort = 'lastAt', dir = 'desc', page = 1, per = 10 } = {}) {
      const db = read();
      need(db, 'owner', 'staff');
      const people = new Map();
      for (const order of db.orders) {
        const person = people.get(order.phone) ?? { phone: order.phone, orders: 0, spent: 0, lastAt: 0, member: false };
        person.orders++;
        if (order.paidAt) person.spent += order.total;
        if (order.createdAt >= person.lastAt) Object.assign(person, { name: order.name, address: order.address, lastAt: order.createdAt });
        person.member ||= Boolean(order.userId);
        people.set(order.phone, person);
      }
      const words = q.toLowerCase().trim();
      const digits = words.replace(/\D/g, '');
      const rows = [...people.values()].filter(p => !words || p.name.toLowerCase().includes(words) || (digits.length > 3 && p.phone.includes(digits)));
      const key = p => (sort === 'name' ? p.name.toLowerCase() : p[sort] ?? p.lastAt);
      rows.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * (dir === 'asc' ? 1 : -1));
      const pages = Math.max(1, Math.ceil(rows.length / per));
      const at = Math.min(Math.max(1, page), pages);
      return { rows: rows.slice((at - 1) * per, at * per), total: rows.length, pages, page: at };
    },
  };

  const users = {
    async list() {
      const db = read();
      need(db, 'owner');
      return db.users.map(user => ({ ...shown(user), invited: !user.secret })).sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
    },
    /* The new colleague has no password yet and creates one through "Lupa sandi". */
    async invite(input) {
      return write(db => {
        need(db, 'owner');
        const values = { name: text(input.name), email: mailbox(input.email), phone: phoneNumber(input.phone) };
        check(values, { role: !['owner', 'staff'].includes(input.role) && 'Pilih peran.' });
        if (db.users.some(u => u.email === values.email)) fail('Periksa lagi isian yang ditandai.', { fields: { email: 'Email ini sudah dipakai akun lain.' } });
        const user = { id: `u${Blau.hash.random(8)}`, ...values, role: input.role, secret: null, verified: false, twoStep: false, active: true, createdAt: Date.now(), seenAt: null };
        db.users.push(user);
        return shown(user);
      });
    },
    async update(id, { role, active }) {
      return write(db => {
        const me = need(db, 'owner');
        const user = db.users.find(u => u.id === id) ?? fail('Akun tidak ditemukan.');
        if (user === me) fail('Peran dan status akunmu sendiri hanya bisa diubah pemilik lain.');
        if (role !== undefined) {
          if (!ROLES.includes(role)) fail('Pilih peran.');
          user.role = role;
        }
        if (active !== undefined) user.active = Boolean(active);
        db.sessions = db.sessions.filter(s => s.userId !== id); // new rights apply from the next sign-in
        return shown(user);
      });
    },
  };

  /* ---------- numbers for the dashboard ---------- */
  const stats = {
    async overview() {
      const db = read();
      need(db, 'owner', 'staff');
      const now = Date.now();
      const today = new Date(now).setHours(0, 0, 0, 0);
      const shiftDay = (ms, days) => {
        const d = new Date(ms);
        d.setDate(d.getDate() + days); // follows the calendar, also where clocks change
        return d.getTime();
      };
      const paid = db.orders.filter(o => o.paidAt);
      const between = (from, to) => paid.filter(o => o.paidAt >= from && o.paidAt < to).reduce((sum, o) => sum + o.total, 0);
      const week = shift => Array.from({ length: 7 }, (_, i) => {
        const from = shiftDay(today, i - 6 - shift);
        return { date: day(from), total: between(from, shiftDay(from, 1)) };
      });
      const first = new Date(now);
      first.setDate(1);
      first.setHours(0, 0, 0, 0);
      const before = new Date(first);
      before.setMonth(before.getMonth() - 1);
      // Compare with the same number of days last month, not with the whole of it.
      const beforeEnd = Math.min(first.getTime(), before.getTime() + (now - first.getTime()));
      const active = db.orders.filter(o => !['done', 'cancelled'].includes(o.status));
      const month = paid.filter(o => o.paidAt >= first.getTime());
      return {
        week: week(0), weekBefore: week(7),
        month: { total: between(first.getTime(), now + 1), before: between(before.getTime(), beforeEnd), orders: month.length, grams: month.flatMap(o => o.items).filter(i => i.unit === 'kg').reduce((sum, i) => sum + i.qty, 0) },
        active: active.sort((a, b) => STAGES.indexOf(a.status) - STAGES.indexOf(b.status) || a.createdAt - b.createdAt),
        pickups: active.filter(o => o.status === 'waiting').sort((a, b) => `${a.date}${a.slot}`.localeCompare(`${b.date}${b.slot}`)),
        unpaid: active.filter(o => o.total && !o.paidAt),
        late: active.filter(o => o.dueAt && o.dueAt < now && o.status !== 'ready').length,
        feed: db.orders.flatMap(o => o.log.map(entry => ({ ...entry, id: o.id, code: o.code, name: o.name }))).sort((a, b) => b.at - a.at).slice(0, 7),
      };
    },
    async waiting() {
      const db = read();
      need(db, 'owner', 'staff');
      return db.orders.filter(o => o.status === 'waiting').sort((a, b) => b.createdAt - a.createdAt);
    },
  };

  /* ---------- settings ---------- */
  const settings = {
    async get() {
      return read().settings;
    },
    async saveShop(input) {
      return write(db => {
        need(db, 'owner');
        const values = { name: text(input.name), phone: phoneNumber(input.phone), address: text(input.address), open: text(input.open), close: text(input.close), radius: Math.round(+input.radius) };
        const hour = v => !/^([01]\d|2[0-3])\.[0-5]\d$/.test(v) && 'Tulis seperti 07.00.';
        check({ phone: values.phone, address: values.address }, {
          name: (values.name.length < 2 || values.name.length > 24) && 'Tulis nama usaha, 2 sampai 24 huruf.',
          open: hour(values.open),
          close: hour(values.close) || (values.close <= values.open && 'Jam tutup harus setelah jam buka.'),
          radius: !(values.radius >= 1 && values.radius <= 50) && 'Isi 1 sampai 50 km.',
        });
        return Object.assign(db.settings, values);
      });
    },
    async saveTheme(theme) {
      return write(db => {
        need(db, 'owner');
        const { brand, palette, radius, bounce, duration } = theme;
        if (brand !== null && !/^#[0-9a-f]{6}$/i.test(brand)) fail('Tulis kode warna seperti #2340e0.');
        if (![radius, bounce, duration].every(Number.isFinite)) fail('Tema tidak lengkap.');
        db.settings.theme = { brand, palette: String(palette), radius: Math.min(28, Math.max(0, radius)), bounce: Math.min(0.7, Math.max(0, bounce)), duration: Math.min(900, Math.max(200, duration)) };
        return db.settings.theme;
      });
    },
  };

  const data = {
    async reset() {
      need(read(), 'owner');
      const fresh = await Blau.seed();
      const session = read().sessions.find(s => s.token === store.get(TOKEN));
      if (session && fresh.users.some(u => u.id === session.userId)) fresh.sessions = [session];
      store.set(DB, JSON.stringify(fresh));
      emit('change');
    },
  };

  /* ---------- the public surface ---------- */
  const api = {
    ApiError, RULES, STAGES, PAYMENTS, lineTotal, day,
    /* Milliseconds every call takes, so loading states can be seen. Set to 0 to switch it off. */
    latency: 280,
    /* 'change': data changed here or in another tab. 'mail': a simulated email. 'session': signed in or out in another tab. */
    on(name, run) {
      (listeners[name] ??= new Set()).add(run);
      return () => listeners[name].delete(run);
    },
    blocked: () => Boolean(memory),
  };
  const QUICK = new Set(['me', 'get', 'overview', 'waiting', 'all', 'list', 'mine']); // reads answer at once
  for (const [group, calls] of Object.entries({ auth, services, orders, customers, users, stats, settings, data })) {
    api[group] = {};
    for (const [name, call] of Object.entries(calls)) {
      api[group][name] = async (...args) => {
        await ready;
        if (api.latency && !QUICK.has(name)) await new Promise(done => setTimeout(done, api.latency));
        const result = await call(...args);
        // Failed tries still have to be written down, so those calls return the error instead of throwing it.
        if (result?.error) fail(...result.error);
        return result === undefined ? undefined : structuredClone(result);
      };
    }
  }
  Blau.api = api;
})();
