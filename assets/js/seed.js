/* Sample data, created relative to today so the dashboard always looks alive. All people and numbers are made up:
   0840 is not a prefix used by any Indonesian operator. */
(() => {
  'use strict';
  const Blau = (window.Blau ??= {});
  const HOUR = 36e5;
  const DAY = 24 * HOUR;

  Blau.SAMPLE_PASSWORD = 'jemuran123';
  Blau.SAMPLE_CODE = 'BL-CUC1AN';

  const PEOPLE = [
    ['Sinta Maharani', 'Jalan Melati 7, pagar hijau'],
    ['Yoga Saputra', 'Jalan Kenanga 31'],
    ['Dewi Kartika', 'Perumahan Taman Sari blok C2 nomor 9'],
    ['Arif Nugroho', 'Jalan Anggrek 18, lantai 2'],
    ['Maya Anggraini', 'Jalan Flamboyan 4'],
    ['Hendra Gunawan', 'Ruko Mawar 12'],
    ['Putri Amelia', 'Kos Bu Ratna, Jalan Dahlia 22 kamar 5'],
    ['Rizal Fahmi', 'Jalan Cempaka 40'],
    ['Nurul Hidayah', 'Jalan Teratai 3, sebelah musala'],
    ['Teguh Santoso', 'Perumahan Taman Sari blok A5 nomor 2'],
    ['Laras Ayuningtyas', 'Jalan Bougenville 15'],
    ['Dimas Prakoso', 'Jalan Kamboja 9'],
    ['Fitri Handayani', 'Apartemen Sakura, menara 2 unit 11B'],
    ['Eko Wahyudi', 'Jalan Soka 27'],
  ];

  const SERVICES = [
    ['Cuci setrika', 'Dicuci, disetrika, lalu dilipat.', 'kg', 8000, 48],
    ['Cuci lipat', 'Tanpa setrika, untuk baju rumah.', 'kg', 6000, 48],
    ['Setrika saja', 'Untuk pakaian yang sudah bersih.', 'kg', 5000, 24],
    ['Kilat', 'Masuk sebelum pukul 12.00, selesai sore.', 'kg', 15000, 6],
    ['Bed cover', 'Ukuran apa saja.', 'pcs', 35000, 72],
    ['Selimut', 'Tebal maupun tipis.', 'pcs', 25000, 48],
    ['Jas atau kebaya', 'Dicuci terpisah dan digantung.', 'pcs', 40000, 72],
    ['Sepatu', 'Per pasang, termasuk tali.', 'pcs', 35000, 72],
    ['Boneka', 'Sampai tinggi 60 cm.', 'pcs', 20000, 72],
  ];

  /* The same numbers every time, so screenshots and tests stay comparable. */
  function dice(seed) {
    let s = seed;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  Blau.seed = async (now = Date.now()) => {
    const roll = dice(11);
    const pick = list => list[Math.floor(roll() * list.length)];
    const midnight = new Date(now).setHours(0, 0, 0, 0);
    const local = ms => {
      const d = new Date(ms);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    const services = SERVICES.map(([name, note, unit, price, hours], i) => ({ id: `l${i + 1}`, name, note, unit, price, hours, active: true }));
    const phone = i => `0840${String(12340071 + i * 7919).slice(0, 8)}`;

    const account = async (id, name, email, role, extra) => {
      const salt = Blau.hash.random(16);
      return {
        id, name, email, role,
        phone: `0840${String(55500000 + id.charCodeAt(1) * 1371).slice(0, 8)}`,
        secret: { salt, rounds: Blau.hash.ROUNDS, hash: await Blau.hash.password(Blau.SAMPLE_PASSWORD, salt, Blau.hash.ROUNDS) },
        verified: true, twoStep: false, active: true, createdAt: now - 200 * DAY, seenAt: null,
        ...extra,
      };
    };
    const users = await Promise.all([
      account('u1', 'Rani Wijaya', 'pemilik@blau.test', 'owner', { twoStep: true }),
      account('u2', 'Bagas Pratama', 'kasir@blau.test', 'staff', { createdAt: now - 160 * DAY }),
      account('u3', 'Sinta Maharani', 'pelanggan@blau.test', 'customer', { phone: phone(0), address: PEOPLE[0][1], createdAt: now - 90 * DAY }),
    ]);

    const STAGES = ['waiting', 'received', 'washing', 'ironing', 'ready', 'done'];
    const orders = [];
    const add = (createdAt, stage, options = {}) => {
      const who = options.who ?? Math.floor(roll() * PEOPLE.length);
      const [name, address] = PEOPLE[who];
      const service = options.service ?? pick([services[0], services[0], services[0], services[1], services[1], services[2], services[3]]);
      const grams = options.grams ?? Math.round((1.6 + roll() * 6.4) * 10) * 100;
      const reached = STAGES.indexOf(stage);
      const pickupAt = options.pickupAt ?? createdAt + (2 + roll() * 3) * HOUR;
      const items = [{ serviceId: service.id, name: service.name, unit: 'kg', price: service.price, qty: grams }];
      if (roll() < 0.24) {
        const extra = pick(services.slice(4));
        items.push({ serviceId: extra.id, name: extra.name, unit: 'pcs', price: extra.price, qty: 1 + (roll() < 0.2 ? 1 : 0) });
      }
      const hours = Math.max(...items.map(item => services.find(s => s.id === item.serviceId).hours));
      const span = hours * HOUR * 0.82;
      const times = [createdAt, pickupAt, pickupAt + span * 0.22, pickupAt + span * 0.6, pickupAt + span * 0.92, pickupAt + span + 3 * HOUR];
      const log = [];
      for (let i = 0; i <= reached; i++) log.push({ status: STAGES[i], at: Math.round(Math.min(times[i], now - (reached - i) * 11 * 6e4 - 4 * 6e4)), by: i ? pick(['Rani Wijaya', 'Bagas Pratama', 'Bagas Pratama']) : null });
      const total = items.reduce((sum, item) => sum + (item.unit === 'kg' ? (item.price * item.qty) / 1000 : item.price * item.qty), 0);
      const paid = stage === 'done' || (reached > 0 && roll() < 0.35);
      const hour = Math.min(19, Math.max(8, new Date(pickupAt).getHours()));
      orders.push({
        id: `o${orders.length + 1}`,
        code: options.code ?? `BL-${Array.from({ length: 6 }, () => pick([...'ACDEFGHJKLMNPQRTUVWXY34679'])).join('')}`,
        userId: who === 0 ? 'u3' : null,
        name, address, phone: phone(who),
        serviceId: service.id, grams, date: local(pickupAt),
        slot: ['08.00', '10.00', '13.00', '16.00', '18.00'].findLast(slot => +slot.slice(0, 2) <= hour),
        note: options.note ?? '', status: stage,
        items: reached ? items : [], total: reached ? Math.round(total) : 0,
        payment: paid ? pick(['QRIS', 'QRIS', 'Tunai', 'Transfer']) : null,
        paidAt: paid ? log.at(-1).at : null,
        createdAt: Math.round(createdAt), dueAt: reached ? Math.round(pickupAt + hours * HOUR) : null, log,
      });
    };

    // Nine weeks of finished orders, busier on weekends and growing a little.
    for (let ago = 64; ago >= 4; ago--) {
      const day = midnight - ago * DAY;
      const weekend = [0, 6].includes(new Date(day).getDay());
      const count = Math.round(2.6 + (64 - ago) * 0.022 + (weekend ? 2.4 : 0) + roll() * 1.7);
      for (let i = 0; i < count; i++) add(day + (8 + roll() * 10) * HOUR, 'done');
    }
    // What is on the line right now.
    const ago = hours => now - hours * HOUR;
    let pickup = Math.max(now + HOUR / 2, midnight + 8 * HOUR);
    const nextPickup = () => {
      if (new Date(pickup).getHours() >= 19 || pickup >= midnight + DAY) pickup = Math.max(pickup, midnight + DAY + 8 * HOUR);
      const at = pickup;
      pickup += 2.5 * HOUR;
      return at;
    };
    for (const [hours, stage, options] of [
      [70, 'done', {}], [66, 'done', { who: 0 }], [60, 'done', {}], [58, 'done', {}],
      [52, 'ready', { who: 3 }], [49, 'ready', { who: 8 }], [47, 'ready', { who: 5 }],
      [30, 'ironing', { who: 12 }], [27, 'ironing', { who: 6 }],
      [25, 'washing', { who: 0, code: Blau.SAMPLE_CODE, service: services[0], grams: 4200 }], [22, 'washing', { who: 10 }], [8, 'washing', { who: 7, service: services[3], grams: 2600 }],
      [7, 'received', { who: 2 }], [5, 'received', { who: 13 }],
      [3.5, 'waiting', { who: 1, note: 'Ada satu kemeja putih, tolong dipisah.' }], [2.2, 'waiting', { who: 4 }], [1.1, 'waiting', { who: 11, note: 'Titip di pos satpam kalau saya belum pulang.' }],
    ]) add(ago(hours), stage, stage === 'waiting' ? { ...options, pickupAt: nextPickup() } : options);
    orders.sort((a, b) => a.createdAt - b.createdAt);

    return {
      version: 1,
      users, services, orders,
      sessions: [], challenges: [], mails: [], guard: {},
      settings: {
        name: 'Blau', phone: '084055512340', address: 'Jalan Kenanga 12', open: '07.00', close: '20.00', radius: 3,
        theme: { brand: '#2340e0', palette: 'nila', radius: 14, bounce: 0.4, duration: 450 },
      },
    };
  };
})();
