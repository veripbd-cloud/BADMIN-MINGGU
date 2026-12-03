import { susunDuaKolom } from '../lib/aksiPeserta';

// Potongan tampilan bersama untuk daftar dengan kotak centang ala Gmail

// Kotak centang digambar sendiri (bukan <input>) karena gaya input global akan merusak bentuknya
export function KotakCentang({ aktif }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: 18, height: 18, flex: 'none', borderRadius: 5,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        border: `1.5px solid ${aktif ? '#e8b64c' : '#ffffff66'}`,
        background: aktif ? '#e8b64c' : 'transparent',
        color: '#000', fontSize: 12, fontWeight: 700, lineHeight: 1,
        transition: 'background 0.15s, border-color 0.15s',
      }}
    >
      {aktif ? '✓' : ''}
    </span>
  );
}

// Bilah di atas daftar: "pilih semua" + ringkasan di kiri, tombol aksi (children) di kanan
export function BilahAksi({ semuaTerpilih, onToggleSemua, ringkasan, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '6px 2px 10px', marginBottom: 6, borderBottom: '1px solid #ffffff1a' }}>
      <div
        role="checkbox"
        aria-checked={semuaTerpilih}
        onClick={onToggleSemua}
        style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', userSelect: 'none' }}
      >
        <KotakCentang aktif={semuaTerpilih} />
        <span className="subtle" style={{ fontSize: 11 }}>{ringkasan}</span>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>{children}</div>
    </div>
  );
}

// Satu baris yang bisa dipilih (seluruh baris bisa diklik); yang dipilih bercetak tebal + warna emas
export function BarisPilih({ label, subteks, kanan, warnaKanan, terpilih, bisaPilih, onToggle, garis = '#ffffff33', redup = false }) {
  return (
    <div
      role={bisaPilih ? 'checkbox' : undefined}
      aria-checked={bisaPilih ? terpilih : undefined}
      onClick={bisaPilih ? onToggle : undefined}
      style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '8px 12px', marginBottom: 6, borderRadius: 10,
        border: `1px solid ${terpilih ? '#e8b64c' : '#ffffff1a'}`,
        borderLeft: `3px solid ${terpilih ? '#e8b64c' : garis}`,
        background: terpilih ? '#e8b64c26' : 'var(--card-bg)',
        cursor: bisaPilih ? 'pointer' : 'default',
        opacity: redup && !terpilih ? 0.7 : 1,
        userSelect: 'none',
        transition: 'background 0.15s, border-color 0.15s',
      }}
    >
      {bisaPilih && <KotakCentang aktif={terpilih} />}
      <div style={{ flex: '1 1 auto', minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: terpilih ? 700 : 500, color: terpilih ? '#e8b64c' : undefined }}>{label}</div>
        {subteks && <div className="subtle" style={{ fontSize: 11 }}>{subteks}</div>}
      </div>
      {kanan && <span style={{ marginLeft: 'auto', fontSize: 11, textAlign: 'right', color: warnaKanan || 'var(--muted)' }}>{kanan}</span>}
    </div>
  );
}

// Baris ringkas: kotak centang + nama saja (untuk tata letak dua kolom)
export function BarisKompak({ label, terpilih, bisaPilih, onToggle, garis = '#ffffff33', redup = false }) {
  return (
    <div
      role={bisaPilih ? 'checkbox' : undefined}
      aria-checked={bisaPilih ? terpilih : undefined}
      onClick={bisaPilih ? onToggle : undefined}
      title={label}
      style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '6px 8px', marginBottom: 5, borderRadius: 8,
        border: `1px solid ${terpilih ? '#e8b64c' : '#ffffff1a'}`,
        borderLeft: `3px solid ${terpilih ? '#e8b64c' : garis}`,
        background: terpilih ? '#e8b64c26' : 'var(--card-bg)',
        cursor: bisaPilih ? 'pointer' : 'default',
        opacity: redup && !terpilih ? 0.7 : 1,
        userSelect: 'none',
        transition: 'background 0.15s, border-color 0.15s',
      }}
    >
      {bisaPilih && <KotakCentang aktif={terpilih} />}
      <span style={{
        flex: 1, minWidth: 0, fontSize: 12, fontWeight: terpilih ? 700 : 500,
        color: terpilih ? '#e8b64c' : undefined,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>{label}</span>
    </div>
  );
}

// Daftar bergrup dalam dua kolom: kiri diisi dulu (15 per kolom), sisanya ke kanan
export function DuaKolom({ grup, renderBaris, perKolom = 15 }) {
  const kolom = susunDuaKolom(grup, perKolom);
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      {kolom.map((isi, idx) => (
        <div key={idx} style={{ flex: '1 1 0', minWidth: 0 }}>
          {isi.map((e, i) =>
            e.tipe === 'judul' ? (
              <p key={`j${i}`} className="subtle" style={{ fontSize: 11, fontWeight: 600, margin: i === 0 ? '0 0 6px' : '12px 0 6px' }}>
                {e.g.judul} ({e.g.data.length}){e.lanjutan ? ' · lanjutan' : ''}
              </p>
            ) : (
              <div key={e.item.id}>{renderBaris(e.item, e.g)}</div>
            )
          )}
        </div>
      ))}
    </div>
  );
}
