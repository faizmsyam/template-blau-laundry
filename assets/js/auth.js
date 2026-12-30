/* Sign in, register, one-time code, forgotten password. Every step has its own address: #masuk, #daftar, #lupa, #kode, #sandi. */
(async () => {
  'use strict';
  const { $, $$, html, put, icon, api, tab, submitWith, home } = Blau;
  const STEPS = ['masuk', 'daftar', 'lupa', 'kode', 'sandi'];
  const SCREEN = { masuk: 'HALO', daftar: 'BARU', lupa: 'LUPA', kode: 'KODE', sandi: 'SANDI' };

  // Where to go afterwards. Only pages of this site are accepted, so a link cannot send people elsewhere.
  const wish = /^(akun|admin|index)\.html(#[a-z0-9-]*)?$/.exec(new URLSearchParams(location.search).get('lanjut') ?? '');
  const target = user => {
    const fits = wish && (wish[1] === 'index' || `${wish[1]}.html` === home(user));
    const [page, hash = ''] = (fits ? wish[0] : home(user)).split('#');
    return `${page}${location.protocol === 'file:' ? '?masuk' : ''}${hash && `#${hash}`}`;
  };
  const me = await api.auth.me();
  if (me) return location.replace(target(me));

  /* ---------- the machine ---------- */
  const machine = $('#mesin');
  const screen = $('#layar');
  const drum = Blau.drum($('#drum'));
  let calmDown;
  const show = (state, text) => {
    clearTimeout(calmDown);
    machine.dataset.state = state;
    screen.textContent = text ?? SCREEN[step];
    drum.speed({ busy: 9.5, done: 0, error: 0.3 }[state] ?? 0.9);
    if (state === 'error') calmDown = setTimeout(() => show('idle'), 1500);
  };
  document.addEventListener('input', () => drum.nudge());

  /* ---------- which step is on screen ---------- */
  let step = '';
  // The code step survives a reload: only an id is kept, never the code or the password.
  const waiting = { get: () => tab.get('blau.waiting'), set: value => tab.set('blau.waiting', value) };
  function open(name, focus = true) {
    if (!STEPS.includes(name) || (name === 'kode' && !waiting.get()) || (name === 'sandi' && !waiting.get()?.passed)) name = 'masuk';
    if (name === step) return;
    document.documentElement.style.setProperty('--way', STEPS.indexOf(name) >= STEPS.indexOf(step) ? 1 : -1);
    step = name;
    for (const section of $$('[data-step]')) section.hidden = section.dataset.step !== name;
    $('#kenop').style.setProperty('--turn', `${-60 + STEPS.indexOf(name) * 42}deg`);
    if (machine.dataset.state !== 'busy') show('idle');
    if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
    if (name === 'kode') startCode();
    if (name === 'masuk' || name === 'daftar') waiting.set(null);
    if (name !== 'kode') $('#surat').hidden = true;
    if (focus) (name === 'kode' ? $('#kode-otp') : $(`[data-step="${name}"] h1`)).focus({ preventScroll: true });
    scrollTo({ top: 0 });
  }
  addEventListener('hashchange', () => open(location.hash.slice(1)));

  /* ---------- after each answer ---------- */
  const pause = ms => new Promise(done => setTimeout(done, ms));
  async function follow(answer) {
    if (answer.step === 'done') {
      waiting.set(null);
      show('done', 'SELESAI');
      await pause(Blau.calm.matches ? 0 : 900);
      location.href = target(answer.user);
      return;
    }
    if (answer.step === 'code') {
      waiting.set({ challenge: answer.challenge, purpose: answer.purpose, email: answer.email, resendAt: answer.resendAt });
      show('idle');
      await pause(500);
      open('kode');
    }
    if (answer.step === 'password') {
      waiting.set({ ...waiting.get(), passed: true });
      show('idle');
      await pause(700);
      open('sandi');
    }
  }
  /* Runs one request with the machine spinning, and lets it wobble when the answer is no. */
  async function wash(request) {
    show('busy', 'MENCUCI');
    try {
      const answer = await request;
      follow(answer);
      return answer;
    } catch (error) {
      show('error', { wrong: 'E-01', locked: 'E-05', expired: 'E-10' }[error.code] ?? 'PERIKSA');
      throw error;
    }
  }

  submitWith($('#form-masuk'), async values => {
    try {
      return await wash(api.auth.login({ ...values, remember: Boolean(values.remember) }));
    } catch (error) {
      if (error.wait) countDown(error);
      throw error;
    }
  });
  submitWith($('#form-daftar'), values => wash(api.auth.register(values)));
  submitWith($('#form-lupa'), values => wash(api.auth.forgot(values)));
  submitWith($('#form-sandi'), async values => {
    try {
      return await wash(api.auth.reset({ challenge: waiting.get()?.challenge, password: values.password }));
    } catch (error) {
      if (error.code === 'restart') open('lupa');
      throw error;
    }
  });

  /* Too many tries: say how long the pause still lasts. */
  function countDown({ wait }) {
    const form = $('#form-masuk');
    const button = $('.fms-async', form);
    const note = $('.form-error', form);
    const end = Date.now() + wait;
    const tick = () => {
      const left = Math.ceil((end - Date.now()) / 1000);
      button.disabled = left > 0;
      note.hidden = left <= 0;
      note.textContent = `Terlalu banyak percobaan. Coba lagi dalam ${left} detik.`;
      if (left > 0) setTimeout(tick, 1000);
    };
    setTimeout(tick, 0);
  }

  /* ---------- one-time code ---------- */
  const otp = $('#otp');
  const again = $('#kirim-ulang');
  let timer;
  function startCode() {
    const { email, purpose } = waiting.get();
    const words = { login: 'untuk masuk', verify: 'untuk mengaktifkan akunmu', reset: 'untuk membuat sandi baru' };
    put($('#kode-info'), html`Kode ${words[purpose]} dikirim ke <b>${email}</b>${purpose === 'reset' ? ', kalau alamat itu terdaftar' : ''}.`);
    $('#form-sandi').elements.email.value = email;
    const tick = () => {
      const left = Math.ceil((waiting.get()?.resendAt - Date.now()) / 1000);
      again.disabled = left > 0;
      again.textContent = left > 0 ? `Kirim ulang (${left})` : 'Kirim ulang';
      if (left > 0) timer = setTimeout(tick, 1000);
    };
    clearTimeout(timer);
    tick();
  }
  otp.addEventListener('fms:complete', async event => {
    const input = $('input', otp);
    input.disabled = true;
    try {
      const answer = await wash(api.auth.confirm({ challenge: waiting.get()?.challenge, code: event.detail }));
      otp.finish(true, answer.step === 'done' ? 'Kode cocok.' : 'Kode cocok. Sekarang buat sandi baru.');
      $('#surat').hidden = true;
    } catch (error) {
      otp.finish(false, error.message);
      setTimeout(() => {
        input.disabled = false;
        input.focus();
      }, 720);
    }
  });
  again.addEventListener('click', async () => {
    again.disabled = true;
    try {
      const { resendAt } = await api.auth.resend({ challenge: waiting.get()?.challenge });
      waiting.set({ ...waiting.get(), resendAt });
      startCode();
      $('#kode-otp').focus();
    } catch (error) {
      if (error.code === 'restart') open('masuk');
      Blau.report(error);
      startCode();
    }
  });

  /* The simulated inbox: shows the mail that a server would have sent. */
  const letter = $('#surat');
  api.on('mail', mail => {
    if (mail.challenge !== waiting.get()?.challenge) return;
    const [before, after] = mail.body.split(mail.code);
    put(letter, html`${icon('mail')}<small>Simulasi email ke ${mail.to}</small><b>${mail.subject}</b>
      <p>${before}<strong>${mail.code}</strong>${after}</p>
      <button type="button" class="fms-button">Isi kode ini</button>`);
    letter.hidden = false;
    $('button', letter).addEventListener('click', () => {
      const input = $('#kode-otp');
      if (input.disabled) return;
      open('kode');
      input.value = mail.code;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      letter.hidden = true;
    });
  });

  /* ---------- sample accounts ---------- */
  $('.samples')?.addEventListener('click', event => {
    const email = event.target.closest('[data-sample]')?.dataset.sample;
    if (!email) return;
    const form = $('#form-masuk');
    Blau.clearErrors(form);
    form.elements.email.value = email;
    form.elements.password.value = Blau.SAMPLE_PASSWORD;
    drum.nudge();
    $('[type="submit"]', form).click();
  });

  open(location.hash.slice(1) || 'masuk', false);
})();
