/* =============================================================================
   Ganti password admin
   - Verifikasi password lama lewat signInWithPassword
   - Simpan password baru lewat auth.updateUser (tanpa email reset)
   ============================================================================= */
(function () {
  'use strict';

  var CKG = window.CKG;
  if (!CKG || !CKG.db) return;

  var db = CKG.db;
  var ui = CKG.ui;

  var dialog = document.getElementById('modalPassword');
  var form = document.getElementById('formPassword');
  var btnOpen = document.getElementById('btnPassword');
  if (!dialog || !form || !btnOpen) return;

  var els = {
    current: document.getElementById('pwCurrent'),
    next: document.getElementById('pwNew'),
    confirm: document.getElementById('pwConfirm'),
    submit: document.getElementById('btnSavePassword')
  };

  var saving = false;

  function fieldEl(name) {
    return form.querySelector('.field[data-field="' + name + '"]');
  }

  function setError(name, message) {
    ui.setFieldError(fieldEl(name), message);
    return !message;
  }

  function resetForm() {
    form.reset();
    ui.clearErrors(form);
    [els.current, els.next, els.confirm].forEach(function (input) {
      input.type = 'password';
    });
    form.querySelectorAll('[data-toggle]').forEach(function (btn) {
      btn.textContent = 'Tampilkan';
      btn.setAttribute('aria-pressed', 'false');
    });
    saving = false;
    ui.setButtonLoading(els.submit, false);
  }

  function closeDialog() {
    if (dialog.open) dialog.close();
    resetForm();
  }

  function validate() {
    var ok = true;
    var current = els.current.value;
    var next = els.next.value;
    var confirm = els.confirm.value;

    if (!current) {
      setError('pwCurrent', 'Masukkan password saat ini.');
      ok = false;
    } else {
      setError('pwCurrent', '');
    }

    if (!next) {
      setError('pwNew', 'Password baru wajib diisi.');
      ok = false;
    } else if (next.length < 8) {
      setError('pwNew', 'Password baru minimal 8 karakter.');
      ok = false;
    } else if (next === current) {
      setError('pwNew', 'Password baru harus berbeda dari password saat ini.');
      ok = false;
    } else {
      setError('pwNew', '');
    }

    if (!confirm) {
      setError('pwConfirm', 'Ulangi password baru.');
      ok = false;
    } else if (confirm !== next) {
      setError('pwConfirm', 'Konfirmasi password tidak sama.');
      ok = false;
    } else {
      setError('pwConfirm', '');
    }

    return ok;
  }

  function mapAuthError(error) {
    var msg = error && error.message ? error.message : '';
    if (/same password|different from the old/i.test(msg)) {
      return 'Password baru harus berbeda dari password saat ini.';
    }
    if (/weak|at least|too short|password should be/i.test(msg)) {
      return 'Password terlalu lemah. Gunakan minimal 8 karakter.';
    }
    if (/rate limit|too many/i.test(msg)) {
      return 'Terlalu banyak percobaan. Tunggu beberapa saat lalu coba lagi.';
    }
    if (/fetch|network/i.test(msg)) {
      return 'Tidak dapat menghubungi server. Periksa koneksi internet.';
    }
    return msg || 'Terjadi kesalahan. Coba lagi.';
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (saving) return;
    if (!validate()) {
      ui.focusFirstInvalid(form);
      return;
    }

    saving = true;
    ui.setButtonLoading(els.submit, true, 'Menyimpan...');

    var session = CKG.authReady ? await CKG.authReady : null;
    var email = session && session.user && session.user.email ? session.user.email : '';
    if (!email) {
      saving = false;
      ui.setButtonLoading(els.submit, false);
      ui.toast('Sesi tidak ditemukan. Silakan login ulang.', 'error');
      return;
    }

    // 1. Pastikan password lama benar sebelum mengubah.
    var check;
    try {
      check = await db.auth.signInWithPassword({
        email: email,
        password: els.current.value
      });
    } catch (err) {
      check = { error: err };
    }

    if (check.error) {
      saving = false;
      ui.setButtonLoading(els.submit, false);
      var isCredentials = check.error.status === 400 || check.error.code === 'invalid_credentials';
      setError('pwCurrent', isCredentials ? 'Password saat ini salah.' : mapAuthError(check.error));
      els.current.focus();
      els.current.select();
      return;
    }

    // 2. Simpan password baru.
    var res;
    try {
      res = await db.auth.updateUser({ password: els.next.value });
    } catch (err) {
      res = { error: err };
    }

    saving = false;
    ui.setButtonLoading(els.submit, false);

    if (res.error) {
      setError('pwNew', mapAuthError(res.error));
      els.next.focus();
      els.next.select();
      return;
    }

    // Supabase mencabut sesi lama setelah password berubah, jadi keluar dengan
    // rapi lalu arahkan ke halaman login dengan pesan sukses.
    closeDialog();
    CKG.redirectAfterSignOut = 'login.html?password-changed=1';
    try {
      await db.auth.signOut({ scope: 'local' });
    } catch (err) {
      /* sesi tetap dihapus lokal; abaikan kegagalan jaringan */
    }
    window.location.replace('login.html?password-changed=1');
  }

  /* ---------------------------------------------------------------------------
     Event
     --------------------------------------------------------------------------- */
  btnOpen.addEventListener('click', function () {
    resetForm();
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    els.current.focus();
  });

  form.addEventListener('submit', onSubmit);

  form.addEventListener('click', function (event) {
    var toggle = event.target.closest('[data-toggle]');
    if (toggle) {
      var input = document.getElementById(toggle.getAttribute('data-toggle'));
      if (!input) return;
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.textContent = show ? 'Sembunyikan' : 'Tampilkan';
      toggle.setAttribute('aria-pressed', show ? 'true' : 'false');
      input.focus();
    }
  });

  dialog.addEventListener('click', function (event) {
    if (event.target === dialog) {
      closeDialog();
      return;
    }

    var btn = event.target.closest('[data-act]');
    if (!btn) return;

    var act = btn.getAttribute('data-act');
    if (act === 'close' || act === 'cancel') closeDialog();
  });

  // ESC menutup dialog secara native; bersihkan isian saat itu juga.
  dialog.addEventListener('cancel', resetForm);

  // Cadangan untuk browser yang mengirim event close secara asinkron.
  dialog.addEventListener('close', resetForm);
})();
