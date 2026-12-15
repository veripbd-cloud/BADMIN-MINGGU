import { supabaseAdmin, getProfileFromRequest, isAdmin } from '../../../lib/supabaseAdmin';
import { susunPasangan } from '../../../lib/rekomendasi';

// Siapa saja yang pernah jadi PARTNER (satu tim) di sesi ini. Dibaca dari tabel game_pemain yang sudah ada
// (kolom tim), tidak ada tabel atau baris baru. Hanya dipanggil saat admin menekan Random / Random Mix.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const profile = await getProfileFromRequest(req);
  if (!isAdmin(profile)) return res.status(403).json({ error: 'Khusus admin' });

  const { sesi_id } = req.body || {};
  if (!sesi_id) return res.status(400).json({ error: 'sesi_id wajib diisi' });

  const { data: game, error: errGame } = await supabaseAdmin.from('game').select('id').eq('sesi_id', sesi_id);
  if (errGame) return res.status(500).json({ error: errGame.message });
  if (!game || game.length === 0) return res.status(200).json({ pasangan: [] });

  const { data: baris, error } = await supabaseAdmin
    .from('game_pemain').select('game_id, pendaftaran_sesi_id, tim').in('game_id', game.map((g) => g.id));
  if (error) {
    if (String(error.message).includes('tim')) {
      return res.status(200).json({
        pasangan: [],
        peringatan: 'Kolom tim belum ada, jadi Random belum bisa menghindari pasangan yang sama. Jalankan migrasi_tim_partner.sql di Supabase.',
      });
    }
    return res.status(500).json({ error: error.message });
  }

  return res.status(200).json({ pasangan: susunPasangan(baris) });
}
