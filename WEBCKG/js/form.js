/* =============================================================================
   Form publik (index.html)
   - Memuat tempat pelaksanaan aktif, mengunci lokasi dari parameter URL.
   - Validasi sopan (muncul saat blur / submit, hilang saat diperbaiki).
   - Mengirim data lewat RPC submit_pemeriksaan_ckg (enkripsi NIK di server).
   ============================================================================= */
(function () {
  'use strict';

  var CKG = window.CKG;
  if (!CKG || !CKG.ui) return;

  var ui = CKG.ui;
  var db = CKG.db;

  var form = document.getElementById('formCkg');
  if (!form) return;

  var els = {
    stateBox: document.getElementById('stateBox'),
    banner: document.getElementById('bannerLokasi'),
    bannerNama: document.getElementById('bannerNama'),
    bannerMeta: document.getElementById('bannerMeta'),
    kegiatan: document.getElementById('kegiatan'),
    kegiatanLocked: document.getElementById('kegiatanLocked'),
    kegiatanLockTag: document.getElementById('kegiatanLockTag'),
    kegiatanHint: document.getElementById('kegiatanHint'),
    nik: document.getElementById('nik'),
    nikCounter: document.getElementById('nikCounter'),
    nama: document.getElementById('nama'),
    tanggalLahir: document.getElementById('tanggalLahir'),
    noHp: document.getElementById('noHp'),
    usiaHint: document.getElementById('usiaHint'),
    beratBadan: document.getElementById('beratBadan'),
    tinggiBadan: document.getElementById('tinggiBadan'),
    imtHint: document.getElementById('imtHint'),
    lingkarPerut: document.getElementById('lingkarPerut'),
    tensiSistolik: document.getElementById('tensiSistolik'),
    tensiDiastolik: document.getElementById('tensiDiastolik'),
    gulaDarah: document.getElementById('gulaDarah'),
    kolesterol: document.getElementById('kolesterol'),
    asamUrat: document.getElementById('asamUrat'),
    btnSubmit: document.getElementById('btnSubmit')
  };

  var state = {
    list: [],
    lockedId: null,
    submitting: false,
    ready: false,
    touched: {}
  };

  var HINT_MESSAGES = {
    NIK_SUDAH_TERDAFTAR:
      'NIK ini sudah pernah terdaftar. Setiap NIK hanya boleh dicatat satu kali di seluruh kegiatan.',
    KEGIATAN_TIDAK_AKTIF:
      'Kegiatan ini sudah ditutup oleh admin sehingga tidak menerima data baru. Silakan pilih kegiatan lain.',
    KEGIATAN_TIDAK_DITEMUKAN: 'Kegiatan tidak ditemukan. Muat ulang halaman lalu pilih tempat pelaksanaan kembali.',
    VALIDASI_GAGAL: 'Sebagian data tidak lolos validasi server. Periksa kembali angka yang diisi.',
    NO_HP_FORMAT: 'Nomor HP tidak valid. Gunakan angka, spasi, atau simbol + - ( ).',
    KUNCI_TIDAK_ADA: 'Server belum siap menyimpan data terenkripsi. Hubungi admin.'
  };

  /* ---------------------------------------------------------------------------
     Lokasi kegiatan
     --------------------------------------------------------------------------- */
  function setState(html) {
    els.stateBox.innerHTML = html;
    els.stateBox.hidden = false;
    form.hidden = true;
  }

  function showForm() {
    els.stateBox.hidden = true;
    els.stateBox.innerHTML = '';
    form.hidden = false;
    state.ready = true;
  }

  function renderLoading() {
    setState(
      '<div class="card"><div class="loading-row" aria-label="Memuat daftar kegiatan">' +
        '<div class="skeleton" style="width:45%;height:14px"></div>' +
        '<div class="skeleton"></div>' +
        '<div class="skeleton"></div>' +
        '</div></div>'
    );
  }

  function renderEmpty(invalidLink) {
    setState(
      '<div class="card"><div class="empty">' +
        '<span class="empty__icon">' + ui.icon('calendar-days', 22) + '</span>' +
        '<h2 class="empty__title">' +
        (invalidLink ? 'Tautan kegiatan tidak tersedia' : 'Belum ada kegiatan dibuka') +
        '</h2>' +
        '<p class="empty__desc">' +
        (invalidLink
          ? 'Kegiatan pada tautan ini tidak ditemukan atau sudah ditutup oleh admin. Minta tautan terbaru kepada petugas.'
          : 'Admin belum mengaktifkan tempat pelaksanaan. Formulir akan terbuka otomatis begitu kegiatan diaktifkan.') +
        '</p>' +
        '<button type="button" class="btn btn--secondary btn--sm mt-2" data-act="reload">' +
        ui.icon('refresh', 15) + 'Muat ulang</button>' +
        '</div></div>'
    );
  }

  function renderError(message) {
    setState(
      '<div class="card">' +
        '<div class="notice notice--error">' +
        '<span>' + ui.icon('alert-triangle', 18) + '</span>' +
        '<div class="notice__body">' +
        '<span class="notice__title">Gagal memuat data kegiatan</span>' +
        '<span>' + ui.escapeHtml(message) + '</span>' +
        '</div></div>' +
        '<button type="button" class="btn btn--secondary mt-3" data-act="reload">' +
        ui.icon('refresh', 16) + 'Coba lagi</button>' +
        '</div>'
    );
  }

  async function loadKegiatan() {
    if (!db) {
      renderError('Koneksi ke server belum siap. Periksa berkas js/config.js.');
      return;
    }

    renderLoading();

    var paramId = null;
    try {
      paramId = new URLSearchParams(window.location.search).get('kegiatan');
    } catch (err) {
      paramId = null;
    }

    var res = await db
      .from('jadwal_kegiatan')
      .select('id,nama_tempat,tanggal_pelaksanaan,keterangan')
      .eq('is_aktif', true)
      .order('tanggal_pelaksanaan', { ascending: false });

    if (res.error) {
      renderError(res.error.message || 'Tidak dapat menghubungi server.');
      return;
    }

    var list = Array.isArray(res.data) ? res.data : [];
    state.list = list;

    if (!list.length) {
      renderEmpty(Boolean(paramId));
      return;
    }

    // Isi dropdown
    var options = ['<option value="">— Pilih tempat pelaksanaan —</option>'];
    list.forEach(function (k) {
      options.push(
        '<option value="' + ui.escapeHtml(k.id) + '">' +
        ui.escapeHtml(k.nama_tempat) + ' · ' + ui.escapeHtml(ui.formatTanggal(k.tanggal_pelaksanaan)) +
        '</option>'
      );
    });
    els.kegiatan.innerHTML = options.join('');

    // Tentukan lokasi terkunci
    var locked = null;
    var invalidLink = false;

    if (paramId) {
      locked = list.find(function (k) { return k.id === paramId; }) || null;
      if (!locked) invalidLink = true;
    }
    if (!locked && list.length === 1) locked = list[0];

    state.lockedId = locked ? locked.id : null;

    if (locked) {
      els.kegiatan.value = locked.id;
      els.kegiatan.hidden = true;
      els.kegiatanLocked.hidden = false;
      els.kegiatanLocked.value = locked.nama_tempat;
      els.kegiatanLockTag.hidden = false;
      els.kegiatanHint.textContent = 'Lokasi dikunci otomatis dari tautan yang dibuka.';
      els.kegiatanHint.classList.add('is-visible');
      updateBanner(locked.id);
    } else {
      els.kegiatan.hidden = false;
      els.kegiatanLocked.hidden = true;
      els.kegiatanLockTag.hidden = true;
      els.kegiatanHint.textContent = 'Pilih tempat sesuai kegiatan yang sedang berlangsung.';
      els.kegiatanHint.classList.add('is-visible');
      updateBanner('');
    }

    showForm();

    if (invalidLink) {
      ui.toast('Tautan kegiatan tidak valid atau sudah ditutup. Silakan pilih tempat secara manual.', 'error', 6000);
    }
  }

  function updateBanner(id) {
    var item = state.list.find(function (k) { return k.id === id; });
    if (!item) {
      els.banner.hidden = true;
      return;
    }
    els.banner.hidden = false;
    els.bannerNama.textContent = item.nama_tempat;
    els.bannerMeta.textContent =
      'Pelaksanaan ' + ui.formatTanggal(item.tanggal_pelaksanaan) +
      (item.keterangan ? ' · ' + item.keterangan : '');
  }

  /* ---------------------------------------------------------------------------
     Nilai form
     --------------------------------------------------------------------------- */
  function radioValue(name) {
    var checked = form.querySelector('input[name="' + name + '"]:checked');
    return checked ? checked.value : '';
  }

  function fieldEl(name) {
    return form.querySelector('.field[data-field="' + name + '"]');
  }

  function val(el) {
    return el ? String(el.value || '').trim() : '';
  }

  function currentKegiatanId() {
    return state.lockedId || val(els.kegiatan);
  }

  function numberOrNull(raw) {
    if (raw === '') return null;
    var n = Number(raw);
    return isFinite(n) ? n : null;
  }

  /* ---------------------------------------------------------------------------
     Validasi
     --------------------------------------------------------------------------- */
  function validateKegiatan() {
    if (!currentKegiatanId()) return 'Pilih tempat pelaksanaan terlebih dahulu.';
    return null;
  }

  function validateNik() {
    var v = val(els.nik);
    if (!v) return 'NIK wajib diisi.';
    if (!/^\d{16}$/.test(v)) return 'NIK harus tepat 16 digit angka.';
    return null;
  }

  function validateNama() {
    var v = val(els.nama);
    if (!v) return 'Nama lengkap wajib diisi.';
    if (v.length < 3) return 'Nama minimal 3 karakter.';
    if (v.length > 120) return 'Nama maksimal 120 karakter.';
    return null;
  }

  function validateTanggalLahir() {
    var v = val(els.tanggalLahir);
    if (!v) return 'Tanggal lahir wajib diisi.';
    var d = ui.parseDateLocal(v);
    if (!d) return 'Format tanggal tidak valid.';
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    if (d > today) return 'Tanggal lahir tidak boleh melewati hari ini.';
    var usia = ui.hitungUsia(v);
    if (usia !== null && usia > 120) return 'Tanggal lahir tidak wajar (usia di atas 120 tahun).';
    return null;
  }

  function validateNoHp() {
    var v = val(els.noHp);
    if (!v) return null;
    if (!/^[0-9+\-() ]{7,20}$/.test(v)) {
      return 'Nomor HP hanya boleh angka, spasi, atau simbol + - ( ) (7–20 karakter).';
    }
    var digits = v.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      return 'Nomor HP harus berisi 7–15 digit angka.';
    }
    return null;
  }

  function validateRange(raw, min, max, label, satuan) {
    if (raw === '') return label + ' wajib diisi.';
    var n = Number(raw);
    if (!isFinite(n)) return label + ' harus berupa angka.';
    if (n < min || n > max) {
      return label + ' harus antara ' + min + '–' + max + (satuan ? ' ' + satuan : '') + '.';
    }
    return null;
  }

  function validateTensi() {
    var s = val(els.tensiSistolik);
    var d = val(els.tensiDiastolik);
    if (s === '' || d === '') return 'Sistolik dan diastolik wajib diisi.';

    var ns = Number(s);
    var nd = Number(d);
    if (!isFinite(ns) || !isFinite(nd)) return 'Tensi harus berupa angka.';
    if (ns < 60 || ns > 300) return 'Sistolik harus antara 60–300 mmHg.';
    if (nd < 30 || nd > 200) return 'Diastolik harus antara 30–200 mmHg.';
    if (ns <= nd) return 'Sistolik harus lebih besar dari diastolik.';
    return null;
  }

  function validateOpsiAngka(raw, min, max, label, satuan) {
    if (raw === '') return null;
    var n = Number(raw);
    if (!isFinite(n)) return label + ' harus berupa angka.';
    if (n < min || n > max) return label + ' harus antara ' + min + '–' + max + (satuan ? ' ' + satuan : '') + '.';
    return null;
  }

  var VALIDATORS = {
    kegiatan: validateKegiatan,
    nik: validateNik,
    nama: validateNama,
    tanggalLahir: validateTanggalLahir,
    noHp: validateNoHp,
    statusPerkawinan: function () {
      return radioValue('statusPerkawinan') ? null : 'Pilih status perkawinan.';
    },
    beratBadan: function () {
      return validateRange(val(els.beratBadan), 1, 500, 'Berat badan', 'kg');
    },
    tinggiBadan: function () {
      return validateRange(val(els.tinggiBadan), 30, 300, 'Tinggi badan', 'cm');
    },
    lingkarPerut: function () {
      return validateRange(val(els.lingkarPerut), 20, 300, 'Lingkar perut', 'cm');
    },
    tensi: validateTensi,
    gulaDarah: function () {
      var msg = validateRange(val(els.gulaDarah), 20, 900, 'Gula darah sewaktu', 'mg/dL');
      if (msg) return msg;
      if (val(els.gulaDarah) !== '' && !/^\d+$/.test(val(els.gulaDarah))) {
        return 'Gula darah sewaktu harus bilangan bulat.';
      }
      return null;
    },
    mata: function () {
      return radioValue('mata') ? null : 'Pilih kondisi mata.';
    },
    telinga: function () {
      return radioValue('telinga') ? null : 'Pilih kondisi telinga.';
    },
    gigi: function () {
      return radioValue('gigi') ? null : 'Pilih kondisi gigi.';
    },
    aktivitasFisik: function () {
      return radioValue('aktivitasFisik') ? null : 'Pilih tingkat aktivitas fisik.';
    },
    kolesterol: function () {
      return validateOpsiAngka(val(els.kolesterol), 20, 900, 'Kolesterol', 'mg/dL');
    },
    asamUrat: function () {
      return validateOpsiAngka(val(els.asamUrat), 0.1, 30, 'Asam urat', 'mg/dL');
    }
  };

  function validateField(name, show) {
    var fn = VALIDATORS[name];
    if (!fn) return null;
    var msg = fn();
    if (show) ui.setFieldError(fieldEl(name), msg);
    return msg;
  }

  function validateAll() {
    var firstInvalid = null;

    Object.keys(VALIDATORS).forEach(function (name) {
      var msg = validateField(name, true);
      if (msg && !firstInvalid) firstInvalid = name;
    });

    return firstInvalid;
  }

  /* ---------------------------------------------------------------------------
     Umpan balik langsung
     --------------------------------------------------------------------------- */
  function updateNikCounter() {
    var digits = val(els.nik).length;
    els.nikCounter.textContent = digits + '/16 digit';
    els.nikCounter.classList.toggle('is-complete', digits === 16);
  }

  function updateUsia() {
    var usia = ui.hitungUsia(val(els.tanggalLahir));
    if (usia === null) {
      els.usiaHint.textContent = 'Usia akan dihitung otomatis.';
      els.usiaHint.classList.add('is-visible');
      return;
    }
    els.usiaHint.textContent = 'Usia: ' + usia + ' tahun';
    els.usiaHint.classList.add('is-visible');
  }

  function updateIMT() {
    var bb = val(els.beratBadan);
    var tb = val(els.tinggiBadan);
    var imt = ui.hitungIMT(bb, tb);

    if (imt === null) {
      els.imtHint.textContent = 'IMT muncul setelah berat & tinggi diisi.';
      els.imtHint.classList.add('is-visible');
      return;
    }

    var kategori = ui.kategoriIMT(imt);
    els.imtHint.textContent = 'IMT: ' + imt.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' kg/m² (' + kategori.label + ')';
    els.imtHint.classList.add('is-visible');
  }

  /* ---------------------------------------------------------------------------
     Kirim
     --------------------------------------------------------------------------- */
  function buildPayload() {
    var status = radioValue('statusPerkawinan');
    var merokok = radioValue('merokok');

    return {
      p_kegiatan_id: currentKegiatanId(),
      p_nik: val(els.nik),
      p_nama: ui.rapiNama(val(els.nama)),
      p_no_hp: val(els.noHp) || null,
      p_tanggal_lahir: val(els.tanggalLahir),
      p_status_perkawinan: status,
      p_berat_badan: numberOrNull(val(els.beratBadan)),
      p_tinggi_badan: numberOrNull(val(els.tinggiBadan)),
      p_lingkar_perut: numberOrNull(val(els.lingkarPerut)),
      p_tensi_sistolik: numberOrNull(val(els.tensiSistolik)),
      p_tensi_diastolik: numberOrNull(val(els.tensiDiastolik)),
      p_gula_darah_sewaktu: numberOrNull(val(els.gulaDarah)),
      p_mata: radioValue('mata'),
      p_telinga: radioValue('telinga'),
      p_gigi: radioValue('gigi'),
      p_aktivitas_fisik: radioValue('aktivitasFisik'),
      p_merokok: merokok === '' ? null : merokok,
      p_kolesterol: numberOrNull(val(els.kolesterol)),
      p_asam_urat: numberOrNull(val(els.asamUrat))
    };
  }

  function resetForm() {
    els.nik.value = '';
    els.nama.value = '';
    els.tanggalLahir.value = '';
    els.noHp.value = '';
    els.beratBadan.value = '';
    els.tinggiBadan.value = '';
    els.lingkarPerut.value = '';
    els.tensiSistolik.value = '';
    els.tensiDiastolik.value = '';
    els.gulaDarah.value = '';
    els.kolesterol.value = '';
    els.asamUrat.value = '';

    form.querySelectorAll('input[type="radio"]').forEach(function (r) {
      r.checked = false;
    });

    ui.clearErrors(form);
    updateNikCounter();
    updateUsia();
    updateIMT();
    state.touched = {};
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (state.submitting || !state.ready) return;

    var firstInvalid = validateAll();
    if (firstInvalid) {
      ui.focusFirstInvalid(form);
      ui.toast('Ada kolom yang belum sesuai. Periksa bagian yang ditandai merah.', 'error');
      return;
    }

    var payload = buildPayload();
    state.submitting = true;
    ui.setButtonLoading(els.btnSubmit, true, 'Menyimpan Data...');

    var res;
    try {
      res = await db.rpc('submit_pemeriksaan_ckg', payload);
    } catch (err) {
      res = { error: { message: String(err && err.message ? err.message : err) } };
    }

    state.submitting = false;
    ui.setButtonLoading(els.btnSubmit, false);

    if (res.error) {
      var hintKey = res.error.hint;
      var pesan =
        HINT_MESSAGES[hintKey] ||
        res.error.message ||
        'Data gagal disimpan. Periksa koneksi internet lalu coba lagi.';

      if (res.error.code === 'PGRST202' || /no matches were found/i.test(res.error.message || '')) {
        pesan = 'Database belum diperbarui. Jalankan ulang supabase/migrations/0001_init.sql di Supabase SQL Editor, lalu coba lagi.';
      }

      if (hintKey === 'NIK_SUDAH_TERDAFTAR') {
        ui.setFieldError(fieldEl('nik'), 'NIK ini sudah pernah terdaftar di kegiatan mana pun.');
        els.nik.focus();
        els.nik.select();
      }

      ui.toast(pesan, 'error', 6000);
      return;
    }

    var nama = payload.p_nama;
    var data = res.data || {};

    ui.toast(
      'Data pemeriksaan atas nama ' + nama + ' berhasil disimpan' +
        (data.tempat ? ' untuk ' + data.tempat : '') + '.',
      'success',
      5000
    );

    resetForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------------------------------------------------------------------
     Pemasangan event
     --------------------------------------------------------------------------- */
  function markTouched(name) {
    state.touched[name] = true;
  }

  function bindField(name, el, eventName) {
    if (!el) return;
    var evt = eventName || 'blur';
    el.addEventListener(evt, function () {
      markTouched(name);
      validateField(name, true);
    });
    el.addEventListener('input', function () {
      if (state.touched[name] && fieldEl(name) && fieldEl(name).classList.contains('is-invalid')) {
        validateField(name, true);
      }
    });
  }

  function bindEvents() {
    els.kegiatan.addEventListener('change', function () {
      updateBanner(val(els.kegiatan));
      if (state.touched.kegiatan) validateField('kegiatan', true);
    });

    els.nik.addEventListener('input', function () {
      var digits = els.nik.value.replace(/\D/g, '').slice(0, 16);
      if (digits !== els.nik.value) els.nik.value = digits;
      updateNikCounter();
    });

    els.nama.addEventListener('blur', function () {
      if (val(els.nama)) els.nama.value = ui.rapiNama(els.nama.value);
    });

    els.tanggalLahir.addEventListener('change', updateUsia);
    els.beratBadan.addEventListener('input', updateIMT);
    els.tinggiBadan.addEventListener('input', updateIMT);

    bindField('nik', els.nik);
    bindField('nama', els.nama);
    bindField('tanggalLahir', els.tanggalLahir);
    bindField('noHp', els.noHp);
    bindField('beratBadan', els.beratBadan);
    bindField('tinggiBadan', els.tinggiBadan);
    bindField('lingkarPerut', els.lingkarPerut);
    bindField('tensi', els.tensiSistolik);
    bindField('tensi', els.tensiDiastolik);
    bindField('gulaDarah', els.gulaDarah);
    bindField('kolesterol', els.kolesterol);
    bindField('asamUrat', els.asamUrat);

    ['statusPerkawinan', 'mata', 'telinga', 'gigi', 'aktivitasFisik'].forEach(function (name) {
      form.querySelectorAll('input[name="' + name + '"]').forEach(function (r) {
        r.addEventListener('change', function () {
          markTouched(name);
          validateField(name, true);
        });
      });
    });

    form.addEventListener('submit', onSubmit);

    els.stateBox.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act="reload"]');
      if (btn) window.location.reload();
    });
  }

  /* ---------------------------------------------------------------------------
     Mulai
     --------------------------------------------------------------------------- */
  updateNikCounter();
  updateUsia();
  updateIMT();
  bindEvents();
  loadKegiatan();
})();
