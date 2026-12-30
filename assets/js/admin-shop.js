/* The shop itself: price list, team, theme and business details. Starts the admin at the end. */
(() => {
  'use strict';
  const { $, $$, html, put, icon, api, format, submitWith, clearErrors, ROLE, toast, report, admin } = Blau;
  const { views } = admin;
  const T = window.FmsTheme;
  const isOwner = () => admin.me.role === 'owner';

  /* A second press within four seconds confirms. */
  function twice(button, sure, run) {
    if (button.classList.contains('is-sure')) return run();
    const before = button.innerHTML;
    button.classList.add('is-sure');
    button.textContent = sure;
    setTimeout(() => {
      if (!button.isConnected) return;
      button.classList.remove('is-sure');
      button.innerHTML = before;
    }, 4000);
  }

  /* ---------- services ---------- */
  const HOURS = [6, 12, 24, 48, 72, 168];
  put($('#layanan-lama'), html`${HOURS.map(hours => html`<label><input type="radio" name="hours" value="${hours}"><span>${format.hours(hours)}</span></label>`)}`);
  let services = [];
  let editing = null;

  views.layanan = async () => {
    services = await api.services.list({ all: true });
    for (const unit of ['kg', 'pcs']) {
      const list = services.filter(service => service.unit === unit);
      put($(`#layanan-${unit}`), html`${list.map(service => html`<li data-id="${service.id}" class="${service.active ? '' : 'is-off'}">
          <div><b>${service.name}</b><p>${service.note}</p></div>
          <strong>${format.rupiah(service.price)}<small>Selesai ${format.hours(service.hours)}</small></strong>
          <label class="fms-switch"><input type="checkbox" role="switch" aria-label="Tampilkan ${service.name} di situs" ${service.active ? 'checked' : ''} ${isOwner() ? '' : 'disabled'}><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 12.5 4 4L18 8" pathLength="1" /></svg></i></label>
          <div class="row-actions">${isOwner() && html`<button type="button" class="icon-button" data-edit aria-label="Ubah ${service.name}">${icon('edit')}</button><button type="button" class="icon-button" data-remove aria-label="Hapus ${service.name}">${icon('trash')}</button>`}</div>
        </li>`)}${!list.length && html`<li><p>Belum ada layanan di sini.</p></li>`}`);
    }
  };
  const sheet = $('#layanan');
  const form = $('#form-layanan');
  const price = $('#layanan-harga');
  function edit(service) {
    editing = service;
    form.reset();
    clearErrors(form);
    $('#layanan-judul').textContent = service ? 'Ubah layanan' : 'Layanan baru';
    const { name = '', note = '', unit = 'kg', hours = 48 } = service ?? {};
    form.elements.name.value = name;
    form.elements.note.value = note;
    form.elements.unit.value = unit;
    price.value = service ? format.number(service.price) : '';
    // A length that is not in the list still has to be shown, so it borrows the last button.
    const other = $('#layanan-lama label:last-child');
    const special = !HOURS.includes(hours);
    $('input', other).value = special ? hours : HOURS.at(-1);
    $('span', other).textContent = format.hours(special ? hours : HOURS.at(-1));
    form.elements.hours.value = hours;
    sheet.showModal();
    form.elements.name.focus();
  }
  $('#layanan-baru').addEventListener('click', () => edit(null));
  $('[data-view="layanan"]').addEventListener('click', event => {
    const service = services.find(one => one.id === event.target.closest('li')?.dataset.id);
    if (event.target.closest('[data-edit]')) edit(service);
    const remove = event.target.closest('[data-remove]');
    if (remove) twice(remove, 'Ya, hapus', () => api.services.remove(service.id).then(() => toast(`${service.name} dihapus. Pesanan lama tidak berubah.`, { tone: 'danger' })).catch(report));
  });
  $('[data-view="layanan"]').addEventListener('change', async event => {
    if (event.target.type !== 'checkbox') return;
    const { id } = event.target.closest('li').dataset;
    try {
      const service = await api.services.setActive(id, event.target.checked);
      toast(service.active ? `${service.name} tampil di situs.` : `${service.name} disembunyikan dari situs.`);
    } catch (error) {
      event.target.checked = !event.target.checked;
      report(error);
    }
  });
  submitWith(form, async values => {
    const service = await api.services.save({ ...values, id: editing?.id, price: price.value.replace(/\D/g, '') });
    sheet.close();
    toast(`${service.name} disimpan.`);
  });

  /* ---------- team ---------- */
  views.tim = async () => {
    const users = await api.users.list();
    const row = user => html`<li data-id="${user.id}">
        <span class="face" aria-hidden="true">${admin.initials(user.name)}</span>
        <div><b>${user.name}</b><p>${user.email}${user.invited ? '. Belum membuat sandi' : user.seenAt ? `. Masuk ${format.mid(format.when(user.seenAt))}` : ''}</p></div>
        ${user.id === admin.me.id ? html`<em>${ROLE[user.role]}, kamu</em>` : html`<select aria-label="Peran ${user.name}">${Object.entries(ROLE).map(([role, name]) => html`<option value="${role}" ${role === user.role ? 'selected' : ''}>${name}</option>`)}</select>
        <label class="fms-switch"><input type="checkbox" role="switch" aria-label="Akun ${user.name} aktif" ${user.active ? 'checked' : ''}><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 12.5 4 4L18 8" pathLength="1" /></svg></i></label>`}
      </li>`;
    put($('#daftar-tim'), html`${users.filter(user => user.role !== 'customer').map(row)}`);
    const customers = users.filter(user => user.role === 'customer');
    put($('#daftar-akun'), customers.length ? html`${customers.map(row)}` : html`<li><p>Belum ada pelanggan yang mendaftar.</p></li>`);
  };
  $('[data-view="tim"]').addEventListener('change', async event => {
    const { id } = event.target.closest('li').dataset;
    const patch = event.target.matches('select') ? { role: event.target.value } : { active: event.target.checked };
    try {
      const user = await api.users.update(id, patch);
      toast('role' in patch ? `${user.name} sekarang ${ROLE[user.role].toLowerCase()}.` : user.active ? `${user.name} bisa masuk lagi.` : `${user.name} tidak bisa masuk lagi.`, { tone: user.active ? 'success' : 'danger' });
    } catch (error) {
      report(error);
      views.tim().catch(report);
    }
  });
  const invite = $('#form-ajak');
  $('#undang').addEventListener('click', () => {
    invite.reset();
    clearErrors(invite);
    $('#ajak').showModal();
    invite.elements.name.focus();
  });
  submitWith(invite, async values => {
    const user = await api.users.invite(values);
    $('#ajak').close();
    const shop = await api.settings.get();
    const text = `Halo ${user.name.split(' ')[0]}, kamu diundang sebagai ${ROLE[user.role].toLowerCase()} di ${shop.name}. Buka halaman Masuk, pilih Lupa sandi, lalu tulis ${user.email} untuk membuat sandi.`;
    toast(`${user.name} ditambahkan.`, { action: 'Kirim undangan', life: 9000, onAction: () => window.open(format.chat(user.phone, text), '_blank', 'noopener') });
  });

  /* ---------- theme ---------- */
  const state = { ...T.DEFAULTS };
  const START = { brand: '#2340e0', palette: 'nila', radius: 14, bounce: 0.4, duration: 450 };
  const hex = $('#warna');
  const well = $('#warna-pilih');
  let letters = null;
  let saved = null;
  const same = (a, b) => ['brand', 'palette', 'radius', 'bounce', 'duration'].every(key => a[key] === b[key]);
  const css = theme => T.toCss(theme).replace(/\/\*[\s\S]*?\*\//g, '').trim();
  /* Shows a theme on this page only. Saving writes it down for every page. */
  function preview() {
    let sheet = $('#pratinjau-tema');
    if (!sheet) {
      sheet = Object.assign(document.createElement('style'), { id: 'pratinjau-tema' });
      document.head.append(sheet);
    }
    sheet.textContent = css(T.build(state));
    letters?.draw();
    if (document.activeElement !== hex) hex.value = state.brand ?? '';
    well.value = T.build(state).palette.brand;
  }
  const change = patch => {
    Object.assign(state, patch);
    preview();
  };
  views.pengaturan = async () => {
    const shop = await api.settings.get();
    const form = $('#form-usaha');
    // Never overwrite what is being typed.
    if (!form.contains(document.activeElement)) for (const name of ['name', 'phone', 'address', 'open', 'close', 'radius']) form.elements[name].value = shop[name];
    if (!letters) letters = Blau.letters($('#huruf'), state, change);
    if (!saved || !same(saved, shop.theme)) {
      saved = shop.theme;
      change(shop.theme);
    }
  };
  // A theme that was tried but not saved ends when the page is left.
  addEventListener('hashchange', () => {
    if (location.hash === '#pengaturan' || !saved) return;
    if (!same(state, saved)) toast('Tampilan belum disimpan, jadi dikembalikan.');
    Object.assign(state, saved);
    $('#pratinjau-tema')?.remove();
    saved = null;
  });
  hex.addEventListener('input', () => {
    const rgb = T.parseHex(hex.value.trim());
    if (rgb) change({ brand: T.toHex(rgb) });
    else if (!hex.value.trim()) change({ brand: null });
  });
  well.addEventListener('input', () => change({ brand: well.value }));
  async function keep(theme) {
    const kept = await api.settings.saveTheme(theme);
    saved = kept;
    Object.assign(state, kept);
    try {
      localStorage.setItem('blau.theme', css(T.build(kept)));
    } catch {
      /* without storage the theme lasts for this page */
    }
    Blau.applyTheme();
    preview();
  }
  submitWith($('#form-tema'), async () => {
    await keep({ ...state });
    toast('Tampilan disimpan. Situs dan halaman masuk ikut berubah.');
  });
  $('#tema-asal').addEventListener('click', () => {
    Object.assign(state, START);
    keep({ ...START }).then(() => toast('Tampilan kembali ke bawaan.')).catch(report);
  });

  /* ---------- business details and sample data ---------- */
  submitWith($('#form-usaha'), async values => {
    const shop = await api.settings.saveShop(values);
    for (const logo of $$('.logo')) {
      logo.classList.toggle('is-text', shop.name !== 'Blau');
      logo.dataset.name = shop.name;
    }
    toast('Data usaha disimpan.');
  });
  $('#setel-ulang').addEventListener('fms:confirm', async () => {
    try {
      await api.data.reset();
      localStorage.removeItem('blau.theme');
      Blau.applyTheme();
      $('#pratinjau-tema')?.remove();
      toast('Data contoh dikembalikan.');
    } catch (error) {
      report(error);
    }
  });

  admin.start().catch(report);
})();
