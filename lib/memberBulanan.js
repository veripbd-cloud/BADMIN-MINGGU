import { supabaseAdmin } from './supabaseAdmin';

export const BULAN_KUARTAL_AKHIR = [12, 3, 6, 9];

// Kuartal TETAP dimulai Oktober: Okt-Nov-Des, Jan-Feb-Mar, Apr-Mei-Jun, Jul-Agu-Sep.
export function getQuarterInfo(bulan, tahun) {
  const idxDariOkt = (bulan - 10 + 12) % 12;
  const posDiKuartal = idxDariOkt % 3;
  const months = [];
  for (let i = -posDiKuartal; i <= (2 - posDiKuartal); i++) {
    let m = bulan + i;
    let y = tahun;
    while (m > 12) { m -= 12; y += 1; }
    while (m < 1) { m += 12; y -= 1; }
    months.push({ bulan: m, tahun: y });
  }
  return { months, isLastMonth: posDiKuartal === 2 };
}

// Fungsi murni (gampang dites): tentukan nominal iuran.
// bulanTerdaftar = himpunan teks "tahun-bulan" untuk bulan SEBELUMNYA yang pemain ini terdaftar.
export function tentukanNominal({ bulan, tahun, bulanTerdaftar, hargaNormal, hargaSubsidi }) {
  if (!BULAN_KUARTAL_AKHIR.includes(bulan)) return { nominal: hargaNormal, subsidi: false };
  const { months } = getQuarterInfo(bulan, tahun);
  const sebelumnya = months.filter((m) => !(m.bulan === bulan && m.tahun === tahun));
  const eligible = sebelumnya.every((m) => bulanTerdaftar.has(`${m.tahun}-${m.bulan}`));
  return eligible ? { nominal: hargaSubsidi, subsidi: true } : { nominal: hargaNormal, subsidi: false };
}

async function ambilHarga() {
  const { data } = await supabaseAdmin
    .from('pengaturan').select('key, value').in('key', ['harga_member_bulanan', 'harga_member_subsidi']);
  const map = {};
  (data || []).forEach((r) => { map[r.key] = r.value; });
  const subsidiMentah = map.harga_member_subsidi;
  const kosong = subsidiMentah === undefined || subsidiMentah === null || String(subsidiMentah).trim() === '';
  return {
    hargaNormal: parseInt(map.harga_member_bulanan || '100000', 10),
    hargaSubsidi: kosong ? null : parseInt(subsidiMentah, 10),
  };
}

async function ambilBulanTerdaftar(player_id, months) {
  const tahunList = [...new Set(months.map((m) => m.tahun))];
  const { data: sesiList } = await supabaseAdmin
    .from('sesi_member_bulanan').select('id, bulan, tahun').in('tahun', tahunList);
  const cocok = (sesiList || []).filter((s) => months.some((m) => m.bulan === s.bulan && m.tahun === s.tahun));
  if (cocok.length === 0) return new Set();

  const { data: pendaftaran } = await supabaseAdmin
    .from('pendaftaran_member_bulanan').select('sesi_member_bulanan_id')
    .eq('player_id', player_id).eq('status_daftar', 'terdaftar')
    .in('sesi_member_bulanan_id', cocok.map((s) => s.id));
  const idTerdaftar = new Set((pendaftaran || []).map((p) => p.sesi_member_bulanan_id));

  const hasil = new Set();
  cocok.forEach((s) => { if (idTerdaftar.has(s.id)) hasil.add(`${s.tahun}-${s.bulan}`); });
  return hasil;
}

// Berapa yang harus ditagih ke pemain ini untuk sesi konfirmasi member ini?
export async function hitungTagihanMember(player_id, sesi) {
  const { hargaNormal, hargaSubsidi } = await ambilHarga();
  if (!BULAN_KUARTAL_AKHIR.includes(sesi.bulan)) return { nominal: hargaNormal, subsidi: false };

  if (hargaSubsidi === null) {
    return { error: 'Harga member bulanan (Subsidi) belum diisi admin di Pengaturan.' };
  }
  const { months } = getQuarterInfo(sesi.bulan, sesi.tahun);
  const bulanTerdaftar = await ambilBulanTerdaftar(player_id, months);
  return tentukanNominal({ bulan: sesi.bulan, tahun: sesi.tahun, bulanTerdaftar, hargaNormal, hargaSubsidi });
}

