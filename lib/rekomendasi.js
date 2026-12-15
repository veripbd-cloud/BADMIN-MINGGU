// Rekomendasi pemain untuk satu game (2 lawan 2), dihitung di browser admin dari antrian + riwayat pasangan.
//  - Random     : tiap tim berisi 2 pemain dengan LEVEL SAMA (AA, BB, atau CC)
//  - Random Mix : tiap tim berisi 2 pemain dengan LEVEL BEDA (AB, AC, atau BC)
// Selama masih ada kemungkinan pasangan yang belum pernah jadi partner, pasangan yang sama TIDAK dipilih lagi.
// Kalau kemungkinan itu sudah habis, baru dipilih yang paling jarang jadi partner (artinya partner bisa berulang).
// Urutan antrian tetap diutamakan, tapi boleh dilompati supaya partner tidak berulang.
const NILAI = { A: 3, B: 2, C: 1 };
const kunci = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// baris game_pemain {game_id, pendaftaran_sesi_id, tim} -> [[idA, idB, berapaKali], ...]
export function susunPasangan(baris) {
  const timGame = {};
  (baris || []).forEach((b) => {
    if (!b.tim || !b.pendaftaran_sesi_id) return;
    const k = `${b.game_id}:${b.tim}`;
    if (!timGame[k]) timGame[k] = [];
    timGame[k].push(b.pendaftaran_sesi_id);
  });
  const hitung = {};
  Object.values(timGame).forEach((anggota) => {
    if (anggota.length !== 2 || anggota[0] === anggota[1]) return;
    const k = kunci(anggota[0], anggota[1]);
    hitung[k] = (hitung[k] || 0) + 1;
  });
  return Object.entries(hitung).map(([k, kali]) => { const [a, b] = k.split('|'); return [a, b, kali]; });
}

// antrian: [{ id, level }] urut dari yang paling lama menunggu. pasangan: dari susunPasangan.
// Mengembalikan { ok: true, tim1: [id, id], tim2: [id, id], ulang, catatan } atau { ok: false, alasan }.
export function rekomendasiGame({ antrian, pasangan = [], mode, ukuranPool = 16, acak = Math.random }) {
  const jenis = mode === 'mix' ? 'mix' : 'random';
  const kenal = (antrian || []).filter((p) => NILAI[p.level]);
  const tanpaLevel = (antrian || []).length - kenal.length;
  if (kenal.length < 4) {
    if ((antrian || []).length < 4) return { ok: false, alasan: 'Pemain di antrian kurang dari 4.' };
    return { ok: false, alasan: `Pemain yang punya Level di antrian kurang dari 4 (${tanpaLevel} belum punya Level, isi di Kelola User).` };
  }

  const pool = kenal.slice(0, ukuranPool);
  const riwayat = new Map();
  pasangan.forEach(([a, b, kali]) => riwayat.set(kunci(a, b), kali || 1));
  const sudah = (x, y) => riwayat.get(kunci(x.id, y.id)) || 0;
  const cocok = (x, y) => (jenis === 'random' ? x.level === y.level : x.level !== y.level);
  const kuat = (x, y) => NILAI[x.level] + NILAI[y.level];

  const kandidat = [];
  const potong = [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]];
  for (let i = 0; i < pool.length; i += 1) {
    for (let j = i + 1; j < pool.length; j += 1) {
      for (let k = j + 1; k < pool.length; k += 1) {
        for (let l = k + 1; l < pool.length; l += 1) {
          const g = [pool[i], pool[j], pool[k], pool[l]];
          potong.forEach((s) => {
            const t1 = [g[s[0]], g[s[1]]];
            const t2 = [g[s[2]], g[s[3]]];
            if (!cocok(t1[0], t1[1]) || !cocok(t2[0], t2[1])) return;
            kandidat.push({
              t1, t2, indeks: i + j + k + l,
              ulang: sudah(t1[0], t1[1]) + sudah(t2[0], t2[1]),
              selisih: Math.abs(kuat(t1[0], t1[1]) - kuat(t2[0], t2[1])),
            });
          });
        }
      }
    }
  }
  if (kandidat.length === 0) {
    return { ok: false, alasan: jenis === 'random'
      ? 'Belum ada 2 pasang pemain dengan level sama (AA, BB, atau CC) di antrian.'
      : 'Belum ada 2 pasang pemain dengan level beda (AB, AC, atau BC) di antrian.' };
  }

  // 1) paling sedikit pasangan yang pernah jadi partner  2) tim paling seimbang (toleransi 1)  3) acak, condong ke antrian depan
  const minUlang = Math.min(...kandidat.map((c) => c.ulang));
  let sisa = kandidat.filter((c) => c.ulang === minUlang);
  const minSelisih = Math.min(...sisa.map((c) => c.selisih));
  sisa = sisa.filter((c) => c.selisih <= minSelisih + 1);
  const minIndeks = Math.min(...sisa.map((c) => c.indeks));
  const bobot = sisa.map((c) => 1 / (1 + (c.indeks - minIndeks)));
  let sisaBobot = acak() * bobot.reduce((a, b) => a + b, 0);
  let terpilih = sisa[sisa.length - 1];
  for (let n = 0; n < sisa.length; n += 1) {
    sisaBobot -= bobot[n];
    if (sisaBobot <= 0) { terpilih = sisa[n]; break; }
  }

  return {
    ok: true,
    tim1: terpilih.t1.map((p) => p.id),
    tim2: terpilih.t2.map((p) => p.id),
    ulang: minUlang,
    catatan: minUlang > 0 ? 'Kemungkinan partner baru sudah habis, jadi ada pasangan yang pernah main bareng.' : '',
  };
}
