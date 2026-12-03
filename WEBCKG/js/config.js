/* =============================================================================
   Konfigurasi Supabase
   -----------------------------------------------------------------------------
   Kunci di bawah adalah *publishable key* (setara anon key). Kunci ini memang
   dirancang untuk berada di sisi klien: seluruh proteksi data dilakukan oleh
   Row Level Security + fungsi RPC di database, bukan oleh kunci ini.
   Jangan pernah menaruh service_role key atau kunci Vault di file ini.
   ============================================================================= */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://vezunusnepdwbxijxgdz.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_WNXwbzouR30OLMa_u6CFOg_qKq7VVRu';

  var root = (window.CKG = window.CKG || {});

  root.config = {
    SUPABASE_URL: SUPABASE_URL,
    SUPABASE_KEY: SUPABASE_KEY,
    APP_NAME: 'Cek Kesehatan Gratis Bulusan',
    TOAST_DURATION: 4000
  };

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    console.error('[CKG] Library supabase-js tidak termuat. Periksa js/lib/supabase.js.');
    return;
  }

  root.db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false
    },
    global: {
      headers: { 'x-application-name': 'ckg-bulusan' }
    }
  });
})();