// Bikin outstanding iuran (kalau nominal 0 = gratis, gak perlu ditagih)
export async function buatOutstandingIuran({ pendaftaran, player_id, sesi, nominal, subsidi }) {
  if (nominal <= 0) return null;
  const { data: ada } = await supabaseAdmin
    .from('outstanding').select('id')
    .eq('sumber', 'tagihan_bulanan_member').eq('referensi_id', pendaftaran.id).maybeSingle();
  if (ada) return ada;

  const label = sesi.label || `${sesi.bulan}/${sesi.tahun}`;
  const { data, error } = await supabaseAdmin
    .from('outstanding')
    .insert({
      player_id,
      sumber: 'tagihan_bulanan_member',
      referensi_id: pendaftaran.id,
      nominal,
      keterangan: `Iuran member ${label}${subsidi ? ' (harga subsidi)' : ''}`,
      status: 'belum_lunas',
    })
    .select().single();
  if (error) throw new Error(error.message);
  return data;
}

// Proses SEKALI per sesi konfirmasi member: turunkan member yang tidak mendaftar jadi harian.
// Sesi yang sudah diproses / sudah ada sesi yang lebih baru = hanya untuk dilihat, tidak mengubah apa pun.
export async function prosesSesiMember(sesi) {
  if (sesi.diproses_pada) return { sudah: true, diturunkan: 0 };
  if (new Date() <= new Date(sesi.deadline_daftar)) return { belum: true, diturunkan: 0 };

  const { data: semuaSesi, error: errSesi } = await supabaseAdmin
    .from('sesi_member_bulanan').select('id, bulan, tahun');
  if (errSesi) return { error: errSesi.message };

  const sekarangIso = new Date().toISOString();
  const adaYangLebihBaru = (semuaSesi || []).some(
    (s) => s.tahun > sesi.tahun || (s.tahun === sesi.tahun && s.bulan > sesi.bulan)
  );

  const { data: klaim, error: errKlaim } = await supabaseAdmin
    .from('sesi_member_bulanan').update({ diproses_pada: sekarangIso })
    .eq('id', sesi.id).is('diproses_pada', null).select('id');
  if (errKlaim) return { error: errKlaim.message };
  if (!klaim || klaim.length === 0) return { sudah: true, diturunkan: 0 };
  if (adaYangLebihBaru) return { dilewati: true, diturunkan: 0 };

  const { data: semuaMember } = await supabaseAdmin.from('profiles').select('id').eq('tipe', 'member');
  const { data: terdaftar } = await supabaseAdmin
    .from('pendaftaran_member_bulanan').select('player_id')
    .eq('sesi_member_bulanan_id', sesi.id).eq('status_daftar', 'terdaftar');
  const idTerdaftar = new Set((terdaftar || []).map((p) => p.player_id));
  const ids = (semuaMember || []).filter((m) => !idTerdaftar.has(m.id)).map((m) => m.id);

  if (ids.length > 0) {
    const { error } = await supabaseAdmin.from('profiles').update({ tipe: 'harian' }).in('id', ids);
    if (error) {
      await supabaseAdmin.from('sesi_member_bulanan').update({ diproses_pada: null }).eq('id', sesi.id);
      return { error: error.message };
    }
  }
  return { diturunkan: ids.length };
}

// Tenggat jam 23:59 WIB pada (tanggal WIB saat dibuka + hari). Dihitung dari tanggal WIB, bukan tanggal UTC,
// supaya sesi yang dibuka dini hari WIB (00:00-07:00) tidak bergeser sehari.
export function hitungTenggatWIB(sekarang, hari) {
  const wib = new Date(sekarang.getTime() + 7 * 60 * 60 * 1000);
  const t = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate() + hari));
  const yyyy = t.getUTCFullYear();
  const mm = String(t.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(t.getUTCDate()).padStart(2, '0');
  return new Date(`${yyyy}-${mm}-${dd}T23:59:00+07:00`);
}

