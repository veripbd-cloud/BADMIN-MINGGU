import { supabaseAdmin, getProfileFromRequest, isAdmin } from '../../../lib/supabaseAdmin';

const LEVEL = ['A', 'B', 'C'];
const MAKS_SEKALIGUS = 10;

// Admin menambahkan beberapa pemain sekaligus ke sesi:
//  - { player_id }        -> pemain yang punya akun (Member/Harian), didaftarkan sesuai tipenya
//  - { nama, level }      -> pemain baru tanpa akun (guest), Level A/B/C wajib (disimpan di kolom grade_guest)
// Kolam tetap maksimal kuota_total orang; guest juga dibatasi kuota guest.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const profile = await getProfileFromRequest(req);
  if (!isAdmin(profile)) return res.status(403).json({ error: 'Khusus admin' });

  const { sesi_id, pemain } = req.body || {};
  if (!sesi_id || !Array.isArray(pemain) || pemain.length === 0) {
    return res.status(400).json({ error: 'sesi_id dan daftar pemain wajib diisi' });
  }
  if (pemain.length > MAKS_SEKALIGUS) {
    return res.status(400).json({ error: `Terlalu banyak sekaligus (maksimal ${MAKS_SEKALIGUS})` });
  }

  const { data: sesi } = await supabaseAdmin.from('sesi').select('id, kuota_total').eq('id', sesi_id).single();
  if (!sesi) return res.status(404).json({ error: 'Sesi tidak ditemukan' });

  const [rTerisi, rGuest, rKuota] = await Promise.all([
    supabaseAdmin.from('pendaftaran_sesi').select('*', { count: 'exact', head: true }).eq('sesi_id', sesi_id).eq('status_daftar', 'terdaftar'),
    supabaseAdmin.from('pendaftaran_sesi').select('*', { count: 'exact', head: true }).eq('sesi_id', sesi_id).eq('tipe_slot', 'guest').neq('status_daftar', 'batal'),
    supabaseAdmin.from('pengaturan').select('value').eq('key', 'kuota_guest').maybeSingle(),
  ]);
  let terisi = rTerisi.count ?? 0;
  let jumlahGuest = rGuest.count ?? 0;
  const kuotaGuest = parseInt(rKuota.data?.value || '3', 10);
  let peringatan;

  async function tambahAkun(player_id) {
    const { data: akun } = await supabaseAdmin
      .from('profiles').select('id, nama, tipe, status_approval').eq('id', player_id).maybeSingle();
    if (!akun) return { ok: false, error: 'Akun tidak ditemukan' };
    if (akun.status_approval !== 'approved') return { ok: false, nama: akun.nama, error: 'Akun belum di-approve' };

    const { data: lama } = await supabaseAdmin
      .from('pendaftaran_sesi').select('*').eq('sesi_id', sesi_id).eq('player_id', player_id).maybeSingle();
    if (lama && lama.status_daftar === 'terdaftar') return { ok: false, nama: akun.nama, error: 'Sudah terdaftar di sesi ini' };
    if (lama && lama.status_daftar === 'waiting_list') return { ok: false, nama: akun.nama, error: 'Sedang di waiting list, pakai tombol Naikkan' };
    if (terisi >= sesi.kuota_total) {
      return { ok: false, nama: akun.nama, error: `Kapasitas sesi penuh (${sesi.kuota_total} orang)` };
    }

    let error;
    if (lama) { // pernah batal -> daftar ulang di baris yang sama
      ({ error } = await supabaseAdmin.from('pendaftaran_sesi').update({
        tipe_slot: akun.tipe, status_daftar: 'terdaftar', waktu_daftar: new Date().toISOString(),
        status_hadir: null, waktu_checkin: null, status_main: null, lapangan_sekarang: null,
      }).eq('id', lama.id));
    } else {
      ({ error } = await supabaseAdmin.from('pendaftaran_sesi').insert({
        sesi_id, player_id, tipe_slot: akun.tipe, status_daftar: 'terdaftar', waktu_daftar: new Date().toISOString(),
      }));
    }
    if (error) return { ok: false, nama: akun.nama, error: error.message };
    terisi += 1;
    return { ok: true, nama: akun.nama, jenis: akun.tipe };
  }

  async function tambahGuest(item) {
    const nama = String(item.nama || '').trim();
    if (!nama) return { ok: false, error: 'Nama kosong' };
    if (!LEVEL.includes(item.level)) return { ok: false, nama, error: 'Level belum dipilih (A, B, atau C)' };
    if (jumlahGuest >= kuotaGuest) return { ok: false, nama, error: `Kuota guest penuh (maks ${kuotaGuest} orang)` };
    if (terisi >= sesi.kuota_total) return { ok: false, nama, error: `Kapasitas sesi penuh (${sesi.kuota_total} orang)` };

    const baris = { sesi_id, player_id: null, nama_guest: nama, tipe_slot: 'guest', status_daftar: 'terdaftar', waktu_daftar: new Date().toISOString() };
    let { error } = await supabaseAdmin.from('pendaftaran_sesi').insert({ ...baris, grade_guest: item.level });
    if (error && String(error.message).includes('grade_guest')) {
      ({ error } = await supabaseAdmin.from('pendaftaran_sesi').insert(baris));
      peringatan = 'Kolom grade_guest belum ada, jadi level pemain baru tidak tersimpan. Jalankan migrasi_grade_onoff.sql di Supabase.';
    }
    if (error) return { ok: false, nama, error: error.message };
    terisi += 1;
    jumlahGuest += 1;
    return { ok: true, nama, jenis: 'guest' };
  }

  // Berurutan (bukan bersamaan) supaya hitungan kapasitas dan kuota guest tetap benar
  const hasil = [];
  for (const item of pemain) {
    hasil.push(item && item.player_id ? await tambahAkun(item.player_id) : await tambahGuest(item || {}));
  }
  const berhasil = hasil.filter((h) => h.ok).length;
  return res.status(200).json({ hasil, berhasil, gagal: hasil.length - berhasil, peringatan });
}
