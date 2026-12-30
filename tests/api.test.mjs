// Rules of the data layer, without a browser:  node --test
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { createRequire } from 'node:module';

const memory = new Map();
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.localStorage = {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: key => memory.delete(key),
};
const require = createRequire(import.meta.url);
for (const file of ['hash', 'seed', 'api']) require(`../assets/js/${file}.js`);

const { api, seed, SAMPLE_PASSWORD: password, SAMPLE_CODE } = globalThis.Blau;
api.latency = 0;
const MINUTE = 6e4;
const db = () => JSON.parse(memory.get('blau.db'));
const lastMail = () => db().mails.at(-1);
const fresh = JSON.stringify(await seed(new Date(2026, 11, 23, 9).getTime()));

const rejects = (promise, code, field) => assert.rejects(promise, error => {
  assert.ok(error instanceof api.ApiError, String(error));
  if (code) assert.equal(error.code, code, error.message);
  if (field) assert.ok(error.fields[field], `no message for ${field}: ${JSON.stringify(error.fields)}`);
  return true;
});
const signIn = async email => {
  const answer = await api.auth.login({ email, password });
  return answer.step === 'code' ? api.auth.confirm({ challenge: answer.challenge, code: lastMail().code }) : answer;
};
const owner = () => signIn('pemilik@blau.test');
const staff = () => signIn('kasir@blau.test');
const customer = () => signIn('pelanggan@blau.test');

mock.timers.enable({ apis: ['Date'] });
beforeEach(() => {
  mock.timers.setTime(new Date(2026, 11, 23, 9).getTime());
  memory.clear();
  memory.set('blau.db', fresh);
});

test('register needs the emailed code before it signs anyone in', async () => {
  const step = await api.auth.register({ name: 'Tari Lestia', email: ' Tari@Contoh.id ', phone: '+62 840-1111-2222', password: 'cucian2026' });
  assert.equal(step.step, 'code');
  assert.equal(await api.auth.me(), null);
  assert.equal(lastMail().to, 'tari@contoh.id');
  const done = await api.auth.confirm({ challenge: step.challenge, code: lastMail().code });
  assert.equal(done.user.role, 'customer');
  assert.equal(done.user.phone, '084011112222');
  assert.equal((await api.auth.me()).email, 'tari@contoh.id');
});

test('register reports every wrong field and never keeps the password', async () => {
  await rejects(api.auth.register({ name: 'A', email: 'x', phone: '12', password: 'pendek' }), 'invalid', 'password');
  await rejects(api.auth.register({ name: 'Rani', email: 'pemilik@blau.test', phone: '084011112222', password: 'cucian2026' }), 'invalid', 'email');
  await api.auth.register({ name: 'Tari Lestia', email: 'tari@contoh.id', phone: '084011112222', password: 'cucian2026' });
  assert.ok(!memory.get('blau.db').includes('cucian2026'));
});

test('nobody can ask for a role while registering', async () => {
  const step = await api.auth.register({ name: 'Tari Lestia', email: 'tari@contoh.id', phone: '084011112222', password: 'cucian2026', role: 'owner' });
  const { user } = await api.auth.confirm({ challenge: step.challenge, code: lastMail().code });
  assert.equal(user.role, 'customer');
});

test('five wrong passwords pause the account for a minute', async () => {
  for (let i = 0; i < 4; i++) await rejects(api.auth.login({ email: 'kasir@blau.test', password: 'salah12345' }), 'wrong');
  await rejects(api.auth.login({ email: 'kasir@blau.test', password: 'salah12345' }), 'locked');
  await rejects(api.auth.login({ email: 'kasir@blau.test', password }), 'locked');
  mock.timers.tick(MINUTE + 1);
  assert.equal((await api.auth.login({ email: 'kasir@blau.test', password })).step, 'done');
});