// TAHAP 2 (sekali per sesi, setelah DEADLINE BAYAR): yang SUDAH daftar tapi tagihan iurannya BELUM lunas.
//  - pendaftarannya di bulan itu dibatalkan (tidak dihitung member bulan itu)
//  - tagihan iuran yang belum dibayar dihapus
//  - kalau sekarang masih member: diturunkan jadi harian, dan slot member-nya di sesi mingguan yang belum selesai jadi harian
// Yang tidak punya tagihan (misal harga subsidi 0) dianggap beres dan tidak disentuh.
export async function prosesBelumBayar(sesi) {
  // Kolom penanda belum dibuat (SQL belum dijalankan): berhenti SEBELUM mengubah apa pun
  if (!('diproses_bayar_pada' in sesi)) {
    return { error: 'Kolom diproses_bayar_pada belum ada. Jalankan migrasi_member_belum_bayar.sql di Supabase dulu.' };
  }
  if (sesi.diproses_bayar_pada) return { sudah: true };
  const batasBayar = sesi.deadline_bayar || sesi.deadline_daftar; // sesi lama tanpa deadline_bayar memakai deadline daftar
  if (new Date() <= new Date(batasBayar)) return { belum: true };

  // Prinsip: semua langkah aman DIULANG, "tagihan belum lunas" jadi penanda pekerjaan yang baru dihapus di
  // akhir, dan sesi baru ditandai selesai paling akhir. Kalau prosesnya terputus di tengah, pemanggilan
  // berikutnya melanjutkan sampai tuntas (bukan tersangkut setengah jalan).
  const kosong = { diturunkan: [], batalNaik: [] };
  const awalBulan = `${sesi.tahun}-${String(sesi.bulan).padStart(2, '0')}-01`;
  const tandaiSelesai = async () => {
    const { error } = await supabaseAdmin.from('sesi_member_bulanan')
      .update({ diproses_bayar_pada: new Date().toISOString() }).eq('id', sesi.id).is('diproses_bayar_pada', null);
    return error;
  };

  // Putaran 1: semua bacaan yang tidak saling bergantung, sekaligus
  const [rSesi, rDaftar, rMingguan] = await Promise.all([
    supabaseAdmin.from('sesi_member_bulanan').select('id, bulan, tahun'),
    supabaseAdmin.from('pendaftaran_member_bulanan').select('id, player_id, status_daftar').eq('sesi_member_bulanan_id', sesi.id),
    supabaseAdmin.from('sesi').select('id').in('status', ['draft', 'buka']).gte('tanggal', awalBulan),
  ]);
  if (rSesi.error) return { error: rSesi.error.message };
  if (rDaftar.error) return { error: rDaftar.error.message };
  if (rMingguan.error) return { error: rMingguan.error.message };

  const adaYangLebihBaru = (rSesi.data || []).some(
    (x) => x.tahun > sesi.tahun || (x.tahun === sesi.tahun && x.bulan > sesi.bulan)
  );
  if (adaYangLebihBaru) { // sesi lama hanya untuk dilihat, tidak mengubah status member
    const e = await tandaiSelesai();
    return e ? { error: e.message } : { dilewati: true };
  }

  const pendaftaran = rDaftar.data || [];
  const selesaiTanpaKerja = async () => {
    const e = await tandaiSelesai();
    return e ? { error: e.message } : kosong;
  };
  if (pendaftaran.length === 0) return selesaiTanpaKerja();

  // Putaran 2: tagihan iuran yang BELUM lunas. Baris ini penanda pekerjaan.
  const { data: tagihan, error: errT } = await supabaseAdmin
    .from('outstanding').select('id, referensi_id')
    .eq('sumber', 'tagihan_bulanan_member').eq('status', 'belum_lunas')
    .in('referensi_id', pendaftaran.map((p) => p.id));
  if (errT) return { error: errT.message };
  if (!tagihan || tagihan.length === 0) return selesaiTanpaKerja();

  const refBelumBayar = new Set(tagihan.map((t) => t.referensi_id));
  const sasaran = pendaftaran.filter((p) => refBelumBayar.has(p.id));
  const idPemain = [...new Set(sasaran.map((p) => p.player_id))];

  // Putaran 3: siapa yang sekarang member (untuk laporan nama)
  const { data: pemain, error: errPm } = await supabaseAdmin.from('profiles').select('id, nama, tipe').in('id', idPemain);
  if (errPm) return { error: errPm.message };
  const yangMember = (pemain || []).filter((x) => x.tipe === 'member');
  const idMemberAwal = new Set(yangMember.map((x) => x.id));

  // Putaran 4: tiga perubahan sekaligus (semuanya aman diulang)
  const idDaftarAktif = sasaran.filter((p) => p.status_daftar === 'terdaftar').map((p) => p.id);
  const idMingguan = (rMingguan.data || []).map((x) => x.id);
  const noop = { error: null };
  const [rTurun, rBatal, rSlot] = await Promise.all([
    supabaseAdmin.from('profiles').update({ tipe: 'harian' }).in('id', idPemain).eq('tipe', 'member'),
    idDaftarAktif.length > 0 ? supabaseAdmin.from('pendaftaran_member_bulanan').update({ status_daftar: 'batal' }).in('id', idDaftarAktif) : noop,
    idMingguan.length > 0
      ? supabaseAdmin.from('pendaftaran_sesi').update({ tipe_slot: 'harian' })
          .in('player_id', idPemain).in('sesi_id', idMingguan).eq('tipe_slot', 'member').in('status_daftar', ['terdaftar', 'waiting_list'])
      : noop,
  ]);
  const galat = rTurun.error || rBatal.error || rSlot.error;
  if (galat) return { error: galat.message };

  // Putaran 5: hapus tagihan (bersyarat: hanya yang MASIH belum lunas). Ini penutup pekerjaan.
  const { data: dihapus, error: errH } = await supabaseAdmin
    .from('outstanding').delete().in('id', tagihan.map((t) => t.id)).eq('status', 'belum_lunas').select('id');
  if (errH) return { error: errH.message };

  // Yang tidak terhapus: sudah dilunasi saat proses berjalan (atau dihapus oleh proses lain yang bersamaan).
  const idDihapus = new Set((dihapus || []).map((d) => d.id));
  const sisa = tagihan.filter((t) => !idDihapus.has(t.id));
  let dipertahankan = new Set();
  if (sisa.length > 0) {
    const { data: lunas, error: errL } = await supabaseAdmin
      .from('outstanding').select('id, referensi_id').in('id', sisa.map((t) => t.id)).eq('status', 'lunas');
    if (errL) return { error: errL.message };
    const refLunas = new Set((lunas || []).map((t) => t.referensi_id));
    const sasaranLunas = sasaran.filter((p) => refLunas.has(p.id));
    if (sasaranLunas.length > 0) { // baru dibayar tepat saat proses: kembalikan, jangan dihukum
      const idLunas = sasaranLunas.map((p) => p.player_id);
      const idLunasMember = idLunas.filter((id) => idMemberAwal.has(id));
      const idDaftarLunas = sasaranLunas.filter((p) => p.status_daftar === 'terdaftar').map((p) => p.id);
      const balik = await Promise.all([
        idDaftarLunas.length > 0 ? supabaseAdmin.from('pendaftaran_member_bulanan').update({ status_daftar: 'terdaftar' }).in('id', idDaftarLunas) : noop,
        idLunasMember.length > 0 ? supabaseAdmin.from('profiles').update({ tipe: 'member' }).in('id', idLunasMember).eq('tipe', 'harian') : noop,
        idLunasMember.length > 0 && idMingguan.length > 0
          ? supabaseAdmin.from('pendaftaran_sesi').update({ tipe_slot: 'member' })
              .in('player_id', idLunasMember).in('sesi_id', idMingguan).eq('tipe_slot', 'harian').in('status_daftar', ['terdaftar', 'waiting_list'])
          : noop,
      ]);
      const galatBalik = balik.find((x) => x.error);
      if (galatBalik) return { error: galatBalik.error.message };
      dipertahankan = new Set(idLunas);
    }
  }

  // Terakhir: tandai sesi ini selesai diproses
  const eAkhir = await tandaiSelesai();
  const hasil = {
    diturunkan: yangMember.filter((x) => !dipertahankan.has(x.id)).map((x) => x.nama).sort(),
    batalNaik: (pemain || []).filter((x) => !idMemberAwal.has(x.id) && !dipertahankan.has(x.id)).map((x) => x.nama).sort(),
  };
  const catatan = [];
  if (dipertahankan.size > 0) {
    const nama = (pemain || []).filter((x) => dipertahankan.has(x.id)).map((x) => x.nama).sort().join(', ');
    catatan.push(`${nama} baru saja dilunasi saat proses berjalan, jadi tetap dipertahankan.`);
  }
  if (eAkhir) catatan.push('Penanda selesai gagal disimpan (' + eAkhir.message + '); aman, akan dicek ulang otomatis.');
  if (catatan.length > 0) hasil.peringatan = catatan.join(' ');
  return hasil;
}

