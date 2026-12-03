/* =============================================================================
   Autentikasi admin
   - login.html : masuk dengan email & password Supabase Auth
   - dashboard.html : proteksi sesi (redirect ke login bila belum masuk)
   ============================================================================= */
(function () {
  'use strict';

  var CKG = window.CKG;
  if (!CKG || !CKG.db) return;

  var db = CKG.db;
  var ui = CKG.ui;
  var page = document.body.getAttribute('data-page');

  var ERROR_MAP = {
    'Invalid login credentials': 'Email atau password salah. Periksa kembali lalu coba lagi.',
    'Email not confirmed': 'Email belum dikonfirmasi. Hubungi koordinator kegiatan.',
    'Invalid email or password': 'Email atau password salah.',
    'User not found': 'Akun tidak ditemukan.',
    'Email rate limit exceeded': 'Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi.'
  };

  function pesanError(error) {
    if (!error) return 'Terjadi kesalahan yang tidak diketahui.';
    var msg = error.message || String(error);
    if (ERROR_MAP[msg]) return ERROR_MAP[msg];
    if (error.status === 400 || error.code === 'invalid_credentials') return ERROR_MAP['Invalid login credentials'];
    if (/fetch|network|failed to fetch/i.test(msg)) {
      return 'Tidak dapat menghubungi server. Periksa koneksi internet Anda.';
    }
    return msg;
  }

  function signOut() {
    return db.auth.signOut().finally(function () {
      window.location.replace('login.html');
    });
  }

  CKG.signOut = signOut;

  /* ---------------------------------------------------------------------------
     Dashboard: proteksi sesi
     --------------------------------------------------------------------------- */
  if (page === 'dashboard') {
    CKG.authReady = (async function () {
      var res = await db.auth.getSession();
      var session = res && res.data ? res.data.session : null;

      if (!session) {
        window.location.replace('login.html');
        return null;
      }

      db.auth.onAuthStateChange(function (event) {
        if (event === 'SIGNED_OUT') {
          window.location.replace(CKG.redirectAfterSignOut || 'login.html');
        }
      });

      return session;
    })();
    return;
  }

  /* ---------------------------------------------------------------------------
     Halaman login
     --------------------------------------------------------------------------- */
  if (page !== 'login') return;

  var form = document.getElementById('formLogin');
  if (!form) return;

  var els = {
    email: document.getElementById('email'),
    password: document.getElementById('password'),
    btn: document.getElementById('btnLogin'),
    alert: document.getElementById('loginAlert'),
    toggle: document.getElementById('togglePassword')
  };

  var submitting = false;

  function showAlert(message, kind) {
    els.alert.hidden = false;
    els.alert.innerHTML =
      '<div class="notice notice--' + (kind || 'error') + '">' +
      '<span>' + ui.icon(kind === 'success' ? 'check-circle' : 'alert-triangle', 18) + '</span>' +
      '<div class="notice__body"><span></span></div>' +
      '</div>';
    els.alert.querySelector('.notice__body span').textContent = message;
  }

  function hideAlert() {
    els.alert.hidden = true;
    els.alert.innerHTML = '';
  }

  // Pesan setelah password berhasil diubah dari dashboard.
  if (new URLSearchParams(window.location.search).get('password-changed') === '1') {
    showAlert('Password berhasil diubah. Silakan masuk kembali dengan password baru.', 'success');
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', 'login.html');
    }
  }

  function validate() {
    var ok = true;

    var emailField = form.querySelector('.field[data-field="email"]');
    var passField = form.querySelector('.field[data-field="password"]');
    var email = els.email.value.trim();
    var pass = els.password.value;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      ui.setFieldError(emailField, 'Masukkan alamat email yang valid.');
      ok = false;
    } else {
      ui.setFieldError(emailField, '');
    }

    if (!pass) {
      ui.setFieldError(passField, 'Password wajib diisi.');
      ok = false;
    } else {
      ui.setFieldError(passField, '');
    }

    return ok;
  }

  els.toggle.addEventListener('click', function () {
    var show = els.password.type === 'password';
    els.password.type = show ? 'text' : 'password';
    els.toggle.textContent = show ? 'Sembunyikan' : 'Tampilkan';
    els.toggle.setAttribute('aria-pressed', show ? 'true' : 'false');
    els.password.focus();
  });

  [els.email, els.password].forEach(function (input) {
    input.addEventListener('blur', function () {
      if (input === els.email) {
        var f = form.querySelector('.field[data-field="email"]');
        var v = els.email.value.trim();
        ui.setFieldError(f, !v || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? 'Masukkan alamat email yang valid.' : '');
      }
      if (input === els.password) {
        var p = form.querySelector('.field[data-field="password"]');
        ui.setFieldError(p, els.password.value ? '' : 'Password wajib diisi.');
      }
    });
  });

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (submitting) return;
    hideAlert();

    if (!validate()) {
      if (!els.email.value.trim()) els.email.focus();
      else els.password.focus();
      return;
    }

    submitting = true;
    ui.setButtonLoading(els.btn, true, 'Memeriksa akun...');

    var res;
    try {
      res = await db.auth.signInWithPassword({
        email: els.email.value.trim(),
        password: els.password.value
      });
    } catch (err) {
      res = { error: err };
    }

    if (res.error) {
      submitting = false;
      ui.setButtonLoading(els.btn, false);
      showAlert(pesanError(res.error), 'error');
      els.password.value = '';
      els.password.focus();
      return;
    }

    showAlert('Berhasil masuk. Mengalihkan ke dashboard...', 'success');
    window.location.replace('dashboard.html');
  });

  // Sudah punya sesi aktif? Langsung ke dashboard.
  db.auth.getSession().then(function (res) {
    if (res && res.data && res.data.session) window.location.replace('dashboard.html');
  });
})();
