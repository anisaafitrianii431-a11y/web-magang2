import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../services/api';
import Sidebar from '../components/Sidebar';
import Navbar from '../components/Navbar';
import LaporanMagangPage from './LaporanMagangPage';
import PenilaianPage from './PenilaianPage';
import RekapitulasiPage from './RekapitulasiPage';
import UploadLaporanModal from '../components/UploadLaporanModal';
import RevisiModal from '../components/RevisiModal';
import DetailModal from '../components/DetailModal';
import FinalisasiLaporanModal from '../components/FinalisasiLaporanModal';
import { getStoredUser, normalizeRole } from '../utils/auth';
import '../App.css';

const laporanEndpoint = '/v1/laporan-magang';

function getApiError(error, fallback) {
  const validationErrors = error.response?.data?.errors;
  if (validationErrors) return Object.values(validationErrors).flat().join(' ');
  return error.response?.data?.message || fallback;
}

function LaporanModule() {
  const location = useLocation();
  const navigate = useNavigate();
  const currentUser = getStoredUser();
  const normalizedRole = normalizeRole(currentUser?.role);
  // Admin dan pembimbing sama-sama mengelola laporan; peserta hanya mengirim laporan.
  const currentRole = ['admin', 'pembimbing'].includes(normalizedRole) ? 'pembimbing' : 'anak_magang';
  const [laporanList, setLaporanList] = useState([]);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedLaporan, setSelectedLaporan] = useState(null);
  const [isRevisiOpen, setIsRevisiOpen] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isFinalizationOpen, setIsFinalizationOpen] = useState(false);
  const [finalizationError, setFinalizationError] = useState('');
  const [apiError, setApiError] = useState('');
  const [revisiError, setRevisiError] = useState('');
  const [assessmentError, setAssessmentError] = useState('');
  const [statusError, setStatusError] = useState('');

  const fetchLaporan = useCallback(async () => {
    try {
      const response = await api.get(laporanEndpoint);
      const data = Array.isArray(response.data) ? response.data : response.data?.data;
      if (!Array.isArray(data)) {
        throw new Error('Format data laporan dari server tidak valid.');
      }

      setLaporanList(data);
      setApiError('');
    } catch (error) {
      setApiError(getApiError(
        error,
        error.message || 'Tidak dapat terhubung ke server untuk mengambil laporan magang.'
      ));
    }
  }, []);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') fetchLaporan();
    };

    const initialRefresh = window.setTimeout(fetchLaporan, 0);
    const refreshInterval = window.setInterval(refreshWhenVisible, 30000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(refreshInterval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [fetchLaporan, location.pathname]);

  const handleUpload = async (laporan) => {
    setIsSaving(true);
    setApiError('');

    try {
      const response = await api.post(laporanEndpoint, laporan, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setLaporanList((items) => [response.data.data, ...items]);
      await fetchLaporan();
      return true;
    } catch (error) {
      console.error('Gagal menyimpan laporan:', error);
      setApiError(error.response?.status >= 500
        ? 'Laporan gagal disimpan. Silakan coba lagi.'
        : getApiError(error, 'Laporan gagal disimpan. Periksa koneksi server.'));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitPenilaian = async (penilaian) => {
    setIsSaving(true);
    setAssessmentError('');

    try {
      await api.post('/v1/penilaian', penilaian);
      return true;
    } catch (error) {
      setAssessmentError(getApiError(error, 'Penilaian gagal disimpan ke database.'));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitRevisi = async (idLaporan, revisi) => {
    setIsSaving(true);
    setRevisiError('');

    try {
      const response = await api.post(`${laporanEndpoint}/${idLaporan}/revisi`, revisi);
      const savedRevisi = response.data.data.revisi;
      setLaporanList((items) => items.map((item) => item.id_laporan === idLaporan
        ? {
            ...item,
            status_laporan: response.data.data.laporan.status_laporan,
            riwayat_revisi: [savedRevisi, ...(item.riwayat_revisi || [])],
          }
        : item));
      return true;
    } catch (error) {
      setRevisiError(getApiError(error, 'Revisi gagal disimpan ke database.'));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitStatus = async (idLaporan, statusLaporan, catatanRevisi) => {
    setIsSaving(true);
    setStatusError('');

    try {
      const response = await api.post(`${laporanEndpoint}/${idLaporan}/review`, {
        status_laporan: statusLaporan,
        catatan_revisi: statusLaporan === 'Revisi' ? catatanRevisi : null,
      });
      const updatedReport = response.data.data;
      setLaporanList((items) => items.map((item) => item.id_laporan === idLaporan
        ? { ...item, ...updatedReport }
        : item));
      setSelectedLaporan((item) => item?.id_laporan === idLaporan
        ? { ...item, ...updatedReport }
        : item);
      return true;
    } catch (error) {
      setStatusError(getApiError(error, 'Status laporan gagal disimpan.'));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveFinalPdf = async (file) => {
    setIsSaving(true);
    setFinalizationError('');

    try {
      const response = await api.post(`${laporanEndpoint}/${selectedLaporan.id_laporan}/final-pdf`, file, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const updatedReport = response.data?.data;
      if (updatedReport) {
        setSelectedLaporan((item) => item?.id_laporan === updatedReport.id_laporan
          ? { ...item, ...updatedReport }
          : item);
      }
      await fetchLaporan();
      return true;
    } catch (error) {
      setFinalizationError(getApiError(error, 'PDF final gagal disimpan.'));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (idLaporan) => {
    if (!window.confirm('Hapus laporan ini secara permanen? Laporan juga akan hilang dari daftar pembimbing.')) return;
    setApiError('');

    try {
      await api.delete(`${laporanEndpoint}/${idLaporan}`);
      setLaporanList((items) => items.filter((item) => item.id_laporan !== idLaporan));
    } catch (error) {
      setApiError(getApiError(error, 'Laporan gagal dihapus dari database.'));
    }
  };

  const activeView = location.pathname === '/laporan/penilaian'
    ? 'penilaian'
    : location.pathname === '/laporan/rekapitulasi'
      ? 'rekapitulasi'
      : 'laporan';

  return (
    <div className={`layout report-module ${currentRole === 'anak_magang' ? 'participant-panel' : ''}`}>
      <Sidebar />
      <div className="content">
        <Navbar />
        <main className={`main report-main ${currentRole === 'anak_magang' ? 'participant-page-container' : ''}`}>
          {apiError && <p className="report-error" role="alert">{apiError}</p>}
          {activeView === 'laporan' ? (
            <LaporanMagangPage
              laporanList={laporanList}
              currentRole={currentRole}
              currentUserName={currentUser?.name || currentUser?.nama || 'Peserta Magang'}
              onOpenUpload={() => {
                setApiError('');
                setIsUploadOpen(true);
              }}
              onOpenRevisi={(laporan) => {
                setSelectedLaporan(laporan);
                setRevisiError('');
                setIsRevisiOpen(true);
              }}
              onOpenDetail={(laporan) => {
                setSelectedLaporan(laporan);
                setStatusError('');
                setIsDetailOpen(true);
              }}
              onOpenFinalize={(laporan) => {
                setSelectedLaporan(laporan);
                setFinalizationError('');
                setIsFinalizationOpen(true);
              }}
              onDelete={handleDelete}
            />
          ) : activeView === 'penilaian' ? (
            <PenilaianPage
              onSubmit={handleSubmitPenilaian}
              isSaving={isSaving}
              submitError={assessmentError}
            />
          ) : (
            <RekapitulasiPage />
          )}
        </main>
      </div>
      <UploadLaporanModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onSubmit={handleUpload}
        isSubmitting={isSaving}
        submitError={apiError}
      />
      {isRevisiOpen && selectedLaporan && (
        <RevisiModal
          key={selectedLaporan.id_laporan}
          isOpen={isRevisiOpen}
          onClose={() => setIsRevisiOpen(false)}
          laporan={selectedLaporan}
          onSubmit={handleSubmitRevisi}
          isSubmitting={isSaving}
          submitError={revisiError}
        />
      )}
      {isDetailOpen && selectedLaporan && (
        <DetailModal
          key={selectedLaporan.id_laporan}
          isOpen={isDetailOpen}
          onClose={() => setIsDetailOpen(false)}
          laporan={selectedLaporan}
          canModerate={currentRole === 'pembimbing'}
          onSubmitStatus={handleSubmitStatus}
          onOpenFinalize={(laporan) => {
            setSelectedLaporan(laporan);
            setFinalizationError('');
            setIsDetailOpen(false);
            setIsFinalizationOpen(true);
          }}
          onOpenAssessment={(laporan) => {
            setIsDetailOpen(false);
            navigate('/laporan/penilaian', {
              state: {
                id_laporan: laporan.id_laporan,
                id_peserta: laporan.id_peserta,
              },
            });
          }}
          isSavingStatus={isSaving}
          statusError={statusError}
        />
      )}
      {isFinalizationOpen && selectedLaporan && (
        <FinalisasiLaporanModal
          key={selectedLaporan.id_laporan}
          laporan={selectedLaporan}
          onClose={() => setIsFinalizationOpen(false)}
          onSave={handleSaveFinalPdf}
          isSaving={isSaving}
          submitError={finalizationError}
        />
      )}
    </div>
  );
}

export default LaporanModule;
