/* =============================================================================
   Utilitas UI bersama: ikon, toast, dialog konfirmasi, format angka & tanggal,
   validasi kecil, dan ekspor CSV.
   ============================================================================= */
(function () {
  'use strict';

  var CKG = (window.CKG = window.CKG || {});

  /* ---------------------------------------------------------------------------
     Ikon (satu set, gaya Lucide, stroke-width 1.75)
     --------------------------------------------------------------------------- */
  var ICONS = {
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
    'log-out': '<path d="m16 17 5-5-5-5"/><path d="M21 12H9"/><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    'calendar-days': '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/>',
    'map-pin': '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    'alert-triangle': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'check-circle': '<path d="M21.801 10A10 10 0 1 1 17 3.335"/><path d="m9 11 3 3L22 4"/>',
    'x-circle': '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    activity: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
    'heart-pulse': '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>',
    clipboard: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    'file-spreadsheet': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    'inbox-empty': '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>'
  };

  function icon(name, size) {
    var path = ICONS[name];
    if (!path) return '';
    var s = size || 18;
    return (
      '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" ' +
      'stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      path +
      '</svg>'
    );
  }

  /* ---------------------------------------------------------------------------
     Label tampilan
     --------------------------------------------------------------------------- */
  var LABELS = {
    gigi: { Normal: 'Normal', Karies: 'Ada Gangguan / Karies' },
    aktivitas_fisik: {
      Cukup: 'Cukup (>= 150 menit/minggu)',
      Kurang: 'Kurang (< 150 menit/minggu)'
    },
    mata: { Normal: 'Normal', 'Ada Gangguan': 'Ada Gangguan' },
    telinga: { Normal: 'Normal', 'Ada Gangguan': 'Ada Gangguan' },
    merokok: { Ya: 'Ya', Tidak: 'Tidak' }
  };

  /* ---------------------------------------------------------------------------
     Escape
     --------------------------------------------------------------------------- */
  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ---------------------------------------------------------------------------
     Tanggal & angka
     --------------------------------------------------------------------------- */
  var BULAN = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  function parseDateLocal(value) {
    if (!value) return null;
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
    var m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }

  function formatTanggal(value) {
    var d = parseDateLocal(value);
    if (!d) return '—';
    return d.getDate() + ' ' + BULAN[d.getMonth()] + ' ' + d.getFullYear();
  }

  function formatTanggalShort(value) {
    var d = parseDateLocal(value);
    if (!d) return '—';
    var dd = String(d.getDate()).padStart(2, '0');
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    return dd + '/' + mm + '/' + d.getFullYear();
  }

  function formatDateTime(value) {
    if (!value) return '—';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    var jam = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    return d.getDate() + ' ' + BULAN[d.getMonth()] + ' ' + d.getFullYear() + ' · ' + jam;
  }

  function toISODate(d) {
    var x = d || new Date();
    return (
      x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0')
    );
  }

  function todayISO() {
    return toISODate(new Date());
  }

  function hitungUsia(value) {
    var lahir = parseDateLocal(value);
    if (!lahir) return null;
    var now = new Date();
    var usia = now.getFullYear() - lahir.getFullYear();
    var selisihBulan = now.getMonth() - lahir.getMonth();
    if (selisihBulan < 0 || (selisihBulan === 0 && now.getDate() < lahir.getDate())) usia--;
    return usia;
  }

  function hitungIMT(berat, tinggiCm) {
    var b = Number(berat);
    var t = Number(tinggiCm);
    if (!isFinite(b) || !isFinite(t) || b <= 0 || t <= 0) return null;
    var meter = t / 100;
    var imt = b / (meter * meter);
    if (!isFinite(imt)) return null;
    return Math.round(imt * 10) / 10;
  }

  function kategoriIMT(imt) {
    if (imt === null || imt === undefined || !isFinite(imt)) return { label: '—', tone: 'neutral' };
    if (imt < 18.5) return { label: 'Kurus', tone: 'warning' };
    if (imt < 25) return { label: 'Normal', tone: 'normal' };
    if (imt < 30) return { label: 'Gemuk', tone: 'warning' };
    return { label: 'Obesitas', tone: 'danger' };
  }

  function angka(value, desimal) {
    var n = Number(value);
    if (!isFinite(n)) return '—';
    var d = desimal === undefined ? 0 : desimal;
    return n.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: d });
  }

  function nikMask(nik) {
    var s = String(nik || '').replace(/\D/g, '');
    if (s.length !== 16) return s || '—';
    return s.slice(0, 6) + '••••••••' + s.slice(14);
  }

  function rapiNama(value) {
    return String(value || '')
      .trim()
      .replace(/\s+/g, ' ')
      .split(' ')
      .map(function (kata) {
        if (!kata) return kata;
        return kata.charAt(0).toUpperCase() + kata.slice(1).toLowerCase();
      })
      .join(' ');
  }

  /* ---------------------------------------------------------------------------
     Toast
     --------------------------------------------------------------------------- */
  function toastHost() {
    var host = document.getElementById('toastHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'toastHost';
      host.className = 'toast-host';
      host.setAttribute('role', 'status');
      host.setAttribute('aria-live', 'polite');
      document.body.appendChild(host);
    }
    return host;
  }

  function toast(message, type, duration) {
    var kind = type || 'info';
    var iconName = kind === 'success' ? 'check-circle' : kind === 'error' ? 'x-circle' : 'info';

    var el = document.createElement('div');
    el.className = 'toast toast--' + kind;
    el.innerHTML =
      '<span class="toast__icon">' + icon(iconName, 18) + '</span>' +
      '<span class="toast__msg"></span>' +
      '<button type="button" class="toast__close" aria-label="Tutup notifikasi">' + icon('x', 14) + '</button>';

    el.querySelector('.toast__msg').textContent = message;

    var host = toastHost();
    host.appendChild(el);

    var timer = null;
    function close() {
      if (!el.isConnected || el.classList.contains('is-leaving')) return;
      el.classList.add('is-leaving');
      if (timer) clearTimeout(timer);
      setTimeout(function () {
        el.remove();
      }, 180);
    }

    el.querySelector('.toast__close').addEventListener('click', close);
    timer = setTimeout(close, duration || (CKG.config && CKG.config.TOAST_DURATION) || 4000);

    return close;
  }

  /* ---------------------------------------------------------------------------
     Dialog konfirmasi
     --------------------------------------------------------------------------- */
  function confirmDialog(opts) {
    var o = opts || {};
    return new Promise(function (resolve) {
      if (typeof document.createElement('dialog').showModal !== 'function') {
        resolve(window.confirm(o.message || 'Lanjutkan?'));
        return;
      }

      var dlg = document.createElement('dialog');
      dlg.className = 'modal';
      dlg.style.maxWidth = '440px';
      dlg.innerHTML =
        '<div class="modal__head"><h3></h3></div>' +
        '<div class="modal__body"><p class="text-body"></p></div>' +
        '<div class="modal__foot">' +
        '<button type="button" class="btn btn--secondary" data-act="cancel"></button>' +
        '<button type="button" class="btn" data-act="ok"></button>' +
        '</div>';

      dlg.querySelector('h3').textContent = o.title || 'Konfirmasi';
      dlg.querySelector('.text-body').textContent = o.message || '';
      dlg.querySelector('[data-act="cancel"]').textContent = o.cancelLabel || 'Batal';

      var okBtn = dlg.querySelector('[data-act="ok"]');
      okBtn.textContent = o.confirmLabel || 'Lanjutkan';
      okBtn.classList.add(o.danger ? 'btn--danger' : 'btn--primary');
      if (o.danger) okBtn.style.borderColor = 'var(--status-danger-text)';

      var settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        resolve(value);
        if (dlg.open) dlg.close();
        setTimeout(function () {
          dlg.remove();
        }, 0);
      }

      dlg.querySelector('[data-act="cancel"]').addEventListener('click', function () {
        finish(false);
      });
      okBtn.addEventListener('click', function () {
        finish(true);
      });
      dlg.addEventListener('cancel', function (e) {
        e.preventDefault();
        finish(false);
      });
      dlg.addEventListener('click', function (e) {
        if (e.target === dlg) finish(false);
      });

      document.body.appendChild(dlg);
      dlg.showModal();
      okBtn.focus();
    });
  }

  /* ---------------------------------------------------------------------------
     Berkas
     --------------------------------------------------------------------------- */
  function downloadBlob(filename, content, mime) {
    var blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function csvCell(value) {
    if (value === null || value === undefined) return '';
    var s = String(value);
    if (/[";\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCSV(rows) {
    return rows
      .map(function (row) {
        return row.map(csvCell).join(';');
      })
      .join('\r\n');
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) {
      /* lanjut ke fallback */
    }

    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (err) {
      return false;
    }
  }

  /* ---------------------------------------------------------------------------
     Form helpers
     --------------------------------------------------------------------------- */
  function setFieldError(fieldEl, message) {
    if (!fieldEl) return;
    var errEl = fieldEl.querySelector('.field__error');
    if (message) {
      fieldEl.classList.add('is-invalid');
      if (errEl) errEl.textContent = message;
    } else {
      fieldEl.classList.remove('is-invalid');
      if (errEl) errEl.textContent = '';
    }
  }

  function clearErrors(formEl) {
    if (!formEl) return;
    formEl.querySelectorAll('.field.is-invalid').forEach(function (f) {
      f.classList.remove('is-invalid');
    });
    formEl.querySelectorAll('.field__error').forEach(function (e) {
      e.textContent = '';
    });
  }

  function focusFirstInvalid(formEl) {
    var invalid = formEl && formEl.querySelector('.field.is-invalid');
    if (!invalid) return;
    var target = invalid.querySelector('input:not([type="radio"]), select, textarea') || invalid.querySelector('input');
    if (target) {
      target.focus({ preventScroll: true });
      var rect = invalid.getBoundingClientRect();
      var y = window.scrollY + rect.top - 90;
      window.scrollTo({ top: y < 0 ? 0 : y, behavior: 'smooth' });
    }
  }

  function setButtonLoading(btn, loading, loadingLabel) {
    if (!btn) return;
    if (loading) {
      if (!btn.dataset.originalHtml) btn.dataset.originalHtml = btn.innerHTML;
      btn.disabled = true;
      btn.classList.add('is-loading');
      btn.innerHTML = '<span class="spinner"></span><span></span>';
      btn.lastElementChild.textContent = loadingLabel || 'Memproses...';
    } else {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      if (btn.dataset.originalHtml) {
        btn.innerHTML = btn.dataset.originalHtml;
        delete btn.dataset.originalHtml;
      }
    }
  }

  function debounce(fn, wait) {
    var t = null;
    return function () {
      var args = arguments;
      var ctx = this;
      clearTimeout(t);
      t = setTimeout(function () {
        fn.apply(ctx, args);
      }, wait);
    };
  }

  /* ---------------------------------------------------------------------------
     Ekspor
     --------------------------------------------------------------------------- */
  CKG.ui = {
    icon: icon,
    ICONS: ICONS,
    LABELS: LABELS,
    escapeHtml: escapeHtml,
    parseDateLocal: parseDateLocal,
    formatTanggal: formatTanggal,
    formatTanggalShort: formatTanggalShort,
    formatDateTime: formatDateTime,
    todayISO: todayISO,
    toISODate: toISODate,
    hitungUsia: hitungUsia,
    hitungIMT: hitungIMT,
    kategoriIMT: kategoriIMT,
    angka: angka,
    nikMask: nikMask,
    rapiNama: rapiNama,
    toast: toast,
    confirm: confirmDialog,
    downloadBlob: downloadBlob,
    toCSV: toCSV,
    copyText: copyText,
    setFieldError: setFieldError,
    clearErrors: clearErrors,
    focusFirstInvalid: focusFirstInvalid,
    setButtonLoading: setButtonLoading,
    debounce: debounce
  };
})();
