import { supabaseAdmin, getProfileFromRequest, isAdmin } from '../../../lib/supabaseAdmin';

const TERAKHIR = 3; // yang bisa dihapus: 3 sesi main terakhir dan 3 konfirmasi member bulanan terakhir
const SUMBER_SESI = ['tagihan_harian', 'no_show_harian'];
const SUMBER_IURAN = ['tagihan_bulanan_member'];

async function sesiTerakhir() {
  const { data, error } = await supabaseAdmin.from('sesi').select('*').order('tanggal', { ascending: false }).limit(TERAKHIR);
  if (error) throw new Error(error.message);
  return data || [];
}
async function memberTerakhir() {
  const { data, error } = await supabaseAdmin.from('sesi_member_bulanan').select('*')
    .order('tahun', { ascending: false }).order('bulan', { ascending: false }).limit(TERAKHIR);
  if (error) throw new Error(error.message);
  return data || [];
}

// Tagihan BELUM lunas milik sesi ini ikut dihapus (supaya tidak ada utang tanpa sesi). Yang sudah LUNAS dan catatan
// Kas dibiarkan (itu catatan uang sungguhan). Salinan disimpan supaya bisa dikembalikan kalau langkah berikutnya gagal.
async function hapusTagihanBelumLunas(sumber, refIds) {
  if (refIds.length === 0) return { salinan: [], lunas: 0 };
  const { data: lunas, error: errL } = await supabaseAdmin
    .from('outstanding').select('id').in('sumber', sumber).in('referensi_id', refIds).eq('status', 'lunas');
  if (errL) throw new Error(errL.message);
  const { data: salinan, error: errS } = await supabaseAdmin
    .from('outstanding').select('*').in('sumber', sumber).in('referensi_id', refIds).eq('status', 'belum_lunas');
  if (errS) throw new Error(errS.message);
  if ((salinan || []).length > 0) {
    const { error } = await supabaseAdmin.from('outstanding').delete().in('id', salinan.map((x) => x.id)).eq('status', 'belum_lunas');
    if (error) throw new Error(error.message);
  }
  return { salinan: salinan || [], lunas: (lunas || []).length };
}

async function pulihkan(salinan) {
  if (salinan && salinan.length > 0) await supabaseAdmin.from('outstanding').insert(salinan);
}

function tulisPesan(nama, tagihan) {
  const bagian = [`${nama} dihapus ✓`];
  if (tagihan.salinan.length > 0) bagian.push(`${tagihan.salinan.length} tagihan belum lunas ikut dihapus`);
  if (tagihan.lunas > 0) bagian.push(`${tagihan.lunas} tagihan lunas tetap tersimpan di Kas`);
  return bagian.join('. ') + '.';
}

async function hapusSesiMingguan(id) {
  const { data: pend, error: errP } = await supabaseAdmin.from('pendaftaran_sesi').select('id').eq('sesi_id', id);
  if (errP) throw new Error(errP.message);
  const { data: game, error: errG } = await supabaseAdmin.from('game').select('id').eq('sesi_id', id);
  if (errG) throw new Error(errG.message);

  const tagihan = await hapusTagihanBelumLunas(SUMBER_SESI, (pend || []).map((p) => p.id));
  try {
    const idGame = (game || []).map((g) => g.id);
    if (idGame.length > 0) {
      const { error } = await supabaseAdmin.from('game_pemain').delete().in('game_id', idGame);
      if (error) throw new Error(error.message);
    }
    for (const tabel of ['game', 'pendaftaran_sesi']) {
      const { error } = await supabaseAdmin.from(tabel).delete().eq('sesi_id', id);
      if (error) throw new Error(error.message);
    }
    const { error } = await supabaseAdmin.from('sesi').delete().eq('id', id);
    if (error) throw new Error(error.message);
  } catch (e) {
    await pulihkan(tagihan.salinan);
    throw e;
  }
  return tulisPesan('Sesi', tagihan);
}

async function hapusKonfirmasiMember(id) {
  const { data: pend, error: errP } = await supabaseAdmin.from('pendaftaran_member_bulanan').select('id').eq('sesi_member_bulanan_id', id);
  if (errP) throw new Error(errP.message);

  const tagihan = await hapusTagihanBelumLunas(SUMBER_IURAN, (pend || []).map((p) => p.id));
  try {
    const { error: errD } = await supabaseAdmin.from('pendaftaran_member_bulanan').delete().eq('sesi_member_bulanan_id', id);
    if (errD) throw new Error(errD.message);
    const { error } = await supabaseAdmin.from('sesi_member_bulanan').delete().eq('id', id);
    if (error) throw new Error(error.message);
  } catch (e) {
    await pulihkan(tagihan.salinan);
    throw e;
  }
  return tulisPesan('Konfirmasi member', tagihan) + ' Status Member/Harian pemain tidak diubah.';
}

// Admin menghapus sesi main atau konfirmasi member bulanan (supaya tidak perlu lewat Supabase).
//  { aksi: 'daftar' }                       -> 3 sesi main terakhir + 3 konfirmasi member terakhir
//  { aksi: 'hapus', jenis: 'sesi'|'member', id }
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const profile = await getProfileFromRequest(req);
  if (!isAdmin(profile)) return res.status(403).json({ error: 'Khusus admin' });

  const { aksi, jenis, id } = req.body || {};

  try {
    if (aksi === 'daftar') {
      const [sesi, member] = await Promise.all([sesiTerakhir(), memberTerakhir()]);
      const [rPend, rMember] = await Promise.all([
        sesi.length ? supabaseAdmin.from('pendaftaran_sesi').select('sesi_id, status_daftar').in('sesi_id', sesi.map((s) => s.id)) : { data: [] },
        member.length ? supabaseAdmin.from('pendaftaran_member_bulanan').select('sesi_member_bulanan_id, status_daftar').in('sesi_member_bulanan_id', member.map((s) => s.id)) : { data: [] },
      ]);
      const hitung = (baris, kolom, idCari) => (baris || []).filter((b) => b[kolom] === idCari && b.status_daftar === 'terdaftar').length;
      return res.status(200).json({
        sesi: sesi.map((s) => ({ id: s.id, tanggal: s.tanggal, label: s.label || null, status: s.status, jumlah_terdaftar: hitung(rPend.data, 'sesi_id', s.id) })),
        member: member.map((s) => ({ id: s.id, bulan: s.bulan, tahun: s.tahun, label: s.label || null, diproses: !!s.diproses_pada, jumlah_terdaftar: hitung(rMember.data, 'sesi_member_bulanan_id', s.id) })),
      });
    }

    if (aksi === 'hapus') {
      if (!['sesi', 'member'].includes(jenis) || !id) return res.status(400).json({ error: 'jenis dan id wajib diisi' });
      const daftar = jenis === 'sesi' ? await sesiTerakhir() : await memberTerakhir();
      if (!daftar.some((x) => x.id === id)) {
        return res.status(400).json({ error: `Hanya ${TERAKHIR} ${jenis === 'sesi' ? 'sesi main' : 'konfirmasi member'} terakhir yang bisa dihapus. Muat ulang daftarnya.` });
      }
      const pesan = jenis === 'sesi' ? await hapusSesiMingguan(id) : await hapusKonfirmasiMember(id);
      return res.status(200).json({ ok: true, pesan });
    }

    return res.status(400).json({ error: 'aksi tidak dikenal' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
