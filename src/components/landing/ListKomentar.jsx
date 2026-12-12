import { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config/api';
import { Star, User } from 'lucide-react';

function ListKomentar({ refreshTrigger }) {
  const [komentarList, setKomentarList] = useState([]);
  const [avgRating, setAvgRating] = useState(5.0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      setLoading(true);
      setError('');
      fetch(`${API_BASE_URL}/komentar`, {
        headers: { 'Accept': 'application/json' },
        signal: controller.signal,
      })
        .then((res) => {
          if (!res.ok) throw new Error(`Server merespons dengan status ${res.status}.`);
          return res.json();
        })
        .then(result => {
          setKomentarList(Array.isArray(result.data) ? result.data : []);
          setAvgRating(result.avg_rating ?? 5.0);
        })
        .catch(err => {
          if (err.name === 'AbortError') return;
          console.error('Error fetching komentar:', err);
          setKomentarList([]);
          setError('Ulasan belum dapat dimuat. Silakan coba lagi nanti.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 0);
    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [refreshTrigger]);

  return (
    <div className="komentar-list shadow-card">
      <h3>
        Komentar & Ulasan Pengguna ({avgRating} ⭐)
      </h3>

      {loading ? (
        <p className="no-comments">Memuat ulasan pengguna...</p>
      ) : error ? (
        <p className="landing-data-error" role="alert">{error}</p>
      ) : komentarList.length === 0 ? (
        <p className="no-comments">Belum ada komentar atau ulasan pengguna.</p>
      ) : (
        <div className="reviews-scroll">
          {komentarList.map(item => (
            <div key={item.id} className="review-card">
              <div className="review-header">
                <div className="user-info">
                  <div className="small-avatar">
                    <User size={16} />
                  </div>
                  <div>
                    <span className="user-name">
                      {item.user?.name
                        || (item.nama_pengguna && item.nama_pengguna !== 'Pengguna App' ? item.nama_pengguna : null)
                        || item.user?.email
                        || item.email
                        || item.nama_pengguna
                        || 'Pengguna App'}
                    </span>
                    <span className="review-date">
                      {item.created_at ? new Date(item.created_at).toLocaleDateString('id-ID') : 'Terbaru'}
                    </span>
                  </div>
                </div>

                <div className="stars-badge">
                  {[1, 2, 3, 4, 5].map(star => (
                    <Star
                      key={star}
                      size={14}
                      className={item.rating >= star ? 'star-filled' : 'star-empty'}
                    />
                  ))}
                </div>
              </div>
              <p className="review-text">"{item.komentar}"</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default ListKomentar;