// Dipanggil sebelum bikin sesi baru: pastikan status member sudah rapi. Gak boleh mengganggu proses utama.
export async function prosesSesiTertunggak() {
  try {
    const sekarangIso = new Date().toISOString();

    // Tahap 1: member yang tidak mendaftar
    const { data, error } = await supabaseAdmin
      .from('sesi_member_bulanan').select('*')
      .is('diproses_pada', null).lt('deadline_daftar', sekarangIso);
    if (!error && data && data.length > 0) {
      const urut = [...data].sort((a, b) => a.tahun - b.tahun || a.bulan - b.bulan);
      for (const s of urut.slice(0, -1)) {
        await supabaseAdmin.from('sesi_member_bulanan')
          .update({ diproses_pada: new Date().toISOString() }).eq('id', s.id).is('diproses_pada', null);
      }
      await prosesSesiMember(urut[urut.length - 1]);
    }

    // Tahap 2: yang sudah daftar tapi belum bayar
    const { data: data2, error: error2 } = await supabaseAdmin
      .from('sesi_member_bulanan').select('*').is('diproses_bayar_pada', null);
    const lewatBayar = (data2 || []).filter((x) => new Date(x.deadline_bayar || x.deadline_daftar) < new Date(sekarangIso));
    if (!error2 && lewatBayar.length > 0) {
      const urut2 = [...lewatBayar].sort((a, b) => a.tahun - b.tahun || a.bulan - b.bulan);
      for (const s of urut2.slice(0, -1)) {
        await supabaseAdmin.from('sesi_member_bulanan')
          .update({ diproses_bayar_pada: new Date().toISOString() }).eq('id', s.id).is('diproses_bayar_pada', null);
      }
      await prosesBelumBayar(urut2[urut2.length - 1]);
    }
  } catch (e) { /* abaikan */ }
}

