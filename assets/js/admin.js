/* Admin shell: who may come in, which view is open, live updates, and the dashboard. */
(() => {
  'use strict';
  const { $, $$, html, put, icon, api, format, roll, garmentOf, garmentImage, STAGE, ROLE, toast, report } = Blau;
  const TITLES = { ringkasan: 'Ringkasan', pesanan: 'Pesanan', pelanggan: 'Pelanggan', layanan: 'Layanan', tim: 'Tim', pengaturan: 'Pengaturan', profil: 'Profil' };
  const OWNER_ONLY = ['tim', 'pengaturan'];
  const views = {}; // name -> function that draws it, filled by the other admin files
  let me = null;
  let view = '';

  const PEG_COLORS = ['#ffc527', '#ff6242', '#8fdf6a', '#4fd0f2', '#ff86a5'];
  const isLate = order => order.dueAt && order.dueAt < Date.now() && ['received', 'washing', 'ironing'].includes(order.status);
  const dueText = order => {
    if (order.status === 'waiting') return `Jemput ${format.mid(format.day(order.date))}, ${order.slot}`;
    if (order.status === 'ready') return `Siap sejak ${format.mid(format.when(order.log.at(-1).at))}`;
    if (isLate(order)) return `Telat ${format.hours(Math.max(1, Math.round((Date.now() - order.dueAt) / 36e5)))}`;
    return `Selesai ${format.mid(format.when(order.dueAt))}`;
  };
  const itemsText = (order, services = []) => (order.items.length ? order.items.map(item => `${item.name} ${format.amount(item)}`).join(', ') : `${services.find(s => s.id === order.serviceId)?.name ?? 'Laundry'}, kira-kira ${format.kilo(order.grams)}`);
  const initials = name => name.split(' ').slice(0, 2).map(word => word[0]).join('').toUpperCase();

  /* ---------- views ---------- */
  const mark = (nav, name) => {
    const link = $(`a[href="#${name}"]`, nav);
    $('[aria-current]', nav)?.removeAttribute('aria-current');
    link?.setAttribute('aria-current', 'page');
    if (link && nav.parentElement.matches('.fms-side')) nav.style.setProperty('--y', `${link.offsetTop}px`);
  };
  function open(name, focus = true) {
    if (!TITLES[name] || (OWNER_ONLY.includes(name) && me.role !== 'owner')) name = 'ringkasan';
    const changed = view !== name;
    view = name;
    for (const section of $$('[data-view]')) section.hidden = section.dataset.view !== name;
    $('#judul').textContent = TITLES[name];
    mark($('#menu nav'), name);
    mark($('#menu-bawah'), ['ringkasan', 'pesanan', 'pelanggan'].includes(name) ? name : 'lainnya');
    if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
    if (changed) {
      scrollTo({ top: 0 });
      if (focus) $('#judul').focus({ preventScroll: true });
    }
    return refresh();
  }
  const refresh = () => Promise.resolve(views[view]?.()).catch(report);

  /* ---------- dashboard ---------- */
  const tip = Object.assign(document.createElement('div'), { className: 'peg-tip', hidden: true });
  document.body.append(tip);
  const LANES = ['waiting', 'received', 'washing', 'ironing', 'ready'];

  views.ringkasan = async () => {
    const [data, services] = await Promise.all([api.stats.overview(), api.services.list({ all: true })]);

    let n = 0;
    put($('#jemuran-aktif'), html`${LANES.map(stage => {
      const orders = data.active.filter(order => order.status === stage);
      return html`<div>
        <ul>${orders.map(order => html`<li><button type="button" class="${isLate(order) ? 'is-late' : ''}" data-open="${order.id}" data-tip="${order.name}" data-more="${itemsText(order, services)}" style="--i:${n % 7};--c:${PEG_COLORS[n++ % PEG_COLORS.length]}" aria-label="${order.name}, ${itemsText(order, services)}, ${STAGE[stage].toLowerCase()}${isLate(order) ? ', telat' : ''}">${garmentImage(garmentOf(order.code).id)}</button></li>`)}</ul>
        <p><b>${orders.length}</b>${STAGE[stage]}</p>
      </div>`;
    })}`);

    // The chart is redrawn only when its numbers changed, so the bars do not restart on every update.
    const chart = $('#grafik');
    const key = JSON.stringify([data.week, data.weekBefore]);
    if (chart.dataset.key !== key) {
      chart.dataset.key = key;
      const labels = data.week.map(({ date }) => new Date(`${date}T00:00`).toLocaleDateString('id-ID', { weekday: 'short' }));
      put(chart, html`<figure class="fms-bars">
          <figcaption><span>Pendapatan 7 hari<b></b></span><button type="button" aria-pressed="false">Minggu lalu</button></figcaption>
          <div class="fms-bars-plot" data-prefix="Rp " data-unit="" data-now="${data.week.map(d => d.total).join(',')}" data-before="${data.weekBefore.map(d => d.total).join(',')}" data-labels="${labels.join(',')}"></div>
        </figure>`);
    }

    put($('#jemputan'), data.pickups.length ? html`${data.pickups.slice(0, 4).map(order => html`<li><button type="button" class="row" data-open="${order.id}"><b>${order.name}</b><span>${order.address}</span><strong>${format.day(order.date)}, ${order.slot}</strong></button></li>`)}` : html`<li class="quiet">Tidak ada jemputan. Pesanan dari situs muncul di sini.</li>`);
    put($('#belum-bayar'), data.unpaid.length ? html`${data.unpaid.slice(0, 5).map(order => html`<li><button type="button" class="row" data-open="${order.id}"><b>${order.name}</b><span>${STAGE[order.status]}</span><strong>${format.rupiah(order.total)}</strong></button></li>`)}` : html`<li class="quiet">Semua cucian yang ditimbang sudah dibayar.</li>`);
    put($('#kabar'), html`${data.feed.map(entry => html`<li><button type="button" class="row" data-open="${entry.id}"><b>${entry.name}</b><span>${entry.status === 'waiting' ? 'Pesan dari situs' : STAGE[entry.status]}${entry.by ? `, oleh ${entry.by.split(' ')[0]}` : ''}</span><strong>${format.when(entry.at)}</strong></button></li>`)}`);

    const { total, before, orders, grams } = data.month;
    roll($('#bulan-total'), total, format.rupiah);
    roll($('#bulan-pesanan'), orders);
    roll($('#bulan-kilo'), grams, format.kilo);
    const change = before ? Math.round(((total - before) / before) * 100) : 0;
    $('#bulan-banding').textContent = !before ? 'Bulan pertama tercatat.' : change === 0 ? 'Sama dengan tanggal yang sama bulan lalu.' : `${change > 0 ? 'Naik' : 'Turun'} ${Math.abs(change)}% dari tanggal yang sama bulan lalu.`;
  };
  const showTip = target => {
    const spot = target?.closest?.('[data-tip]');
    tip.hidden = !spot;
    if (!spot) return;
    put(tip, html`${spot.dataset.tip}<small>${spot.dataset.more}</small>`);
    const box = spot.getBoundingClientRect();
    tip.style.left = `${Math.min(innerWidth - tip.offsetWidth / 2 - 8, Math.max(tip.offsetWidth / 2 + 8, box.left + box.width / 2))}px`;
    tip.style.top = `${box.top - 4}px`;
  };
  $('#jemuran-aktif').addEventListener('pointerover', event => event.pointerType === 'mouse' && showTip(event.target));
  $('#jemuran-aktif').addEventListener('pointerleave', () => showTip());
  $('#jemuran-aktif').addEventListener('focusin', event => event.target.matches(':focus-visible') && showTip(event.target));
  $('#jemuran-aktif').addEventListener('focusout', () => showTip());
  addEventListener('scroll', () => showTip(), true);

  /* ---------- new orders ring the bell, also when they come from another tab ---------- */
  const bell = $('#lonceng');
  let checked = null;
  async function watch() {
    const now = Date.now();
    const waiting = await api.stats.waiting();
    // Only orders made since the last look count as new. Restored sample data does not ring the bell.
    const fresh = checked ? waiting.filter(order => order.createdAt >= checked) : [];
    checked = now;
    for (const badge of $$('[data-waiting]')) {
      badge.textContent = waiting.length;
      badge.hidden = !waiting.length;
    }
    for (const order of fresh) toast(`Pesanan baru dari ${order.name}`, { action: 'Lihat', onAction: () => Blau.admin.detail(order.id), life: 8000 });
    if (fresh.length) {
      bell.unread = (bell.unread ?? 0) + fresh.length;
      bell.notify(bell.unread);
    }
  }
  $('.fms-bell-main', bell).addEventListener('click', () => {
    bell.unread = 0;
    if (view === 'pesanan') refresh();
    else location.hash = 'pesanan';
  });

  /* ---------- drawers close with their button, the backdrop or Escape ---------- */
  for (const drawer of $$('.drawer')) {
    drawer.addEventListener('click', event => (event.target === drawer || event.target.closest('[data-close]')) && drawer.close());
  }

  Blau.admin = {
    views, refresh, isLate, dueText, itemsText, initials, icon,
    get me() {
      return me;
    },
    get view() {
      return view;
    },
    /* Replaced by admin-orders.js. */
    detail() {},
    /* Starts once every admin file has added its views. */
    async start() {
      me = await Blau.guard('owner', 'staff');
      for (const part of $$('[data-only]')) part.hidden = part.dataset.only !== me.role;
      const who = user => {
        $('#nama-saya').textContent = user.name.split(' ')[0];
        $('#inisial').textContent = initials(user.name);
        $('#peran-saya').textContent = ROLE[user.role];
      };
      who(me);
      Blau.profile(me, who);
      await open(location.hash.slice(1), false);
      await watch();
      addEventListener('hashchange', () => open(location.hash.slice(1)));
      api.on('change', () => {
        refresh();
        watch().catch(report);
      });
      setInterval(() => document.hidden || refresh(), 60e3); // keeps "telat" and "hari ini" honest
      document.addEventListener('click', event => {
        const id = event.target.closest('[data-open]')?.dataset.open;
        if (id) Blau.admin.detail(id);
      });
    },
  };

  /* ---------- the phone's "Lainnya" sheet ---------- */
  $('#buka-lainnya').addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation(); // the bottom menu would mark it as the current page
    $('#lainnya-asli').click();
  });
  $('#lainnya').addEventListener('click', event => event.target.closest('a') && $('#lainnya').close());
})();
