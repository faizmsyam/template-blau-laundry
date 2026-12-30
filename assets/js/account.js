/* Customer account. */
(async () => {
  'use strict';
  const { $, html, put, api, format, garmentOf, garmentImage, tracker, report, toast } = Blau;
  const me = await Blau.guard('customer');
  const hello = user => ($('#judul').textContent = `Halo, ${user.name.split(' ')[0]}.`);
  hello(me);
  Blau.profile(me, hello);

  const describe = order => (order.items.length ? order.items.map(item => `${item.name}, ${format.amount(item)}`).join(' dan ') : `${services.find(s => s.id === order.serviceId)?.name ?? 'Laundry'}, kira-kira ${format.kilo(order.grams)}`);
  const services = await api.services.list();

  async function draw() {
    const orders = await api.orders.mine();
    const running = orders.filter(order => !['done', 'cancelled'].includes(order.status));
    const past = orders.filter(order => ['done', 'cancelled'].includes(order.status));

    put($('#berjalan'), running.length ? html`${running.map(order => html`<article data-id="${order.id}">
        <header>
          <div><h2>${describe(order)}</h2>
          <p>${order.code}. ${order.total ? html`${format.rupiah(order.total)}, ${order.paidAt ? 'sudah dibayar' : 'bayar saat diantar'}. Selesai ${format.mid(format.when(order.dueAt))}.` : `Kurir datang ${format.mid(format.day(order.date))} pukul ${format.slot(order.slot)}.`}</p></div>
          ${order.status === 'waiting' && html`<button type="button" class="fms-button" data-variant="outline" data-cancel="${order.id}">Batalkan</button>`}
        </header>
        <div class="rope"></div>
      </article>`)}` : html`<div class="idle"><p>Tidak ada cucian yang sedang dikerjakan. Keranjang di rumah sudah penuh lagi?</p><a class="fms-button" href="index.html#pesan">Pesan jemput</a></div>`);
    running.forEach((order, i) => tracker($(`article:nth-child(${i + 1}) .rope`, $('#berjalan')), order));

    $('#jumlah-riwayat').textContent = past.length;
    put($('#riwayat'), past.length ? html`${past.map(order => html`<li>
        ${garmentImage(garmentOf(order.code).id)}
        <div><b>${describe(order)}</b><span>${order.status === 'cancelled' ? 'Dibatalkan' : 'Selesai'} ${format.fullDay(order.log.at(-1).at)}</span></div>
        <strong>${order.total ? format.rupiah(order.total) : ''}</strong>
        <button type="button" class="fms-button" data-variant="soft" data-again="${order.id}">Pesan lagi</button>
      </li>`)}` : html`<li><span></span><span>Belum ada riwayat. Pesanan yang selesai muncul di sini.</span></li>`);
    $('#riwayat').orders = past;
  }
  await draw();
  api.on('change', () => draw().catch(report));

  $('#berjalan').addEventListener('click', async event => {
    const button = event.target.closest('[data-cancel]');
    if (!button) return;
    // A second press confirms, so a slip does not cancel anything.
    if (!button.dataset.sure) {
      button.dataset.sure = 'yes';
      button.dataset.variant = 'danger';
      button.textContent = 'Ya, batalkan';
      setTimeout(() => {
        if (!button.isConnected) return;
        delete button.dataset.sure;
        button.dataset.variant = 'outline';
        button.textContent = 'Batalkan';
      }, 4000);
      return;
    }
    button.disabled = true;
    try {
      await api.orders.cancelMine(button.dataset.cancel);
      toast('Pesanan dibatalkan.');
    } catch (error) {
      report(error);
      draw();
    }
  });
  $('#riwayat').addEventListener('click', event => {
    const id = event.target.closest('[data-again]')?.dataset.again;
    if (!id) return;
    const order = $('#riwayat').orders.find(one => one.id === id);
    const grams = order.items.find(item => item.unit === 'kg')?.qty ?? order.grams;
    Blau.tab.set('blau.draft', { serviceId: order.serviceId, kilo: Math.min(20, Math.max(1, Math.round(grams / 500) / 2)), name: me.name, phone: me.phone, address: order.address });
    location.href = 'index.html#pesan';
  });
})();
