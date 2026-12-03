/* =============================================================================
   Kelola Tempat & Jadwal Pelaksanaan
   CRUD langsung ke tabel jadwal_kegiatan (dilindungi RLS: hanya authenticated).
   ============================================================================= */
(function () {
  'use strict';

  var CKG = window.CKG;
  if (!CKG || !CKG.db) return;

  var ui = CKG.ui;
  var db = CKG.db;

  var form = document.getElementById('formJadwal');
  if (!form) return;

  var els = {
    nama: document.getElementById('namaTempat'),
    tanggal: document.getElementById('tanggalJadwal'),
    keterangan: document.getElementById('keteranganJadwal'),
    submit: document.getElementById('btnSimpanJadwal'),
    cancel: document.getElementById('btnBatalEditJadwal'),
    title: document.getElementById('jadwalFormTitle'),
    list: document.getElementById('kegiatanList'),
    count: document.getElementById('jadwalCount')
  };

  var state = {
    items: [],
    editingId: null,
    saving: false,
    loaded: false
  };

  function fieldEl(name) {
    return form.querySelector('.field[data-field="' + name + '"]');
  }

  function notify(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail: detail || {} }));
  }

  /* ---------------------------------------------------------------------------
     Muat & render
     --------------------------------------------------------------------------- */
  async function load(options) {
    var opts = options || {};
    var res = await db
      .from('jadwal_kegiatan')
      .select('id,nama_tempat,tanggal_pelaksanaan,keterangan,is_aktif,created_at')
      .order('tanggal_pelaksanaan', { ascending: false })
      .order('created_at', { ascending: false });

    if (res.error) {
      els.list.innerHTML =
        '<div class="panel"><div class="notice notice--error">' +
        '<span>' + ui.icon('alert-triangle', 18) + '</span>' +
        '<div class="notice__body"><span class="notice__title">Gagal memuat jadwal</span>' +
        '<span>' + ui.escapeHtml(res.error.message) + '</span></div></div></div>';
      ui.toast('Gagal memuat daftar jadwal.', 'error');
      return state.items;
    }

    state.items = Array.isArray(res.data) ? res.data : [];
    state.loaded = true;
    render();
    notify('ckg:jadwal-loaded', { items: state.items });

    if (opts.notifyChange) notify('ckg:jadwal-changed', { items: state.items });
    return state.items;
  }

  function sortItems(items) {
    return items.slice().sort(function (a, b) {
      if (a.is_aktif !== b.is_aktif) return a.is_aktif ? -1 : 1;
      if (a.tanggal_pelaksanaan !== b.tanggal_pelaksanaan) {
        return a.tanggal_pelaksanaan < b.tanggal_pelaksanaan ? 1 : -1;
      }
      return String(b.created_at).localeCompare(String(a.created_at));
    });
  }

  function render() {
    var items = sortItems(state.items);

    els.count.textContent = items.length + ' kegiatan';

    if (!items.length) {
      els.list.innerHTML =
        '<div class="panel"><div class="empty">' +
        '<span class="empty__icon">' + ui.icon('calendar-days', 22) + '</span>' +
        '<span class="empty__title">Belum ada jadwal</span>' +
        '<p class="empty__desc">Tambahkan tempat pelaksanaan pertama. Formulir peserta otomatis terbuka saat statusnya aktif.</p>' +
        '</div></div>';
      return;
    }

    els.list.innerHTML = items.map(cardHtml).join('');
  }

  function cardHtml(k) {
    var aktif = Boolean(k.is_aktif);
    var nama = ui.escapeHtml(k.nama_tempat);

    return (
      '<article class="kegiatan' + (aktif ? '' : ' kegiatan--inactive') + '" data-id="' + ui.escapeHtml(k.id) + '">' +
        '<div class="kegiatan__main">' +
          '<div class="kegiatan__top">' +
            '<span class="kegiatan__name">' + nama + '</span>' +
            '<span class="badge ' + (aktif ? 'badge--active' : 'badge--neutral') + '">' +
              (aktif ? 'Aktif' : 'Nonaktif') +
            '</span>' +
          '</div>' +
          '<div class="kegiatan__meta">' + ui.icon('calendar', 13) +
            ui.escapeHtml(ui.formatTanggal(k.tanggal_pelaksanaan)) +
          '</div>' +
          (k.keterangan ? '<p class="kegiatan__ket">' + ui.escapeHtml(k.keterangan) + '</p>' : '') +
        '</div>' +
        '<div class="kegiatan__actions">' +
          '<label class="switch">' +
            '<input type="checkbox" data-act="toggle" ' + (aktif ? 'checked' : '') +
              ' aria-label="Status aktif ' + nama + '">' +
            '<span class="switch__track"></span>' +
            '<span class="switch__label">Aktif</span>' +
          '</label>' +
          '<button type="button" class="btn btn--soft btn--sm" data-act="copy">' +
            ui.icon('copy', 15) + 'Salin tautan' +
          '</button>' +
          '<button type="button" class="icon-btn" data-act="edit" aria-label="Edit ' + nama + '">' +
            ui.icon('pencil', 16) +
          '</button>' +
          '<button type="button" class="icon-btn icon-btn--danger" data-act="delete" aria-label="Hapus ' + nama + '">' +
            ui.icon('trash', 16) +
          '</button>' +
        '</div>' +
      '</article>'
    );
  }

  /* ---------------------------------------------------------------------------
     Form
     --------------------------------------------------------------------------- */
  function resetForm() {
    state.editingId = null;
    form.reset();
    els.title.textContent = 'Tambah Tempat & Jadwal';
    els.submit.textContent = 'Simpan Jadwal';
    els.cancel.hidden = true;
    ui.clearErrors(form);
    if (!els.tanggal.value) els.tanggal.value = ui.todayISO();
  }

  function startEdit(k) {
    state.editingId = k.id;
    els.nama.value = k.nama_tempat;
    els.tanggal.value = k.tanggal_pelaksanaan;
    els.keterangan.value = k.keterangan || '';
    els.title.textContent = 'Edit Tempat & Jadwal';
    els.submit.textContent = 'Simpan Perubahan';
    els.cancel.hidden = false;
    ui.clearErrors(form);

    var panel = document.getElementById('panel-jadwal');
    if (panel) {
      var y = window.scrollY + form.getBoundingClientRect().top - 80;
      window.scrollTo({ top: y < 0 ? 0 : y, behavior: 'smooth' });
    }
    els.nama.focus({ preventScroll: true });
    els.nama.select();
  }

  function validate() {
    var ok = true;
    var nama = els.nama.value.trim();
    var tanggal = els.tanggal.value;

    if (nama.length < 3) {
      ui.setFieldError(fieldEl('namaTempat'), 'Nama tempat minimal 3 karakter.');
      ok = false;
    } else {
      ui.setFieldError(fieldEl('namaTempat'), '');
    }

    if (!tanggal) {
      ui.setFieldError(fieldEl('tanggalJadwal'), 'Tanggal pelaksanaan wajib diisi.');
      ok = false;
    } else {
      ui.setFieldError(fieldEl('tanggalJadwal'), '');
    }

    return ok;
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (state.saving) return;
    if (!validate()) return;

    var payload = {
      nama_tempat: els.nama.value.trim(),
      tanggal_pelaksanaan: els.tanggal.value,
      keterangan: els.keterangan.value.trim() || null
    };

    state.saving = true;
    ui.setButtonLoading(els.submit, true, 'Menyimpan...');

    var res;
    if (state.editingId) {
      payload.updated_at = new Date().toISOString();
      res = await db.from('jadwal_kegiatan').update(payload).eq('id', state.editingId);
    } else {
      payload.is_aktif = true;
      res = await db.from('jadwal_kegiatan').insert(payload);
    }

    state.saving = false;
    ui.setButtonLoading(els.submit, false);

    if (res.error) {
      var msg = res.error.code === '23514'
        ? 'Nama tempat minimal 3 karakter.'
        : res.error.message;
      ui.toast('Gagal menyimpan jadwal: ' + msg, 'error', 6000);
      return;
    }

    ui.toast(
      state.editingId ? 'Perubahan jadwal berhasil disimpan.' : 'Jadwal baru berhasil ditambahkan.',
      'success'
    );

    resetForm();
    await load({ notifyChange: true });
  }

  /* ---------------------------------------------------------------------------
     Aksi pada kartu
     --------------------------------------------------------------------------- */
  function baseUrl() {
    var href = window.location.href.split('#')[0].split('?')[0];
    return href.substring(0, href.lastIndexOf('/') + 1);
  }

  async function copyLink(k) {
    var url = baseUrl() + 'index.html?kegiatan=' + encodeURIComponent(k.id);
    var ok = await ui.copyText(url);
    if (ok) {
      ui.toast('Tautan lokasi "' + k.nama_tempat + '" disalin. Bagikan ke petugas lapangan.', 'success', 5000);
    } else {
      window.prompt('Salin tautan lokasi berikut:', url);
    }
  }

  async function toggleAktif(k, checked) {
    var res = await db
      .from('jadwal_kegiatan')
      .update({ is_aktif: checked, updated_at: new Date().toISOString() })
      .eq('id', k.id);

    if (res.error) {
      ui.toast('Gagal mengubah status: ' + res.error.message, 'error');
      render();
      return;
    }

    ui.toast(
      checked
        ? 'Kegiatan dibuka. Formulir peserta sudah menerima data untuk lokasi ini.'
        : 'Kegiatan ditutup. Formulir peserta tidak lagi menerima data untuk lokasi ini.',
      checked ? 'success' : 'info'
    );

    await load({ notifyChange: true });
  }

  async function hapus(k) {
    var setuju = await ui.confirm({
      title: 'Hapus jadwal?',
      message:
        'Jadwal "' + k.nama_tempat + '" akan dihapus. Data pemeriksaan yang sudah tercatat tetap tersimpan, ' +
        'sehingga penghapusan bisa ditolak sistem bila sudah ada pesertanya.',
      confirmLabel: 'Hapus jadwal',
      cancelLabel: 'Batal',
      danger: true
    });

    if (!setuju) return;

    var res = await db.from('jadwal_kegiatan').delete().eq('id', k.id);

    if (res.error) {
      if (res.error.code === '23503') {
        ui.toast(
          'Jadwal ini sudah memiliki data pemeriksaan sehingga tidak bisa dihapus. Nonaktifkan saja agar riwayat tetap utuh.',
          'error',
          7000
        );
      } else {
        ui.toast('Gagal menghapus jadwal: ' + res.error.message, 'error');
      }
      return;
    }

    ui.toast('Jadwal "' + k.nama_tempat + '" dihapus.', 'success');
    if (state.editingId === k.id) resetForm();
    await load({ notifyChange: true });
  }

  /* ---------------------------------------------------------------------------
     Event
     --------------------------------------------------------------------------- */
  form.addEventListener('submit', onSubmit);

  els.cancel.addEventListener('click', resetForm);

  els.list.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-act]');
    if (!btn) return;

    var card = btn.closest('[data-id]');
    if (!card) return;

    var k = state.items.find(function (item) {
      return item.id === card.getAttribute('data-id');
    });
    if (!k) return;

    var act = btn.getAttribute('data-act');
    if (act === 'copy') copyLink(k);
    if (act === 'edit') startEdit(k);
    if (act === 'delete') hapus(k);
  });

  els.list.addEventListener('change', function (event) {
    var input = event.target.closest('input[data-act="toggle"]');
    if (!input) return;

    var card = input.closest('[data-id]');
    if (!card) return;

    var k = state.items.find(function (item) {
      return item.id === card.getAttribute('data-id');
    });
    if (!k) return;

    toggleAktif(k, input.checked);
  });

  // Isi tanggal hari ini saat pertama dibuka
  if (!els.tanggal.value) els.tanggal.value = ui.todayISO();

  /* ---------------------------------------------------------------------------
     API untuk dashboard.js
     --------------------------------------------------------------------------- */
  CKG.jadwal = {
    load: load,
    getItems: function () {
      return state.items;
    },
    resetForm: resetForm,
    isLoaded: function () {
      return state.loaded;
    }
  };
})();
