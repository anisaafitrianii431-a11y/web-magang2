import { useState } from 'react';
import { LogIn, UserCheck, LogOut, Home, Building2, Users, Activity, MessageSquare, Menu, X } from 'lucide-react';
import { API_BASE_URL } from '../../config/api';

function Navbar({ activeSection, setActiveSection, user, token, onOpenAuth, onLogout, onGoToDashboard }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const scrollToSection = (sectionId) => {
    setMobileMenuOpen(false);
    setActiveSection(sectionId);
    if (sectionId === 'auth') return;
    
    const idMap = {
      beranda: 'hero-section',
      profil: 'profil-kantor',
      alumni: 'alumni-magang',
      aktivitas: 'aktivitas-magang',
      komentar: 'komentar-aplikasi'
    };

    const targetId = idMap[sectionId] || sectionId;
    const element = document.getElementById(targetId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <nav className="main-navbar">
      <div className="nav-container">
        <button type="button" className="nav-brand" onClick={() => scrollToSection('beranda')} aria-label="Kembali ke Beranda">
          <div className="brand-logo">
            <img src="/logo.png" alt="Logo PAM-TECHNO" style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '50%' }} />
          </div>
          <div className="brand-text">
            <span className="brand-title">PAM-TECHNO</span>
            <span className="brand-sub">PORTAL MAGANG</span>
          </div>
        </button>

        <button
          type="button"
          className="nav-mobile-toggle"
          aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
          aria-expanded={mobileMenuOpen}
          aria-controls="landing-navigation"
          onClick={() => setMobileMenuOpen((open) => !open)}
        >
          {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>

        <div id="landing-navigation" className={`nav-links${mobileMenuOpen ? ' nav-links-open' : ''}`}>
          <button
            type="button"
            className={`nav-item ${activeSection === 'beranda' ? 'active' : ''}`}
            onClick={() => scrollToSection('beranda')}
          >
            <Home size={16} />
            <span>Beranda</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeSection === 'profil' ? 'active' : ''}`}
            onClick={() => scrollToSection('profil')}
          >
            <Building2 size={16} />
            <span>Profil Kantor</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeSection === 'alumni' ? 'active' : ''}`}
            onClick={() => scrollToSection('alumni')}
          >
            <Users size={16} />
            <span>Alumni</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeSection === 'aktivitas' ? 'active' : ''}`}
            onClick={() => scrollToSection('aktivitas')}
          >
            <Activity size={16} />
            <span>Aktivitas</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeSection === 'komentar' ? 'active' : ''}`}
            onClick={() => scrollToSection('komentar')}
          >
            <MessageSquare size={16} />
            <span>Ulasan</span>
          </button>
        </div>

        <div className="nav-auth" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {token ? (
            <div className="user-menu">
              <button
                type="button"
                className="btn-user-profile"
                onClick={() => {
                  setMobileMenuOpen(false);
                  (onGoToDashboard || (() => setActiveSection('auth')))();
                }}
                title="Kembali ke Dashboard Peserta"
              >
                <div className="nav-avatar" style={{ overflow: 'hidden' }}>
                  {user?.foto ? (
                    <img 
                      src={user.foto.startsWith('data:') || /^https?:\/\//i.test(user.foto) ? user.foto : `${(API_BASE_URL).replace(/\/api\/?$/, '')}/storage/${String(user.foto).replace(/^\/+/, '').replace(/^storage\//, '')}`}
                      alt="Avatar" 
                      style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                      onError={(e) => {
                        const fallback = `/storage/${String(user?.foto || '').replace(/^\/+/, '').replace(/^storage\//, '')}`;
                        if (e.currentTarget.dataset.triedRelative !== 'true' && e.currentTarget.src !== window.location.origin + fallback) {
                          e.currentTarget.dataset.triedRelative = 'true';
                          e.currentTarget.src = fallback;
                        } else {
                          e.currentTarget.style.display = 'none';
                        }
                      }}
                    />
                  ) : (user?.name || user?.nama) ? (
                    (user.name || user.nama).trim().charAt(0).toUpperCase()
                  ) : (
                    <UserCheck size={16} />
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', lineHeight: 1.2 }}>
                  <span className="nav-username">{user?.name || user?.nama || 'Peserta'}</span>
                  <span style={{ fontSize: '10.5px', color: '#818cf8', fontWeight: 600 }}>Ke Dashboard →</span>
                </div>
              </button>
              <button type="button" className="btn-icon-logout" onClick={() => { setMobileMenuOpen(false); onLogout(); }} title="Keluar">
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-nav-login" aria-label="Masuk atau daftar" onClick={() => { setMobileMenuOpen(false); onOpenAuth(); }}>
              <LogIn size={16} />
              <span>Masuk / Daftar</span>
            </button>
          )}
        </div>
      </div>
    </nav>
  );
}

export default Navbar;