test('an unknown email gets the same answers as a known one', async () => {
  await rejects(api.auth.login({ email: 'siapa@contoh.id', password }), 'wrong');
  const unknown = await api.auth.forgot({ email: 'siapa@contoh.id' });
  const known = await api.auth.forgot({ email: 'kasir@blau.test' });
  assert.deepEqual(Object.keys(unknown), Object.keys(known));
  assert.equal(db().mails.length, 1);
  await rejects(api.auth.confirm({ challenge: unknown.challenge, code: '000000' }), 'wrong');
});

test('two-step sign-in: wrong codes run out, codes expire and work once', async () => {
  const step = await api.auth.login({ email: 'pemilik@blau.test', password });
  assert.equal(step.purpose, 'login');
  assert.equal(await api.auth.me(), null);
  const { code } = lastMail();
  const wrong = code === '111111' ? '222222' : '111111';
  for (let i = 0; i < 4; i++) await rejects(api.auth.confirm({ challenge: step.challenge, code: wrong }), 'wrong');
  await rejects(api.auth.confirm({ challenge: step.challenge, code: wrong }), 'expired');
  await rejects(api.auth.confirm({ challenge: step.challenge, code }), 'expired');

  await rejects(api.auth.resend({ challenge: step.challenge }), 'wait');
  mock.timers.tick(31e3);
  await api.auth.resend({ challenge: step.challenge });
  const next = lastMail().code;
  assert.equal((await api.auth.confirm({ challenge: step.challenge, code: next })).user.role, 'owner');
  await rejects(api.auth.confirm({ challenge: step.challenge, code: next }), 'expired');

  const late = await api.auth.login({ email: 'pemilik@blau.test', password });
  mock.timers.tick(11 * MINUTE);
  await rejects(api.auth.confirm({ challenge: late.challenge, code: lastMail().code }), 'expired');
});

test('a new password signs out every other session', async () => {
  await customer();
  const old = memory.get('blau.token');
  const step = await api.auth.forgot({ email: 'pelanggan@blau.test' });
  await rejects(api.auth.reset({ challenge: step.challenge, password: 'barubaru99' }), 'restart');
  await api.auth.confirm({ challenge: step.challenge, code: lastMail().code });
  await rejects(api.auth.reset({ challenge: step.challenge, password: 'pendek' }), 'invalid', 'password');
  await api.auth.reset({ challenge: step.challenge, password: 'barubaru99' });
  assert.notEqual(memory.get('blau.token'), old);
  memory.set('blau.token', old);
  assert.equal(await api.auth.me(), null);
  await rejects(api.auth.login({ email: 'pelanggan@blau.test', password }), 'wrong');
  assert.equal((await api.auth.login({ email: 'pelanggan@blau.test', password: 'barubaru99' })).step, 'done');
});

test('sessions end after 8 hours, or 30 days when remembered', async () => {
  await api.auth.login({ email: 'kasir@blau.test', password });
  mock.timers.tick(8 * 60 * MINUTE + 1);
  assert.equal(await api.auth.me(), null);
  await api.auth.login({ email: 'kasir@blau.test', password, remember: true });
  mock.timers.tick(29 * 24 * 60 * MINUTE);
  assert.ok(await api.auth.me());
  await api.auth.logout();
  assert.equal(await api.auth.me(), null);
});

test('changing the password asks for the current one', async () => {
  await staff();
  await rejects(api.auth.changePassword({ current: 'salah', password: 'barubaru99' }), 'invalid', 'current');
  await api.auth.changePassword({ current: password, password: 'barubaru99' });
  assert.ok(await api.auth.me());
});

