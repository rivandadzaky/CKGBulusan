-- =============================================================================
--  Sistem Pencatatan & Monitoring Cek Kesehatan Gratis Bulusan
--  Migration 0001 — Skema, Vault, RLS, dan RPC
-- -----------------------------------------------------------------------------
--  Skrip ini idempoten: aman dijalankan ulang.
--  Jalankan sebagai role `postgres` (Supabase SQL Editor / Management API).
--
--  Keamanan:
--   * NIK disimpan sebagai ciphertext (pgcrypto, AES-256) dengan kunci di Vault.
--   * Tabel pemeriksaan_ckg TIDAK dapat diakses langsung oleh anon/authenticated.
--     Seluruh baca/tulis melewati RPC SECURITY DEFINER yang memvalidasi sesi.
--   * nik_hash (SHA-256) hanya dipakai untuk cek duplikasi & pencarian presisi.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Ekstensi
-- -----------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists supabase_vault cascade;

-- Pastikan fungsi pgcrypto dapat dipanggil tanpa kualifikasi skema.
set local search_path = public, extensions, pg_temp;

-- -----------------------------------------------------------------------------
-- 1. Tabel master: tempat & jadwal pelaksanaan
-- -----------------------------------------------------------------------------
create table if not exists public.jadwal_kegiatan (
    id                 uuid primary key default gen_random_uuid(),
    nama_tempat        text        not null,
    tanggal_pelaksanaan date       not null,
    keterangan         text,
    is_aktif           boolean     not null default true,
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now(),
    constraint jadwal_nama_tempat_panjang check (char_length(btrim(nama_tempat)) between 3 and 160)
);

create index if not exists idx_jadwal_tanggal
    on public.jadwal_kegiatan (tanggal_pelaksanaan desc);

-- -----------------------------------------------------------------------------
-- 2. Tabel hasil pemeriksaan
-- -----------------------------------------------------------------------------
create table if not exists public.pemeriksaan_ckg (
    id                  uuid primary key default gen_random_uuid(),
    created_at          timestamptz  not null default now(),
    updated_at          timestamptz  not null default now(),
    kegiatan_id         uuid         not null references public.jadwal_kegiatan (id) on delete restrict,
    nik_encrypted       bytea        not null,
    nik_hash            text         not null,
    nama                text         not null,
    no_hp               text,
    tanggal_lahir       date         not null,
    status_perkawinan   text         not null,
    berat_badan         numeric(5,2) not null,
    tinggi_badan        numeric(5,2) not null,
    lingkar_perut       numeric(5,2) not null,
    tensi_sistolik      integer      not null,
    tensi_diastolik     integer      not null,
    gula_darah_sewaktu  integer      not null,
    mata                text         not null,
    telinga             text         not null,
    gigi                text         not null,
    aktivitas_fisik     text         not null,
    merokok             text,
    kolesterol          integer,
    asam_urat           numeric(4,2),
    constraint ckg_status_perkawinan_valid
        check (status_perkawinan in ('Lajang', 'Nikah', 'Cerai Mati', 'Cerai Hidup')),
    constraint ckg_mata_valid        check (mata in ('Normal', 'Ada Gangguan')),
    constraint ckg_telinga_valid     check (telinga in ('Normal', 'Ada Gangguan')),
    constraint ckg_gigi_valid        check (gigi in ('Normal', 'Karies')),
    constraint ckg_aktivitas_valid   check (aktivitas_fisik in ('Cukup', 'Kurang')),
    constraint ckg_merokok_valid     check (merokok is null or merokok in ('Ya', 'Tidak')),
    constraint ckg_nama_panjang      check (char_length(btrim(nama)) between 3 and 120),
    constraint ckg_berat_valid       check (berat_badan > 0 and berat_badan <= 500),
    constraint ckg_tinggi_valid      check (tinggi_badan >= 30 and tinggi_badan <= 300),
    constraint ckg_lingkar_valid     check (lingkar_perut >= 20 and lingkar_perut <= 300),
    constraint ckg_sistolik_valid    check (tensi_sistolik between 60 and 300),
    constraint ckg_diastolik_valid   check (tensi_diastolik between 30 and 200),
    constraint ckg_tensi_urut        check (tensi_sistolik > tensi_diastolik),
    constraint ckg_gula_valid        check (gula_darah_sewaktu between 20 and 900),
    constraint ckg_kolesterol_valid  check (kolesterol is null or kolesterol between 20 and 900),
    constraint ckg_asam_urat_valid   check (asam_urat is null or (asam_urat > 0 and asam_urat <= 30)),
    constraint ckg_tanggal_lahir_valid check (tanggal_lahir > date '1900-01-01')
);

