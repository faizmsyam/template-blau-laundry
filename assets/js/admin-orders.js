/* Orders: board, table, details, scale, receipt. And the customers behind them. */
(() => {
  'use strict';
  const { $, $$, html, put, icon, api, format, roll, garmentOf, garmentImage, submitWith, clearErrors, saveText, STAGE, toast, report } = Blau;
  const { admin } = Blau;
  const { views, isLate, dueText, itemsText } = admin;
  const LANES = ['waiting', 'received', 'washing', 'ironing', 'ready'];
  const NEXT = { received: ['washing', 'Mulai cuci'], washing: ['ironing', 'Mulai setrika'], ironing: ['ready', 'Siap diantar'] };
  let services = [];
  const ask = { q: '', status: '', phone: '', sort: 'createdAt', dir: 'desc', page: 1, per: 10 };
  let asTable = false;

  /* ---------- moving an order ---------- */
  async function move(order, status, undo = true) {
    try {
      const moved = await api.orders.move(order.id, status);
      toast(`${order.name.split(' ')[0]}: ${STAGE[status].toLowerCase()}.`, undo && status !== 'done' && order.status !== 'waiting' ? { action: 'Urungkan', onAction: () => move(moved, order.status, false) } : {});
      return true;
    } catch (error) {
      if (error.code === 'weigh') weigh(order);
      else if (error.code === 'pay') detail(order.id);
      else report(error);
      return false;
    }
  }
  const nextButton = order => {
    if (order.status === 'waiting') return html`<button type="button" class="fms-button" data-weigh="${order.id}">Timbang</button>`;
    if (order.status === 'ready') return order.paidAt ? html`<button type="button" class="fms-button" data-next="done" data-id="${order.id}">Selesai</button>` : html`<button type="button" class="fms-button" data-open="${order.id}">Bayar</button>`;
    const [stage, label] = NEXT[order.status];
    return html`<button type="button" class="fms-button" data-variant="soft" data-next="${stage}" data-id="${order.id}">${label}</button>`;
  };

  /* ---------- board ---------- */
  const board = $('#papan');
  let orders = [];
  const card = order => html`<article class="card" data-id="${order.id}">
      ${garmentImage(garmentOf(order.code).id)}
      <div style="min-width:0;display:grid">
        <button type="button" class="card-open" data-open="${order.id}">${order.name}</button>
        <p>${itemsText(order, services)}</p>
        <p class="${isLate(order) ? 'is-late' : ''}">${dueText(order)}</p>
      </div>
      <footer><span class="${order.paidAt ? 'paid' : ''}">${order.total ? (order.paidAt ? 'Lunas' : format.rupiah(order.total)) : ''}</span>${nextButton(order)}</footer>
    </article>`;
  async function drawBoard() {
    orders = await api.orders.all({ status: 'active', q: ask.q });
    const byAge = (a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0) || a.createdAt - b.createdAt;
    const left = board.scrollLeft;
    const focused = document.activeElement?.closest?.('.card')?.dataset.id;
    put(board, html`${LANES.map(stage => {
      const list = orders.filter(order => order.status === stage).sort(byAge);
      const kilo = list.flatMap(order => (order.items.length ? order.items : [{ unit: 'kg', qty: order.grams }])).filter(item => item.unit === 'kg').reduce((sum, item) => sum + item.qty, 0);
      return html`<section class="lane" data-stage="${stage}" aria-label="${STAGE[stage]}">
        <h2>${STAGE[stage]}</h2><p class="lane-sum">${list.length ? `${list.length} pesanan, ${format.kilo(kilo)}` : 'Kosong'}</p>
        ${list.map(card)}
      </section>`;
    })}`);
    board.scrollLeft = left;
    if (focused) $(`.card[data-id="${focused}"] .card-open`, board)?.focus({ preventScroll: true });
  }

  /* Drag a card to another lane. A mouse lifts it after a few pixels, a finger after a short hold, so scrolling still works. */
  let drag = null;
  board.addEventListener('pointerdown', event => {
    const element = event.target.closest('.card');
    if (!element || event.button || event.target.closest('footer button') || drag) return;
    const order = orders.find(one => one.id === element.dataset.id);
    const mouse = event.pointerType === 'mouse';
    const start = { x: event.clientX, y: event.clientY };
    const box = element.getBoundingClientRect();
    const state = { x: start.x, y: start.y, tilt: 0, speed: 0, ghost: null, lane: null };
    let frame = 0;

    const lift = () => {
      drag = state;
      state.ghost = element.cloneNode(true);
      state.ghost.classList.add('ghost');
      state.ghost.style.width = `${box.width}px`;
      document.body.append(state.ghost);
      element.classList.add('is-lifted');
      navigator.vibrate?.(12);
      let before = state.x;
      const swing = () => {
        // The card hangs from the pointer and swings behind it.
        state.speed += ((state.x - before) * 1.5 - state.tilt * 0.16) - state.speed * 0.2;
        state.tilt = Math.max(-16, Math.min(16, state.tilt + state.speed * 0.2));
        before = state.x;
        state.ghost.style.transform = `translate(${state.x - (start.x - box.left)}px, ${state.y - (start.y - box.top)}px) rotate(${Blau.calm.matches ? 0 : state.tilt}deg)`;
        const edge = board.getBoundingClientRect();
        if (state.x > edge.right - 50) board.scrollLeft += 9;
        if (state.x < edge.left + 50) board.scrollLeft -= 9;
        frame = requestAnimationFrame(swing);
      };
      swing();
    };
    const hold = mouse ? 0 : setTimeout(lift, 280);
    const over = () => {
      const lane = document.elementFromPoint(state.x, state.y)?.closest('.lane');
      if (lane === state.lane) return;
      state.lane?.classList.remove('is-over', 'is-closed');
      state.lane = lane;
      if (!lane || lane.dataset.stage === order.status) return;
      lane.classList.add('is-over');
      // From the pickup lane there is one way: over the scale.
      lane.classList.toggle('is-closed', lane.dataset.stage === 'waiting' || (order.status === 'waiting' && lane.dataset.stage !== 'received'));
    };
    const onMove = e => {
      if (e.pointerId !== event.pointerId) return;
      [state.x, state.y] = [e.clientX, e.clientY];
      const far = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (state.ghost) over();
      else if (mouse && far > 6) lift();
      else if (!mouse && far > 10) stop();
    };
    const stop = () => {
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      for (const [type, run] of [['pointermove', onMove], ['pointerup', onEnd], ['pointercancel', stop]]) removeEventListener(type, run);
      state.ghost?.remove();
      element.classList.remove('is-lifted');
      state.lane?.classList.remove('is-over', 'is-closed');
      setTimeout(() => (drag = null), 0); // after the click that follows a drop
    };
    const onEnd = async e => {
      if (e.pointerId !== event.pointerId) return;
      const { lane, ghost } = state;
      stop();
      if (!ghost || !lane) return;
      const stage = lane.dataset.stage;
      if (stage === order.status) return;
      if (order.status === 'waiting') return stage === 'received' ? weigh(order) : toast('Timbang dulu cuciannya, baru bisa dipindah.', { tone: 'danger' });
      if (stage === 'waiting') return toast('Cucian yang sudah ditimbang tidak kembali ke daftar jemput.', { tone: 'danger' });
      move(order, stage);
    };
    for (const [type, run] of [['pointermove', onMove], ['pointerup', onEnd], ['pointercancel', stop]]) addEventListener(type, run);
  });
  board.addEventListener('touchmove', event => drag?.ghost && event.preventDefault(), { passive: false });
  board.addEventListener('contextmenu', event => event.target.closest('.card') && event.preventDefault());
  // Letting go of a dragged card is not a click on it.
  board.addEventListener('click', event => drag?.ghost && event.stopPropagation(), true);

  document.addEventListener('click', event => {
    const next = event.target.closest('[data-next]');
    if (next) {
      const order = orders.find(one => one.id === next.dataset.id) ?? current;
      next.disabled = true;
      move(order, next.dataset.next).then(done => done || (next.disabled = false));
    }
    const scale = event.target.closest('[data-weigh]');
    if (scale) api.orders.get(scale.dataset.weigh).then(weigh).catch(report);
    if (event.target.closest('[data-new-order]')) weigh(null);
  });

  /* ---------- table ---------- */
  const FILTERS = [['', 'Semua'], ['active', 'Berjalan'], ['unpaid', 'Belum dibayar'], ['done', 'Selesai'], ['cancelled', 'Dibatalkan']];
  put($('#saring'), html`${FILTERS.map(([value, name], i) => html`<label><input type="radio" name="saring" value="${value}" ${i ? '' : 'checked'}><span>${name}</span></label>`)}`);
  const TONE = { ready: 'ok', done: 'ok', cancelled: 'bad', waiting: 'warn' };
  const empty = (title, text) => html`<div class="none"><div class="fms-empty">
      <svg viewBox="0 0 200 140" aria-hidden="true"><ellipse class="fms-empty-shade" cx="100" cy="128" rx="66" ry="7" /><g class="fms-empty-sheet"><rect x="74" y="34" width="52" height="52" rx="5" /><path d="M84 48h32M84 60h32M84 72h20" /></g><path class="fms-empty-inside" d="M48 72h104l-12-14H60z" /><path class="fms-empty-front" d="M44 72h112l-8 50a5 5 0 0 1-5 4H57a5 5 0 0 1-5-4z" /><path class="fms-empty-flap fms-empty-flap-left" d="M44 72h56L86 92H32z" /><path class="fms-empty-flap fms-empty-flap-right" d="M156 72h-56l14 20h54z" /></svg>
      <h3>${title}</h3><p>${text}</p></div></div>`;

  /* Fills a table, its count and its page buttons. */
  function fill({ body, count, pager, rows, total, pages, page, columns, draw, noun, none }) {
    put(body, rows.length ? html`${rows.map(draw)}` : html`<tr><td colspan="${columns}">${none}</td></tr>`);
    count.textContent = total ? `${format.number(total)} ${noun}` : '';
    const key = `${pages}/${page}`;
    if (pager.dataset.key !== key) {
      pager.dataset.key = key;
      put(pager, pages > 1 ? html`<nav class="fms-pages" aria-label="Halaman" data-total="${pages}" data-page="${page}"></nav>` : html``);
    }
  }
  /* Sorting happens in the data, not in the ten rows on screen, so the click stops here. */
  const sortable = (table, query, redraw) => {
    $('thead', table).addEventListener('click', event => {
      const button = event.target.closest('[data-sort]');
      if (!button) return;
      event.stopPropagation();
      query.dir = query.sort === button.dataset.sort && query.dir === 'asc' ? 'desc' : query.sort === button.dataset.sort ? 'asc' : ['name', 'code', 'phone'].includes(button.dataset.sort) ? 'asc' : 'desc';
      Object.assign(query, { sort: button.dataset.sort, page: 1 });
      for (const head of $$('th', table)) head.setAttribute('aria-sort', head.contains(button) ? (query.dir === 'asc' ? 'ascending' : 'descending') : 'none');
      redraw();
    }, true);
  };
  const paged = (pager, query, redraw) => pager.addEventListener('fms:change', event => {
    query.page = event.detail;
    pager.dataset.key = `${$('.fms-pages', pager).dataset.total}/${event.detail}`; // the component already moved its marker
    redraw();
  });

  async function drawTable() {
    const result = await api.orders.list(ask);
    ask.page = result.page;
    fill({
      ...result, body: $('#baris-pesanan'), count: $('#jumlah-pesanan'), pager: $('#halaman-pesanan'), columns: 6, noun: 'pesanan',
      none: empty('Tidak ada yang cocok', ask.q ? 'Coba kata kunci lain, atau pilih Semua.' : 'Pesanan dengan status ini muncul di sini.'),
      draw: order => html`<tr data-id="${order.id}">
        <td>${order.code}</td><td><button type="button" class="link" data-open="${order.id}">${order.name}</button></td><td>${format.when(order.createdAt)}</td>
        <td class="fms-table-num">${order.total ? format.rupiah(order.total) : 'Belum ditimbang'}</td>
        <td>${order.paidAt ? order.payment : order.status === 'cancelled' ? '' : 'Belum'}</td>
        <td><span data-tone="${TONE[order.status] ?? ''}">${STAGE[order.status]}</span></td>
      </tr>`,
    });
  }
  sortable($('#tabel'), ask, drawTable);
  paged($('#halaman-pesanan'), ask, drawTable);
  $('#baris-pesanan').addEventListener('click', event => {
    const row = event.target.closest('tr[data-id]');
    if (row && !event.target.closest('button')) detail(row.dataset.id);
  });
  $('#saring').addEventListener('change', event => {
    Object.assign(ask, { status: event.target.value, page: 1, phone: '' });
    drawTable().catch(report);
  });
  $('#tampilan-pesanan').addEventListener('fms:change', event => {
    asTable = event.detail === 1;
    views.pesanan().catch(report);
  });
  const later = (run, wait = 180) => {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(run, wait, ...args);
    };
  };
  $('#cari-pesanan').addEventListener('input', later(event => {
    Object.assign(ask, { q: $('#cari-pesanan').value, page: 1, phone: '' });
    views.pesanan().catch(report);
  }));

  views.pesanan = async () => {
    if (drag?.ghost) return; // never redraw under a card that is being moved
    services = await api.services.list({ all: true });
    board.hidden = asTable;
    $('#tabel').hidden = !asTable;
    await (asTable ? drawTable() : drawBoard());
  };

  /* Spreadsheet programs run cells that start with = + - @ as formulas, so those get an apostrophe. */
  const cell = value => {
    const text = String(value ?? '');
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
  };
  $('#ekspor').addEventListener('click', async () => {
    try {
      const rows = await api.orders.all(asTable ? ask : { q: ask.q, status: 'active' });
      const table = [['Kode', 'Pelanggan', 'WhatsApp', 'Alamat', 'Masuk', 'Isi', 'Total', 'Bayar', 'Tahap'], ...rows.map(order => [order.code, order.name, order.phone, order.address, new Date(order.createdAt).toLocaleString('id-ID'), itemsText(order, services), order.total, order.payment ?? 'Belum', STAGE[order.status]])];
      // Semicolons and a byte order mark, because Excel with Indonesian settings expects both.
      await saveText(`pesanan-${api.day()}.csv`, `\ufeff${table.map(row => row.map(cell).join(';')).join('\r\n')}`);
    } catch (error) {
      report(error);
    }
  });

  /* ---------- details ---------- */
  const drawer = $('#detail');
  let current = null;
  const message = order => {
    const name = order.name.split(' ')[0];
    if (order.status === 'waiting') return `Halo ${name}, kurir kami datang ${format.mid(format.day(order.date))} pukul ${format.slot(order.slot)} untuk cucian ${order.code}.`;
    if (order.status === 'ready') return `Halo ${name}, cucian ${order.code} sudah siap diantar. Totalnya ${format.rupiah(order.total)}${order.paidAt ? ', sudah lunas' : ''}.`;
    if (order.status === 'done') return `Halo ${name}, terima kasih sudah mencuci di tempat kami. Kode pesanan ${order.code}.`;
    return `Halo ${name}, cucian ${order.code} sudah ditimbang: ${itemsText(order)}, total ${format.rupiah(order.total)}. Perkiraan selesai ${format.mid(format.when(order.dueAt))}.`;
  };
  function drawDetail(order) {
    current = order;
    const closed = ['done', 'cancelled'].includes(order.status);
    const steps = [...order.log, ...(closed ? [] : [...LANES, 'done'].slice([...LANES, 'done'].indexOf(order.status) + 1).map(status => ({ status })))];
    const last = order.log.length - 1;
    put($('#isi-detail'), html`<header class="drawer-head">${garmentImage(garmentOf(order.code).id)}<div><h2 id="detail-judul">${order.name}</h2><p>${order.code}</p></div><button type="button" class="icon-button" data-close aria-label="Tutup">${icon('close')}</button></header>
      <div class="drawer-body">
        <dl class="facts">
          <dt>Tahap</dt><dd>${STAGE[order.status]}</dd>
          ${!closed && html`<dt>${isLate(order) ? 'Perhatian' : 'Jadwal'}</dt><dd>${dueText(order)}</dd>`}
          <dt>WhatsApp</dt><dd>${format.phone(order.phone)}</dd>
          <dt>Alamat</dt><dd>${order.address}</dd>
          ${order.note && html`<dt>Catatan</dt><dd>${order.note}</dd>`}
        </dl>
        <div class="links">
          <a class="fms-button" data-variant="soft" href="${format.chat(order.phone, message(order))}" target="_blank" rel="noopener">${icon('chat')}Kabari lewat WhatsApp</a>
          ${order.total > 0 && html`<button type="button" class="fms-button" data-variant="outline" id="buka-nota">${icon('receipt')}Nota</button>`}
        </div>
        ${order.items.length > 0 ? html`<h3>Isi cucian</h3><ul class="bill">${order.items.map(item => html`<li><span>${item.name}<small>${format.amount(item)} x ${format.rupiah(item.price)}</small></span><span>${format.rupiah(api.lineTotal(item))}</span></li>`)}<li><span>Total</span><span>${format.rupiah(order.total)}</span></li></ul>` : html`<h3>Perkiraan dari pelanggan</h3><p>${itemsText(order, services)}</p>`}
        ${order.total > 0 && order.status !== 'cancelled' && (order.paidAt ? html`<p style="margin-top:14px" class="paid"><b>Lunas lewat ${order.payment}</b>, ${format.mid(format.when(order.paidAt))}</p>` : html`<h3>Terima bayaran</h3><div class="pay">${api.PAYMENTS.map(method => html`<button type="button" class="fms-button" data-variant="outline" data-pay="${method}">${method}</button>`)}</div>`)}
        <h3>Perjalanan</h3>
        <ol class="fms-track">${steps.map((step, i) => html`<li ${i < last || (closed && i <= last) ? 'data-done' : ''} ${i === last && !closed ? 'aria-current=step' : ''} style="--i:${i}"><b>${STAGE[step.status]}</b><span>${step.at ? `${format.when(step.at)}${step.by ? `, ${step.by}` : ''}` : 'Belum'}</span></li>`)}</ol>
        ${!closed && !order.paidAt && html`<button class="fms-hold" type="button" id="batalkan" data-done="Dibatalkan"><span>Tahan untuk batalkan</span><span class="fms-hold-fill" aria-hidden="true">Tahan untuk batalkan</span></button>`}
      </div>
      ${!closed && html`<footer class="drawer-foot">${order.status === 'received' && !order.paidAt && html`<button type="button" class="fms-button" data-variant="outline" data-weigh="${order.id}">Timbang ulang</button>`}${order.status === 'ready' && !order.paidAt ? html`<button type="button" class="fms-button" disabled>Catat bayaran dulu</button>` : nextButton(order)}</footer>`}`);
  }
  async function detail(id) {
    try {
      services = await api.services.list({ all: true });
      drawDetail(await api.orders.get(id));
      if (!drawer.open) drawer.showModal();
    } catch (error) {
      report(error);
    }
  }
  admin.detail = detail;
  // Keep an open drawer in step with changes, including those from another tab.
  api.on('change', async () => {
    if (!drawer.open || !current) return;
    const at = $('.drawer-body', drawer).scrollTop;
    const latest = await api.orders.get(current.id).catch(() => null);
    if (!latest) return drawer.close();
    if (JSON.stringify(latest) === JSON.stringify(current)) return;
    drawDetail(latest);
    $('.drawer-body', drawer).scrollTop = at;
  });
  drawer.addEventListener('click', async event => {
    const pay = event.target.closest('[data-pay]');
    if (pay) {
      for (const button of $$('[data-pay]', drawer)) button.disabled = true;
      try {
        const order = await api.orders.pay(current.id, pay.dataset.pay);
        toast(`${format.rupiah(order.total)} diterima lewat ${order.payment}.`);
      } catch (error) {
        report(error);
        drawDetail(await api.orders.get(current.id));
      }
    }
    if (event.target.closest('#buka-nota')) showNote(current);
  });
  drawer.addEventListener('fms:confirm', async () => {
    try {
      await api.orders.cancel(current.id);
      toast(`Pesanan ${current.name.split(' ')[0]} dibatalkan.`, { tone: 'danger' });
    } catch (error) {
      report(error);
    }
  });

  /* ---------- scale ---------- */
  const scale = $('#timbang');
  const form = $('#form-timbang');
  let weighed = null; // the order on the scale, or null for a customer at the counter
  const picked = () => $$('[data-service]', form).map(row => {
    const service = services.find(one => one.id === row.dataset.service);
    const qty = service.unit === 'kg' ? Math.round(parseFloat($('input', row).value.replace(',', '.')) * 1000) || 0 : +($('output', row).lastElementChild?.textContent ?? 0);
    return { serviceId: service.id, qty, unit: service.unit, price: service.price };
  }).filter(item => item.qty > 0);
  const sum = () => {
    const items = picked();
    roll($('#timbang-berat'), items.filter(item => item.unit === 'kg').reduce((total, item) => total + item.qty, 0), format.kilo);
    roll($('#timbang-total'), items.reduce((total, item) => total + api.lineTotal(item), 0), format.rupiah);
  };
  async function weigh(order) {
    weighed = order;
    try {
      services = await api.services.list({ all: true });
    } catch (error) {
      return report(error);
    }
    form.reset();
    clearErrors(form);
    if (drawer.open) drawer.close();
    $('#timbang-judul').textContent = order ? `Timbang, ${order.name.split(' ')[0]}` : 'Pesanan di toko';
    $('#timbang-orang').hidden = Boolean(order);
    for (const input of $$('#timbang-orang input')) input.disabled = Boolean(order);
    $('#timbang-info').textContent = order && !order.items.length ? `Pelanggan memilih ${itemsText(order, services).toLowerCase()}.${order.note ? ` Catatan: ${order.note}` : ''}` : '';
    const before = id => order?.items.find(item => item.serviceId === id)?.qty ?? 0;
    const list = services.filter(service => service.active || before(service.id));
    // What the customer asked for comes first.
    list.sort((a, b) => (b.id === order?.serviceId) - (a.id === order?.serviceId));
    put($('#timbang-layanan'), html`${list.map(service => html`<li data-service="${service.id}"><div><b>${service.name}</b><small>${format.price(service)}</small></div>
      ${service.unit === 'kg' ? html`<label class="kilo"><span class="sr-only">Berat ${service.name}</span><input inputmode="decimal" autocomplete="off" placeholder="0" value="${before(service.id) ? String(before(service.id) / 1000).replace('.', ',') : ''}">kg</label>` : html`<div class="fms-count" role="group" aria-label="Jumlah ${service.name}" data-min="0" data-max="50"><button type="button" data-step="-1" aria-label="Kurangi">${icon('minus')}</button><output aria-live="polite"><b>${before(service.id)}</b></output><button type="button" data-step="1" aria-label="Tambah">${icon('plus')}</button></div>`}</li>`)}`);
    sum();
    scale.showModal();
    (order ? $('.kilo input', form) : $('#baru-nama')).focus();
  }
  form.addEventListener('input', event => {
    if (!event.target.closest('.kilo')) return;
    event.target.value = event.target.value.replace(/[^\d.,]/g, '').slice(0, 6);
    sum();
  });
  form.addEventListener('fms:change', () => setTimeout(sum, 0));
  submitWith(form, async values => {
    const items = picked().map(({ serviceId, qty }) => ({ serviceId, qty }));
    const order = weighed ? await api.orders.weigh(weighed.id, items) : await api.orders.walkIn({ ...values, items });
    scale.close();
    toast(`${order.name.split(' ')[0]}: ${format.rupiah(order.total)}, selesai ${format.mid(format.when(order.dueAt))}.`, { action: 'Nota', onAction: () => showNote(order), life: 7000 });
  });

  /* ---------- receipt ---------- */
  const note = $('#nota');
  async function showNote(order) {
    const shop = await api.settings.get();
    put($('#nota-kertas'), html`<h3>${shop.name}</h3><p>${shop.address}<br>${format.phone(shop.phone)}</p>
      <dl>
        <div><dt>Nama</dt><dd>${order.name}</dd></div>
        <div><dt>Masuk</dt><dd>${format.stamp(order.log.find(step => step.status === 'received')?.at ?? order.createdAt)}</dd></div>
        <div><dt>Selesai</dt><dd>${format.stamp(order.dueAt)}</dd></div>
      </dl>
      <dl>
        ${order.items.map(item => html`<div><dt>${item.name}<br>${format.amount(item)}</dt><dd>${format.number(api.lineTotal(item))}</dd></div>`)}
        <div class="fms-receipt-total"><dt>Total</dt><dd>${format.rupiah(order.total)}</dd></div>
        <div><dt>Bayar</dt><dd>${order.paidAt ? order.payment : 'Belum'}</dd></div>
      </dl>
      <p><span class="is-code">${order.code}</span><br>Simpan nota ini untuk melacak cucian.</p>`);
    if (!note.open) note.showModal();
  }
  // Sandboxed previews have no printer, so there the button only plays the animation.
  note.addEventListener('fms:print', () => window.top === window.self && setTimeout(() => window.print(), Blau.calm.matches ? 50 : 2700));

  /* ---------- customers ---------- */
  const people = { q: '', sort: 'lastAt', dir: 'desc', page: 1, per: 10 };
  async function drawPeople() {
    const result = await api.customers.list(people);
    people.page = result.page;
    fill({
      ...result, body: $('#baris-pelanggan'), count: $('#jumlah-pelanggan'), pager: $('#halaman-pelanggan'), columns: 5, noun: 'pelanggan',
      none: empty('Tidak ada yang cocok', 'Cari dengan nama atau minimal 4 angka nomornya.'),
      draw: person => html`<tr>
        <td><b>${person.name}</b>${person.member && html`<small>Punya akun</small>`}</td>
        <td><a href="${format.chat(person.phone, `Halo ${person.name.split(' ')[0]},`)}" target="_blank" rel="noopener">${format.phone(person.phone)}</a></td>
        <td class="fms-table-num"><button type="button" class="link" data-orders-of="${person.phone}" data-name="${person.name}" aria-label="Lihat ${person.orders} pesanan ${person.name}">${person.orders}</button></td>
        <td class="fms-table-num">${format.rupiah(person.spent)}</td>
        <td>${format.when(person.lastAt)}</td>
      </tr>`,
    });
  }
  views.pelanggan = drawPeople;
  sortable($('[data-view="pelanggan"]'), people, drawPeople);
  paged($('#halaman-pelanggan'), people, drawPeople);
  $('#cari-pelanggan').addEventListener('input', later(() => {
    Object.assign(people, { q: $('#cari-pelanggan').value, page: 1 });
    drawPeople().catch(report);
  }));
  $('#baris-pelanggan').addEventListener('click', event => {
    const link = event.target.closest('[data-orders-of]');
    if (!link) return;
    // Same person, other view: the table with only their orders.
    Object.assign(ask, { q: link.dataset.name, phone: link.dataset.ordersOf, status: '', page: 1 });
    $('#cari-pesanan').value = link.dataset.name;
    $('#saring input').checked = true;
    $('#tampilan-pesanan [role="radio"]:last-child').click();
    location.hash = 'pesanan';
  });
})();
