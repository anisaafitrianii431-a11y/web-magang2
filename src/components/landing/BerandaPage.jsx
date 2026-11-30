import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config/api';
import ProfilKantor from './ProfilKantor';
import AlumniList from './AlumniList';
import AktivitasPage from './AktivitasPage';
import ListKomentar from './ListKomentar';
import FormKomentar from './FormKomentar';
import { ArrowRight, LayoutDashboard } from 'lucide-react';

function BerandaPage({ token, user, onOpenAuth, activeSection, setActiveSection, onSelectAktivitas, onGoToDashboard }) {
  const [berandaData, setBerandaData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKomentar, setRefreshKomentar] = useState(0);

  useEffect(() => {
    fetch(`${API_BASE_URL}/beranda`, {
      headers: { 'Accept': 'application/json' }
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Server merespons dengan status ${res.status}.`);
        return res.json();
      })
      .then(resData => {
        setBerandaData(resData.data);
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching beranda:', err);
        setError('Sebagian informasi beranda belum dapat dimuat. Silakan muat ulang halaman atau coba lagi nanti.');
        setLoading(false);
      });
  }, []);

  const scrollToElement = (id) => {
    if (setActiveSection) {
      if (id === 'alumni-magang') setActiveSection('alumni');
      if (id === 'aktivitas-magang') setActiveSection('aktivitas');
      if (id === 'komentar-aplikasi') setActiveSection('komentar');
    }
    const elem = document.getElementById(id);
    if (elem) {
      elem.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 20px', color: '#94a3b8' }}>
        Memuat informasi portal magang...
      </div>
    );
  }

  return (
    <div className="beranda-page">
      {error && <div className="landing-data-error" role="alert">{error}</div>}
      {/* Hero Section */}
      <section className="hero-section" id="hero-section">
        <div className="hero-badge">
          <span className="pulse-dot"></span>
          <span>Program Magang & Praktik Kerja Lapangan (PKL)</span>
        </div>

        <div className="hero-brand-showcase">
          <div className="hero-logo-halo"></div>
          <div className="hero-logo-frame">
            <img src="/logo.png" alt="Logo PAM-TECHNO" className="hero-logo-img" />
          </div>
        </div>

        <h1 className="hero-title">
          {berandaData?.profil_kantor?.nama_perusahaan || 'Portal Alumni Magang'}
        </h1>

        <div className="hero-actions">
          {token ? (
            <button
              type="button"
              className="btn btn-primary btn-hero"
              onClick={onGoToDashboard}
              style={{
                background: 'linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%)',
                color: '#ffffff',
                border: 'none',
                boxShadow: '0 4px 16px rgba(79, 70, 229, 0.4)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <LayoutDashboard size={18} />
              <span>Buka Dashboard ({user?.name ? user.name.split(' ')[0] : 'Peserta'})</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-hero"
              onClick={onOpenAuth}
            >
              <span>Daftar / Masuk Magang</span>
              <ArrowRight size={20} />
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-hero"
            onClick={() => scrollToElement('alumni-magang')}
          >
            <span>Lihat Alumni Magang</span>
            <ArrowRight size={20} />
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-hero"
            onClick={() => scrollToElement('aktivitas-magang')}
          >
            <span>Aktivitas Magang</span>
          </button>
        </div>
      </section>

      {/* Render ALL Sections in One Continuous Single Page */}
      <ProfilKantor />
      <AlumniList />
      <AktivitasPage onOpenAuth={onOpenAuth} onSelectAktivitas={onSelectAktivitas} />
      
      <div className="section-container" id="komentar-aplikasi">
        <div className="section-header">
          <div>
            <span className="section-badge">Pengalaman & Feedback</span>
            <h2 className="section-title">Ulasan & Kesan Peserta Magang</h2>
          </div>
        </div>
        <div className="komentar-wrapper">
          <FormKomentar
            onCommentAdded={() => setRefreshKomentar(prev => prev + 1)}
            onOpenAuth={onOpenAuth}
          />
          <ListKomentar refreshTrigger={refreshKomentar} />
        </div>
      </div>
    </div>
  );
}

export default BerandaPage;