// Tambah SATU peserta ke sesi konfirmasi member (oleh admin, boleh setelah deadline).
// kode: tidak_ada (404) | sudah (400) | harga (400) | simpan (500) | tagihan (500)
export async function tambahPesertaMember(sesi, player_id) {
  const { data: pemain } = await supabaseAdmin.from('profiles').select('id').eq('id', player_id).maybeSingle();
  if (!pemain) return { ok: false, kode: 'tidak_ada', error: 'Pemain tidak ditemukan' };

  const { data: lama } = await supabaseAdmin
    .from('pendaftaran_member_bulanan').select('*')
    .eq('sesi_member_bulanan_id', sesi.id).eq('player_id', player_id).maybeSingle();
  if (lama && lama.status_daftar === 'terdaftar') return { ok: false, kode: 'sudah', error: 'Sudah terdaftar di sesi ini' };

  const tagihan = await hitungTagihanMember(player_id, sesi);
  if (tagihan.error) return { ok: false, kode: 'harga', error: tagihan.error };

  let baru;
  if (lama) {
    const { data } = await supabaseAdmin
      .from('pendaftaran_member_bulanan')
      .update({ status_daftar: 'terdaftar', waktu_daftar: new Date().toISOString() })
      .eq('id', lama.id).select().single();
    baru = data;
  } else {
    const { data } = await supabaseAdmin
      .from('pendaftaran_member_bulanan')
      .insert({ sesi_member_bulanan_id: sesi.id, player_id, status_daftar: 'terdaftar' })
      .select().single();
    baru = data;
  }
  if (!baru) return { ok: false, kode: 'simpan', error: 'Gagal menyimpan pendaftaran' };

  try {
    await buatOutstandingIuran({ pendaftaran: baru, player_id, sesi, nominal: tagihan.nominal, subsidi: tagihan.subsidi });
  } catch (e) {
    if (lama) await supabaseAdmin.from('pendaftaran_member_bulanan').update({ status_daftar: 'batal' }).eq('id', baru.id);
    else await supabaseAdmin.from('pendaftaran_member_bulanan').delete().eq('id', baru.id);
    return { ok: false, kode: 'tagihan', error: 'Gagal membuat tagihan iuran: ' + e.message };
  }
  return { ok: true, nominal: tagihan.nominal, subsidi: tagihan.subsidi };
}

// KOREKSI: keluarkan SATU peserta dari sesi (untuk kesalahan admin). Tagihan yang belum dibayar ikut
// dihapus; yang SUDAH lunas tidak disentuh (harus dikoreksi manual lewat Kas).
export async function koreksiPesertaMember(sesi_id, player_id) {
  const { data: p } = await supabaseAdmin
    .from('pendaftaran_member_bulanan').select('*')
    .eq('sesi_member_bulanan_id', sesi_id).eq('player_id', player_id).eq('status_daftar', 'terdaftar').maybeSingle();
  if (!p) return { ok: false, kode: 'tidak_ada', error: 'Tidak terdaftar di sesi ini' };

  const { data: o } = await supabaseAdmin
    .from('outstanding').select('*')
    .eq('sumber', 'tagihan_bulanan_member').eq('referensi_id', p.id).maybeSingle();
  if (o && o.status === 'lunas') {
    return { ok: false, kode: 'lunas', error: 'Sudah lunas, koreksi tagihannya lewat Kas' };
  }
  if (o) {
    const { error: errO } = await supabaseAdmin.from('outstanding').delete().eq('id', o.id).eq('status', 'belum_lunas');
    if (errO) return { ok: false, kode: 'tagihan', error: errO.message };
  }
  const { error } = await supabaseAdmin.from('pendaftaran_member_bulanan').update({ status_daftar: 'batal' }).eq('id', p.id);
  if (error) return { ok: false, kode: 'simpan', error: error.message };
  return { ok: true };
}
