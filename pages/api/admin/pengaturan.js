import { supabaseAdmin, getProfileFromRequest, isAdmin } from '../../../lib/supabaseAdmin';
import { cekDaftarLapangan } from '../../../lib/lapangan';

export default async function handler(req, res) {
  // Baca & ubah pengaturan: dua-duanya khusus admin. (Nama brand yang perlu tampil ke semua
  // orang diambil lewat /api/brand, yang cuma mengembalikan nama brand.)
  const profile = await getProfileFromRequest(req);
  if (!isAdmin(profile)) return res.status(403).json({ error: 'Khusus admin' });

  if (req.method === 'GET') {
    const { data, error } = await supabaseAdmin.from('pengaturan').select('*');
    if (error) return res.status(500).json({ error: error.message });
    const obj = {};
    (data || []).forEach((row) => { obj[row.key] = row.value; });
    return res.status(200).json({ data: obj });
  }

  if (req.method === 'POST') {
    const body = { ...(req.body || {}) };

    // Lapangan: jumlah dan nama harus cocok (dicek di sini juga, bukan cuma di formulir)
    if ('jumlah_lapangan' in body || 'daftar_lapangan' in body) {
      let nama = null;
      try { nama = JSON.parse(body.daftar_lapangan); } catch (e) { /* dicek di bawah */ }
      const pesan = cekDaftarLapangan(body.jumlah_lapangan, nama);
      if (pesan) return res.status(400).json({ error: pesan });
      body.jumlah_lapangan = String(nama.length);
      body.daftar_lapangan = JSON.stringify(nama.map((x) => String(x).trim()));
    }

    const gagal = [];
    for (const [key, value] of Object.entries(body)) {
      const { error } = await supabaseAdmin
        .from('pengaturan')
        .upsert({ key, value: String(value ?? ''), updated_at: new Date().toISOString() });
      if (error) gagal.push(`${key}: ${error.message}`);
    }
    if (gagal.length > 0) {
      return res.status(500).json({ error: 'Ada pengaturan yang gagal tersimpan — ' + gagal.join('; ') });
    }
    return res.status(200).json({ ok: true });
  }

  return res.status(405).end();
}