test('each role only reaches its own part', async () => {
  const forbidden = {
    visitor: [() => api.orders.list(), () => api.stats.overview(), () => api.users.list(), () => api.orders.mine(), () => api.services.list({ all: true })],
    customer: [() => api.orders.list(), () => api.orders.get('o1'), () => api.orders.move('o1', 'done'), () => api.customers.list(), () => api.stats.overview(), () => api.services.save({}), () => api.settings.saveTheme({}), () => api.data.reset()],
    staff: [() => api.users.list(), () => api.users.invite({}), () => api.users.update('u2', { role: 'owner' }), () => api.services.save({}), () => api.services.remove('l1'), () => api.settings.saveShop({}), () => api.settings.saveTheme({}), () => api.data.reset()],
  };
  for (const call of forbidden.visitor) await rejects(call(), 'signed-out');
  await customer();
  for (const call of forbidden.customer) await rejects(call(), 'forbidden');
  await staff();
  for (const call of forbidden.staff) await rejects(call(), 'forbidden');
  assert.ok((await api.orders.list()).total > 100);
});

test('a pickup request is checked, then followed by its code', async () => {
  const good = { name: 'Tari Lestia', phone: '0840 1111 2222', address: 'Jalan Salam 8', serviceId: 'l1', grams: 3400, date: '2026-12-23', slot: '13.00', note: '' };
  for (const [field, value] of [['serviceId', 'l5'], ['grams', 100], ['date', '2026-12-22'], ['date', '2027-01-20'], ['slot', '08.00'], ['slot', '09.30'], ['address', 'x'], ['phone', '021 555']]) {
    await rejects(api.orders.create({ ...good, [field]: value }), 'invalid', field);
  }
  const { code, estimate } = await api.orders.create(good);
  assert.match(code, /^BL-[A-Z0-9]{6}$/);
  assert.equal(estimate, 27200);
  const seen = await api.orders.track(code.toLowerCase().replace('-', ' '));
  assert.equal(seen.status, 'waiting');
  assert.equal(seen.name, 'Tari');
  assert.ok(!JSON.stringify(seen).includes('Lestia') && !JSON.stringify(seen).includes('0840') && !JSON.stringify(seen).includes('Salam'));
  await rejects(api.orders.track('BL-ZZZZZZ'), 'missing');
});

test('an order moves from the scale to the door', async () => {
  await staff();
  const [waiting] = (await api.stats.overview()).pickups;
  await rejects(api.orders.move(waiting.id, 'washing'), 'weigh');
  await rejects(api.orders.weigh(waiting.id, []), 'empty');
  const weighed = await api.orders.weigh(waiting.id, [{ serviceId: 'l1', qty: 3500, price: 1 }, { serviceId: 'l5', qty: 1 }]);
  assert.equal(weighed.total, 28000 + 35000); // the price list decides, not the page
  assert.equal(weighed.status, 'received');
  await api.orders.move(waiting.id, 'washing');
  await rejects(api.orders.weigh(waiting.id, [{ serviceId: 'l1', qty: 1000 }]));
  await rejects(api.orders.move(waiting.id, 'done'));
  await api.orders.move(waiting.id, 'ready');
  await rejects(api.orders.move(waiting.id, 'done'), 'pay');
  await rejects(api.orders.pay(waiting.id, 'Kasbon'));
  await api.orders.pay(waiting.id, 'QRIS');
  await rejects(api.orders.pay(waiting.id, 'QRIS'));
  await rejects(api.orders.cancel(waiting.id));
  const done = await api.orders.move(waiting.id, 'done');
  assert.deepEqual(done.log.map(entry => entry.status), ['waiting', 'received', 'washing', 'ready', 'done']);
  assert.equal(done.log.at(-1).by, 'Bagas Pratama');
  await rejects(api.orders.move(waiting.id, 'ready'));
});

test('customers only see and cancel their own orders', async () => {
  await customer();
  const mine = await api.orders.mine();
  assert.ok(mine.length > 1 && mine.every(order => order.userId === 'u3'));
  await rejects(api.orders.cancelMine(mine.find(order => order.status === 'washing').id));
  await rejects(api.orders.cancelMine(db().orders.find(order => order.status === 'waiting' && order.userId !== 'u3').id), 'missing');
  await api.orders.create({ name: 'Sinta Maharani', phone: '084012340071', address: 'Jalan Melati 7', serviceId: 'l2', grams: 2000, date: '2026-12-24', slot: '10.00' });
  const [latest] = await api.orders.mine();
  assert.equal((await api.orders.cancelMine(latest.id)).status, 'cancelled');
});

