import { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config/api';
import { Users, Search, GraduationCap, Calendar, Quote, Building, MessageCircle, Heart } from 'lucide-react';

function AlumniList() {
  const [alumni, setAlumni] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const response = await fetch(`${API_BASE_URL}/beranda/alumni?search=${encodeURIComponent(search)}`, {
          headers: { 'Accept': 'application/json' },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Server merespons dengan status ${response.status}.`);
        const resData = await response.json();
        setAlumni(Array.isArray(resData.data) ? resData.data : []);
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('Error loading alumni:', err);
        setAlumni([]);
        setError('Daftar alumni belum dapat dimuat. Periksa koneksi lalu coba lagi.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [search]);

  const renderKesanPesan = (text) => {
    if (!text) return null;

    // Replace literal '\n' string escapes with actual newlines
    const cleanText = text.replace(/\\n/g, '\n');

    // Extract Kesan and Pesan sections
    const kesanMatch = cleanText.match(/Kesan:\s*([\s\S]*?)(?=Pesan:|$)/i);
    const pesanMatch = cleanText.match(/Pesan:\s*([\s\S]*)/i);

    const kesanContent = kesanMatch ? kesanMatch[1].trim() : '';
    const pesanContent = pesanMatch ? pesanMatch[1].trim() : '';

    if (kesanContent || pesanContent) {
      return (
        <div className="kp-container">
          {kesanContent && (
            <div className="kp-block kesan-block">
              <div className="kp-header">
                <Heart size={14} className="kp-icon kesan-icon" />
                <span className="kp-label">Kesan</span>
              </div>
              <p className="kp-text">{kesanContent}</p>
            </div>
          )}

          {pesanContent && (
            <div className="kp-block pesan-block">
              <div className="kp-header">
                <MessageCircle size={14} className="kp-icon pesan-icon" />
                <span className="kp-label">Pesan</span>
              </div>
              <p className="kp-text">{pesanContent}</p>
            </div>
          )}
        </div>
      );
    }

    // Default single quote fallback
    return (
      <div className="alumni-quote">
        <Quote size={18} className="quote-icon" />
        <p>"{cleanText}"</p>
      </div>
    );
  };

  return (
    <div className="section-container" id="alumni-magang">
      <div className="section-header">
        <div>
          <span className="section-badge">
            <Users size={14} /> Direktori Alumni Magang
          </span>
          <h2 className="section-title">Daftar Alumni Magang</h2>
          <p className="section-subtitle">Pencarian data alumni beserta pengalaman & masukan selama magang.</p>
        </div>

        <div className="search-form">
          <div className="search-input-wrapper">
            <Search className="search-icon" size={18} />
            <input
              type="text"
              placeholder="Cari nama atau instansi..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
              }}
            />
            {search && (
              <button
                type="button"
                className="btn-clear"
                onClick={() => {
                  setSearch('');
                }}
              >
                &times;
              </button>
            )}
          </div>
        </div>
      </div>

      {loading && <p style={{ textAlign: 'center', color: '#94a3b8' }}>Memuat daftar alumni...</p>}

      {error && <div className="landing-data-error" role="alert">{error}</div>}

      {!loading && !error && alumni.length === 0 ? (
        <div className="shadow-card text-center" style={{ padding: '40px' }}>
          <Users size={40} style={{ color: '#94a3b8', marginBottom: '12px' }} />
          <p>Belum ada data alumni yang ditemukan.</p>
        </div>
      ) : !loading && !error ? (
        <div className="alumni-grid">
          {alumni.map(item => (
            <div key={item.id} className="alumni-card shadow-card">
              <div className="alumni-card-header">
                <div className="alumni-avatar">
                  {item.nama ? item.nama.charAt(0).toUpperCase() : 'A'}
                </div>
                <div>
                  <h4 className="alumni-name">{item.nama}</h4>
                  <div className="alumni-meta">
                    <span>
                      <Building size={14} /> {item.asal_instansi || 'Instansi / Universitas'}
                    </span>
                    {item.jurusan && (
                      <span>
                        <GraduationCap size={14} /> {item.jurusan}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {(item.periode_magang || item.tahun_magang) && (
                <div className="alumni-badge-year">
                  <Calendar size={13} /> {item.periode_magang || item.tahun_magang}
                </div>
              )}

              {renderKesanPesan(item.kesan_pesan)}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default AlumniList;