create index if not exists idx_ckg_kegiatan  on public.pemeriksaan_ckg (kegiatan_id);
create index if not exists idx_ckg_created   on public.pemeriksaan_ckg (created_at desc);
create index if not exists idx_ckg_nama      on public.pemeriksaan_ckg (lower(nama));
create index if not exists idx_ckg_hash      on public.pemeriksaan_ckg (nik_hash);

-- -----------------------------------------------------------------------------
-- 2b. Penyesuaian untuk database yang sudah berjalan
--     * kolom no_hp (opsional)
--     * NIK unik GLOBAL: satu NIK hanya boleh tercatat sekali di semua kegiatan
-- -----------------------------------------------------------------------------
alter table public.pemeriksaan_ckg add column if not exists no_hp text;

-- Hapus aturan lama yang hanya unik per kegiatan.
alter table public.pemeriksaan_ckg
    drop constraint if exists unique_nik_per_kegiatan;
drop index if exists public.unique_nik_per_kegiatan;

-- Amankan data lama yang mungkin sudah duplikat: baris duplikat (selain yang
-- paling baru per NIK) disalin ke tabel arsip, lalu dihapus dari tabel utama.
-- Dengan begitu pemasangan indeks unik tidak menghilangkan data secara diam-diam.
create table if not exists public.pemeriksaan_ckg_arsip_duplikat
    (like public.pemeriksaan_ckg including defaults);

alter table public.pemeriksaan_ckg_arsip_duplikat enable row level security;
revoke all on public.pemeriksaan_ckg_arsip_duplikat from anon, authenticated;

insert into public.pemeriksaan_ckg_arsip_duplikat
select p.*
from public.pemeriksaan_ckg p
join (
    select id,
           row_number() over (partition by nik_hash order by created_at desc, id desc) as rn
    from public.pemeriksaan_ckg
) d on d.id = p.id
where d.rn > 1;

delete from public.pemeriksaan_ckg p
using (
    select id,
           row_number() over (partition by nik_hash order by created_at desc, id desc) as rn
    from public.pemeriksaan_ckg
) d
where p.id = d.id and d.rn > 1;

create unique index if not exists ux_ckg_nik_global
    on public.pemeriksaan_ckg (nik_hash);

-- Format No. HP opsional: hanya angka dan simbol + - ( ) serta spasi.
alter table public.pemeriksaan_ckg drop constraint if exists ckg_no_hp_valid;
alter table public.pemeriksaan_ckg
    add constraint ckg_no_hp_valid
    check (no_hp is null or (char_length(no_hp) between 7 and 20 and no_hp ~ '^[0-9+() -]+$'));

-- -----------------------------------------------------------------------------
-- 3. Kunci enkripsi di Supabase Vault (dibuat sekali, tidak pernah ke frontend)
-- -----------------------------------------------------------------------------
do $$
declare
    v_existing uuid;
begin
    select id into v_existing
      from vault.secrets
     where name = 'nik_encryption_key'
     limit 1;

    if v_existing is null then
        perform vault.create_secret(
            encode(gen_random_bytes(32), 'hex'),
            'nik_encryption_key',
            'Kunci enkripsi dua arah (pgcrypto) untuk kolom NIK peserta CKG Bulusan'
        );
    end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 4. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.jadwal_kegiatan  enable row level security;
alter table public.pemeriksaan_ckg enable row level security;

-- Jadwal: publik hanya melihat kegiatan yang aktif.
drop policy if exists "jadwal_baca_publik_aktif" on public.jadwal_kegiatan;
create policy "jadwal_baca_publik_aktif"
    on public.jadwal_kegiatan
    for select
    to anon
    using (is_aktif = true);

-- Jadwal: admin terautentikasi bebas mengelola.
drop policy if exists "jadwal_kelola_admin" on public.jadwal_kegiatan;
create policy "jadwal_kelola_admin"
    on public.jadwal_kegiatan
    for all
    to authenticated
    using (true)
    with check (true);

