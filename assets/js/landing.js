/* Landing page: clothesline and basket, price list, order tracker, pickup form with a live receipt. */
(async () => {
  'use strict';
  const { $, $$, html, put, icon, api, format, tab, garments, roll, submitWith, tracker, report, STAGE } = Blau;
  const [services, me] = await Promise.all([api.services.list(), api.auth.me()]);
  const perKilo = services.filter(service => service.unit === 'kg');
  const perPiece = services.filter(service => service.unit === 'pcs');

  /* ---------- account link ---------- */
  if (me) {
    for (const link of $$('[data-account]')) {
      link.href = Blau.home(me);
      ($('span', link) ?? link).textContent = me.role === 'customer' ? 'Akun saya' : 'Buka admin';
    }
  }

  /* ---------- clothesline and basket ---------- */
  const basket = tab.get('blau.basket') ?? {};
  const form = $('#form-pesan');
  const slider = $('#kilo');
  const service = () => perKilo.find(item => item.id === form.elements.serviceId?.value) ?? perKilo[0];
  const basketGrams = () => Object.entries(basket).reduce((sum, [id, count]) => sum + garments.byId[id].grams * count, 0);

  const line = Blau.clothesline($('#jemuran'), {
    onPick(id) {
      basket[id] = (basket[id] ?? 0) + 1;
      drawBasket(`${garments.byId[id].name} masuk keranjang.`);
    },
  });
  function drawBasket(news = '') {
    const grams = basketGrams();
    tab.set('blau.basket', basket);
    line.count(basket);
    put($('#keranjang'), html`${Object.entries(basket).map(([id, count]) => html`<li><button type="button" data-out="${id}" aria-label="Kurangi ${garments.byId[id].name}, sekarang ${count}">${garments.byId[id].name} ${count > 1 ? count : ''}${icon('close')}</button></li>`)}`);
    $('#keranjang-kosong').hidden = grams > 0;
    $('#jemput-ini').dataset.variant = grams ? '' : 'outline';
    roll($('#berat'), grams, format.grams);
    roll($('#taksiran'), (service().price * grams) / 1000, format.rupiah);
    if (news) $('#keranjang-kabar').textContent = `${news} Berat ${format.grams(grams)}, perkiraan ${format.rupiah((service().price * grams) / 1000)}.`;
  }
  $('#keranjang').addEventListener('click', event => {
    const id = event.target.closest('[data-out]')?.dataset.out;
    if (!id) return;
    if (--basket[id] < 1) delete basket[id];
    drawBasket(`${garments.byId[id].name} dikeluarkan.`);
    ($('#keranjang button') ?? $('#jemuran button')).focus({ preventScroll: true });
  });
  // The basket's weight carries over to the form.
  $('#jemput-ini').addEventListener('click', () => {
    if (basketGrams()) setKilo(Math.min(20, Math.max(1, Math.ceil(basketGrams() / 500) / 2)));
  });

  const scroller = $('.line-scroll');
  const arrows = $$('.line-arrows button');
  const checkArrows = () => {
    const at = scroller.scrollLeft;
    const room = scroller.scrollWidth - scroller.clientWidth;
    $('#jemuran').classList.toggle('is-long', room > 40);
    $('#jemuran').style.setProperty('--turn', `${at / 26}rad`);
    arrows[0].hidden = at < 10;
    arrows[1].hidden = at > room - 10;
    arrows[0].style.top = `${line.ropeY(at + 42)}px`;
    arrows[1].style.top = `${line.ropeY(at + scroller.clientWidth - 42)}px`;
  };
  scroller.addEventListener('scroll', checkArrows, { passive: true });
  new ResizeObserver(checkArrows).observe(scroller);
  $('.line-arrows').addEventListener('click', event => {
    const by = event.target.closest('button')?.dataset.slide;
    if (by) scroller.scrollBy({ left: by * scroller.clientWidth * 0.6, behavior: Blau.calm.matches ? 'auto' : 'smooth' });
  });
  for (const change of ['blau:mode', 'storage']) addEventListener(change, () => requestAnimationFrame(line.repaint));

  /* ---------- prices ---------- */
  const drawPrices = list => put($('#daftar-harga'), html`${list.map((item, i) => html`<li style="--i:${i}">
      <div><h3>${item.name}</h3><p>${item.note}</p></div>
      <span>Selesai ${format.hours(item.hours)}</span>
      <b>${format.rupiah(item.price)} <small>per ${item.unit === 'kg' ? 'kg' : 'potong'}</small></b>
      <button type="button" class="fms-button" data-variant="soft" data-choose="${item.id}" aria-label="Pilih ${item.name}">Pilih</button>
    </li>`)}`);
  drawPrices(perKilo);
  $('#jenis-harga').addEventListener('fms:change', event => drawPrices(event.detail ? perPiece : perKilo));
  $('#daftar-harga').addEventListener('click', event => {
    const id = event.target.closest('[data-choose]')?.dataset.choose;
    if (!id) return;
    const item = services.find(one => one.id === id);
    if (item.unit === 'kg') choose('serviceId', id);
    else {
      // Pieces are priced at the scale, so the request goes along as a note for the courier.
      const note = $('#catatan');
      const wish = `Ada ${item.name.toLowerCase()}.`;
      if (!note.value.includes(wish)) note.value = `${note.value} ${wish}`.trim().slice(0, note.maxLength);
      note.dispatchEvent(new Event('input', { bubbles: true }));
    }
    drawNote();
    $('#pesan').scrollIntoView();
  });

  /* ---------- pickup form ---------- */
  const setKilo = value => {
    slider.value = value;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const choose = (name, value) => {
    const radio = $(`input[name="${name}"][value="${value}"]`, form);
    if (!radio || radio.disabled) return;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  };

  put($('#pilih-layanan'), html`<div class="fms-plans" role="radiogroup" aria-label="Layanan">${perKilo.map((item, i) => html`<label>
      <input type="radio" name="serviceId" value="${item.id}" ${i ? '' : 'checked'}><span>${item.name}<small>Selesai ${format.hours(item.hours)}</small></span><b>${format.rupiah(item.price)}</b>
    </label>`)}</div>`);

  const open = (date, slot) => new Date(`${date}T${slot.replace('.', ':')}`) > Date.now();
  const days = Array.from({ length: api.RULES.pickupDays }, (_, i) => api.day(Date.now() + i * 864e5));
  put($('#pilih-tanggal'), html`${days.map(date => html`<label><input type="radio" name="date" value="${date}" ${api.RULES.slots.some(slot => open(date, slot)) ? '' : 'disabled'}><span><small>${new Date(`${date}T00:00`).toLocaleDateString('id-ID', { weekday: 'short' })}</small>${new Date(`${date}T00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</span></label>`)}`);
  put($('#pilih-jam'), html`${api.RULES.slots.map(slot => html`<label><input type="radio" name="slot" value="${slot}"><span>${slot}<small>sampai ${format.slot(slot).slice(-5)}</small></span></label>`)}`);
  const firstOpen = (name, isOpen) => {
    const radios = $$(`input[name="${name}"]`, form);
    for (const radio of radios) radio.disabled = !isOpen(radio.value);
    if (!radios.some(radio => radio.checked && !radio.disabled)) {
      const next = radios.find(radio => !radio.disabled);
      if (next) next.checked = true;
    }
  };
  const refreshSlots = () => {
    firstOpen('date', date => api.RULES.slots.some(slot => open(date, slot)));
    firstOpen('slot', slot => open(form.elements.date.value, slot));
  };

  /* A half-filled form survives a detour to the sign-in page. */
  const fields = ['name', 'phone', 'address', 'note'];
  const draft = tab.get('blau.draft') ?? {};
  for (const name of fields) form.elements[name].value = draft[name] ?? (me?.role === 'customer' ? me[name] ?? '' : '');
  $('#catatan').dispatchEvent(new Event('input'));
  if (draft.kilo) setKilo(draft.kilo);
  for (const name of ['serviceId', 'date', 'slot']) if (draft[name]) choose(name, draft[name]);
  refreshSlots();

  /* ---------- the receipt fills in while typing ---------- */
  const note = $('#nota');
  const paper = $('#kertas');
  const printer = $('button', note);
  const row = (label, value) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`;
  function drawNote(code) {
    // Read the fields themselves: FormData leaves them out once they are locked.
    const { name, kilo, date, slot } = form.elements;
    const grams = kilo.value * 1000;
    put(paper, html`<h3>${$('.logo').dataset.name ?? 'Blau'}</h3>
      <p>${code ? html`<span class="is-code">${code}</span>` : 'Belum dikirim'}</p>
      <dl>
        ${row('Layanan', service().name)}
        ${row('Berat', `kira-kira ${format.kilo(grams)}`)}
        ${row('Jemput', `${format.day(date.value)}, ${slot.value}`)}
        ${row('Nama', name.value.trim() || '...')}
        <div class="fms-receipt-total"><dt>Perkiraan</dt><dd>${format.rupiah((service().price * grams) / 1000)}</dd></div>
      </dl>
      <p>${code ? 'Tulis kode ini di plastik cucianmu.' : 'Harga pasti setelah ditimbang.'}</p>`);
  }
  drawNote();
  form.addEventListener('input', () => {
    drawNote();
    tab.set('blau.draft', Object.fromEntries(new FormData(form)));
  });
  form.addEventListener('change', event => {
    if (event.target.name === 'date') refreshSlots();
    if (event.target.name === 'serviceId') drawBasket();
    drawNote();
  });

  /* The printer's own button sends the form. The paper only comes out once the order is accepted. */
  let accepted = null;
  const lock = on => {
    for (const field of form.elements) if (field !== printer) field.disabled = on;
  };
  const sendButton = Object.assign(document.createElement('button'), { type: 'submit', hidden: true });
  form.append(sendButton);
  submitWith(form, async values => {
    accepted = await api.orders.create({ ...values, grams: values.kilo * 1000 });
    lock(true);
    printer.click();
  });
  note.addEventListener('click', event => {
    if (event.target !== printer || accepted) return;
    event.stopPropagation();
    event.preventDefault();
    sendButton.click();
  }, true);
  note.addEventListener('fms:print', async () => {
    const { code } = accepted;
    // The old paper is torn off first, then the new one is fed out.
    setTimeout(() => drawNote(code), Blau.calm.matches ? 0 : 620);
    printer.textContent = 'Terkirim';
    $('#kode-baru').textContent = code;
    tab.set('blau.draft', {});
    Blau.toast(`Pesanan ${code} tercatat. Kurir datang ${format.mid(format.day(form.elements.date.value))} pukul ${form.elements.slot.value}.`, { life: 7000 });
    setTimeout(() => {
      $('#selesai-pesan').hidden = false;
      printer.disabled = true;
      $('#lacak-baru').focus({ preventScroll: true });
    }, Blau.calm.matches ? 0 : 2700);
  });
  $('#pesan-lagi').addEventListener('click', () => {
    accepted = null;
    printer.disabled = false;
    printer.textContent = 'Pesan jemput';
    $('#selesai-pesan').hidden = true;
    lock(false);
    form.elements.note.value = '';
    refreshSlots();
    drawNote();
    $('#pesan').scrollIntoView();
  });
  $('#lacak-baru').addEventListener('click', () => {
    trace(accepted.code);
    $('#lacak').scrollIntoView();
  });

  /* ---------- order tracker ---------- */
  const rope = $('#tali');
  const result = $('#hasil-lacak');
  const traceForm = $('#form-lacak');
  tracker(rope);
  const describe = order => {
    const what = order.total
      ? `${order.items.map(item => `${item.name.toLowerCase()} ${format.amount(item)}`).join(' dan ')}, ${format.rupiah(order.total)}${order.paid ? ', sudah dibayar' : ''}.`
      : `${order.service.toLowerCase()}, kira-kira ${format.kilo(order.grams)}. Kurir datang ${format.mid(format.day(order.date))} pukul ${format.slot(order.slot)}.`;
    if (order.status === 'cancelled') return `Pesanan ${order.name} sudah dibatalkan.`;
    if (order.status === 'done') return `Cucian ${order.name} sudah diantar: ${what}`;
    if (order.status === 'ready') return `Cucian ${order.name} siap diantar: ${what}`;
    return `Cucian ${order.name} ${STAGE[order.status].toLowerCase()}: ${what}${order.dueAt ? ` Perkiraan selesai ${format.mid(format.when(order.dueAt))}.` : ''}`;
  };
  async function trace(code) {
    traceForm.elements.code.value = code;
    try {
      const order = await api.orders.track(code);
      Blau.clearErrors(traceForm);
      tracker(rope, order);
      result.textContent = describe(order);
    } catch (error) {
      tracker(rope);
      result.textContent = '';
      throw error;
    }
  }
  submitWith(traceForm, values => trace(values.code));
  $('#kode-contoh')?.addEventListener('click', () => trace(Blau.SAMPLE_CODE).catch(error => report(error, traceForm)));
  api.on('change', () => {
    if (result.textContent) trace(traceForm.elements.code.value).catch(() => {});
  });

  /* ---------- footer: eight folded pieces ---------- */
  const FOLDED = [
    ['#4fd0f2', '#ffffff', 'band'], ['#ff86a5', '#fff1f4', 'dots'], ['#8fdf6a', '#ffffff', 'side'], ['#a5b0ff', '#ffffff', 'fine'],
    ['#ffc527', '#161b3d', 'none'], ['#d6330f', '#fff0cd', 'plaid'], ['#ef93dd', '#ffc527', 'none'], ['#ffffff', '#3f3fd4', 'fine'],
  ];
  let y = 252;
  $('.foot-stack').innerHTML = FOLDED.map(([color, mark, kind], i) => {
    const tall = [34, 26, 30, 28, 25, 32, 24, 27][i];
    const wide = [372, 356, 364, 340, 352, 334, 344, 318][i];
    const x = 210 - wide / 2 + [0, 7, -6, 5, -8, 6, -3, 4][i];
    y -= tall;
    const patterns = {
      band: [0.62, 0.7, 0.86].map((at, n) => `<rect x="${x + wide * at}" y="${y}" width="${[10, 34, 8][n]}" height="${tall}" />`).join(''),
      dots: Array.from({ length: 16 }, (_, n) => `<circle cx="${x + 18 + n * 23}" cy="${y + (n % 2 ? 9 : 18)}" r="3.4" />`).join(''),
      side: `<rect x="${x}" y="${y + tall - 11}" width="${wide}" height="3" /><rect x="${x}" y="${y + tall - 6}" width="${wide}" height="3" />`,
      fine: Array.from({ length: 40 }, (_, n) => `<rect x="${x + 6 + n * 9}" y="${y}" width="1.6" height="${tall}" opacity=".6" />`).join(''),
      plaid: Array.from({ length: 12 }, (_, n) => `<rect x="${x + 10 + n * 32}" y="${y}" width="2.4" height="${tall}" /><rect x="${x + 18 + n * 32}" y="${y}" width="12" height="${tall}" fill="#3b0c04" opacity=".4" />`).join(''),
      none: '',
    };
    const clip = `<clipPath id="lipat-${i}"><rect x="${x}" y="${y}" width="${wide}" height="${tall - 1.5}" rx="${tall * 0.42}" /></clipPath>`;
    return `${clip}<g clip-path="url(#lipat-${i})"><rect x="${x}" y="${y}" width="${wide}" height="${tall}" fill="${color}" /><g fill="${mark}">${patterns[kind]}</g>
      <rect x="${x}" y="${y + tall * 0.62}" width="${wide}" height="${tall * 0.4}" fill="#12143c" opacity=".13" />
      <path d="M${x + 24} ${y + tall * 0.5}H${x + wide}" stroke="#12143c" stroke-opacity=".34" stroke-width="1.6" stroke-linecap="round" /><rect x="${x + 10}" y="${y + 3.5}" width="${wide - 20}" height="2.6" rx="1.3" fill="#fff" opacity=".45" /></g>`;
  }).join('');

  drawBasket();
  api.settings.get().then(shop => ($('#tanya-wa').href = format.chat(shop.phone, `Halo ${shop.name}, saya mau tanya.`)));
  if (location.hash === '#pesan' || location.hash === '#lacak') $(location.hash).scrollIntoView();
  const code = new URLSearchParams(location.search).get('kode');
  if (code) trace(code.slice(0, 12)).catch(error => report(error, traceForm));
})();
