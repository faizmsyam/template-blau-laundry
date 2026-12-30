/* Profile and security forms, shared by the customer account and the admin. */
(() => {
  'use strict';
  const { $, $$, api, submitWith, toast, report } = Blau;

  Blau.profile = (me, onSaved) => {
    for (const spot of $$('[data-me]')) {
      if ('value' in spot) spot.value = me[spot.dataset.me];
      else spot.textContent = me[spot.dataset.me];
    }
    const profile = $('#form-profil');
    // The admin has no address field.
    for (const name of ['name', 'phone', 'address']) if (profile.elements[name]) profile.elements[name].value = me[name] ?? '';
    submitWith(profile, async values => {
      const saved = await api.auth.updateProfile(values);
      profile.elements.phone.value = saved.phone;
      toast('Profil disimpan.');
      onSaved?.(saved);
    });

    const password = $('#form-ganti-sandi');
    submitWith(password, async values => {
      await api.auth.changePassword(values);
      password.reset();
      $('.fms-pass[data-level]', password).dataset.level = 0;
      toast('Kata sandi diganti. Perangkat lain sudah dikeluarkan.');
    });

    const twoStep = $('#dua-langkah');
    twoStep.checked = me.twoStep;
    twoStep.addEventListener('change', async () => {
      twoStep.disabled = true;
      try {
        await api.auth.setTwoStep(twoStep.checked);
        toast(twoStep.checked ? 'Kode akan diminta setiap kali masuk.' : 'Masuk cukup dengan kata sandi.');
      } catch (error) {
        twoStep.checked = !twoStep.checked;
        report(error);
      }
      twoStep.disabled = false;
    });
  };
})();