-- Hasil pemeriksaan: TIDAK ADA policy -> akses langsung ditolak untuk semua
-- kecuali role pemilik tabel. Semua akses lewat RPC di bawah.
drop policy if exists "ckg_deny_all" on public.pemeriksaan_ckg;

revoke all on public.pemeriksaan_ckg from anon, authenticated;

grant usage on schema public to anon, authenticated;
grant select on public.jadwal_kegiatan to anon;
grant select, insert, update, delete on public.jadwal_kegiatan to authenticated;

-- -----------------------------------------------------------------------------
-- 5. RPC publik: simpan hasil pemeriksaan (NIK dienkripsi di server)
-- -----------------------------------------------------------------------------
-- Hapus signature lama agar tidak ada overload tanpa p_no_hp.
drop function if exists public.submit_pemeriksaan_ckg(
    uuid, text, text, date, text, numeric, numeric, numeric,
    integer, integer, integer, text, text, text, text, text, integer, numeric
);

create or replace function public.submit_pemeriksaan_ckg(
    p_kegiatan_id       uuid,
    p_nik               text,
    p_nama              text,
    p_tanggal_lahir     date,
    p_status_perkawinan text,
    p_berat_badan       numeric,
    p_tinggi_badan      numeric,
    p_lingkar_perut     numeric,
    p_tensi_sistolik    integer,
    p_tensi_diastolik   integer,
    p_gula_darah_sewaktu integer,
    p_mata              text,
    p_telinga           text,
    p_gigi              text,
    p_aktivitas_fisik   text,
    p_merokok           text default null,
    p_kolesterol        integer default null,
    p_asam_urat         numeric default null,
    p_no_hp             text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_secret   text;
    v_nik      text;
    v_nama     text;
    v_no_hp    text;
    v_hash     text;
    v_id       uuid;
    v_kegiatan public.jadwal_kegiatan;
begin
    v_nik  := btrim(coalesce(p_nik, ''));
    v_nama := btrim(regexp_replace(coalesce(p_nama, ''), '\s+', ' ', 'g'));
    v_no_hp := nullif(btrim(coalesce(p_no_hp, '')), '');

    if v_nik !~ '^[0-9]{16}$' then
        raise exception 'NIK harus terdiri dari tepat 16 digit angka.'
            using errcode = '22023', hint = 'NIK_FORMAT';
    end if;

    if char_length(v_nama) < 3 then
        raise exception 'Nama lengkap minimal 3 karakter.'
            using errcode = '22023', hint = 'NAMA_PENDEK';
    end if;

    if v_no_hp is not null and v_no_hp !~ '^[0-9+() -]{7,20}$' then
        raise exception 'Nomor HP tidak valid. Gunakan 7–20 karakter angka atau simbol + - ( ).'
            using errcode = '22023', hint = 'NO_HP_FORMAT';
    end if;

    if p_tanggal_lahir is null or p_tanggal_lahir >= current_date then
        raise exception 'Tanggal lahir tidak valid.'
            using errcode = '22023', hint = 'TANGGAL_LAHIR';
    end if;

    if p_status_perkawinan not in ('Lajang', 'Nikah', 'Cerai Mati', 'Cerai Hidup') then
        raise exception 'Status perkawinan tidak valid.'
            using errcode = '22023', hint = 'STATUS_PERKAWINAN';
    end if;

    select * into v_kegiatan from public.jadwal_kegiatan where id = p_kegiatan_id;
    if not found then
        raise exception 'Kegiatan tidak ditemukan.'
            using errcode = 'P0002', hint = 'KEGIATAN_TIDAK_DITEMUKAN';
    end if;
    if not v_kegiatan.is_aktif then
        raise exception 'Kegiatan ini sudah ditutup.'
            using errcode = 'P0002', hint = 'KEGIATAN_TIDAK_AKTIF';
    end if;

    select decrypted_secret into v_secret
      from vault.decrypted_secrets
     where name = 'nik_encryption_key'
     limit 1;

    if v_secret is null then
        raise exception 'Kunci enkripsi belum tersedia pada server.'
            using errcode = 'P0001', hint = 'KUNCI_TIDAK_ADA';
    end if;

    v_hash := encode(digest(v_nik, 'sha256'), 'hex');

    begin
        insert into public.pemeriksaan_ckg (
            kegiatan_id, nik_encrypted, nik_hash, nama, no_hp, tanggal_lahir,
            status_perkawinan, berat_badan, tinggi_badan, lingkar_perut,
            tensi_sistolik, tensi_diastolik, gula_darah_sewaktu,
            mata, telinga, gigi, aktivitas_fisik,
            merokok, kolesterol, asam_urat
        ) values (
            p_kegiatan_id,
            pgp_sym_encrypt(v_nik, v_secret, 'cipher-algo=aes256'),
            v_hash,
            v_nama,
            v_no_hp,
            p_tanggal_lahir,
            p_status_perkawinan,
            p_berat_badan,
            p_tinggi_badan,
            p_lingkar_perut,
            p_tensi_sistolik,
            p_tensi_diastolik,
            p_gula_darah_sewaktu,
            p_mata,
            p_telinga,
            p_gigi,
            p_aktivitas_fisik,
            nullif(btrim(coalesce(p_merokok, '')), ''),
            p_kolesterol,
            p_asam_urat
        )
        returning id into v_id;
    exception
        when unique_violation then
            raise exception 'NIK sudah pernah terdaftar. Setiap NIK hanya boleh tercatat satu kali di seluruh kegiatan.'
                using errcode = '23505', hint = 'NIK_SUDAH_TERDAFTAR';
        when check_violation then
            raise exception 'Sebagian data tidak lolos validasi. Periksa kembali angka yang diisi.'
                using errcode = '23514', hint = 'VALIDASI_GAGAL';
    end;

    return jsonb_build_object(
        'id', v_id,
        'nama', v_nama,
        'tempat', v_kegiatan.nama_tempat,
        'tanggal', v_kegiatan.tanggal_pelaksanaan
    );
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. RPC admin: baca laporan dengan NIK didekripsi
-- -----------------------------------------------------------------------------
-- Return type berubah (tambah no_hp), jadi fungsi lama harus dihapus dulu.
drop function if exists public.get_laporan_ckg_admin(uuid, date, date, text, integer);

create or replace function public.get_laporan_ckg_admin(
    p_kegiatan_id uuid    default null,
    p_dari        date    default null,
    p_sampai      date    default null,
    p_search      text    default null,
    p_limit       integer default 2000
)
returns table (
    id                 uuid,
    created_at         timestamptz,
    kegiatan_id        uuid,
    nama_tempat        text,
    tanggal_pelaksanaan date,
    nik                text,
    nama               text,
    no_hp              text,
    tanggal_lahir      date,
    usia               integer,
    status_perkawinan  text,
    berat_badan        numeric,
    tinggi_badan       numeric,
    lingkar_perut      numeric,
    imt                numeric,
    tensi_sistolik     integer,
    tensi_diastolik    integer,
    gula_darah_sewaktu integer,
    mata               text,
    telinga            text,
    gigi               text,
    aktivitas_fisik    text,
    merokok            text,
    kolesterol         integer,
    asam_urat          numeric
)
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_secret text;
    v_search text := nullif(btrim(coalesce(p_search, '')), '');
begin
    if auth.uid() is null then
        raise exception 'Akses ditolak. Sesi admin tidak valid.'
            using errcode = '42501', hint = 'AKSES_DITOLAK';
    end if;

    select decrypted_secret into v_secret
      from vault.decrypted_secrets
     where name = 'nik_encryption_key'
     limit 1;

    if v_secret is null then
        raise exception 'Kunci enkripsi belum tersedia pada server.'
            using errcode = 'P0001', hint = 'KUNCI_TIDAK_ADA';
    end if;

    return query
    select
        p.id,
        p.created_at,
        p.kegiatan_id,
        k.nama_tempat,
        k.tanggal_pelaksanaan,
        pgp_sym_decrypt(p.nik_encrypted, v_secret) as nik,
        p.nama,
        p.no_hp,
        p.tanggal_lahir,
        date_part('year', age(current_date, p.tanggal_lahir))::integer as usia,
        p.status_perkawinan,
        p.berat_badan,
        p.tinggi_badan,
        p.lingkar_perut,
        round(p.berat_badan / nullif((p.tinggi_badan / 100.0) ^ 2, 0), 1) as imt,
        p.tensi_sistolik,
        p.tensi_diastolik,
        p.gula_darah_sewaktu,
        p.mata,
        p.telinga,
        p.gigi,
        p.aktivitas_fisik,
        p.merokok,
        p.kolesterol,
        p.asam_urat
    from public.pemeriksaan_ckg p
    join public.jadwal_kegiatan k on k.id = p.kegiatan_id
    where (p_kegiatan_id is null or p.kegiatan_id = p_kegiatan_id)
      and (p_dari is null or k.tanggal_pelaksanaan >= p_dari)
      and (p_sampai is null or k.tanggal_pelaksanaan <= p_sampai)
      and (
            v_search is null
            or p.nama ilike '%' || v_search || '%'
            or (
                v_search ~ '^[0-9]{16}$'
                and p.nik_hash = encode(digest(v_search, 'sha256'), 'hex')
            )
          )
    order by p.created_at desc
    limit greatest(1, least(coalesce(p_limit, 2000), 5000));
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. RPC admin: koreksi data
-- -----------------------------------------------------------------------------
-- Hapus signature lama agar tidak ada overload tanpa p_no_hp.
drop function if exists public.update_pemeriksaan_ckg_admin(
    uuid, text, text, date, text, numeric, numeric, numeric,
    integer, integer, integer, text, text, text, text, text, integer, numeric
);

create or replace function public.update_pemeriksaan_ckg_admin(
    p_id                uuid,
    p_nik               text,
    p_nama              text,
    p_tanggal_lahir     date,
    p_status_perkawinan text,
    p_berat_badan       numeric,
    p_tinggi_badan      numeric,
    p_lingkar_perut     numeric,
    p_tensi_sistolik    integer,
    p_tensi_diastolik   integer,
    p_gula_darah_sewaktu integer,
    p_mata              text,
    p_telinga           text,
    p_gigi              text,
    p_aktivitas_fisik   text,
    p_merokok           text default null,
    p_kolesterol        integer default null,
    p_asam_urat         numeric default null,
    p_no_hp             text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_secret text;
    v_nik    text := nullif(btrim(coalesce(p_nik, '')), '');
    v_nama   text := btrim(regexp_replace(coalesce(p_nama, ''), '\s+', ' ', 'g'));
    v_no_hp  text := nullif(btrim(coalesce(p_no_hp, '')), '');
begin
    if auth.uid() is null then
        raise exception 'Akses ditolak. Sesi admin tidak valid.'
            using errcode = '42501', hint = 'AKSES_DITOLAK';
    end if;

    if not exists (select 1 from public.pemeriksaan_ckg where id = p_id) then
        raise exception 'Data pemeriksaan tidak ditemukan.'
            using errcode = 'P0002', hint = 'DATA_TIDAK_DITEMUKAN';
    end if;

    if char_length(v_nama) < 3 then
        raise exception 'Nama lengkap minimal 3 karakter.'
            using errcode = '22023', hint = 'NAMA_PENDEK';
    end if;

    if v_nik is not null and v_nik !~ '^[0-9]{16}$' then
        raise exception 'NIK harus terdiri dari tepat 16 digit angka.'
            using errcode = '22023', hint = 'NIK_FORMAT';
    end if;

    if v_no_hp is not null and v_no_hp !~ '^[0-9+() -]{7,20}$' then
        raise exception 'Nomor HP tidak valid. Gunakan 7–20 karakter angka atau simbol + - ( ).'
            using errcode = '22023', hint = 'NO_HP_FORMAT';
    end if;

    begin
        if v_nik is null then
            update public.pemeriksaan_ckg set
                nama               = v_nama,
                no_hp              = v_no_hp,
                tanggal_lahir      = p_tanggal_lahir,
                status_perkawinan  = p_status_perkawinan,
                berat_badan        = p_berat_badan,
                tinggi_badan       = p_tinggi_badan,
                lingkar_perut      = p_lingkar_perut,
                tensi_sistolik     = p_tensi_sistolik,
                tensi_diastolik    = p_tensi_diastolik,
                gula_darah_sewaktu = p_gula_darah_sewaktu,
                mata               = p_mata,
                telinga            = p_telinga,
                gigi               = p_gigi,
                aktivitas_fisik    = p_aktivitas_fisik,
                merokok            = nullif(btrim(coalesce(p_merokok, '')), ''),
                kolesterol         = p_kolesterol,
                asam_urat          = p_asam_urat,
                updated_at         = now()
            where id = p_id;
        else
            select decrypted_secret into v_secret
              from vault.decrypted_secrets
             where name = 'nik_encryption_key'
             limit 1;

            if v_secret is null then
                raise exception 'Kunci enkripsi belum tersedia pada server.'
                    using errcode = 'P0001', hint = 'KUNCI_TIDAK_ADA';
            end if;

            update public.pemeriksaan_ckg set
                nik_encrypted      = pgp_sym_encrypt(v_nik, v_secret, 'cipher-algo=aes256'),
                nik_hash           = encode(digest(v_nik, 'sha256'), 'hex'),
                nama               = v_nama,
                no_hp              = v_no_hp,
                tanggal_lahir      = p_tanggal_lahir,
                status_perkawinan  = p_status_perkawinan,
                berat_badan        = p_berat_badan,
                tinggi_badan       = p_tinggi_badan,
                lingkar_perut      = p_lingkar_perut,
                tensi_sistolik     = p_tensi_sistolik,
                tensi_diastolik    = p_tensi_diastolik,
                gula_darah_sewaktu = p_gula_darah_sewaktu,
                mata               = p_mata,
                telinga            = p_telinga,
                gigi               = p_gigi,
                aktivitas_fisik    = p_aktivitas_fisik,
                merokok            = nullif(btrim(coalesce(p_merokok, '')), ''),
                kolesterol         = p_kolesterol,
                asam_urat          = p_asam_urat,
                updated_at         = now()
            where id = p_id;
        end if;
    exception
        when unique_violation then
            raise exception 'NIK tersebut sudah pernah terdaftar. Setiap NIK hanya boleh tercatat satu kali di seluruh kegiatan.'
                using errcode = '23505', hint = 'NIK_SUDAH_TERDAFTAR';
        when check_violation then
            raise exception 'Sebagian data tidak lolos validasi. Periksa kembali angka yang diisi.'
                using errcode = '23514', hint = 'VALIDASI_GAGAL';
    end;

    return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. RPC admin: hapus data
-- -----------------------------------------------------------------------------
create or replace function public.delete_pemeriksaan_ckg_admin(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions, pg_temp
as $$
begin
    if auth.uid() is null then
        raise exception 'Akses ditolak. Sesi admin tidak valid.'
            using errcode = '42501', hint = 'AKSES_DITOLAK';
    end if;

    delete from public.pemeriksaan_ckg where id = p_id;

    if not found then
        raise exception 'Data pemeriksaan tidak ditemukan.'
            using errcode = 'P0002', hint = 'DATA_TIDAK_DITEMUKAN';
    end if;

    return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Hak eksekusi fungsi
-- -----------------------------------------------------------------------------
revoke all on function public.submit_pemeriksaan_ckg from public;
revoke all on function public.get_laporan_ckg_admin from public;
revoke all on function public.update_pemeriksaan_ckg_admin from public;
revoke all on function public.delete_pemeriksaan_ckg_admin from public;

-- Supabase memberi EXECUTE default kepada anon; cabut untuk RPC khusus admin.
revoke all on function public.get_laporan_ckg_admin from anon;
revoke all on function public.update_pemeriksaan_ckg_admin from anon;
revoke all on function public.delete_pemeriksaan_ckg_admin from anon;

grant execute on function public.submit_pemeriksaan_ckg to anon, authenticated;
grant execute on function public.get_laporan_ckg_admin to authenticated;
grant execute on function public.update_pemeriksaan_ckg_admin to authenticated;
grant execute on function public.delete_pemeriksaan_ckg_admin to authenticated;

commit;

-- -----------------------------------------------------------------------------
-- 10. Verifikasi cepat (hasil: semua baris `ok` = true)
-- -----------------------------------------------------------------------------
select
    to_regclass('public.jadwal_kegiatan')  is not null as tabel_jadwal,
    to_regclass('public.pemeriksaan_ckg')  is not null as tabel_pemeriksaan,
    exists (select 1 from vault.secrets where name = 'nik_encryption_key') as kunci_vault,
    exists (select 1 from pg_indexes
             where schemaname = 'public' and indexname = 'ux_ckg_nik_global') as nik_unik_global,
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'pemeriksaan_ckg'
               and column_name = 'no_hp') as kolom_no_hp,
    (select count(*) from pg_policies
      where schemaname = 'public' and tablename = 'jadwal_kegiatan') as jumlah_policy_jadwal,
    (select count(*) from pg_proc
      where pronamespace = 'public'::regnamespace
        and proname in ('submit_pemeriksaan_ckg', 'get_laporan_ckg_admin',
                        'update_pemeriksaan_ckg_admin', 'delete_pemeriksaan_ckg_admin')) as jumlah_rpc;
