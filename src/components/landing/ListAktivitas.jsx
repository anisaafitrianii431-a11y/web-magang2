import { useEffect, useState } from 'react';
import { Calendar, MapPin, User, MessageSquare, ArrowRight, Activity, Search, Video } from 'lucide-react';
import { API_BASE_URL } from '../../config/api';
import { getYouTubeVideoId } from '../../utils/youtube';
import YoutubeActivityPlayer from './YoutubeActivityPlayer';

const formatTanggalAktivitas = (value) => {
  if (!value) return 'Tanggal belum tersedia';
  const datePart = String(value).slice(0, 10);
  const date = new Date(`${datePart}T00:00:00`);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
};

function AktivitasCard({ item, onSelectAktivitas }) {
  const [imgFailed, setImgFailed] = useState(false);

  const getImageUrl = (photo) => {
    if (!photo) return null;
    if (/^https?:\/\//i.test(photo)) return photo;
    const baseUrl = (API_BASE_URL).replace(/\/api\/?$/, '');
    if (photo.startsWith('/')) return `${baseUrl}${photo}`;
    return `${baseUrl}/${photo}`;
  };

  const imgUrl = getImageUrl(item.foto_url || item.foto);
  const rawVideoUrl = String(item.video || item.video_url || '').trim();
  const youtubeVideo = Boolean(getYouTubeVideoId(rawVideoUrl));
  const videoUrl = youtubeVideo ? '' : getImageUrl(rawVideoUrl);
  const hasVideo = youtubeVideo || Boolean(videoUrl);

  return (
    <div className="aktivitas-card shadow-card">
      {((imgUrl && !imgFailed) || hasVideo) ? (
        <div className="aktivitas-card-img" style={{ position: 'relative' }}>
          {youtubeVideo ? (
            <YoutubeActivityPlayer url={rawVideoUrl} title={item.judul} className="aktivitas-card-youtube" />
          ) : imgUrl && !imgFailed ? (
            <img
              src={imgUrl}
              alt={item.judul}
              onError={() => setImgFailed(true)}
            />
          ) : (
            <video
              src={videoUrl}
              aria-label={`Video dokumentasi ${item.judul}`}
              controls
              preload="metadata"
              playsInline
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          )}
          {hasVideo && imgUrl && !imgFailed && !youtubeVideo && (
            <span style={{
              position: 'absolute',
              top: '10px',
              right: '10px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 10px',
              borderRadius: '20px',
              background: 'rgba(15, 23, 42, 0.85)',
              color: '#ffffff',
              fontSize: '0.75rem',
              fontWeight: '700',
            }}>
              <Video size={12} /> Ada Video
            </span>
          )}
        </div>
      ) : null}
      <div className="aktivitas-card-content">
        <div className="aktivitas-meta-row">
          <span className="aktivitas-author">
            <User size={14} />
            {item.user?.name || 'Admin / Peserta'}
          </span>
          <span className="aktivitas-date">
            <Calendar size={14} />
            {formatTanggalAktivitas(item.tanggal)}
          </span>
        </div>

        <h3 className="aktivitas-card-title">{item.judul}</h3>

        {item.lokasi && (
          <p className="aktivitas-location">
            <MapPin size={14} />
            {item.lokasi}
          </p>
        )}

        <p className="aktivitas-card-desc">
          {item.deskripsi?.length > 120
            ? `${item.deskripsi.substring(0, 120)}...`
            : item.deskripsi}
        </p>

        <div className="aktivitas-card-footer">
          <button
            type="button"
            className="komentar-badge-btn"
            onClick={() => onSelectAktivitas && onSelectAktivitas(item.id)}
            title="Lihat Komentar & Detail"
          >
            <MessageSquare size={15} />
            <span>{item.komentar_count ?? item.komentar?.length ?? 0} Komentar</span>
          </button>

          <button
            type="button"
            className="btn-detail-link"
            onClick={() => onSelectAktivitas && onSelectAktivitas(item.id)}
          >
            <span>Detail</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function ListAktivitas({ onSelectAktivitas }) {
  const [aktivitas, setAktivitas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    fetch(`${API_BASE_URL}/aktivitas`, {
      headers: { 'Accept': 'application/json' }
    })
      .then(res => {
        if (!res.ok) throw new Error('Gagal mengambil data aktivitas');
        return res.json();
      })
      .then(result => {
        setAktivitas(result.data || []);
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching aktivitas:', err);
        setError(err.message);
        setLoading(false);
      });
  }, []);

  const filteredAktivitas = aktivitas.filter(item => {
    const q = searchQuery.toLowerCase();
    return (
      item.judul?.toLowerCase().includes(q) ||
      item.deskripsi?.toLowerCase().includes(q) ||
      item.user?.name?.toLowerCase().includes(q)
    );
  });

  if (loading) {
    return (
      <div className="aktivitas-loading">
        <div className="spinner"></div>
        <p>Memuat daftar aktivitas magang...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="aktivitas-error shadow-card">
        <p>⚠️ {error}</p>
        <button onClick={() => window.location.reload()} className="btn btn-secondary">
          Coba Lagi
        </button>
      </div>
    );
  }

  return (
    <div className="list-aktivitas-wrapper">
      <div className="search-filter-bar">
        <div className="search-input-wrapper">
          <Search size={18} className="search-icon" />
          <input
            type="text"
            placeholder="Cari aktivitas, judul, atau nama peserta..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button className="btn-clear" onClick={() => setSearchQuery('')}>
              &times;
            </button>
          )}
        </div>
      </div>

      {filteredAktivitas.length === 0 ? (
        <div className="empty-state shadow-card">
          <Activity size={48} className="empty-icon" />
          <h3>Belum Ada Aktivitas</h3>
          <p>Aktivitas magang tidak ditemukan atau belum ada data yang diunggah.</p>
        </div>
      ) : (
        <div className="aktivitas-grid">
          {filteredAktivitas.map(item => (
            <AktivitasCard
              key={item.id}
              item={item}
              onSelectAktivitas={onSelectAktivitas}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default ListAktivitas;
