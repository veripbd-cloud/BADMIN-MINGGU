import { supabaseAdmin, getProfileFromRequest, isAdmin } from '../../../lib/supabaseAdmin';
import { sudahPulang } from '../../../lib/aksiPeserta';

// RALAT untuk salah pencet:
//  - habis salah klik Pulang -> Pulang dibatalkan, kembali On
//  - habis salah klik On / Off -> kembali SEPERTI SEMULA SEBELUM CHECK-IN (status, waktu check-in, antrian dikosongkan)
// Tagihan harian/guest TIDAK dihapus: kuncinya di H-1, jadi di hari H pun yang harian tetap tercatat outstanding.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const profile = await getProfileFromRequest(req);
  if (!isAdmin(profile)) return res.status(403).json({ error: 'Khusus admin' });

  const { pendaftaran_id } = req.body;
  if (!pendaftaran_id) return res.status(400).json({ error: 'pendaftaran_id wajib diisi' });

  const { data: p } = await supabaseAdmin.from('pendaftaran_sesi').select('*').eq('id', pendaftaran_id).single();
  if (!p) return res.status(404).json({ error: 'Tidak ditemukan' });

  if (p.status_main === 'main') {
    return res.status(400).json({ error: `Sedang main di lapangan ${p.lapangan_sekarang || ''}. Selesaikan atau batalkan game-nya dulu.`.replace('  ', ' ') });
  }

  if (sudahPulang(p)) {
    const { error } = await supabaseAdmin.from('pendaftaran_sesi').update({ waktu_pulang: null }).eq('id', pendaftaran_id);
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true, kembali_ke: 'on' });
  }

  if (!p.status_hadir) return res.status(400).json({ error: 'Belum ada status yang perlu diralat.' });

  const { error } = await supabaseAdmin
    .from('pendaftaran_sesi')
    .update({ status_hadir: null, waktu_checkin: null, status_main: null, lapangan_sekarang: null })
    .eq('id', pendaftaran_id);
  if (error) return res.status(500).json({ error: error.message });

  return res.status(200).json({ ok: true, kembali_ke: 'belum' });
}
