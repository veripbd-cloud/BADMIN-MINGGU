// Daftar lapangan sesi mingguan. Disimpan di Pengaturan (daftar_lapangan = teks JSON) dan DISALIN ke tiap sesi
// saat sesi dibuat (kolom sesi.daftar_lapangan), jadi mengubah pengaturan tidak mengubah sesi yang sudah ada.
export const LAPANGAN_BAWAAN = ['A6', 'A7', 'A9', 'A10'];
export const LAPANGAN_MAKS = 12;
export const NAMA_LAPANGAN_MAKS = 20;

function keArray(nilai) {
  try {
    const arr = typeof nilai === 'string' ? JSON.parse(nilai) : nilai;
    return Array.isArray(arr) ? arr : null;
  } catch (e) {
    return null;
  }
}

// Nama yang dipakai di layar lapangan: yang kosong dibuang; kalau tidak ada sama sekali, pakai bawaan
export function bacaDaftarLapangan(nilai) {
  const arr = keArray(nilai);
  if (arr) {
    const bersih = arr.map((x) => String(x ?? '').trim()).filter(Boolean);
    if (bersih.length > 0) return bersih;
  }
  return [...LAPANGAN_BAWAAN];
}

// Untuk formulir pengaturan: apa adanya (boleh ada yang masih kosong), bawaan kalau belum pernah disimpan
export function daftarLapanganUntukForm(nilai) {
  const arr = keArray(nilai);
  if (arr && arr.length > 0) return arr.map((x) => String(x ?? ''));
  return [...LAPANGAN_BAWAAN];
}

// Cek sebelum disimpan. Mengembalikan pesan kesalahan, atau null kalau sudah benar.
export function cekDaftarLapangan(jumlah, nama) {
  const n = Number(jumlah);
  if (!Number.isInteger(n) || n < 1 || n > LAPANGAN_MAKS) return `Jumlah lapangan harus angka 1 sampai ${LAPANGAN_MAKS}.`;
  if (!Array.isArray(nama) || nama.length !== n) return 'Jumlah nama lapangan harus sama dengan Jumlah Lapangan.';
  const sudah = new Set();
  for (let i = 0; i < n; i += 1) {
    const v = String(nama[i] ?? '').trim();
    if (!v) return `Nama Lapangan ${i + 1} belum diisi.`;
    if (v.length > NAMA_LAPANGAN_MAKS) return `Nama Lapangan ${i + 1} terlalu panjang (maksimal ${NAMA_LAPANGAN_MAKS} huruf).`;
    const kunci = v.toLowerCase();
    if (sudah.has(kunci)) return `Nama lapangan "${v}" dipakai dua kali.`;
    sudah.add(kunci);
  }
  return null;
}
