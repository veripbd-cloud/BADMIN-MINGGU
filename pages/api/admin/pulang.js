import { supabaseAdmin, getProfileFromRequest, isAdmin } from '../../../lib/supabaseAdmin';
import { sudahPulang } from '../../../lib/aksiPeserta';
import { pastikanTagihanHarian } from '../../../lib/tagihanHarian';

// PULANG: pemain yang sudah On dan sudah pulang. Namanya tidak muncul lagi di antrian/lapangan.
// Harian/guest tetap tercatat outstanding; member tidak ada tagihan.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const profile = await getProfileFromRequest(req);
  if (!isAdmin(profile)) return res.status(403).json({ error: 'Khusus admin' });

  const { pendaftaran_id } = req.body;
  if (!pendaftaran_id) return res.status(400).json({ error: 'pendaftaran_id wajib diisi' });

  const { data: p } = await supabaseAdmin.from('pendaftaran_sesi').select('*').eq('id', pendaftaran_id).single();
  if (!p) return res.status(404).json({ error: 'Tidak ditemukan' });

  if (p.status_daftar !== 'terdaftar') return res.status(400).json({ error: 'Pemain ini tidak terdaftar di sesi.' });
  if (p.status_hadir !== 'hadir' || !p.waktu_checkin) return res.status(400).json({ error: 'Hanya pemain yang sudah On yang bisa ditandai Pulang.' });
  if (p.status_main === 'main') {
    return res.status(400).json({ error: `Masih main di lapangan ${p.lapangan_sekarang || ''}. Selesaikan game-nya dulu.`.replace('  ', ' ') });
  }
  if (sudahPulang(p)) return res.status(400).json({ error: 'Sudah ditandai Pulang.' });

  const { error } = await supabaseAdmin
    .from('pendaftaran_sesi').update({ waktu_pulang: new Date().toISOString() }).eq('id', pendaftaran_id);
  if (error) {
    if (String(error.message).includes('waktu_pulang')) {
      return res.status(500).json({ error: 'Kolom waktu_pulang belum ada. Jalankan migrasi_grade_onoff.sql di Supabase dulu.' });
    }
    return res.status(500).json({ error: error.message });
  }

  // Pastikan tagihan harian/guest ada (sudah dibuat saat On; ini cuma jaga-jaga). Member: tidak ada.
  await pastikanTagihanHarian(p, 'hadir');

  return res.status(200).json({ ok: true });
}
