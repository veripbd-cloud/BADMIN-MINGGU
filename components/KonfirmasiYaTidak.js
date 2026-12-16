import { useEffect } from 'react';

// Popup konfirmasi dengan pilihan "Ya" dan "Tidak". Klik di luar kotak atau tombol Esc sama dengan "Tidak".
export default function KonfirmasiYaTidak({ terbuka, pesan, onYa, onTidak, sibuk = false }) {
  useEffect(() => {
    if (!terbuka) return undefined;
    const tekan = (e) => { if (e.key === 'Escape' && !sibuk) onTidak(); };
    window.addEventListener('keydown', tekan);
    return () => window.removeEventListener('keydown', tekan);
  }, [terbuka, sibuk, onTidak]);

  if (!terbuka) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={() => { if (!sibuk) onTidak(); }}
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, zIndex: 2000, background: '#000000b8', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
    >
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 360, margin: 0 }}>
        <p style={{ margin: '0 0 18px', fontWeight: 600 }}>{pesan}</p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="danger" style={{ flex: 1 }} disabled={sibuk} onClick={onYa}>{sibuk ? 'Menghapus…' : 'Ya'}</button>
          <button type="button" className="secondary" style={{ flex: 1 }} disabled={sibuk} onClick={onTidak}>Tidak</button>
        </div>
      </div>
    </div>
  );
}