test('the price list keeps one kilo service, and old orders keep their price', async () => {
  await owner();
  const before = db().orders.find(order => order.status === 'done' && order.items[0].serviceId === 'l1');
  await api.services.save({ id: 'l1', name: 'Cuci setrika', note: '', unit: 'kg', price: 9500, hours: 48 });
  assert.equal(db().orders.find(order => order.id === before.id).items[0].price, 8000);
  await rejects(api.services.save({ name: 'cuci lipat', unit: 'kg', price: 9000, hours: 24 }), 'invalid', 'name');
  await rejects(api.services.save({ name: 'Karpet', unit: 'pcs', price: 'abc', hours: 24 }), 'invalid', 'price');
  for (const id of ['l2', 'l3', 'l4']) await api.services.setActive(id, false);
  await rejects(api.services.setActive('l1', false));
  await rejects(api.services.remove('l1'));
  assert.equal((await api.services.list()).filter(service => service.unit === 'kg').length, 1);
});

test('owners manage the team but not themselves', async () => {
  await owner();
  await rejects(api.users.update('u1', { active: false }));
  await rejects(api.users.update('u1', { role: 'staff' }));
  const invited = await api.users.invite({ name: 'Wulan Sari', email: 'wulan@blau.test', phone: '084099998888', role: 'staff' });
  await rejects(api.users.invite({ name: 'Wulan Sari', email: 'wulan@blau.test', phone: '084099998888', role: 'staff' }), 'invalid', 'email');
  await rejects(api.auth.login({ email: 'wulan@blau.test', password }), 'wrong');
  await api.users.update('u2', { active: false });
  await rejects(api.auth.login({ email: 'kasir@blau.test', password }), 'inactive');

  const step = await api.auth.forgot({ email: 'wulan@blau.test' });
  await api.auth.confirm({ challenge: step.challenge, code: lastMail().code });
  const { user } = await api.auth.reset({ challenge: step.challenge, password: 'wulan2026' });
  assert.equal(user.id, invited.id);
  assert.equal(user.role, 'staff');
});

test('switching an account off ends its session at once', async () => {
  await staff();
  const token = memory.get('blau.token');
  await owner();
  await api.users.update('u2', { active: false });
  memory.set('blau.token', token);
  await rejects(api.orders.list(), 'signed-out');
});

test('settings are limited to sensible values', async () => {
  await owner();
  await rejects(api.settings.saveShop({ name: 'B', phone: '084055512340', address: 'Jalan Kenanga 12', open: '7', close: '20.00', radius: 3 }), 'invalid', 'open');
  await rejects(api.settings.saveShop({ name: 'Blau', phone: '084055512340', address: 'Jalan Kenanga 12', open: '20.00', close: '07.00', radius: 3 }), 'invalid', 'close');
  await rejects(api.settings.saveTheme({ brand: 'red;}', palette: 'nila', radius: 14, bounce: 0.4, duration: 450 }));
  assert.equal((await api.settings.saveTheme({ brand: '#D6330F', palette: 'cabai', radius: 999, bounce: 0.4, duration: 450 })).radius, 28);
});

test('dashboard totals match the orders behind them', async () => {
  await staff();
  const view = await api.stats.overview();
  const first = new Date(2026, 11, 1).getTime();
  const month = db().orders.filter(order => order.paidAt >= first);
  assert.equal(view.month.total, month.reduce((sum, order) => sum + order.total, 0));
  assert.equal(view.month.orders, month.length);
  assert.equal(view.week.length, 7);
  assert.equal(view.week.at(-1).date, '2026-12-23');
  assert.equal(view.weekBefore[0].date, '2026-12-10');
  assert.ok(view.unpaid.every(order => !order.paidAt && order.total));
});
