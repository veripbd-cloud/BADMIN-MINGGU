import { supabaseAdmin, getProfileFromRequest, isAdmin } from '../../../lib/supabaseAdmin';
import { sudahPulang } from '../../../lib/aksiPeserta';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const profile = await getProfileFromRequest(req);
  if (!isAdmin(profile)) return res.status(403).json({ error: 'Khusus admin' });

  // Sekarang pakai pendaftaran_id (bukan player_id) supaya guest (tanpa akun/player_id) juga bisa main
  const { sesi_id, lapangan, pendaftaran_ids } = req.body;
  if (!sesi_id || !lapangan || !Array.isArray(pendaftaran_ids) || pendaftaran_ids.length === 0) {
    return res.status(400).json({ error: 'Data tidak lengkap' });
  }

  const { data: sedangMain } = await supabaseAdmin
    .from('pendaftaran_sesi')
    .select('id')
    .eq('sesi_id', sesi_id)
    .eq('status_main', 'main')
    .eq('lapangan_sekarang', lapangan);

  if (sedangMain && sedangMain.length > 0) {
    return res.status(400).json({ error: `Lapangan ${lapangan} masih dipakai. Selesaikan dulu game yang lagi jalan.` });
  }

  // Cegah data nyangkut: tolak kalau ada yang dipilih ternyata UDAH 'main' di lapangan lain
  // (misal admin gak sengaja pilih orang yang sama di 2 kartu lapangan berbeda).
  const { data: bentrok } = await supabaseAdmin
    .from('pendaftaran_sesi')
    .select('id')
    .in('id', pendaftaran_ids)
    .eq('status_main', 'main');

  if (bentrok && bentrok.length > 0) {
    return res.status(400).json({ error: 'Ada pemain yang dipilih ternyata sudah main di lapangan lain. Refresh halaman dan coba lagi.' });
  }

  // Pemain yang sudah ditandai Pulang tidak boleh masuk lapangan
  const { data: cekPulang } = await supabaseAdmin
    .from('pendaftaran_sesi').select('id, waktu_checkin, waktu_pulang').in('id', pendaftaran_ids);
  if ((cekPulang || []).some((x) => sudahPulang(x))) {
    return res.status(400).json({ error: 'Ada pemain yang sudah ditandai Pulang. Refresh halaman dan pilih ulang.' });
  }

  const { data: gameBaru, error: gameError } = await supabaseAdmin
    .from('game')
    .insert({ sesi_id, lapangan, input_by: profile.id })
    .select()
    .single();

  if (gameError) return res.status(500).json({ error: gameError.message });

  // Ambil player_id (kalau ada) dari tiap pendaftaran, buat dicatat di histori game_pemain
  const { data: baris } = await supabaseAdmin
    .from('pendaftaran_sesi')
    .select('id, player_id')
    .in('id', pendaftaran_ids);

  // Urutan pilihan menentukan tim: 2 pemain pertama = tim 1, 2 berikutnya = tim 2 (dipakai Random untuk
  // menghindari pasangan yang sama). Tim hanya dicatat kalau pemainnya tepat 4.
  const petaBaris = new Map((baris || []).map((b) => [b.id, b]));
  const catatTim = pendaftaran_ids.length === 4;
  const rows = [];
  pendaftaran_ids.forEach((pid, urutan) => {
    const b = petaBaris.get(pid);
    if (!b) return;
    rows.push({
      game_id: gameBaru.id,
      player_id: b.player_id, // null buat guest, itu gak masalah (kolom sudah nullable)
      pendaftaran_sesi_id: b.id,
      ...(catatTim ? { tim: urutan < 2 ? 1 : 2 } : {}),
    });
  });
  let peringatan;
  let { error: errPemain } = await supabaseAdmin.from('game_pemain').insert(rows);
  if (errPemain && String(errPemain.message).includes('tim')) {
    // SQL belum dijalankan: game tetap dicatat, hanya tanpa info tim
    ({ error: errPemain } = await supabaseAdmin.from('game_pemain').insert(rows.map(({ tim, ...sisa }) => sisa)));
    peringatan = 'Kolom tim belum ada, jadi Random belum bisa menghindari pasangan yang sama. Jalankan migrasi_tim_partner.sql di Supabase.';
  }

  await supabaseAdmin
    .from('pendaftaran_sesi')
    .update({ status_main: 'main', lapangan_sekarang: lapangan })
    .in('id', pendaftaran_ids);

  return res.status(200).json({ data: gameBaru, peringatan });
}
