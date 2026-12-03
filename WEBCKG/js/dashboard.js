/* =============================================================================
   Dashboard admin: monitoring, filter, masking NIK, koreksi data, ekspor.
   Data dibaca lewat RPC get_laporan_ckg_admin (NIK didekripsi di server).
   ============================================================================= */
(function () {
  'use strict';

  var CKG = window.CKG;
  if (!CKG || !CKG.db || !CKG.ui) return;

  var ui = CKG.ui;
  var db = CKG.db;

  var els = {
    tabData: document.getElementById('tab-data'),
    tabJadwal: document.getElementById('tab-jadwal'),
    panelData: document.getElementById('panel-data'),
    panelJadwal: document.getElementById('panel-jadwal'),
    userEmail: document.getElementById('userEmail'),
    btnLogout: document.getElementById('btnLogout'),
    btnRefresh: document.getElementById('btnRefresh'),

    kpiTotal: document.getElementById('kpiTotal'),
    kpiTotalNote: document.getElementById('kpiTotalNote'),
    kpiHariIni: document.getElementById('kpiHariIni'),
    kpiRisiko: document.getElementById('kpiRisiko'),

    filterKegiatan: document.getElementById('filterKegiatan'),
    filterDari: document.getElementById('filterDari'),
    filterSampai: document.getElementById('filterSampai'),
    filterCari: document.getElementById('filterCari'),
    filterSummary: document.getElementById('filterSummary'),
    btnResetFilter: document.getElementById('btnResetFilter'),
    btnExcel: document.getElementById('btnExcel'),
    btnCsv: document.getElementById('btnCsv'),

    tbody: document.getElementById('tbodyData'),
    tableFootInfo: document.getElementById('tableFootInfo'),

    pagination: document.getElementById('pagination'),
    pagePrev: document.getElementById('pagePrev'),
    pageNext: document.getElementById('pageNext'),
    pageInfo: document.getElementById('pageInfo'),
    pageSize: document.getElementById('pageSize'),

    modal: document.getElementById('modalEdit')
  };

  if (!els.tbody) return;

  var state = {
    rows: [],
    loading: false,
    visibleNik: new Set(),
    filters: { kegiatan: '', dari: '', sampai: '', q: '' },
    editingId: null,
    page: 1,
    pageSize: 25
  };

  var HEADERS = [
    'Tanggal Pelaksanaan',
    'Tempat Pelaksanaan',
    'NIK',
    'Nama',
    'No. HP',
    'Tanggal Lahir',
    'Usia',
    'Status Perkawinan',
    'Berat Badan (kg)',
    'Tinggi Badan (cm)',
    'IMT',
    'Lingkar Perut (cm)',
    'Tensi (Sistolik/Diastolik)',
    'Gula Darah Sewaktu (mg/dL)',
    'Kolesterol (mg/dL)',
    'Asam Urat (mg/dL)',
    'Merokok',
    'Mata',
    'Telinga',
    'Gigi',
    'Aktivitas Fisik'
  ];

  var COL_WIDTHS = [18, 28, 18, 26, 18, 14, 7, 16, 14, 14, 8, 15, 20, 22, 18, 16, 10, 14, 14, 22, 30];

  /* ---------------------------------------------------------------------------
     Util
     --------------------------------------------------------------------------- */
  function esc(v) {
    return ui.escapeHtml(v);
  }

  function fieldFilterEl(name) {
    return document.querySelector('#panel-data .field[data-field="' + name + '"]');
  }

  function isToday(iso) {
    if (!iso) return false;
    var d = new Date(iso);
    if (isNaN(d.getTime())) return false;
    var now = new Date();
    return (
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear()
    );
  }

  function isRisiko(row) {
    var s = Number(row.tensi_sistolik);
    var d = Number(row.tensi_diastolik);
    var g = Number(row.gula_darah_sewaktu);
    return s >= 140 || d >= 90 || g >= 200;
  }

  function num(v, desimal) {
    if (v === null || v === undefined || v === '') return '—';
    var n = Number(v);
    if (!isFinite(n)) return '—';
    return ui.angka(n, desimal === undefined ? 0 : desimal);
  }

  function numFixed(v, desimal) {
    if (v === null || v === undefined || v === '') return '—';
    var n = Number(v);
    if (!isFinite(n)) return '—';
    var d = desimal === undefined ? 1 : desimal;
    return n.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function gulaBadge(v) {
    var n = Number(v);
    if (!isFinite(n)) return '';
    if (n >= 200) return ' <span class="badge badge--danger">Tinggi</span>';
    if (n >= 140) return ' <span class="badge badge--warning">Perlu Pantau</span>';
    return '';
  }

  function labelFrom(map, value) {
    if (!value) return '—';
    return (map && map[value]) || value;
  }

  /* ---------------------------------------------------------------------------
     Tab
     --------------------------------------------------------------------------- */
  function setTab(name, updateHash) {
    var data = name !== 'jadwal';
    els.tabData.setAttribute('aria-selected', data ? 'true' : 'false');
    els.tabJadwal.setAttribute('aria-selected', data ? 'false' : 'true');
    els.panelData.hidden = !data;
    els.panelJadwal.hidden = data;

    if (updateHash) {
      try {
        history.replaceState(null, '', data ? '#data' : '#jadwal');
      } catch (err) {
        /* abaikan */
      }
    }

    if (data) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------------------------------------------------------------------
     Filter
     --------------------------------------------------------------------------- */
  function readFilters() {
    state.filters.kegiatan = els.filterKegiatan.value || '';
    state.filters.dari = els.filterDari.value || '';
    state.filters.sampai = els.filterSampai.value || '';
    state.filters.q = els.filterCari.value.trim();
  }

  function hasFilter() {
    var f = state.filters;
    return Boolean(f.kegiatan || f.dari || f.sampai || f.q);
  }

  function applyFilters() {
    var f = state.filters;
    var q = f.q.toLowerCase();
    var digitOnly = /^\d+$/.test(q);

    return state.rows.filter(function (row) {
      if (f.kegiatan && row.kegiatan_id !== f.kegiatan) return false;

      var tanggal = String(row.tanggal_pelaksanaan || '');
      if (f.dari && tanggal < f.dari) return false;
      if (f.sampai && tanggal > f.sampai) return false;

      if (q) {
        var namaMatch = String(row.nama || '').toLowerCase().indexOf(q) !== -1;
        var nikMatch = digitOnly && String(row.nik || '').indexOf(q) !== -1;
        if (!namaMatch && !nikMatch) return false;
      }

      return true;
    });
  }

  /* ---------------------------------------------------------------------------
     Muat data
     --------------------------------------------------------------------------- */
  function setTableLoading() {
    els.tbody.innerHTML =
      '<tr><td colspan="17" class="td-empty"><div class="loading-row">' +
      '<div class="skeleton" style="width:55%"></div>' +
      '<div class="skeleton"></div>' +
      '<div class="skeleton"></div>' +
      '</div></td></tr>';
    els.tableFootInfo.textContent = 'Memuat data…';
  }

  async function loadLaporan(silent) {
    if (state.loading) return;
    state.loading = true;

    if (!silent) setTableLoading();

    var res;
    try {
      res = await db.rpc('get_laporan_ckg_admin', { p_limit: 2000 });
    } catch (err) {
      res = { error: err };
    }

    state.loading = false;

    if (res.error) {
      var code = res.error.code;
      els.tbody.innerHTML =
        '<tr><td colspan="17" class="td-empty"><div class="table-empty">' +
        '<strong>Gagal memuat data pemeriksaan</strong>' +
        '<p>' + esc(res.error.message || 'Terjadi kesalahan pada server.') + '</p>' +
        '</div></td></tr>';
      els.tableFootInfo.textContent = '—';
      els.kpiTotal.textContent = '0';
      els.kpiHariIni.textContent = '0';
      els.kpiRisiko.textContent = '0';

      if (code === 'PGRST301' || code === '42501' || /jwt|sesi/i.test(res.error.message || '')) {
        ui.toast('Sesi Anda berakhir. Silakan masuk kembali.', 'error');
        setTimeout(function () {
          window.location.replace('login.html');
        }, 1200);
      } else {
        ui.toast('Gagal memuat data: ' + (res.error.message || 'kesalahan server'), 'error', 6000);
      }
      return;
    }

    state.rows = Array.isArray(res.data) ? res.data : [];
    state.visibleNik.clear();
    state.page = 1;
    renderAll();
  }

  async function refreshAll() {
    ui.setButtonLoading(els.btnRefresh, true, 'Memuat...');
    await CKG.jadwal.load();
    await loadLaporan();
    ui.setButtonLoading(els.btnRefresh, false);
    populateFilterKegiatan(CKG.jadwal.getItems());
    renderAll();
  }

  /* ---------------------------------------------------------------------------
     Render
     --------------------------------------------------------------------------- */
  function populateFilterKegiatan(items) {
    var current = els.filterKegiatan.value;
    var options = ['<option value="">Semua kegiatan</option>'];

    (items || []).forEach(function (k) {
      options.push(
        '<option value="' + esc(k.id) + '">' +
        esc(k.nama_tempat) + ' · ' + esc(ui.formatTanggal(k.tanggal_pelaksanaan)) +
        (k.is_aktif ? '' : ' (nonaktif)') +
        '</option>'
      );
    });

    els.filterKegiatan.innerHTML = options.join('');

    var stillThere = (items || []).some(function (k) { return k.id === current; });
    els.filterKegiatan.value = stillThere ? current : '';
  }

  function renderAll() {
    var filtered = applyFilters();

    // KPI
    var total = filtered.length;
    var hariIni = filtered.filter(function (r) { return isToday(r.created_at); }).length;
    var risiko = filtered.filter(isRisiko).length;

    els.kpiTotal.textContent = total;
    els.kpiHariIni.textContent = hariIni;
    els.kpiRisiko.textContent = risiko;
    els.kpiTotalNote.textContent = hasFilter() ? 'Sesuai filter aktif' : 'Seluruh data tercatat';

    renderTable(filtered);
  }

  function emptyRowHtml() {
    if (!state.rows.length) {
      return (
        '<tr><td colspan="17" class="td-empty"><div class="table-empty">' +
        '<strong>Belum ada data pemeriksaan</strong>' +
        '<p>Data akan muncul di sini setelah petugas mengirim formulir peserta.</p>' +
        '</div></td></tr>'
      );
    }
    return (
      '<tr><td colspan="17" class="td-empty"><div class="table-empty">' +
      '<strong>Tidak ada data yang cocok</strong>' +
      '<p>Ubah kata kunci atau rentang tanggal, lalu coba lagi.</p>' +
      '</div></td></tr>'
    );
  }

  function pageCount(total) {
    return Math.max(1, Math.ceil(total / state.pageSize));
  }

  function renderTable(filtered) {
    var totalPages = pageCount(filtered.length);

    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;

    var start = (state.page - 1) * state.pageSize;
    var pageRows = filtered.slice(start, start + state.pageSize);

    if (!filtered.length) {
      els.tbody.innerHTML = emptyRowHtml();
    } else {
      els.tbody.innerHTML = pageRows.map(rowHtml).join('');
    }

    var info;
    if (!filtered.length) {
      info = 'Tidak ada data';
    } else {
      info =
        'Menampilkan ' + (start + 1) + '–' + (start + pageRows.length) +
        ' dari ' + filtered.length + ' data';
      if (filtered.length !== state.rows.length) info += ' · total ' + state.rows.length;
      if (hasFilter()) info += ' · filter aktif';
    }
    els.tableFootInfo.textContent = info;

    els.pagination.hidden = filtered.length === 0;
    els.pageInfo.textContent = 'Halaman ' + state.page + ' dari ' + totalPages;
    els.pagePrev.disabled = filtered.length === 0 || state.page <= 1;
    els.pageNext.disabled = filtered.length === 0 || state.page >= totalPages;

    if (els.filterSummary) {
      els.filterSummary.textContent = filtered.length + ' dari ' + state.rows.length + ' data ditampilkan';
    }
  }

  function rowHtml(row) {
    var nik = String(row.nik || '');
    var show = state.visibleNik.has(row.id);
    var nama = esc(row.nama || '—');

    return (
      '<tr data-id="' + esc(row.id) + '">' +
        '<td data-label="Tanggal"><span class="td-val">' + esc(ui.formatTanggalShort(row.tanggal_pelaksanaan)) + '</span></td>' +
        '<td data-label="Tempat"><span class="td-val">' + esc(row.nama_tempat || '—') + '</span></td>' +
        '<td data-label="Nama" class="cell-nama"><span class="td-val">' + nama +
          '<span class="cell-sub">Diinput ' + esc(ui.formatDateTime(row.created_at)) + '</span>' +
        '</span></td>' +
        '<td data-label="NIK"><span class="td-val">' +
          '<span class="nik-cell">' +
            '<span class="nik-value" data-nik>' + esc(show ? nik : ui.nikMask(nik)) + '</span>' +
            '<button type="button" class="icon-btn" data-act="toggle-nik" ' +
              'aria-label="' + (show ? 'Sembunyikan NIK' : 'Tampilkan NIK') + '" ' +
              'aria-pressed="' + (show ? 'true' : 'false') + '">' +
              ui.icon(show ? 'eye-off' : 'eye', 15) +
            '</button>' +
          '</span>' +
        '</span></td>' +
        '<td data-label="No. HP"><span class="td-val">' + esc(row.no_hp || '—') + '</span></td>' +
        '<td data-label="Usia" class="num"><span class="td-val">' + num(row.usia) + '</span></td>' +
        '<td data-label="Status Kawin"><span class="td-val">' + esc(row.status_perkawinan || '—') + '</span></td>' +
        '<td data-label="BB (kg)" class="num"><span class="td-val">' + num(row.berat_badan, 1) + '</span></td>' +
        '<td data-label="TB (cm)" class="num"><span class="td-val">' + num(row.tinggi_badan, 1) + '</span></td>' +
        '<td data-label="IMT" class="num"><span class="td-val">' + numFixed(row.imt, 1) + '</span></td>' +
        '<td data-label="LP (cm)" class="num"><span class="td-val">' + num(row.lingkar_perut, 1) + '</span></td>' +
        '<td data-label="Tensi" class="num"><span class="td-val">' + num(row.tensi_sistolik) + '/' + num(row.tensi_diastolik) + '</span></td>' +
        '<td data-label="Gula" class="num"><span class="td-val">' + num(row.gula_darah_sewaktu) + gulaBadge(row.gula_darah_sewaktu) + '</span></td>' +
        '<td data-label="Kolesterol" class="num"><span class="td-val">' + num(row.kolesterol) + '</span></td>' +
        '<td data-label="Asam Urat" class="num"><span class="td-val">' + numFixed(row.asam_urat, 1) + '</span></td>' +
        '<td data-label="Merokok"><span class="td-val">' + esc(labelFrom(ui.LABELS.merokok, row.merokok)) + '</span></td>' +
        '<td data-label="Aksi">' +
          '<div class="cell-actions">' +
            '<button type="button" class="icon-btn" data-act="edit" aria-label="Edit data ' + nama + '">' +
              ui.icon('pencil', 16) +
            '</button>' +
            '<button type="button" class="icon-btn icon-btn--danger" data-act="delete" aria-label="Hapus data ' + nama + '">' +
              ui.icon('trash', 16) +
            '</button>' +
          '</div>' +
        '</td>' +
      '</tr>'
    );
  }

  /* ---------------------------------------------------------------------------
     Aksi tabel
     --------------------------------------------------------------------------- */
  function findRow(id) {
    return state.rows.find(function (r) { return r.id === id; }) || null;
  }

  function toggleNik(btn) {
    var tr = btn.closest('tr');
    if (!tr) return;
    var id = tr.getAttribute('data-id');
    var row = findRow(id);
    if (!row) return;

    var show = !state.visibleNik.has(id);
    if (show) state.visibleNik.add(id);
    else state.visibleNik.delete(id);

    var span = tr.querySelector('[data-nik]');
    if (span) span.textContent = show ? String(row.nik || '') : ui.nikMask(row.nik);

    btn.innerHTML = ui.icon(show ? 'eye-off' : 'eye', 15);
    btn.setAttribute('aria-label', show ? 'Sembunyikan NIK' : 'Tampilkan NIK');
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
  }

  async function hapusData(row) {
    var setuju = await ui.confirm({
      title: 'Hapus data pemeriksaan?',
      message:
        'Data atas nama "' + row.nama + '" pada ' + ui.formatTanggal(row.tanggal_pelaksanaan) +
        ' akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.',
      confirmLabel: 'Hapus permanen',
      cancelLabel: 'Batal',
      danger: true
    });

    if (!setuju) return;

    var res = await db.rpc('delete_pemeriksaan_ckg_admin', { p_id: row.id });

    if (res.error) {
      ui.toast('Gagal menghapus data: ' + res.error.message, 'error', 6000);
      return;
    }

    ui.toast('Data atas nama "' + row.nama + '" dihapus.', 'success');
    await loadLaporan(true);
  }

  /* ---------------------------------------------------------------------------
     Modal koreksi
     --------------------------------------------------------------------------- */
  function segField(name, label, options, selected) {
    var html = options.map(function (opt) {
      var checked = String(selected || '') === String(opt.value) ? ' checked' : '';
      return (
        '<label class="seg' + (opt.wide ? ' seg--wide' : '') + '">' +
        '<input type="radio" name="' + name + '" value="' + esc(opt.value) + '"' + checked + '>' +
        '<span class="seg__box">' + esc(opt.label) + '</span>' +
        '</label>'
      );
    }).join('');

    return (
      '<div class="field" data-field="' + name + '">' +
      '<span class="field__label"><span>' + esc(label) + '</span></span>' +
      '<div class="seg-group' + (options.length === 1 ? ' seg-group--single' : '') + '" role="radiogroup" aria-label="' + esc(label) + '">' +
      html +
      '</div>' +
      '<p class="field__error"></p>' +
      '</div>'
    );
  }

  function inputField(id, label, value, opts) {
    var o = opts || {};
    return (
      '<div class="field" data-field="' + id + '">' +
      '<label class="field__label" for="' + id + '">' +
      '<span>' + esc(label) + '</span>' +
      (o.unit ? '<span class="field__unit">' + esc(o.unit) + '</span>' : '') +
      '</label>' +
      '<input id="' + id + '" type="' + (o.type || 'text') + '"' +
      (o.inputmode ? ' inputmode="' + o.inputmode + '"' : '') +
      (o.step ? ' step="' + o.step + '"' : '') +
      (o.maxlength ? ' maxlength="' + o.maxlength + '"' : '') +
      (o.mono ? ' class="input-mono"' : '') +
      ' value="' + esc(value === null || value === undefined ? '' : value) + '"' +
      ' autocomplete="off">' +
      (o.hint ? '<p class="field__hint is-visible">' + esc(o.hint) + '</p>' : '') +
      '<p class="field__error"></p>' +
      '</div>'
    );
  }

  function openEdit(row) {
    state.editingId = row.id;

    var imt = row.imt !== null && row.imt !== undefined ? ui.angka(Number(row.imt), 1) : '—';
    var kategori = ui.kategoriIMT(row.imt === null || row.imt === undefined ? null : Number(row.imt));

    var html =
      '<div class="modal__head">' +
        '<div>' +
          '<h3 id="modalEditTitle">Koreksi Data Pemeriksaan</h3>' +
          '<p class="modal__sub">' + esc(row.nama) + ' · ' + esc(row.nama_tempat) + ' · ' + esc(ui.formatTanggal(row.tanggal_pelaksanaan)) + '</p>' +
        '</div>' +
        '<button type="button" class="icon-btn" data-act="close" aria-label="Tutup dialog">' + ui.icon('x', 18) + '</button>' +
      '</div>' +
      '<div class="modal__body">' +
        '<div class="detail-grid">' +
          '<div class="detail-item"><span class="detail-item__label">Usia</span><span class="detail-item__value">' + num(row.usia) + ' tahun</span></div>' +
          '<div class="detail-item"><span class="detail-item__label">IMT</span><span class="detail-item__value">' + esc(imt) + ' (' + esc(kategori.label) + ')</span></div>' +
          '<div class="detail-item"><span class="detail-item__label">Diinput</span><span class="detail-item__value">' + esc(ui.formatDateTime(row.created_at)) + '</span></div>' +
          '<div class="detail-item"><span class="detail-item__label">ID Data</span><span class="detail-item__value mono" style="font-size:11px">' + esc(String(row.id).slice(0, 18)) + '…</span></div>' +
        '</div>' +
        '<form id="formEdit" class="field-grid" novalidate>' +
          '<div class="field-grid field-grid--2">' +
            inputField('e-nik', 'NIK', row.nik, { inputmode: 'numeric', maxlength: '16', mono: true, hint: 'Kosongkan bila NIK tidak ingin diubah.' }) +
            inputField('e-nama', 'Nama Lengkap', row.nama, { maxlength: '120' }) +
            inputField('e-nohp', 'No. HP (opsional)', row.no_hp, { type: 'tel', inputmode: 'tel', maxlength: '20', hint: 'Kosongkan bila tidak ada nomor HP.' }) +
            inputField('e-tanggal', 'Tanggal Lahir', row.tanggal_lahir, { type: 'date' }) +
          '</div>' +
          segField('e-status', 'Status Perkawinan', [
            { value: 'Lajang', label: 'Lajang' },
            { value: 'Nikah', label: 'Nikah' },
            { value: 'Cerai Mati', label: 'Cerai Mati' },
            { value: 'Cerai Hidup', label: 'Cerai Hidup' }
          ], row.status_perkawinan) +
          '<div class="field-grid field-grid--3">' +
            inputField('e-berat', 'Berat Badan', row.berat_badan, { type: 'number', inputmode: 'decimal', step: '0.1', unit: 'kg' }) +
            inputField('e-tinggi', 'Tinggi Badan', row.tinggi_badan, { type: 'number', inputmode: 'decimal', step: '0.1', unit: 'cm' }) +
            inputField('e-lingkar', 'Lingkar Perut', row.lingkar_perut, { type: 'number', inputmode: 'decimal', step: '0.1', unit: 'cm' }) +
          '</div>' +
          '<div class="field-grid field-grid--3">' +
            inputField('e-sistolik', 'Tensi Sistolik', row.tensi_sistolik, { type: 'number', inputmode: 'numeric', step: '1', unit: 'mmHg' }) +
            inputField('e-diastolik', 'Tensi Diastolik', row.tensi_diastolik, { type: 'number', inputmode: 'numeric', step: '1', unit: 'mmHg' }) +
            inputField('e-gula', 'Gula Darah Sewaktu', row.gula_darah_sewaktu, { type: 'number', inputmode: 'numeric', step: '1', unit: 'mg/dL' }) +
          '</div>' +
          '<div class="field-grid field-grid--2">' +
            inputField('e-kolesterol', 'Kolesterol Total', row.kolesterol, { type: 'number', inputmode: 'numeric', step: '1', unit: 'mg/dL', hint: 'Kosongkan bila tidak diperiksa.' }) +
            inputField('e-asamurat', 'Asam Urat', row.asam_urat, { type: 'number', inputmode: 'decimal', step: '0.1', unit: 'mg/dL', hint: 'Kosongkan bila tidak diperiksa.' }) +
          '</div>' +
          '<div class="field-grid field-grid--2">' +
            segField('e-mata', 'Mata', [
              { value: 'Normal', label: 'Normal' },
              { value: 'Ada Gangguan', label: 'Ada Gangguan' }
            ], row.mata) +
            segField('e-telinga', 'Telinga', [
              { value: 'Normal', label: 'Normal' },
              { value: 'Ada Gangguan', label: 'Ada Gangguan' }
            ], row.telinga) +
          '</div>' +
          '<div class="field-grid field-grid--2">' +
            segField('e-gigi', 'Gigi', [
              { value: 'Normal', label: 'Normal' },
              { value: 'Karies', label: 'Ada Gangguan / Karies' }
            ], row.gigi) +
            segField('e-aktivitas', 'Aktivitas Fisik', [
              { value: 'Cukup', label: 'Cukup (150 menit atau lebih)' },
              { value: 'Kurang', label: 'Kurang (di bawah 150 menit)' }
            ], row.aktivitas_fisik) +
          '</div>' +
          segField('e-merokok', 'Merokok', [
            { value: 'Ya', label: 'Ya' },
            { value: 'Tidak', label: 'Tidak' },
            { value: '', label: 'Tidak ditanyakan', wide: true }
          ], row.merokok || '') +
        '</form>' +
      '</div>' +
      '<div class="modal__foot">' +
        '<button type="button" class="btn btn--danger spacer" data-act="delete">' + ui.icon('trash', 16) + 'Hapus data</button>' +
        '<button type="button" class="btn btn--secondary" data-act="cancel">Batal</button>' +
        '<button type="button" class="btn btn--primary" data-act="save">Simpan Perubahan</button>' +
      '</div>';

    els.modal.innerHTML = html;
    els.modal.setAttribute('aria-labelledby', 'modalEditTitle');

    var form = els.modal.querySelector('#formEdit');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      saveEdit();
    });

    els.modal.showModal();

    var namaInput = els.modal.querySelector('#e-nama');
    if (namaInput) namaInput.focus();
  }

  function mval(id) {
    var el = els.modal.querySelector('#' + id);
    return el ? String(el.value || '').trim() : '';
  }

  function mradio(name) {
    var el = els.modal.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : '';
  }

  function mfield(name) {
    return els.modal.querySelector('.field[data-field="' + name + '"]');
  }

  function msetError(name, msg) {
    ui.setFieldError(mfield(name), msg);
    return msg ? false : true;
  }

  function validateEdit() {
    var ok = true;

    var nik = mval('e-nik');
    if (nik && !/^\d{16}$/.test(nik)) {
      msetError('e-nik', 'NIK harus tepat 16 digit angka.');
      ok = false;
    } else {
      msetError('e-nik', '');
    }

    var noHp = mval('e-nohp');
    var noHpDigits = noHp.replace(/\D/g, '');
    if (noHp && (!/^[0-9+\-() ]{7,20}$/.test(noHp) || noHpDigits.length < 7 || noHpDigits.length > 15)) {
      msetError('e-nohp', 'Nomor HP tidak valid (7–15 digit).');
      ok = false;
    } else {
      msetError('e-nohp', '');
    }

    if (mval('e-nama').length < 3) {
      msetError('e-nama', 'Nama lengkap minimal 3 karakter.');
      ok = false;
    } else {
      msetError('e-nama', '');
    }

    if (!mval('e-tanggal')) {
      msetError('e-tanggal', 'Tanggal lahir wajib diisi.');
      ok = false;
    } else {
      msetError('e-tanggal', '');
    }

    var ranges = [
      ['e-berat', 1, 500, 'Berat badan', 'kg'],
      ['e-tinggi', 30, 300, 'Tinggi badan', 'cm'],
      ['e-lingkar', 20, 300, 'Lingkar perut', 'cm'],
      ['e-sistolik', 60, 300, 'Tensi sistolik', 'mmHg'],
      ['e-diastolik', 30, 200, 'Tensi diastolik', 'mmHg'],
      ['e-gula', 20, 900, 'Gula darah sewaktu', 'mg/dL']
    ];

    ranges.forEach(function (r) {
      var raw = mval(r[0]);
      var n = Number(raw);
      if (raw === '' || !isFinite(n)) {
        msetError(r[0], r[3] + ' wajib diisi dengan angka.');
        ok = false;
      } else if (n < r[1] || n > r[2]) {
        msetError(r[0], r[3] + ' harus antara ' + r[1] + '–' + r[2] + ' ' + r[4] + '.');
        ok = false;
      } else {
        msetError(r[0], '');
      }
    });

    if (Number(mval('e-sistolik')) <= Number(mval('e-diastolik'))) {
      msetError('e-sistolik', 'Sistolik harus lebih besar dari diastolik.');
      ok = false;
    }

    var opsi = [
      ['e-kolesterol', 20, 900, 'Kolesterol'],
      ['e-asamurat', 0.1, 30, 'Asam urat']
    ];

    opsi.forEach(function (r) {
      var raw = mval(r[0]);
      if (raw === '') {
        msetError(r[0], '');
        return;
      }
      var n = Number(raw);
      if (!isFinite(n) || n < r[1] || n > r[2]) {
        msetError(r[0], r[3] + ' harus antara ' + r[1] + '–' + r[2] + '.');
        ok = false;
      } else {
        msetError(r[0], '');
      }
    });

    if (!mradio('e-status')) {
      msetError('e-status', 'Pilih status perkawinan.');
      ok = false;
    }
    if (!mradio('e-mata')) {
      msetError('e-mata', 'Pilih kondisi mata.');
      ok = false;
    }
    if (!mradio('e-telinga')) {
      msetError('e-telinga', 'Pilih kondisi telinga.');
      ok = false;
    }
    if (!mradio('e-gigi')) {
      msetError('e-gigi', 'Pilih kondisi gigi.');
      ok = false;
    }
    if (!mradio('e-aktivitas')) {
      msetError('e-aktivitas', 'Pilih tingkat aktivitas fisik.');
      ok = false;
    }

    return ok;
  }

  function numOrNull(raw) {
    if (raw === '') return null;
    var n = Number(raw);
    return isFinite(n) ? n : null;
  }

  async function saveEdit() {
    if (!state.editingId) return;

    if (!validateEdit()) {
      var invalid = els.modal.querySelector('.field.is-invalid');
      if (invalid) {
        invalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
        var target = invalid.querySelector('input');
        if (target) target.focus({ preventScroll: true });
      }
      ui.toast('Ada kolom yang belum sesuai. Periksa bagian yang ditandai merah.', 'error');
      return;
    }

    var btn = els.modal.querySelector('[data-act="save"]');
    var merokok = mradio('e-merokok');

    var payload = {
      p_id: state.editingId,
      p_nik: mval('e-nik') || null,
      p_nama: ui.rapiNama(mval('e-nama')),
      p_no_hp: mval('e-nohp') || null,
      p_tanggal_lahir: mval('e-tanggal'),
      p_status_perkawinan: mradio('e-status'),
      p_berat_badan: numOrNull(mval('e-berat')),
      p_tinggi_badan: numOrNull(mval('e-tinggi')),
      p_lingkar_perut: numOrNull(mval('e-lingkar')),
      p_tensi_sistolik: numOrNull(mval('e-sistolik')),
      p_tensi_diastolik: numOrNull(mval('e-diastolik')),
      p_gula_darah_sewaktu: numOrNull(mval('e-gula')),
      p_mata: mradio('e-mata'),
      p_telinga: mradio('e-telinga'),
      p_gigi: mradio('e-gigi'),
      p_aktivitas_fisik: mradio('e-aktivitas'),
      p_merokok: merokok === '' ? null : merokok,
      p_kolesterol: numOrNull(mval('e-kolesterol')),
      p_asam_urat: numOrNull(mval('e-asamurat'))
    };

    ui.setButtonLoading(btn, true, 'Menyimpan...');

    var res;
    try {
      res = await db.rpc('update_pemeriksaan_ckg_admin', payload);
    } catch (err) {
      res = { error: err };
    }

    ui.setButtonLoading(btn, false);

    if (res.error) {
      if (res.error.hint === 'NIK_SUDAH_TERDAFTAR' || res.error.code === '23505') {
        msetError('e-nik', 'NIK ini sudah pernah terdaftar di kegiatan mana pun.');
      }
      var pesanSimpan =
        res.error.code === 'PGRST202' || /no matches were found/i.test(res.error.message || '')
          ? 'Database belum diperbarui. Jalankan ulang supabase/migrations/0001_init.sql di Supabase SQL Editor.'
          : res.error.hint === 'NIK_SUDAH_TERDAFTAR'
            ? 'NIK tersebut sudah pernah terdaftar. Setiap NIK hanya boleh tercatat satu kali.'
            : 'Gagal menyimpan perubahan: ' + res.error.message;
      ui.toast(pesanSimpan, 'error', 6000);
      return;
    }

    els.modal.close();
    ui.toast('Perubahan data ' + payload.p_nama + ' berhasil disimpan.', 'success');
    await loadLaporan(true);
  }

  /* ---------------------------------------------------------------------------
     Ekspor
     --------------------------------------------------------------------------- */
  function exportFilename(ext) {
    return 'laporan-ckg-bulusan_' + ui.todayISO() + '.' + ext;
  }

  function dataset() {
    var rows = applyFilters();
    if (!rows.length) {
      ui.toast('Tidak ada data pada filter saat ini untuk diekspor.', 'error');
      return null;
    }

    var body = rows.map(function (r) {
      return [
        ui.formatTanggalShort(r.tanggal_pelaksanaan),
        r.nama_tempat || '',
        String(r.nik || ''),
        r.nama || '',
        r.no_hp || '',
        ui.formatTanggalShort(r.tanggal_lahir),
        r.usia === null || r.usia === undefined ? '' : r.usia,
        r.status_perkawinan || '',
        Number(r.berat_badan),
        Number(r.tinggi_badan),
        Number(r.imt),
        Number(r.lingkar_perut),
        String(r.tensi_sistolik) + '/' + String(r.tensi_diastolik),
        Number(r.gula_darah_sewaktu),
        r.kolesterol === null || r.kolesterol === undefined ? '' : Number(r.kolesterol),
        r.asam_urat === null || r.asam_urat === undefined ? '' : Number(r.asam_urat),
        labelFrom(ui.LABELS.merokok, r.merokok),
        labelFrom(ui.LABELS.mata, r.mata),
        labelFrom(ui.LABELS.telinga, r.telinga),
        labelFrom(ui.LABELS.gigi, r.gigi),
        labelFrom(ui.LABELS.aktivitas_fisik, r.aktivitas_fisik)
      ];
    });

    return { rows: body, count: rows.length };
  }

  function exportExcel() {
    if (typeof window.XLSX === 'undefined') {
      ui.toast('Library Excel gagal dimuat. Periksa koneksi lalu muat ulang halaman.', 'error');
      return;
    }

    var data = dataset();
    if (!data) return;

    var aoa = [HEADERS].concat(data.rows);
    var ws = window.XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = COL_WIDTHS.map(function (w) { return { wch: w }; });

    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Laporan CKG');
    window.XLSX.writeFile(wb, exportFilename('xlsx'));

    ui.toast('Excel berisi ' + data.count + ' data berhasil diunduh.', 'success');
  }

  function exportCsv() {
    var data = dataset();
    if (!data) return;

    // NIK dijaga sebagai teks agar Excel tidak mengubahnya menjadi notasi ilmiah.
    var rows = data.rows.map(function (row) {
      var copy = row.slice();
      copy[2] = '="' + copy[2] + '"';
      return copy;
    });

    var csv = ui.toCSV([HEADERS].concat(rows));
    ui.downloadBlob(exportFilename('csv'), '\uFEFF' + csv, 'text/csv;charset=utf-8');

    ui.toast('CSV berisi ' + data.count + ' data berhasil diunduh.', 'success');
  }

  /* ---------------------------------------------------------------------------
     Event
     --------------------------------------------------------------------------- */
  function bindEvents() {
    els.tabData.addEventListener('click', function () { setTab('data', true); });
    els.tabJadwal.addEventListener('click', function () { setTab('jadwal', true); });

    els.btnLogout.addEventListener('click', async function () {
      var setuju = await ui.confirm({
        title: 'Keluar dari dashboard?',
        message: 'Anda perlu memasukkan email dan password lagi untuk mengelola data.',
        confirmLabel: 'Keluar',
        cancelLabel: 'Tetap di sini'
      });
      if (setuju) CKG.signOut();
    });

    els.btnRefresh.addEventListener('click', refreshAll);

    var rerender = function () {
      readFilters();
      state.page = 1;
      renderAll();
    };

    els.filterKegiatan.addEventListener('change', rerender);
    els.filterDari.addEventListener('change', rerender);
    els.filterSampai.addEventListener('change', rerender);
    els.filterCari.addEventListener('input', ui.debounce(rerender, 180));

    els.pagePrev.addEventListener('click', function () {
      if (state.page > 1) {
        state.page -= 1;
        renderAll();
      }
    });

    els.pageNext.addEventListener('click', function () {
      if (state.page < pageCount(applyFilters().length)) {
        state.page += 1;
        renderAll();
      }
    });

    els.pageSize.addEventListener('change', function () {
      var size = Number(els.pageSize.value);
      state.pageSize = isFinite(size) && size > 0 ? size : 25;
      state.page = 1;
      renderAll();
    });

    els.btnResetFilter.addEventListener('click', function () {
      els.filterKegiatan.value = '';
      els.filterDari.value = '';
      els.filterSampai.value = '';
      els.filterCari.value = '';
      rerender();
    });

    els.btnExcel.addEventListener('click', exportExcel);
    els.btnCsv.addEventListener('click', exportCsv);

    els.tbody.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-act]');
      if (!btn) return;

      var tr = btn.closest('tr');
      if (!tr) return;

      var row = findRow(tr.getAttribute('data-id'));
      if (!row) return;

      var act = btn.getAttribute('data-act');
      if (act === 'toggle-nik') toggleNik(btn);
      if (act === 'edit') openEdit(row);
      if (act === 'delete') hapusData(row);
    });

    els.modal.addEventListener('click', function (event) {
      if (event.target === els.modal) {
        els.modal.close();
        return;
      }
      var btn = event.target.closest('[data-act]');
      if (!btn) return;

      var act = btn.getAttribute('data-act');
      if (act === 'close' || act === 'cancel') els.modal.close();
      if (act === 'save') saveEdit();
      if (act === 'delete') {
        var row = findRow(state.editingId);
        if (row) {
          els.modal.close();
          hapusData(row);
        }
      }
    });

    window.addEventListener('ckg:jadwal-loaded', function (event) {
      populateFilterKegiatan(event.detail && event.detail.items ? event.detail.items : []);
    });

    window.addEventListener('ckg:jadwal-changed', function () {
      loadLaporan(true);
    });
  }

  /* ---------------------------------------------------------------------------
     Mulai
     --------------------------------------------------------------------------- */
  (async function init() {
    var session = await CKG.authReady;
    if (!session) return;

    if (els.userEmail) els.userEmail.textContent = session.user && session.user.email ? session.user.email : 'Admin';

    bindEvents();

    var hash = (window.location.hash || '').replace('#', '');
    setTab(hash === 'jadwal' ? 'jadwal' : 'data', false);

    await refreshAll();
  })();
})();
