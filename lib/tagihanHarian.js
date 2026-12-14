import { supabaseAdmin } from './supabaseAdmin';

// HARIAN dan GUEST yang hadir atau tidak hadir otomatis kena tagihan sesi (outstanding) sampai admin konfirmasi lunas.
// MEMBER tidak ada tagihan per sesi (sudah bayar flat bulanan). Aman dipanggil berulang: tidak bikin tagihan dobel.
export async function pastikanTagihanHarian(pendaftaran, status_hadir) {
  if (pendaftaran.tipe_slot !== 'harian' && pendaftaran.tipe_slot !== 'guest') return;

  const { data: hargaSetting } = await supabaseAdmin
    .from('pengaturan').select('value').eq('key', 'harga_harian').single();
  const nominal = parseInt(hargaSetting?.value || '35000', 10);
  const keterangan = status_hadir === 'hadir'
    ? 'Iuran sesi (hadir main)'
    : 'Daftar sesi tapi tidak hadir & tidak batal sebelum deadline';

  const { data: sudahAda } = await supabaseAdmin
    .from('outstanding').select('id')
    .eq('sumber', 'tagihan_harian').eq('referensi_id', pendaftaran.id).maybeSingle();

  if (!sudahAda) {
    await supabaseAdmin.from('outstanding').insert({
      player_id: pendaftaran.player_id,
      nama_guest: pendaftaran.nama_guest || null,
      sumber: 'tagihan_harian',
      referensi_id: pendaftaran.id,
      nominal,
      keterangan,
      status: 'belum_lunas',
    });
  } else {
    // status diubah bolak-balik (misal Off lalu On): perbarui keterangannya saja
    await supabaseAdmin.from('outstanding').update({ keterangan }).eq('id', sudahAda.id);
  }
}
