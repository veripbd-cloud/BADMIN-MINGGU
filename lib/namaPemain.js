// Nama pemain di lapangan dan antrian: GRADE + titik + spasi + NAMA (huruf besar). Contoh: grade A, "tjong" -> "A. TJONG".
export function namaDenganGrade(nama, grade) {
  const n = String(nama || '').trim().toUpperCase();
  return grade ? `${grade}. ${n}` : n;
}

// p = baris pendaftaran_sesi. Pemain berakun: grade dari profil. Guest/pemain baru: grade yang diisi admin (grade_guest).
export function namaLapangan(p, profiles) {
  const akun = profiles[p.player_id];
  const nama = akun?.nama || p.nama_guest || 'Guest';
  const grade = akun ? akun.grade : p.grade_guest;
  return namaDenganGrade(nama, grade);
}
