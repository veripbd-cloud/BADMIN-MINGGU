import { supabaseAdmin, getProfileFromRequest, isAdmin } from '../../../lib/supabaseAdmin';
import { pastikanTagihanHarian } from '../../../lib/tagihanHarian';

// status_hadir: 'hadir' (tombol On) atau 'no_show' (tombol Off)
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const profile = await getProfileFromRequest(req);
  if (!isAdmin(profile)) return res.status(403).json({ error: 'Khusus admin' });

  const { pendaftaran_id, status_hadir } = req.body;
  if (!['hadir', 'no_show'].includes(status_hadir)) {
    return res.status(400).json({ error: 'status_hadir tidak valid' });
  }

  const { data: pendaftaran } = await supabaseAdmin
    .from('pendaftaran_sesi').select('*').eq('id', pendaftaran_id).single();
  if (!pendaftaran) return res.status(404).json({ error: 'Tidak ditemukan' });

  const { error } = await supabaseAdmin
    .from('pendaftaran_sesi').update({ status_hadir }).eq('id', pendaftaran_id);
  if (error) return res.status(500).json({ error: error.message });

  // Harian/guest (On maupun Off) -> tagihan sesi. Member -> tidak ada tagihan per sesi.
  await pastikanTagihanHarian(pendaftaran, status_hadir);

  return res.status(200).json({ ok: true });
}
