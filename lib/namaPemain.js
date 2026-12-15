// Nama pemain di lapangan dan antrian: LEVEL + titik + spasi + NAMA (huruf besar). Contoh: level A, "tjong" -> "A. TJONG".
export function namaDenganLevel(nama, level) {
  const n = String(nama || '').trim().toUpperCase();
  return level ? `${level}. ${n}` : n;
}

// Level pemain: pemain berakun = Level Final di Kelola User; pemain baru (tanpa akun) = level yang diisi admin saat menambahkan.
// p = baris pendaftaran_sesi.
export function levelPemain(p, profiles) {
  const akun = p.player_id ? profiles[p.player_id] : null;
  return (akun ? akun.level_final : p.grade_guest) || null;
}

export function namaLapangan(p, profiles) {
  const akun = p.player_id ? profiles[p.player_id] : null;
  const nama = akun?.nama || p.nama_guest || 'Guest';
  return namaDenganLevel(nama, levelPemain(p, profiles));
}
